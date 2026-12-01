/* Проходит целую жизнь (до 65 лет или конца игры) по кадру на месяц с покупками и ловит любые сдвиги элементов на всём пути.
   Порог: вертикальных сдвигов 0, иначе код выхода 1. Сдвиги до 3px в первые 500 мс после покупки 4-го барабана или множителя
   не считаются (ответ на нажатие игрока), но печатаются отдельно; больше 3px — в счёт как обычные. Горизонтальные печатаются по элементам, но порога у них нет:
   жизнь случайная, и их число зависит от её событий (ширина множителя ×N на поздних улучшениях, «Удачные годы»), а не от вёрстки. */
const chromium = require('playwright')[process.env.BROWSER || 'chromium']; // BROWSER=webkit|firefox
const path = require('path');
const file = 'file://' + path.resolve(process.argv[2]);
/* сдвиг до INPUT_PX включительно в первые INPUT_MS после нажатия игрока, которое раскрывает место в слоте, рывком не считается (см. opened ниже).
   Величина — по той оси, по которой сдвиг считается: |dy| у вертикального, |dx| у горизонтального, те же целые px, что в печати.
   Сдвиг больше INPUT_PX и в окне идёт в счёт как обычный */
const INPUT_MS = 500, INPUT_PX = 3;
(async () => {
  const browser = await chromium.launch();
  let grand = 0, vert = 0, goal = 0, wait = 0, skipped = 0;
  const skippedBy = {};
  const t0 = Date.now();
  for (const tab of (process.env.TAB ? [process.env.TAB] : ['shop', 'deck', 'goals'])) for (const [name, vp] of [['телефон 412×839', { width: 412, height: 839 }], ['телефон 360×640', { width: 360, height: 640 }], ['десктоп 1280×900', { width: 1280, height: 900 }]].filter((v) => !process.env.VP || v[0].includes(process.env.VP))) {
    const ctx = await browser.newContext({ viewport: vp });
    /* THEME=bill|dusk — купленная тема; LOOK=герой,дом,эпитафия (например street,nord,paper) — купленная косметика */
    /* COMFORT=1 — куплено «Удобство»: скорость ×8 и автопокупки всего, что есть в правилах, вместо ручных покупок */
    const COMFORT = !!process.env.COMFORT;
    /* SCENARIO=loan|late|flat — куплен сценарий старта («Новые жизни»), жизнь начинается с него */
    const SCN = process.env.SCENARIO || '';
    if (process.env.THEME || process.env.LOOK || COMFORT || SCN) await ctx.addInitScript(([t, lk, comfort, scn]) => {
      if (sessionStorage.getItem('z2m-theme')) return;
      sessionStorage.setItem('z2m-theme', '1');
      const [hero, home, epitaph] = (lk || 'base,base,base').split(',');
      const owned = [t && 'theme-' + t, hero !== 'base' && 'hero-' + hero, home !== 'base' && 'home-' + home, epitaph !== 'base' && 'epitaph-' + epitaph].filter(Boolean);
      const M = { owned, look: { theme: t || 'base', hero, home, epitaph } };
      if (comfort) Object.assign(M, { owned: owned.concat(['speed8', 'autobuy']), speed: 8, autobuy: { on: true, reserve: 3, job: true, kinds: { gym: true, home: true, asset: true, reel: true, 'up:mult': true, 'up:star': true, 'up:insure': true, 'up:coach': true, 'up:mint': true, 'up:sick': true } } });
      if (scn) M.owned = M.owned.concat(['sc-' + scn]);
      localStorage.setItem('zero-to-millionaire-v2', JSON.stringify({ M }));
    }, [process.env.THEME || '', process.env.LOOK || '', COMFORT, SCN]);
    const p = await ctx.newPage();
    const tl = Date.now();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(file);
    await p.waitForSelector('#menuPlay', { state: 'visible' });
    /* THEME=bill|dusk: та же жизнь в купленной теме магазина (тема меняет только цвета) */
    if (process.env.THEME && (await p.evaluate(() => document.documentElement.dataset.theme)) !== process.env.THEME) console.log('   ТЕМА НЕ ПРИМЕНИЛАСЬ: ' + process.env.THEME);
    if (process.env.LOOK && (await p.evaluate(() => { const L = window.z2m.meta().look; return [L.hero, L.home, L.epitaph].join(','); })) !== process.env.LOOK) console.log('   КОСМЕТИКА НЕ ПРИМЕНИЛАСЬ: ' + process.env.LOOK);
    await p.click('#menuPlay');
    await p.waitForTimeout(500);
    await p.click('#modalBtn');
    if (SCN) {
      await p.waitForTimeout(500); await p.click(`#scOpts [data-sc="${SCN}"]`); await p.waitForTimeout(300);
      if ((await p.evaluate(() => window.z2m.state().sc)) !== SCN) console.log('   СЦЕНАРИЙ НЕ ПРИМЕНИЛСЯ: ' + SCN);
    }
    await p.evaluate(() => document.getElementById('autoBtn').click());
    await p.click('#tabBtn-' + tab);
    await p.waitForTimeout(1500);
    if (COMFORT && ((await p.textContent('#speedBtn')) !== '×8' || !(await p.evaluate(() => window.z2m.meta().autobuy.on)))) console.log('   «УДОБСТВО» НЕ ПРИМЕНИЛОСЬ');
    const out = await p.evaluate(([tab, comfort, INPUT_MS]) => new Promise((done, fail) => {
      const shifts = [];
      /* Окно нажатия, как флаг hadRecentInput в Layout Instability API (el.click() из теста его не ставит, время пишем сами).
         Открывают его только нажатия покупки 4-го барабана и множителя: место под них раскрывается переходом 1,6 с,
         и в долгом кадре сразу после покупки барабаны съезжают ровно на порог API (3px). Окно от любого нажатия не годится:
         бот жмёт почти каждый кадр (работа, фокус, «Крутить»), и такое окно накрыло бы 98–100 % жизни — замер ослеп бы.
         Автопокупки (z2m.autoStep), спин и бонусы мимо интерфейса нажатием не считаются: их сдвиги идут в счёт всегда */
      const opened = [];
      const t0 = performance.now();
      const cover = () => { let c = 0, end = t0; for (const t of opened) { const a = Math.max(t, end), b = t + INPUT_MS; if (b > a) { c += b - a; end = b; } } return Math.round(1000 * c / (performance.now() - t0)) / 10; };
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) for (const s of e.sources || []) {
          const n = s.node && (s.node.nodeType === 1 ? s.node : s.node.parentElement);
          if (!n) continue;
          let label = n.id ? '#' + n.id : n.tagName.toLowerCase() + (typeof n.className === 'string' && n.className ? '.' + n.className.split(' ')[0] : '');
          if (!n.id && !n.className && n.parentElement) label = (n.parentElement.id ? '#' + n.parentElement.id : '.' + String(n.parentElement.className).split(' ')[0]) + ' › ' + label + ' «' + (n.textContent || '').slice(0, 14) + '»';
          const li = n.closest && n.closest('li[data-kind]');
          if (li) label = 'покупка ' + li.dataset.kind + ' › ' + label;
          /* вертикаль — по центру: тень подсветки барабана входит в рамку API и при включении раздувает её на 24px вверх и вниз, а центр стоит;
             у края окна тень обрезается и центр съезжает, поэтому рамка, раздутая или сжатая в обе стороны сразу, сдвигом не считается */
          const dt = s.currentRect.top - s.previousRect.top, db = s.currentRect.bottom - s.previousRect.bottom;
          const ago = opened.length ? e.startTime - opened.filter((t) => t <= e.startTime).pop() : NaN;
          shifts.push({ label, dx: Math.round(s.currentRect.x - s.previousRect.x), dy: dt * db < 0 ? 0 : Math.round((dt + db) / 2), dh: Math.round(s.currentRect.height - s.previousRect.height), month: window.z2m.state().month, input: ago <= INPUT_MS, ago: Math.round(ago) });
        }
      }).observe({ type: 'layout-shift' });
      const SEL = { 'cut:bill': 'bill', 'add:study': 'study', 'up:mult': 'up-mult', 'up:star': 'up-star', 'up:insure': 'up-insure', 'up:coach': 'up-coach', 'up:mint': 'up-mint', 'up:sick': 'up-sick', 'add:wild': 'wild' };
      const q = (k) => document.querySelector(`li[data-kind="${SEL[k] || k}"] .btn-buy`);
      const rows = () => Array.from(document.querySelectorAll(tab === 'deck' ? '#deck li' : '#shop li')).map((li) => Math.round(li.getBoundingClientRect().height));
      const seen = new Set();
      let frames = 0, modalTries = 0, spinFrom = null, wait = 0, waitRun = 0, waitMax = 0;
      const FRAMES = 4000; /* хватает на всю жизнь до 65 лет; жизнь кончается сама, лимит — только защита от зависания */
      const MODAL_TRIES = 300;
      /* после настоящего спина окно развилки открывается с паузой (около 28 кадров); дольше FORK_WAIT кадров без окна — тест завис на развилке */
      const FORK_WAIT = 120;
      const step = () => {
        const S = window.z2m.state();
        seen.add(rows().join(','));
        /* открытое окно (например «Первый миллион!») игрок закрывает, а не мотает месяцы под ним; кнопка продолжает жизнь.
           Первые 350 мс окно нажатий не принимает, поэтому жмём каждый кадр, пока не закроется, но не дольше MODAL_TRIES кадров подряд */
        const box = document.getElementById('modalBox');
        if (S.status === 'playing' && box.offsetParent) {
          if (++modalTries > MODAL_TRIES) { fail(new Error(`окно #modalBox не закрылось за ${MODAL_TRIES} кадров нажатий #modalBtn (месяц ${S.month}): «${box.textContent.trim().slice(0, 60)}»`)); return; }
          document.getElementById('modalBtn').click(); requestAnimationFrame(step); return;
        }
        modalTries = 0;
        if (S.status !== 'playing' || frames++ > FRAMES) { setTimeout(() => done({ cover: cover(), wait, waitMax, frames, shifts, rowSets: Array.from(seen), months: S.month, status: S.status }), 300); return; }
        /* развилку после настоящего спина игрок проходит отказом; окно первые 350 мс нажатий не принимает */
        if (S.fork) {
          if (document.getElementById('forkB').offsetParent) { waitRun = 0; document.getElementById('forkB').click(); }
          else { wait++; waitMax = Math.max(waitMax, ++waitRun); if (waitRun > FORK_WAIT) { fail(new Error(`развилка без окна дольше ${FORK_WAIT} кадров (месяц ${S.month}): тест стоит на месте`)); return; } }
          requestAnimationFrame(step); return;
        }
        waitRun = 0;
        /* изредка настоящий спин кнопкой, как у игрока: z2m.skip строку итога #msg не пишет, а спин пишет её с суммой за месяц;
           повторное нажатие сразу останавливает барабаны, ждём, пока месяц сменится */
        if (spinFrom != null || (frames % 45 === 0 && !S.traitOptions)) {
          if (spinFrom == null) spinFrom = S.month;
          if (S.month === spinFrom) { document.getElementById('spinBtn').click(); requestAnimationFrame(step); return; }
          spinFrom = null;
        }
        if (comfort) {
          /* автопокупки за месяц; иногда выключаются и включаются в одно касание */
          window.z2m.autoStep();
          if (frames % 61 === 0) document.getElementById('autoToggle').click();
        }
        if (!comfort && !q('job').disabled) q('job').click();
        if (!comfort && S.health < 45 && !q('gym').disabled) q('gym').click();
        const opts = ['asset', 'home', 'cut:bill', 'add:study', 'reel', 'up:mult', 'up:star', 'up:insure', 'up:coach', 'up:mint', 'up:sick', 'add:wild'].filter((k) => k !== 'add:study' || S.bought.study < 6).map((k) => ({ k, b: q(k), cost: Core.costOf(S, k) })).filter((o) => o.cost != null && !o.b.disabled && S.money >= o.cost * 1.5 && S.money < 700000).sort((a, b) => a.cost - b.cost);
        if (opts.length && !comfort) { if (opts[0].k === 'reel' || opts[0].k === 'up:mult') opened.push(performance.now()); opts[0].b.click(); }
        const f = S.health < 35 ? 'health' : (Core.nextJob(S) && Core.age(S) < 40 ? 'study' : 'work');
        if (S.focus !== f) document.querySelector(`.focus button[data-focus="${f}"]`).click();
        /* деньги иногда уходят в минус и возвращаются: так проверяются подписи долга и подсказки */
        if (frames % 97 === 0) S.money -= Core.baseSalary(S) * 3;
        /* иногда докупаем и убираем карту связей между одной и двумя: ссылка «убрать» то видна, то скрыта (у одной карты убирать нечего) */
        if (frames % 53 === 0 && S.deck.network < 2 && !q('network').disabled) q('network').click();
        if (frames % 131 === 0) { const c = document.querySelector('li[data-kind="network"] .max-btn'); if (!c.hidden && !c.disabled) c.click(); }
        /* бонусы за рекламу без ролика: так проверяются все состояния строк раздела «Бонусы», включая лимит */
        if (frames % 29 === 0) Core.startBoost(S);
        if (frames % 37 === 0) Core.startSale(S);
        if (frames % 41 === 0) Core.chargeStar(S);
        /* звезда тратится сразу: так проверяются её состояния и уровни символов */
        /* спин мимо интерфейса может принести развилку (шанс или «тихие годы» с 28 лет), а окно её интерфейс не открывает:
           игрок такого не видит, поэтому сразу отказ, иначе жизнь стоит на развилке до лимита кадров */
        if (Core.canCharge(S)) { Core.spin(S, Math.random, { charged: S.focus }); if (S.fork && !Core.choose(S, 1)) Core.choose(S, 0); }
        window.z2m.skip(1);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }), [tab, COMFORT, INPUT_MS]).catch(async (e) => { await browser.close(); throw e; });
    const by = {};
    for (const s of out.shifts) { by[s.label] = by[s.label] || { n: 0, dy: 0, dx: 0, dh: 0 }; const b = by[s.label]; b.n++; b.dy = Math.max(b.dy, Math.abs(s.dy)); b.dx = Math.max(b.dx, Math.abs(s.dx)); b.dh = Math.max(b.dh, Math.abs(s.dh)); }
    /* ожидаемые сдвиги, в итог не идут: смена названия должности (#jobText) и подписи цели (#goalText) по горизонтали.
       Подпись прижата к правому краю строки денег; на «Удачном году» её текст «доходы ×1,5» короче «цель $1 000 000»,
       левый край уезжает на 23–24px и возвращается. Сколько раз — зависит от числа «Удачных лет» в жизни, поэтому отдельно */
    const expected = (s) => s.label === '#jobText' || (s.label === '#goalText' && !s.dy);
    const other = out.shifts.filter((s) => !expected(s));
    const small = (s) => s.input && Math.abs(s.dy || s.dx) <= INPUT_PX;
    const rest = other.filter((s) => !small(s)), inWin = other.filter(small);
    skipped += inWin.length;
    for (const s of inWin) skippedBy[s.label] = (skippedBy[s.label] || 0) + 1;
    grand += rest.length; vert += rest.filter((s) => s.dy).length; wait += out.wait;
    goal += out.shifts.filter((s) => s.label === '#goalText' && !s.dy).length;
    console.log(`\n== вкладка ${tab}, ${name}: жизнь до ${out.status} (${out.months} мес., ${out.frames} кадров, ожидания окна развилки ${out.wait} (дольше всего ${out.waitMax} подряд), ${Math.round((Date.now() - tl) / 1000)} с), сдвигов всего ${out.shifts.length}, кроме смены должности и подписи цели: ${rest.length}, ещё ${inWin.length} до ${INPUT_PX}px в ${INPUT_MS} мс после покупки барабана или множителя (окно накрывает ${out.cover} % жизни)`);
    console.log('   высоты строк за всю жизнь:', out.rowSets.length === 1 ? 'одни и те же: ' + out.rowSets[0] : out.rowSets.length + ' вариантов: ' + out.rowSets.slice(0, 4).join(' | '));
    for (const [k, v] of Object.entries(by).sort((a, b) => b[1].n - a[1].n).slice(0, 8)) console.log(`   ${String(v.n).padStart(4)}×  ${k}   до ${v.dy}px по вертикали, ${v.dx}px по горизонтали, высота ±${v.dh}px`);
    /* все вертикальные сдвиги из счётчика вертикальных, даже разовые, которые не попали в 8 самых частых */
    for (const s of rest.filter((s) => s.dy)) console.log(`   ВЕРТИКАЛЬНО: ${s.label}, вкладка ${tab}, ${name}, ${s.dy}px (месяц ${s.month})`);
    const hor = {};
    for (const s of rest.filter((s) => !s.dy)) { const h = hor[s.label] = hor[s.label] || { n: 0, dx: 0, from: s.month, to: s.month }; h.n++; h.dx = Math.max(h.dx, Math.abs(s.dx)); h.to = s.month; }
    for (const [k, h] of Object.entries(hor)) console.log(`   горизонтально: ${k} ${h.n}×, до ${h.dx}px (месяцы ${h.from}–${h.to})`);
    for (const s of inWin) console.log(`   после покупки, не считается: ${s.label} ${s.dx}px по горизонтали, ${s.dy}px по вертикали (месяц ${s.month}, через ${s.ago} мс)`);
    if (errors.length) console.log('   ошибки:', errors);
    await ctx.close();
  }
  await browser.close();
  console.log('\nлишних сдвигов:', grand, `(вертикальных ${vert}, горизонтальных ${grand - vert}); подпись цели на «Удачном году» отдельно: ${goal}; до ${INPUT_PX}px после покупки барабана или множителя не считаются: ${skipped}${skipped ? ' (' + Object.entries(skippedBy).map(([k, n]) => k + ' ' + n + '×').join(', ') + ')' : ''}; ожидания окна развилки: ${wait} кадров; время ${Math.round((Date.now() - t0) / 1000)} с`);
  if (vert) { console.log(`ПРОВАЛ: вертикальных сдвигов ${vert}, код выхода 1`); process.exitCode = 1; }
})();
