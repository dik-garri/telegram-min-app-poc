 Задача: Исправить аутентификацию Telegram Mini App

  Проблема

  Telegram.WebApp.initData возвращает пустую строку при открытии Mini App. Пользователи не могут авторизоваться.

  Причина

  Google Apps Script размещает HTML в iframe на домене googleusercontent.com. Это нарушает связь между Telegram и WebApp SDK — initData не передаётся.

  Решение

  Разделить frontend и backend:
  - Frontend → GitHub Pages (статический хостинг)
  - Backend → Google Apps Script (API)

  Изменения

  1. Создать docs/index.html
  - Полный UI Mini App
  - API вызовы через fetch() вместо google.script.run

  2. Создать docs/config.js
  const API_URL = 'https://script.google.com/macros/s/DEPLOYMENT_ID/exec';

  3. Обновить gas/Bot.gs — doPost()
  - Если запрос содержит action → API запрос → вернуть JSON
  - Если запрос содержит update_id → Telegram webhook

  4. Обновить gas/Api.gs — parseInitData()
  - Заменить URLSearchParams на ручной парсинг (GAS совместимость)

  5. Настроить GitHub Pages
  - Settings → Pages → Deploy from branch /docs

  6. Обновить URL в BotFather
  - Указать GitHub Pages URL вместо GAS URL

  Результат

  initData корректно передаётся, аутентификация работает.