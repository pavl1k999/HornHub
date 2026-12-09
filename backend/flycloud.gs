/**
 * FLY CLOUD — заказы в Google-таблицу и уведомления через бота.
 *
 * Что делает:
 *  • принимает заказ из магазина и проверяет, что он пришёл из Telegram (подпись Telegram);
 *  • записывает заказ строкой на лист «Заказы»;
 *  • присылает заказ менеджеру (или нескольким) от имени бота;
 *  • пишет покупателю «Заказ принят», а когда менеджер меняет «Статус» — сообщает и об этом.
 *
 * Установка — README.md, раздел «Заказы в таблицу и бот».
 * Токен бота НЕ пишите в код: Настройки проекта (⚙️) → Свойства скрипта:
 *   BOT_TOKEN        — токен бота из @BotFather
 *   MANAGER_CHAT_ID  — кому присылать заказы (несколько — через запятую)
 */

const SHEET = 'Заказы';
const HEADER = ['Номер', 'Дата', 'Статус', 'Клиент', 'Username', 'chat_id', 'Язык', 'Получение', 'Район / точка',
  'Адрес', 'Когда', 'Оплата', 'Состав', 'Товаров', 'Сумма', 'Комментарий'];
const STATUSES = ['Новый', 'Подтверждён', 'В пути', 'Готов к выдаче', 'Выполнен', 'Отменён'];
const MAX_AGE_SEC = 24 * 60 * 60; // подпись Telegram действительна сутки
const CURRENCY = 'zł';             // как в js/config.js (базовая валюта)

const CLIENT_TEXT = {
  ru: {
    accepted: '☁️ Заказ {no} принят! Сумма: {total}. Менеджер скоро напишет вам.',
    'Подтверждён': '✅ Заказ {no} подтверждён.',
    'В пути': '🚚 Заказ {no} уже в пути.',
    'Готов к выдаче': '📍 Заказ {no} готов к выдаче.',
    'Выполнен': '☁️ Заказ {no} выполнен. Спасибо, что выбрали Fly Cloud!',
    'Отменён': 'Заказ {no} отменён. Если это ошибка — напишите менеджеру.',
  },
  ua: {
    accepted: '☁️ Замовлення {no} прийнято! Сума: {total}. Менеджер скоро напише вам.',
    'Подтверждён': '✅ Замовлення {no} підтверджено.',
    'В пути': '🚚 Замовлення {no} вже в дорозі.',
    'Готов к выдаче': '📍 Замовлення {no} готове до видачі.',
    'Выполнен': '☁️ Замовлення {no} виконано. Дякуємо, що обрали Fly Cloud!',
    'Отменён': 'Замовлення {no} скасовано. Якщо це помилка — напишіть менеджеру.',
  },
  en: {
    accepted: '☁️ Order {no} received! Total: {total}. The manager will message you soon.',
    'Подтверждён': '✅ Order {no} is confirmed.',
    'В пути': '🚚 Order {no} is on its way.',
    'Готов к выдаче': '📍 Order {no} is ready for pickup.',
    'Выполнен': '☁️ Order {no} is complete. Thank you for choosing Fly Cloud!',
    'Отменён': 'Order {no} was cancelled. If this is a mistake, message the manager.',
  },
};

/* ── Меню в таблице ─────────────────────────────────────── */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('☁️ Fly Cloud')
    .addItem('Найти chat_id менеджера', 'findManagerChat')
    .addItem('Включить сообщения покупателю о статусе', 'installStatusTrigger')
    .addSeparator()
    .addItem('Проверить бота', 'checkBot')
    .addToUi();
}

/* ── Приём заказа из магазина ───────────────────────────── */
function doPost(e) {
  let out = { ok: false };
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.type !== 'order') throw new Error('неизвестный запрос');
    const user = verifyInitData_(String(body.initData || ''), token_());
    if (!user || !user.id) return json_({ ok: false, error: 'auth' });
    const o = clean_(body.order || {});
    saveOrder_(o, user);
    const who = (user.username ? '@' + user.username + ' · ' : '') + [user.first_name, user.last_name].filter(Boolean).join(' ');
    const text = String(body.text || '').slice(0, 3600) + '\n\n🔐 Telegram: ' + who + ' (id ' + user.id + ')';
    managers_().forEach(function (id) { tg_('sendMessage', { chat_id: id, text: text }); });
    tg_('sendMessage', { chat_id: user.id, text: say_(o.lang, 'accepted', o) });
    out = { ok: true, no: o.no };
  } catch (err) {
    console.warn('doPost: ' + err);
    out.error = String(err && err.message || err);
  }
  return json_(out);
}

