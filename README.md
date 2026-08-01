# Telegram Web App + Google Apps Script + Google Sheets (POC)

Этот Proof‑of‑Concept показывает **Telegram Web App**, который:

- открывается в Telegram
- **читает** строки из Google Таблицы
- **записывает** новую строку в Google Таблицу
- вся серверная часть — **Google Apps Script Web App**

## Что будет в таблице

Скрипт будет писать в лист `data` строки с колонками:

- `ts` — timestamp
- `telegram_user_id`
- `telegram_username`
- `text`

Также скрипт будет писать технические события в отдельный лист `logs` (успешные `list/append` и ошибки), с колонками:

- `ts`
- `level`
- `action`
- `message`
- `telegram_user_id`
- `telegram_username`
- `meta_json`

## Шаги: развернуть за 10–15 минут

### 1) Создайте таблицу

1. Создайте новую Google Таблицу.
2. Скопируйте **Spreadsheet ID** из URL (часть между `/d/` и `/edit`).

### 2) Создайте Apps Script проект и добавьте файлы

1. Откройте `https://script.google.com/` → **New project**.
2. В проекте создайте файлы и вставьте содержимое из папки `gas/` этого репозитория:
   - `Code.gs`
   - `index.html`
   - `appsscript.json` (Manifest)

### 3) Задайте настройки (Script Properties)

В Apps Script: **Project Settings** → **Script Properties** добавьте:

- `SHEET_ID` = `<ваш Spreadsheet ID>`
 
В этом POC **серверная проверка Telegram `initData` отключена** (по запросу), поэтому `BOT_TOKEN` не нужен.
Если Web App открыт не из Telegram, строки будут писаться с пустыми `telegram_user_id/telegram_username`.

### 4) Один раз инициализируйте лист (создаст заголовки)

В Apps Script откройте `Code.gs` → выберите функцию `setupSheet` → **Run**.

Скрипт создаст/найдёт листы `data` и `logs` и добавит заголовки.

### Дебаг

Если что-то не работает:

- откройте лист `logs` — там будут записи `request / ping / append / list` и ошибки
- в UI нажмите **Ping** — это создаст запись в `logs` и покажет `serverTime`

### 5) Опубликуйте как Web App

1. **Deploy** → **New deployment**
2. Select type: **Web app**
3. Execute as: **Me**
4. Who has access: **Anyone**
5. Deploy → скопируйте URL вида `https://script.google.com/macros/s/.../exec`

### Если видите `Bad response (HTTP 200)`

Это значит, что сервер вернул **не JSON**, а HTML (чаще всего страница логина/доступа).
Проверьте:

- деплой именно **Web app**
- **Who has access: Anyone** (не “Only myself” и не “Anyone with Google account”)
- вы обновили URL в BotFather на **текущий** `/exec` (после нового деплоя URL может измениться)

Также важно: внутри HtmlService страница может быть открыта в iframe на домене `script.googleusercontent.com`,
поэтому `fetch` на `window.location.href` часто возвращает HTML-обёртку. В этом POC UI использует `google.script.run`.

### 6) Подключите Web App к Telegram (BotFather)

В `@BotFather`:

- `/mybots` → выберите бота
- **Bot Settings** → **Menu Button** (или **Web App**)
- задайте URL вашего Web App (`.../exec`)

После этого откройте бота → нажмите кнопку меню → откроется Web App.

## Как работает API

Этот Web App обслуживает:

- `GET /exec` — отдаёт HTML (страницу мини‑аппа)

Внутри страницы (HtmlService) вызовы к серверу делаются через **`google.script.run`** (штатный RPC Apps Script),
потому что `fetch` внутри iframe Apps Script часто получает HTML-обёртку вместо ответа `doPost`.

Также в `Code.gs` оставлен `doPost` (JSON API), но для UI мини‑аппа он не обязателен.

## Безопасность (важно)

В текущей версии POC **нет серверной проверки Telegram `initData`**.
Для production обязательно верните проверку (HMAC) перед тем, как доверять `user.id` и делать записи “от имени пользователя”.

## Файлы

- `gas/Code.gs` — сервер: `doGet` + `doPost`, Sheets, проверка `initData`
- `gas/index.html` — фронт: Telegram Web App UI + fetch к API
- `gas/appsscript.json` — манифест Apps Script



---

[Все проекты →](https://dik-garri.github.io/garry/)
