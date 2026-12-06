(function () {
  const $ = s => document.querySelector(s);
  const PAGE = 24;
  let groups = [], byGid = {}, byVid = {}, settings = {};
  let top = 'ЖИДКОСТИ', brand = '', flavor = null, query = '', shown = PAGE, openGid = null;
  let cart = JSON.parse(localStorage.getItem('tk_cart') || '{}'); // id вкуса -> кол-во

  // ---------- 18+ ----------
  if (localStorage.getItem('tk_age') !== 'yes') { $('#age').hidden = false; document.body.style.overflow = 'hidden'; }
  $('#ageYes').onclick = () => { localStorage.setItem('tk_age', 'yes'); $('#age').hidden = true; document.body.style.overflow = ''; };
  $('#ageNo').onclick = () => { $('#ageNoText').hidden = false; $('.age__btns').hidden = true; };

  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 1600); }
  const priceText = g => (g.min !== g.max ? '<small>от</small>' : '') + rub(g.min);

  // ---------- загрузка ----------
  Store.catalog().then(d => {
    settings = d.settings;
    groups = Catalog.build(d.catalog, d.overrides, settings).filter(g => !g.hidden && g.live > 0);
    groups.forEach(g => { byGid[g.gid] = g; g.variants.forEach(v => byVid[v.id] = v); });
    Object.keys(cart).forEach(id => { if (!byVid[id] || !byVid[id].on) delete cart[id]; });
    const total = groups.reduce((s, g) => s + g.live, 0);
    $('#heroSub').textContent = Math.floor(total / 100) * 100 + '+ вкусов и устройств: жидкости, поды, одноразки. Выберите на сайте — соберу заказ к вашему приходу.';
    fillShop(); renderFlavors(); render(); renderCart();
  }).catch(e => { console.error(e); $('#grid').innerHTML = '<p class="empty">Каталог не загрузился. Обновите страницу.</p>'; });

  function fillShop() {
    document.title = settings.name + ' — жидкости, поды и одноразки';
    $('#logo').textContent = settings.name;
    $('#shopPickup').textContent = settings.pickup;
    $('#shopHours').textContent = settings.hours;
    $('#shopPhone').textContent = settings.phone;
    $('#shopPhone').href = 'tel:' + String(settings.phone).replace(/[^\d+]/g, '');
    const tg = String(settings.telegram || '').replace(/^@|https?:\/\/t\.me\//g, '');
    $('#shopTg').hidden = !tg; $('#shopTg').href = 'https://t.me/' + tg;
  }

  // ---------- фильтры ----------
  const matches = (g, v) => v.on &&
    (!query || (g.title + ' ' + v.name).toLowerCase().includes(query)) &&
    (!flavor || flavor.re.test(v.flavor || v.name));
  const filtering = () => !!(query || flavor);
  const hits = g => g.variants.filter(v => matches(g, v)).length;

  function renderFlavors() {
    $('#flavors').innerHTML = FLAVORS.map(f => {
      let n = 0; groups.forEach(g => g.variants.forEach(v => { if (v.on && f.re.test(v.flavor || v.name)) n++; }));
      return '<button class="flavor" style="--c:' + f.color + '" data-f="' + f.id + '" aria-pressed="' + (flavor === f) + '"><i></i>' + f.title + ' <small>' + n + '</small></button>';
    }).join('');
  }
  $('#flavors').addEventListener('click', e => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    const f = FLAVORS.find(x => x.id === b.dataset.f);
    flavor = flavor === f ? null : f;
    if (flavor) { top = 'ЖИДКОСТИ'; brand = ''; }
    shown = PAGE; renderFlavors(); render();
    if (flavor) $('#catalog').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });

  let qt;
  $('#q').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { query = e.target.value.trim().toLowerCase(); shown = PAGE; render(); }, 180); });
  $('#searchBtn').onclick = () => { $('#catalog').scrollIntoView(); setTimeout(() => $('#q').focus(), 50); };

  $('#tops').addEventListener('click', e => { const b = e.target.closest('[data-top]'); if (!b) return; top = b.dataset.top; brand = ''; shown = PAGE; render(); });
  $('#brands').addEventListener('click', e => { const b = e.target.closest('[data-brand]'); if (!b) return; brand = brand === b.dataset.brand ? '' : b.dataset.brand; shown = PAGE; render(); });
  $('#more').onclick = () => { shown += PAGE * 2; render(); };
  $('#status').addEventListener('click', e => { if (e.target.closest('[data-reset]')) { flavor = null; query = ''; $('#q').value = ''; renderFlavors(); render(); } });

  // ---------- каталог ----------
  function render() {
    const f = filtering();
    const pool = f ? groups.filter(g => hits(g) > 0) : groups;
    const counts = {}; pool.forEach(g => counts[g.top] = (counts[g.top] || 0) + 1);
    if (!counts[top]) { const best = TOPS.find(t => counts[t.key]); if (best) top = best.key; }

    $('#tops').innerHTML = TOPS.filter(t => counts[t.key] || (!f && groups.some(g => g.top === t.key))).map(t =>
      '<button role="tab" data-top="' + esc(t.key) + '" aria-selected="' + (t.key === top) + '">' + esc(t.title) + (f ? '<sup>' + counts[t.key] + '</sup>' : '') + '</button>').join('');

    const inTop = pool.filter(g => g.top === top);
    const brands = [...new Set(inTop.map(g => g.brand).filter(Boolean))];
    $('#brands').innerHTML = brands.length > 1 ? brands.map(b => '<button data-brand="' + esc(b) + '" aria-pressed="' + (b === brand) + '">' + esc(b) + '</button>').join('') : '';
    const list = inTop.filter(g => !brand || g.brand === brand);

    let st = list.length + ' ' + plural(list.length, 'линейка', 'линейки', 'линеек');
    if (f) {
      const n = list.reduce((s, g) => s + hits(g), 0);
      st = (flavor ? flavor.title : '«' + esc(query) + '»') + ': ' + n + ' ' + plural(n, 'вкус', 'вкуса', 'вкусов') + ' в ' + list.length + ' ' + plural(list.length, 'линейке', 'линейках', 'линейках') + '<button data-reset>Сбросить</button>';
    }
    $('#status').innerHTML = pool.length ? st : '';

    if (!pool.length) {
      $('#grid').innerHTML = '<p class="empty">Ничего не нашлось. Попробуйте другое слово — например, «манго» или «XROS» — или напишите мне, привезу под заказ.</p>';
      $('#more').hidden = true; return;
    }
    $('#grid').innerHTML = list.slice(0, shown).map(card).join('');
    $('#more').hidden = list.length <= shown;
  }
  function inCart(g) { return g.variants.reduce((s, v) => s + (cart[v.id] || 0), 0); }
  function card(g) {
    const n = inCart(g), h = filtering() ? hits(g) : 0;
    const count = g.variants.length > 1
      ? (h ? '<em>' + h + '</em> из ' + g.live : g.live) + ' ' + plural(g.live, 'вкус', 'вкуса', 'вкусов')
      : 'В наличии';
    return '<button class="card" data-gid="' + g.gid + '">' +
      '<span class="card__img">' + (g.img ? '<img src="' + esc(g.img) + '" alt="" loading="lazy" decoding="async">' : '<b>' + esc(g.title.charAt(0)) + '</b>') + '</span>' +
      '<span class="card__body"><span class="card__brand">' + esc(g.brand) + '</span><span class="card__title">' + esc(g.title) + '</span>' +
      '<span class="card__n">' + count + '</span>' +
      '<span class="card__foot"><span class="card__price">' + priceText(g) + '</span>' +
      (n ? '<span class="card__in">' + n + ' в брони</span>' : '<span class="card__plus" aria-hidden="true">+</span>') + '</span></span></button>';
  }
  $('#grid').addEventListener('click', e => {
    const c = e.target.closest('[data-gid]'); if (!c) return;
    const g = byGid[c.dataset.gid];
    if (g.variants.length === 1) { add(g.variants[0].id); return; }
    openLine(g);
  });
  $('#grid').addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.replaceWith(Object.assign(document.createElement('b'), { textContent: '·' })); }, true);

  // ---------- линейка ----------
  const lineDlg = $('#line');
  function openLine(g) {
    openGid = g.gid; $('#lineQ').value = '';
    $('#lineImg').src = g.img || 'data:image/gif;base64,R0lGODlhAQABAAAAACw='; $('#lineImg').hidden = !g.img;
    $('#lineBrand').textContent = g.brand;
    $('#lineTitle').textContent = g.title;
    $('#linePrice').innerHTML = priceText(g).replace(/<\/?small>/g, '');
    $('#lineSearchBox').hidden = g.live < 12;
    renderVariants(); lineDlg.showModal();
  }
  function renderVariants() {
    const g = byGid[openGid]; if (!g) return;
    const lq = $('#lineQ').value.trim().toLowerCase();
    let vs = g.variants.filter(v => v.on && (!lq || v.name.toLowerCase().includes(lq)));
    if (filtering()) vs.sort((a, b) => matches(g, b) - matches(g, a));
    $('#variants').innerHTML = vs.length ? vs.map(v => {
      const n = cart[v.id] || 0;
      return '<li class="' + (filtering() && matches(g, v) ? 'hit' : '') + '"><span>' + esc(v.flavor || v.name) + (g.min !== g.max ? '<small>' + rub(v.price) + '</small>' : '') + '</span>' +
        (n ? '<span class="step"><button data-dec="' + v.id + '" aria-label="Меньше">−</button><b>' + n + '</b><button data-add="' + v.id + '" aria-label="Больше">+</button></span>'
           : '<button class="add" data-add="' + v.id + '">Отложить</button>') + '</li>';
    }).join('') : '<li>Такого вкуса нет. Попробуйте другое слово.</li>';
  }
  $('#lineQ').addEventListener('input', renderVariants);
  $('#lineDone').onclick = () => lineDlg.close();
  lineDlg.addEventListener('close', () => { openGid = null; });

  // ---------- корзина ----------
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-add]'), d = e.target.closest('[data-dec]'), c = e.target.closest('[data-close]');
    if (a) add(a.dataset.add, true);
    if (d) dec(d.dataset.dec);
    if (c) c.closest('dialog').close();
  });
  document.querySelectorAll('dialog').forEach(dl => dl.addEventListener('click', e => { if (e.target === dl) dl.close(); }));

  function save() { localStorage.setItem('tk_cart', JSON.stringify(cart)); }
  function refresh() { save(); render(); renderCart(); if (openGid) renderVariants(); }
  function add(id, quiet) {
    const v = byVid[id]; if (!v || !v.on) return;
    cart[id] = (cart[id] || 0) + 1;
    if (!quiet) toast((v.flavor ? byGid[v.gid].title + ', ' + v.flavor : v.name) + ' — в брони');
    const b = $('#cartBtn'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
    refresh();
  }
  function dec(id) { if (!cart[id]) return; if (--cart[id] <= 0) delete cart[id]; refresh(); }
  function totals() {
    let n = 0, sum = 0;
    Object.keys(cart).forEach(id => { const v = byVid[id]; if (v) { n += cart[id]; sum += cart[id] * v.price; } });
    return { n, sum };
  }
  function renderCart() {
    const { n, sum } = totals();
    $('#cartCount').textContent = n || '';
    $('#bar').hidden = !n;
    $('#barText').textContent = n + ' ' + plural(n, 'товар', 'товара', 'товаров') + ' на ' + rub(sum);
    $('#cartTotal').textContent = rub(sum);
    $('#cartEmpty').hidden = !!n;
    $('#orderForm').hidden = !n;
    $('#cartList').innerHTML = Object.keys(cart).map(id => {
      const v = byVid[id]; if (!v) return ''; const g = byGid[v.gid];
      return '<li>' + (g.img ? '<img src="' + esc(g.img) + '" alt="">' : '<span class="ph"></span>') +
        '<div><b>' + esc(v.flavor ? g.title : v.name) + '</b><small>' + (v.flavor ? esc(v.flavor) + ', ' : '') + rub(v.price) + '</small></div>' +
        '<span class="step"><button data-dec="' + id + '" aria-label="Меньше">−</button><b>' + cart[id] + '</b><button data-add="' + id + '" aria-label="Больше">+</button></span></li>';
    }).join('');
  }

  // ---------- оформление ----------
  const sheet = $('#sheet');
  function openSheet() { $('#cartView').hidden = false; $('#doneView').hidden = true; $('#formErr').hidden = true; sheet.showModal(); }
  $('#cartBtn').onclick = openSheet;
  $('#barBtn').onclick = openSheet;

  $('#orderForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, err = $('#formErr');
    const showErr = t => { err.textContent = t; err.hidden = false; };
    const contact = f.phone.value.trim();
    err.hidden = true;
    if (!totals().n) return showErr('Бронь пустая — сначала выберите вкус в каталоге.');
    if (!f.name.value.trim()) return showErr('Напишите имя — так я пойму, чья бронь.');
    if (contact.replace(/\D/g, '').length < 10 && !/^@?[a-z0-9_]{4,}$/i.test(contact)) return showErr('Оставьте телефон (10–11 цифр) или ник в Telegram.');
    if (!f.agree.checked) return showErr('Отметьте галочку: бронь только для совершеннолетних.');
    const btn = $('#submitBtn'); btn.disabled = true; btn.textContent = 'Отправляем…';
    const order = {
      name: f.name.value.trim(), phone: contact, when: f.when.value, comment: f.comment.value.trim(),
      items: Object.keys(cart).map(id => { const v = byVid[id], g = byGid[v.gid]; return { id, title: v.flavor ? g.title + ' — ' + v.flavor : v.name, qty: cart[id], price: v.price }; }),
      total: totals().sum
    };
    try {
      const saved = await Store.placeOrder(order);
      cart = {}; refresh(); f.reset();
      $('#doneNum').textContent = '№' + saved.num;
      $('#doneText').textContent = settings.note || '';
      $('#cartView').hidden = true; $('#doneView').hidden = false;
    } catch (x) {
      showErr('Бронь не отправилась: ' + x.message + '. Проверьте интернет и нажмите ещё раз или позвоните: ' + settings.phone);
    } finally { btn.disabled = false; btn.textContent = 'Отложить заказ'; }
  });
})();
