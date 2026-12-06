/**
 * Сервер каталога на Google Apps Script — бесплатно, без хостинга.
 * Каталог поставщика (МойСклад) хранится файлом на Google Диске и обновляется сам каждые 6 часов.
 * Брони — лист «Брони», настройки и правки цен — лист «Настройки».
 *
 * Свойства скрипта (Настройки проекта → Свойства скрипта):
 *   ADMIN_PASS — пароль от админки (обязательно)
 *   TG_TOKEN, TG_CHAT — уведомления о бронях в Telegram (по желанию)
 */

const MS_BASE = 'https://bestsaleopt-2.moysklad.shop/desktop-api/public/bestsaleopt-2/';
const O_COLS = ['num', 'created', 'status', 'name', 'phone', 'when', 'comment', 'total', 'состав', 'items'];
const DEFAULTS = { name: 'Облако', tagline: '', pickup: 'Самовывоз', hours: 'Каждый день 10:00–22:00', phone: '+7 900 000-00-00',
  telegram: '', markup: 100, round: 10, note: 'Напишу или позвоню, когда всё будет готово. Оплата при встрече.' };

function ss_() { return SpreadsheetApp.getActive(); }
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function sheet_(name, cols) {
  let sh = ss_().getSheetByName(name);
  if (!sh) { sh = ss_().insertSheet(name); sh.appendRow(cols); sh.setFrozenRows(1); }
  return sh;
}

// ---------- настройки и правки (лист «Настройки»: key | value) ----------
function kv_() {
  const sh = sheet_('Настройки', ['key', 'value']), v = sh.getDataRange().getValues(), o = {};
  v.slice(1).forEach(r => { if (r[0]) o[r[0]] = r[1]; });
  return o;
}
function setKv_(key, value) {
  const sh = sheet_('Настройки', ['key', 'value']), v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (v[i][0] === key) { sh.getRange(i + 1, 2).setValue(value); return; }
  sh.appendRow([key, value]);
}
function settings_() {
  const kv = kv_(), s = Object.assign({}, DEFAULTS);
  try { Object.assign(s, JSON.parse(kv.settings || '{}')); } catch (e) {}
  return s;
}
function overrides_() { try { return JSON.parse(kv_().overrides || '{}'); } catch (e) { return {}; } }

// ---------- каталог ----------
function catalogFile_() {
  const id = prop_('CATALOG_FILE');
  if (id) { try { return DriveApp.getFileById(id); } catch (e) {} }
  const f = DriveApp.createFile('catalog.json', '{"updated":"","products":[]}', 'application/json');
  PropertiesService.getScriptProperties().setProperty('CATALOG_FILE', f.getId());
  return f;
}
function catalog_() {
  const c = CacheService.getScriptCache(), n = Number(c.get('cat_n') || 0);
  if (n) { const parts = c.getAll(Array.from({ length: n }, (_, i) => 'cat_' + i)); const s = Array.from({ length: n }, (_, i) => parts['cat_' + i]).join(''); if (s.length) { try { return JSON.parse(s); } catch (e) {} } }
  const text = catalogFile_().getBlob().getDataAsString('UTF-8');
  cacheCatalog_(text);
  return JSON.parse(text);
}
function cacheCatalog_(text) {
  const c = CacheService.getScriptCache(), size = 90000, map = {};
  let i = 0; for (; i * size < text.length; i++) map['cat_' + i] = text.substr(i * size, size);
  map.cat_n = String(i);
  try { c.putAll(map, 21600); } catch (e) {}
}

/** Выгружает весь каталог поставщика. Запускается по таймеру и кнопкой в админке. */
function sync() {
  const get = p => JSON.parse(UrlFetchApp.fetch(MS_BASE + p, { muteHttpExceptions: false, headers: { Accept: 'application/json' } }).getContentText('UTF-8'));
  const cats = get('categories.json'), byid = {};
  cats.forEach(c => byid[c.id] = c);
  let prods = [], off = 0, size = 1;
  while (off < size) {
    const d = get('products.json?category=&category_id=&limit=100&offset=' + off + '&search=');
    prods = prods.concat(d.products); size = d.size; off += 100;
  }
  const clean = n => String(n || '').replace(/^\s*\([^)]{1,6}\)\s*/, '').replace(/\s+/g, ' ').trim();
  const products = prods.map(p => {
    const c = byid[p.categoryId] || {};
    const path = String(c.pathName || '').split('/').filter(String).concat(c.name ? [c.name] : []);
    return { id: String(p.id).slice(0, 13).replace(/-/g, ''), top: path[0] || 'Прочее', sub: String(path[1] || '').replace(/^\d+\.?\s*/, ''),
      line: path[2] || '', name: clean(p.name), price: p.price || 0, stock: p.stock || 0, img: p.imageURLMiniature || p.imageURL || '' };
  });
  const text = JSON.stringify({ updated: Utilities.formatDate(new Date(), 'Asia/Vladivostok', 'yyyy-MM-dd HH:mm'), products: products });
  catalogFile_().setContent(text);
  cacheCatalog_(text);
  return products.length;
}

