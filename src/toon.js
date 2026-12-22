/* Рисованные эффекты «как в аниме» на одном canvas поверх страницы: вспышка клиньями, мультяшные облачка,
   линии скорости, надписи-звукоподражания, пружина кнопки, влёт смазом.
   Идея — Sakuga VFX (MIT, Justin Finkelman, github.com/finktheartist/sakuga-vfx); код свой, под стиль игры:
   цвета из переменных style.css, обводка --navy 2,5 px, надписи шрифтом Unbounded, по-русски.
   Правила: эффект уходит, сжимаясь или истончаясь, прозрачность не меняется; нажатий не ловит и вёрстку не двигает
   (canvas fixed, у элементов только свойства scale и translate); случайность — Math.random, запомненный при загрузке,
   как visRand в ui.js, поэтому случайность игры не тратится; при prefers-reduced-motion ничего не рисуется
   и canvas даже не создаётся. Когда и с какой силой звать эффекты, решает ui.js. */
const Toon = (() => {
  const rnd = Math.random;
  const off = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const items = [], springs = new Set();
  let cv = null, g = null, raf = 0, last = 0, W = 0, H = 0, dpr = 1, pal = null;

  const css = (k, d) => getComputedStyle(document.documentElement).getPropertyValue(k).trim() || d;
  function colors() {
    pal = { navy: css('--navy', '#1B1F4B'), paper: css('--paper', '#FFFDF6'), yellow: css('--yellow', '#FFD23F'), red: css('--red', '#F0503C'), dust: '#C9C6BA' };
    return pal;
  }
  function canvas() {
    if (!cv) {
      cv = document.createElement('canvas');
      cv.className = 'toon';
      cv.setAttribute('aria-hidden', 'true');
      document.body.appendChild(cv);
      g = cv.getContext('2d');
    }
    const w = innerWidth, h = innerHeight, d = Math.min(2, window.devicePixelRatio || 1);
    if (w !== W || h !== H || d !== dpr) { W = w; H = h; dpr = d; cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
  }
  function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    springs.forEach((s) => { if (!s.step(dt)) springs.delete(s); });
    if (cv) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      for (let i = items.length - 1; i >= 0; i--) { items[i].t += dt; if (items[i].t >= items[i].life) items.splice(i, 1); }
      items.forEach((it) => { if (it.t >= 0) { g.save(); it.draw(it.t / it.life); g.restore(); } });
    }
    raf = items.length || springs.size ? requestAnimationFrame(tick) : 0;
  }
  /* delay в секундах: элемент ждёт своей доли такта */
  function add(life, draw, delay) { canvas(); items.push({ t: -(delay || 0), life, draw }); kick(); }

  const back = (x, k) => { const a = k == null ? 1.8 : k; return 1 + (a + 1) * Math.pow(x - 1, 3) + a * Math.pow(x - 1, 2); };
  const out = (x) => 1 - Math.pow(1 - x, 3);
  const clamp = (x) => Math.max(0, Math.min(1, x));

  /* Клинья от края овала вокруг рамки наружу: кончик вылетает с перелётом, потом клин уезжает и истончается.
     width — ширина основания; тонкие клинья цвета обводки читаются как линии скорости */
  function burst(r, o) {
    const p = pal, n = o.n || 10, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const rx = r.width / 2 + (o.pad || 8), ry = r.height / 2 + (o.pad || 8);
    const spin = rnd() * Math.PI * 2;
    const rays = [];
    for (let i = 0; i < n; i++) {
      const a = spin + (i / n) * Math.PI * 2 + (rnd() - 0.5) * (Math.PI / n);
      rays.push({ a, len: (o.len || 30) * (0.7 + rnd() * 0.6), w: (o.width || 12) * (0.75 + rnd() * 0.5) });
    }
    const fill = o.fill || p.yellow, line = o.thin ? 0 : 2.5;
    add(o.life || 0.5, (k) => {
      const grow = back(clamp(k / 0.35)), go = out(clamp((k - 0.3) / 0.7));
      g.lineJoin = 'round';
      g.lineWidth = line;
      g.strokeStyle = p.navy;
      g.fillStyle = fill;
      rays.forEach((ray) => {
        const c = Math.cos(ray.a), s = Math.sin(ray.a);
        const x0 = cx + c * rx, y0 = cy + s * ry;
        const tip = ray.len * grow, base = ray.len * go * 0.9, w = ray.w * (1 - go);
        if (w <= 0.2 || tip <= base) return;
        const bx = x0 + c * base, by = y0 + s * base;
        g.beginPath();
        g.moveTo(bx - s * w / 2, by + c * w / 2);
        g.lineTo(x0 + c * tip, y0 + s * tip);
        g.lineTo(bx + s * w / 2, by - c * w / 2);
        g.closePath();
        g.fill();
        if (line) g.stroke();
      });
    }, o.delay);
  }

  /* Облачко из трёх-четырёх кругов с общей обводкой: раздувается, отлетает, сжимается в точку */
  function puff(x, y, o) {
    const p = pal, size = o.size || 12, lobes = [];
    const m = 3 + Math.floor(rnd() * 2);
    for (let i = 0; i < m; i++) lobes.push({ x: (rnd() - 0.5) * size * 1.3, y: (rnd() - 0.5) * size * 0.7, r: size * (0.55 + rnd() * 0.4) });
    const vx = o.vx || 0, vy = o.vy || 0, fill = o.fill || p.paper;
    add(o.life || 0.7, (k) => {
      const s = k < 0.25 ? back(k / 0.25) : k < 0.55 ? 1 : 1 - out((k - 0.55) / 0.45);
      if (s <= 0.02) return;
      const d = 1 - Math.exp(-4 * k), px = x + vx * d, py = y + vy * d;
      g.translate(px, py);
      g.scale(s, s);
      g.beginPath();
      lobes.forEach((l) => { g.moveTo(l.x + l.r, l.y); g.arc(l.x, l.y, l.r, 0, Math.PI * 2); });
      g.lineWidth = 5 / Math.max(s, 0.4);
      g.strokeStyle = p.navy;
      g.stroke();
      g.fillStyle = fill;
      g.fill();
    }, o.delay);
  }
  /* пучок облачков вокруг точки; dir — общий снос (например вниз-в-стороны для пыли) */
  function puffs(x, y, n, o) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.8, v = (o.reach || 30) * (0.6 + rnd() * 0.6);
      puff(x + Math.cos(a) * (o.spread || 10), y + Math.sin(a) * (o.spread || 10) * 0.5, {
        size: (o.size || 11) * (0.8 + rnd() * 0.4), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.55 + (o.lift || 0),
        fill: o.fill, life: (o.life || 0.7) * (0.85 + rnd() * 0.3), delay: (o.delay || 0) + i * 0.02,
      });
    }
  }

  /* Надпись-звукоподражание: выскакивает с перелётом и сплющенностью, стоит, уходит, сплющиваясь в черту.
     Жёлтая заливка, обводка и тень цвета --navy, как у логотипа в меню */
  function word(x, y, text, o) {
    const p = pal, size = o.size || 30, rot = o.rot == null ? -0.12 : o.rot, fill = o.fill || p.yellow;
    /* надпись целиком на экране: центр не ближе половины ширины (с обводкой) к краю */
    canvas();
    g.font = `700 ${size}px Unbounded, Nunito, system-ui, sans-serif`;
    const half = g.measureText(text).width / 2 + size * 0.2 + 6;
    x = half * 2 >= W ? W / 2 : Math.max(half, Math.min(W - half, x));
    add(o.life || 1.1, (k) => {
      let sx, sy;
      if (k < 0.2) { const b = back(k / 0.2, 2.6); sx = b * (1 + 0.25 * (1 - k / 0.2)); sy = b * (1 - 0.2 * (1 - k / 0.2)); }
      else if (k < 0.78) { sx = 1; sy = 1; }
      else { const q = out((k - 0.78) / 0.22); sx = 1 + 0.2 * q; sy = 1 - q; }
      if (sy <= 0.02 || sx <= 0.02) return;
      g.translate(x, y);
      g.rotate(rot);
      g.scale(sx, sy);
      g.font = `700 ${size}px Unbounded, Nunito, system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = Math.max(4, size * 0.18);
      g.strokeStyle = p.navy;
      g.fillStyle = p.navy;
      const dy = Math.max(3, size * 0.11);
      g.strokeText(text, 0, dy);
      g.fillText(text, 0, dy);
      g.strokeText(text, 0, 0);
      g.fillStyle = fill;
      g.fillText(text, 0, 0);
    }, o.delay);
  }

  /* ---------- Пружина ---------- */
  function Spring(x, k, c) { this.x = x; this.v = 0; this.to = x; this.k = k; this.c = c; }
  Spring.prototype.step = function (dt) {
    for (let i = 0; i < 2; i++) { this.v += (this.k * (this.to - this.x) - this.c * this.v) * dt / 2; this.x += this.v * dt / 2; }
    return Math.abs(this.v) > 0.002 || Math.abs(this.to - this.x) > 0.002;
  };

  /* Кнопка на пружине: сплющивается под пальцем, на отпускании подпрыгивает с перелётом и выбивает
     короткие линии скорости. Работает свойством scale (не transform), поэтому :active-нажатие кнопки остаётся */
  function squash(btn) {
    if (off) return;
    const sx = new Spring(1, 700, 16), sy = new Spring(1, 700, 16);
    const apply = { step(dt) {
      const a = sx.step(dt), b = sy.step(dt);
      btn.style.scale = a || b ? `${sx.x.toFixed(3)} ${sy.x.toFixed(3)}` : '';
      if (!a && !b) { sx.x = sx.to; sy.x = sy.to; }
      return a || b;
    } };
    let down = false;
    const go = () => { springs.add(apply); kick(); };
    const release = (hit) => {
      sx.to = 1; sy.to = 1; sx.v -= 2.2; sy.v += 3.4;
      go();
      if (hit) { colors(); burst(btn.getBoundingClientRect(), { n: 9, len: 16, width: 3, pad: 6, thin: true, fill: pal.navy, life: 0.32 }); }
    };
    btn.addEventListener('pointerdown', () => { if (btn.disabled) return; down = true; sx.to = 1.05; sy.to = 0.86; go(); });
    btn.addEventListener('pointerup', () => { if (!down) return; down = false; release(true); });
    btn.addEventListener('pointerleave', () => { if (!down) return; down = false; release(false); });
    btn.addEventListener('pointercancel', () => { if (!down) return; down = false; release(false); });
    /* с клавиатуры (Enter, пробел) нажатия пальцем нет: короткий толчок вместо него */
    btn.addEventListener('click', (e) => { if (e.detail === 0 && !btn.disabled) { sx.x = 1.05; sy.x = 0.88; release(true); } });
  }

  /* ---------- Составные моменты ---------- */
  /* Комбинация у барабанов: сила только по тому, что выпало. lite — суть без облачков (скорость ×4) */
  const COMBO = {
    pair: { n: 0, puffs: 2 },
    triple: { n: 12, len: 34, puffs: 4, say: 'ДЗЫНЬ!', size: 30 },
    quad: { n: 16, len: 48, puffs: 6, say: 'БАХ!', size: 40 },
  };
  let say = null; /* последняя надпись комбинации: следующая её сменяет, а не печатается поверх */
  function combo(r, kind, at, lite) {
    const p = colors(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (kind === 'bad') {
      if (!lite) puffs(cx, r.bottom - 6, 3, { size: 9, reach: 34, spread: r.width * 0.3, fill: p.dust, lift: -6 });
      return;
    }
    const c = COMBO[kind];
    if (c.n) burst(r, { n: c.n, len: c.len, width: 16, pad: 4, life: 0.7 });
    /* облачка рождаются на краю рамки и уходят наружу: выпавшие символы не закрывают */
    if (!lite) for (let i = 0; i < c.puffs; i++) {
      const a = (i / c.puffs) * Math.PI * 2 + rnd() * 0.9, ca = Math.cos(a), sa = Math.sin(a);
      puff(cx + ca * (r.width / 2 + 6), cy + sa * (r.height / 2 + 6), { size: 10 + rnd() * 3, vx: ca * 26, vy: sa * 18, delay: 0.05 + i * 0.02 });
    }
    if (c.say && at) {
      /* ×2, ×4, частые нажатия: прошлая надпись ещё стоит в той же точке, она сразу уходит своим сплющиванием */
      if (say) say.t = Math.max(say.t, say.life * 0.78);
      word(at.x, at.y, c.say, { size: c.size, delay: 0.04 });
      say = items[items.length - 1];
    }
  }
  /* Рубеж денег: линии скорости вокруг суммы и надпись-штамп рядом */
  function stamp(r, text, at) {
    const p = colors();
    burst(r, { n: 14, len: 22, width: 3, pad: 6, thin: true, fill: p.navy, life: 0.45 });
    word(at.x, at.y, text, { size: 18, rot: -0.08, life: 1.5 });
  }
  /* Выбор в развилке: веер клиньев и два облачка у нажатой кнопки */
  function pick(r) {
    colors();
    burst(r, { n: 8, len: 20, width: 10, pad: 2, life: 0.42 });
    puffs(r.left + r.width / 2, r.bottom, 2, { size: 9, reach: r.width * 0.35, spread: r.width * 0.3, life: 0.55 });
  }
  /* Влёт смазом: элемент вытянут и сплющен, прилетает сбоку, садится с перелётом, у нижнего края пыль.
     Анимируются только свойства translate и scale, transform и вёрстка элемента не трогаются */
  function arrive(el, o) {
    o = o || {};
    const p = colors(), r = el.getBoundingClientRect(), d = (o.ms || 420) * 0.5 / 1000;
    el.animate([
      { translate: `${o.from || -70}vw 0`, scale: '1.9 0.5' },
      { translate: '0 0', scale: '0.88 1.12', offset: 0.5 },
      { translate: '0 0', scale: '1.04 0.97', offset: 0.75 },
      { translate: '0 0', scale: '1 1' },
    ], { duration: o.ms || 420, easing: 'cubic-bezier(.2,.75,.3,1)' });
    puffs(r.left + r.width / 2, r.bottom - 2, o.dust || 4, { size: 10, reach: r.width * 0.4, spread: r.width * 0.35, delay: d, fill: p.paper });
    if (o.say) {
      burst(r, { n: 18, len: 46, width: 16, pad: 10, delay: d, life: 0.6 });
      /* окно в этот момент ещё съезжает своим появлением (modalin), поэтому надпись с запасом выше */
      word(r.left + r.width / 2, r.top - 46, o.say, { size: o.size || 34, delay: d, life: 1.6 });
    }
  }
  /* Уход сплющиванием в черту; done зовётся в конце (отменённая анимация его не зовёт) */
  function shrinkOut(el, done) {
    const a = el.animate([{ scale: '1 1' }, { scale: '1.06 0' }], { duration: 220, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' });
    a.onfinish = () => { done(); a.cancel(); };
  }

  return { off, squash, combo, stamp, pick, arrive, shrinkOut };
})();
