/* ============================================================
   FLY CLOUD — живое небо
   Небо меняется по времени суток (рассвет, день, закат, ночь),
   облака плывут слоями. Пальцем — подуть ветром, нажатие — выдохнуть облачко.
   Рисуется на двух холстах: дальние облака позади надписи, ближние — поверх.
   ============================================================ */
(function () {
  'use strict';

  const FC = (window.FC = window.FC || {});

  const PHASES = {
    dawn: {
      top: '#4f63c9', mid: '#ee9cb7', low: '#ffd7a6', light: '#fff5ee', shade: '#c28fb3', far: '#f4c3c8',
      body: { x: 0.16, y: 0.9, r: 0.075, color: '#ffe7b0', glow: [255, 196, 140, 0.55] }, stars: 0,
    },
    day: {
      top: '#2a78ff', mid: '#64abff', low: '#cfe6ff', light: '#ffffff', shade: '#b3c7e9', far: '#e4f0ff',
      body: { x: 0.84, y: 0.2, r: 0.06, color: '#fffbea', glow: [255, 248, 214, 0.6] }, stars: 0,
    },
    sunset: {
      top: '#2b2867', mid: '#c95b8b', low: '#ffac63', light: '#ffe2cf', shade: '#8f4c78', far: '#efa08e',
      body: { x: 0.8, y: 0.86, r: 0.09, color: '#ffc47c', glow: [255, 140, 90, 0.55] }, stars: 0.25,
    },
    night: {
      top: '#040a1e', mid: '#0f1b48', low: '#24346e', light: '#a6b3e4', shade: '#28336b', far: '#38468a',
      body: { x: 0.82, y: 0.22, r: 0.05, color: '#f3f0ff', glow: [170, 185, 255, 0.35], moon: true }, stars: 1,
    },
  };
  FC.SKY_PHASES = Object.keys(PHASES);

  FC.skyPhase = function (date) {
    const d = date || new Date();
    const h = d.getHours() + d.getMinutes() / 60;
    if (h >= 5 && h < 8) return 'dawn';
    if (h >= 8 && h < 17.5) return 'day';
    if (h >= 17.5 && h < 21) return 'sunset';
    return 'night';
  };

  const rgb = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const mixHex = (a, b, k) => (FC.mix ? FC.mix(a, b, k) : a);

  function rand(seed) {
    let s = seed >>> 0 || 7;
    return () => {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  // Мягкий круг: плотный в центре, к краю тает — из таких «пуфов» складывается облако
  function puff(g, x, y, r, color, alpha) {
    const [R, G, B] = rgb(color);
    const a = alpha == null ? 1 : alpha;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(${R},${G},${B},${a})`);
    grd.addColorStop(0.6, `rgba(${R},${G},${B},${a * 0.96})`);
    grd.addColorStop(0.84, `rgba(${R},${G},${B},${a * 0.45})`);
    grd.addColorStop(1, `rgba(${R},${G},${B},0)`);
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  // Облако: ряд пуфов, в середине выше и крупнее; снизу тень, сверху свет
  function cloudSprite(r, w, light, shade) {
    const puffs = [];
    const n = 5 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const bump = Math.sin(t * Math.PI);
      puffs.push({
        x: w * (0.1 + t * 0.8) + (r() - 0.5) * w * 0.06,
        y: -bump * w * 0.13 - r() * w * 0.04,
        r: w * (0.09 + bump * 0.11 + r() * 0.05),
      });
    }
    for (let i = 0; i < 2 + Math.floor(r() * 2); i++) {
      puffs.push({ x: w * (0.3 + r() * 0.4), y: -w * (0.16 + r() * 0.06), r: w * (0.1 + r() * 0.06) });
    }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    puffs.forEach((p) => {
      x0 = Math.min(x0, p.x - p.r); x1 = Math.max(x1, p.x + p.r);
      y0 = Math.min(y0, p.y - p.r); y1 = Math.max(y1, p.y + p.r * 0.7);
    });
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.ceil(x1 - x0));
    c.height = Math.max(2, Math.ceil(y1 - y0));
    const g = c.getContext('2d');
    g.translate(-x0, -y0);
    puffs.forEach((p) => puff(g, p.x, p.y + p.r * 0.16, p.r, shade));
    puffs.forEach((p) => puff(g, p.x - p.r * 0.06, p.y - p.r * 0.1, p.r * 0.84, light));
    // плоское «дно» облака тает книзу
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'destination-out';
    const base = c.height * 0.66;
    const fade = g.createLinearGradient(0, base, 0, c.height);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = fade;
    g.fillRect(0, base, c.width, c.height - base);
    return c;
  }

  const LAYERS = [
    { k: 0.34, n: 6, size: [0.16, 0.26], y: [0.06, 0.46], tint: 0.55, alpha: 0.7, speed: 7 },
    { k: 0.62, n: 4, size: [0.26, 0.38], y: [0.22, 0.6], tint: 0.25, alpha: 0.9, speed: 13 },
    { k: 1, n: 3, size: [0.42, 0.6], y: [0.72, 0.9], tint: 0, alpha: 1, speed: 22, front: true },
  ];

  FC.mountSky = function (root, opts) {
    const o = opts || {};
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const back = document.createElement('canvas');
    const front = document.createElement('canvas');
    back.className = 'sky-back';
    front.className = 'sky-front';
    back.setAttribute('aria-hidden', 'true');
    front.setAttribute('aria-hidden', 'true');
    root.insertBefore(back, root.firstChild);
    root.appendChild(front);
    const gb = back.getContext('2d');
    const gf = front.getContext('2d');

    let phase = o.phase || FC.skyPhase();
    let pal = PHASES[phase];
    let W = 0, H = 0, dpr = 1;
    let clouds = [], floor = [], stars = [], puffs = [];
    let floorSpan = 0;
    let wind = 0, clock = 0, raf = 0, last = 0, visible = true, alive = true;
    const seed = o.seed || 20261209;

    function build() {
      const r = rand(seed);
      clouds = [];
      LAYERS.forEach((L, li) => {
        const light = mixHex(pal.light, pal.far, L.tint);
        const shade = mixHex(pal.shade, pal.far, L.tint);
        for (let i = 0; i < L.n; i++) {
          const w = W * (L.size[0] + r() * (L.size[1] - L.size[0]));
          const sprite = cloudSprite(r, w, light, shade);
          clouds.push({
            L, li, sprite,
            x: ((i + r() * 0.8) / L.n) * (W + sprite.width) - sprite.width * 0.5,
            y: H * (L.y[0] + r() * (L.y[1] - L.y[0])),
            bob: r() * Math.PI * 2,
            kick: 0,
          });
        }
      });
      // гряда облаков по нижнему краю — «мы над облаками»
      floor = [];
      const fw = Math.max(W * 0.36, 120 * dpr);
      const gap = fw * 0.62;
      const count = Math.ceil(W / gap) + 3;
      floorSpan = count * gap;
      for (let i = 0; i < count; i++) {
        const sprite = cloudSprite(r, fw * (0.9 + r() * 0.3), pal.light, pal.shade);
        floor.push({ sprite, x: i * gap - fw * 0.5, y: H - sprite.height * (0.62 + r() * 0.14) });
      }
      stars = [];
      if (pal.stars) {
        for (let i = 0; i < 70; i++) {
          stars.push({ x: r() * W, y: r() * H * 0.72, s: (0.5 + r() * 1.3) * dpr, p: r() * 6.28, v: 0.8 + r() * 2.2 });
        }
      }
    }

    function size() {
      const rect = root.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(rect.width * dpr), h = Math.round(rect.height * dpr);
      if (w === W && h === H) return false;
      W = w; H = h;
      back.width = front.width = W;
      back.height = front.height = H;
      build();
      return true;
    }

    function drawBack(t) {
      const g = gb;
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, pal.top);
      sky.addColorStop(0.55, pal.mid);
      sky.addColorStop(1, pal.low);
      g.globalAlpha = 1;
      g.fillStyle = sky;
      g.fillRect(0, 0, W, H);

      stars.forEach((s) => {
        g.globalAlpha = pal.stars * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.v + s.p)));
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(s.x, s.y, s.s, 0, Math.PI * 2);
        g.fill();
      });
      g.globalAlpha = 1;

      const b = pal.body;
      const bx = b.x * W, by = b.y * H, br = b.r * (W + H) * 0.62;
      const [R, G, B, A] = b.glow;
      const glow = g.createRadialGradient(bx, by, br * 0.6, bx, by, br * 5);
      glow.addColorStop(0, `rgba(${R},${G},${B},${A})`);
      glow.addColorStop(1, `rgba(${R},${G},${B},0)`);
      g.fillStyle = glow;
      g.fillRect(0, 0, W, H);
      g.fillStyle = b.color;
      g.beginPath();
      g.arc(bx, by, br, 0, Math.PI * 2);
      g.fill();
      if (b.moon) { // лунные «моря»
        g.globalAlpha = 0.09;
        g.fillStyle = '#3b3f73';
        [[-0.3, -0.2, 0.28], [0.25, 0.15, 0.22], [-0.05, 0.35, 0.16]].forEach(([dx, dy, rr]) => {
          g.beginPath(); g.arc(bx + dx * br, by + dy * br, rr * br, 0, Math.PI * 2); g.fill();
        });
        g.globalAlpha = 1;
      }

      clouds.forEach((c) => { if (!c.L.front) drawCloud(g, c, t); });
    }

    function drawCloud(g, c, t) {
      g.globalAlpha = c.L.alpha;
      g.drawImage(c.sprite, Math.round(c.x), Math.round(c.y - c.sprite.height * 0.6 + Math.sin(t * 0.5 + c.bob) * 2 * dpr));
    }

    function drawFront(t) {
      const g = gf;
      g.clearRect(0, 0, W, H);
      clouds.forEach((c) => { if (c.L.front) drawCloud(g, c, t); });
      g.globalAlpha = 1;
      floor.forEach((f) => g.drawImage(f.sprite, Math.round(f.x), Math.round(f.y)));
      puffs.forEach((p) => {
        const k = p.age / p.life;
        puff(g, p.x, p.y, p.r * (0.4 + k * 1.2), pal.light, 0.9 * (1 - k) * (1 - k));
      });
    }

    function step(dt) {
      wind *= Math.pow(0.18, dt);
      clouds.forEach((c) => {
        c.kick *= Math.pow(0.25, dt);
        c.x += (c.L.speed * dpr + wind * c.L.k + c.kick) * dt;
        const sw = c.sprite.width;
        if (c.x > W + 4) c.x = -sw - 4;
        else if (c.x < -sw - 4) c.x = W + 4;
      });
      floor.forEach((f) => {
        f.x += (4 * dpr + wind * 0.5) * dt;
        const fw = f.sprite.width;
        if (f.x > floorSpan - fw) f.x -= floorSpan;
        else if (f.x < -fw) f.x += floorSpan;
      });
      puffs = puffs.filter((p) => {
        p.age += dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= Math.pow(0.3, dt); p.vy = p.vy * Math.pow(0.3, dt) - 6 * dpr * dt;
        return p.age < p.life;
      });
    }

    function frame() {
      drawBack(clock);
      drawFront(clock);
    }

    function loop(now) {
      raf = 0;
      if (!alive || !visible || document.hidden) return;
      raf = requestAnimationFrame(loop);
      if (last && now - last < 1000 / 31) return;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      clock += dt;
      step(dt);
      frame();
    }

    function wake() {
      if (reduce || raf || !alive || !visible || document.hidden) return;
      last = 0;
      raf = requestAnimationFrame(loop);
    }

    // ── Палец: вести — ветер, нажать — облачко ──
    const drag = { on: false, x: 0, y: 0, moved: false, id: null };
    const local = (e) => {
      const rect = root.getBoundingClientRect();
      return [(e.clientX - rect.left) * dpr, (e.clientY - rect.top) * dpr];
    };
    function exhale(x, y) {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + Math.random() * 0.5;
        const sp = (30 + Math.random() * 60) * dpr;
        puffs.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6, r: (14 + Math.random() * 18) * dpr, age: 0, life: 1.2 + Math.random() * 0.6 });
      }
      puffs.push({ x, y, vx: 0, vy: -8 * dpr, r: 42 * dpr, age: 0, life: 1.8 });
      clouds.forEach((c) => {
        const cx = c.x + c.sprite.width / 2, cy = c.y;
        const d = Math.hypot(cx - x, cy - y);
        const reach = W * 0.45;
        if (d < reach) c.kick += Math.sign(cx - x || 1) * (1 - d / reach) * 180 * dpr * c.L.k;
      });
      if (o.onPuff) o.onPuff();
      wake();
    }
    function onDown(e) {
      if (!o.interactive && o.interactive !== undefined) return;
      drag.on = true; drag.moved = false; drag.x = e.clientX; drag.y = e.clientY; drag.id = e.pointerId;
    }
    function onMove(e) {
      if (!drag.on || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 6 || Math.abs(e.clientY - drag.y) > 6) drag.moved = true;
      if (drag.moved) {
        wind = Math.max(-260 * dpr, Math.min(260 * dpr, wind + dx * 6 * dpr));
        drag.x = e.clientX; drag.y = e.clientY;
      }
    }
    function onUp(e) {
      if (!drag.on || e.pointerId !== drag.id) return;
      drag.on = false;
      if (!drag.moved && e.type === 'pointerup') {
        const [x, y] = local(e);
        exhale(x, y);
      }
    }
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerup', onUp);
    root.addEventListener('pointercancel', onUp);

    let io = null, ro = null;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; wake(); });
      io.observe(root);
    }
    if ('ResizeObserver' in window) {
      ro = new ResizeObserver(() => { if (size()) frame(); });
      ro.observe(root);
    }
    const onVis = () => wake();
    document.addEventListener('visibilitychange', onVis);

    size();
    if (W) frame();
    wake();

    return {
      get phase() { return phase; },
      setPhase(p) {
        if (!PHASES[p] || p === phase) return;
        phase = p; pal = PHASES[p];
        build(); frame();
      },
      puff: () => exhale(W * 0.5, H * 0.55),
      destroy() {
        alive = false;
        if (raf) cancelAnimationFrame(raf);
        if (io) io.disconnect();
        if (ro) ro.disconnect();
        document.removeEventListener('visibilitychange', onVis);
        root.removeEventListener('pointerdown', onDown);
        root.removeEventListener('pointermove', onMove);
        root.removeEventListener('pointerup', onUp);
        root.removeEventListener('pointercancel', onUp);
        back.remove(); front.remove();
      },
    };
  };
})();
