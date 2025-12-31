# Telegram Mini App Authentication with Google Apps Script

## Problem

When hosting a Telegram Mini App on Google Apps Script, `Telegram.WebApp.initData` returns an empty string, causing authentication to fail.

### Symptoms
- `initData.length: 0`
- `platform: "unknown"`
- `initDataUnsafe: {}`
- `location.href` shows `googleusercontent.com` instead of `script.google.com`

### Root Cause

Google Apps Script serves HTML through a security redirect:
1. User opens `script.google.com/macros/s/.../exec`
2. GAS redirects to `*.googleusercontent.com/userCodeAppPanel`
3. Content is wrapped in an iframe on a different domain
4. Telegram WebApp SDK cannot communicate with the parent Telegram app
5. `initData` is never populated

## Solution

Separate frontend and backend:
- **Frontend**: GitHub Pages (or any static hosting: Netlify, Vercel, Cloudflare Pages)
- **Backend**: Google Apps Script (API only)

### Architecture

```
┌─────────────────┐      ┌──────────────────┐      ┌─────────────────┐
│  Telegram App   │ ──── │  GitHub Pages    │ ──── │  Google Apps    │
│  (Mini App SDK) │      │  (Frontend)      │      │  Script (API)   │
└─────────────────┘      └──────────────────┘      └─────────────────┘
```

## Implementation

### 1. Frontend (GitHub Pages)

Create `docs/index.html` with:

```javascript
// Get initData from Telegram
const tg = window.Telegram.WebApp;
const initData = tg.initData;

// API call function
async function api(action, payload) {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' }, // Avoid CORS preflight
    body: JSON.stringify({
      action: action,
      initData: initData,
      payload: payload || {}
    })
  });
  return await response.json();
}
```

Create `docs/config.js`:
```javascript
const API_URL = 'https://script.google.com/macros/s/DEPLOYMENT_ID/exec';
```

### 2. Backend (Google Apps Script)

Modify `doPost()` to handle both Telegram webhooks and API requests:

```javascript
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);

    // API request from frontend (has 'action' field)
    if (data.action) {
      return handleApiRequest(data);
    }

    // Telegram webhook (has 'update_id' field)
    handleUpdate(data);
    return ContentService.createTextOutput('OK');

  } catch (err) {
    const errorResponse = { ok: false, error: err.message };
    return ContentService.createTextOutput(JSON.stringify(errorResponse))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function handleApiRequest(data) {
  const result = api(data.action, data.initData || '', JSON.stringify(data.payload || {}));
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}
```

### 3. Parse initData (GAS-compatible)

**Important**: `URLSearchParams` may not work in Google Apps Script. Use manual parsing:

```javascript
function parseInitData(initData) {
  if (!initData) {
    return { user_id: '', username: '', display_name: 'Guest' };
  }

  try {
    // Manual URL params parsing (URLSearchParams may not work in GAS)
    const params = {};
    initData.split('&').forEach(function(pair) {
      const idx = pair.indexOf('=');
      if (idx > 0) {
        const key = pair.substring(0, idx);
        const value = pair.substring(idx + 1);
        params[key] = decodeURIComponent(value);
      }
    });

    const userJson = params['user'];

    if (userJson) {
      const user = JSON.parse(userJson);
      return {
        user_id: String(user.id),
        username: user.username || '',
        display_name: user.first_name + (user.last_name ? ' ' + user.last_name : '')
      };
    }
  } catch (e) {
    console.error('parseInitData error:', e);
  }

  return { user_id: '', username: '', display_name: 'Guest' };
}
```

## Deployment Steps

1. Deploy GAS as Web App (Execute as: Me, Access: Anyone)
2. Copy deployment ID from URL
3. Update `docs/config.js` with deployment ID
4. Enable GitHub Pages for `/docs` folder
5. Update BotFather Menu Button URL to GitHub Pages URL (NOT GAS URL!)

## Debugging Tips

Add debug banner to frontend:
```javascript
const debugInfo = {
  initData_length: tg.initData ? tg.initData.length : 0,
  platform: tg.platform,
  version: tg.version,
  location_href: window.location.href
};
console.log('Debug:', debugInfo);
```

If `location_href` shows `googleusercontent.com` — the iframe problem is present.

## Alternative Static Hosts

If GitHub Pages requires public repo:
- **Netlify** — free, supports private repos
- **Vercel** — free, supports private repos
- **Cloudflare Pages** — free, supports private repos

## Key Learnings

1. Google Apps Script is NOT suitable for hosting Telegram Mini App frontend
2. Always check `window.location.href` to verify correct domain
3. Use `Content-Type: text/plain` to avoid CORS preflight requests
4. `URLSearchParams` is unreliable in GAS — use manual parsing
5. Separate frontend hosting from backend API for Mini Apps