function doGet() {
  return ContentService.createTextOutput('Fly Cloud: приём заказов работает');
}

/* ── Лист «Заказы» ──────────────────────────────────────── */
function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEET);
    sh.getRange(1, 1, 1, HEADER.length).setValues([HEADER]).setFontWeight('bold').setBackground('#e3ecff');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@');
    sh.getRange('F:F').setNumberFormat('@');
    const rule = SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).build();
    sh.getRange(2, 3, sh.getMaxRows() - 1, 1).setDataValidation(rule);
    sh.setColumnWidth(13, 360);
  }
  return sh;
}

function saveOrder_(o, user) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const items = o.items.map(function (i) { return i.line + ' · ' + i.name + ' × ' + i.qty; }).join('\n');
    sheet_().appendRow([
      o.no, new Date(o.at), STATUSES[0],
      plain_([user.first_name, user.last_name].filter(Boolean).join(' ')),
      user.username ? '@' + user.username : '', String(user.id), o.lang,
      o.method === 'courier' ? 'Доставка' : o.method === 'pickup' ? 'Самовывоз' : '',
      plain_(o.place), plain_(o.address), plain_(o.slot === 'asap' ? 'Как можно скорее' : o.slot),
      ({ cash: 'Наличные', card: 'Карта / BLIK', transfer: 'Перевод' })[o.pay] || plain_(o.pay),
      plain_(items), o.count, o.total, plain_(o.comment),
    ]);
  } finally {
    lock.releaseLock();
  }
}

// Данные из магазина: только нужные поля, ограниченной длины
function clean_(o) {
  const s = function (v, n) { return String(v == null ? '' : v).slice(0, n || 200); };
  const num = function (v) { const x = Number(v); return isFinite(x) && x >= 0 ? Math.round(x * 100) / 100 : 0; };
  const items = (Array.isArray(o.items) ? o.items : []).slice(0, 60).map(function (i) {
    return { line: s(i.line, 80), name: s(i.name, 80), qty: Math.max(1, Math.min(99, parseInt(i.qty, 10) || 1)), price: num(i.price) };
  });
  if (!items.length) throw new Error('пустой заказ');
  return {
    no: s(o.no, 24) || 'FC-' + Date.now(),
    at: Number(o.at) || Date.now(),
    lang: ['ru', 'ua', 'en'].indexOf(o.lang) > -1 ? o.lang : 'ru',
    items: items,
    count: items.reduce(function (a, i) { return a + i.qty; }, 0),
    total: num(o.total),
    method: s(o.method, 20), place: s(o.place, 80), address: s(o.address, 200),
    slot: s(o.slot, 40), pay: s(o.pay, 20), comment: s(o.comment, 400),
  };
}

// Текст из Telegram кладём как текст: «=…» не должно стать формулой
function plain_(v) {
  v = String(v || '');
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

/* ── Статус заказа → сообщение покупателю ───────────────── */
function installStatusTrigger() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'onStatusEdit') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('onStatusEdit').forSpreadsheet(ss).onEdit().create();
  SpreadsheetApp.getUi().alert('Готово: когда вы меняете «Статус» заказа, покупатель получает сообщение от бота.');
}

function onStatusEdit(e) {
  const r = e && e.range;
  if (!r || r.getSheet().getName() !== SHEET || r.getColumn() !== 3 || r.getRow() < 2 || r.getNumRows() !== 1) return;
  const status = String(e.value || '');
  const row = r.getSheet().getRange(r.getRow(), 1, 1, HEADER.length).getValues()[0];
  const chat = String(row[5] || '');
  if (!chat || !CLIENT_TEXT.ru[status]) return;
  const res = tg_('sendMessage', { chat_id: chat, text: say_(row[6], status, { no: row[0], total: row[14] }) });
  if (!res.ok) r.setNote('Покупателю не доставлено: ' + (res.description || 'ошибка'));
}

