# Уроки при создании Google Apps Script бота

Документация сложных моментов и решений при разработке Telegram бота на Google Apps Script + Google Sheets.

---

## 1. Проблемы с часовыми поясами

### Проблема
`new Date().toISOString()` в Google Apps Script может возвращать ЛОКАЛЬНОЕ время скрипта вместо UTC, даже с суффиксом "Z".

### Симптом
```javascript
lastReminded: 2025-12-31T15:50:37.503Z  // Должно быть 09:50 UTC!
Часов с последнего напоминания: -5.95   // Отрицательное = время в будущем
```

### Решение
```javascript
// НЕПРАВИЛЬНО
var now = new Date().toISOString();

// ПРАВИЛЬНО
var now = Utilities.formatDate(new Date(), 'UTC', "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'");
```

### Применение
Всегда использовать `Utilities.formatDate` с явным указанием 'UTC' для хранения времени.

---

## 2. Google Sheets возвращает Date объекты

### Проблема
При чтении данных из Google Sheets через `getValues()`, даты и время приходят как JavaScript Date объекты, а не строки.

### Симптом
```
time: Sat Dec 30 1899 07:00:00 GMT+0458 (Kyrgyzstan Time)
// Вместо ожидаемого "07:00"
```

### Решение
Проверять тип и обрабатывать оба варианта:
```javascript
function formatTime(time) {
  if (!time) return '??:??';

  // Если Date объект (Google Sheets возвращает время как Date)
  if (time instanceof Date) {
    var hours = time.getHours();
    var minutes = time.getMinutes();
    return (hours < 10 ? '0' : '') + hours + ':' + (minutes < 10 ? '0' : '') + minutes;
  }

  // Если строка "HH:MM"
  if (typeof time === 'string') {
    var match = time.match(/(\d{1,2}):(\d{2})/);
    if (match) {
      var h = parseInt(match[1], 10);
      var m = parseInt(match[2], 10);
      return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    }
  }

  return String(time);
}
```

---

## 3. Сравнение дат из Sheets

### Проблема
При сравнении дат из таблицы с вычисленными датами, типы не совпадают.

### Симптом
```javascript
// data[i][2] = Date объект
// today = строка "2025-12-31"
if (data[i][2] == today) // Всегда false!
```

### Решение
Преобразовывать Date в строку перед сравнением:
```javascript
var logDate = data[i][2];
if (logDate instanceof Date) {
  var d = logDate.getDate();
  var m = logDate.getMonth() + 1;
  var y = logDate.getFullYear();
  logDate = y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
}
if (logDate == today) {
  // Теперь работает
}
```

**Важно:** НЕ используй `Utilities.formatDate(date, 'UTC', ...)` для дат из Sheets — это сдвинет дату на часовой пояс!

---

## 4. Webhook не должен возвращать ответ

### Проблема
Если `doPost()` возвращает ContentService или что-либо ещё, Telegram может считать это ошибкой и накапливать pending updates.

### Симптом
- Бот "спамит" старыми сообщениями
- 302 Moved Temporarily ошибки
- Pending updates накапливаются

### Решение
```javascript
// НЕПРАВИЛЬНО
function doPost(e) {
  // ... логика ...
  return ContentService.createTextOutput('OK');
}

// ПРАВИЛЬНО
function doPost(e) {
  var update = JSON.parse(e.postData.contents);
  if (update.message) {
    handleMessage(update.message);
  } else if (update.callback_query) {
    handleCallback(update.callback_query);
  }
  // Ничего не возвращаем!
}
```

---

## 5. PropertiesService в Webhook контексте

### Проблема
`PropertiesService.getUserProperties()` не работает в контексте webhook (анонимный доступ).

### Решение
Использовать `PropertiesService.getScriptProperties()` вместо `getUserProperties()`.

```javascript
function getState(chatId) {
  var props = PropertiesService.getScriptProperties(); // НЕ getUserProperties()!
  var stateJson = props.getProperty('state_' + chatId);
  return stateJson ? JSON.parse(stateJson) : null;
}
```

---

