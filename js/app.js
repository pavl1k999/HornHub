/* ============================================================
   FLY CLOUD — магазин (Telegram Mini App)
   Экраны: Небо (главная) · Каталог · Избранное · Корзина · Профиль
   + страница линейки, оформление, «заказ отправлен», мои заказы.
   Настройки — в js/config.js, тексты — в js/i18n.js.
   ============================================================ */
(function () {
  'use strict';

  const CFG = window.FC_CONFIG || {};
  const FC = window.FC;
  const I18N = FC.I18N;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const MAX_QTY = 50;
  const ROOTS = ['home', 'catalog', 'fav', 'cart', 'profile'];

  /* ── Telegram ─────────────────────────────────────────── */
  const tg = (window.Telegram && window.Telegram.WebApp) || null;
  const inTg = Boolean(tg && tg.initData);
  const tgOk = (v) => { try { return inTg && tg.isVersionAtLeast(v); } catch (e) { return false; } };
  const tgUser = (inTg && tg.initDataUnsafe && tg.initDataUnsafe.user) || null;
  const isOwner = Boolean(tgUser) && (CFG.owners || []).map(Number).includes(Number(tgUser.id));
  const nativeMain = tgOk('6.1');
  const nativeBack = tgOk('6.1');

  function haptic(kind) {
    if (!tgOk('6.1')) return;
    try {
      const h = tg.HapticFeedback;
      if (kind === 'select') h.selectionChanged();
      else if (kind === 'success' || kind === 'warning' || kind === 'error') h.notificationOccurred(kind);
      else h.impactOccurred(kind || 'light');
    } catch (e) { /* старый Telegram */ }
  }

  /* ── Хранилище: телефон + облако Telegram ──────────────── */
  // Корзина, избранное и заказы дублируются в облако Telegram — переживают
  // очистку данных и переезжают на другие устройства покупателя.
  const SYNCED = ['cart', 'fav', 'orders'];
  const store = {
    get(k, fallback) {
      try { const v = JSON.parse(localStorage.getItem('fc:' + k)); return v == null ? fallback : v; } catch (e) { return fallback; }
    },
    set(k, v) {
      try { localStorage.setItem('fc:' + k, JSON.stringify(v)); } catch (e) { /* приватный режим */ }
      if (SYNCED.includes(k) && tgOk('6.9')) {
        const s = JSON.stringify(v);
        if (s.length < 4000) try { tg.CloudStorage.setItem(k, s); } catch (e) { /* нет облака */ }
      }
    },
  };

  function pullCloud(done) {
    if (!tgOk('6.9') || !tg.CloudStorage) { done({}); return; }
    let finished = false;
    const finish = (v) => { if (!finished) { finished = true; done(v || {}); } };
    setTimeout(() => finish({}), 1500);
    try { tg.CloudStorage.getItems(SYNCED, (err, values) => finish(err ? {} : values)); } catch (e) { finish({}); }
  }

  /* ── Каталог ──────────────────────────────────────────── */
  let CAT = FC.buildCatalog(CFG.catalog || []);
  let catalogAt = 0, catalogCheckedAt = 0, catalogSig = '';

  (function useCachedSheet() {
    if (!CFG.sheetUrl) return;
    const c = store.get('sheet', null);
    if (c && c.url === CFG.sheetUrl && Array.isArray(c.lines) && c.lines.length) {
      CAT = FC.buildCatalog(c.lines);
      catalogAt = c.at || 0;
      catalogSig = JSON.stringify(c.lines);
    }
  })();

  async function refreshSheet() {
    if (!CFG.sheetUrl) return;
    catalogCheckedAt = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const res = await fetch(FC.sheetCsvUrl(CFG.sheetUrl), { cache: 'no-store', signal: ctrl.signal });
      if (!res.ok) throw new Error('ответ ' + res.status);
      const text = await res.text();
      if (/^\s*</.test(text)) throw new Error('пришла страница вместо таблицы — проверьте, что таблица опубликована');
      const { lines, problems } = FC.linesFromSheet(FC.parseCsv(text));
      problems.forEach((p) => console.warn('[таблица]', p));
      if (!lines.length) throw new Error('в таблице нет товаров — оставляю прежний каталог');
      catalogAt = Date.now();
      store.set('sheet', { url: CFG.sheetUrl, lines, at: catalogAt });
      const sig = JSON.stringify(lines);
      if (sig !== catalogSig) {
        catalogSig = sig;
        CAT = FC.buildCatalog(lines);
        tidyAfterCatalog();
        rerender();
        syncBadges();
      }
    } catch (err) {
      console.warn('[таблица] не обновилась:', err.message);
    } finally {
      clearTimeout(timer);
    }
  }

  function tidyAfterCatalog() {
    const before = S.cart.length;
    S.cart = S.cart.filter((i) => CAT.variants.has(i.key));
    if (S.cart.length !== before) store.set('cart', S.cart);
    [...S.fav].forEach((k) => { if (!CAT.variants.has(k)) S.fav.delete(k); });
    if (cur().v === 'line' && !CAT.byId.has(cur().id)) stack = [{ v: 'catalog' }];
  }

  /* ── Состояние ────────────────────────────────────────── */
  function detectLang() {
    const saved = store.get('lang', null);
    if (I18N[saved]) return saved;
    const code = String((tgUser && tgUser.language_code) || navigator.language || '').toLowerCase();
    if (code.startsWith('uk')) return 'ua';
    if (code.startsWith('en')) return 'en';
    return 'ru';
  }

  const currencies = (CFG.currency && CFG.currency.list) || { PLN: { rate: 1, symbol: 'zł', decimals: 0 } };
  const baseCur = (CFG.currency && CFG.currency.base) || Object.keys(currencies)[0];

  const S = {
    lang: detectLang(),
    cur: currencies[store.get('cur', '')] ? store.get('cur', '') : baseCur,
    theme: ['auto', 'day', 'night'].includes(store.get('theme', '')) ? store.get('theme', '') : 'auto',
    cart: [],
    fav: new Set(),
    orders: [],
    form: Object.assign({ method: '', zone: '', point: '', slot: 'asap', pay: '', address: '', comment: '' }, store.get('form', {})),
    f: { cat: 'all', tastes: [], q: '' },
  };

  function readCart(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    return raw
      .map((x) => ({ key: String(x && x.key), qty: Math.min(MAX_QTY, Math.max(1, parseInt(x && x.qty, 10) || 1)) }))
      .filter((x) => CAT.variants.has(x.key) && !seen.has(x.key) && seen.add(x.key));
  }
  const readFav = (raw) => new Set((Array.isArray(raw) ? raw : []).map(String).filter((k) => CAT.variants.has(k)));
  S.cart = readCart(store.get('cart', []));
  S.fav = readFav(store.get('fav', []));
  S.orders = Array.isArray(store.get('orders', [])) ? store.get('orders', []) : [];

  /* ── Тексты и форматирование ──────────────────────────── */
  function tl(lang, key, vars) {
    const pick = (dict) => key.split('.').reduce((o, k) => (o == null ? o : o[k]), dict);
    let s = pick(I18N[lang]);
    if (s == null) s = pick(I18N.ru);
    if (s == null) return key;
    if (vars && typeof s === 'string') Object.keys(vars).forEach((k) => { s = s.split(`{${k}}`).join(vars[k]); });
    return s;
  }
  const t = (key, vars) => tl(S.lang, key, vars);

  function pluralIn(lang, n, key) {
    const forms = tl(lang, 'plural.' + key);
    if (!Array.isArray(forms)) return '';
    if (forms.length === 2) return n === 1 ? forms[0] : forms[1];
    const a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return forms[0];
    if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return forms[1];
    return forms[2];
  }
  const plural = (n, key) => `${n} ${pluralIn(S.lang, n, key)}`;

  function moneyIn(lang, value, code) {
    const c = currencies[code] || currencies[baseCur];
    const n = (value * c.rate).toLocaleString(tl(lang, 'locale'), { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals });
    return `${n} ${c.symbol}`;
  }
  const money = (v) => moneyIn(S.lang, v, S.cur);

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (name, cls) => `<svg class="i${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const reducedMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tasteById = Object.fromEntries(FC.TASTES.map((x) => [x.id, x]));
  const CAT_ICON = { all: 'grid', liquid: 'drop', disposable: 'bolt', pod: 'device', cartridge: 'cartridge' };

  // Фото из таблицы не загрузилось — показываем облачную обложку
  window.fcImgFail = function (img) {
    img.onerror = null;
    const v = CAT.variants.get(img.dataset.key);
    if (v) img.src = FC.coverArt(v);
  };
  const img = (v, cls, lazy) => `<img class="${cls || ''}" src="${esc(FC.artOf(v))}" data-key="${esc(v.key)}" alt="${esc(v.line.name + ' · ' + v.name)}"
    ${lazy === false ? '' : 'loading="lazy"'} decoding="async" onerror="fcImgFail(this)">`;

  /* ── Корзина: расчёты ─────────────────────────────────── */
  const qtyOf = (key) => (S.cart.find((i) => i.key === key) || {}).qty || 0;

  function totals() {
    let count = 0, sum = 0, full = 0;
    S.cart.forEach(({ key, qty }) => {
      const v = CAT.variants.get(key);
      if (!v || !v.inStock) return;
      count += qty;
      sum += v.price * qty;
      full += (v.oldPrice || v.price) * qty;
    });
    return { count, sum, full, saved: full - sum };
  }

  const delivery = CFG.delivery || {};
  const zones = () => (delivery.courier && delivery.courier.zones) || [];
  const points = () => (delivery.pickup && delivery.pickup.points) || [];
  const methods = () => [delivery.courier ? 'courier' : null, delivery.pickup ? 'pickup' : null].filter(Boolean);
  const freeFrom = () => Number(delivery.courier && delivery.courier.freeFrom) || 0;
  const minOrder = () => Number(delivery.minOrder) || 0;

  function deliveryFee(sum) {
    if (S.form.method !== 'courier') return 0;
    const z = zones().find((x) => x.name === S.form.zone);
    if (!z) return 0;
    if (freeFrom() && sum >= freeFrom()) return 0;
    return Number(z.fee) || 0;
  }

  /* ── Навигация ────────────────────────────────────────── */
  let stack = [{ v: 'home' }];
  const rootScroll = {};
  const cur = () => stack[stack.length - 1];
  let sky = null;

  const screen = $('#screen');

  function saveScroll() {
    const top = cur();
    top.scroll = window.scrollY;
    if (stack.length === 1) rootScroll[top.v] = window.scrollY;
  }

  function go(v, params) {
    saveScroll();
    stack.push(Object.assign({ v }, params || {}));
    render('push');
  }

  function tab(v) {
    if (stack.length === 1 && cur().v === v) {
      window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
      return;
    }
    saveScroll();
    stack = [{ v, scroll: rootScroll[v] || 0 }];
    render('tab');
  }

  function back() {
    if (overlay.open) { overlay.close(); return; }
    if (stack.length > 1) { stack.pop(); render('pop'); }
    else if (cur().v !== 'home') tab('home');
  }

  function render(dir) {
    const top = cur();
    if (sky) { sky.destroy(); sky = null; }
    if (top.v === 'cart' || top.v === 'checkout' || top.v === 'done') hideToast();
    screen.innerHTML = VIEWS[top.v](top);
    screen.dataset.view = top.v;
    document.body.classList.toggle('has-tabs', ROOTS.includes(top.v));
    document.body.classList.toggle('is-pushed', !ROOTS.includes(top.v));
    if (AFTER[top.v]) AFTER[top.v](top);
    window.scrollTo(0, dir === 'push' ? 0 : top.scroll || 0);
    if (dir && !reducedMotion()) {
      screen.classList.remove('anim-push', 'anim-pop', 'anim-tab');
      void screen.offsetWidth;
      screen.classList.add('anim-' + dir);
    }
    syncTabs();
    syncBack();
    syncMain();
  }

  // Перерисовать текущий экран, не сбивая прокрутку (смена языка, валюты, каталога)
  function rerender() {
    if (!screen.dataset.view) return;
    const y = window.scrollY;
    const top = cur();
    if (top.v === 'home' && sky) {
      // небо не трогаем — только остальное
      $('#homeBody').innerHTML = homeBody();
      $('#heroCopy').innerHTML = heroCopy();
    } else {
      if (sky) { sky.destroy(); sky = null; }
      screen.innerHTML = VIEWS[top.v](top);
      if (AFTER[top.v]) AFTER[top.v](top);
    }
    window.scrollTo(0, y);
    syncTabs();
    syncMain();
  }

  function syncTabs() {
    const root = stack[0].v;
    $$('#tabbar [data-tab]').forEach((b) => {
      const on = b.dataset.tab === root;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }

  function syncBack() {
    if (!nativeBack) return;
    try { (stack.length > 1 || overlay.open) ? tg.BackButton.show() : tg.BackButton.hide(); } catch (e) { /* нет кнопки */ }
  }

  /* ── Главная кнопка: в Telegram — родная, в браузере — своя внизу ── */
  const dock = $('#dock');
  const dockBtn = $('#dockBtn');
  const main = {
    cur: null,
    handler: null,
    set(m) {
      this.cur = m;
      if (nativeMain) {
        const MB = tg.MainButton;
        try {
          if (!m) { MB.hide(); return; }
          MB.setParams({
            text: m.text,
            color: m.disabled ? cssVar('--muted-btn') : cssVar('--accent'),
            text_color: '#ffffff',
            is_active: !m.disabled,
            is_visible: true,
          });
          if (m.progress) MB.showProgress(false); else MB.hideProgress();
        } catch (e) { /* старый Telegram */ }
        return;
      }
      dock.hidden = !m;
      document.body.classList.toggle('has-dock', Boolean(m));
      if (!m) return;
      dockBtn.querySelector('span').textContent = m.text;
      dockBtn.disabled = Boolean(m.disabled);
      dockBtn.classList.toggle('is-busy', Boolean(m.progress));
    },
    click() {
      const m = this.cur;
      if (!m || m.disabled || m.progress) return;
      m.onClick();
    },
  };
  if (nativeMain) try { tg.MainButton.onClick(() => main.click()); } catch (e) { /* нет кнопки */ }
  dockBtn.addEventListener('click', () => main.click());

  function syncMain() {
    if (overlay.open) { main.set(null); return; }
    const f = MAIN[cur().v];
    main.set(f ? f(cur()) : null);
  }

  /* ── Значки на вкладках ───────────────────────────────── */
  function syncBadges(bump) {
    const { count } = totals();
    const cb = $('#cartBadge');
    cb.hidden = !count;
    cb.textContent = count > 99 ? '99+' : count;
    if (bump && count && !reducedMotion()) {
      cb.classList.remove('pop');
      void cb.offsetWidth;
      cb.classList.add('pop');
    }
    const fb = $('#favBadge');
    fb.hidden = !S.fav.size;
    fb.textContent = S.fav.size;
  }

  /* ── Общие кусочки разметки ───────────────────────────── */
  function priceHTML(price, old, from) {
    return `<span class="pr">${from ? `<small>${esc(t('from'))}</small> ` : ''}<b>${money(price)}</b>${old ? ` <s>${money(old)}</s>` : ''}</span>`;
  }

  const badgeHTML = (b) => (b ? `<span class="badge badge-${esc(b)}">${esc(t('badge.' + b))}</span>` : '');

  function dotsHTML(line, max) {
    const list = line.variants.slice(0, max || 7);
    const more = line.variants.length - list.length;
    return `<span class="dots" aria-hidden="true">${list.map((v) =>
      `<i style="--c1:${v.colors[0]};--c2:${v.colors[1]}"${v.inStock ? '' : ' class="off"'}></i>`).join('')}${more > 0 ? `<em>+${more}</em>` : ''}</span>`;
  }

  const variantWord = (cat) => (FC.FLAVORED.includes(cat) ? 'flavors' : cat === 'pod' ? 'colors' : 'options');

  function stepper(key, qty, cls) {
    return `<div class="stp ${cls || ''}" data-key="${esc(key)}">
      <button type="button" data-do="dec" aria-label="${esc(t('less'))}">${icon('minus')}</button>
      <output aria-live="polite">${qty}</output>
      <button type="button" data-do="inc" aria-label="${esc(t('more'))}" ${qty >= MAX_QTY ? 'disabled' : ''}>${icon('plus')}</button>
    </div>`;
  }

  function ctaInner(v) {
    if (!v.inStock) return `<span class="cta-out">${esc(t('soldOutShort'))}</span>`;
    const q = qtyOf(v.key);
    if (!q) return `<button type="button" class="cta-add" data-do="add" data-key="${esc(v.key)}" aria-label="${esc(t('addToCart'))}: ${esc(v.name)}">${icon('plus')}</button>`;
    return stepper(v.key, q, 'sm');
  }
  const cta = (v) => `<div class="cta" data-cta="${esc(v.key)}">${ctaInner(v)}</div>`;

  function refreshCta(key) {
    const v = CAT.variants.get(key);
    if (!v) return;
    $$(`[data-cta="${CSS.escape(key)}"]`).forEach((el) => { el.innerHTML = ctaInner(v); });
  }

  function tasteChips(v) {
    return v.tastes.map((id) => `<span class="tchip">${tasteById[id].emoji} ${esc(t('taste.' + id))}</span>`).join('');
  }

  function vRow(v) {
    return `<div class="vrow${v.inStock ? '' : ' is-out'}" data-key="${esc(v.key)}">
      <button type="button" class="vrow-art" data-do="open" data-id="${esc(v.line.id)}" data-key="${esc(v.key)}" tabindex="-1" aria-hidden="true">${img(v)}</button>
      <button type="button" class="vrow-info" data-do="open" data-id="${esc(v.line.id)}" data-key="${esc(v.key)}">
        <span class="vrow-line">${esc(v.line.name)}</span>
        <span class="vrow-name">${esc(v.name)}</span>
        <span class="vrow-meta">${priceHTML(v.price, v.oldPrice)}${v.tastes.length ? `<span class="vrow-tastes" aria-hidden="true">${v.tastes.map((id) => tasteById[id].emoji).join('')}</span>` : ''}</span>
      </button>
      ${cta(v)}
    </div>`;
  }

  function lineCard(line) {
    return `<button type="button" class="lcard" data-do="open" data-id="${esc(line.id)}">
      <span class="lcard-art">${img(line.cover)}${line.off ? `<span class="off">−${line.off}%</span>` : ''}</span>
      <span class="lcard-body">
        <span class="lcard-top"><span class="lcard-cat">${esc(t('cat.' + line.category))}${line.spec ? ` · ${esc(line.spec)}` : ''}</span>${badgeHTML(line.badge)}</span>
        <span class="lcard-name">${esc(line.name)}</span>
        <span class="lcard-mid">${dotsHTML(line)}<span class="lcard-count">${esc(plural(line.variants.length, variantWord(line.category)))}</span></span>
        <span class="lcard-foot">${priceHTML(line.minPrice, line.oldPrice, line.minPrice !== line.maxPrice)}${line.inStock ? '' : `<span class="lcard-out">${esc(t('soldOut'))}</span>`}</span>
      </span>
      ${icon('chevron', 'lcard-go')}
    </button>`;
  }

  function tile(line) {
    return `<button type="button" class="tile" data-do="open" data-id="${esc(line.id)}">
      <span class="tile-art">${img(line.cover)}${badgeHTML(line.badge)}</span>
      <span class="tile-name">${esc(line.name)}</span>
      <span class="tile-meta">${esc(plural(line.variants.length, variantWord(line.category)))}</span>
      ${priceHTML(line.minPrice, line.oldPrice, line.minPrice !== line.maxPrice)}
    </button>`;
  }

  function pageHead(title, sub, extra) {
    return `<header class="phead">
      ${stack.length > 1 ? `<button type="button" class="ibtn phead-back" data-do="back" aria-label="${esc(t('back'))}">${icon('back')}</button>` : ''}
      <div class="phead-text"><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div>
      ${extra || ''}
    </header>`;
  }

  function emptyHTML(kind, title, text, btn) {
    return `<div class="empty">
      <div class="empty-art" aria-hidden="true">
        <svg class="empty-cloud" viewBox="0 0 48 32"><use href="#cloud-shape"/></svg>
        ${icon(kind, 'empty-ico')}
      </div>
      <h2>${esc(title)}</h2>
      <p>${esc(text)}</p>
      ${btn || ''}
    </div>`;
  }

  function footerHTML() {
    const upd = catalogAt
      ? `<p class="foot-upd">${esc(t('updated', { time: new Date(catalogAt).toLocaleString(t('locale'), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) }))}</p>`
      : '';
    return `<footer class="foot">
      <div class="foot-logo"><svg viewBox="0 0 64 40" aria-hidden="true"><use href="#logo-mark"/></svg><span>Fly Cloud</span></div>
      <p>${esc(t('ageNote'))}</p>${upd}
    </footer>`;
  }

  /* ── Экран: Небо (главная) ────────────────────────────── */
  function heroCopy() {
    const phase = FC.skyPhase();
    return `<p class="hero-greet">${esc(t('greet.' + phase))}</p>
      <h1 class="wordmark"><span>Fly</span><span>Cloud</span></h1>
      <p class="hero-tag">${esc(t('heroTag'))}</p>`;
  }

  function homeBody() {
    const cats = FC.CATEGORIES.map((c) => {
      const lines = CAT.lines.filter((l) => l.category === c);
      if (!lines.length) return '';
      const n = lines.reduce((s, l) => s + l.variants.length, 0);
      const min = Math.min(...lines.map((l) => l.minPrice));
      return `<button type="button" class="ctile ctile-${c}" data-do="cat" data-cat="${c}">
        <svg class="ctile-cloud" viewBox="0 0 48 32" aria-hidden="true"><use href="#cloud-shape"/></svg>
        <span class="ctile-ico">${icon(CAT_ICON[c])}</span>
        <span class="ctile-name">${esc(t('cat.' + c))}</span>
        <span class="ctile-meta">${esc(plural(n, 'positions'))} · ${esc(t('from'))} ${money(min)}</span>
      </button>`;
    }).join('');

    const used = new Set();
    CAT.variants.forEach((v) => v.tastes.forEach((x) => used.add(x)));
    const tastes = FC.TASTES.filter((x) => used.has(x.id)).map((x) =>
      `<button type="button" class="tbubble" data-do="taste-go" data-taste="${x.id}"><span aria-hidden="true">${x.emoji}</span>${esc(t('taste.' + x.id))}</button>`).join('');

    const rail = (badge, title) => {
      const list = CAT.lines.filter((l) => l.badge === badge);
      if (!list.length) return '';
      return `<section class="block">
        <div class="block-head"><h2>${esc(title)}</h2></div>
        <div class="rail">${list.map(tile).join('')}</div>
      </section>`;
    };

    const steps = ['how1', 'how2', 'how3'].map((k, i) =>
      `<li><span class="how-n">${i + 1}</span><span><b>${esc(t(k + 't'))}</b>${esc(t(k))}</span></li>`).join('');

    return `
      <button type="button" class="sfake" data-do="search">${icon('search')}<span>${esc(t('searchPh'))}</span></button>
      ${isOwner && maintenanceOn() ? `<p class="owner-note">${icon('info')} ${esc(t('ownerNote'))}</p>` : ''}
      <section class="block">
        <div class="block-head"><h2>${esc(t('categories'))}</h2></div>
        <div class="ctiles">${cats}</div>
      </section>
      ${tastes ? `<section class="block">
        <div class="block-head"><h2>${esc(t('byTaste'))}</h2><p>${esc(t('byTasteSub'))}</p></div>
        <div class="tbubbles">${tastes}</div>
      </section>` : ''}
      ${rail('hit', t('hits'))}
      ${rail('new', t('news'))}
      <section class="block">
        <div class="block-head"><h2>${esc(t('howTitle'))}</h2></div>
        <ol class="how">${steps}</ol>
      </section>
      ${footerHTML()}`;
  }

  function vHome() {
    return `<section class="hero" id="hero">
        <div class="hero-copy" id="heroCopy">${heroCopy()}</div>
        <p class="hero-hint">${icon('sparkle')}<span>${esc(t('heroHint'))}</span></p>
      </section>
      <div class="home" id="homeBody">${homeBody()}</div>`;
  }

  function mountHomeSky() {
    const hero = $('#hero');
    if (!hero || !FC.mountSky) return;
    try {
      sky = FC.mountSky(hero, { onPuff: () => haptic('soft') });
      hero.dataset.phase = sky.phase;
    } catch (e) { console.error(e); }
  }

  /* ── Экран: Каталог ───────────────────────────────────── */
  function catalogTools() {
    const f = S.f;
    const cats = ['all', ...FC.CATEGORIES.filter((c) => CAT.lines.some((l) => l.category === c))];
    const showTastes = f.cat === 'all' || FC.FLAVORED.includes(f.cat);
    const used = new Set();
    CAT.variants.forEach((v) => { if (f.cat === 'all' || v.category === f.cat) v.tastes.forEach((x) => used.add(x)); });
    return `
      <label class="search">${icon('search')}
        <input id="q" type="search" enterkeyhint="search" autocomplete="off" spellcheck="false"
          placeholder="${esc(t('searchPh'))}" value="${esc(f.q)}" aria-label="${esc(t('search'))}">
        <button type="button" class="search-x" data-do="q-clear" aria-label="${esc(t('clear'))}" ${f.q ? '' : 'hidden'}>${icon('x')}</button>
      </label>
      <div class="seg-scroll" role="tablist" aria-label="${esc(t('categories'))}">${cats.map((c) =>
        `<button type="button" role="tab" class="segb${f.cat === c ? ' on' : ''}" aria-selected="${f.cat === c}" data-do="filter-cat" data-cat="${c}">${icon(CAT_ICON[c])}<span>${esc(t('cat.' + c))}</span></button>`).join('')}</div>
      ${showTastes && used.size ? `<div class="taste-scroll" aria-label="${esc(t('byTaste'))}">${FC.TASTES.filter((x) => used.has(x.id) || f.tastes.includes(x.id)).map((x) =>
        `<button type="button" class="tpill${f.tastes.includes(x.id) ? ' on' : ''}" aria-pressed="${f.tastes.includes(x.id)}" data-do="filter-taste" data-taste="${x.id}"><span aria-hidden="true">${x.emoji}</span>${esc(t('taste.' + x.id))}</button>`).join('')}</div>` : ''}`;
  }

  function searchable(v) {
    return `${v.search} ${FC.norm(t('cat.' + v.category))} ${v.tastes.map((x) => FC.norm(t('taste.' + x))).join(' ')}`;
  }

  function catalogResults() {
    const f = S.f;
    const match = FC.matcher(f.q);
    const inCat = (cat) => f.cat === 'all' || cat === f.cat;

    if (!match && !f.tastes.length) {
      const lines = CAT.lines.filter((l) => inCat(l.category))
        .sort((a, b) => (Boolean(b.inStock) - Boolean(a.inStock)) || (a.order - b.order));
      if (!lines.length) return emptyHTML('search', t('nothing'), t('nothingHint'), '');
      if (f.cat !== 'all') return `<div class="lcards">${lines.map(lineCard).join('')}</div>`;
      return FC.CATEGORIES.map((c) => {
        const group = lines.filter((l) => l.category === c);
        if (!group.length) return '';
        return `<section class="group"><h2 class="group-title">${icon(CAT_ICON[c])}${esc(t('cat.' + c))}<span>${group.length}</span></h2>
          <div class="lcards">${group.map(lineCard).join('')}</div></section>`;
      }).join('');
    }

    const found = [];
    CAT.variants.forEach((v) => {
      if (!inCat(v.category)) return;
      if (f.tastes.length && !f.tastes.every((x) => v.tastes.includes(x))) return;
      if (match && !match(searchable(v))) return;
      found.push(v);
    });
    if (!found.length) {
      return emptyHTML('search', t('nothing'), t('nothingHint'),
        `<button type="button" class="btn btn-soft" data-do="reset-filters">${esc(t('resetFilters'))}</button>`);
    }
    // группируем по линейкам, в каждой — сначала то, что есть в наличии
    const byLine = new Map();
    found.sort((a, b) => (b.inStock - a.inStock) || (a.order - b.order)).forEach((v) => {
      if (!byLine.has(v.line)) byLine.set(v.line, []);
      byLine.get(v.line).push(v);
    });
    const groups = [...byLine.entries()].sort((a, b) => a[0].order - b[0].order);
    return `<p class="found">${esc(t('found', { n: plural(found.length, 'positions') }))}</p>` +
      groups.map(([line, list]) => `<section class="vgroup">
        <button type="button" class="vgroup-head" data-do="open" data-id="${esc(line.id)}">
          <span><b>${esc(line.name)}</b><small>${esc(t('cat.' + line.category))}${line.spec ? ' · ' + esc(line.spec) : ''}</small></span>${icon('chevron')}
        </button>
        <div class="vrows">${list.map(vRow).join('')}</div>
      </section>`).join('');
  }

  function vCatalog() {
    return `${pageHead(t('catalog'))}
      <div class="tools" id="tools">${catalogTools()}</div>
      <div id="results" class="results">${catalogResults()}</div>`;
  }

  let searchTimer = 0;
  function bindSearch() {
    const q = $('#q');
    if (!q) return;
    q.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        S.f.q = q.value;
        $('#results').innerHTML = catalogResults();
        const x = $('.search-x');
        if (x) x.hidden = !q.value;
      }, 120);
    });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') q.blur(); });
  }

  function updateCatalog() {
    $('#tools').innerHTML = catalogTools();
    $('#results').innerHTML = catalogResults();
    bindSearch();
    const on = $('.seg-scroll .on');
    if (on) on.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    // если список уже прокручен — показываем его начало сразу под панелью фильтров
    const tools = $('#tools'), results = $('#results');
    const y = results.getBoundingClientRect().top + window.scrollY - tools.offsetHeight - 8;
    if (window.scrollY > y) window.scrollTo(0, y);
  }

  /* ── Экран: Линейка ───────────────────────────────────── */
  function selectedOf(top) {
    const line = CAT.byId.get(top.id);
    if (!line) return null;
    let v = line.variants.find((x) => x.key === top.key);
    if (!v) v = line.variants.find((x) => x.inStock) || line.variants[0];
    top.key = v.key;
    if (!top.qty) top.qty = 1;
    return { line, v };
  }

  function lineInfo(v) {
    return `${priceHTML(v.price, v.oldPrice)}${v.off ? `<span class="save">−${v.off}%</span>` : ''}`;
  }

  function inCartNote(v) {
    const q = qtyOf(v.key);
    return q ? `${icon('bag')}<span>${esc(t('inCart', { n: q }))}</span><button type="button" class="linkbtn" data-do="to-cart">${esc(t('openCart'))}</button>` : '';
  }

  function vLine(top) {
    const sel = selectedOf(top);
    if (!sel) return emptyHTML('search', t('nothing'), t('lineGone'), `<button type="button" class="btn btn-soft" data-do="back">${esc(t('back'))}</button>`);
    const { line, v } = sel;
    const word = variantWord(line.category);
    const others = CAT.lines.filter((l) => l.category === line.category && l.id !== line.id);
    return `
      <div class="lp">
        <div class="lp-stage" style="--c1:${v.colors[0]};--c2:${v.colors[1]}" id="lpStage">
          ${stack.length > 1 ? `<button type="button" class="ibtn lp-back" data-do="back" aria-label="${esc(t('back'))}">${icon('back')}</button>` : ''}
          <div class="lp-art">${img(v, 'lp-img', false)}</div>
          <button type="button" class="ibtn lp-fav${S.fav.has(v.key) ? ' on' : ''}" id="lpFav" data-do="fav" data-key="${esc(v.key)}"
            aria-pressed="${S.fav.has(v.key)}" aria-label="${esc(t('favorites'))}">${icon('heart')}</button>
          ${badgeHTML(line.badge)}
        </div>
        <div class="lp-head">
          <p class="lp-cat">${icon(CAT_ICON[line.category])}${esc(t('cat.' + line.category))}${line.spec ? ` · ${esc(line.spec)}` : ''}</p>
          <h1 class="lp-name">${esc(line.name)}</h1>
          <p class="lp-flavor" id="lpFlavor">${esc(v.name)}</p>
          <div class="lp-price" id="lpPrice">${lineInfo(v)}</div>
          <div class="lp-tags" id="lpTags">${tasteChips(v)}</div>
        </div>
        <section class="lp-sec">
          <h2 class="lp-sec-title">${esc(t('pick.' + word))}<span>${esc(t('available', { n: line.inStock, total: line.variants.length }))}</span></h2>
          <div class="flv" role="radiogroup" aria-label="${esc(t('pick.' + word))}">${line.variants.map((x) => `
            <button type="button" role="radio" class="flv-opt${x.key === v.key ? ' on' : ''}${x.inStock ? '' : ' out'}" aria-checked="${x.key === v.key}"
              data-do="pick" data-key="${esc(x.key)}" style="--c1:${x.colors[0]};--c2:${x.colors[1]}">
              <i aria-hidden="true"></i><span>${esc(x.name)}</span>${x.inStock ? (x.price !== line.minPrice ? `<small>${money(x.price)}</small>` : '') : `<small>${esc(t('soldOutShort'))}</small>`}
            </button>`).join('')}
          </div>
        </section>
        <section class="lp-sec lp-buy">
          <div class="lp-qty"><span>${esc(t('qty'))}</span>${stepper('local', top.qty, 'lg')}</div>
          <p class="lp-incart" id="lpInCart">${inCartNote(v)}</p>
        </section>
        ${others.length ? `<section class="lp-sec">
          <h2 class="lp-sec-title">${esc(t('moreIn', { cat: t('cat.' + line.category) }))}</h2>
          <div class="rail">${others.map(tile).join('')}</div>
        </section>` : ''}
      </div>`;
  }

  function updateLine() {
    const top = cur();
    const sel = selectedOf(top);
    if (!sel) return;
    const { v } = sel;
    const stage = $('#lpStage');
    stage.style.setProperty('--c1', v.colors[0]);
    stage.style.setProperty('--c2', v.colors[1]);
    const im = $('.lp-img');
    if (im.dataset.key !== v.key) {
      const next = document.createElement('div');
      next.innerHTML = img(v, 'lp-img', false);
      const n = next.firstElementChild;
      if (!reducedMotion()) n.classList.add('lp-in');
      im.replaceWith(n);
    }
    $('#lpFlavor').textContent = v.name;
    $('#lpPrice').innerHTML = lineInfo(v);
    $('#lpTags').innerHTML = tasteChips(v);
    $('#lpInCart').innerHTML = inCartNote(v);
    const fav = $('#lpFav');
    fav.dataset.key = v.key;
    fav.classList.toggle('on', S.fav.has(v.key));
    fav.setAttribute('aria-pressed', String(S.fav.has(v.key)));
    $$('.flv-opt').forEach((b) => {
      const on = b.dataset.key === v.key;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    const out = $('.stp[data-key="local"]');
    if (out) out.outerHTML = stepper('local', top.qty, 'lg');
    syncMain();
  }

  /* ── Экран: Избранное ─────────────────────────────────── */
  function vFav() {
    const list = [...S.fav].map((k) => CAT.variants.get(k)).filter(Boolean)
      .sort((a, b) => (b.inStock - a.inStock) || (a.order - b.order));
    if (!list.length) {
      return pageHead(t('favorites')) + emptyHTML('heart', t('favEmpty'), t('favEmptyHint'),
        `<button type="button" class="btn btn-soft" data-tab="catalog">${esc(t('toCatalog'))}</button>`);
    }
    return `${pageHead(t('favorites'), plural(list.length, 'positions'))}<div class="vrows vrows-card">${list.map(vRow).join('')}</div>`;
  }

  /* ── Экран: Корзина ───────────────────────────────────── */
  function cartRow({ key, qty }) {
    const v = CAT.variants.get(key);
    return `<div class="crow${v.inStock ? '' : ' is-out'}" data-key="${esc(key)}">
      <button type="button" class="crow-art" data-do="open" data-id="${esc(v.line.id)}" data-key="${esc(key)}" tabindex="-1" aria-hidden="true">${img(v)}</button>
      <div class="crow-info">
        <span class="crow-line">${esc(v.line.name)}</span>
        <span class="crow-name">${esc(v.name)}</span>
        ${v.inStock ? priceHTML(v.price, v.oldPrice) : `<span class="crow-warn">${esc(t('goneFromStock'))}</span>`}
      </div>
      <div class="crow-side">
        <button type="button" class="crow-del" data-do="remove" aria-label="${esc(t('remove'))}">${icon('trash')}</button>
        ${v.inStock ? `<b class="crow-sum">${money(v.price * qty)}</b>${stepper(key, qty, 'sm')}` : ''}
      </div>
    </div>`;
  }

  function freeMeter(sum) {
    const free = freeFrom();
    if (!free || !zones().some((z) => Number(z.fee) > 0)) return '';
    const left = free - sum;
    const k = Math.max(0, Math.min(1, sum / free));
    return `<div class="meter${left <= 0 ? ' is-full' : ''}">
      <div class="meter-text">${icon('truck')}<span>${esc(left > 0 ? t('freeLeft', { sum: money(left) }) : t('freeDone'))}</span></div>
      <div class="meter-bar"><i style="width:${(k * 100).toFixed(1)}%"></i><svg class="meter-cloud" viewBox="0 0 48 32" aria-hidden="true" style="left:${(k * 100).toFixed(1)}%"><use href="#cloud-shape"/></svg></div>
    </div>`;
  }

  function summaryRows(sum, saved, fee, withDelivery) {
    const { count } = totals();
    return `<div class="sum">
      <div><span>${esc(t('itemsN', { n: count }))}</span><span>${money(sum + saved)}</span></div>
      ${saved ? `<div class="sum-save"><span>${esc(t('discount'))}</span><span>−${money(saved)}</span></div>` : ''}
      ${withDelivery ? `<div><span>${esc(t('deliveryRow'))}</span><span>${withDelivery}</span></div>` : ''}
      <div class="sum-total"><span>${esc(t('total'))}</span><b>${money(sum + fee)}</b></div>
    </div>`;
  }

  function vCart() {
    if (!S.cart.length) {
      return pageHead(t('cart')) + emptyHTML('bag', t('cartEmpty'), t('cartEmptyHint'),
        `<button type="button" class="btn btn-soft" data-tab="catalog">${esc(t('toCatalog'))}</button>`);
    }
    const { count, sum, saved } = totals();
    const min = minOrder();
    return `${pageHead(t('cart'), count ? plural(count, 'items') : '',
      `<button type="button" class="linkbtn" data-do="clear-cart">${esc(t('clearCart'))}</button>`)}
      ${freeMeter(sum)}
      <div class="crows">${S.cart.map(cartRow).join('')}</div>
      <div class="card">${summaryRows(sum, saved, 0, '')}
        ${min && sum < min ? `<p class="warn">${icon('info')}${esc(t('minOrder', { sum: money(min) }))}</p>` : ''}
        <p class="fine">${esc(t('cartNote'))}</p>
      </div>`;
  }

  /* ── Экран: Оформление ────────────────────────────────── */
  function fixForm() {
    const f = S.form;
    const ms = methods();
    if (!ms.includes(f.method)) f.method = ms[0] || '';
    if (f.method === 'courier' && f.zone && !zones().some((z) => z.name === f.zone)) f.zone = '';
    if (f.method === 'pickup') {
      if (points().length === 1) f.point = points()[0].name;
      else if (f.point && !points().some((p) => p.name === f.point)) f.point = '';
    }
    const slots = CFG.slots || [];
    if (slots.length && !slots.includes(f.slot)) f.slot = slots[0];
    const pays = CFG.payments || [];
    if (pays.length && !pays.includes(f.pay)) f.pay = pays[0];
  }

  const slotLabel = (s, lang) => (s === 'asap' ? tl(lang || S.lang, 'asap') : s);

  function vCheckout() {
    fixForm();
    const f = S.form;
    const { sum, saved } = totals();
    const fee = deliveryFee(sum);
    const items = S.cart.map((i) => CAT.variants.get(i.key)).filter((v) => v && v.inStock);
    const ms = methods();
    const zoneFee = (z) => {
      const fz = Number(z.fee) || 0;
      if (!fz || (freeFrom() && sum >= freeFrom())) return t('free');
      return '+' + money(fz);
    };
    let place = '';
    if (f.method === 'courier' && zones().length) {
      place = `<div class="field" id="fieldPlace">
          <p class="field-label">${esc(t('zone'))} <i class="req">*</i></p>
          <div class="opts" role="radiogroup" aria-label="${esc(t('zone'))}">${zones().map((z) => `
            <button type="button" role="radio" aria-checked="${f.zone === z.name}" class="opt${f.zone === z.name ? ' on' : ''}" data-do="zone" data-v="${esc(z.name)}">
              ${icon('pin')}<span>${esc(z.name)}</span><small>${esc(zoneFee(z))}</small></button>`).join('')}
          </div>
          <p class="field-err" hidden>${esc(t('needZone'))}</p>
        </div>
        <label class="field"><span class="field-label">${esc(t('address'))}</span>
          <input id="fAddress" type="text" maxlength="160" autocomplete="street-address" placeholder="${esc(t('addressPh'))}" value="${esc(f.address)}"></label>`;
    } else if (f.method === 'pickup') {
      place = `<div class="field" id="fieldPlace">
          <p class="field-label">${esc(t('point'))}${points().length > 1 ? ' <i class="req">*</i>' : ''}</p>
          <div class="opts" role="radiogroup" aria-label="${esc(t('point'))}">${points().map((p) => `
            <button type="button" role="radio" aria-checked="${f.point === p.name}" class="opt opt-wide${f.point === p.name ? ' on' : ''}" data-do="point" data-v="${esc(p.name)}">
              ${icon('pin')}<span>${esc(p.name)}${p.note ? `<small>${esc(p.note)}</small>` : ''}</span></button>`).join('')}
          </div>
          <p class="field-err" hidden>${esc(t('needPoint'))}</p>
        </div>`;
    }
    const slots = CFG.slots || [];
    const pays = CFG.payments || [];
    return `${pageHead(t('checkout'), plural(totals().count, 'items'))}
      <div class="mini-cart" aria-label="${esc(t('cart'))}">${items.slice(0, 6).map((v) => `<span class="mini">${img(v)}</span>`).join('')}${items.length > 6 ? `<span class="mini more">+${items.length - 6}</span>` : ''}
        <button type="button" class="linkbtn" data-do="back">${esc(t('edit'))}</button></div>
      ${ms.length ? `<section class="card form">
        <h2 class="card-title">${icon('truck')}${esc(t('receive'))}</h2>
        ${ms.length > 1 ? `<div class="seg2" role="radiogroup" aria-label="${esc(t('receive'))}">${ms.map((m) =>
          `<button type="button" role="radio" aria-checked="${f.method === m}" class="${f.method === m ? 'on' : ''}" data-do="method" data-v="${m}">${icon(m === 'courier' ? 'truck' : 'pin')}<span>${esc(t('method.' + m))}</span></button>`).join('')}</div>` : ''}
        ${place}
      </section>` : ''}
      ${slots.length ? `<section class="card form">
        <h2 class="card-title">${icon('clock')}${esc(t('when'))}</h2>
        <div class="pills" role="radiogroup" aria-label="${esc(t('when'))}">${slots.map((s) =>
          `<button type="button" role="radio" aria-checked="${f.slot === s}" class="pill${f.slot === s ? ' on' : ''}" data-do="slot" data-v="${esc(s)}">${esc(slotLabel(s))}</button>`).join('')}</div>
      </section>` : ''}
      ${pays.length ? `<section class="card form">
        <h2 class="card-title">${icon('card')}${esc(t('payment'))}</h2>
        <div class="pills" role="radiogroup" aria-label="${esc(t('payment'))}">${pays.map((p) =>
          `<button type="button" role="radio" aria-checked="${f.pay === p}" class="pill${f.pay === p ? ' on' : ''}" data-do="pay" data-v="${esc(p)}">${esc(t('pay.' + p))}</button>`).join('')}</div>
      </section>` : ''}
      <section class="card form">
        <label class="field"><span class="field-label">${icon('chat')}${esc(t('comment'))}</span>
          <textarea id="fComment" rows="3" maxlength="400" placeholder="${esc(t('commentPh'))}">${esc(f.comment)}</textarea></label>
      </section>
      <section class="card">${summaryRows(sum, saved, fee, f.method === 'courier' && f.zone ? (fee ? money(fee) : t('free')) : (f.method === 'pickup' ? t('free') : ''))}</section>
      <p class="fine center">${esc(CFG.orderApi ? t('sendNoteApi') : t('sendNote'))}</p>`;
  }

  function bindCheckout() {
    const save = () => store.set('form', S.form);
    const a = $('#fAddress');
    if (a) a.addEventListener('input', () => { S.form.address = a.value; save(); });
    const c = $('#fComment');
    if (c) c.addEventListener('input', () => { S.form.comment = c.value; save(); });
  }

  function placeError() {
    const field = $('#fieldPlace');
    if (!field) return;
    field.classList.remove('bad', 'shake');
    void field.offsetWidth;
    field.classList.add('bad', 'shake');
    field.querySelector('.field-err').hidden = false;
    field.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    haptic('error');
  }

  /* ── Заказ ────────────────────────────────────────────── */
  function newOrderNo() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `FC-${pad(d.getDate())}${pad(d.getMonth() + 1)}-${String(Math.floor(1000 + Math.random() * 9000))}`;
  }

  function buildOrder() {
    const f = S.form;
    const items = S.cart.map((i) => ({ v: CAT.variants.get(i.key), qty: i.qty })).filter((i) => i.v && i.v.inStock);
    const { count, sum, saved } = totals();
    const fee = deliveryFee(sum);
    return {
      no: newOrderNo(),
      at: Date.now(),
      lang: S.lang,
      cur: S.cur,
      items: items.map(({ v, qty }) => ({ key: v.key, line: v.line.name, name: v.name, qty, price: v.price })),
      count, sum, saved, fee, total: sum + fee,
      method: f.method,
      place: f.method === 'courier' ? f.zone : f.method === 'pickup' ? f.point : '',
      address: f.method === 'courier' ? f.address.trim() : '',
      slot: f.slot,
      pay: f.pay,
      comment: f.comment.trim(),
      client: tgUser ? {
        id: tgUser.id,
        username: tgUser.username || '',
        name: [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' '),
      } : null,
    };
  }

  // Текст заказа для менеджера — на языке менеджера (CFG.orderLang), в базовой валюте
  function orderText(o) {
    const L = I18N[CFG.orderLang] ? CFG.orderLang : 'ru';
    const m = (v) => moneyIn(L, v, baseCur);
    const T = (k, vars) => tl(L, k, vars);
    const date = new Date(o.at).toLocaleString(T('locale'), { dateStyle: 'short', timeStyle: 'short' });
    const who = o.client ? [o.client.username ? '@' + o.client.username : '', o.client.name].filter(Boolean).join(' · ') : '';
    const lines = [
      `☁️ Fly Cloud — ${T('order')} ${o.no}`,
      `🕒 ${date}`,
      who ? `👤 ${who}` : null,
      '',
      ...o.items.map((i, n) => `${n + 1}) ${i.line} · ${i.name} — ${i.qty} × ${m(i.price)} = ${m(i.qty * i.price)}`),
      '',
      `🛍 ${T('itemsN', { n: o.count })}: ${m(o.sum + o.saved)}`,
      o.saved ? `🏷 ${T('discount')}: −${m(o.saved)}` : null,
      o.method ? `${o.method === 'courier' ? '🚚' : '📍'} ${T('method.' + o.method)}${o.place ? ': ' + o.place : ''}${o.method === 'courier' && o.place ? ` (${o.fee ? m(o.fee) : T('free')})` : ''}` : null,
      o.address ? `🏠 ${T('address')}: ${o.address}` : null,
      o.slot ? `⏰ ${T('when')}: ${slotLabel(o.slot, L)}` : null,
      o.pay ? `💳 ${T('payment')}: ${T('pay.' + o.pay)}` : null,
      o.comment ? `💬 ${T('comment')}: ${o.comment}` : null,
      '',
      `💰 ${T('total')}: ${m(o.total)}${o.cur !== baseCur ? ` (≈ ${moneyIn(L, o.total, o.cur)})` : ''}`,
    ];
    return lines.filter((l) => l !== null).join('\n');
  }

  function copyText(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) return Promise.resolve(true);
    } catch (e) { /* дальше */ }
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(() => true, () => false);
    return Promise.resolve(false);
  }

  function openLink(url) {
    if (inTg) { try { tg.openTelegramLink(url); return; } catch (e) { /* ниже */ } }
    window.open(url, '_blank', 'noopener');
  }

  const managerUrl = (text) => (CFG.manager ? `https://t.me/${CFG.manager}${text ? '?text=' + encodeURIComponent(text) : ''}` : '');

  function contactManager(text) {
    const url = managerUrl(text);
    if (!url) { toast(t('noManager')); return false; }
    openLink(url);
    return true;
  }

  async function postOrder(o, text) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(CFG.orderApi, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ type: 'order', initData: inTg ? tg.initData : '', order: o, text }),
        signal: ctrl.signal,
      });
      const data = await res.json();
      return Boolean(data && data.ok);
    } catch (e) {
      console.warn('[заказ] скрипт таблицы не ответил:', e.message);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  let sending = false;
  async function sendOrder() {
    if (sending) return;
    const f = S.form;
    const { count, sum } = totals();
    if (!count) { toast(t('cartEmpty')); return; }
    if (minOrder() && sum < minOrder()) { toast(t('minOrder', { sum: money(minOrder()) })); return; }
    if ((f.method === 'courier' && zones().length && !f.zone) || (f.method === 'pickup' && points().length && !f.point)) {
      placeError();
      return;
    }
    const o = buildOrder();
    const text = orderText(o);
    let via = 'chat';
    if (CFG.orderApi) {
      sending = true;
      main.set(Object.assign({}, main.cur, { progress: true }));
      const ok = await postOrder(o, text);
      sending = false;
      if (ok) via = 'api';
    }
    if (via === 'chat') {
      copyText(text);
      if (!contactManager(text)) via = 'copy';
    }
    haptic('success');
    S.orders.unshift({
      no: o.no, at: o.at, total: o.total, cur: o.cur, via,
      items: o.items.map((i) => [i.key, i.qty, i.price, `${i.line} · ${i.name}`]),
      text,
    });
    S.orders = S.orders.slice(0, 12);
    saveOrders();
    S.cart = [];
    store.set('cart', S.cart);
    S.form.comment = '';
    store.set('form', S.form);
    syncBadges();
    stack = [{ v: 'home' }, { v: 'done', no: o.no, via }];
    render('push');
  }

  // В облако Telegram помещается ~4 КБ: полный текст заказа храним только на телефоне
  function saveOrders() {
    try { localStorage.setItem('fc:orders', JSON.stringify(S.orders)); } catch (e) { /* нет места */ }
    if (tgOk('6.9')) {
      let light = S.orders.map((o) => ({ no: o.no, at: o.at, total: o.total, cur: o.cur, via: o.via, items: o.items }));
      while (light.length && JSON.stringify(light).length > 3900) light = light.slice(0, -1);
      try { tg.CloudStorage.setItem('orders', JSON.stringify(light)); } catch (e) { /* нет облака */ }
    }
  }

  /* ── Экран: Заказ отправлен ───────────────────────────── */
  function vDone(top) {
    const o = S.orders.find((x) => x.no === top.no);
    const textKey = top.via === 'api' ? 'doneApi' : top.via === 'copy' ? 'doneCopy' : 'doneChat';
    return `<div class="done">
      <div class="done-art" aria-hidden="true">
        <svg class="done-cloud" viewBox="0 0 48 32"><use href="#cloud-shape"/></svg>
        ${icon('check', 'done-check')}
      </div>
      <p class="done-no">${esc(t('order'))} ${esc(top.no)}</p>
      <h1>${esc(t('doneTitle'))}</h1>
      <p class="done-text">${esc(t(textKey))}</p>
      ${o ? `<div class="card done-card">${o.items.map((i) => `<div class="done-row"><span>${esc(i[3])}</span><span>× ${i[1]}</span></div>`).join('')}
        <div class="done-row done-total"><span>${esc(t('total'))}</span><b>${moneyIn(S.lang, o.total, S.cur)}</b></div></div>` : ''}
      <div class="done-actions">
        ${top.via !== 'api' && CFG.manager ? `<button type="button" class="btn btn-main" data-do="resend" data-no="${esc(top.no)}">${icon('send')}<span>${esc(t('openChat'))}</span></button>` : ''}
        ${o && top.via !== 'api' ? `<button type="button" class="btn btn-soft" data-do="copy-order" data-no="${esc(top.no)}">${icon('copy')}<span>${esc(t('copyOrder'))}</span></button>` : ''}
        <button type="button" class="btn btn-ghost" data-tab="home">${esc(t('toHome'))}</button>
      </div>
    </div>`;
  }

  /* ── Экран: Профиль ───────────────────────────────────── */
  function seg(name, list, active) {
    return `<div class="seg" role="radiogroup">${list.map(([v, label]) =>
      `<button type="button" role="radio" aria-checked="${v === active}" class="${v === active ? 'on' : ''}" data-do="${name}" data-v="${esc(v)}">${esc(label)}</button>`).join('')}</div>`;
  }

  function vProfile() {
    const name = tgUser ? [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') : t('guest');
    const handle = tgUser && tgUser.username ? '@' + tgUser.username : t('guestHint');
    const letter = (name || '☁').trim().charAt(0).toUpperCase();
    const faq = ['faq1', 'faq2', 'faq3', 'faq4'].map((k) =>
      `<details class="faq"><summary>${esc(t(k + 'q'))}${icon('chevron')}</summary><p>${esc(t(k + 'a'))}</p></details>`).join('');
    return `${pageHead(t('profile'))}
      <div class="me card">
        <span class="me-ava" aria-hidden="true">${esc(letter)}</span>
        <span class="me-text"><b>${esc(name)}</b><small>${esc(handle)}</small></span>
      </div>
      <div class="card menu">
        <button type="button" class="menu-item" data-do="orders">${icon('receipt')}<span>${esc(t('myOrders'))}</span>${S.orders.length ? `<em>${S.orders.length}</em>` : ''}${icon('chevron', 'menu-go')}</button>
        <button type="button" class="menu-item" data-do="contact">${icon('chat')}<span>${esc(t('contact'))}</span>${icon('chevron', 'menu-go')}</button>
      </div>
      <section class="card set">
        <h2 class="card-title">${icon('globe')}${esc(t('language'))}</h2>
        ${seg('lang', [['ru', 'Русский'], ['ua', 'Українська'], ['en', 'English']], S.lang)}
      </section>
      ${Object.keys(currencies).length > 1 ? `<section class="card set">
        <h2 class="card-title">${icon('coins')}${esc(t('currency'))}</h2>
        ${seg('cur', Object.keys(currencies).map((c) => [c, `${currencies[c].symbol} · ${c}`]), S.cur)}
      </section>` : ''}
      <section class="card set">
        <h2 class="card-title">${icon('sun')}${esc(t('appearance'))}</h2>
        ${seg('theme', [['auto', t('theme.auto')], ['day', t('theme.day')], ['night', t('theme.night')]], S.theme)}
      </section>
      <section class="block">
        <div class="block-head"><h2>${esc(t('faqTitle'))}</h2></div>
        <div class="card faqs">${faq}</div>
      </section>
      ${footerHTML()}`;
  }

  /* ── Экран: Мои заказы ────────────────────────────────── */
  function vOrders() {
    if (!S.orders.length) {
      return pageHead(t('myOrders')) + emptyHTML('receipt', t('ordersEmpty'), t('ordersEmptyHint'),
        `<button type="button" class="btn btn-soft" data-tab="catalog">${esc(t('toCatalog'))}</button>`);
    }
    return `${pageHead(t('myOrders'), plural(S.orders.length, 'orders'))}
      <div class="orders">${S.orders.map((o) => {
        const date = new Date(o.at).toLocaleString(t('locale'), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
        const n = o.items.reduce((s, i) => s + i[1], 0);
        return `<details class="card order">
          <summary>
            <span class="order-main"><b>${esc(o.no)}</b><small>${esc(date)} · ${esc(plural(n, 'items'))}</small></span>
            <b class="order-sum">${moneyIn(S.lang, o.total, o.cur || S.cur)}</b>${icon('chevron')}
          </summary>
          <div class="order-items">${o.items.map((i) => `<div><span>${esc(i[3])}</span><span>× ${i[1]}</span></div>`).join('')}</div>
          <div class="order-actions">
            <button type="button" class="btn btn-soft btn-sm" data-do="repeat" data-no="${esc(o.no)}">${icon('repeat')}<span>${esc(t('repeat'))}</span></button>
            ${o.text ? `<button type="button" class="btn btn-ghost btn-sm" data-do="copy-order" data-no="${esc(o.no)}">${icon('copy')}<span>${esc(t('copy'))}</span></button>` : ''}
          </div>
        </details>`;
      }).join('')}</div>`;
  }

  /* ── Экраны и главные кнопки ──────────────────────────── */
  const VIEWS = {
    home: vHome, catalog: vCatalog, line: vLine, fav: vFav, cart: vCart,
    checkout: vCheckout, done: vDone, profile: vProfile, orders: vOrders,
  };
  const AFTER = {
    home: mountHomeSky,
    catalog: (top) => { bindSearch(); if (top.focus) { top.focus = false; const q = $('#q'); if (q) q.focus(); } },
    checkout: bindCheckout,
  };
  const MAIN = {
    line(top) {
      const sel = selectedOf(top);
      if (!sel) return null;
      const { v } = sel;
      if (!v.inStock) return { text: t('soldOut'), disabled: true };
      return { text: `${t('addToCart')} · ${money(v.price * top.qty)}`, onClick: () => addToCart(v.key, top.qty, $('.lp-img')) };
    },
    cart() {
      const { count, sum } = totals();
      if (!S.cart.length) return null;
      if (!count) return { text: t('nothingToOrder'), disabled: true };
      if (minOrder() && sum < minOrder()) return { text: t('minOrderShort', { sum: money(minOrder()) }), disabled: true };
      return { text: `${t('toCheckout')} · ${money(sum)}`, onClick: () => go('checkout') };
    },
    checkout() {
      const { count, sum } = totals();
      if (!count) return { text: t('nothingToOrder'), disabled: true };
      return { text: `${t('sendOrder')} · ${money(sum + deliveryFee(sum))}`, onClick: sendOrder };
    },
  };

  /* ── Действия с корзиной и избранным ──────────────────── */
  function setQty(key, qty) {
    const v = CAT.variants.get(key);
    if (!v) return;
    const prev = qtyOf(key);
    qty = Math.max(0, Math.min(MAX_QTY, qty));
    if (qty > prev && !v.inStock) return;
    if (qty === prev) { if (qty === MAX_QTY) toast(t('maxQty', { n: MAX_QTY })); return; }
    const idx = S.cart.findIndex((i) => i.key === key);
    if (!qty) S.cart.splice(idx, 1);
    else if (idx > -1) S.cart[idx].qty = qty;
    else S.cart.push({ key, qty });
    store.set('cart', S.cart);
    cartChanged(key, qty > prev);
  }

  function cartChanged(key, grew) {
    syncBadges(grew);
    if (key) refreshCta(key);
    const view = cur().v;
    if (view === 'cart') rerender();
    else if (view === 'line') { const n = $('#lpInCart'); const sel = selectedOf(cur()); if (n && sel) n.innerHTML = inCartNote(sel.v); }
    syncMain();
  }

  function addToCart(key, qty, fromEl) {
    const v = CAT.variants.get(key);
    if (!v || !v.inStock) return;
    const before = qtyOf(key);
    setQty(key, before + (qty || 1));
    if (qtyOf(key) === before) return;
    haptic('medium');
    flyToCart(fromEl);
    if (cur().v === 'line') {
      cur().qty = 1;
      const s = $('.stp[data-key="local"]');
      if (s) s.outerHTML = stepper('local', 1, 'lg');
      syncMain();
      toast(t('added', { name: v.name, n: qty || 1 }), { action: t('openCart'), onAction: () => tab('cart') });
    }
  }

  function removeFromCart(key) {
    const idx = S.cart.findIndex((i) => i.key === key);
    if (idx < 0) return;
    const item = Object.assign({}, S.cart[idx]);
    setQty(key, 0);
    haptic('warning');
    toast(t('removed'), {
      action: t('undo'),
      onAction: () => {
        if (qtyOf(key)) return;
        S.cart.splice(Math.min(idx, S.cart.length), 0, item);
        store.set('cart', S.cart);
        cartChanged(key, true);
      },
    });
  }

  function confirmDialog(text, yes) {
    if (tgOk('6.2')) { try { tg.showConfirm(text, (ok) => { if (ok) yes(); }); return; } catch (e) { /* ниже */ } }
    if (window.confirm(text)) yes();
  }

  function clearCart() {
    confirmDialog(t('clearAsk'), () => {
      S.cart = [];
      store.set('cart', S.cart);
      haptic('warning');
      syncBadges();
      rerender();
    });
  }

  function toggleFav(key) {
    const on = !S.fav.has(key);
    if (on) S.fav.add(key); else S.fav.delete(key);
    store.set('fav', [...S.fav]);
    haptic('select');
    syncBadges();
    $$(`.lp-fav[data-key="${CSS.escape(key)}"]`).forEach((b) => {
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
      if (on && !reducedMotion()) { b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse'); }
    });
    if (cur().v === 'fav') rerender();
    toast(t(on ? 'favAdded' : 'favRemoved'));
  }

  function repeatOrder(no) {
    const o = S.orders.find((x) => x.no === no);
    if (!o) return;
    let added = 0;
    o.items.forEach(([key, qty]) => {
      const v = CAT.variants.get(key);
      if (!v || !v.inStock) return;
      const idx = S.cart.findIndex((i) => i.key === key);
      if (idx > -1) S.cart[idx].qty = Math.min(MAX_QTY, S.cart[idx].qty + qty);
      else S.cart.push({ key, qty: Math.min(MAX_QTY, qty) });
      added += 1;
    });
    store.set('cart', S.cart);
    syncBadges(true);
    if (!added) { toast(t('repeatNone')); return; }
    haptic('success');
    toast(added === o.items.length ? t('repeatAll') : t('repeatSome', { n: added, total: o.items.length }));
    tab('cart');
  }

  /* ── Анимация «облачко летит в корзину» ───────────────── */
  function flyToCart(fromEl) {
    const target = $('#tabbar [data-tab="cart"] .tab-ico');
    if (!fromEl || !target || reducedMotion() || !fromEl.animate) return;
    const a = fromEl.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const el = document.createElement('div');
    el.className = 'fly';
    el.innerHTML = '<svg viewBox="0 0 48 32"><use href="#cloud-shape"/></svg>';
    const size = 54;
    const x0 = a.left + a.width / 2 - size / 2, y0 = a.top + a.height / 2 - size / 2;
    el.style.left = x0 + 'px';
    el.style.top = y0 + 'px';
    document.body.appendChild(el);
    const dx = b.left + b.width / 2 - size / 2 - x0;
    const dy = b.top + b.height / 2 - size / 2 - y0;
    el.animate([
      { transform: 'translate(0,0) scale(.6)', opacity: 0 },
      { transform: `translate(${dx * 0.35}px, ${dy * 0.35 - 70}px) scale(1.1)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${dx}px, ${dy}px) scale(.3)`, opacity: 0.4 },
    ], { duration: 720, easing: 'cubic-bezier(.4,0,.3,1)' }).onfinish = () => {
      el.remove();
      target.classList.remove('bump');
      void target.offsetWidth;
      target.classList.add('bump');
    };
  }

  /* ── Тост ─────────────────────────────────────────────── */
  const toastEl = $('#toast');
  let toastTimer = 0;
  function toast(msg, opts) {
    const o = opts || {};
    toastEl.innerHTML = `<span>${esc(msg)}</span>${o.action ? `<button type="button">${esc(o.action)}</button>` : ''}`;
    if (o.action) {
      toastEl.querySelector('button').addEventListener('click', () => { hideToast(); o.onAction(); }, { once: true });
    }
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, o.action ? 4200 : 2200);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    toastEl.classList.remove('show');
  }

  /* ── Полноэкранные окна: 18+, техобслуживание, доступ ──── */
  const gate = $('#gate');
  const overlay = {
    open: '',
    sky: null,
    show(kind) {
      this.open = kind;
      gate.hidden = false;
      gate.dataset.kind = kind;
      this.paint();
      document.body.classList.add('locked');
      if (!this.sky && FC.mountSky) {
        try { this.sky = FC.mountSky($('#gateSky'), { onPuff: () => haptic('soft') }); } catch (e) { console.error(e); }
      }
      if (sky) { sky.destroy(); sky = null; }
      syncBack();
      syncMain();
    },
    paint() {
      const kind = this.open;
      const langs = seg('lang', [['ru', 'RU'], ['ua', 'UA'], ['en', 'EN']], S.lang);
      let body;
      if (kind === 'age') {
        body = `<h1>${esc(t('ageTitle'))}</h1><p>${esc(t('ageText'))}</p>
          <button type="button" class="btn btn-main btn-lg" data-do="age-ok">${esc(t('ageYes'))}</button>
          <button type="button" class="btn btn-ghost" data-do="age-no">${esc(t('ageNo'))}</button>`;
      } else if (kind === 'under') {
        body = `<h1>${esc(t('underTitle'))}</h1><p>${esc(t('underText'))}</p>
          ${inTg ? `<button type="button" class="btn btn-soft btn-lg" data-do="close-app">${esc(t('closeApp'))}</button>` : ''}`;
      } else {
        body = `<h1>${esc(t(kind + 'Title'))}</h1><p>${esc(t(kind + 'Text'))}</p>
          ${kind === 'maint' && CFG.manager ? `<button type="button" class="btn btn-soft btn-lg" data-do="contact">${icon('chat')}<span>${esc(t('contact'))}</span></button>` : ''}`;
      }
      $('#gateBody').innerHTML = `
        <div class="gate-logo"><svg viewBox="0 0 64 40" aria-hidden="true"><use href="#logo-mark"/></svg><span>Fly Cloud</span></div>
        ${body}
        <div class="gate-lang">${langs}</div>`;
    },
    close() {
      if (!this.open) return;
      this.open = '';
      gate.hidden = true;
      document.body.classList.remove('locked');
      if (this.sky) { this.sky.destroy(); this.sky = null; }
      render();
    },
  };

  const maintenanceOn = () => Boolean(CFG.maintenance) || document.documentElement.hasAttribute('data-maintenance');

  function lockReason() {
    if (isOwner) return '';
    if (CFG.telegramOnly && !inTg) return 'tgOnly';
    const langs = CFG.allowedLangs || [];
    const code = String((tgUser && tgUser.language_code) || '').toLowerCase();
    if (inTg && code && langs.length && !langs.some((l) => code === l || code.startsWith(l + '-'))) return 'denied';
    if (maintenanceOn()) return 'maint';
    return '';
  }

  /* ── Оформление (день / ночь) ─────────────────────────── */
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#4c7dff';

  function applyTheme() {
    let dark;
    if (S.theme === 'auto') dark = inTg ? tg.colorScheme === 'dark' : Boolean(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    else dark = S.theme === 'night';
    document.documentElement.dataset.ui = dark ? 'night' : 'day';
    const bg = cssVar('--bg');
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', bg);
    if (tgOk('6.1')) {
      try { tg.setHeaderColor(bg); tg.setBackgroundColor(bg); } catch (e) { /* старый Telegram */ }
    }
    if (tgOk('7.10')) try { tg.setBottomBarColor(cssVar('--bar')); } catch (e) { /* нет */ }
  }

  /* ── Обработка нажатий ────────────────────────────────── */
  const ACTIONS = {
    back: () => back(),
    search: () => { S.f.q = ''; stack = [{ v: 'catalog', focus: true }]; render('tab'); },
    open: (el) => go('line', { id: el.dataset.id, key: el.dataset.key || '' }),
    cat: (el) => { S.f = { cat: el.dataset.cat, tastes: [], q: '' }; stack = [{ v: 'catalog' }]; render('tab'); },
    'taste-go': (el) => { S.f = { cat: 'all', tastes: [el.dataset.taste], q: '' }; stack = [{ v: 'catalog' }]; render('tab'); },
    'filter-cat': (el) => {
      S.f.cat = el.dataset.cat;
      if (!(S.f.cat === 'all' || FC.FLAVORED.includes(S.f.cat))) S.f.tastes = [];
      haptic('select');
      updateCatalog();
    },
    'filter-taste': (el) => {
      const id = el.dataset.taste;
      S.f.tastes = S.f.tastes.includes(id) ? S.f.tastes.filter((x) => x !== id) : S.f.tastes.concat(id);
      haptic('select');
      updateCatalog();
    },
    'q-clear': () => { S.f.q = ''; updateCatalog(); const q = $('#q'); if (q) q.focus(); },
    'reset-filters': () => { S.f = { cat: 'all', tastes: [], q: '' }; updateCatalog(); },
    pick: (el) => {
      const top = cur();
      if (top.key === el.dataset.key) return;
      top.key = el.dataset.key;
      haptic('select');
      updateLine();
    },
    add: (el) => addToCart(el.dataset.key, 1, el.closest('.vrow, .crow') ? el.closest('.vrow, .crow').querySelector('img') : el),
    inc: (el) => {
      const key = el.closest('.stp').dataset.key;
      if (key === 'local') { cur().qty = Math.min(MAX_QTY, cur().qty + 1); updateLine(); haptic('select'); return; }
      setQty(key, qtyOf(key) + 1);
      haptic('select');
    },
    dec: (el) => {
      const key = el.closest('.stp').dataset.key;
      if (key === 'local') { cur().qty = Math.max(1, cur().qty - 1); updateLine(); haptic('select'); return; }
      if (cur().v === 'cart' && qtyOf(key) === 1) { removeFromCart(key); return; }
      setQty(key, qtyOf(key) - 1);
      haptic('select');
    },
    remove: (el) => removeFromCart(el.closest('[data-key]').dataset.key),
    fav: (el) => toggleFav(el.dataset.key),
    'to-cart': () => tab('cart'),
    'clear-cart': () => clearCart(),
    method: (el) => { S.form.method = el.dataset.v; store.set('form', S.form); haptic('select'); rerender(); },
    zone: (el) => { S.form.zone = el.dataset.v; store.set('form', S.form); haptic('select'); rerender(); },
    point: (el) => { S.form.point = el.dataset.v; store.set('form', S.form); haptic('select'); rerender(); },
    slot: (el) => { S.form.slot = el.dataset.v; store.set('form', S.form); haptic('select'); rerender(); },
    pay: (el) => { S.form.pay = el.dataset.v; store.set('form', S.form); haptic('select'); rerender(); },
    resend: (el) => { const o = S.orders.find((x) => x.no === el.dataset.no); if (o) { copyText(o.text); contactManager(o.text); } },
    'copy-order': (el) => {
      const o = S.orders.find((x) => x.no === el.dataset.no);
      if (!o || !o.text) return;
      copyText(o.text).then((ok) => { toast(t(ok ? 'copied' : 'copyFailed')); if (ok) haptic('success'); });
    },
    orders: () => go('orders'),
    repeat: (el) => repeatOrder(el.dataset.no),
    contact: () => contactManager(''),
    lang: (el) => {
      S.lang = el.dataset.v;
      store.set('lang', S.lang);
      haptic('select');
      applyStatic();
      if (overlay.open) overlay.paint(); else rerender();
    },
    cur: (el) => { S.cur = el.dataset.v; store.set('cur', S.cur); haptic('select'); rerender(); },
    theme: (el) => { S.theme = el.dataset.v; store.set('theme', S.theme); haptic('select'); applyTheme(); rerender(); },
    'age-ok': () => { store.set('age', 1); haptic('success'); overlay.close(); },
    'age-no': () => { overlay.open = 'under'; overlay.paint(); },
    'close-app': () => { try { tg.close(); } catch (e) { /* нет */ } },
  };

  document.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) {
      haptic('select');
      if (overlay.open) return;
      tab(tabBtn.dataset.tab);
      return;
    }
    const el = e.target.closest('[data-do]');
    if (!el || el.disabled) return;
    const fn = ACTIONS[el.dataset.do];
    if (fn) fn(el, e);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !overlay.open) back();
  });

  // Другая вкладка браузера изменила корзину или избранное
  window.addEventListener('storage', (e) => {
    if (e.key === 'fc:cart') S.cart = readCart(store.get('cart', []));
    else if (e.key === 'fc:fav') S.fav = readFav(store.get('fav', []));
    else return;
    syncBadges();
    rerender();
  });

  function applyStatic() {
    document.documentElement.lang = S.lang === 'ua' ? 'uk' : S.lang;
    $$('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    $$('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
  }

  /* ── Старт ────────────────────────────────────────────── */
  function start() {
    if (inTg) {
      document.documentElement.classList.add('in-tg');
      if (nativeBack) document.documentElement.classList.add('tg-back');
      if (nativeMain) document.documentElement.classList.add('tg-main');
      try { tg.ready(); tg.expand(); } catch (e) { /* старый Telegram */ }
      if (nativeBack) try { tg.BackButton.onClick(back); } catch (e) { /* нет */ }
      if (tgOk('7.7')) try { tg.disableVerticalSwipes(); } catch (e) { /* нет */ }
      try { tg.onEvent('themeChanged', () => { if (S.theme === 'auto') { applyTheme(); rerender(); } }); } catch (e) { /* нет */ }
    } else if (window.matchMedia) {
      const mq = matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => { if (S.theme === 'auto') { applyTheme(); rerender(); } };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
    }
    applyTheme();
    applyStatic();
    syncBadges();

    const lock = lockReason();
    if (lock) {
      document.body.classList.add('shop-closed');
      overlay.show(lock);
      return;
    }
    render();
    if (!store.get('age', 0)) overlay.show('age');

    refreshSheet();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - catalogCheckedAt > 3 * 60 * 1000) refreshSheet();
    });

    // Корзина, избранное и заказы из облака Telegram (если на этом устройстве пусто)
    pullCloud((values) => {
      let changed = false;
      const parse = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };
      if (!S.cart.length && values.cart) { S.cart = readCart(parse(values.cart)); changed = changed || S.cart.length > 0; }
      if (!S.fav.size && values.fav) { S.fav = readFav(parse(values.fav)); changed = changed || S.fav.size > 0; }
      if (!S.orders.length && values.orders) { const o = parse(values.orders); if (Array.isArray(o)) { S.orders = o; changed = changed || o.length > 0; } }
      if (changed) {
        try { localStorage.setItem('fc:cart', JSON.stringify(S.cart)); localStorage.setItem('fc:fav', JSON.stringify([...S.fav])); localStorage.setItem('fc:orders', JSON.stringify(S.orders)); } catch (e) { /* нет места */ }
        syncBadges();
        if (!overlay.open) rerender();
      }
    });
  }

  try { start(); } catch (err) {
    console.error(err);
    screen.innerHTML = `<div class="empty"><h2>Fly Cloud</h2><p>${esc(String(err && err.message))}</p></div>`;
  }
})();