// ---------- та же логика, что в site/api.js ----------
function hash_(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
function priceOf_(base, s) { const r = Number(s.round) || 1, k = 1 + (Number(s.markup) || 0) / 100; return Math.ceil(base * k / r) * r; }

// ---------- HTTP ----------
function doGet() {
  return out_({ ok: true, catalog: catalog_(), overrides: overrides_(), settings: settings_() });
}

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.action === 'order') return out_({ ok: true, order: placeOrder_(d.order) });
    if (!prop_('ADMIN_PASS') || d.pass !== prop_('ADMIN_PASS')) return out_({ ok: false, error: 'bad pass' });
    switch (d.action) {
      case 'login': return out_({ ok: true });
      case 'orders': return out_({ ok: true, orders: orders_() });
      case 'status': setStatus_(d.num, d.status); return out_({ ok: true });
      case 'saveOverrides': setKv_('overrides', JSON.stringify(d.overrides || {})); return out_({ ok: true });
      case 'saveSettings': setKv_('settings', JSON.stringify(d.settings || {})); return out_({ ok: true });
      case 'sync': return out_({ ok: true, count: sync() });
    }
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) {
    return out_({ ok: false, error: String(err.message || err) });
  }
}

function placeOrder_(o) {
  // цены считаем сами, а не берём из браузера
  const cat = catalog_(), ov = overrides_(), s = settings_(), gp = ov.gp || {}, offv = ov.off || {}, hide = ov.hide || {};
  const byId = {};
  cat.products.forEach(p => byId[p.id] = p);
  const items = (o.items || []).map(i => {
    const p = byId[i.id];
    if (!p) throw new Error('Товара больше нет: ' + (i.title || i.id));
    const gid = hash_(p.top + '|' + p.sub + '|' + (p.line || p.sub || p.name));
    if (p.stock <= 0 || offv[p.id] || hide[gid]) throw new Error('Закончилось: ' + (i.title || p.name));
    const qty = Math.max(1, Math.min(50, Math.floor(Number(i.qty) || 1)));
    return { id: p.id, title: String(i.title || p.name).slice(0, 120), qty: qty, price: gp[gid] || priceOf_(p.price, s) };
  });
  if (!items.length) throw new Error('Пустая бронь');
  const total = items.reduce((t, i) => t + i.qty * i.price, 0);
  const clean = v => String(v || '').slice(0, 200).replace(/^[=+\-@]/, "'$&");

  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const sh = sheet_('Брони', O_COLS);
    const last = sh.getLastRow() > 1 ? Number(sh.getRange(sh.getLastRow(), 1).getValue()) : 100;
    const order = { num: last + 1, created: new Date().toISOString(), status: 'new', name: clean(o.name), phone: clean(o.phone),
      when: clean(o.when), comment: clean(o.comment), total: total, items: items };
    sh.appendRow([order.num, order.created, order.status, order.name, order.phone, order.when, order.comment, total,
      items.map(i => i.title + ' × ' + i.qty).join(', '), JSON.stringify(items)]);
    notify_(order);
    return order;
  } finally { lock.releaseLock(); }
}

function notify_(o) {
  const token = prop_('TG_TOKEN'), chat = prop_('TG_CHAT');
  if (!token || !chat) return;
  const text = 'Новая бронь №' + o.num + '\n' + o.name + ', ' + o.phone.replace(/^'/, '') + '\nЗаберёт: ' + o.when +
    '\n\n' + o.items.map(i => '• ' + i.title + ' × ' + i.qty).join('\n') + '\n\nК оплате: ' + o.total + ' ₽' +
    (o.comment ? '\nКомментарий: ' + o.comment : '');
  try {
    UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', { method: 'post', contentType: 'application/json',
      muteHttpExceptions: true, payload: JSON.stringify({ chat_id: chat, text: text }) });
  } catch (e) {}
}

function orders_() {
  const sh = sheet_('Брони', O_COLS), v = sh.getDataRange().getValues(), head = v.shift();
  return v.filter(r => r[0] !== '').map(r => {
    const o = {}; head.forEach((h, i) => o[h] = r[i]);
    let items = []; try { items = JSON.parse(o.items); } catch (e) {}
    return { num: Number(o.num), created: o.created instanceof Date ? o.created.toISOString() : String(o.created), status: o.status,
      name: String(o.name), phone: String(o.phone).replace(/^'/, ''), when: String(o.when), comment: String(o.comment), total: Number(o.total), items: items };
  }).reverse().slice(0, 300);
}

function setStatus_(num, status) {
  if (['new', 'ready', 'done', 'cancel'].indexOf(status) < 0) throw new Error('bad status');
  const sh = sheet_('Брони', O_COLS), v = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
  for (let i = 0; i < v.length; i++) if (Number(v[i][0]) === Number(num)) { sh.getRange(i + 2, 3).setValue(status); return; }
  throw new Error('Бронь не найдена');
}

/** Запустить один раз вручную: создаст листы, выгрузит каталог и поставит автообновление каждые 6 часов. */
function setup() {
  sheet_('Брони', O_COLS);
  if (!kv_().settings) setKv_('settings', JSON.stringify(DEFAULTS));
  if (!kv_().overrides) setKv_('overrides', '{}');
  Logger.log('Позиций в каталоге: ' + sync());
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'sync').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sync').timeBased().everyHours(6).create();
}