## 6. Логика повторных напоминаний

### Проблема
Если `lastReminded` пустое и время задачи прошло — напоминание не отправляется.

### Симптом
Задача на 7:00, сейчас 16:00, lastReminded пустое — напоминание НЕ приходит.

### Решение
Добавить проверку: если время прошло и сегодня не напоминали — напомнить:
```javascript
function shouldRemind(task, user) {
  // ... проверки ...

  // Если время задачи ещё не наступило — ждём
  if (currentTotal < taskTotal - 1) {
    return false;
  }

  // Случай 1: Точное время
  if (isTimeMatch(currentHour, currentMinute, taskTime.hours, taskTime.minutes)) {
    if (!wasRemindedToday(task, user.timezone)) {
      return true;
    }
  }

  // Случай 2: Время прошло, но сегодня ещё не напоминали
  if (!wasRemindedToday(task, user.timezone)) {
    return true;  // ← Этот случай часто забывают!
  }

  // Случай 3: Повторное напоминание через 2 часа
  if (task.lastReminded && hoursSinceReminder >= 2) {
    return true;
  }

  return false;
}
```

---

## 7. Отладка напоминаний

### Проблема
Сложно понять почему напоминания не отправляются.

### Решение
Создать функцию отладки:
```javascript
function debugReminders() {
  var allTasks = getAllActiveTasks();
  Logger.log('Текущее время UTC: ' + new Date().toISOString());

  for (var i = 0; i < allTasks.length; i++) {
    var task = allTasks[i].task;
    var user = allTasks[i].user;

    Logger.log('--- ' + task.name + ' ---');
    Logger.log('time: ' + task.time + ' (тип: ' + typeof task.time + ')');
    Logger.log('lastReminded: ' + task.lastReminded);
    Logger.log('Выполнено сегодня: ' + isCompletedToday(...));
    Logger.log('Часов с напоминания: ' + hoursSince);
    Logger.log('>>> ОТПРАВИТЬ: ' + shouldRemind(task, user));
  }
}
```

---

## 8. Тестирование

### Урок
Писать тесты для всех функций работы со временем — они ломаются чаще всего.

### Ключевые тесты
```javascript
// Тест Date объектов из Sheets
var date = new Date(1899, 11, 30, 7, 0, 0);
assertEqual(formatTime(date), '07:00');

// Тест часовых поясов
var bishkek = getUserTime('+6');
var moscow = getUserTime('+3');
var diff = (bishkek - moscow) / 3600000;
assertEqual(diff, 3);

// Тест сравнения дат
logCompletion(chatId, taskId, '+6');
assertTrue(isCompletedToday(chatId, taskId, '+6'));
```

---

## 9. Double JSON.stringify

### Проблема
При отправке клавиатуры в Telegram API, двойной `JSON.stringify` ломает структуру.

### Симптом
Кнопки не отображаются или ошибка API.

### Решение
```javascript
// НЕПРАВИЛЬНО
payload.reply_markup = JSON.stringify(keyboard);
// А потом ещё JSON.stringify(payload)

// ПРАВИЛЬНО
payload.reply_markup = keyboard;  // Объект, не строка!
JSON.stringify(payload);  // stringify один раз для всего payload
```

---

## 10. Защита от null/undefined

### Урок
Всегда проверять входные данные на null/undefined перед вызовом методов.

```javascript
// НЕПРАВИЛЬНО
function parseTime(text) {
  var match = text.match(/pattern/);  // Упадёт если text = null
}

// ПРАВИЛЬНО
function parseTime(text) {
  if (!text || typeof text !== 'string') return null;
  var match = text.match(/pattern/);
}
```

---

## Чеклист при отладке

1. **Время в UTC?** — Проверь что lastReminded и другие временные метки в UTC
2. **Типы данных?** — Date объект или строка? Проверь `typeof`
3. **Часовой пояс?** — Использует ли функция правильный timezone пользователя?
4. **Логика условий?** — Покрыты ли все edge cases (пустые значения, прошедшее время)?
5. **Запусти debugReminders()** — Увидишь состояние каждой задачи
