// Хранилище. Каталог всегда из catalog.json. Пустой API_URL = демо: правки и брони в этом браузере.
// Иначе правки и брони — на сервере (server/app.py).
// На localhost — демо; с localStorage.tk_local_api = 1 — локальный server/app.py
window.API_URL = location.hostname === 'localhost' ? '' : 'https://oblako.212.192.217.177.nip.io/';
if (location.hostname === 'localhost' && localStorage.getItem('tk_local_api')) window.API_URL = 'http://localhost:8766/';

(function () {
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
  };
  const DEMO_PASS = '1234';
  const remote = () => !!window.API_URL;

  async function call(action, payload) {
    const res = await fetch(window.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ action }, payload || {}))
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Ошибка сервера');
    return data;
  }

  // ---------- общая логика каталога (такая же в server/Code.gs) ----------
  function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function flavorOf(name, line) {
    const m = name.match(/^.*?\s\d{1,3}\.\s+(.+)$/);
    if (m) return m[1].trim();
    if (line && name.toLowerCase().startsWith(line.toLowerCase())) { const r = name.slice(line.length).trim(); if (r) return r; }
    return name;
  }
  function priceOf(base, s) {
    const r = Number(s.round) || 1, k = 1 + (Number(s.markup) || 0) / 100;
    return Math.ceil(base * k / r) * r;
  }
  // Склеиваем 2000+ позиций в линейки: «ZOMBIE ICE 70mg» → 50 вкусов
  function build(catalog, ov, s) {
    ov = ov || {}; const gp = ov.gp || {}, off = ov.off || {}, hide = ov.hide || {};
    const groups = {}, order = [];
    catalog.products.forEach(p => {
      const title = p.line || p.sub || p.name;
      const gid = hash(p.top + '|' + p.sub + '|' + title);
      let g = groups[gid];
      if (!g) {
        g = groups[gid] = { gid, top: p.top, brand: p.sub, title, img: '', variants: [], hidden: !!hide[gid], customPrice: gp[gid] || null };
        order.push(g);
      }
      if (!g.img && p.img) g.img = p.img;
      const solo = !p.line && !p.sub;
      g.variants.push({
        id: p.id, gid, name: p.name, flavor: solo ? '' : flavorOf(p.name, title),
        base: p.price, price: gp[gid] || priceOf(p.price, s), stock: p.stock,
        on: p.stock > 0 && !off[p.id]
      });
    });
    order.forEach(g => {
      const live = g.variants.filter(v => v.on);
      g.live = live.length;
      const prices = (live.length ? live : g.variants).map(v => v.price);
      g.min = Math.min.apply(null, prices); g.max = Math.max.apply(null, prices);
      if (g.variants.length === 1) g.variants[0].flavor = '';
    });
    return order;
  }
  window.Catalog = { build, hash, flavorOf, priceOf };

  // ---------- данные ----------
  let staticCatalog = null;
  async function loadStatic() {
    if (!staticCatalog) staticCatalog = await (await fetch('catalog.json?v=' + (window.CATALOG_V || 1))).json();
    return staticCatalog;
  }

  window.Store = {
    isDemo: () => !remote(),

    async catalog() {
      if (!remote()) {
        return { catalog: await loadStatic(), overrides: LS.get('tk_ov', {}), settings: Object.assign({}, window.DEFAULT_SETTINGS, LS.get('tk_settings', {})) };
      }
      const d = await (await fetch(window.API_URL, { cache: 'no-store' })).json();
      return { catalog: await loadStatic(), overrides: d.overrides || {}, settings: Object.assign({}, window.DEFAULT_SETTINGS, d.settings) };
    },

    async placeOrder(order) {
      if (remote()) return (await call('order', { order })).order;
      const orders = LS.get('tk_orders', []);
      const num = orders.reduce((m, o) => Math.max(m, o.num), 100) + 1;
      const saved = Object.assign({}, order, { num, status: 'new', created: new Date().toISOString() });
      orders.unshift(saved); LS.set('tk_orders', orders);
      return saved;
    },

    // ---- админка ----
    async login(pass) {
      if (remote()) { await call('login', { pass }); return true; }
      if (pass !== DEMO_PASS) throw new Error('bad pass');
      return true;
    },
    async orders(pass) { return remote() ? (await call('orders', { pass })).orders : LS.get('tk_orders', []); },
    async setStatus(pass, num, status) {
      if (remote()) return call('status', { pass, num, status });
      const orders = LS.get('tk_orders', []); const o = orders.find(x => x.num === num); if (o) o.status = status; LS.set('tk_orders', orders);
    },
    async saveOverrides(pass, ov) { if (remote()) return call('saveOverrides', { pass, overrides: ov }); LS.set('tk_ov', ov); },
    async saveSettings(pass, s) { if (remote()) return call('saveSettings', { pass, settings: s }); LS.set('tk_settings', s); },
    async sync(pass) {
      if (!remote()) throw new Error('В демо-режиме каталог берётся из файла catalog.json. Живое обновление заработает после подключения таблицы.');
      return (await call('sync', { pass })).count;
    },
    resetDemo() { ['tk_ov', 'tk_settings', 'tk_orders', 'tk_cart'].forEach(k => localStorage.removeItem(k)); }
  };

  window.rub = n => Number(n).toLocaleString('ru-RU') + ' ₽';
  window.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  window.plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 10 || h >= 20) ? b : c; };
})();
