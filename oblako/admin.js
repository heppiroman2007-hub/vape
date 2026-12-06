(function () {
  const $ = s => document.querySelector(s);
  const ST = { new: 'Новая', ready: 'Собрана', done: 'Выдана', cancel: 'Отменена' };
  const PAGE = 40;
  let pass = sessionStorage.getItem('tk_pass') || '';
  let raw = null, ov = {}, settings = {}, groups = [], orders = [];
  let filter = 'active', ptop = 'ЖИДКОСТИ', pq = '', pshown = PAGE, lastNew = -1, editGid = null;

  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 1800); }
  const fmtDate = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); };
  const setTitle = () => { const n = orders.filter(o => o.status === 'new').length; $('#newCount').textContent = n || ''; document.title = (n ? '(' + n + ') ' : '') + 'Брони — ' + (settings.name || ''); return n; };

  if (Store.isDemo()) { $('#demoHint').hidden = false; $('#resetDemo').hidden = false; }

  // ---------- вход ----------
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const p = e.target.pass.value;
    try { await Store.login(p); pass = p; sessionStorage.setItem('tk_pass', p); start(); }
    catch (x) { $('#loginErr').textContent = x.message === 'bad pass' ? 'Пароль не подошёл. Проверьте раскладку и попробуйте ещё раз.' : 'Нет связи с таблицей: ' + x.message; $('#loginErr').hidden = false; }
  });
  if (pass) Store.login(pass).then(start).catch(() => sessionStorage.removeItem('tk_pass'));

  async function start() {
    $('#login').hidden = true; $('#app').hidden = false;
    await loadCatalog(); await loadOrders();
    setInterval(loadOrders, 30000);
  }

  document.querySelector('.tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    document.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-selected', x === b));
    ['orders', 'products', 'shop'].forEach(t => $('#tab-' + t).hidden = t !== b.dataset.tab);
  });
  document.addEventListener('click', e => { const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close(); });

  // ---------- брони ----------
  async function loadOrders() {
    try { orders = await Store.orders(pass); } catch (x) { toast('Брони не обновились: ' + x.message); return; }
    const n = setTitle();
    if (lastNew >= 0 && n > lastNew) { toast('Новая бронь'); beep(); }
    lastNew = n; renderOrders();
  }
  function beep() { try { const a = new AudioContext(), o = a.createOscillator(); o.frequency.value = 880; o.connect(a.destination); o.start(); o.stop(a.currentTime + .15); } catch (e) {} }
  $('#orderFilter').addEventListener('click', e => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    filter = b.dataset.f;
    document.querySelectorAll('#orderFilter button').forEach(x => x.setAttribute('aria-pressed', x === b));
    renderOrders();
  });
  function renderOrders() {
    const list = orders.filter(o => filter === 'all' || (filter === 'active' ? ['new', 'ready'].includes(o.status) : ['done', 'cancel'].includes(o.status)));
    if (!list.length) { $('#orders').innerHTML = '<p class="blank">' + (filter === 'active' ? 'Активных броней нет. Новые появятся здесь сами — страница проверяет их каждые 30 секунд.' : 'Здесь пока пусто.') + '</p>'; return; }
    $('#orders').innerHTML = list.map(o => {
      const c = String(o.phone), isTg = /^@|[a-z]/i.test(c) && c.replace(/\D/g, '').length < 10;
      const link = isTg ? 'https://t.me/' + c.replace(/^@/, '') : 'tel:' + c.replace(/[^\d+]/g, '');
      const btns = [];
      if (o.status === 'new') btns.push('<button class="btn btn--juice" data-st="ready" data-n="' + o.num + '">Собрал</button>');
      if (o.status === 'ready') btns.push('<button class="btn btn--juice" data-st="done" data-n="' + o.num + '">Выдал</button>');
      if (o.status === 'new' || o.status === 'ready') btns.push('<button class="btn btn--ghost" data-st="cancel" data-n="' + o.num + '">Отменить</button>');
      else btns.push('<button class="btn btn--ghost" data-st="new" data-n="' + o.num + '">Вернуть в работу</button>');
      return '<article class="order" data-s="' + o.status + '">' +
        '<div class="order__top"><span class="order__num">№' + o.num + '</span><span class="order__st">' + (ST[o.status] || o.status) + '</span></div>' +
        '<div class="order__who">' + esc(o.name) + ', <a href="' + esc(link) + '" target="_blank" rel="noopener">' + esc(c) + '</a></div>' +
        '<div class="order__meta">Заберёт: ' + esc(o.when) + '. Создана ' + fmtDate(o.created) + (o.comment ? '<br>«' + esc(o.comment) + '»' : '') + '</div>' +
        '<ul>' + (o.items || []).map(i => '<li><span>' + esc(i.title) + ' × ' + i.qty + '</span><span>' + rub(i.qty * i.price) + '</span></li>').join('') + '</ul>' +
        '<div class="order__sum"><span>К оплате</span><span>' + rub(o.total) + '</span></div>' +
        '<div class="order__btns">' + btns.join('') + '</div></article>';
    }).join('');
  }
  $('#orders').addEventListener('click', async e => {
    const b = e.target.closest('[data-st]'); if (!b) return;
    const num = Number(b.dataset.n), st = b.dataset.st; b.disabled = true;
    try { await Store.setStatus(pass, num, st); const o = orders.find(x => x.num === num); if (o) o.status = st; lastNew = setTitle(); renderOrders(); toast('Бронь №' + num + ': ' + ST[st].toLowerCase()); }
    catch (x) { toast('Не сохранилось: ' + x.message); b.disabled = false; }
  });

  // ---------- товары ----------
  async function loadCatalog() {
    const d = await Store.catalog(); raw = d.catalog; ov = Object.assign({ gp: {}, off: {}, hide: {} }, d.overrides); settings = d.settings;
    rebuild();
    $('#admName').textContent = settings.name;
    const f = $('#shopForm'); Object.keys(settings).forEach(k => { if (f[k]) f[k].value = settings[k]; });
    $('#ptop').innerHTML = TOPS.map(t => '<option value="' + esc(t.key) + '">' + esc(t.title) + '</option>').join('');
    $('#ptop').value = ptop;
    const info = 'Каталог поставщика от ' + (raw.updated || '—') + ': ' + raw.products.length + ' позиций.';
    $('#syncInfo').textContent = info + ' Цены на сайте = цена поставщика + ' + settings.markup + '%. Нажмите на линейку, чтобы задать свою цену или убрать вкусы.';
    $('#syncHint').textContent = info + (Store.isDemo() ? ' В демо-режиме каталог берётся из файла; живое обновление заработает после подключения таблицы.' : ' Каталог обновляется сам каждые 6 часов, кнопка — обновить сейчас.');
    markupHint(); renderProducts();
  }
  function rebuild() { groups = Catalog.build(raw, ov, settings); }

  $('#ptop').onchange = e => { ptop = e.target.value; pshown = PAGE; renderProducts(); };
  let qt; $('#pq').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { pq = e.target.value.trim().toLowerCase(); pshown = PAGE; renderProducts(); }, 180); });
  $('#pmore').onclick = () => { pshown += PAGE; renderProducts(); };
  function renderProducts() {
    const list = groups.filter(g => pq ? (g.title + ' ' + g.brand + ' ' + g.variants.map(v => v.name).join(' ')).toLowerCase().includes(pq) : g.top === ptop);
    $('#ptable').innerHTML = list.length ? list.slice(0, pshown).map(g => {
      const offN = g.variants.length - g.live;
      return '<button class="prow' + (g.hidden ? ' hid' : '') + '" data-edit="' + g.gid + '">' +
        (g.img ? '<img src="' + esc(g.img) + '" alt="" loading="lazy">' : '<span class="ph"></span>') +
        '<span><b>' + esc(g.title) + '</b><small>' + esc(g.brand) + (g.brand ? ', ' : '') + (g.hidden ? 'скрыта' : g.live + ' ' + plural(g.live, 'вкус', 'вкуса', 'вкусов') + (offN ? ', ' + offN + ' убрано' : '')) + '</small></span>' +
        '<span class="pr">' + (g.min !== g.max ? 'от ' : '') + rub(g.min) + (g.customPrice ? '<small>своя цена</small>' : '<small style="color:var(--muted)">опт ' + rub(Math.min.apply(null, g.variants.map(v => v.base))) + '</small>') + '</span></button>';
    }).join('') : '<p class="blank">Ничего не нашлось.</p>';
    $('#pmore').hidden = list.length <= pshown;
  }
  $('#ptable').addEventListener('click', e => { const r = e.target.closest('[data-edit]'); if (r) openGroup(groups.find(g => g.gid === r.dataset.edit)); });

  const dlg = $('#pdlg'), pf = $('#pform');
  function openGroup(g) {
    editGid = g.gid;
    $('#pImg').src = g.img || ''; $('#pImg').hidden = !g.img;
    $('#pBrand').textContent = g.brand; $('#pdlgTitle').textContent = g.title;
    pf.price.value = ov.gp[g.gid] || '';
    const auto = Math.min.apply(null, g.variants.map(v => Catalog.priceOf(v.base, settings)));
    pf.price.placeholder = 'Автоматически: ' + auto;
    $('#pAuto').textContent = 'Оставьте пустым — будет цена поставщика + наценка (' + auto + ' ₽). Своя цена ставится на все вкусы линейки.';
    pf.hide.checked = !!ov.hide[g.gid];
    $('#vlist').innerHTML = g.variants.map(v =>
      '<li><label><input type="checkbox" data-v="' + v.id + '"' + (v.stock > 0 && !ov.off[v.id] ? ' checked' : '') + (v.stock > 0 ? '' : ' disabled') + '>' +
      esc(v.flavor || v.name) + '<small>' + (v.stock > 0 ? v.stock + ' шт.' : 'нет') + '</small></label></li>').join('');
    dlg.showModal();
  }
  $('#vAll').onclick = () => document.querySelectorAll('#vlist input:not(:disabled)').forEach(i => i.checked = true);
  $('#vNone').onclick = () => document.querySelectorAll('#vlist input').forEach(i => i.checked = false);
  pf.addEventListener('submit', async e => {
    e.preventDefault();
    const gid = editGid, price = Number(pf.price.value);
    if (price > 0) ov.gp[gid] = price; else delete ov.gp[gid];
    if (pf.hide.checked) ov.hide[gid] = 1; else delete ov.hide[gid];
    document.querySelectorAll('#vlist input').forEach(i => { if (i.checked || i.disabled) delete ov.off[i.dataset.v]; else ov.off[i.dataset.v] = 1; });
    try { await Store.saveOverrides(pass, ov); rebuild(); renderProducts(); dlg.close(); toast('Сохранено, на сайте уже видно'); }
    catch (x) { toast('Не сохранилось: ' + x.message); }
  });

  // ---------- настройки ----------
  function markupHint() {
    const f = $('#shopForm'), s = Object.assign({}, settings, { markup: f.markup.value, round: f.round.value });
    $('#markupHint').textContent = 'Пример: жидкость за 290 ₽ у поставщика будет стоить ' + Catalog.priceOf(290, s) + ' ₽, одноразка за 1 000 ₽ — ' + Catalog.priceOf(1000, s) + ' ₽.';
  }
  $('#shopForm').addEventListener('input', markupHint);
  $('#shopForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, s = {};
    Object.keys(DEFAULT_SETTINGS).forEach(k => { if (f[k]) s[k] = f[k].value.trim(); });
    s.markup = Number(s.markup) || 0; s.round = Number(s.round) || 1;
    try { await Store.saveSettings(pass, s); settings = s; rebuild(); renderProducts(); $('#admName').textContent = s.name; toast('Настройки сохранены'); }
    catch (x) { toast('Не сохранилось: ' + x.message); }
  });
  $('#syncBtn').onclick = async () => {
    const b = $('#syncBtn'); b.disabled = true; b.textContent = 'Обновляю…';
    try { const n = await Store.sync(pass); toast('Каталог обновлён: ' + n + ' позиций'); await loadCatalog(); }
    catch (x) { toast(x.message); }
    finally { b.disabled = false; b.textContent = 'Обновить из МоегоСклада'; }
  };
  $('#resetDemo').onclick = () => { if (confirm('Вернуть демо-настройки и удалить тестовые брони?')) { Store.resetDemo(); location.reload(); } };
})();
