/* ============================================================
   FLY CLOUD — каталог
   Линейки → варианты (вкусы, цвета), вкусовые профили, цвета вкусов,
   «облачные» обложки товаров и чтение Google-таблицы.
   ============================================================ */
(function () {
  'use strict';

  const FC = (window.FC = window.FC || {});

  FC.CATEGORIES = ['liquid', 'disposable', 'pod', 'cartridge'];
  // Категории, где варианты — это вкусы (для них работает подбор по вкусу)
  FC.FLAVORED = ['liquid', 'disposable'];

  /* ── Вкусовые профили ─────────────────────────────────────
     Определяются по словам в названии вкуса. В таблице можно задать вручную (колонка «Теги»). */
  FC.TASTES = [
    { id: 'ice',    emoji: '❄️', re: /\b(ice|icy|frost|frozen|snow|snoow|cool|chill|menthol)\b/i },
    { id: 'berry',  emoji: '🫐', re: /berr|strawberr|raspberr|blueberr|blackberr|currant|cherry|razz/i },
    { id: 'tropic', emoji: '🥭', re: /mango|pineapple|passion|guava|dragon ?fruit|dragonfruit|coconut|banana|kiwi|colada|papaya|lychee/i },
    { id: 'sour',   emoji: '🍋', re: /\bsour\b|lemon|lime|citrus|orange|grapefruit/i },
    { id: 'sweet',  emoji: '🍬', re: /candy|bubblegum|gum\b|gummy|cream|vanilla|milk|cotton|caramel|cake|dessert|love|cloud|sweet/i },
    { id: 'fruit',  emoji: '🍏', re: /\bapple|\bpear\b|grape|melon|peach|pomegranate|\bplum|apricot/i },
    { id: 'fresh',  emoji: '🌿', re: /mint|\brose\b|anise|\btea\b|oolong|herb|basil/i },
    { id: 'drink',  emoji: '🥤', re: /lemonade|\bcola\b|energ|soda|mojito|vitamin|\brom\b|\brum\b|\btea\b|oolong|colada|drink/i },
  ];

  // Слова на русском и украинском → английские слова из названий (для поиска)
  const SYNONYMS = [
    [/^клубни|^полуни/, 'strawberry'], [/^малин/, 'raspberry'], [/^черни|^чорни/, 'blueberry'],
    [/^ежеви|^ожин/, 'blackberry'], [/^смород/, 'currant'], [/^вишн/, 'cherry'], [/^черешн/, 'cherry'],
    [/^виногр/, 'grape'], [/^арбуз|^кавун/, 'watermelon'], [/^дын|^дин/, 'melon'], [/^манг/, 'mango'],
    [/^анана/, 'pineapple'], [/^банан/, 'banana'], [/^лимонад/, 'lemonade'], [/^лимон/, 'lemon'],
    [/^лайм/, 'lime'], [/^ябл/, 'apple'], [/^груш/, 'pear'], [/^киви|^ківі/, 'kiwi'], [/^гранат/, 'pomegranate'],
    [/^мят|^м'ят|^мʼят/, 'mint'], [/^лёд|^лед|^лід|^холод|^ментол/, 'ice'], [/^перси/, 'peach'],
    [/^кокос/, 'coconut'], [/^маракуй/, 'passion'], [/^гуав/, 'guava'], [/^питай|^пітай|^драгон/, 'dragon'],
    [/^кол[аиу]/, 'cola'], [/^энерг|^енерг/, 'energ'], [/^конфет|^цукер/, 'candy'], [/^жвач|^жуйк|^жуваль/, 'bubblegum'],
    [/^сливк|^вершк|^крем/, 'cream'], [/^чай/, 'tea'], [/^роз/, 'rose'], [/^анис|^аніс/, 'anise'],
    [/^ваниль|^ваніль/, 'vanilla'], [/^молок/, 'milk'], [/^черн|^чорн/, 'black'], [/^серебр|^срібл/, 'silver'],
    [/^розов|^рожев/, 'pink'], [/^голуб|^син/, 'blue'], [/^картридж/, 'cartridge'], [/^испарит|^випаров/, 'cartridge'],
  ];

  /* ── Цвета вкусов ───────────────────────────────────────── */
  const FLAVOR_COLORS = [
    [/spearmint|peppermint/i, '#2fd39b'], [/mint/i, '#3fe0b0'], [/menthol/i, '#7ef0d8'],
    [/\b(ice|icy|frost|frozen|snow|snoow|cool)/i, '#8fdcff'],
    [/blue ?razz/i, '#3d7bff'], [/strawberr/i, '#ff4f6d'], [/raspberr|razz/i, '#ff3d8b'], [/blueberr/i, '#5468ff'],
    [/blackberr|blackcurrant|currant/i, '#6a2c91'], [/\bberr/i, '#d6336c'],
    [/dragon ?fruit|dragonfruit|pitaya/i, '#ff3fb4'], [/cherry/i, '#d1123f'], [/pomegranate/i, '#e0204f'],
    [/watermelon/i, '#ff5874'], [/\bmelon/i, '#f7d774'], [/grape/i, '#8b4dff'],
    [/mango/i, '#ffaa1d'], [/pineapple/i, '#ffd43b'], [/banana/i, '#ffe36e'], [/peach|apricot/i, '#ffa47a'],
    [/passion/i, '#ff7a45'], [/guava/i, '#ff8fab'], [/coconut/i, '#f3ece0'], [/kiwi/i, '#86cf3a'],
    [/lemonade/i, '#fff07a'], [/lemon(?!ade)/i, '#ffe94d'], [/\blime/i, '#a6e22e'], [/orange|vitamin/i, '#ff9a1f'],
    [/\bapple/i, '#8ad14b'], [/\bpear\b/i, '#cfe36a'], [/\bcola\b/i, '#7a3f1d'], [/energ/i, '#3dff9a'],
    [/candy|bubblegum|gum\b|gummy/i, '#ff8ae2'], [/cotton/i, '#c7b8ff'], [/cream|vanilla|milk/i, '#f6e3bf'],
    [/oolong|\btea\b/i, '#c9a46a'], [/\brose\b/i, '#ff9ec2'], [/anise|aniseed/i, '#4a3f66'], [/colada/i, '#fff3d6'],
    [/love/i, '#ff4fa0'], [/aurora/i, '#7ad8ff'], [/purple/i, '#9b5cff'], [/soda/i, '#ffd0e6'],
  ];
  // Цвета устройств (для pod-систем и картриджей)
  const DEVICE_COLORS = [
    [/black/i, '#2a2e3a'], [/silver|grey|gray/i, '#c3ccd8'], [/white/i, '#f4f6fb'], [/gold/i, '#e6b84f'],
    [/\bice\b/i, '#a8e6ff'], [/blue/i, '#4d8dff'], [/pink|rose/i, '#ff8fc0'], [/green/i, '#3bbf7a'],
    [/red/i, '#ef4357'], [/purple|violet/i, '#9b5cff'],
  ];

  const hashStr = (s) => {
    let h = 2166136261;
    for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  };
  FC.hashStr = hashStr;

  function rng(seed) {
    let a = seed || 1;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const hexToRgb = (h) => {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, k) => {
    const x = hexToRgb(a), y = hexToRgb(b);
    return rgbToHex(x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k);
  };
  const hsl = (h, s, l) => {
    s /= 100; l /= 100;
    const f = (n) => {
      const k = (n + h / 30) % 12;
      return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    };
    return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
  };
  FC.mix = mix;

  // Цвета варианта: по словам в названии, в порядке появления; если не нашлось — по хэшу
  function colorsOf(name, seedKey, category) {
    const found = [];
    const used = new Set();
    (FC.FLAVORED.includes(category) ? FLAVOR_COLORS : DEVICE_COLORS).forEach(([re, color]) => {
      const m = name.match(re);
      if (m && !used.has(color)) { used.add(color); found.push({ at: m.index, color }); }
    });
    found.sort((a, b) => a.at - b.at);
    const list = found.map((f) => f.color).slice(0, 3);
    if (!list.length) {
      // не узнали цвет: вкусы — любой оттенок, устройства — в холодной гамме
      const h = FC.FLAVORED.includes(category) ? hashStr(seedKey || name) % 360 : 195 + (hashStr(seedKey || name) % 80);
      list.push(hsl(h, 80, 62), hsl((h + 40) % 360, 85, 70));
    }
    if (list.length === 1) list.push(mix(list[0], '#7fb2ff', 0.45));
    return list;
  }

  function tastesOf(name, manual) {
    if (manual && manual.length) return manual;
    return FC.TASTES.filter((t) => t.re.test(name)).map((t) => t.id);
  }

  /* ── Обложка товара: облачная картинка в цветах вкуса ───── */
  const GLYPHS = {
    liquid: (body, band) => `
      <path d="M47 13h6l1.5 7h-9z" fill="${body}" stroke="#fff" stroke-opacity=".9" stroke-width="1.2" stroke-linejoin="round"/>
      <rect x="41.5" y="19.5" width="17" height="13" rx="3" fill="${body}" stroke="#fff" stroke-opacity=".9" stroke-width="1.2"/>
      <rect x="33" y="32" width="34" height="44" rx="8" fill="${body}" stroke="#fff" stroke-opacity=".95" stroke-width="1.4"/>
      <rect x="33.7" y="46" width="32.6" height="16" fill="${band}" opacity=".92"/>
      <path d="M38 37v34" stroke="#fff" stroke-opacity=".75" stroke-width="2.2" stroke-linecap="round"/>`,
    disposable: (body, band) => `
      <rect x="42.5" y="10" width="15" height="11" rx="5" fill="${body}" stroke="#fff" stroke-opacity=".9" stroke-width="1.2"/>
      <rect x="35" y="18" width="30" height="58" rx="13" fill="${body}" stroke="#fff" stroke-opacity=".95" stroke-width="1.4"/>
      <path d="M35.7 44c9 5 19.6 -5 28.6 0v14c-9-5-19.6 5-28.6 0z" fill="${band}" opacity=".92"/>
      <circle cx="50" cy="67" r="2.4" fill="#fff" opacity=".9"/>
      <path d="M40.5 25v40" stroke="#fff" stroke-opacity=".75" stroke-width="2.2" stroke-linecap="round"/>`,
    pod: (body, band) => `
      <rect x="37" y="12" width="26" height="64" rx="12" fill="${body}" stroke="#fff" stroke-opacity=".9" stroke-width="1.4"/>
      <rect x="42" y="19" width="16" height="20" rx="6" fill="${band}" opacity=".85" stroke="#fff" stroke-opacity=".7" stroke-width="1"/>
      <rect x="47" y="47" width="6" height="11" rx="3" fill="#fff" opacity=".85"/>
      <path d="M41.5 22v48" stroke="#fff" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/>`,
    cartridge: (body, band) => `
      <rect x="43" y="16" width="14" height="11" rx="4" fill="${body}" stroke="#fff" stroke-opacity=".9" stroke-width="1.2"/>
      <rect x="37" y="25" width="26" height="46" rx="7" fill="${body}" stroke="#fff" stroke-opacity=".95" stroke-width="1.4"/>
      <rect x="41" y="40" width="18" height="26" rx="4" fill="${band}" opacity=".9"/>
      <path d="M41 30v36" stroke="#fff" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/>`,
  };

  function artSvg(v) {
    const r = rng(hashStr(v.key));
    const [c1, c2, c3 = mix(c1, c2, 0.5)] = v.colors;
    const device = v.category === 'pod' ? c1 : 'rgba(255,255,255,.72)';
    const band = v.category === 'pod' ? mix(c2, '#ffffff', 0.25) : mix(c1, '#1b2350', 0.12);
    const blob = (id, color) => `<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity=".95"/><stop offset=".55" stop-color="${color}" stop-opacity=".45"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
    const bx = () => (12 + r() * 76).toFixed(1);
    const by = () => (10 + r() * 46).toFixed(1);
    const glyph = (GLYPHS[v.category] || GLYPHS.liquid)(device, band);
    const dy = v.category === 'pod' ? 2 : 4;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="${mix(c2, '#ffffff', 0.18)}"/><stop offset="1" stop-color="${mix(c1, '#ffffff', 0.42)}"/></linearGradient>
${blob('a', c1)}${blob('b', c2)}${blob('c', c3)}
<linearGradient id="cl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="${mix(c1, '#ffffff', 0.78)}"/></linearGradient>
</defs>
<rect width="100" height="100" fill="url(#bg)"/>
<circle cx="${bx()}" cy="${by()}" r="${(26 + r() * 14).toFixed(1)}" fill="url(#a)"/>
<circle cx="${bx()}" cy="${by()}" r="${(22 + r() * 12).toFixed(1)}" fill="url(#b)"/>
<circle cx="${bx()}" cy="${by()}" r="${(16 + r() * 10).toFixed(1)}" fill="url(#c)"/>
<path d="M-4 100V83c5-7 14-8 19-3 3-9 15-11 21-4 5-9 19-10 25 0 6-7 18-5 21 3 6-4 15-1 22 5v16z" fill="#ffffff" opacity=".5" transform="translate(0 -9)"/>
<g transform="translate(0 ${dy})">${glyph}</g>
<path d="M-4 100V86c6-6 15-6 19 0 4-8 15-9 21-2 5-8 18-8 24 1 6-6 17-5 21 2 6-4 14-2 23 5v8z" fill="url(#cl)"/>
</svg>`;
  }

  const artCache = new Map();
  FC.artOf = (v) => {
    if (v.img) return v.img;
    let uri = artCache.get(v.key);
    if (!uri) {
      uri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(artSvg(v));
      artCache.set(v.key, uri);
    }
    return uri;
  };
  FC.coverArt = (v) => (v.img ? FC.artOf({ ...v, img: null }) : FC.artOf(v)); // обложка-заглушка, если фото не загрузилось

  /* ── Сборка каталога ────────────────────────────────────── */
  const norm = (s) => String(s ?? '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  FC.norm = norm;

  const slug = (s) => norm(s).normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9а-яіїєґ]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
  FC.slug = slug;

  // lines: [{ id, name, category, spec, badge, price, oldPrice, flavors: [string | {name, price, oldPrice, img, tags, inStock}], soldOut }]
  FC.buildCatalog = function (lines) {
    const out = { lines: [], byId: new Map(), variants: new Map() };
    let order = 0;
    lines.forEach((src, li) => {
      if (!src || !src.name) return;
      let id = src.id ? String(src.id) : slug(src.name);
      while (out.byId.has(id)) id += '-2';
      const category = FC.CATEGORIES.includes(src.category) ? src.category : 'liquid';
      const line = {
        id, name: String(src.name), category, spec: src.spec || '', badge: src.badge || '',
        order: li, variants: [],
      };
      const soldOut = new Set((src.soldOut || []).map(norm));
      const seen = new Set();
      (src.flavors || []).forEach((f) => {
        const o = typeof f === 'string' ? { name: f } : f || {};
        const name = String(o.name || '').trim();
        if (!name) return;
        let key = `${id}:${slug(name)}`;
        if (seen.has(key)) return;
        seen.add(key);
        const price = Number(o.price ?? src.price);
        if (!Number.isFinite(price)) return;
        const oldRaw = Number(o.oldPrice ?? src.oldPrice);
        const oldPrice = Number.isFinite(oldRaw) && oldRaw > price ? oldRaw : null;
        const v = {
          key, line, category, name, price, oldPrice,
          off: oldPrice ? Math.round((1 - price / oldPrice) * 100) : 0,
          inStock: o.inStock !== false && !soldOut.has(norm(name)),
          img: o.img || null,
          colors: colorsOf(name, key, category),
          tastes: FC.FLAVORED.includes(category) ? tastesOf(name, o.tags) : [],
          order: order++,
        };
        v.search = norm(`${line.name} ${name} ${line.spec}`);
        line.variants.push(v);
        out.variants.set(key, v);
      });
      if (!line.variants.length) return;
      const prices = line.variants.map((v) => v.price);
      line.minPrice = Math.min(...prices);
      line.maxPrice = Math.max(...prices);
      const cheapest = line.variants.find((v) => v.price === line.minPrice);
      line.oldPrice = cheapest.oldPrice;
      line.off = cheapest.off;
      line.inStock = line.variants.filter((v) => v.inStock).length;
      line.cover = line.variants.find((v) => v.inStock) || line.variants[0];
      out.lines.push(line);
      out.byId.set(id, line);
    });
    return out;
  };

  /* ── Поиск ──────────────────────────────────────────────── */
  // Каждое слово запроса должно найтись; русские названия фруктов понимаются через SYNONYMS
  FC.matcher = function (query) {
    const words = norm(query).split(' ').filter(Boolean);
    if (!words.length) return null;
    const groups = words.map((w) => {
      const alt = [w];
      SYNONYMS.forEach(([re, en]) => { if (re.test(w)) alt.push(en); });
      return alt;
    });
    return (text) => groups.every((alt) => alt.some((w) => text.includes(w)));
  };

  /* ── Google-таблица ───────────────────────────────────────
     Одна строка — один вариант (вкус). Строки с одинаковой «Линейкой» собираются в одну линейку.
     Колонки: Линейка | Вкус | Категория | Цена | Старая цена | Описание | В наличии | Показывать | Фото | Метка | Теги */
  FC.sheetCsvUrl = function (url) {
    const u = String(url).trim();
    const gid = (u.match(/[#&?]gid=(\d+)/) || [])[1];
    if (/\/spreadsheets\/d\/e\//.test(u)) {
      const base = u.split(/[?#]/)[0].replace(/\/pub(html)?$/, '/pub');
      return `${base}?output=csv${gid ? `&gid=${gid}&single=true` : ''}`;
    }
    const id = (u.match(/\/spreadsheets\/d\/([\w-]+)/) || [])[1];
    return id ? `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv${gid ? `&gid=${gid}` : ''}` : u;
  };

  FC.parseCsv = function (text) {
    const rows = [];
    let row = [], cell = '', q = false;
    const s = String(text).replace(/^﻿/, '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) {
        if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
        continue;
      }
      if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && s[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((v) => String(v).trim()));
  };

  const CAT_WORDS = {
    liquid: ['liquid', 'liquids', 'жидкости', 'жидкость', 'жижа', 'рідини', 'рідина'],
    disposable: ['disposable', 'disposables', 'одноразки', 'одноразка', 'одноразові', 'одноразова'],
    pod: ['pod', 'pods', 'pod-системы', 'pod-система', 'pod системы', 'поды', 'pod-системи', 'pod systems', 'устройства'],
    cartridge: ['cartridge', 'cartridges', 'картриджи', 'картридж', 'картриджі', 'испарители'],
  };
  const BADGE_WORDS = { hit: ['hit', 'хит', 'хіт', 'топ', 'top'], new: ['new', 'новинка', 'новое', 'нове'] };

  const num = (v) => {
    const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.').replace(/[^\d.]/g, ''));
    return Number.isFinite(n) ? n : null;
  };
  const yes = (v, empty) => {
    const s = norm(v);
    if (!s) return empty;
    return ['true', 'да', 'так', 'yes', '1', '+', 'v', '✓', '✔', 'x', 'есть', 'є', 'истина'].includes(s);
  };

  function photo(v) {
    const s = String(v || '').trim();
    if (!s) return null;
    const drive = s.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=)([\w-]+)/);
    if (drive) return `https://drive.google.com/thumbnail?id=${drive[1]}&sz=w800`;
    if (/^https?:\/\//i.test(s)) return s;
    return s.replace(/^\/+/, '');
  }

  FC.linesFromSheet = function (table) {
    const problems = [];
    if (table.length < 2) return { lines: [], problems: ['таблица пустая'] };
    const head = table[0].map(norm);
    const col = (...names) => head.findIndex((h) => names.includes(h));
    const c = {
      line: col('линейка', 'линия', 'товар', 'модель', 'line', 'product', 'лінійка'),
      name: col('вкус', 'вариант', 'цвет', 'смак', 'flavor', 'flavour', 'variant'),
      category: col('категория', 'категорія', 'category'),
      price: col('цена', 'ціна', 'price'),
      old: col('старая цена', 'стара ціна', 'old price', 'цена до скидки'),
      spec: col('описание', 'характеристики', 'опис', 'spec', 'description'),
      stock: col('в наличии', 'наличие', 'в наявності', 'stock'),
      show: col('показывать', 'показувати', 'show', 'visible'),
      img: col('фото', 'картинка', 'photo', 'image'),
      badge: col('метка', 'мітка', 'badge'),
      tags: col('теги', 'tags', 'вкусы'),
    };
    if (c.line < 0 || c.name < 0 || c.price < 0) {
      return { lines: [], problems: ['в первой строке нужны колонки «Линейка», «Вкус» и «Цена»'] };
    }
    const tasteByWord = {};
    FC.TASTES.forEach((t) => {
      tasteByWord[t.id] = t.id;
      Object.values(FC.I18N || {}).forEach((l) => { if (l.taste && l.taste[t.id]) tasteByWord[norm(l.taste[t.id])] = t.id; });
    });

    const byName = new Map();
    table.slice(1).forEach((r, n) => {
      const get = (i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
      const lineName = get(c.line), name = get(c.name);
      if (!lineName && !name) return;
      const where = `строка ${n + 2}`;
      if (!lineName || !name) { problems.push(`${where}: нет линейки или вкуса — пропущена`); return; }
      if (!yes(get(c.show), true)) return;
      const price = num(get(c.price));
      if (price == null) { problems.push(`${where} (${lineName} · ${name}): нет цены — пропущена`); return; }

      let line = byName.get(norm(lineName));
      if (!line) {
        const rawCat = norm(get(c.category));
        const category = Object.keys(CAT_WORDS).find((k) => CAT_WORDS[k].includes(rawCat)) || 'liquid';
        if (rawCat && !CAT_WORDS[category].includes(rawCat)) problems.push(`${where}: неизвестная категория «${get(c.category)}»`);
        line = { id: slug(lineName), name: lineName, category, spec: '', badge: '', flavors: [] };
        byName.set(norm(lineName), line);
      }
      if (!line.spec && get(c.spec)) line.spec = get(c.spec);
      const b = norm(get(c.badge));
      if (!line.badge && b) line.badge = Object.keys(BADGE_WORDS).find((k) => BADGE_WORDS[k].includes(b)) || '';
      const tags = get(c.tags).split(/[,;]/).map((s) => tasteByWord[norm(s)]).filter(Boolean);
      line.flavors.push({
        name, price, oldPrice: num(get(c.old)),
        inStock: yes(get(c.stock), true),
        img: photo(get(c.img)),
        tags: tags.length ? tags : null,
      });
    });
    return { lines: [...byName.values()], problems };
  };
})();