function say_(lang, key, o) {
  const dict = CLIENT_TEXT[lang] || CLIENT_TEXT.ru;
  return String(dict[key] || CLIENT_TEXT.ru[key] || '')
    .replace('{no}', o.no)
    .replace('{total}', (Number(o.total) || 0) + ' ' + CURRENCY);
}

/* ── Помощники для настройки ────────────────────────────── */
// Менеджер пишет боту любое сообщение, затем вы выбираете этот пункт меню
function findManagerChat() {
  const ui = SpreadsheetApp.getUi();
  const res = tg_('getUpdates', { limit: 50 });
  if (!res.ok) {
    ui.alert('Бот не ответил: ' + (res.description || 'ошибка') +
      '\nЕсли бот подключён к другому серверу (webhook), узнать chat_id можно у @userinfobot.');
    return;
  }
  const seen = {};
  (res.result || []).forEach(function (u) {
    const m = u.message || u.edited_message;
    if (m && m.chat) seen[m.chat.id] = (m.chat.username ? '@' + m.chat.username + ' ' : '') + (m.chat.first_name || m.chat.title || '');
  });
  const list = Object.keys(seen).map(function (id) { return id + ' — ' + seen[id]; });
  ui.alert(list.length
    ? 'Последние, кто писал боту:\n\n' + list.join('\n') + '\n\nСкопируйте номер менеджера в свойство MANAGER_CHAT_ID.'
    : 'Пока никто не писал боту. Напишите ему «привет» с аккаунта менеджера и выберите пункт снова.');
}

function checkBot() {
  const ui = SpreadsheetApp.getUi();
  const me = tg_('getMe', {});
  if (!me.ok) { ui.alert('Токен не работает: ' + (me.description || 'ошибка')); return; }
  const ids = managers_();
  ids.forEach(function (id) { tg_('sendMessage', { chat_id: id, text: '☁️ Fly Cloud: проверка связи — заказы будут приходить сюда.' }); });
  ui.alert('Бот @' + me.result.username + ' работает.\n' +
    (ids.length ? 'Проверочное сообщение отправлено менеджеру: ' + ids.join(', ') : 'Не задан MANAGER_CHAT_ID — заказы некому присылать.'));
}

/* ── Telegram ───────────────────────────────────────────── */
function token_() {
  const t = PropertiesService.getScriptProperties().getProperty('BOT_TOKEN');
  if (!t) throw new Error('Не задан BOT_TOKEN (Настройки проекта → Свойства скрипта)');
  return t.trim();
}

function managers_() {
  return String(PropertiesService.getScriptProperties().getProperty('MANAGER_CHAT_ID') || '')
    .split(/[,\s]+/).filter(String);
}

function tg_(method, payload) {
  const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token_() + '/' + method, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(payload || {}), muteHttpExceptions: true,
  });
  try { return JSON.parse(res.getContentText()); } catch (e) { return { ok: false, description: res.getContentText() }; }
}

// Подпись Telegram Mini App: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
function verifyInitData_(initData, botToken) {
  if (!initData || !botToken) return null;
  const params = {};
  initData.split('&').forEach(function (pair) {
    const i = pair.indexOf('=');
    if (i > 0) params[decodeURIComponent(pair.slice(0, i))] = decodeURIComponent(pair.slice(i + 1).replace(/\+/g, ' '));
  });
  const hash = params.hash;
  if (!hash) return null;
  delete params.hash;
  const check = Object.keys(params).sort().map(function (k) { return k + '=' + params[k]; }).join('\n');
  const secret = Utilities.computeHmacSha256Signature(botToken, 'WebAppData');
  const sign = Utilities.computeHmacSha256Signature(Utilities.newBlob(check).getBytes(), secret);
  const hex = sign.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
  if (hex !== hash) return null;
  if (Date.now() / 1000 - Number(params.auth_date || 0) > MAX_AGE_SEC) return null;
  try { return JSON.parse(params.user || 'null'); } catch (e) { return null; }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
