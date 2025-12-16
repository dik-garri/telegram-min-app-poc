/**
 * Telegram Web App + Google Sheets POC
 *
 * Script Properties:
 * - SHEET_ID: Spreadsheet ID
 */

const SHEET_NAME = "data";
const LOG_SHEET_NAME = "logs";

function doGet() {
  const html = HtmlService.createHtmlOutputFromFile("index")
    .setTitle("Telegram WebApp + Sheets (POC)")
    // Telegram opens Web Apps in a webview; allow embedding just in case.
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);

  return html;
}

function doPost(e) {
  let action = "";
  let initData = "";
  let auth = null;
  try {
    const req = parseJsonBody_(e);
    action = (req.action || "").toString();
    initData = (req.initData || "").toString();

    const clientMeta = req && req.clientMeta ? req.clientMeta : null;
    const result = handleApi_(req, clientMeta);
    return jsonOk_(result);
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    // Try to log even if auth failed (we may not have user context yet).
    logEvent_("error", action || "unknown", msg, auth, {
      transport: "http",
      hasInitData: Boolean(initData),
      initDataLength: initData ? initData.length : 0,
    });
    return jsonError_(500, msg);
  }
}

/**
 * RPC endpoint for HtmlService pages (avoids iframe-wrapper/CORS issues).
 * Called from the client via google.script.run.
 */
function api(action, initData, payloadJson, clientMetaJson) {
  const payload = payloadJson ? JSON.parse(String(payloadJson)) : {};
  const clientMeta = clientMetaJson ? JSON.parse(String(clientMetaJson)) : null;
  const req = Object.assign({}, payload, { action: String(action || ""), initData: String(initData || "") });
  try {
    return handleApi_(req, clientMeta);
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    logEvent_("error", String(action || "unknown"), msg, null, {
      transport: "rpc",
      hasInitData: Boolean(initData),
      initDataLength: initData ? String(initData).length : 0,
      clientMeta,
    });
    throw err;
  }
}

function handleApi_(req, clientMeta) {
  const action = (req.action || "").toString();
  const initData = (req.initData || "").toString();

  // Pre-auth log (helps debug missing initData / wrong button types)
  logEvent_("info", action || "unknown", "request", null, {
    transport: req && req.__transport ? req.__transport : undefined,
    hasInitData: Boolean(initData),
    initDataLength: initData ? initData.length : 0,
    clientMeta,
  });

  // NOTE: Verification is intentionally disabled for this POC per request.
  // We only parse user info if present; otherwise user fields are empty.
  const auth = extractTelegramUnsafe_(initData);
  const sheet = getSheet_();

  if (action === "ping") {
    logEvent_("info", action, "Ping", auth, { clientMeta });
    return {
      ok: true,
      serverTime: new Date().toISOString(),
      user: auth.user || null,
    };
  }

  if (action === "append") {
    const text = (req.text || "").toString().trim();
    if (!text) throw new Error("text is required");

    const user = auth.user || {};
    sheet.appendRow([new Date(), user.id || "", user.username || "", text]);

    logEvent_("info", action, "Row appended", auth, { textPreview: text.slice(0, 120), clientMeta });
    return { ok: true };
  }

  if (action === "list") {
    const limit = clampInt_(req.limit, 1, 200, 20);
    const items = listLastRows_(sheet, limit);
    logEvent_("info", action, "Rows listed", auth, { limit, count: items.length, clientMeta });
    return { ok: true, items };
  }

  logEvent_("warn", action, "Unknown action", auth, null);
  throw new Error("Unknown action");
}

/**
 * One-time setup: creates/initializes the sheet with headers.
 */
function setupSheet() {
  const dataSheet = getSheet_();
  ensureHeader_(dataSheet, ["ts", "telegram_user_id", "telegram_username", "text"]);
  dataSheet.setFrozenRows(1);

  const logSheet = getLogSheet_();
  ensureHeader_(logSheet, [
    "ts",
    "level",
    "action",
    "message",
    "telegram_user_id",
    "telegram_username",
    "meta_json",
  ]);
  logSheet.setFrozenRows(1);
}

