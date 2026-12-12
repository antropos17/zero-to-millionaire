(() => {
  'use strict';
  const C = Core;
  const $ = (id) => document.getElementById(id);
  const reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ---------- Сохранение: localStorage, а если он недоступен, память вкладки ---------- */
  const KEY = 'zero-to-millionaire-v2';
  let memSave = null;
  const store = {
    get() {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) return JSON.parse(raw);
      } catch (e) { /* хранилище недоступно */ }
      return memSave;
    },
    set(v) {
      memSave = v;
      try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* играем без сохранения */ }
    },
    clear() {
      memSave = null;
      try { localStorage.removeItem(KEY); } catch (e) { /* нечего стирать */ }
    },
  };

  const freshMeta = () => ({ auto: true, speed: 1, sound: false, best: null, log: [], seenHelp: false, tab: 'shop', goals: [], pts: 0, perks: {}, owned: [], look: C.normLook(null, []), autobuy: C.normAuto(null) });
  /* Случайность только для вида (пролетающие символы, монеты, конфетти): своя, не Math.random.
     Так скорость и анимации не меняют, какие случайные числа достаются самой игре: ×1 и ×8 дают одну жизнь. */
  const visRand = Math.random;
  let S = C.newState(null, 1);
  let M = freshMeta();

  function validState(s) {
    if (!s || s.v !== 15) return false;
    if (!Array.isArray(s.story) || !s.story.every((e) => e && typeof e === 'object' && typeof e.m === 'number' && isFinite(e.m) && typeof e.k === 'string')) return false;
    const nums = ['money', 'month', 'job', 'skill', 'health', 'network', 'home', 'assets', 'billsCut', 'cut', 'ms', 'life', 'peak', 'earned', 'charge', 'boost', 'boostAt', 'ads', 'starAt', 'saleAt', 'forkM'];
    const num = (v) => typeof v === 'number' && isFinite(v);
    if (!nums.every((k) => num(s[k]))) return false;
    if (!s.xp || !C.LEVELED.every((k) => num(s.xp[k])) || typeof s.reels4 !== 'boolean') return false;
    if (typeof s.sale !== 'boolean' || typeof s.trait4 !== 'boolean' || s.ads < 0 || s.ads > C.AD_LIMIT) return false;
    if (!s.deck || !C.SYMBOLS.every((k) => num(s.deck[k]) && s.deck[k] >= C.MIN_CARDS[k])) return false;
    if (!s.bought || !C.BUYABLE.every((k) => num(s.bought[k]))) return false;
    if (!s.flags || typeof s.flags.debt !== 'boolean' || typeof s.flags.low !== 'boolean' || !num(s.flags.yes) || !num(s.flags.gold)) return false;
    if (!s.up || !C.UP_IDS.every((k) => Number.isInteger(s.up[k]) && s.up[k] >= 0 && s.up[k] <= C.UPGRADES[k].costs.length)) return false;
    if (!Number.isInteger(s.biz) || s.biz < 0 || s.biz > C.BIZ.length) return false;
    if (!Number.isInteger(s.up.club) || s.up.club < 0 || s.up.club > C.UPGRADES.club.costs.length || (s.up.ref !== 0 && s.up.ref !== 1)) return false;
    if (!Array.isArray(s.lastForks) || !Array.isArray(s.flags.sets)) return false;
    if (!Array.isArray(s.kept) || !s.kept.every((e) => e && Object.prototype.hasOwnProperty.call(C.TRACES, e.f) && C.TRACES[e.f].picks.includes(e.pick) && num(e.m) && e.m >= 0)) return false;
    /* траты: каждая один раз, только известные */
    if (!Array.isArray(s.spends) || !s.spends.every((e, i) => e && C.SPEND_IDS.includes(e.id) && num(e.m) && e.m >= 0 && s.spends.findIndex((x) => x.id === e.id) === i)) return false;
    const L = s.lap;
    if (!L || typeof L !== 'object' || !['m', 'job', 'home', 'ms', 'earned', 'yes', 'kept'].every((k) => num(L[k])) || L.m < 0 || L.m > s.month || L.kept < 0 || L.kept > s.kept.length) return false;
    if (!s.perks || !C.PERK_IDS.every((k) => num(s.perks[k]))) return false;
    if (s.trait != null && !C.TRAIT_IDS.includes(s.trait)) return false;
    if (s.sc !== C.SC_BASE && !C.SC_IDS.includes(s.sc)) return false;
    if (s.scOptions != null && !(Array.isArray(s.scOptions) && s.scOptions[0] === C.SC_BASE && s.scOptions.length > 1 && s.scOptions.every((x) => x === C.SC_BASE || C.SC_IDS.includes(x)))) return false;
    if (s.traitOptions != null && !(Array.isArray(s.traitOptions) && s.traitOptions.length && s.traitOptions.every((t) => C.TRAIT_IDS.includes(t)))) return false;
    if (!['playing', 'won', 'lost'].includes(s.status)) return false;
    if (!C.FOCI.includes(s.focus)) return false;
    if (s.fork != null && !C.FORK_IDS.includes(s.fork)) return false;
    if (!s.lastForks.every((x) => typeof x === 'string') || !s.flags.sets.every((x) => typeof x === 'string')) return false;
    if (s.month < 0 || s.health < 0 || s.health > 100 || s.life < 1 || s.charge < 0 || s.boost < 0 || !C.LEVELED.every((k) => s.xp[k] >= 0)) return false;
    if (s.wonAt != null && !num(s.wonAt)) return false;
    /* запись о начисленном опыте должна быть целой, иначе окно конца жизни её не прочитает */
    if (s.paid != null && !(typeof s.paid === 'object' && num(s.paid.pts) && Array.isArray(s.paid.goals))) delete s.paid;
    if (s.wonAt != null && (!s.won || typeof s.won !== 'object')) return false;
    return s.job >= 0 && s.job < C.JOBS.length && s.home >= 0 && s.home < C.HOMES.length && s.assets >= 0 && s.assets <= C.ASSETS.length;
  }
  /* пока игрок в меню после загрузки, время сохранения не трогаем: иначе пропал бы доход за отсутствие */
  let entered = false, bootT = null, away = 0;
  /* до первого входа в игру жизни ещё нет: покупка в магазине или настройка в меню сохраняют только метаданные,
     иначе пустая жизнь сохранилась бы и при следующем запуске «прокрутилась» за время отсутствия */
  const save = () => store.set({ S: entered || hasSave ? S : null, M, t: entered || bootT == null ? Date.now() : bootT });

  /* ---------- Формат ---------- */
  const nf = new Intl.NumberFormat('ru-RU');
  const pf = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const pf2 = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  /* \u2060 не даёт строке переноситься между минусом и суммой */
  const money = (n) => { const r = Math.round(n); return (r < 0 ? '−\u2060$' : '$') + nf.format(Math.abs(r)); };
  const signed = (n) => { const r = Math.round(n); return (r < 0 ? '−\u2060$' : '+\u2060$') + nf.format(Math.abs(r)); };
  /* множитель «Удачного года» для подписей: 1.5 → «1,5» */
  const boostK = () => String(C.BOOST_K).replace('.', ',');
  const short = (n) => {
    const a = Math.abs(n), sg = n < 0 ? '−' : '';
    if (a >= 1e9) return sg + '$' + pf.format(a / 1e9).replace(',0', '') + ' млрд';
    if (a >= 1e6) return sg + '$' + pf.format(a / 1e6).replace(',0', '') + ' млн';
    if (a >= 1e4) return sg + '$' + Math.round(a / 1e3) + ' тыс';
    return sg + '$' + nf.format(Math.round(a));
  };
  const plural = (n, one, few, many) => {
    const a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b === 1) return one;
    if (b >= 2 && b <= 4) return few;
    return many;
  };
  const years = (n) => `${n} ${plural(n, 'год', 'года', 'лет')}`;
  const monthsTxt = (n) => `${n} ${plural(n, 'месяц', 'месяца', 'месяцев')}`;
  const span = (m) => (m < 24 ? `${m} мес.` : years(Math.round(m / 12)));
  const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  /* ---------- Иконки: гладкий вектор с тёмным контуром ---------- */
  const N = '#1B1F4B';
  const st = `stroke="${N}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"`;
  const ART = {
    work: `<path d="M24 22v-5a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v5" fill="none" ${st}/><rect x="7" y="21" width="50" height="34" rx="8" fill="#D08B4F" ${st}/><path d="M8.8 37h46.4v10a6.2 6.2 0 0 1-6.2 6.2H15a6.2 6.2 0 0 1-6.2-6.2z" fill="#B9773F"/><path d="M8 37h48" ${st}/><rect x="26" y="31" width="12" height="12" rx="3.5" fill="#FFD23F" ${st}/><path d="M15 28h9" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".55"/>`,
    study: `<path d="M16 30v12c0 7.5 32 7.5 32 0V30" fill="#2F57D0" ${st}/><path d="M32 11 60 25 32 39 4 25z" fill="#4D7BF3" ${st}/><path d="M22 22l9-4.5" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".55"/><path d="M54 28v12" fill="none" ${st}/><circle cx="54" cy="45" r="4.5" fill="#FFD23F" ${st}/>`,
    health: `<path d="M32 55C9 39 5 27 11 17c6-9 17-7 21 2 4-9 15-11 21-2 6 10 2 22-21 38z" fill="#F0503C" ${st}/><path d="M17 22c2-4.500 6-5.500 9-3.500" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".7"/>`,
    network: `<path d="M15 8h20a9 9 0 0 1 9 9v8a9 9 0 0 1-9 9H22l-9 7v-8.200A9 9 0 0 1 6 25v-8a9 9 0 0 1 9-9z" fill="#17A865" ${st}/><circle cx="17" cy="21" r="2.6" fill="#fff"/><circle cx="25" cy="21" r="2.6" fill="#fff"/><circle cx="33" cy="21" r="2.6" fill="#fff"/><path d="M31 27h18a9 9 0 0 1 9 9v6a9 9 0 0 1-7 8.800V58l-8-7H31a9 9 0 0 1-9-9v-6a9 9 0 0 1 9-9z" fill="#fff" ${st}/><circle cx="33" cy="39" r="2.4" fill="${N}"/><circle cx="40" cy="39" r="2.4" fill="${N}"/><circle cx="47" cy="39" r="2.4" fill="${N}"/>`,
    chance: `<g transform="rotate(-9 32 32)"><rect x="10" y="10" width="44" height="44" rx="11" fill="#fff" ${st}/><circle cx="21" cy="21" r="4" fill="${N}"/><circle cx="43" cy="21" r="4" fill="${N}"/><circle cx="21" cy="43" r="4" fill="${N}"/><circle cx="43" cy="43" r="4" fill="${N}"/><circle cx="32" cy="32" r="4.6" fill="#F0503C"/></g>`,
    bill: `<path d="M15 7h34v49l-5.700-4.500-5.600 4.500-5.700-4.500-5.700 4.500-5.600-4.500L15 56z" fill="#fff" ${st}/><path d="M23 19h18M23 27h18M23 35h8" fill="none" stroke="#9AA3C4" stroke-width="3.5" stroke-linecap="round"/><rect x="33" y="38" width="12" height="6" rx="3" fill="#F0503C"/>`,
    coin: `<circle cx="32" cy="32" r="24" fill="#FFD23F" ${st}/><circle cx="32" cy="32" r="17" fill="none" stroke="#E0A800" stroke-width="3"/><path d="M38 26c-2-3.500-11-3.500-11 1.800 0 6.200 11.500 3 11.500 9.200 0 5.200-9.500 5.200-12 1M32 19v26" fill="none" ${st}/>`,
    home: `<path d="M13 30v24h38V30L32 13z" fill="#FFEBC4" ${st}/><path d="M5 33 32 9l27 24h-9L32 17 14 33z" fill="#E55A45" ${st}/><rect x="27" y="38" width="10" height="16" rx="2.5" fill="#A9683C" ${st}/>`,
    asset: `<rect x="8" y="38" width="12" height="18" rx="3.500" fill="#17A865" ${st}/><rect x="26" y="29" width="12" height="27" rx="3.500" fill="#17A865" ${st}/><rect x="44" y="20" width="12" height="36" rx="3.500" fill="#17A865" ${st}/><path d="M9 25 24 14l8 6 15-11M38 8h10v10" fill="none" ${st}/>`,
    finlit: `<path d="M32 7 54 15v15c0 14-9 22-22 27C19 52 10 44 10 30V15z" fill="#4D7BF3" ${st}/><path d="M22 31l7 7 13-14" fill="none" stroke="#fff" stroke-width="5.500" stroke-linecap="round" stroke-linejoin="round"/>`,
    gym: `<rect x="20" y="28" width="24" height="8" rx="3" fill="#9AA3C4" ${st}/><rect x="8" y="17" width="14" height="30" rx="5.500" fill="#F0503C" ${st}/><rect x="42" y="17" width="14" height="30" rx="5.500" fill="#F0503C" ${st}/>`,
    hourglass: `<path d="M20 11c0 12 8 15 12 21 4-6 12-9 12-21zM20 53c0-12 8-15 12-21 4 6 12 9 12 21z" fill="#BFEFF7" ${st}/><path d="M25.500 50c1-6 4.500-8 6.500-11 2 3 5.500 5 6.500 11z" fill="#FFD23F"/><path d="M16 9h32M16 55h32" fill="none" stroke="${N}" stroke-width="5" stroke-linecap="round"/>`,
    reel: `<path d="M50 36h6V20" fill="none" ${st}/><circle cx="56" cy="17" r="5" fill="#F0503C" ${st}/><rect x="5" y="14" width="46" height="40" rx="9" fill="#FFD23F" ${st}/><rect x="11" y="24" width="9.500" height="20" rx="3" fill="#fff" stroke="${N}" stroke-width="2.500"/><rect x="23.200" y="24" width="9.500" height="20" rx="3" fill="#fff" stroke="${N}" stroke-width="2.500"/><rect x="35.500" y="24" width="9.500" height="20" rx="3" fill="#fff" stroke="${N}" stroke-width="2.500"/>`,
    wild: `<g transform="rotate(8 32 32)"><rect x="13" y="7" width="38" height="50" rx="8" fill="#B56BE8" ${st}/><path d="M32 18l4 8.500 9.500 1.200-7 6.500 2 9.300-8.500-4.800-8.500 4.800 2-9.300-7-6.500 9.500-1.200z" fill="#FFD23F" stroke="${N}" stroke-width="2.500" stroke-linejoin="round"/></g>`,
    mult: `<rect x="8" y="8" width="48" height="48" rx="12" fill="#FFD23F" ${st}/><path d="M22 22l20 20M42 22 22 42" fill="none" stroke="${N}" stroke-width="6" stroke-linecap="round"/>`,
    coach: `<rect x="13" y="12" width="38" height="46" rx="7" fill="#fff" ${st}/><rect x="23" y="6" width="18" height="12" rx="4" fill="#9AA3C4" ${st}/><path d="M22 31l5 5 9-10M22 46h20" fill="none" stroke="#17A865" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>`,
    biz: `<rect x="11" y="20" width="42" height="36" rx="3" fill="#FFEBC4" ${st}/><rect x="16" y="36" width="14" height="11" rx="2.500" fill="#BFEFF7" ${st}/><rect x="36" y="36" width="11" height="20" rx="2.500" fill="#A9683C" ${st}/><path d="M8 12h48v10a6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0z" fill="#fff"/><path d="M20 12h12v10a6 6 0 0 1-12 0zM44 12h12v10a6 6 0 0 1-12 0z" fill="#F0503C"/><path d="M8 12h48v10a6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0z" fill="none" ${st}/>`,
    fund: `<rect x="29" y="34" width="6" height="24" rx="2" fill="#A9683C" ${st}/><rect x="10" y="12" width="44" height="26" rx="5" fill="#FFD23F" ${st}/><path d="M20 22h24M20 29h14" fill="none" stroke="${N}" stroke-width="4" stroke-linecap="round"/>`,
    park: `<path d="M32 40v16" stroke="#A9683C" stroke-width="6" stroke-linecap="round"/><circle cx="32" cy="24" r="16" fill="#46B158" ${st}/><rect x="8" y="44" width="48" height="6" rx="3" fill="#C99A5B" ${st}/><path d="M13 50v7M51 50v7" stroke="${N}" stroke-width="4" stroke-linecap="round"/>`,
    tower: `<rect x="18" y="8" width="28" height="50" rx="3" fill="#BFEFF7" ${st}/><rect x="12" y="16" width="40" height="10" rx="3" fill="#FFD23F" ${st}/><path d="M25 35h4M35 35h4M25 44h4M35 44h4" stroke="${N}" stroke-width="4" stroke-linecap="round"/>`,
    yacht: `<path d="M32 8v32" stroke="${N}" stroke-width="3.5" stroke-linecap="round"/><path d="M34 11l16 25H34z" fill="#fff" ${st}/><path d="M6 42h52l-8 13H14z" fill="#4D7BF3" ${st}/>`,
    space: `<path d="M32 5c10 8 13 20 10 36H22C19 25 22 13 32 5z" fill="#fff" ${st}/><circle cx="32" cy="22" r="5" fill="#BFEFF7" ${st}/><path d="M22 34l-8 10v6l9-4M42 34l8 10v6l-9-4" fill="#F0503C" ${st}/><path d="M27 46l5 12 5-12z" fill="#FF9A3C" ${st}/>`,
    star: `<path d="M32 6l7.500 16.500 18 2.200-13.500 12.300 4 17.700L32 45.500 16 54.700l4-17.700L6.500 24.700l18-2.200z" fill="#FFD23F" ${st}/>`,
  };
  const ICON = {};
  Object.keys(ART).forEach((k) => {
    ICON[k] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${ART[k]}</svg>`);
  });
  /* У прокачанных символов в углу звёзды: одна на втором уровне, две на третьем */
  const ICONL = {};
  C.LEVELED.forEach((k) => {
    const badge = (x) => `<g transform="translate(${x} -1) scale(0.4)">${ART.star}</g>`;
    ICONL[k] = [ICON[k], ICON[k]].concat([badge(40), badge(22) + badge(40)].map((b) =>
      'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${ART[k]}${b}</svg>`)));
  });
  const icon = (sym) => (ICONL[sym] ? ICONL[sym][C.level(S, sym)] : ICON[sym]);
  const NAMES = { work: 'Работа', study: 'Учёба', health: 'Здоровье', network: 'Связи', chance: 'Шанс', coin: 'Монета', bill: 'Счета', wild: 'Джокер' };
  const cardsTxt = (n) => `${n} ${plural(n, 'карта', 'карты', 'карт')}`;
  const cardWord = (n) => `${n > 0 ? '+' : '−'}${Math.abs(n)} ${plural(n, 'карта', 'карты', 'карт')}`;

  /* ---------- Сцена: гладкий SVG, живёт своей жизнью между спинами ---------- */
  const scene = $('scene');
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const mix = (a, b, t) => {
    const x = hex(a), y = hex(b);
    return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
  };
  const SKY = [
    [0.00, ['#7FB8F5', '#FFD9B8']],
    [0.22, ['#4FA9F0', '#C4E8FB']],
    [0.60, ['#3D9BEA', '#B5E0FA']],
    [0.82, ['#5C6BD0', '#FFB36B']],
    [1.00, ['#1F2260', '#C0567A']],
  ];
  function skyAt(f) {
    for (let i = 1; i < SKY.length; i++) {
      if (f <= SKY[i][0]) {
        const t = (f - SKY[i - 1][0]) / (SKY[i][0] - SKY[i - 1][0]);
        return SKY[i][1].map((c, k) => mix(SKY[i - 1][1][k], c, t));
      }
    }
    return SKY[SKY.length - 1][1];
  }
  const cloud = (y, d, dl, sc) => `<g class="cloud" style="--y:${y}px;--d:${d}s;--dl:${dl}s;transform:translate(${(-dl / d) * 540 - 70}px,${y}px)"><g transform="scale(${sc})" fill="#fff" opacity=".92"><ellipse cx="0" cy="0" rx="22" ry="10"/><ellipse cx="-17" cy="4" rx="14" ry="8"/><ellipse cx="18" cy="4" rx="16" ry="8"/><ellipse cx="2" cy="-7" rx="13" ry="9"/></g></g>`;
  scene.innerHTML = `
    <defs>
      <linearGradient id="skyG" x1="0" y1="0" x2="0" y2="1"><stop id="sky0" offset="0"/><stop id="sky1" offset="1"/></linearGradient>
      <radialGradient id="sunG"><stop offset="0" stop-color="#FFF6C2" stop-opacity=".9"/><stop offset="1" stop-color="#FFE889" stop-opacity="0"/></radialGradient>
      ${Art.defs()}
    </defs>
    <rect width="400" height="180" fill="url(#skyG)"/>
    <g id="stars" fill="#fff">${[[30, 22], [70, 40], [118, 16], [160, 34], [205, 20], [250, 42], [300, 18], [345, 36], [380, 24], [95, 58], [275, 60]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1 : 1.5}"/>`).join('')}</g>
    <g id="sun"><circle class="anim glow" r="36" fill="url(#sunG)"/><circle id="sunDisc" r="15"/></g>
    ${cloud(34, 80, -10, 1)}${cloud(58, 110, -60, 0.7)}${cloud(24, 95, -75, 0.85)}
    <path id="hillFar" d="M0 126 Q55 94 120 116 T250 104 T400 114 V180 H0Z"/>
    <g id="backdrop"></g>
    <g id="far"></g>
    <g id="spendFar"></g>
    <path id="hillNear" d="M0 136 Q90 114 190 132 T400 124 V180 H0Z"/>
    <path id="ground" d="M0 142 Q200 130 400 142 V180 H0Z"/>
    <path id="groundPath" d="M0 166 Q200 154 400 166 V180 H0Z" fill="#fff" opacity=".22"/>
    <g id="home" transform="translate(-12 0)"></g>
    <g id="spendNear"></g>
    <g id="tree"></g>
    <g id="vehicle"></g>
    <g id="coins"></g>
    <g id="kin"></g>
    <g id="char" transform="translate(329 161) scale(0.88)"><ellipse cx="0" cy="1" rx="15" ry="3.400" fill="#1B1F4B" opacity=".18"/><g id="charBody" class="body"></g><g id="charTag"></g></g>
    <g id="kinFront"></g>
    <g id="weather"></g>`;
  const el = (id) => scene.querySelector('#' + id);
  const coinCount = (s) => (s.money < 100 ? 0 : Math.min(5, Math.floor(Math.log10(s.money)) - 1));
  /* транспорт на сцене растёт вместе с рубежами по деньгам: это только вид */
  const vehicleTier = (s) => Math.min(6, s.ms);

  let lastDrawnMonth = 0, homeLevel = -1, kinWas = null, spendWas = null;
  const keys = {};
  function part(id, key, build) {
    if (keys[id] === key) return false;
    keys[id] = key;
    el(id).innerHTML = build();
    return true;
  }
  function drawScene(firstTime) {
    const s = S;
    const f = Math.min(1, s.month / C.TOTAL);
    /* следы развилок (Core.traces); переезд к морю выглядит как вилла: море, пальма, без снега */
    const tr = C.traces(s);
    const villa = s.home === 5 || !!tr.sea;
    const season = Math.floor((s.month % 12) / 3);
    const sky = skyAt(f);
    el('sky0').setAttribute('stop-color', sky[0]);
    el('sky1').setAttribute('stop-color', sky[1]);
    el('stars').setAttribute('opacity', Math.max(0, (f - 0.84) / 0.16).toFixed(2));
    const late = Math.max(0, (f - 0.6) / 0.4);
    if (firstTime || s.month < lastDrawnMonth) scene.classList.remove('live');
    lastDrawnMonth = s.month;
    el('sun').style.transform = `translate(${(30 + f * 340).toFixed(1)}px, ${(112 - Math.sin(Math.PI * f) * 88).toFixed(1)}px)`;
    if (!scene.classList.contains('live')) { void scene.getBoundingClientRect(); requestAnimationFrame(() => scene.classList.add('live')); }
    el('sunDisc').setAttribute('fill', mix('#FFE889', '#FF9A5C', late));
    const ground = villa ? '#F0DDA6' : ['#8FD66B', '#6CC455', '#D6B85A', '#EEF3FA'][season];
    el('ground').setAttribute('fill', ground);
    const near = villa ? mix('#F0DDA6', '#C9A86A', 0.4) : mix(ground, '#2F7A5A', season === 3 ? 0.18 : 0.32);
    el('hillNear').setAttribute('fill', near);
    el('far').style.color = near;
    el('hillFar').setAttribute('fill', mix(sky[1], '#5B7FB0', 0.5));
    el('hillNear').style.display = villa ? 'none' : '';

    /* задний план: город, пригород или море; к вечеру в окнах зажигается свет */
    const bd = el('backdrop'), kind = villa ? 'sea' : s.home === 4 ? 'suburb' : 'city';
    part('backdrop', kind, () => Art.backdrop(kind));
    bd.setAttribute('transform', kind === 'suburb' ? 'translate(0 -9)' : 'translate(0 0)');
    bd.style.color = mix(sky[1], '#3A4A80', kind === 'sea' ? 0.35 : 0.5);
    bd.style.setProperty('--lit', Math.max(0, Math.min(1, (f - 0.6) / 0.2)).toFixed(2));

    const pop = (id) => { const n = el(id); n.classList.remove('pop'); void n.getBoundingClientRect(); n.classList.add('pop'); };
    const L = M.look;
    if (part('home', 'h' + s.home + L.home, () => `<g>${Art.home(s.home, L.home)}</g>`) && !firstTime && homeLevel !== s.home) pop('home');
    homeLevel = s.home;
    const vt = vehicleTier(s);
    if (part('vehicle', 'v' + vt, () => (vt ? Art.vehicle(vt) : '')) && !firstTime && vt) pop('vehicle');
    part('tree', villa ? 'palm' : 't' + season, () => (villa ? Art.palm(366, 142, 58, 'fade') : Art.tree(season)));
    part('coins', 'c' + coinCount(s), () => Art.coins(coinCount(s)));
    const a = C.age(s);
    part('far', tr.dacha ? 'dacha' : '', () => (tr.dacha ? Art.dacha() : ''));
    /* траты после миллиона: дальний план и табличка у дома; новая появляется с той же «пружинкой» */
    const sp = (s.spends || []).map((e) => e.id), spKey = sp.join();
    const spFresh = new Set(firstTime || spendWas == null ? [] : sp.filter((x) => !spendWas.includes(x)));
    part('spendFar', spKey, () => Art.spends(sp, spFresh, false));
    part('spendNear', spKey, () => Art.spends(sp, spFresh, true));
    spendWas = sp;
    /* новый след или подросший ребёнок появляются с той же «пружинкой», что дом и транспорт */
    const kinNow = Object.keys(tr).filter((k) => k !== 'sea' && k !== 'dacha').map((k) => k + ':' + tr[k]);
    const fresh = new Set(firstTime || !kinWas ? [] : kinNow.filter((x) => !kinWas.includes(x)).map((x) => x.split(':')[0]));
    const kinKey = kinNow.join() + '|' + (a < 45 ? 0 : a < 57 ? 1 : 2);
    part('kin', kinKey, () => Art.kin(tr, a, fresh, false));
    part('kinFront', kinKey, () => Art.kin(tr, a, fresh, true));
    kinWas = kinNow;
    part('charBody', [s.job, a < 45 ? 0 : a < 57 ? 1 : 2, s.health < 25 ? 0 : s.health < 50 ? 1 : 2, L.hero].join(), () => Art.person({ job: s.job, age: a, health: s.health, look: L.hero }));
    part('charTag', s.money < 0 ? 'debt' : 'ok', () => (s.money < 0 ? '<rect x="-16" y="-104" width="32" height="15" rx="7.500" fill="#F0503C"/><text x="0" y="-93" text-anchor="middle" font-family="Nunito, sans-serif" font-weight="900" font-size="9.500" fill="#fff">долг</text>' : ''));
    part('weather', villa ? 'none' : season === 3 ? 'snow' : season === 2 ? 'leaves' : 'none', () => Art.weather(villa ? '' : season === 3 ? 'snow' : season === 2 ? 'leaves' : ''));
  }
  function charAct(cls) {
    const c = el('char');
    c.classList.remove('jump', 'shake');
    void c.getBoundingClientRect();
    c.classList.add(cls);
  }
  el('charBody').addEventListener('animationend', (e) => {
    if (e.target === el('charBody') && (e.animationName === 'jump' || e.animationName === 'shake')) el('char').classList.remove('jump', 'shake');
  });
  ['home', 'vehicle'].forEach((id) => el(id).addEventListener('animationend', (e) => { if (e.animationName === 'homepop') el(id).classList.remove('pop'); }));

  /* ---------- Эффекты поверх интерфейса ---------- */
  const fly = $('fly');
  /* at: необязательная точка в долях сцены, иначе подпись всплывает над персонажем */
  function floatLabel(text, tone, at) {
    const wrap = $('sceneWrap').getBoundingClientRect(), c = el('char').getBoundingClientRect();
    if (!at) $('fx').querySelectorAll('.float:not(.keep)').forEach((n) => n.remove());
    const d = document.createElement('div');
    d.className = 'float ' + (tone || '') + (at ? ' keep' : '');
    d.textContent = text;
    d.style.top = (at ? wrap.height * at.y : Math.max(44, c.top - wrap.top + 6)) + 'px';
    $('fx').appendChild(d);
    /* надпись стоит по центру точки, а сцена обрезает лишнее: длинная («Хижина: уровень 12») у края экрана в 360 px уходила за край, поэтому держим её целиком внутри */
    const half = d.offsetWidth / 2 + 4, want = at ? wrap.width * at.x : c.left + c.width / 2 - wrap.left;
    d.style.left = (half * 2 >= wrap.width ? wrap.width / 2 : Math.max(half, Math.min(wrap.width - half, want))) + 'px';
    /* подписи с точкой (множитель, уровни, рубеж) живут по 1,35 с и стоят почти в одном месте: вторая не ложится на первую, а встаёт на свободное место выше или ниже */
    if (at) {
      const h = d.offsetHeight + 2, x = parseFloat(d.style.left), y0 = parseFloat(d.style.top);
      const near = Array.from($('fx').querySelectorAll('.float.keep')).filter((n) => n !== d && Math.abs(parseFloat(n.style.left) - x) < (n.offsetWidth + d.offsetWidth) / 2 + 4).map((n) => parseFloat(n.style.top));
      const free = (y) => y >= h && y <= wrap.height && near.every((t) => Math.abs(t - y) >= h);
      if (!free(y0)) {
        const spot = near.flatMap((t) => [t + h, t - h]).filter(free).sort((p, q) => Math.abs(p - y0) - Math.abs(q - y0))[0];
        if (spot !== undefined) d.style.top = spot + 'px';
      }
    }
    setTimeout(() => d.remove(), reduceMotion ? 1100 : 1350);
  }
  function coinFly(n) {
    if (reduceMotion) return;
    const a = $('reels').getBoundingClientRect(), b = $('money').getBoundingClientRect();
    const tx = b.left + Math.min(b.width, 120) / 2, ty = b.top + b.height / 2;
    for (let i = 0; i < n; i++) {
      const im = new Image();
      im.src = ICON.coin;
      fly.appendChild(im);
      const sx = a.left + a.width * (0.2 + 0.6 * visRand()), sy = a.top + a.height / 2;
      const mx = (sx + tx) / 2 + (visRand() - 0.5) * 120, my = Math.min(sy, ty) - 30 - visRand() * 50;
      const an = im.animate([
        { transform: `translate(${sx}px, ${sy}px) scale(0.4)`, opacity: 0 },
        { transform: `translate(${sx}px, ${sy - 14}px) scale(1.1)`, opacity: 1, offset: 0.12 },
        { transform: `translate(${mx}px, ${my}px) scale(1)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${tx}px, ${ty}px) scale(0.5)`, opacity: 0.9 },
      ], { duration: 620 + i * 20, delay: i * 55, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'backwards' });
      an.onfinish = () => im.remove();
    }
  }
  function confetti(count, big) {
    if (reduceMotion) return;
    const r = $('sceneWrap').getBoundingClientRect();
    const cols = ['#FFD23F', '#F0503C', '#17A865', '#4D7BF3', '#FFFFFF', '#FF9FC2'];
    for (let i = 0; i < count; i++) {
      const p = document.createElement('i');
      p.style.background = cols[i % cols.length];
      fly.appendChild(p);
      const x0 = r.left + r.width * (0.3 + visRand() * 0.4), y0 = r.top + r.height * 0.45;
      const ang = -Math.PI / 2 + (visRand() - 0.5) * 2.2, v = (big ? 150 : 90) + visRand() * (big ? 190 : 110);
      const dx = Math.cos(ang) * v, dy = Math.sin(ang) * v;
      const an = p.animate([
        { transform: `translate(${x0}px, ${y0}px) rotate(0deg)`, opacity: 1 },
        { transform: `translate(${x0 + dx * 0.8}px, ${y0 + dy}px) rotate(${200 + visRand() * 200}deg)`, opacity: 1, offset: 0.38, easing: 'cubic-bezier(.4,0,.9,.6)' },
        { transform: `translate(${x0 + dx * 1.15}px, ${y0 + dy + (big ? 420 : 260)}px) rotate(${500 + visRand() * 300}deg)`, opacity: 0 },
      ], { duration: (big ? 1900 : 1300) + visRand() * 400, easing: 'cubic-bezier(.1,.7,.3,1)' });
      an.onfinish = () => p.remove();
    }
  }
  /* Рисованные эффекты (toon.js): 2 — целиком на ×1 и ×2, 1 — только суть на ×4, 0 — нет (×8, без анимаций, вкладка скрыта).
     Месяц, которым жизнь кончилась без миллиона, ничего не рисует: на проигрыше праздновать нечего */
  const toonLevel = () => (Toon.off || document.hidden || lostLife() ? 0 : M.speed >= 8 ? 0 : M.speed >= 4 ? 1 : 2);
  const sceneAt = (x, y) => { const r = $('sceneWrap').getBoundingClientRect(); return { x: r.left + r.width * x, y: r.top + r.height * y }; };
  /* вспышка у барабанов по тому, что выпало: пара, тройка, каре или плохая комбинация; false — не рисовалась */
  function toonCombo(good, bad) {
    const lv = toonLevel();
    if (!lv) return false;
    const n = good.reduce((a, p) => Math.max(a, p.count || 2), 0);
    Toon.combo($('reels').getBoundingClientRect(), !good.length ? (bad.length ? 'bad' : '') : n >= 4 ? 'quad' : n >= 3 ? 'triple' : 'pair', sceneAt(0.3, 0.3), lv === 1);
    return true;
  }
  let shownMoney = 0, moneyRaf = 0;
  /* сумма в шапке; --len (число знаков) уменьшает шрифт длинной суммы в CSS, высота строки при этом та же */
  function setMoney(v) { const m = $('money'), t = money(v); m.textContent = t; m.style.setProperty('--len', t.length); }
  function tweenMoney(to) {
    const m = $('money');
    cancelAnimationFrame(moneyRaf);
    const from = shownMoney, t0 = performance.now(), dur = reduceMotion || document.hidden ? 0 : Math.min(500, 420 / Math.sqrt(M.speed));
    const paint = (v) => { shownMoney = v; setMoney(v); m.classList.toggle('debt', v < 0); };
    if (!dur || from === to) { paint(to); return; }
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      paint(from + (to - from) * e);
      if (k < 1) moneyRaf = requestAnimationFrame(step); else paint(to);
    };
    moneyRaf = requestAnimationFrame(step);
  }
  function pulse(node, cls) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }

  /* ---------- Звук: выключен, пока игрок сам не включит ---------- */
  /* Каждый звук — записанный дубль earshot (SOUND_DATA: mp3 в base64, вклеивает сборка из assets/sounds, выбор в tools/sfx.json).
     Дубли декодируются один раз, когда звук включён и игрок коснулся страницы или прозвучал первый звук.
     Пока дубль не готов, не декодировался или событие в sfx.json помечено synth, играет прежний синтез (SYNTH). */
  let audio = null, out = null;
  const VOLUME = 1.4; /* общая громкость всех звуков, дублей и синтеза: один узел перед выходом */
  const takes = typeof SOUND_DATA === 'object' && SOUND_DATA ? SOUND_DATA : {};
  function ctx() {
    if (!audio) {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      out = audio.createGain(); out.gain.value = VOLUME; out.connect(audio.destination);
    }
    return audio;
  }
  function tone(freq, dur, type, vol, delay) {
    const t0 = audio.currentTime + (delay || 0);
    const o = audio.createOscillator(), gn = audio.createGain();
    o.type = type || 'triangle'; o.frequency.value = freq;
    gn.gain.setValueAtTime(vol || 0.07, t0);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(gn).connect(out);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  const SYNTH = {
    stop: () => tone(220, 0.05, 'sine', 0.06),
    good: () => { tone(659, 0.1); tone(988, 0.16, 'triangle', 0.07, 0.08); },
    big: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.18, 'triangle', 0.08, i * 0.08)),
    bad: () => { tone(220, 0.16, 'sawtooth', 0.04); tone(165, 0.24, 'sawtooth', 0.04, 0.11); },
    buy: () => { tone(784, 0.07, 'sine', 0.08); tone(1175, 0.1, 'sine', 0.07, 0.06); },
    fork: () => { tone(440, 0.12, 'sine', 0.08); tone(554, 0.12, 'sine', 0.08, 0.1); tone(659, 0.2, 'sine', 0.08, 0.2); },
    tick: () => tone(520, 0.03, 'sine', 0.04),
  };
  /* дубль: {d: mp3 в base64, g: усиление}; декодированный буфер и начало звука (без тишины кодека) кладутся в него же */
  function decode(t) {
    if (t.state) return;
    t.state = 'decoding';
    const t0 = performance.now();
    const bin = atob(t.d), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const done = (buf) => {
      const d = buf.getChannelData(0);
      let peak = 0, i = 0;
      for (let k = 0; k < d.length; k++) peak = Math.max(peak, Math.abs(d[k]));
      while (i < d.length && Math.abs(d[i]) < peak * 0.01) i++;
      t.buf = buf; t.lead = Math.max(0, i / buf.sampleRate - 0.002); t.ms = performance.now() - t0; t.state = 'ready';
      flush(t);
    };
    const failed = () => { t.state = 'failed'; flush(t); };
    try {
      const p = audio.decodeAudioData(bytes.buffer, done, failed);
      if (p && p.catch) p.catch(failed);
    } catch (e) { failed(); }
  }
  /* звук, попросивший ещё не готовый дубль (включение звука, первый звук), ждёт его до 150 мс, потом звучит синтезом */
  function flush(t) {
    const w = t.wait || [];
    t.wait = null;
    w.forEach((x) => { if (!x.done) { x.done = true; sound(x.k); } });
  }
  function wake() {
    if (!M.sound) return;
    try {
      ctx();
      if (audio.state !== 'running' && audio.resume) { const p = audio.resume(); if (p && p.catch) p.catch(() => {}); }
      for (const k in takes) decode(takes[k]);
    } catch (e) { /* без звука */ }
  }
  /* Safari держит контекст, созданный не в нажатии, приостановленным: будим его касанием, заодно готовим дубли */
  if (window.addEventListener) window.addEventListener('pointerdown', wake, true);
  function take(t) {
    if (!t || t.state !== 'ready') return false;
    const src = audio.createBufferSource(), gn = audio.createGain();
    src.buffer = t.buf; gn.gain.value = t.g;
    src.connect(gn).connect(out);
    src.start(audio.currentTime, t.lead);
    return true;
  }
  function sound(k) {
    try {
      const how = take(takes[k]) ? 'take' : (SYNTH[k](), 'synth');
      if (window.__sfxLog) window.__sfxLog.push([k, how]);
    } catch (e) { /* без звука */ }
  }
  function play(k) {
    if (!M.sound) return;
    wake();
    const t = takes[k];
    if (!t || t.state !== 'decoding') { sound(k); return; }
    const x = { k, done: false };
    (t.wait = t.wait || []).push(x);
    setTimeout(() => { if (!x.done) { x.done = true; sound(k); } }, 150);
  }
  /* одна фанфара на спин: результат, рост уровня (+650 мс) и рубеж (+750 мс) одного спина звучат одним big */
  let lastBig = -1e9;
  function onceASpin() {
    const now = performance.now();
    if (now - lastBig < 1000) return false;
    lastBig = now;
    return true;
  }
  const sfx = {
    stop: () => play('stop'),
    good: () => play('good'),
    big: () => M.sound && onceASpin() && play('big'),
    bad: () => play('bad'),
    buy: () => play('buy'),
    fork: () => play('fork'),
    tick: () => play('tick'),
  };

  /* ---------- Барабаны ---------- */
  const reelEls = Array.from(document.querySelectorAll('.reel'));
  const strips = reelEls.map((r) => r.firstElementChild);
  let shown = ['work', 'study', 'health', 'network'];
  let anims = [];
  function cell(sym) {
    const im = new Image();
    im.src = icon(sym); im.alt = ''; im.draggable = false;
    return im;
  }
  function setReel(i, sym) { strips[i].style.transform = ''; strips[i].replaceChildren(cell(sym)); shown[i] = sym; }
  const multCell = $('multCell');
  function setMult(v) { multCell.className = 'mult' + (v ? ' on m' + v : ''); multCell.firstElementChild.textContent = v ? '×' + v : '×'; }
  function clearHits() { reelEls.forEach((r) => r.classList.remove('hit-good', 'hit-bad', 'hit-fork')); setMult(null); }
  function animateReels(target, dur, done) {
    clearHits();
    if (dur <= 0 || !strips[0].animate) {
      target.forEach((sym, i) => setReel(i, sym));
      /* на ×8 барабаны встают сразу: один звук остановки за спин вместо трёх-четырёх */
      if (fast()) sfx.stop();
      done();
      return;
    }
    const n = target.length;
    let left = n;
    /* досрочно завершённые барабаны (второе «Крутить», уход со вкладки) встают разом: на всех один stop */
    const started = performance.now();
    let rushed = false;
    anims = strips.slice(0, n).map((strip, i) => {
      /* пролетающие символы берутся с теми же весами, что и настоящие */
      const filler = [];
      for (let k = 0; k < 2 + i; k++) filler.push(...C.rollReels(S, visRand));
      const cells = [cell(target[i]), ...filler.map(cell), cell(shown[i])];
      strip.replaceChildren(...cells);
      const h = reelEls[i].clientHeight;
      strip.style.transform = `translateY(${-h * (cells.length - 1)}px)`;
      const a = strip.animate([
        { transform: `translateY(${-h * (cells.length - 1)}px)`, filter: 'blur(1.6px)', easing: 'cubic-bezier(.35,.1,.45,1)' },
        { transform: `translateY(${h * 0.13}px)`, filter: 'blur(0px)', offset: 0.84, easing: 'ease-out' },
        { transform: 'translateY(0)', filter: 'blur(0px)' },
      ], { duration: dur * (0.62 + i * 0.38 / (n - 1)) });
      a.onfinish = () => {
        strip.style.transform = '';
        setReel(i, target[i]);
        const early = performance.now() - started < a.effect.getTiming().duration - 30;
        if (!early || !rushed) sfx.stop();
        if (early) rushed = true;
        if (--left === 0) { anims = []; done(); }
      };
      return a;
    });
  }

  /* ---------- Цикл спинов ---------- */
  /* ×8 — товар «Скорость ×8» (полка «Удобство»): четвёртое положение есть только у владельца */
  const speeds = () => (M.owned.includes('speed8') ? [1, 2, 4, 8] : [1, 2, 4]);
  /* на ×8 барабаны не анимируются, как при «без анимаций»: 8 спинов в секунду анимация бы не успела */
  const fast = () => M.speed >= 8;
  let phase = 'idle';
  let timer = null;
  let pending = null;
  let pendingCharged = null;
  let wantCharge = false;
  let modalOpen = false;
  let forkOpen = false;
  let chargeOpen = false;
  let traitOpen = false;
  let scOpen = false;
  let adOpen = false;
  let menuOpen = true;
  let storeOpen = false;
  let autoOpen = false;
  const spinMs = () => 1000 / M.speed;
  const holdMs = () => 800 / M.speed;
  const blocked = () => menuOpen || storeOpen || autoOpen || modalOpen || forkOpen || chargeOpen || traitOpen || scOpen || adOpen || !!S.fork || !!S.traitOptions || !!S.scOptions || S.status !== 'playing';

  /* chargedSym: символ «Своего месяца», если игрок потратил звезду */
  function startSpin(chargedSym) {
    if (blocked() || phase === 'spinning') return;
    clearTimeout(timer);
    const reels = typeof chargedSym === 'string' ? C.chargedReels(S, chargedSym) : C.rollReels(S);
    if (!reels) return;
    phase = 'spinning';
    pending = reels;
    pendingCharged = typeof chargedSym === 'string' ? chargedSym : null;
    animateReels(pending, reduceMotion || fast() ? 0 : spinMs(), finishSpin);
  }

  function finishSpin() {
    const prev = { job: S.job, home: S.home };
    const res = C.resolve(S, pending, undefined, pendingCharged ? { charged: pendingCharged } : null);
    pending = null;
    pendingCharged = null;
    phase = 'idle';
    if (!res) return;
    showResult(res);
    autoStep();
    render(prev);
    save();
    if (S.status !== 'playing') { setTimeout(endLife, reduceMotion ? 0 : 500); return; }
    if (res.million) { setTimeout(maybeMillion, reduceMotion ? 0 : 500); return; }
    if (S.fork) { setTimeout(openFork, reduceMotion ? 0 : 450); return; }
    if (wantCharge && C.canCharge(S)) { openCharge(); return; }
    wantCharge = false;
    if (res.recap) showRecap(res.recap);
    schedule(reduceMotion || fast() ? spinMs() : 0);
  }

  /* ---------- Итог пятилетки: лента поверх неба сцены ----------
     Без кнопок и предложений, автоспин не останавливает. Показывается, только когда после месяца не открывается окно
     (развилка, миллион, конец жизни, «Свой месяц»); если окно откроется, пока лента видна, она уходит.
     Держится RECAP_MS реального времени на любой скорости: на ×8 пятилетка идёт ~13 с, лента не мелькает. */
  const RECAP_MS = 4500;
  const TRACE_NAME = { partner: 'свадьба', child: 'родился ребёнок', cat: 'кот', moto: 'мотоцикл', dacha: 'дача', grandchild: 'внук', sea: 'переезд к морю' };
  const GREW = { kid: 'ребёнок пошёл в школу', teen: 'ребёнок стал подростком', adult: 'ребёнок вырос' };
  let recapTimer = null;
  function showRecap(r) {
    if (menuOpen || storeOpen || autoOpen || modalOpen || forkOpen || chargeOpen || traitOpen || scOpen || adOpen) return;
    const bits = [];
    if (r.job != null) bits.push(C.JOBS[r.job].name);
    if (r.home != null) bits.push(C.HOMES[r.home].name);
    if (vehicleTier({ ms: r.ms }) > vehicleTier({ ms: r.ms0 })) bits.push(Art.VEHICLE_NAMES[vehicleTier({ ms: r.ms })]);
    r.traces.forEach((k) => bits.push(TRACE_NAME[k]));
    if (r.grew) bits.push(GREW[r.grew]);
    if (r.yes > 0) bits.push(`развилок принято: ${r.yes}`);
    const el = $('recap');
    el.innerHTML = `<b>${r.from}–${r.to} лет · заработано ${money(r.earned)}</b><span>${esc(bits.length ? bits.join(' · ') : 'Тихая пятилетка: всё по-прежнему')}</span>`;
    el.getAnimations().forEach((a) => a.cancel());
    el.hidden = false;
    clearTimeout(recapTimer);
    /* влетает смазом и уходит, сплющиваясь в черту; уход укладывается в RECAP_MS. По касанию и под окном — сразу */
    const lv = toonLevel();
    if (lv) Toon.arrive(el, { from: 60, ms: 380, dust: lv === 2 ? 3 : 0 });
    recapTimer = setTimeout(() => (lv ? Toon.shrinkOut(el, hideRecap) : hideRecap()), RECAP_MS - (lv ? 220 : 0));
  }
  function hideRecap() { clearTimeout(recapTimer); $('recap').hidden = true; }
  $('recap').addEventListener('click', hideRecap);

  function schedule(extra) {
    clearTimeout(timer);
    if (M.auto && !blocked() && !document.hidden) timer = setTimeout(startSpin, holdMs() + (extra || 0));
  }

  function manualSpin() {
    if (blocked()) return;
    if (phase === 'spinning') anims.slice().forEach((a) => a.finish());
    else startSpin();
  }

  function gainText(gain) {
    const parts = [];
    if (gain.skill) parts.push(`навык ${gain.skill > 0 ? '+' : '−'}${Math.abs(gain.skill)}`);
    if (gain.network) parts.push(`связи ${gain.network > 0 ? '+' : '−'}${Math.abs(gain.network)}`);
    if (gain.health) parts.push(`здоровье ${gain.health > 0 ? '+' : '−'}${Math.abs(gain.health)}`);
    return parts.join(', ');
  }

  /* Слева что случилось, справа итог месяца: зарплата и пассив вместе с событием */
  function setMsg(text, delta, tone, label) {
    const m = $('msg');
    m.className = 'msg ' + (tone || 'plain');
    m.innerHTML = `<span>${esc(text)}</span>` + (delta == null ? '' : `<span class="delta ${delta < 0 ? 'neg' : 'pos'}"><small>${label == null ? 'за месяц' : label}</small>${signed(delta)}</span>`);
  }

  function pushLog(text, delta, tone) {
    M.log.unshift({ a: C.age(S), text, delta, tone });
    if (M.log.length > 40) M.log.length = 40;
  }

  /* месяц, которым жизнь кончилась без миллиона, звучит только остановками барабанов: проигрыш беззвучен */
  const lostLife = () => S.status !== 'playing' && S.wonAt == null;

  function milestone(value) {
    if (!value) return;
    const ride = Art.VEHICLE_NAMES[vehicleTier(S)];
    pushLog(`Рубеж: на счету ${short(value)}. В колоду легла карта Шанса` + (ride ? `, новый транспорт: ${ride.toLowerCase()}` : ''), null, 'star');
    setTimeout(() => {
      if (toonLevel()) {
        /* штамп справа от суммы, в строке «цель $1 000 000» над полосой денег */
        const r = $('money').getBoundingClientRect(), w = Math.min(r.width, 200);
        Toon.stamp({ left: r.left, top: r.top, width: w, height: r.height }, `Рубеж ${short(value)}`, { x: Math.min(innerWidth - 90, r.left + w + 100), y: r.top + r.height / 2 });
      } else { floatLabel(`Рубеж ${short(value)}`, 'plain', { x: 0.3, y: 0.62 }); confetti(26, false); }
      if (!lostLife()) sfx.big();
    }, reduceMotion ? 0 : 750);
  }

  function showResult(res) {
    const partText = (p) => {
      const bits = [];
      if (p.money) bits.push(signed(p.money));
      const g = gainText(p.gain);
      if (g) bits.push(g);
      return p.text + (bits.length ? ': ' + bits.join(', ') : '');
    };
    setMsg((res.mult > 1 ? `Множитель ×${res.mult}. ` : '') + (res.combos.length ? res.combos.map(partText).join('; ') : res.text), res.delta, res.tone);
    if (res.mult) {
      setMult(res.mult);
      pulse(multCell, 'hit');
      if (res.mult > 1) setTimeout(() => floatLabel(`Множитель ×${res.mult}`, 'plain', { x: 0.3, y: 0.56 }), reduceMotion ? 0 : 200);
      if (res.mult >= 5) { pushLog(`Множитель ×${res.mult}`, null, 'star'); confetti(30, false); }
    }
    if (res.birthday) pulse($('ageText'), 'pop');
    if (res.chargeFull) { if (!lostLife()) sfx.tick(); pulse($('chargeBtn'), 'fresh'); floatLabel('Звезда готова', 'plain', { x: 0.72, y: 0.4 }); }
    if (!res.combos.length) { milestone(res.milestone); return; }

    const HIT = { good: 'hit-good', bad: 'hit-bad', fork: 'hit-fork' };
    res.combos.forEach((p) => {
      if (HIT[p.tone]) res.reels.forEach((sym, i) => { if (p.sym === 'set' ? p.syms.includes(sym) : sym === p.sym || (p.wild && sym === 'wild')) reelEls[i].classList.add(HIT[p.tone]); });
      if (p.tone === 'good' || p.tone === 'bad') pushLog(partText(p).replace(/: [+−]\u2060?\$[^,;]*(, )?/, (all, more) => (more ? ': ' : '')), p.money || null, p.tone);
    });
    const good = res.combos.filter((p) => p.tone === 'good');
    const bad = res.combos.filter((p) => p.tone === 'bad');
    const big = res.combos.some((p) => p.tone === 'good' && p.count >= 3);
    const cash = good.reduce((a, p) => a + p.money, 0);
    if (bad.length && (!good.length || res.event < 0)) {
      if (!lostLife()) sfx.bad();
      charAct('shake');
      floatLabel(signed(res.event || bad[0].money), 'bad');
      pulse($('money'), 'hurt');
      toonCombo([], bad);
    } else if (good.length) {
      if (!lostLife()) (big ? sfx.big : sfx.good)();
      charAct('jump');
      floatLabel(res.event > 0 ? signed(res.event) : gainText(res.gain) || good[0].text, '');
      if (cash > 0) { coinFly(big ? 9 : 5); setTimeout(() => pulse($('money'), 'bump'), reduceMotion ? 0 : 560); }
      if (!toonCombo(good, []) && big) confetti(22, false);
    } else if (res.tone === 'fork' && !lostLife()) sfx.fork();

    res.levelUps.forEach((u, i) => {
      pushLog(`${NAMES[u.sym]}: символ вырос до уровня ${u.level}`, null, 'star');
      setTimeout(() => { floatLabel(`${NAMES[u.sym]}: уровень ${u.level}`, 'plain', { x: 0.3, y: 0.36 + i * 0.2 }); confetti(16, false); if (!lostLife()) sfx.big(); }, reduceMotion ? 0 : 650);
    });
    milestone(res.milestone);
  }

  /* ---------- Развилки ---------- */
  function openFork() {
    if (menuOpen || storeOpen) return;
    hideRecap();
    const f = C.fork(S);
    if (!f) { schedule(); return; }
    forkOpen = true;
    clearTimeout(timer);
    $('forkIcon').src = ICON.chance;
    $('forkTitle').textContent = f.title;
    $('forkText').textContent = f.text;
    [$('forkA'), $('forkB')].forEach((b, i) => {
      const o = f.options[i];
      b.firstElementChild.textContent = o.label;
      b.lastElementChild.textContent = o.enabled ? o.note : 'Не хватает денег';
      b.disabled = !o.enabled;
    });
    const g = $('forkG');
    g.hidden = !f.gold;
    if (f.gold) {
      g.children[0].textContent = ownsNoAds() ? 'Золотой: без рекламы' : 'Золотой: за рекламу';
      g.children[1].textContent = f.gold.label;
      g.children[2].textContent = f.gold.limit ? 'Лимит бонусов на эту жизнь исчерпан' : f.gold.enabled ? f.gold.note : 'Не хватает денег';
      g.disabled = !f.gold.enabled;
    }
    $('forkLay').hidden = false;
    openedAt = Date.now();
    $('forkBox').focus();
    render();
  }
  /* Заглушка рекламы с таймером: когда он дойдёт до конца, срабатывает обещанный бонус. Уйти можно в любой момент. */
  const AD_MS = 5000;
  let adTimer = null, adTick = null, adDone = null;
  function stopAd() {
    clearTimeout(adTimer); clearInterval(adTick);
    adOpen = false; adDone = null;
    $('adLay').hidden = true;
  }
  function openAd(onDone) {
    if (adOpen) return;
    const ms = window.z2m && window.z2m.adMs != null ? window.z2m.adMs : AD_MS;
    adOpen = true; adDone = onDone;
    clearTimeout(timer);
    $('adIcon').src = ICON.star;
    const fill = $('adFill'), t0 = Date.now();
    fill.style.transition = 'none'; fill.style.width = '0%';
    $('adLay').hidden = false;
    void fill.offsetWidth;
    fill.style.transition = `width ${ms}ms linear`; fill.style.width = '100%';
    const left = () => { $('adLeft').textContent = `Осталось ${Math.max(0, Math.ceil((ms - (Date.now() - t0)) / 1000))} с`; };
    left();
    adTick = setInterval(left, 250);
    adTimer = setTimeout(() => { const fn = adDone; stopAd(); if (fn) fn(); }, ms);
    $('adBox').focus();
  }
  function closeAd() {
    if (!adOpen) return;
    stopAd();
    openedAt = Date.now();
    if (forkOpen) $('forkBox').focus(); else if (traitOpen) $('traitBox').focus(); else if (scOpen) $('scBox').focus(); else if (modalOpen) $('modalBox').focus(); else schedule();
  }
  /* Купленное «Без рекламы» отдаёт тот же бонус сразу, без ролика: суммы и ограничения не меняются */
  function ownsNoAds() { return C.noAds(M.owned); }
  function withAd(onDone) {
    if (adOpen) return;
    if (!ownsNoAds()) { openAd(onDone); return; }
    clearTimeout(timer);
    onDone();
  }
  function chooseFork(idx) {
    if (!forkOpen || adOpen || Date.now() - openedAt < GUARD) return;
    if (idx === 'gold') withAd(() => applyFork('gold')); else applyFork(idx);
  }
  function applyFork(idx) {
    if (!forkOpen) return;
    const prev = { job: S.job, home: S.home };
    const res = C.choose(S, idx);
    if (!res) return;
    /* выбор делает игрок сам, поэтому веер есть на любой скорости; нет только без анимаций и на проигрыше */
    if (!Toon.off && !lostLife()) Toon.pick($(idx === 'gold' ? 'forkG' : idx ? 'forkB' : 'forkA').getBoundingClientRect());
    forkOpen = false;
    $('forkLay').hidden = true;
    const cards = res.cards.map((c) => `${cardWord(c.n)} ${C.CARD_NAME[c.sym]}`).join(', ');
    const extra = [gainText(res.gain), cards].filter(Boolean).join(', ');
    setMsg(res.text + (extra ? ': ' + extra : ''), res.delta || null, res.tone, res.gold ? 'золотой вариант' : 'развилка');
    pushLog((res.gold ? 'Золотой вариант. ' : '') + res.text + (cards ? ': ' + cards : ''), res.delta || null, res.tone);
    if (res.promoted) { confetti(18, false); pulse($('jobText'), 'pop'); }
    if (res.tone === 'good') {
      if (!lostLife()) sfx.good(); charAct('jump');
      floatLabel(res.delta > 0 ? signed(res.delta) : extra || 'Готово', '');
      if (res.delta > 0) { coinFly(7); setTimeout(() => pulse($('money'), 'bump'), reduceMotion ? 0 : 560); }
    } else if (res.tone === 'bad') {
      if (!lostLife()) sfx.bad(); charAct('shake'); floatLabel(signed(res.delta), 'bad'); pulse($('money'), 'hurt');
    } else if (extra) floatLabel(extra, 'plain');
    milestone(res.milestone);
    render(prev);
    save();
    if (S.status !== 'playing') { setTimeout(endLife, reduceMotion ? 0 : 500); return; }
    if (res.million) { setTimeout(maybeMillion, reduceMotion ? 0 : 500); return; }
    if (wantCharge && C.canCharge(S)) { openCharge(); return; }
    schedule(300);
  }

  /* ---------- Свой месяц: звезда и выбор символа ---------- */
  function chargeNote(sym) {
    const fx = C.effect(S, sym, 3);
    if (sym === 'work') return `Годовой бонус: ${signed(Math.round(C.baseSalary(S) * fx.salaries))}`;
    if (sym === 'study') return `Прорыв в учёбе: навык +${fx.skill}`;
    if (sym === 'health') return `Отпуск у моря: здоровье +${fx.health}`;
    return `Закрытая тусовка: связи +${fx.network}`;
  }
  function openCharge() {
    wantCharge = false;
    if (!C.canCharge(S) || blocked()) return;
    hideRecap();
    chargeOpen = true;
    clearTimeout(timer);
    $('chargeIcon').src = ICON.star;
    $('chargeOpts').innerHTML = C.FOCI.map((k) =>
      `<button class="opt" type="button" data-sym="${k}"><img src="${icon(k)}" alt=""><b>${NAMES[k]}</b><span>${esc(chargeNote(k))}</span></button>`).join('');
    $('chargeLay').hidden = false;
    openedAt = Date.now();
    $('chargeBox').focus();
  }
  function closeCharge(sym) {
    if (!chargeOpen || Date.now() - openedAt < GUARD) return;
    chargeOpen = false;
    $('chargeLay').hidden = true;
    if (sym) { sfx.fork(); startSpin(sym); } else schedule();
  }
  function askCharge() {
    if (!C.canCharge(S) || modalOpen || forkOpen || chargeOpen || traitOpen || scOpen) return;
    clearTimeout(timer);
    if (phase === 'spinning') { wantCharge = true; anims.slice().forEach((a) => a.finish()); } else openCharge();
  }

  /* ---------- Покупки и фокус ---------- */
  const LOGGED = {
    job: () => `Повышение: ${C.JOBS[S.job].name}. В колоду легла карта Работы`,
    home: () => `Переезд: ${C.HOMES[S.home].name}`,
    asset: () => `Инвестиция: ${C.ASSETS[S.assets - 1].name}. В колоду легла карта Монеты`,
    reel: () => 'Поставил четвёртый барабан',
    biz: () => `Своё дело: ${C.BIZ[S.biz - 1].name}, доход ${money(C.bizIncome(S))} в месяц`,
  };
  const UP_FLOAT = { mult: 'Множитель!', star: 'Звезда быстрее', insure: 'Счета мягче', coach: 'Опыт ×2', mint: 'Монеты щедрее', sick: 'Больничный' };
  const FLOAT = { job: () => 'Повышение!', home: () => 'Новоселье!', asset: () => `+${money(C.assetIncome(S, S.assets - 1))} в мес.`, gym: () => 'здоровье +20', reel: () => 'Четыре барабана!', biz: () => `${money(C.bizIncome(S))} в мес.` };
  function useBoost(li) {
    if (!C.boostReady(S) || modalOpen || forkOpen || chargeOpen || traitOpen || scOpen) return;
    withAd(() => {
      if (!C.startBoost(S)) { schedule(); return; }
      sfx.big(); charAct('jump'); confetti(20, false);
      pushLog(`Удачный год: ${C.BOOST_LEN} месяцев все доходы ×${boostK()}`, null, 'star');
      floatLabel(`Доходы ×${boostK()}`, '');
      pulse(li, 'flash');
      render(); save(); schedule(300);
    });
  }
  function useStar(li) {
    if (!C.starReady(S) || modalOpen || forkOpen || chargeOpen || traitOpen || scOpen) return;
    withAd(() => {
      if (!C.chargeStar(S)) { schedule(); return; }
      sfx.big();
      pushLog('Звезда заряжена: «Свой месяц» готов', null, 'star');
      floatLabel('Звезда заряжена', '');
      pulse(li, 'flash');
      render(); save(); schedule(300);
    });
  }
  function useSale(li) {
    if (!C.saleReady(S) || modalOpen || forkOpen || chargeOpen || traitOpen || scOpen) return;
    withAd(() => {
      if (!C.startSale(S)) { schedule(); return; }
      sfx.big();
      pushLog(`Скидка ${Math.round(C.SALE_CUT * 100)}% на следующую покупку`, null, 'star');
      floatLabel(`Скидка −${Math.round(C.SALE_CUT * 100)}%`, '');
      pulse(li, 'flash');
      render(); save(); schedule(300);
    });
  }
  function buy(kind, li) {
    if (kind === 'boost') { useBoost(li); return; }
    if (kind === 'ad-star') { useStar(li); return; }
    if (kind === 'ad-sale') { useSale(li); return; }
    const before = S.money, prev = { job: S.job, home: S.home };
    if (!C.act(S, kind)) return;
    sfx.buy();
    const card = kind.slice(0, 4) === 'add:' ? 1 : kind.slice(0, 4) === 'cut:' ? -1 : 0;
    if (kind.slice(0, 3) === 'up:') {
      const id = kind.slice(3), max = C.UPGRADES[id].costs.length;
      pushLog(`Улучшение: ${C.UPGRADES[id].name}` + (max > 1 ? `, уровень ${S.up[id]}` : ''), S.money - before, 'plain');
      floatLabel(UP_FLOAT[id], 'plain');
      if (id === 'mult') { charAct('jump'); confetti(20, false); }
    } else if (kind.slice(0, 6) === 'spend:') {
      const x = C.SPENDS.find((y) => y.id === kind.slice(6));
      pushLog(`Трата: ${x.name}`, S.money - before, 'plain');
      floatLabel(x.name, '');
      charAct('jump');
    } else if (card) {
      const name = C.CARD_NAME[kind.slice(4)];
      pushLog(card > 0 ? `Карта ${name} легла в колоду` : `Карта ${name} убрана из колоды`, S.money - before, 'plain');
      floatLabel(`${cardWord(card)} ${name}`, 'plain');
    } else {
      if (LOGGED[kind]) pushLog(LOGGED[kind](), kind === 'job' ? null : S.money - before, kind === 'job' ? 'star' : 'plain');
      floatLabel(FLOAT[kind](), kind === 'job' || kind === 'home' ? '' : 'plain');
    }
    if (kind === 'job') { charAct('jump'); confetti(18, false); pulse($('jobText'), 'pop'); }
    if (kind === 'home') charAct('jump');
    if (kind === 'reel') { charAct('jump'); confetti(24, false); setReel(3, shown[3]); }
    pulse(li, 'flash');
    render(prev);
    save();
  }
  /* ---------- Автопокупки: после каждого месяца, пока игра открыта и идёт ---------- */
  /* Покупают через C.autoBuy ту же act(), что кнопки; догонялки «Пока тебя не было» и z2m.skip сюда не заходят.
     Каждая покупка — запись в ленте с пометкой. Звука и вспышек нет: на ×8 это был бы звук каждый месяц. */
  const ownsAuto = () => M.owned.includes('autobuy');
  const AUTO_LOG = {
    job: (i) => `Повышение: ${C.JOBS[i].name}`,
    gym: () => 'Спортзал: здоровье +20',
    home: (i) => `Переезд: ${C.HOMES[i].name}`,
    asset: (i) => `Инвестиция: ${C.ASSETS[i].name}`,
    reel: () => 'Четвёртый барабан',
    'up:club': (l) => `Клуб, уровень ${l}: связи +${C.CLUB_NET}`,
    'up:ref': () => 'Рекомендации: порог должности ниже',
    biz: (i) => `Своё дело: ${C.BIZ[i - 1].name}`,
  };
  const autoText = (b) => (AUTO_LOG[b.kind] ? AUTO_LOG[b.kind](b.lvl)
    : `Улучшение: ${C.UPGRADES[b.kind.slice(3)].name}` + (C.UPGRADES[b.kind.slice(3)].costs.length > 1 ? `, уровень ${b.lvl}` : ''));
  let lastAuto = [];
  function autoStep() {
    if (!ownsAuto() || !M.autobuy.on) return [];
    const got = C.autoBuy(S, M.autobuy);
    lastAuto = got;
    got.forEach((b) => pushLog('Автопокупка. ' + autoText(b), b.cost ? -b.cost : null, 'auto'));
    return got;
  }

  function setFocus(f) {
    if (!C.setFocus(S, f)) return;
    sfx.tick();
    render();
    save();
  }

  /* ---------- Отрисовка состояния ---------- */
  const shopRows = {}, deckRows = {};
  const AD_ROWS = ['boost', 'ad-star', 'ad-sale'];
  const rowOf = (li) => ({ li, act: li.querySelector('.shop-act'), h: li.querySelector('h3'), p: li.querySelector('p'), b: li.querySelector('.btn-buy'), hint: li.querySelector('small'), max: li.querySelector('.max-btn'), was: false });
  const SHOP_ICON = { boost: 'star', 'ad-star': 'star', 'ad-sale': 'finlit', job: 'work', biz: 'biz', gym: 'gym', home: 'home', asset: 'asset', reel: 'reel', 'up-mult': 'mult', 'up-star': 'star', 'up-insure': 'finlit', 'up-coach': 'coach', 'up-mint': 'coin', 'up-sick': 'health', 'up-club': 'network', 'up-ref': 'work', 'spend-fund': 'fund', 'spend-park': 'park', 'spend-tower': 'tower', 'spend-yacht': 'yacht', 'spend-space': 'space' };
  document.querySelectorAll('#shop li[data-kind]').forEach((li) => {
    li.querySelector('img').src = ICON[SHOP_ICON[li.dataset.kind]];
    shopRows[li.dataset.kind] = rowOf(li);
  });
  /* разделы «Покупок» по сферам жизни, всегда открыты; у заголовка иконка и счётчик того, что можно купить сейчас */
  const SEC_ICON = { ads: 'star', job: 'work', health: 'health', network: 'network', home: 'home', capital: 'asset', spend: 'yacht', slot: 'reel' };
  const secs = Array.from(document.querySelectorAll('#shop > h3.sub')).map((h) => {
    h.querySelector('img').src = ICON[SEC_ICON[h.dataset.grp]];
    return { n: h.querySelector('.sec-n'), kinds: Array.from(h.nextElementSibling.querySelectorAll('li[data-kind]')).map((li) => li.dataset.kind) };
  });
  /* первая строка «Связей» говорит, что связи дают; числа из Core */
  const netNote = { h: $('netNote').querySelector('h3'), p: $('netNote').querySelector('p') };
  $('netNote').querySelector('img').src = ICON.network;
  netNote.p.textContent = `Каждая: +${nf.format(C.NET_PCT)}% к доходу до ${C.NET_CAP} связей и +1% к удаче в развилках до ${C.LUCK_CAP}%.`;
  document.querySelectorAll('#deck li').forEach((li) => { deckRows[li.dataset.kind] = Object.assign(rowOf(li), { img: li.querySelector('img') }); });
  $('chargeBtn').querySelector('img').src = ICON.star;
  $('ticks').innerHTML = C.MILESTONES.filter((v) => v >= 100000).map((v) => `<i style="left:${v / C.GOAL * 100}%"></i>`).join('');

  /* o: title, desc, verb, price, enabled, progress 0..1, hint, done, link (текст ссылки под кнопкой), linkOn */
  function setRow(r, o) {
    if (r.h.textContent !== o.title) { r.h.textContent = o.title; fitTitle(r.h); }
    if (r.p.innerHTML !== o.desc) r.p.innerHTML = o.desc;
    const verb = r.b.firstElementChild, price = r.b.lastElementChild;
    if (verb.textContent !== o.verb) verb.textContent = o.verb || '';
    if (price.textContent !== (o.price || '')) price.textContent = o.price || '';
    r.b.disabled = !o.enabled;
    /* метка скидки лежит поверх угла кнопки и ничего не сдвигает */
    const tag = o.sale || '';
    if ((r.act.dataset.sale || '') !== tag) { if (tag) r.act.dataset.sale = tag; else delete r.act.dataset.sale; }
    r.b.style.setProperty('--p', Math.round(Math.max(0, Math.min(1, o.progress || 0)) * 100) + '%');
    r.li.classList.toggle('can', !!o.enabled);
    if (r.max) {
      r.max.hidden = !o.link;
      r.max.disabled = !o.linkOn;
      if (o.link && r.max.textContent !== o.link) r.max.textContent = o.link;
    }
    if (o.enabled && !r.was) pulse(r.b, 'ready');
    if (!o.enabled) r.b.classList.remove('ready');
    r.was = !!o.enabled;
  }

  /* Кнопка с ценой: доступность, полоска накопления и «через сколько» */
  /* mark: цены вкладки «Покупки», на них действует скидка за рекламу (метка на кнопке, цена уже со скидкой) */
  function payer(mark) {
    const s = S, open = s.status === 'playing' && !s.fork && !s.traitOptions, ev = C.expected(s);
    return (cost) => {
      const ok = open && cost != null && s.money >= cost;
      const wait = cost != null && s.money < cost && ev > 0 ? Math.ceil((cost - s.money) / ev) : null;
      return { price: money(cost), sale: mark && s.sale && cost != null ? `−${Math.round(C.SALE_CUT * 100)}%` : '', enabled: ok, progress: cost ? s.money / cost : 0, hint: wait != null && wait <= 600 ? `через ${span(wait)}` : (s.money < 0 ? 'сначала закрой долг' : '') };
    };
  }

  function renderShop() {
    const s = S;
    const open = s.status === 'playing' && !s.fork && !s.traitOptions;
    const pay = payer(true);

    /* Бонусы за рекламу: строки всегда на месте, недоступный бонус честно подписан на кнопке */
    const head = `Бонусы · ${s.ads} из ${C.AD_LIMIT}`;
    if ($('adsHead').textContent !== head) $('adsHead').textContent = head;
    const capped = C.adsLeft(s) === 0;
    const watch = { verb: ownsNoAds() ? 'Забрать' : 'Смотреть', price: ownsNoAds() ? 'без ролика' : 'рекламу', enabled: true };
    const limit = { verb: 'Лимит', price: 'на жизнь', done: true, progress: 0 };
    /* первая звезда — с STAR_FIRST месяца жизни: кнопка выключена, на ней возраст и сколько ждать */
    const first = (at) => ({ verb: `С ${C.START_AGE + Math.floor(at / C.YEAR)} лет`, price: open ? `ещё ${at - s.month} мес.` : 'позже', done: true, progress: open ? s.month / at : 0 });
    const rest = (at, len) => ({ verb: 'Отдых', price: open ? `ещё ${Math.max(0, at - s.month)} мес.` : 'позже', done: true, progress: open ? 1 - Math.max(0, at - s.month) / len : 0 });
    setRow(shopRows.boost, s.boost > 0
      ? { title: 'Удачный год идёт', desc: `Зарплата, пассив и деньги хороших событий ×${boostK()}.`, verb: 'Идёт', price: `ещё ${s.boost} мес.`, done: true, progress: 1 }
      : Object.assign({ title: 'Удачный год', desc: `${C.BOOST_LEN} месяцев все доходы ×${boostK()}` }, C.boostReady(s) ? watch : capped ? limit : rest(s.boostAt, C.BOOST_REST)));
    setRow(shopRows['ad-star'], Object.assign({ title: 'Зарядить звезду', desc: '«Свой месяц» готов сразу, без пустых месяцев' }, C.starReady(s) ? watch
      : capped ? limit
      : s.charge >= C.chargeMax(s) ? { verb: 'Заряжена', price: 'уже', done: true, progress: 1 }
      : s.starAt === C.STAR_FIRST && s.month < C.STAR_FIRST ? first(C.STAR_FIRST)
      : rest(s.starAt, C.STAR_REST)));
    const cut = Math.round(C.SALE_CUT * 100);
    setRow(shopRows['ad-sale'], s.sale
      ? { title: `Скидка ${cut}% включена`, desc: 'Цены ниже уже со скидкой. Она уйдёт только с покупкой', verb: 'Ждёт', price: 'покупки', done: true, progress: 1 }
      : Object.assign({ title: `Скидка ${cut}%`, desc: 'Следующая покупка в этой вкладке дешевле. Должность и так бесплатная' },
        C.saleReady(s) ? watch : capped ? limit : rest(s.saleAt, C.SALE_REST)));

    const nj = C.nextJob(s);
    if (nj) {
      const after = C.baseSalary(Object.assign({}, s, { job: s.job + 1 }));
      const need = C.jobNeed(s), ready = s.skill >= need;
      const from = C.JOBS[s.job].skill;
      setRow(shopRows.job, {
        title: nj.name,
        desc: `Зарплата ${money(C.baseSalary(s))} → ${money(after)}`,
        verb: ready ? 'Повыситься' : 'Навык', price: ready ? 'бесплатно' : `${s.skill} из ${need}`,
        enabled: open && ready, progress: (s.skill - from) / (need - from), hint: 'растёт от Учёбы',
      });
    } else setRow(shopRows.job, { title: 'Вершина карьеры', desc: 'Выше только свой единорог, а он у тебя уже есть.', verb: 'Потолок', price: 'карьеры', done: true, progress: 1 });

    /* Своё дело: следующая ступень заменяет прошлую; доходы сейчас и после покупки из Core.bizIncome */
    const bc = C.costOf(s, 'biz');
    if (bc != null) {
      const nb = C.BIZ[s.biz].name, inc = C.bizIncome(s), next = C.bizIncome(s, s.biz + 1);
      setRow(shopRows.biz, Object.assign({
        title: s.biz ? nb : `Своё дело: ${nb}`,
        desc: s.biz ? `${C.BIZ[s.biz - 1].name}: доход ${money(inc)} → ${money(next)} в месяц` : `+${money(next)} в месяц, растёт с должностью и связями`,
        verb: s.biz ? 'Расширить' : 'Открыть',
      }, pay(bc)));
    } else setRow(shopRows.biz, { title: `Своё дело: ${C.BIZ[C.BIZ.length - 1].name}`, desc: `Своё дело приносит ${money(C.bizIncome(s))} в месяц.`, verb: 'Куплено', price: 'максимум', done: true, progress: 1 });

    const hf = C.healthFactor(s), full = s.health >= 100;
    const less = hf < 1 ? ` <span class="warn">Зарплата урезана на ${Math.round((1 - hf) * 100)}%.</span>` : '';
    setRow(shopRows.gym, full
      ? { title: 'Спортзал', desc: 'Здоровье полное, качаться незачем.', verb: 'Здоров', price: '100 из 100', enabled: false, done: true, progress: 0 }
      : Object.assign({ title: 'Спортзал', desc: '+20 здоровья.' + less, verb: 'Сходить' }, pay(C.costOf(s, 'gym'))));

    const hc = C.costOf(s, 'home');
    if (hc != null) setRow(shopRows.home, Object.assign({ title: C.HOMES[s.home + 1].name, desc: '+6% к зарплате, здоровье тратится медленнее', verb: 'Переехать' }, pay(hc)));
    else setRow(shopRows.home, { title: 'Вилла у моря', desc: 'Жильё: лучше уже некуда.', verb: 'Куплено', price: 'максимум', done: true, progress: 1 });

    const ac = C.costOf(s, 'asset');
    if (ac != null) {
      const inc = C.assetIncome(s, s.assets);
      const late = Math.ceil(ac / inc) > C.monthsLeft(s);
      setRow(shopRows.asset, Object.assign({
        title: C.ASSETS[s.assets].name,
        desc: `+${money(inc)} в месяц и карта Монеты. ` + (late ? '<span class="warn">До 65 не окупится</span>' : `Окупится за ${span(Math.ceil(ac / inc))}`),
        verb: 'Вложить',
      }, pay(ac)));
    } else setRow(shopRows.asset, { title: 'Все инвестиции', desc: `Портфель приносит ${money(C.passive(s))} в месяц.`, verb: 'Куплено', price: 'максимум', done: true, progress: 1 });

    if (!s.reels4) setRow(shopRows.reel, Object.assign({ title: 'Четвёртый барабан', desc: 'Больше совпадений: две пары сразу и каре', verb: 'Поставить' }, pay(C.costOf(s, 'reel'))));
    else setRow(shopRows.reel, { title: 'Четвёртый барабан', desc: `Стоит. Событие дают ${pf.format(C.odds(s).any * 100)}% спинов.`, verb: 'Куплено', price: 'стоит', done: true, progress: 1 });

    /* улучшения слота: уровни по порядку, шансы множителя видны до покупки */
    const table = (lvl) => C.multTable(s, lvl).filter((r) => r[0] > 1).map((r) => `×${r[0]} ${r[1]}%`).join(', ');
    const UP_TEXT = {
      mult: (lvl, max) => (lvl === 0 ? `Клетка у барабанов умножает хорошее событие: ${table(1)}.` : lvl < max ? `Сейчас: ${table(lvl)}. Станет: ${table(lvl + 1)}.` : `Шансы: ${table(lvl)}. Остальное ×1.`),
      star: (lvl, max) => (lvl < max ? `«Свой месяц» заряжается за ${C.CHARGE_NEED[lvl + 1]} пустых месяцев вместо ${C.CHARGE_NEED[lvl]}.` : `«Свой месяц» заряжается за ${C.CHARGE_NEED[lvl]} пустых месяцев.`),
      insure: (lvl, max) => (lvl < max ? `Счета забирают на ${Math.round(C.INSURE_CUT[lvl + 1] * 100)}% меньше денег` + (lvl ? `, сейчас на ${Math.round(C.INSURE_CUT[lvl] * 100)}%.` : '.') : `Счета забирают на ${Math.round(C.INSURE_CUT[lvl] * 100)}% меньше денег.`),
      coach: (lvl, max) => (lvl < max ? 'Символы получают вдвое больше опыта и быстрее растут в уровне.' : 'Символы получают вдвое больше опыта.'),
      mint: (lvl, max) => {
        const m = (n) => Math.round(n * (1 + C.MINT_BONUS));
        return lvl < max ? `Пара Монет: пассив за ${m(C.PAY.coinPair)} мес. вместо ${C.PAY.coinPair}.` : `Пара Монет: ${m(C.PAY.coinPair)} мес. пассива, тройка ${m(C.PAY.coinTriple)}.`;
      },
      sick: () => 'Болезнь урезает зарплату вдвое меньше.',
      club: (lvl, max) => (lvl < max ? `Знакомства: +${C.CLUB_NET} ${plural(C.CLUB_NET, 'связь', 'связи', 'связей')} за уровень.` : `Все уровни дали +${C.CLUB_NET * max} связей.`),
      /* порог следующей должности с Рекомендациями: до покупки — каким станет, после — какой есть */
      ref: (lvl) => {
        const nj = C.nextJob(s), pct = `−${nf.format(C.REF_PCT)}% за связь`;
        if (!nj) return `Порог должности ${pct}.`;
        const need = C.jobNeed(lvl ? s : Object.assign({}, s, { up: Object.assign({}, s.up, { ref: 1 }) }));
        return `Порог ${pct}: ${need} вместо ${nj.skill}.`;
      },
    };
    C.UP_IDS.concat(C.NET_UP_IDS).forEach((id) => {
      const lvl = s.up[id], max = C.UPGRADES[id].costs.length, cost = C.costOf(s, 'up:' + id);
      const title = C.UPGRADES[id].name + (max > 1 && lvl ? `, уровень ${lvl} из ${max}` : '');
      if (cost != null) setRow(shopRows['up-' + id], Object.assign({ title, desc: UP_TEXT[id](lvl, max), verb: lvl ? 'Улучшить' : 'Купить' }, pay(cost)));
      else setRow(shopRows['up-' + id], { title, desc: UP_TEXT[id](lvl, max), verb: 'Куплено', price: 'максимум', done: true, progress: 1 });
    });

    /* Траты: строки на месте всю жизнь; до миллиона кнопка выключена и говорит почему, купленная остаётся на сцене */
    const payPlain = payer(false);
    C.SPENDS.forEach((x) => {
      const r = shopRows['spend-' + x.id], base = { title: x.name, desc: x.note };
      if (C.hasSpend(s, x.id)) setRow(r, Object.assign(base, { verb: 'Есть', price: 'на сцене', done: true, progress: 1 }));
      else if (!C.spendOpen(s)) setRow(r, Object.assign(base, { verb: 'После', price: money(C.GOAL), done: true, progress: 0 }));
      else setRow(r, Object.assign(base, { verb: 'Купить' }, payPlain(C.costOf(s, 'spend:' + x.id))));
    });

    /* на значке только покупки: бонусы за рекламу о себе не напоминают */
    const ready = Object.keys(shopRows).filter((k) => !AD_ROWS.includes(k) && !shopRows[k].b.disabled).length;
    const badge = $('shopBadge');
    badge.dataset.empty = ready === 0 ? '1' : '0';
    badge.textContent = ready || '0';
    /* счётчик раздела: тот же признак, что у значка, поэтому сумма разделов равна значку */
    secs.forEach((f) => {
      const n = f.kinds.filter((k) => !AD_ROWS.includes(k) && !shopRows[k].b.disabled).length;
      const txt = n ? String(n) : '';
      if (f.n.textContent !== txt) { f.n.textContent = txt; f.n.dataset.empty = n ? '0' : '1'; }
    });
    const netTitle = `Связи: ${nf.format(s.network)}`;
    if (netNote.h.textContent !== netTitle) netNote.h.textContent = netTitle;
  }

  /* Колода: по строке на символ. Основная кнопка кладёт карту (у Счетов убирает), ссылка под ней убирает карту. */
  const DECK_COLOR = { wild: '#B56BE8', work: '#D08B4F', study: '#4D7BF3', health: '#F0503C', network: '#17A865', chance: '#FFFFFF', coin: '#FFD23F', bill: '#9AA3C4' };
  const SOURCE = { work: ['Карьера', 'даёт карту'], coin: ['Вложения', 'дают карту'] };
  /* короткое описание эффекта: в строке колоды всего две строки текста */
  function deckDesc(sym) {
    const a = C.effect(S, sym, 2), b = C.effect(S, sym, 3);
    const body = {
      work: () => `Зарплат: пара ${num(a.salaries)}, тройка ${num(b.salaries)}.`,
      study: () => `Навык: пара +${a.skill}, тройка +${b.skill}.`,
      health: () => `Здоровье: пара +${a.health}, тройка +${b.health}.`,
      network: () => `Связи: пара +${a.network}, тройка +${b.network}.`,
      chance: () => `Пара: развилка. Тройка: джекпот, ${b.salaries} зарплат.`,
      coin: () => `Месяцев пассива: пара ${a.months}, тройка ${b.months}.`,
      wild: () => 'Достраивает самую большую группу, кроме Счетов.',
      bill: () => `Зарплат: пара −${num(-a.salaries)}, тройка −${num(-b.salaries)}. И здоровье.`,
    }[sym]();
    return body + (sym === S.focus ? ' В фокусе: карты ×2.' : '');
  }
  function renderDeck() {
    const s = S, o = C.odds(s), pay = payer();
    const open = s.status === 'playing' && !s.fork && !s.traitOptions;
    $('deckSize').textContent = `В колоде ${cardsTxt(C.deckSize(s))}`;
    const bar = C.SYMBOLS.filter((k) => o[k].weight > 0).map((k) => `<i style="flex-grow:${o[k].weight};background:${DECK_COLOR[k]}" title="${NAMES[k]}"></i>`).join('');
    if ($('deckBar').innerHTML !== bar) $('deckBar').innerHTML = bar;
    C.SYMBOLS.forEach((k) => {
      const r = deckRows[k], src = icon(k);
      if (r.img.getAttribute('src') !== src) r.img.src = src;
      r.li.classList.toggle('on', k === s.focus);
      const add = C.addCost(s, k), cutCost = C.removeCost(s, k);
      const base = { title: `${NAMES[k]} ×${s.deck[k]} · ${pf.format(o[k].p * 100)}%`, desc: deckDesc(k) };
      if (k === 'bill') {
        setRow(r, Object.assign(base, cutCost != null ? Object.assign({ verb: 'Убрать' }, pay(cutCost)) : { verb: 'Меньше', price: 'нельзя', done: true, progress: 1 }));
      } else if (add != null) {
        setRow(r, Object.assign(base, { verb: '+1 карта', link: cutCost != null ? `убрать за ${money(cutCost)}` : '', linkOn: open && cutCost != null && s.money >= cutCost }, pay(add)));
      } else if (SOURCE[k]) setRow(r, Object.assign(base, { verb: SOURCE[k][0], price: SOURCE[k][1], done: true, progress: 0 }));
      else setRow(r, Object.assign(base, { verb: 'Куплено', price: 'максимум', done: true, progress: 1 }));
    });
  }

  const num = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
  function descFor(sym, four) {
    const fx = [2, 3, 4].map((c) => C.effect(S, sym, c));
    const row = (f) => (four ? [f(fx[0]), f(fx[1]), f(fx[2])] : [f(fx[0]), f(fx[1])]);
    const tail = (a) => `пара ${a[0]}, тройка ${a[1]}` + (four ? `, каре ${a[2]}` : '');
    if (sym === 'work') return 'Премия в зарплатах: ' + tail(row((f) => num(f.salaries)));
    if (sym === 'study') return 'Навык: ' + tail(row((f) => '+' + f.skill));
    if (sym === 'health') return 'Здоровье: ' + tail(row((f) => '+' + f.health));
    if (sym === 'network') return 'Связи: ' + tail(row((f) => '+' + f.network));
    if (sym === 'chance') return `Пара открывает развилку, тройка даёт джекпот ${fx[1].salaries} зарплат` + (four ? `, каре ${fx[2].salaries}` : '');
    if (sym === 'coin') return 'Пассивный доход за месяцы: ' + tail(row((f) => f.months));
    if (sym === 'wild') return 'Достраивает самую большую группу, кроме Счетов. Свои события не даёт';
    return 'Зарплаты и здоровье: ' + tail(row((f) => `${num(f.salaries).replace('-', '−')} и −${Math.abs(f.health)}`));
  }
  /* тихие годы: сколько спинов до развилки по правилу */
  const quietText = (n) => (n == null ? '' : n === 1 ? ' Тихие годы: следующий месяц принесёт развилку.' : ` Тихие годы: развилка не позже чем через ${monthsTxt(n)}.`);
  let oddsKey = '';
  function renderOdds() {
    const key = [C.quietLeft(S), S.focus, S.reels4, S.up.mult, S.up.insure, S.up.mint, S.up.sick].concat(C.SYMBOLS.map((k) => S.deck[k]), C.LEVELED.map((k) => S.xp[k])).join(':');
    if (key === oddsKey) return;
    oddsKey = key;
    const o = C.odds(S), four = o.reels === 4;
    $('odds').innerHTML = C.SYMBOLS.map((k) => {
      const lv = C.level(S, k);
      const xp = !C.LEVELED.includes(k) ? '' : lv === 3 ? ' Уровень 3 из 3.' : ` Уровень ${lv} из 3, опыт ${S.xp[k]} из ${C.XP_LEVELS[lv]}.`;
      if (k === 'wild') return S.deck.wild ? `<li><img src="${icon(k)}" alt=""><div class="o-head">${NAMES[k]}<span>на барабане ${pf.format(o[k].p * 100)}%</span></div><div class="o-desc">${descFor(k, four)}. Его пары и тройки уже учтены в шансах других символов.</div></li>` : '';
      return `<li class="${k === S.focus ? 'on' : ''}"><img src="${icon(k)}" alt=""><div class="o-head">${NAMES[k]}${k === S.focus ? ' (в фокусе)' : ''}<span>пара ${pf.format(o[k].pair * 100)}%, тройка ${pf2.format(o[k].triple * 100)}%${four ? ', каре ' + pf2.format(o[k].quad * 100) + '%' : ''}</span></div><div class="o-desc">${descFor(k, four)}.${xp}</div></li>`;
    }).join('');
    const fxText = (fx) => [fx.salaries ? `${num(fx.salaries)} ${plural(fx.salaries, 'зарплата', 'зарплаты', 'зарплат')}` : '', fx.months ? `пассив за ${monthsTxt(fx.months)}` : '', fx.skill ? `навык +${fx.skill}` : '', fx.health ? `здоровье +${fx.health}` : '', fx.network ? `связи +${fx.network}` : ''].filter(Boolean).join(', ');
    $('sets').innerHTML = C.SETS.map((t) =>
      `<li><img src="${ICON.star}" alt=""><div class="o-head">${esc(t.name)}<span>${pf2.format(o.sets[t.id] * 100)}%</span></div><div class="o-desc"><span class="o-syms">${t.syms.map((k) => `<img src="${ICON[k]}" alt="">`).join('')}</span>${t.syms.map((k) => NAMES[k]).join(' + ')}: ${fxText(t.fx)}.</div></li>`).join('');
    $('oddsAny').textContent = `Барабанов ${o.reels}. Шанс, что спин даст хоть какое-то событие: ${pf.format(o.any * 100)}%.`
      + (S.up.mult ? ` Множитель в месяц с хорошим событием: ${C.multTable(S).map((r) => `×${r[0]} ${r[1]}%`).join(', ')}.` : '')
      + quietText(C.quietLeft(S));
  }

  function renderLog() {
    const list = $('log');
    if (!M.log.length) { list.innerHTML = '<li class="empty">Пока тихо. События появятся после первых совпадений.</li>'; return; }
    list.innerHTML = M.log.map((e) =>
      `<li class="${e.tone}"><span class="when">${years(e.a)}</span><span>${esc(e.text)}</span><span class="amt">${e.delta == null ? '' : signed(e.delta)}</span></li>`
    ).join('');
  }

  const TRAIT_ICON = { scholar: 'study', social: 'network', athlete: 'health', heir: 'coin', lucky: 'chance', workaholic: 'work', frugal: 'finlit', financier: 'asset' };
  const PERK_ICON = { cash: 'coin', genes: 'asset', tough: 'health', ties: 'network', school: 'study', sale: 'finlit', star: 'star', traits: 'chance', joker: 'wild' };
  const PERK_TEXT = {
    cash: (l) => `Старт с ${money(C.PERKS.cash.vals[l])} на счету.`,
    genes: (l) => `Все доходы выше на ${l * 10}%.`,
    tough: (l) => `Здоровье тратится на ${l * 10}% медленнее.`,
    ties: (l) => `Старт с ${C.PERKS.ties.vals[l]} связями.`,
    school: (l) => `В стартовой колоде +${cardsTxt(l)} Учёбы.`,
    sale: (l) => `Все покупки дешевле на ${l * 5}%.`,
    star: () => 'Звезда «Своего месяца» заряжена с первого дня.',
    traits: (l) => `Выбор черты из ${3 + l} вариантов вместо трёх.`,
    joker: () => 'Джокер лежит в колоде с первого дня.',
  };
  const perkRows = {};
  document.querySelectorAll('#perks li').forEach((li) => {
    const id = li.dataset.kind.replace('perk-', '');
    li.querySelector('img').src = ICON[PERK_ICON[id]];
    perkRows[id] = rowOf(li);
  });
  function buyPerk(id, li) {
    const cost = C.perkCost(M.perks, id);
    if (cost == null || M.pts < cost) return;
    M.pts -= cost;
    M.perks[id] = (M.perks[id] || 0) + 1;
    sfx.buy();
    pulse(li, 'flash');
    goalsKey = '';
    render(); save();
  }
  let goalsKey = '';
  function renderGoals() {
    const s = S, P = C.normPerks(M.perks);
    const state = C.GOALS.map((g) => (M.goals.includes(g.id) ? 'done' : s.status === 'playing' && C.goalLost(s, g.id) ? 'dead' : 'open'));
    const key = [s.trait, s.life, s.status, s.wonAt, M.pts].concat(C.PERK_IDS.map((k) => P[k]), state).join(':');
    if (key === goalsKey) return;
    goalsKey = key;
    const over = s.status !== 'playing';
    /* место под кнопку занято всегда: до миллиона она выключена, после конца жизни её сменяет «Начать новую жизнь» */
    $('nextBtn').hidden = !over;
    $('retireBtn').hidden = over;
    $('retireBtn').disabled = s.wonAt == null;
    $('retireBtn').textContent = s.wonAt == null ? 'Пенсия после миллиона' : 'Выйти на пенсию';
    const t = s.trait ? C.TRAITS[s.trait] : null;
    $('traitLine').hidden = !t;
    $('traitLine').innerHTML = t ? `<img src="${ICON[TRAIT_ICON[s.trait]]}" alt=""><div><b>Черта этой жизни: ${esc(t.name)}</b><span>${esc(t.note)}</span></div>` : '';
    $('ptsLine').textContent = `Наследие · опыт: ${M.pts}`;
    C.PERK_IDS.forEach((id) => {
      const lvl = P[id], max = C.PERKS[id].costs.length, cost = C.perkCost(M.perks, id);
      const title = C.PERKS[id].name, tag = (l) => (max > 1 ? `Ур. ${l} из ${max}: ` : '');
      if (cost != null) setRow(perkRows[id], { title, desc: tag(lvl + 1) + PERK_TEXT[id](lvl + 1), verb: lvl ? 'Улучшить' : 'Взять', price: `${cost} оп.`, enabled: M.pts >= cost, progress: M.pts / cost,  });
      else setRow(perkRows[id], { title, desc: tag(lvl) + PERK_TEXT[id](lvl), verb: 'Взято', price: 'максимум', done: true, progress: 1 });
    });
    const done = state.filter((x) => x === 'done').length;
    $('goalsLead').textContent = `Цели · ${done} из ${C.GOALS.length}`;
    $('goals').innerHTML = C.GOALS.map((g, i) => `<li class="${state[i]}"><i></i><span>${esc(g.name)}</span></li>`).join('');
  }

  function renderForecast() {
    const f = $('forecast');
    if (S.status !== 'playing') { f.className = 'forecast'; f.textContent = ''; return; }
    const ev = C.expected(S), left = C.monthsLeft(S);
    if (ev <= 0) {
      f.className = 'forecast late';
      f.innerHTML = '<b>Так миллион не накопить</b>: поправь здоровье.';
      return;
    }
    /* после миллиона прогноз считает до следующей ступени богатства */
    const next = S.wonAt == null ? C.GOAL : C.WEALTH.find((v) => v > S.money);
    if (next == null) { f.className = 'forecast ok'; f.innerHTML = `${signed(ev)} в месяц`; return; }
    const need = (next - S.money) / ev, name = next === C.GOAL ? 'миллион' : short(next);
    if (need <= left) {
      f.className = 'forecast ok';
      f.innerHTML = `${signed(ev)} в месяц · ${name} <b>в ${years(C.START_AGE + Math.floor((S.month + need) / C.YEAR))}</b>`;
    } else {
      f.className = 'forecast late';
      f.innerHTML = `${signed(ev)} в месяц · к 65 <b>${S.wonAt == null ? 'только ' : ''}${short(S.money + ev * left)}</b>`;
    }
  }

  function render(prev) {
    const s = S;
    tweenMoney(s.money);
    const mp = Math.max(0, Math.min(1, s.money / C.GOAL));
    const lp = Math.min(1, s.month / C.TOTAL);
    $('moneyFill').style.width = (mp * 100).toFixed(2) + '%';
    $('lifeFill').style.width = (lp * 100).toFixed(2) + '%';
    $('moneyPct').textContent = (mp > 0 && mp < 0.01 ? '<1' : Math.floor(mp * 100)) + '%';
    $('lifePct').textContent = Math.floor(lp * 100) + '%';
    $('ageText').textContent = years(C.age(s));
    const jobName = C.JOBS[s.job].name;
    if ($('jobText').textContent !== jobName) { $('jobText').textContent = jobName; fitJob(); }
    $('goalText').textContent = s.boost > 0 ? `доходы ×${boostK()}` : s.wonAt != null ? 'миллион есть, играешь до 65' : s.life > 1 ? `жизнь ${s.life}` : 'цель $1 000 000';
    $('goalText').classList.toggle('boost', s.boost > 0);

    const hf = C.healthFactor(s);
    const sal = $('stSalary');
    sal.textContent = short(C.salary(s));
    sal.classList.toggle('cut', hf < 1);
    sal.title = hf < 1 ? 'Зарплата урезана из-за здоровья' : 'Зарплата в месяц';
    $('stPassive').textContent = short(C.passive(s));
    const nj = C.nextJob(s);
    const need = nj ? C.jobNeed(s) : 0, sk = $('stSkill');
    sk.innerHTML = s.skill + (nj ? `<small>/${need}</small><span class="hp sk"><span class="hp-fill" style="width:${Math.min(100, s.skill / need * 100)}%"></span></span>` : '');
    sk.title = nj ? `Навык ${s.skill} из ${need} для повышения` : '';
    fitSkill();
    $('stNetwork').textContent = s.network;
    const hp = Math.round(s.health);
    $('stHealth').textContent = hp;
    const hpFill = $('hpFill');
    hpFill.style.width = hp + '%';
    hpFill.className = 'hp-fill' + (hp < 25 ? ' low' : hp < 50 ? ' mid' : '');

    $('spinBtn').disabled = s.status !== 'playing';
    $('autoBtn').textContent = M.auto ? 'Авто: вкл' : 'Авто: выкл';
    $('autoBtn').setAttribute('aria-pressed', String(M.auto));
    $('speedBtn').textContent = `×${M.speed}`;
    $('speedBtn').setAttribute('aria-label', `Скорость ×${M.speed}`);
    $('soundBtn').setAttribute('aria-pressed', String(M.sound));
    $('soundBtn').setAttribute('aria-label', M.sound ? 'Звук включён' : 'Звук выключен');
    document.querySelectorAll('.focus button[data-focus]').forEach((b) => {
      b.setAttribute('aria-checked', String(b.dataset.focus === s.focus));
      const im = b.querySelector('img'), src = icon(b.dataset.focus);
      if (im.getAttribute('src') !== src) im.src = src;
    });
    const cb = $('chargeBtn'), ready = C.canCharge(s);
    $('chargeVal').textContent = `${s.charge}/${C.chargeMax(s)}`;
    cb.style.setProperty('--c', Math.round(s.charge / C.chargeMax(s) * 100) + '%');
    cb.disabled = !ready;
    cb.classList.toggle('ready', ready);
    cb.setAttribute('aria-label', ready ? 'Свой месяц готов: выбрать символ' : `Свой месяц: заряд ${s.charge} из ${C.chargeMax(s)}, копится в пустые месяцы`);
    cb.title = cb.getAttribute('aria-label');
    /* в конце жизни входа в магазин нет: кнопка прячется без сдвига соседей */
    $('storeBtn').style.visibility = s.status === 'playing' ? '' : 'hidden';
    $('storeBtn').disabled = s.status !== 'playing';
    document.querySelector('.slot').classList.toggle('four', s.reels4);
    document.querySelector('.slot').classList.toggle('has-mult', s.up.mult > 0);

    renderAutoBar();
    /* спин мог закончиться уже под открытым меню: сводка в нём не должна отставать */
    if (menuOpen) renderMenu();
    renderForecast();
    renderShop();
    renderDeck();
    renderOdds();
    renderGoals();
    renderLog();
    drawScene(prev === 'first');
  }

  const TABS = ['shop', 'deck', 'log', 'goals'];
  function showTab(name) {
    M.tab = name;
    TABS.forEach((t) => {
      $('tab-' + t).hidden = t !== name;
      $('tabBtn-' + t).setAttribute('aria-selected', String(t === name));
    });
    if (name === 'shop') document.querySelectorAll('#shop li h3').forEach(fitTitle);
  }

  /* ---------- Окна ---------- */
  /* Окно может открыться под пальцем или под пробелом: первые мгновения нажатия не считаются */
  const GUARD = 350;
  let openedAt = 0;
  let modalAction = null;
  let modalAlt = null, altKeeps = false;
  function openModal(o) {
    hideRecap();
    modalOpen = true;
    clearTimeout(timer);
    $('modalArt').innerHTML = (o.art || []).map((k) => `<img src="${ICON[k]}" alt="">`).join('');
    $('modalTitle').textContent = o.title;
    $('modalBody').innerHTML = o.body;
    $('modalBtn').textContent = o.btn;
    modalAction = o.action;
    modalAlt = o.altAction || null; altKeeps = !!o.altKeeps;
    $('modalAlt').hidden = !o.alt;
    $('modalAlt').textContent = o.alt || '';
    $('overlay').hidden = false;
    openedAt = Date.now();
    $('modalBox').focus();
  }
  function hideModal() { $('overlay').hidden = true; modalOpen = false; modalAction = null; modalAlt = null; }
  function closeModal(alt) {
    if (!modalOpen || adOpen || Date.now() - openedAt < GUARD) return;
    const fn = alt === true ? modalAlt : modalAction;
    if (alt === true && altKeeps) { if (fn) fn(); return; }
    hideModal();
    if (fn) fn();
  }
  /* Начало жизни: сначала выбор старта (если куплены сценарии), потом черта. true — окно открыто */
  function openStart() {
    if (S.scOptions) openSc(); else if (S.traitOptions) openTrait(); else return false;
    return true;
  }
  const resume = () => { if (menuOpen) return; if (openStart()) return; if (S.fork) openFork(); else schedule(); };

  function showHelp() {
    const row = (icon, text) => `<li><img src="${ICON[icon]}" alt=""><span>${text}</span></li>`;
    openModal({
      art: [],
      title: 'Как играть',
      body: '<ul class="how">'
        + row('hourglass', 'Цель: накопить $1 000 000 до 65 лет. Каждый спин это месяц жизни, приходит зарплата.')
        + row('work', 'Два или три одинаковых символа дают событие: премию, навык, здоровье, связи или счета.')
        + row('study', 'Фокус над барабанами удваивает карты нужного символа. Менять его можно когда угодно.')
        + row('coin', 'На барабанах крутится твоя колода. Карты можно докупать и убирать на вкладке «Колода», а инвестиции кладут в неё Монеты.')
        + row('chance', 'Пара кубиков открывает развилку: слот ждёт, решение за тобой.')
        + row('star', 'Пустые месяцы заряжают звезду рядом с фокусом. Полная звезда даёт выбрать символ, и он выпадет тройкой.')
        + row('asset', 'Три разных символа могут собрать бонусный сет. Сеты и все шансы есть на вкладке «Колода».')
        + '</ul>',
      btn: M.seenHelp ? 'Понятно' : 'Начать',
      action: () => { M.seenHelp = true; save(); resume(); },
    });
  }

  /* Первый миллион: жизнь продолжается, выбор за игроком */
  function maybeMillion() {
    if (menuOpen || storeOpen || S.status !== 'playing' || S.wonAt == null || S.asked) return false;
    S.asked = true;
    save();
    const at = C.START_AGE + Math.floor(S.wonAt / C.YEAR);
    sfx.big();
    confetti(70, true);
    openModal({
      art: ['coin', 'coin', 'coin'],
      title: 'Первый миллион!',
      body: `<p>Тебе ${years(at)}, цель взята. За миллион в конце жизни будет 2 опыта.</p><p>Можно выйти на пенсию сейчас. А можно играть до 65: за ${short(C.WEALTH[0])}, ${short(C.WEALTH[1])} и ${short(C.WEALTH[2])} дают ещё по 1 опыта. Выйти на пенсию можно в любой момент на вкладке «Цели».</p>`,
      btn: 'Играть дальше до 65',
      action: resume,
      alt: 'Выйти на пенсию',
      altAction: retireNow,
    });
    if (!Toon.off && !document.hidden) Toon.arrive($('modalBox'), { say: 'МИЛЛИОН!' });
    return true;
  }
  function retireNow() {
    if (!C.retire(S)) return;
    render(); save();
    endLife();
  }

  function endLife() {
    if (menuOpen || storeOpen) return;
    clearTimeout(timer);
    forkOpen = false;
    $('forkLay').hidden = true;
    stopAd();
    chargeOpen = false; wantCharge = false;
    $('chargeLay').hidden = true;
    /* опыт и цели начисляются один раз, в момент конца жизни */
    if (!S.paid) {
      const fresh = C.goalsMet(S).filter((id) => !M.goals.includes(id));
      S.paid = { pts: C.lifePoints(S) + fresh.length, goals: fresh, record: S.wonAt != null && (M.best == null || S.wonAt < M.best), prev: M.best };
      M.pts += S.paid.pts;
      M.goals = M.goals.concat(fresh);
      if (S.paid.record) M.best = S.wonAt;
      goalsKey = '';
      render();
      save();
    }
    const paid = S.paid, won = S.wonAt != null;
    const goalsHtml = paid.goals.length
      ? `<p><b>Новые цели, +1 опыта за каждую:</b></p><ul class="goals in-modal">${paid.goals.map((id) => `<li class="done"><i></i><span>${esc(C.GOALS.find((g) => g.id === id).name)}</span></li>`).join('')}</ul>`
      : '';
    const bonus = `Опыт за эту жизнь: +${paid.pts}. Всего на счету: ${M.pts}. Потрать его на наследие: оно действует со следующей жизни.`;
    const facts = (rows) => '<dl class="facts">' + rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('') + '</dl>';
    const at = (m) => C.START_AGE + Math.floor(m / C.YEAR);
    const common = [['Должность', C.JOBS[S.job].name], ['Жильё', C.HOMES[S.home].name]].concat(S.trait ? [['Черта', C.TRAITS[S.trait].name]] : [], [['На счету', money(S.money)]]);
    const toPerks = { alt: 'Потратить опыт', altAction: () => { showTab('goals'); save(); } };
    const ch = C.chronicle(S);
    const story = `<div class="chron" data-ep="${M.look.epitaph}"><blockquote class="epitaph">${esc(ch.epitaph)}</blockquote>`
      + (ch.lines.length ? `<ol class="story">${ch.lines.map((l) => `<li class="${l.tone}"><b>${years(l.age)}</b><span>${esc(l.text)}</span></li>`).join('')}</ol>` : '') + '</div>';
    if (won) {
      sfx.big();
      confetti(70, true);
      openModal(Object.assign({
        art: ['coin', 'coin', 'coin'],
        title: `Миллион в ${years(at(S.wonAt))}`,
        body: `<p>Жизнь закончена в ${years(C.age(S))}.</p>` + story + facts(common.concat([
          ['Рекорд', paid.record ? (paid.prev == null ? 'первый миллион' : 'новый, прошлый был в ' + years(at(paid.prev))) : 'в ' + years(at(M.best))],
        ])) + goalsHtml + `<p>${bonus}</p>`,
        btn: 'Начать новую жизнь',
        action: newLife,
      }, toPerks));
    } else {
      openModal(Object.assign({
        art: ['hourglass'],
        title: '65 лет. Время вышло',
        body: `<p>На счету ${money(S.money)}. До миллиона не хватило ${money(C.GOAL - S.money)}.</p>` + story + facts(common.slice(0, -1)) + goalsHtml + `<p>${bonus}</p>`,
        btn: 'Начать новую жизнь',
        action: newLife,
      }, toPerks));
    }
  }

  function newLife() {
    if (S.status === 'playing') return;
    S = C.newState(M.perks, S.life + 1, null, C.ownedScenarios(M.owned));
    M.log = [];
    oddsKey = ''; goalsKey = '';
    clearHits();
    shownMoney = S.money;
    setMsg(`Жизнь ${S.life}. Снова 18 лет` + (S.money ? ` и ${money(S.money)} от семьи.` : ' и ноль на счету.'), null, 'plain');
    showTab('shop');
    render();
    save();
    if (!openStart()) schedule(600);
  }

  /* ---------- Старт жизни: стандартный или купленный сценарий (полка «Новые жизни») ---------- */
  const SC_ICON = { base: 'star', loan: 'study', late: 'work', flat: 'home' };
  function openSc() {
    if (!S.scOptions || menuOpen || storeOpen) return;
    scOpen = true;
    clearTimeout(timer);
    $('scIcon').src = ICON.home;
    $('scKind').textContent = `Жизнь ${S.life}: с чего начать`;
    $('scOpts').innerHTML = S.scOptions.map((id) => {
      const sc = C.SCENARIOS[id];
      const name = sc ? sc.name : 'Обычный старт';
      const note = sc ? sc.note : `18 лет и ${S.money ? money(S.money) + ' от семьи' : 'ноль на счету'}`;
      return `<button class="opt" type="button" data-sc="${id}"><img src="${ICON[SC_ICON[id] || 'star']}" alt=""><b>${esc(name)}</b><span>${esc(note)}</span></button>`;
    }).join('');
    $('scLay').hidden = false;
    openedAt = Date.now();
    $('scBox').focus();
  }
  function chooseSc(id) {
    if (!scOpen || Date.now() - openedAt < GUARD) return;
    if (!C.pickScenario(S, id)) return;
    scOpen = false;
    $('scLay').hidden = true;
    sfx.fork();
    const sc = C.SCENARIOS[id];
    if (sc) { pushLog(sc.intro, null, 'plain'); setMsg(sc.intro, null, 'plain'); }
    shownMoney = S.money;
    render();
    save();
    if (S.traitOptions) openTrait(); else schedule(600);
  }
  $('scOpts').addEventListener('click', (e) => { const b = e.target.closest('[data-sc]'); if (b) chooseSc(b.dataset.sc); });

  /* ---------- Черта: одна из трёх на старте жизни ---------- */
  function openTrait() {
    if (!S.traitOptions || menuOpen || storeOpen) return;
    traitOpen = true;
    clearTimeout(timer);
    $('traitIcon').src = ICON.star;
    $('traitKind').textContent = `Жизнь ${S.life}: новая попытка`;
    renderTraits();
    $('traitLay').hidden = false;
    openedAt = Date.now();
    $('traitBox').focus();
  }
  function renderTraits() {
    $('traitOpts').innerHTML = S.traitOptions.map((id) =>
      `<button class="opt" type="button" data-trait="${id}"><img src="${ICON[TRAIT_ICON[id]]}" alt=""><b>${esc(C.TRAITS[id].name)}</b><span>${esc(C.TRAITS[id].note)}</span></button>`).join('');
    /* «Четвёртая черта»: раз за жизнь; после неё или когда показывать нечего, кнопки нет */
    const more = $('traitMore');
    more.hidden = S.trait4 || !C.TRAIT_IDS.some((id) => !S.traitOptions.includes(id));
    more.disabled = !C.traitMore(S);
    more.firstElementChild.textContent = ownsNoAds() ? 'Без рекламы' : 'За рекламу';
    more.lastElementChild.textContent = more.disabled ? 'Лимит бонусов на эту жизнь исчерпан' : 'Ещё один вариант из тех же черт. Один раз за жизнь';
  }
  function moreTrait() {
    if (!traitOpen || adOpen || !C.traitMore(S) || Date.now() - openedAt < GUARD) return;
    withAd(() => {
      if (!traitOpen || !C.extraTrait(S)) return;
      renderTraits();
      openedAt = Date.now();
      save();
      $('traitBox').focus();
    });
  }
  function chooseTrait(id) {
    if (!traitOpen || Date.now() - openedAt < GUARD) return;
    if (!C.pickTrait(S, id)) return;
    traitOpen = false;
    $('traitLay').hidden = true;
    sfx.fork();
    pushLog(`Черта этой жизни: ${C.TRAITS[id].name}`, null, 'star');
    setMsg(`Черта: ${C.TRAITS[id].name}. ${C.TRAITS[id].note}.`, null, 'plain');
    render();
    save();
    schedule(600);
  }

  /* Пока вкладка закрыта или скрыта, жизнь идёт: месяц за минуту, не больше года за раз */
  function catchUp(ms) {
    if (!M.auto || S.status !== 'playing' || S.fork || S.traitOptions || S.scOptions) return false;
    const n = Math.min(C.YEAR, Math.floor(ms / 60000));
    if (n < 1) return false;
    const before = S.money;
    let done = 0;
    while (done < n && S.status === 'playing') { C.spin(S, Math.random, { auto: true }); done++; }
    render();
    save();
    if (S.status !== 'playing') { endLife(); return true; }
    const got = S.money - before;
    openModal(Object.assign({
      art: ['hourglass'],
      title: 'Пока тебя не было',
      body: `<p>Слот крутился сам. Прошло: ${monthsTxt(done)}.</p><p>Баланс изменился на ${signed(got)}. Тебе ${years(C.age(S))}.</p>`,
      btn: 'Продолжить',
      action: () => { if (!maybeMillion()) schedule(); },
    }, got > 0 ? {
      alt: ownsNoAds() ? `Удвоить: ещё ${signed(got)}` : `Удвоить за рекламу: ещё ${signed(got)}`,
      altKeeps: true,
      altAction: () => withAd(() => {
        S.money += got; S.earned += got;
        if (C.worth(S) > S.peak) S.peak = C.worth(S);
        C.check(S);
        hideModal();
        pushLog('Удвоил доход за время отсутствия', got, 'good');
        floatLabel(signed(got), ''); coinFly(7);
        render(); save();
        if (!maybeMillion()) schedule(300);
      }),
    } : {}));
    return true;
  }

  /* ---------- Управление ---------- */
  $('spinBtn').addEventListener('click', manualSpin);
  Toon.squash($('spinBtn'));
  $('autoBtn').addEventListener('click', () => {
    M.auto = !M.auto;
    render(); save();
    if (M.auto) schedule(); else clearTimeout(timer);
  });
  $('speedBtn').addEventListener('click', () => {
    const list = speeds();
    M.speed = list[(list.indexOf(M.speed) + 1) % list.length];
    render(); save();
    if (phase !== 'spinning') schedule();
  });
  $('soundBtn').addEventListener('click', () => {
    M.sound = !M.sound;
    render(); save();
    if (M.sound) sfx.good();
  });
  $('helpBtn').addEventListener('click', () => { if (!menuOpen && !storeOpen && !modalOpen && !forkOpen && !chargeOpen && !traitOpen && !scOpen) showHelp(); });
  document.querySelector('.focus').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-focus]');
    if (b) setFocus(b.dataset.focus);
  });
  document.querySelector('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) { showTab(b.id.replace('tabBtn-', '')); save(); }
  });
  $('shop').addEventListener('click', (e) => {
    const b = e.target.closest('li button');
    if (!b || b.disabled) return;
    const li = b.closest('li');
    buy(li.dataset.kind.replace('up-', 'up:').replace('spend-', 'spend:'), li);
  });
  $('deck').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const li = b.closest('li'), sym = li.dataset.kind;
    buy((b.classList.contains('max-btn') || sym === 'bill' ? 'cut:' : 'add:') + sym, li);
  });
  $('traitOpts').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) chooseTrait(b.dataset.trait); });
  $('traitMore').addEventListener('click', moreTrait);
  $('modalBtn').addEventListener('click', () => closeModal(false));
  $('modalAlt').addEventListener('click', () => closeModal(true));
  $('nextBtn').addEventListener('click', () => { if (S.status !== 'playing' && !modalOpen) newLife(); });
  $('retireBtn').addEventListener('click', () => { if (!modalOpen && !forkOpen && !adOpen) retireNow(); });
  $('perks').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && !b.disabled) buyPerk(b.closest('li').dataset.kind.replace('perk-', ''), b.closest('li'));
  });
  $('chargeBtn').addEventListener('click', askCharge);
  $('chargeLater').addEventListener('click', () => closeCharge(null));
  $('chargeOpts').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) closeCharge(b.dataset.sym); });
  $('forkG').addEventListener('click', () => chooseFork('gold'));
  $('adBack').addEventListener('click', closeAd);
  $('forkA').addEventListener('click', () => chooseFork(0));
  $('forkB').addEventListener('click', () => chooseFork(1));

  function resetAll() {
    clearTimeout(timer);
    anims.slice().forEach((a) => a.cancel());
    anims = []; phase = 'idle'; pending = null; pendingCharged = null; wantCharge = false; chargeOpen = false; traitOpen = false; scOpen = false;
    $('chargeLay').hidden = true; $('traitLay').hidden = true; $('scLay').hidden = true; stopAd(); forkOpen = false; $('forkLay').hidden = true;
    store.clear();
    const keep = { sound: M.sound, seenHelp: true, auto: M.auto, speed: M.speed, owned: M.owned, look: M.look, autobuy: M.autobuy };
    S = C.newState(null, 1, null, C.ownedScenarios(M.owned));
    M = Object.assign(freshMeta(), keep);
    hideModal();
    oddsKey = ''; goalsKey = '';
    ['work', 'study', 'health', 'network'].forEach((sym, i) => setReel(i, sym));
    clearHits();
    shownMoney = 0; away = 0;
    setMsg('Новая игра. Тебе 18 лет и ноль на счету.', null, 'plain');
    showTab('shop');
    render(); save(); if (!openStart()) schedule(600);
  }
  /* Кнопка с подтверждением: первое нажатие спрашивает, второе в течение четырёх секунд делает */
  function twoStep(btn, idle, ask, run) {
    let armed = 0;
    btn.addEventListener('click', () => {
      if (Date.now() < armed) { armed = 0; btn.textContent = idle; run(); return; }
      armed = Date.now() + 4000;
      btn.textContent = ask;
      setTimeout(() => { if (armed && Date.now() >= armed) { armed = 0; btn.textContent = idle; } }, 4100);
    });
  }

  /* ---------- Окно «Автопокупки»: правила владельца, хранятся в метаданных между жизнями ---------- */
  const AUTO_RULES = [
    ['job', 'Повышение', 'Бесплатно, когда хватает навыка'],
    ['gym', 'Спортзал', '+20 здоровья, пока не 100'],
    ['home', 'Жильё', 'Следующий переезд'],
    ['asset', 'Инвестиции', 'Следующая по списку'],
    ['reel', 'Четвёртый барабан', 'Один раз за жизнь'],
    ['up:mult', 'Множитель', 'Следующий уровень'],
    ['up:star', 'Быстрая звезда', 'Следующий уровень'],
    ['up:insure', 'Страховка', 'Следующий уровень'],
    ['up:coach', 'Тренер', 'Один уровень'],
    ['up:mint', 'Монетный двор', 'Один уровень'],
    ['up:sick', 'Больничный', 'Один уровень'],
    ['up:club', 'Клуб', 'Следующий уровень'],
    ['up:ref', 'Рекомендации', 'Один уровень'],
    ['biz', 'Своё дело', 'Следующая ступень'],
  ];
  const ruleOn = (k) => (k === 'job' ? M.autobuy.job : M.autobuy.kinds[k]);
  const ruleCount = () => AUTO_RULES.filter(([k]) => ruleOn(k)).length;
  function renderAutoBar() {
    const bar = $('autoBar'), has = ownsAuto();
    if (bar.hidden === has) bar.hidden = !has;
    if (!has) return;
    const a = M.autobuy, n = ruleCount();
    $('autoToggle').setAttribute('aria-checked', String(a.on));
    const sum = !a.on ? 'выключены' : !n ? 'ни одного правила' : S.sale ? 'ждут, пока ты потратишь скидку' : `${n} ${plural(n, 'правило', 'правила', 'правил')} · запас ×${a.reserve}`;
    if ($('autoSum').textContent !== sum) $('autoSum').textContent = sum;
  }
  function renderAuto() {
    const a = M.autobuy;
    $('autoMain').setAttribute('aria-checked', String(a.on));
    $('autoMain').firstElementChild.nextElementSibling.textContent = a.on ? 'Автопокупки включены' : 'Автопокупки выключены';
    $('autoRes').querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(+b.dataset.res === a.reserve)));
    $('autoList').querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(ruleOn(b.dataset.rule))));
    $('autoList').classList.toggle('auto-off', !a.on);
  }
  $('autoRes').insertAdjacentHTML('beforeend', C.AUTO_RESERVES.map((r) => `<button class="btn btn-small" type="button" role="radio" data-res="${r}">× ${r}</button>`).join(''));
  $('autoList').innerHTML = AUTO_RULES.map(([k, name, note]) => `<li><button class="auto-sw" type="button" role="switch" data-rule="${k}" aria-checked="false"><i aria-hidden="true"></i><b>${esc(name)}</b><span>${esc(note)}</span></button></li>`).join('');
  function openAuto() {
    if (!ownsAuto() || autoOpen || menuOpen || storeOpen || modalOpen || forkOpen || chargeOpen || traitOpen || scOpen || adOpen) return;
    autoOpen = true;
    clearTimeout(timer);
    if (phase === 'spinning') anims.slice().forEach((a) => a.finish());
    renderAuto();
    $('autoLay').hidden = false;
    $('autoBox').focus();
  }
  function closeAuto() {
    if (!autoOpen) return;
    autoOpen = false;
    $('autoLay').hidden = true;
    save();
    /* время во вкладке-невидимке, пока окно было открыто, засчитывается после закрытия */
    const gone = away;
    away = 0;
    if (menuOpen) return;
    if (openStart()) return; if (S.fork) openFork(); else if (!catchUp(gone)) schedule();
  }
  function setAuto(patch) {
    M.autobuy = C.normAuto(Object.assign({}, M.autobuy, patch));
    if (autoOpen) renderAuto();
    renderAutoBar();
    save();
  }
  $('autoToggle').addEventListener('click', () => { if (ownsAuto()) setAuto({ on: !M.autobuy.on }); });
  $('autoEdit').addEventListener('click', openAuto);
  $('autoClose').addEventListener('click', closeAuto);
  $('autoLay').addEventListener('click', (e) => { if (e.target === $('autoLay')) closeAuto(); });
  $('autoMain').addEventListener('click', () => setAuto({ on: !M.autobuy.on }));
  $('autoRes').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setAuto({ reserve: +b.dataset.res }); });
  $('autoList').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const k = b.dataset.rule;
    if (k === 'job') setAuto({ job: !M.autobuy.job }); else setAuto({ kinds: Object.assign({}, M.autobuy.kinds, { [k]: !M.autobuy.kinds[k] }) });
  });

  /* ---------- Главное меню ---------- */
  let hasSave = false;
  function renderMenu() {
    const has = hasSave || entered;
    $('menuPlay').textContent = has ? 'Продолжить' : 'Новая игра';
    $('menuNew').hidden = !has;
    $('menuSave').textContent = has
      ? `Жизнь ${S.life} · ${S.status === 'playing' ? years(C.age(S)) : 'жизнь окончена'} · ${money(S.money)}`
      : 'Сохранения пока нет: начни первую жизнь.';
    const lived = S.life - 1 + (S.status !== 'playing' ? 1 : 0);
    $('menuStats').textContent = has
      ? `Прожито жизней: ${lived}. ` + (M.best != null ? `Лучший миллион: в ${years(C.START_AGE + Math.floor(M.best / C.YEAR))}. ` : '') + `Целей: ${M.goals.length} из ${C.GOALS.length}. Опыт: ${M.pts}.`
      : '';
    $('menuSound').textContent = M.sound ? 'Звук: вкл' : 'Звук: выкл';
    $('menuSound').setAttribute('aria-pressed', String(M.sound));
    $('menuAuto').textContent = M.auto ? 'Авто: вкл' : 'Авто: выкл';
    $('menuAuto').setAttribute('aria-pressed', String(M.auto));
    $('menuSpeed').textContent = `Скорость ×${M.speed}`;
    $('menuThanks').hidden = !M.owned.includes('thanks');
  }
  function showMenu() {
    menuOpen = true;
    clearTimeout(timer);
    renderMenu();
    $('menuLay').hidden = false;
    $('menuBox').focus();
  }
  function openMenu() {
    if (menuOpen || storeOpen || modalOpen || forkOpen || chargeOpen || traitOpen || scOpen || adOpen) return;
    if (phase === 'spinning') anims.slice().forEach((a) => a.finish());
    save();
    showMenu();
  }
  /* Вход в игру из меню: продолжает ровно с того места, где жизнь остановилась */
  function enterGame() {
    if (modalOpen) return;
    const entered0 = entered;
    menuOpen = false; entered = true;
    $('menuLay').hidden = true;
    pulse(document.querySelector('.app'), 'enter');
    /* первая жизнь ещё не начата (сохранения нет): сценарии, купленные в магазине меню, предлагаются сразу */
    if (!entered0 && !hasSave && S.life === 1 && S.month === 0 && !S.scOptions && C.ownedScenarios(M.owned).length) S = C.newState(null, 1, null, C.ownedScenarios(M.owned));
    const gone = away;
    away = 0;
    save();
    if (S.status !== 'playing') endLife();
    else if (!M.seenHelp) showHelp();
    else if (openStart()) { /* выбор старта или черты */ }
    else if (maybeMillion()) { /* окно первого миллиона */ }
    else if (S.fork) openFork();
    else if (!catchUp(gone)) schedule(600);
  }
  $('menuCoins').innerHTML = `<img src="${ICON.coin}" alt="">`.repeat(3);
  $('menuBtn').addEventListener('click', openMenu);
  $('menuPlay').addEventListener('click', enterGame);
  twoStep($('menuNew'), 'Новая игра', 'Стереть всё и начать заново? Нажми ещё раз', () => { if (modalOpen) return; resetAll(); enterGame(); });
  $('menuHelp').addEventListener('click', () => { if (!modalOpen) showHelp(); });
  $('menuSound').addEventListener('click', () => { $('soundBtn').click(); renderMenu(); });
  $('menuAuto').addEventListener('click', () => { $('autoBtn').click(); renderMenu(); });
  $('menuSpeed').addEventListener('click', () => { $('speedBtn').click(); renderMenu(); });

  /* ---------- Оплата: тонкий переходник к площадке ----------
     Контракт (его же описывает docs/DESIGN.md, раздел «Магазин»):
     Pay.price(id)  → строка цены для показа на кнопке («тест» в заглушке, «149 ₽» у площадки).
     Pay.buy(id)    → Promise<'bought' | 'cancelled' | 'error'>. Записывает купленное игра, не переходник.
     Pay.restore()  → Promise<string[]>: id разовых товаров, купленных на этом аккаунте; ошибка связи — reject.
     Настоящая оплата (Telegram, App Store, Google Play) меняет только внутренности этого объекта.
     Сейчас внутри заглушка: окно «Тестовая покупка. Деньги не списываются».
     Для тестов: window.z2m.pay = 'bought' | 'cancelled' | 'error' отвечает сразу без окна,
     window.z2m.payRestore = [id, …] — что «вернёт» восстановление. */
  let payOpen = false;
  const Pay = (() => {
    let done = null;
    function finish(r) {
      if (!done) return;
      const fn = done;
      done = null; payOpen = false;
      $('payLay').hidden = true;
      $('storeBox').focus();
      fn(r);
    }
    $('payOk').addEventListener('click', () => finish('bought'));
    $('payCancel').addEventListener('click', () => finish('cancelled'));
    return {
      price: () => 'тест',
      buy(id) {
        const auto = window.z2m && window.z2m.pay;
        if (auto) return Promise.resolve(auto);
        if (done || !C.STORE[id]) return Promise.resolve('error');
        return new Promise((res) => {
          done = res; payOpen = true;
          $('payTitle').textContent = C.STORE[id].name;
          $('payText').textContent = C.STORE[id].note + '.';
          $('payPrice').textContent = Pay.price(id);
          $('payLay').hidden = false;
          $('payBox').focus();
        });
      },
      restore() {
        const list = window.z2m && Array.isArray(window.z2m.payRestore) ? window.z2m.payRestore.slice() : [];
        return Promise.resolve(list);
      },
    };
  })();

  /* ---------- Магазин: окно поверх игры и меню ---------- */
  function applyTheme() {
    M.look = C.normLook(M.look, M.owned);
    const root = document.documentElement;
    if (M.look.theme === C.LOOK_BASE) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', M.look.theme);
    const tc = document.querySelector('meta[name="theme-color"]');
    if (tc) tc.setAttribute('content', getComputedStyle(root).getPropertyValue('--blue').trim() || '#2B45D4');
  }
  let storeFrom = 'menu';
  const storeNote = (t) => { $('storeNote').textContent = t || ''; };
  /* группы полки «Внешний вид», которые игрок раскрыл: держим раскрытыми между перерисовками */
  const storeOpenGroups = new Set();
  function pickBtn(slot, value) {
    const on = M.look[slot] === value;
    return `<button class="btn btn-buy" type="button" data-pick="${slot}:${value}"${on ? ' disabled' : ''}><b>${on ? 'Выбрано' : 'Выбрать'}</b></button>`;
  }
  /* Предпросмотр варианта тем же рисунком и тем же CSS, что в игре: тема — её цвета, герой и дом — нынешние
     должность, возраст, здоровье и жильё, эпитафия — те же классы, что в окне конца жизни */
  function lookPreview(slot, value) {
    if (slot === 'theme') return `<span class="pv pv-theme" data-theme="${value}" aria-hidden="true"><i></i><i></i><i></i></span>`;
    if (slot === 'hero') return `<svg class="pv pv-hero" viewBox="-30 -92 60 96" aria-hidden="true">${Art.person({ job: S.job, age: C.age(S), health: S.health, look: value })}</svg>`;
    if (slot === 'home') return `<svg class="pv pv-home" viewBox="0 0 250 172" aria-hidden="true"><rect width="250" height="172" fill="#BFE6FF"/><rect y="146" width="250" height="26" fill="#8FD66B"/>${Art.home(S.home, value)}</svg>`;
    return `<span class="pv pv-ep" aria-hidden="true"><span class="chron" data-ep="${value}"><span class="epitaph">Жил смело</span><span class="story"><i></i><i></i></span></span></span>`;
  }
  function storeRow(id, name, note, btn, pv) {
    return `<li data-item="${id}"${pv ? ' class="has-pv"' : ''}>${pv || ''}<div><b class="st-name">${esc(name)}</b><span class="st-note">${esc(note)}</span></div>${btn}</li>`;
  }
  function itemBtn(id) {
    const it = C.STORE[id], has = M.owned.includes(id);
    return has && it.slot ? pickBtn(it.slot, it.value)
      : has ? '<button class="btn btn-buy" type="button" disabled><b>Куплено</b></button>'
        : `<button class="btn btn-buy" type="button" data-buy="${id}"><b>Купить</b><span>${esc(Pay.price(id))}</span></button>`;
  }
  function renderStore() {
    $('storeShelves').innerHTML = C.STORE_SHELVES.map((sh) => {
      const ids = C.STORE_IDS.filter((id) => C.STORE[id].shelf === sh.id);
      if (sh.id !== 'look') return `<section class="store-shelf"><h3>${esc(sh.name)}</h3><ul>${ids.map((id) => storeRow(id, C.STORE[id].name, C.STORE[id].note, itemBtn(id))).join('')}</ul></section>`;
      /* внешний вид: группа на каждый слот, в ней стандартный вариант и товары; группа сворачивается */
      const groups = C.LOOK_SLOTS.map((sl) => {
        const items = ids.filter((id) => C.STORE[id].slot === sl.id);
        const rows = [storeRow(sl.id + '-base', sl.base, sl.baseNote, pickBtn(sl.id, C.LOOK_BASE), lookPreview(sl.id, C.LOOK_BASE))]
          .concat(items.map((id) => storeRow(id, C.STORE[id].name, C.STORE[id].note, itemBtn(id), lookPreview(sl.id, C.STORE[id].value))));
        const cur = M.look[sl.id] === C.LOOK_BASE ? sl.base : C.STORE[items.find((id) => C.STORE[id].value === M.look[sl.id])].name;
        return `<details class="store-group" data-group="${sl.id}"${storeOpenGroups.has(sl.id) ? ' open' : ''}><summary><b>${esc(sl.name)}</b><span>Выбрано: ${esc(cur)}</span></summary><ul>${rows.join('')}</ul></details>`;
      });
      return `<section class="store-shelf"><h3>${esc(sh.name)}</h3><div class="store-groups">${groups.join('')}</div></section>`;
    }).join('');
  }
  function openStore() {
    if (storeOpen || modalOpen || forkOpen || chargeOpen || traitOpen || scOpen || adOpen) return;
    if (!menuOpen && S.status !== 'playing') return;
    storeFrom = menuOpen ? 'menu' : 'game';
    clearTimeout(timer);
    if (phase === 'spinning') anims.slice().forEach((a) => a.finish());
    storeOpen = true;
    storeNote('');
    renderStore();
    $('storeLay').hidden = false;
    $('storeBox').focus();
  }
  function closeStore() {
    if (!storeOpen || payOpen) return;
    storeOpen = false;
    $('storeLay').hidden = true;
    save();
    if (storeFrom === 'menu') { renderMenu(); $('menuBox').focus(); return; }
    if (S.status !== 'playing') { endLife(); return; }
    if (maybeMillion()) return;
    const gone = away;
    away = 0;
    if (openStart()) return; if (S.fork) openFork(); else if (!catchUp(gone)) schedule(300);
  }
  function storeBuy(id) {
    if (payOpen || !C.STORE[id] || M.owned.includes(id)) return;
    storeNote('');
    Pay.buy(id).then((res) => {
      if (res === 'bought') {
        M.owned = C.normOwned(M.owned.concat(id));
        storeNote(`Куплено: ${C.STORE[id].name}`);
        render(); save();
      } else if (res === 'error') storeNote('Покупка не прошла. Деньги не списаны');
      if (storeOpen) renderStore();
    }, () => { storeNote('Покупка не прошла. Деньги не списаны'); });
  }
  /* выбор варианта: применяется сразу, сцена перерисовывается без перезагрузки */
  function storePick(slot, value) {
    if (!C.LOOK_SLOT_IDS.includes(slot) || !C.ownsLook(M.owned, slot, value)) return;
    M.look = Object.assign({}, M.look, { [slot]: value });
    applyTheme();
    render();
    save();
    renderStore();
  }
  function storeRestore() {
    if (payOpen) return;
    Pay.restore().then((list) => {
      const add = C.normOwned(list).filter((id) => C.STORE[id].once && !M.owned.includes(id));
      M.owned = C.normOwned(M.owned.concat(add));
      storeNote(add.length ? `Восстановлено: ${add.map((id) => C.STORE[id].name).join(', ')}` : 'Новых покупок не найдено');
      render(); save();
      if (storeOpen) renderStore();
    }, () => { storeNote('Не удалось связаться с магазином. Попробуй позже'); });
  }
  $('storeBtn').addEventListener('click', openStore);
  $('menuStore').addEventListener('click', () => { if (!modalOpen) openStore(); });
  $('storeClose').addEventListener('click', closeStore);
  $('storeLay').addEventListener('click', (e) => { if (e.target === $('storeLay')) closeStore(); });
  $('storeRestore').addEventListener('click', storeRestore);
  $('storeShelves').addEventListener('toggle', (e) => {
    const g = e.target.dataset && e.target.dataset.group;
    if (g) { if (e.target.open) storeOpenGroups.add(g); else storeOpenGroups.delete(g); }
  }, true);
  $('storeShelves').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.buy) storeBuy(b.dataset.buy); else if (b.dataset.pick) storePick(...b.dataset.pick.split(':'));
  });

  /* ---------- Загрузка: ждём шрифты и картинки, полоска показывает настоящую долю готового ---------- */
  function boot() {
    const t0 = Date.now(), fill = $('bootFill');
    const srcs = Array.from(new Set(Object.values(ICON).concat(...Object.values(ICONL))));
    const total = srcs.length + 1;
    let ready = 0, shown = false;
    const tick = () => { ready += 1; fill.style.width = Math.round(ready / total * 100) + '%'; };
    const finish = () => {
      if (shown) return;
      shown = true;
      $('boot').hidden = true;
      showMenu();
    };
    const jobs = srcs.map((src) => {
      const im = new Image();
      im.src = src;
      const loaded = im.decode ? im.decode() : new Promise((res) => { im.onload = im.onerror = res; });
      return Promise.resolve(loaded).catch(() => {}).then(tick);
    });
    jobs.push(Promise.resolve(document.fonts && document.fonts.ready).catch(() => {}).then(tick));
    /* экран не мелькает: держим его не меньше полусекунды; если что-то зависло, через четыре секунды пускаем в игру */
    Promise.all(jobs).then(() => setTimeout(finish, Math.max(0, 500 - (Date.now() - t0))));
    setTimeout(finish, 4000);
  }

  /* Крупный системный шрифт (Android: textZoom) не знает ширины экрана: проверяем, влезли ли подписи, и только тогда
     берём короткие слова в чипах, ужимаем фокус, кнопки слота и вкладки (классы по шагам). Высота рядов не меняется */
  function over(e) { return e.scrollWidth > e.clientWidth + 0.5; }
  function steps(box, list, cut) { box.classList.remove(...list); for (const c of list) { if (!cut()) break; box.classList.add(c); } }
  function fitLabels() {
    const probe = document.createElement('i');
    probe.style.cssText = 'position:absolute;visibility:hidden;font-size:100px';
    document.body.append(probe);
    document.documentElement.style.setProperty('--tz', Math.max(1, parseFloat(getComputedStyle(probe).fontSize) / 100));
    probe.remove();
    const chips = document.querySelector('.chips'), focus = document.querySelector('.focus');
    steps(chips, ['short'], () => Array.from(chips.querySelectorAll('dt')).some(over));
    steps(focus, ['tight', 'tighter', 'tightest'], () => Array.from(focus.querySelectorAll('button span')).some(over));
    /* меряем по самой длинной подписи «Авто», чтобы класс не менялся от нажатия */
    const auto = $('autoBtn'), was = auto.textContent;
    auto.textContent = 'Авто: выкл';
    steps(document.querySelector('.slot'), ['tight', 'tighter'], () => over(document.querySelector('.ctrl')));
    auto.textContent = was;
    const tabs = document.querySelector('.tabs');
    steps(tabs, ['tight'], () => over(tabs));
    fitSkill();
    fitJob();
    document.querySelectorAll('#shop li h3').forEach(fitTitle);
  }
  /* крупный шрифт, должность не влезла в шапку: мельче название игры, затем оно только для чтения с экрана (CSS: .titlebar.tight/.tighter).
     Меряем по всем должностям, чтобы шапка не менялась при повышении; при обычном шрифте шапка как была. Не влезла и так — полное имя в подсказке */
  function fitJob() {
    const job = $('jobText'), was = job.textContent, tb = document.querySelector('.titlebar');
    if ((parseFloat(document.documentElement.style.getPropertyValue('--tz')) || 1) > 1) {
      steps(tb, ['tight', 'tighter'], () => C.JOBS.some((j) => { job.textContent = j.name; return over(job); }));
      job.textContent = was;
    } else tb.classList.remove('tight', 'tighter');
    job.title = over(job) ? was : '';
  }
  /* название покупки не влезло: две строки названия и одна описания (CSS: .shop li.two), не влезло и так — полное в подсказке
     (запас 2px: строка 1,2 шрифта округляется, scrollHeight бывает на пиксель больше).
     Скрытую вкладку не меряем: её строки подгонит showTab */
  function fitTitle(h) {
    if (!h.clientWidth) return;
    const li = h.closest('li');
    li.classList.remove('two');
    if (over(h)) li.classList.add('two');
    h.title = h.scrollHeight > h.clientHeight + 2 || over(h) ? h.textContent : '';
  }
  /* значение навыка «120/461» не влезло в чип: число и полоска до повышения (CSS: .chips dd.fit) */
  function fitSkill() { const e = $('stSkill'); e.classList.remove('fit'); e.classList.toggle('fit', over(e)); }
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => fitLabels());
    ro.observe(document.querySelector('.chips'));
    ro.observe(document.querySelector('.focus'));
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitLabels);

  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat) return;
    const tag = e.target.tagName;
    if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'A') return;
    e.preventDefault();
    manualSpin();
  });

  let hiddenAt = null;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      clearTimeout(timer);
      anims.slice().forEach((a) => a.finish());
      save();
    } else {
      const gone = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = null;
      if (menuOpen || storeOpen || autoOpen) { if (entered) away += gone; }
      else if (!modalOpen && !forkOpen && !chargeOpen && !traitOpen && !scOpen && !catchUp(gone)) schedule();
    }
  });
  window.addEventListener('pagehide', save);

  /* ---------- Системная «Назад» для Android-обёртки ----------
     Обёртка зовёт window.z2mBack() из OnBackPressedCallback (Capacitor: App.addListener('backButton', …)).
     true — страница обработала нажатие сама: закрыла верхнее окно, открыла меню или окно ждёт выбора;
     false — открыто меню (или идёт загрузка), обёртке пора свернуть приложение (moveTaskToBack).
     Закрывает только нажатием той же кнопки, что и игрок; в вебе «Назад» не перехватывается.
     Порядок — сверху вниз по слоям: оплата над магазином, магазин над рекламой, реклама над окнами.
     null — выбор обязателен, окно не закрывается. В обычном окне (#overlay) запасная кнопка нигде не
     означает отмену (пенсия, опыт, удвоение за рекламу), поэтому и оно не закрывается. */
  const BACK = [['payLay', 'payCancel'], ['storeLay', 'storeClose'], ['adLay', 'adBack'], ['autoLay', 'autoClose'],
    ['traitLay', null], ['scLay', null], ['chargeLay', 'chargeLater'], ['forkLay', null], ['overlay', null]];
  window.z2mBack = () => {
    for (const [lay, btn] of BACK) if (!$(lay).hidden) { if (btn) $(btn).click(); return true; }
    if (!$('menuLay').hidden || !$('boot').hidden) return false;
    $('menuBtn').click();
    return true;
  };

  /* ---------- Запуск ---------- */
  const saved = store.get();
  let returning = false;
  if (saved && saved.M && typeof saved.M === 'object') {
    M = Object.assign(freshMeta(), saved.M);
    if (!Array.isArray(M.log)) M.log = [];
    if (!TABS.includes(M.tab)) M.tab = 'shop';
    if (!Array.isArray(M.goals)) M.goals = [];
    if (typeof M.pts !== 'number' || !isFinite(M.pts) || M.pts < 0) M.pts = 0;
    M.pts = Math.floor(M.pts);
    if (typeof M.best !== 'number' || !isFinite(M.best) || M.best < 0) M.best = null;
    M.log = M.log.filter((e) => e && typeof e.text === 'string' && typeof e.a === 'number' && isFinite(e.a) && (e.delta == null || (typeof e.delta === 'number' && isFinite(e.delta)))).slice(0, 40);
    M.goals = Array.from(new Set(M.goals.filter((id) => C.GOALS.some((g) => g.id === id))));
    M.sound = M.sound === true; M.auto = M.auto !== false; M.seenHelp = M.seenHelp === true;
    M.perks = C.normPerks(M.perks);
    M.owned = C.normOwned(M.owned);
    if (!speeds().includes(M.speed)) M.speed = 1;
    M.autobuy = C.normAuto(M.autobuy);
    delete M.fold; /* разделы раньше сворачивались, теперь всегда открыты */
    M.look = C.normLook(saved.M.look, M.owned, M.theme); /* до слотов тема лежала в M.theme */
    delete M.theme;
  }
  applyTheme();
  /* опыт из прошлых версий был процентом к доходу: теперь это очки, которые можно потратить */
  const oldPts = saved && saved.S && saved.S.v < 6 && typeof saved.S.legacy === 'number' && isFinite(saved.S.legacy) ? Math.max(0, Math.round(saved.S.legacy)) : 0;
  if (saved && validState(C.migrate(saved.S))) {
    S = saved.S;
    /* в окне старта только купленные сценарии: чужой в сохранении не предлагается */
    if (S.scOptions) { const own = C.ownedScenarios(M.owned); S.scOptions = S.scOptions.filter((id) => id === C.SC_BASE || own.includes(id)); if (S.scOptions.length < 2) S.scOptions = null; }
    M.pts += oldPts;
    away = saved.t ? Date.now() - saved.t : 0;
    bootT = saved.t || Date.now();
    returning = true;
  } else M.log = [];
  shown.forEach((sym, i) => setReel(i, sym));
  shownMoney = S.money;
  showTab(M.tab);
  setMsg(returning ? `С возвращением. Тебе ${years(C.age(S))}.` : 'Слот крутит месяцы твоей жизни.', null, 'plain');
  render('first');
  setMoney(S.money);
  hasSave = returning;
  boot();

  /* Для тестов прототипа из консоли: z2m.skip(120) проматывает десять лет без покупок и развилок */
  window.z2m = {
    adMs: null,
    pay: null,
    payRestore: null,
    state: () => S,
    meta: () => JSON.parse(JSON.stringify(M)),
    refresh: () => { render(); save(); },
    spinning: () => phase === 'spinning',
    autoLast: () => lastAuto.map((b) => b.kind),
    autoStep: () => { autoStep(); render(); },
    skip(n) {
      for (let i = 0; i < n && S.status === 'playing'; i++) C.spin(S, Math.random, { auto: true });
      render(); save();
      if (S.status !== 'playing') endLife(); else maybeMillion();
    },
  };
})();