// ---------------------------
// Sheets helpers
// ---------------------------

function getSheet_() {
  const props = PropertiesService.getScriptProperties();
  const sheetId = props.getProperty("SHEET_ID");
  if (!sheetId) throw new Error("Missing Script Property SHEET_ID");

  const ss = SpreadsheetApp.openById(sheetId);
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);

  return sheet;
}

function getLogSheet_() {
  const props = PropertiesService.getScriptProperties();
  const sheetId = props.getProperty("SHEET_ID");
  if (!sheetId) throw new Error("Missing Script Property SHEET_ID");

  const ss = SpreadsheetApp.openById(sheetId);
  let sheet = ss.getSheetByName(LOG_SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(LOG_SHEET_NAME);
  return sheet;
}

function ensureHeader_(sheet, want) {
  const lastRow = sheet.getLastRow();
  if (lastRow === 0) {
    sheet.appendRow(want);
    return;
  }
  const width = want.length;
  const header = sheet.getRange(1, 1, 1, width).getValues()[0];
  const same = want.every((v, i) => String(header[i] || "").trim() === v);
  if (!same) {
    sheet.getRange(1, 1, 1, width).setValues([want]);
  }
}

function logEvent_(level, action, message, auth, meta) {
  try {
    const sheet = getLogSheet_();
    const user = auth && auth.user ? auth.user : {};
    const metaStr = meta ? JSON.stringify(meta) : "";
    const metaTrimmed = metaStr.length > 20000 ? metaStr.slice(0, 20000) + "…(truncated)" : metaStr;
    sheet.appendRow([
      new Date(),
      String(level || ""),
      String(action || ""),
      String(message || ""),
      user.id || "",
      user.username || "",
      metaTrimmed,
    ]);
  } catch (e) {
    // Never fail the request due to logging issues.
  }
}

function listLastRows_(sheet, limit) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];

  const startRow = Math.max(2, lastRow - limit + 1);
  const numRows = lastRow - startRow + 1;
  const values = sheet.getRange(startRow, 1, numRows, 4).getValues();

  return values.map((r) => ({
    ts: r[0] instanceof Date ? r[0].toISOString() : String(r[0] || ""),
    telegram_user_id: r[1],
    telegram_username: r[2],
    text: r[3],
  }));
}

// ---------------------------
// Telegram initData parsing (verification disabled)
// ---------------------------

function extractTelegramUnsafe_(initData) {
  const parsed = initData ? parseQuery_(initData) : {};
  let user = null;
  if (parsed.user) {
    try {
      user = JSON.parse(parsed.user);
    } catch (e) {
      // ignore
    }
  }

  const authDate = parsed.auth_date ? Number(parsed.auth_date) : 0;
  return { user, auth_date: Number.isFinite(authDate) ? authDate : 0, raw: parsed };
}

function parseQuery_(qs) {
  const out = {};
  const parts = String(qs).split("&");
  for (const p of parts) {
    if (!p) continue;
    const idx = p.indexOf("=");
    const k = idx >= 0 ? p.slice(0, idx) : p;
    const v = idx >= 0 ? p.slice(idx + 1) : "";
    const key = decodeURIComponent(k.replaceAll("+", "%20"));
    const val = decodeURIComponent(v.replaceAll("+", "%20"));
    out[key] = val;
  }
  return out;
}

// ---------------------------
// Request/response helpers
// ---------------------------

function parseJsonBody_(e) {
  const raw = e && e.postData && e.postData.contents ? e.postData.contents : "";
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error("Invalid JSON body");
  }
}

function jsonOk_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function jsonError_(status, message) {
  // Apps Script WebApp doesn't allow custom HTTP status reliably; encode into JSON.
  return ContentService.createTextOutput(JSON.stringify({ ok: false, status, error: message })).setMimeType(
    ContentService.MimeType.JSON
  );
}

function clampInt_(v, min, max, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, Math.floor(n)));
}


