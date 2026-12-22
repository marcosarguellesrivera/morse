// Interfaz de la aplicación: curso, práctica, traductor, tabla y ajustes.
(function () {
  'use strict';

  const { Morse, Course, Reminder, Recall, Backup, NativeApp } = window;
  const COURSE = Course.build();
  const player = new Morse.Player();
  // En la app Android la linterna va por un plugin nativo, sin abrir la cámara.
  const torch = NativeApp ? NativeApp.torch() : new Morse.Torch();

  // ------------------------------------------------------------ Estado

  const DEFAULTS = {
    v: 3, wpm: 18, eff: 10, freq: 700, volume: 0.85, wave: 'clear', sendWpm: 12,
    vibrate: false, unlockAll: false, theme: 'midnight', modeFilter: 'both',
    // Salidas activas al reproducir: sonido, vibración, destello de pantalla y linterna.
    out: { sound: true, vibrate: false, flash: false, torch: false },
    // Recordatorio diario (solo en la app Android).
    reminder: { on: false, hour: 8, minute: 15 }
  };
  const STORE_KEY = 'morse-completo.v1';

  function load() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { /* sin almacenamiento */ }
    const saved = raw.settings || {};
    const settings = Object.assign({}, DEFAULTS, saved);
    settings.out = Object.assign({}, DEFAULTS.out, saved.out, { torch: false });
    settings.reminder = Object.assign({}, DEFAULTS.reminder, saved.reminder);
    // Los ajustes de la primera versión tenían un tono más bajo y suave.
    if (raw.settings && !saved.v) {
      settings.v = DEFAULTS.v;
      if (saved.freq === 650) settings.freq = DEFAULTS.freq;
      settings.volume = Math.max(settings.volume, DEFAULTS.volume);
    }
    // La versión 3 parte de un envío más rápido; el temporizador se adapta después.
    if (raw.settings && (saved.v || 1) < 3) {
      settings.v = DEFAULTS.v;
      if (saved.sendWpm === 8 || saved.sendWpm === undefined) settings.sendWpm = DEFAULTS.sendWpm;
    }
    return { settings, progress: raw.progress || {}, streak: raw.streak || null, marks: raw.marks || {}, offers: raw.offers || {} };
  }

  const store = load();
  const S = store.settings;

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) { /* sin almacenamiento */ }
  }

  const state = { route: 'course', run: null, practiceTab: 'receive', cleanup: [], sel: undefined };

  // ------------------------------------------------------------ Utilidades DOM

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === false || v == null) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.append(c.nodeType ? c : document.createTextNode(c));
    }
    return el;
  }

  function patternEl(morse, cls) {
    const wrap = h('span', { class: 'pattern ' + (cls || ''), 'aria-label': morse });
    // Cada letra en su propio bloque para que nunca se parta al saltar de línea.
    morse.split(/\s+/).forEach((tok, i) => {
      if (i > 0) wrap.append(h('span', { class: tok === '/' ? 'gap-word' : 'gap' }));
      if (tok === '/') return;
      wrap.append(h('span', { class: 'letter' }, [...tok].map((el) => h('span', { class: el === '-' ? 'dash' : 'dot' }))));
    });
    return wrap;
  }

  function toast(msg) {
    const t = h('div', { class: 'toast', role: 'status' }, msg);
    document.body.append(t);
    setTimeout(() => t.remove(), 3500);
  }

  // ------------------------------------------------------------ Salidas

  const flashEl = h('div', { class: 'flash-overlay', 'aria-hidden': 'true' });
  document.body.append(flashEl);

  // Enciende o apaga a la vez la pantalla y la linterna, según las salidas activas.
  function light(on) {
    flashEl.classList.toggle('on', on && S.out.flash);
    if (S.out.torch) torch.set(on);
  }

  function playOpts(extra) {
    return Object.assign({
      wpm: S.wpm, eff: S.eff, freq: S.freq, volume: S.volume, wave: S.wave,
      sound: S.out.sound, vibrate: S.out.vibrate,
      onSegment: S.out.flash || S.out.torch ? light : null
    }, extra);
  }

  function playMorse(morse, extra) {
    return player.play(morse, playOpts(extra));
  }

  // Iconos de trazo (24×24), dibujados para esta app.
  const ICONS = {
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill="currentColor"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 5.5v-.5a1.5 1.5 0 00-1.5-1.5H5A1.5 1.5 0 003.5 5v9A1.5 1.5 0 005 15.5h.5"/>',
    play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
    eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/>',
    gear: '<circle cx="12" cy="12" r="8.2" stroke-width="3.6" stroke-dasharray="3.2 3.24" stroke-linecap="butt"/><circle cx="12" cy="12" r="5.6" stroke-width="3.4"/>',
    vibrate: '<rect x="8" y="4" width="8" height="16" rx="1.5"/><path d="M4.5 8v8M2 10v4M19.5 8v8M22 10v4"/>',
    screen: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/>',
    sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"/>',
    torch: '<path d="M7 3h10l-2 6v12h-6V9z"/><path d="M12 13v2"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    up: '<path d="M6 15l6-6 6 6"/>',
    flame: '<path d="M12 2.5c1 3.5 5.5 6 5.5 11a5.5 5.5 0 01-11 0c0-2.6 1.4-4.2 2.6-5.5.2 1.8.9 2.9 2 3.4C11 9 10.8 5.5 12 2.5z" fill="currentColor"/>',
    menu: '<path d="M7 8h10M7 12h10M7 16h10"/>',
    dish: '<path d="M4.5 7.5a10 10 0 0012 12z" fill="currentColor"/><path d="M10.5 13.5l5-5"/><circle cx="16.5" cy="7.5" r="1.6" fill="currentColor"/><path d="M8 19.5l-2.5 2h7"/>',
    tower: '<path d="M12 8.5L7.5 21.5M12 8.5l4.5 13M9.2 16.5h5.6M8.3 19.2h7.4"/><circle cx="12" cy="7" r="1.7" fill="currentColor"/><path d="M8.6 4a5 5 0 000 6M15.4 4a5 5 0 010 6M5.8 2.5a8.5 8.5 0 000 9M18.2 2.5a8.5 8.5 0 010 9"/>',
    crown: '<path d="M3.5 8l4.5 4.5L12 5.5l4 7L20.5 8 19 17.5H5z" fill="currentColor"/><path d="M5 21h14"/>',
    book: '<path d="M2.5 5.5c3-1.2 6.2-1 9.5 1v13c-3.3-1.8-6.5-2-9.5-1z" fill="currentColor"/><path d="M21.5 5.5c-3-1.2-6.2-1-9.5 1v13c3.3-1.8 6.5-2 9.5-1z"/><path d="M14.5 9.5h4.5M14.5 12.5h4.5M14.5 15.5h4.5"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 018 0v3"/>',
    heart: '<path d="M12 20.5S3 15 3 8.8A4.6 4.6 0 0112 7a4.6 4.6 0 019 1.8C21 15 12 20.5 12 20.5z" fill="currentColor"/>'
  };

  function icon(name, cls) {
    const el = h('span', { class: 'ico ' + (cls || ''), 'aria-hidden': 'true' });
    el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
    return el;
  }

  const OUTPUTS = [
    ['vibrate', 'vibrate', 'Vibración'],
    ['flash', 'screen', 'Destello de pantalla'],
    ['sound', 'sound', 'Sonido'],
    ['torch', 'torch', 'Linterna']
  ];

  function setOutput(key, on, btn) {
    if (key === 'vibrate' && on && !navigator.vibrate) {
      return toast('Este navegador no permite vibrar (en iPhone no está disponible).');
    }
    if (key === 'torch' && on) {
      btn.classList.add('busy');
      torch.enable().then(() => {
        S.out.torch = true;
        btn.classList.remove('busy');
        btn.setAttribute('aria-pressed', 'true');
        toast('Linterna activada');
      }, (err) => {
        btn.classList.remove('busy');
        toast(NativeApp ? 'Este móvil no tiene linterna o no deja controlarla.'
          : err && err.name === 'NotAllowedError'
            ? 'Permite el acceso a la cámara para usar la linterna.'
            : 'Este dispositivo o navegador no permite controlar la linterna. Prueba con Chrome en Android.');
      });
      return;
    }
    if (key === 'torch' && !on) torch.release();
    S.out[key] = on;
    if (key !== 'torch') save();
    btn.setAttribute('aria-pressed', String(on));
  }

  function outputButtons() {
    return OUTPUTS.map(([key, ico, label]) => h('button', {
      class: 'tool', title: label, 'aria-label': label, 'aria-pressed': String(!!S.out[key]),
      onclick: (e) => setOutput(key, !S.out[key], e.currentTarget)
    }, icon(ico)));
  }

  // Barra para activar o desactivar las salidas fuera de las lecciones.
  function outputsBar() {
    return h('div', { class: 'outputs', role: 'group', 'aria-label': 'Salidas' }, outputButtons());
  }

  function onCleanup(fn) {
    state.cleanup.push(fn);
  }

  // ------------------------------------------------------------ Progreso

  const MODE_NAME = { receive: 'Recepción', send: 'Envío' };
  const MODE_LABEL = { receive: 'Recepción', send: 'Envío' };
  const MODE_ICON = { receive: 'dish', send: 'tower' };
  const FILTERS = [['both', 'Recepción y envío'], ['receive', 'Solo recepción'], ['send', 'Solo envío']];

  function visibleModes() {
    return S.modeFilter === 'receive' || S.modeFilter === 'send' ? [S.modeFilter] : Course.MODES;
  }

  // Mejor porcentaje obtenido en una sesión (undefined si nunca se hizo).
  function best(lesson, mode) {
    return store.progress[`${lesson.id}:${mode}`];
  }

  function done(lesson, mode) {
    return best(lesson, mode) >= Course.PASS;
  }

  function passed(lesson) {
    return Course.MODES.some((m) => done(lesson, m));
  }

  // Recepción y envío avanzan por separado: cada sesión se abre al superar
  // la anterior en ese mismo modo.
  function unlocked(lesson, mode) {
    if (S.unlockAll || lesson.index === 0) return true;
    return done(COURSE.lessons[lesson.index - 1], mode) || done(lesson, mode);
  }

  function learnedItems() {
    const seen = new Set();
    const out = [];
    for (const l of COURSE.lessons) {
      if (!passed(l) || l.type !== 'learn') continue;
      for (const it of l.newItems) if (!seen.has(it)) { seen.add(it); out.push(it); }
    }
    return out;
  }

  // Racha de días seguidos completando al menos una sesión.
  function dayKey(d) {
    d = d || new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function daysBetween(a, b) {
    return Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  }

  function dayStreak() {
    const st = store.streak;
    if (!st || !st.last) return 0;
    return daysBetween(st.last, dayKey()) <= 1 ? st.count : 0;
  }

  function bumpStreak() {
    const t = dayKey();
    const st = store.streak || { count: 0 };
    if (st.last === t) return;
    st.count = st.last && daysBetween(st.last, t) === 1 ? st.count + 1 : 1;
    st.last = t;
    store.streak = st;
    save();
    scheduleReminder();
  }

  // ------------------------------------------------------------ Navegación

  const view = document.getElementById('view');
  const nav = document.getElementById('nav');

  function go(route) {
    state.route = route;
    render();
  }

  function applyTheme() {
    document.documentElement.dataset.theme = S.theme;
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  }

  function render() {
    player.stop();
    light(false);
    state.cleanup.forEach((fn) => fn());
    state.cleanup = [];
    view.replaceChildren();
    // La cámara solo se mantiene abierta en las pantallas que reproducen.
    if (!['lesson', 'practice', 'utils'].includes(state.route) && torch.ready) {
      torch.release();
      S.out.torch = false;
    }
    const full = state.route === 'lesson';
    document.body.classList.toggle('in-lesson', full);
    const tab = state.route === 'sections' ? 'course' : state.route;
    for (const b of nav.querySelectorAll('button')) b.classList.toggle('active', b.dataset.route === tab);
    const r = {
      course: renderCourse, sections: renderSections, lesson: renderLesson, practice: renderPractice,
      utils: renderUtils, settings: renderSettings
    }[state.route];
    r();
    if (state.route !== 'course') window.scrollTo(0, 0);
  }

  nav.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-route]');
    if (b) go(b.dataset.route);
  });

  // ------------------------------------------------------------ Lecciones

  function currentSub() {
    const all = COURSE.sections.flatMap((s) => s.subs);
    if (state.subId) return all.find((s) => s.id === state.subId);
    const first = COURSE.lessons.find((l) => visibleModes().some((m) => !done(l, m)));
    return first ? first.sub : all[all.length - 1];
  }

  // Icono de estado de un modo en la tarjeta: hecho, siguiente, pendiente o bloqueado.
  function statusIcon(lesson, mode, next) {
    if (done(lesson, mode)) return icon(MODE_ICON[mode], 'st done');
    if (!unlocked(lesson, mode)) return icon('lock', 'st locked');
    if (next === lesson) return h('span', { class: 'st dot' });
    return icon(MODE_ICON[mode], 'st open');
  }

  // Mejor nota bajo el icono de estado, para ver de un vistazo qué repasar.
  function modeStatus(lesson, mode, next) {
    const pct = best(lesson, mode);
    return [statusIcon(lesson, mode, next), pct !== undefined && h('span', { class: 'lc-pct' }, `${pct} %`)];
  }

  function modeNote(lesson, mode) {
    if (done(lesson, mode)) return 'Superada';
    if (!unlocked(lesson, mode)) return 'Supera antes la anterior';
    return best(lesson, mode) === undefined ? 'Por hacer' : `Te falta llegar al ${Course.PASS} %`;
  }

  function lessonCard(lesson, nextOf) {
    const selected = state.sel === lesson.id;
    const modes = visibleModes();
    const sub = lesson.type === 'learn'
      ? h('div', { class: 'lc-chars' }, lesson.subtitle)
      : icon(lesson.type === 'review' ? 'book' : 'crown', 'lc-ico ' + lesson.type);
    return h('div', {
      class: 'lcard' + (selected ? ' selected' : ''), id: `l-${lesson.id}`,
      onclick: (e) => {
        if (e.target.closest('.lc-modes')) return;
        state.sel = selected ? null : lesson.id;
        state.touched = true;
        renderCourseKeep();
      }
    },
      h('div', { class: 'lc-top' },
        h('span', { class: 'lc-left' }, modes.includes('receive') && modeStatus(lesson, 'receive', nextOf.receive)),
        h('div', { class: 'lc-mid' }, h('div', { class: 'lc-title' }, lesson.title), sub),
        h('span', { class: 'lc-right' }, modes.includes('send') && modeStatus(lesson, 'send', nextOf.send))),
      selected && h('div', { class: 'lc-modes' }, modes.map((m) => {
        const open = unlocked(lesson, m);
        return h('button', {
          class: 'lc-mode' + (open ? '' : ' locked') + (nextOf[m] === lesson ? ' next' : ''), disabled: !open,
          onclick: () => startLesson(lesson, m)
        }, icon(MODE_ICON[m]), MODE_LABEL[m], h('span', { class: 'lc-note' }, modeNote(lesson, m)));
      })));
  }

  // Volver a dibujar la lista sin perder la posición de desplazamiento.
  function renderCourseKeep() {
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }

  // Dato de la cabecera: icono y cifra, con su nombre debajo.
  function stat(ico, cls, value, label) {
    return h('div', { class: 'stat' }, h('span', { class: 'stat-val' }, icon(ico, cls), value), h('span', { class: 'stat-name' }, label));
  }

  // Primera visita: qué es esto y por dónde empezar, con una sola acción principal.
  function welcome() {
    const first = COURSE.lessons[0];
    const start = (mode, cls, title, desc) => h('button', { class: 'btn ' + cls, onclick: () => startLesson(first, mode) },
      icon(MODE_ICON[mode]), h('span', { class: 'start-text' }, title, h('small', {}, desc)));
    return h('section', { class: 'welcome' },
      h('p', {}, 'Aprende código Morse desde cero: cada letra es una combinación de sonidos cortos y largos.'),
      start('receive', 'primary', 'Empezar con Recepción', 'Escuchas y eliges'),
      start('send', 'ghost', 'Probar Envío', 'Transmites tú'));
  }

  function renderCourse() {
    const sub = currentSub();
    const ls = sub.lessons;
    const count = (m) => ls.filter((l) => done(l, m)).length;
    const ch = ls.filter((l) => l.type === 'challenge');
    const nextOf = {};
    for (const m of Course.MODES) nextOf[m] = COURSE.lessons.find((l) => !done(l, m) && unlocked(l, m));
    const isNew = !Object.keys(store.progress).length && sub === COURSE.lessons[0].sub;
    // En la primera visita la lección 1 se abre desde la bienvenida, no desde su tarjeta.
    if (isNew && state.sel === COURSE.lessons[0].id && !state.touched) state.sel = null;
    if (state.sel === undefined) {
      const n = !isNew && nextOf[visibleModes()[0]];
      state.sel = n && n.sub === sub ? n.id : null;
    }
    const streak = dayStreak();
    view.append(
      // Sección, progreso y racha quedan fijos arriba mientras bajas por las lecciones.
      h('div', { class: 'home-top' },
      h('header', { class: 'home-head' },
        h('button', { class: 'circle-btn', 'aria-label': 'Todas las secciones', onclick: () => go('sections') }, icon('menu')),
        h('div', { class: 'home-titles' },
          h('div', { class: 'home-sec' }, `Sección ${sub.section.num}`),
          h('h1', {}, sub.title)),
        h('button', { class: 'circle-btn', 'aria-label': 'Ayuda', onclick: helpSheet }, h('span', { class: 'q' }, '?'))),
      h('div', { class: 'home-stats' },
        stat('dish', count('receive') ? 'y' : 'off', `${count('receive')}/${ls.length}`, 'Recepción'),
        stat('tower', count('send') ? 'y' : 'off', `${count('send')}/${ls.length}`, 'Envío'),
        stat('crown', ch.some(passed) ? 'y' : 'off', `${ch.filter(passed).length}/${ch.length}`, 'Desafíos'),
        stat('flame', streak ? 'fl' : 'off', `${streak} ${streak === 1 ? 'día' : 'días'}`, 'Racha'))),
      ...(isNew ? [welcome()] : []),
      h('div', { class: 'lcards' }, ls.map((l) => lessonCard(l, nextOf))));
    const subs = COURSE.sections.flatMap((s) => s.subs);
    const nextSub = subs[subs.indexOf(sub) + 1];
    if (nextSub) {
      view.append(h('button', {
        class: 'btn ghost next-sub', onclick: () => { state.subId = nextSub.id; state.sel = undefined; render(); }
      }, `Siguiente: ${nextSub.title} →`));
    }
    if (isNew) window.scrollTo(0, 0);
    const sel = state.sel && document.getElementById(`l-${state.sel}`);
    if (sel && !state.scrolled) {
      state.scrolled = true;
      requestAnimationFrame(() => sel.scrollIntoView({ block: 'center' }));
    }
  }

  function helpSheet() {
    const close = () => sheet.remove();
    const sheet = h('div', { class: 'sheet-back', onclick: (e) => { if (e.target === sheet) close(); } },
      h('div', { class: 'sheet' },
        h('h2', {}, 'Cómo funciona'),
        h('p', {}, h('strong', {}, 'Lecciones'), ': aprendes caracteres nuevos, mezclados con alguno anterior.'),
        h('p', {}, h('strong', {}, 'Repasos'), ': practicas todo lo aprendido en la subsección, con más preguntas de lo que más fallas.'),
        h('p', {}, h('strong', {}, 'Desafíos'), `: ${Course.TOTAL.challenge} preguntas y ${Course.LIVES} vidas.`),
        h('p', {}, 'Cada sesión se hace en ', h('strong', {}, 'recepción'), ' (escuchar e identificar) y en ',
          h('strong', {}, 'envío'), ' (transmitir con la tecla). Los dos modos avanzan por separado y se superan con un ',
          `${Course.PASS} % de aciertos.`),
        h('ul', { class: 'legend' }, [
          [icon('dish', 'st done'), 'Recepción superada'],
          [icon('tower', 'st done'), 'Envío superado'],
          [h('span', { class: 'st dot' }), 'La siguiente que te toca'],
          [icon('lock', 'st locked'), 'Bloqueada hasta superar la anterior']
        ].map(([ico, text]) => h('li', {}, ico, text))),
        h('button', { class: 'btn primary', onclick: close }, 'Entendido')));
    document.body.append(sheet);
    onCleanup(close);
  }

  // Barra fina con la parte de las sesiones ya superadas en algún modo.
  function progressLine(lessons) {
    const fill = h('div', {});
    fill.style.width = `${(lessons.filter(passed).length / lessons.length) * 100}%`;
    return h('div', { class: 'sec-bar', 'aria-hidden': 'true' }, fill);
  }

  function renderSections() {
    const cur = currentSub();
    const filterIdx = Math.max(0, FILTERS.findIndex(([v]) => v === (S.modeFilter || 'both')));
    view.append(
      h('header', { class: 'home-head sec-head' },
        h('button', { class: 'circle-btn', 'aria-label': 'Cerrar secciones', onclick: () => go('course') }, icon('close')),
        h('button', {
          class: 'filter', onclick: () => {
            S.modeFilter = FILTERS[(filterIdx + 1) % FILTERS.length][0];
            save();
            render();
          }
        }, h('span', { class: 'muted' }, 'Modo: '), FILTERS[filterIdx][1])),
      h('div', { class: 'sec-list' }, COURSE.sections.map((sec) => {
        const open = state.openSec === sec.id || (!state.openSec && sec === cur.section);
        return h('div', { class: 'sec-card' + (open ? ' open' : '') },
          h('button', {
            class: 'sec-main', onclick: () => { state.openSec = open ? '-' : sec.id; render(); }
          },
            sec === cur.section && h('span', { class: 'st dot' }),
            h('div', { class: 'home-sec' }, `Sección ${sec.num}`),
            h('div', { class: 'sec-title' }, sec.title),
            progressLine(sec.subs.flatMap((s) => s.lessons))),
          open && h('div', { class: 'sec-subs' }, sec.subs.map((s) => {
            const n = s.lessons.filter(passed).length;
            return h('button', {
              class: 'sec-sub' + (s === cur ? ' cur' : ''),
              onclick: () => { state.subId = s.id; state.sel = undefined; state.scrolled = false; go('course'); }
            }, h('span', {}, s.title), h('span', { class: 'muted' }, n === s.lessons.length ? icon('check', 'all-done') : `${n}/${s.lessons.length}`));
          })));
      })));
  }

  // ------------------------------------------------------------ Sesión

  // Tiempo que se muestra un acierto antes de pasar a la siguiente.
  const REVEAL_MS = 1500;

  // El cronómetro de envío recuerda la velocidad aprendida entre preguntas.
  let sendTimer = null;

  function startLesson(lesson, mode) {
    state.run = {
      lesson, mode,
      next: Course.questions(lesson, Math.random, (it) => Recall.weakness(store.marks, mode, it.text)),
      intro: lesson.type === 'learn' && !done(lesson, mode) ? lesson.newItems.slice() : [],
      correct: 0, answered: 0, streak: 0, log: [], missed: new Map(),
      lives: lesson.lives,
      finished: false
    };
    state.sel = lesson.id;
    state.subId = lesson.sub.id;
    if (!sendTimer || sendTimer.base !== 1200 / S.sendWpm) sendTimer = new Morse.AdaptiveTimer(1200 / S.sendWpm);
    go('lesson');
  }

  // Vuelve a la lista. Tras superar una sesión deja elegida la siguiente.
  function toCourse() {
    const run = state.run;
    const next = run && run.passed && COURSE.lessons[run.lesson.index + 1];
    if (next) {
      state.sel = next.id;
      state.subId = next.sub.id;
    }
    state.scrolled = false;
    go('course');
  }

  // Salir a medias pierde lo respondido: se pregunta antes.
  function leaveLesson() {
    const run = state.run;
    if (!run || run.finished || !run.answered) return toCourse();
    const close = () => sheet.remove();
    const sheet = h('div', { class: 'sheet-back', onclick: (e) => { if (e.target === sheet) close(); } },
      h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Salir de la sesión' },
        h('h2', {}, '¿Salir de la sesión?'),
        h('p', { class: 'sheet-sub' }, `Llevas ${run.answered} de ${run.lesson.total} preguntas. Si sales, no se guardará la nota.`),
        h('button', { class: 'btn primary', onclick: close }, 'Seguir practicando'),
        h('button', { class: 'btn danger', onclick: toCourse }, 'Salir')));
    document.body.append(sheet);
    onCleanup(close);
  }

  function lessonHeader(run, hearts) {
    const L = run.lesson;
    return h('header', { class: 'lesson-head' },
      h('button', { class: 'close-btn', 'aria-label': 'Salir', onclick: leaveLesson }, icon('close')),
      h('div', { class: 'lesson-titles' },
        h('div', { class: 'lesson-sub' }, `${L.subTitle} | ${L.title}`),
        h('div', { class: 'lesson-mode' }, MODE_NAME[run.mode])),
      hearts || h('span', { class: 'head-spacer' }));
  }

  function renderLesson() {
    const run = state.run;
    if (!run) return go('course');
    if (run.finished) return renderResult(run);
    const L = run.lesson;

    const hearts = run.lives !== null && h('div', { class: 'hearts' });
    const drawHearts = () => {
      if (!hearts) return;
      hearts.replaceChildren(...Array.from({ length: Course.LIVES }, (_, i) => icon('heart', i < run.lives ? 'on' : '')));
    };
    drawHearts();
    // Franja: preguntas respondidas del total, un tramo por pregunta (acierto o fallo) y racha.
    const count = h('span', { class: 'count' });
    const segs = Array.from({ length: L.total }, () => h('span', {}));
    const streak = h('span', { class: 'streak' });
    const drawStrip = () => {
      count.textContent = `${run.answered}/${L.total}`;
      segs.forEach((s, i) => { s.className = i in run.log ? (run.log[i] ? 'hit' : 'miss') : i === run.answered ? 'now' : ''; });
      streak.replaceChildren(icon('flame'), String(run.streak));
      streak.classList.toggle('hot', run.streak > 0);
    };
    drawStrip();

    const prompt = h('p', { class: 'card-prompt' });
    const big = h('div', { class: 'card-big' });
    const pat = h('div', { class: 'card-pattern' });
    // Significado de abreviaturas, códigos Q y prosignos, al presentarlos y tras responder.
    const mean = h('p', { class: 'card-mean' });
    const eyeBtn = h('button', { class: 'round-btn', 'aria-label': 'Mostrar código' });
    const playBtn = h('button', { class: 'round-btn active', 'aria-label': 'Reproducir' }, icon('play'));
    const card = h('div', { class: 'qcard' }, prompt, big, mean, pat, h('div', { class: 'card-actions' }, eyeBtn, playBtn));

    const tools = h('div', { class: 'toolbar' },
      h('button', { class: 'tool', 'aria-label': 'Ajustes rápidos', onclick: quickSettings }, icon('gear')),
      outputButtons(),
      h('button', {
        class: 'tool', 'aria-label': 'Plegar barra', onclick: (e) => {
          const c = tools.classList.toggle('collapsed');
          e.currentTarget.replaceChildren(icon(c ? 'up' : 'down'));
        }
      }, icon('down')));

    const answers = h('div', { class: 'answers' });

    view.append(h('div', { class: 'lesson' },
      lessonHeader(run, hearts),
      h('div', { class: 'strip' }, count, h('div', { class: 'segs', 'aria-hidden': 'true' }, segs), streak),
      h('div', { class: 'stage' }, card),
      tools,
      answers));

    let q = null;
    let busy = false;
    const timers = [];
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));
    onCleanup(() => timers.forEach(clearTimeout));

    const showPattern = (morse, cls) => pat.replaceChildren(patternEl(morse, cls || ''));
    const setEye = (active, off) => {
      eyeBtn.replaceChildren(icon(off ? 'eyeOff' : 'eye'));
      eyeBtn.classList.toggle('active', active);
      eyeBtn.disabled = !active;
    };
    const play = () => q && playMorse(q.item.morse);
    playBtn.onclick = play;
    // Puntos y rayas más pequeños cuanto más largo es el código, para que quepa
    // en la tarjeta. `pulseBase` son el ancho del punto y lo que crece hasta raya.
    let pulseBase = [15, 31];
    const sizePattern = (morse) => {
      const marks = morse.replace(/[^.-]/g, '').length;
      pat.className = 'card-pattern' + (marks > 16 ? ' tiny' : marks > 5 ? ' mid' : '');
      pulseBase = marks > 16 ? [5, 10] : marks > 5 ? [9, 18] : [15, 31];
    };
    const sizeBig = (text) => big.classList.toggle('long', text.length > 3);

    // Dibuja el pulso en curso: crece mientras se mantiene pulsado y pasa a raya
    // al superar el umbral, para ver lo que se envía antes de soltar.
    let raf = 0;
    const stopPulse = () => cancelAnimationFrame(raf);
    onCleanup(stopPulse);
    const growPulse = (pulse, limit) => {
      const t0 = performance.now();
      const tick = () => {
        const ms = performance.now() - t0;
        const th = limit || sendTimer.threshold;
        // Sigue creciendo mientras se mantenga pulsado, sin tope de raya.
        pulse.style.width = `${Math.min(pulseBase[0] + (pulseBase[1] * ms) / th, 240)}px`;
        pulse.className = ms >= th ? 'dash pulse' : 'dot pulse';
        raf = requestAnimationFrame(tick);
      };
      tick();
    };

    // Primera lección del curso: qué es un punto y qué es una raya. En Envío se
    // prueba ahí mismo, sin que cuente. El margen es amplio y fijo: solo se aprende
    // el ritmo de lo que sale bien, para que fallar no lo ponga más difícil.
    const TRIAL_MS = 280;
    const coach = (it, next) => {
      const dot = it.morse === '.';
      if (run.mode === 'receive') {
        mean.textContent = dot ? 'Un sonido corto es un punto. Si no lo oyes, sube el volumen.' : 'Un sonido largo es una raya.';
        return;
      }
      mean.textContent = dot ? 'Toque corto: un punto. Pruébalo.' : 'Mantener: una raya. Pruébalo.';
      const sentEl = h('div', { class: 'sent' });
      pat.append(sentEl);
      const limit = dot ? TRIAL_MS : Math.max(TRIAL_MS, sendTimer.threshold);
      const pad = sendPad();
      answers.className = 'answers single trial';
      answers.prepend(pad);
      bindKey(pad, {
        enabled: () => pad.isConnected,
        down: () => {
          player.stop();
          const pulse = h('span', { class: 'dot pulse' });
          sentEl.replaceChildren(h('span', { class: 'pattern live' }, pulse));
          growPulse(pulse, limit);
        },
        up: (ms) => {
          stopPulse();
          const el = ms < limit ? '.' : '-';
          const ok = el === it.morse;
          if (ok) sendTimer.learn(ms, el);
          sentEl.replaceChildren(patternEl(el, ok ? 'ok' : 'bad'));
          mean.textContent = ok ? (dot ? '¡Eso es! Un punto.' : '¡Eso es! Una raya.')
            : dot ? 'Ha salido una raya: suelta antes.' : 'Ha salido un punto: mantén más.';
          if (ok) next.classList.add('primary');
        }
      });
    };

    // Presentación de los caracteres nuevos (solo la primera vez).
    const intro = () => {
      const it = run.intro.shift();
      card.className = 'qcard';
      prompt.textContent = it.text.length > 1 && !it.text.startsWith('<') ? 'Nueva palabra' : 'Nuevo carácter';
      mean.textContent = it.meaning;
      sizePattern(it.morse);
      big.textContent = it.text;
      sizeBig(it.text);
      showPattern(it.morse);
      setEye(false);
      q = { item: it };
      answers.className = 'answers single';
      const next = h('button', { class: 'answer', onclick: () => (run.intro.length ? intro() : ask()) }, 'Continuar');
      answers.replaceChildren(next);
      if (L.index === 0) coach(it, next);
      later(play, 250);
    };

    const finish = () => {
      run.finished = true;
      render();
    };

    // Al fallar se espera a que el usuario siga: puede volver a oír su respuesta
    // y la correcta tantas veces como quiera.
    const compare = (mine, end) => {
      const side = (cls, label, text, morse) => h('button', {
        class: 'cmp ' + cls, 'aria-label': `Oír ${label.toLowerCase()}`, onclick: () => playMorse(morse)
      },
        h('span', { class: 'cmp-label' }, icon('play'), label),
        text && h('span', { class: 'cmp-text' + (text.length > 4 ? ' long' : '') }, text),
        patternEl(morse));
      const shown = performance.now();
      const it = q.item;
      answers.className = 'answers compare' + (it.morse.length > 24 ? ' small' : '');
      answers.replaceChildren(
        side('bad', 'Tu respuesta', mine.text, mine.morse),
        side('ok', 'Correcta', it.text, it.morse),
        h('button', {
          class: 'answer primary', onclick: () => {
            // Un toque que iba para el manipulador o el teclado no debe saltarse la corrección.
            if (performance.now() - shown < 450) return;
            player.stop();
            light(false);
            if (end) finish();
            else ask();
          }
        }, end ? 'Ver resultado' : 'Continuar'));
    };

    // Registra la respuesta y muestra la solución. Si acierta, sigue sola.
    const resolve = (ok, mine) => {
      busy = true;
      run.answered++;
      run.log.push(ok);
      Recall.record(store.marks, run.mode, q.item.text, ok);
      save();
      if (ok) {
        run.correct++;
        run.streak++;
      } else {
        run.streak = 0;
        run.missed.set(q.item, (run.missed.get(q.item) || 0) + 1);
        if (run.lives !== null) run.lives--;
      }
      drawStrip();
      drawHearts();
      big.textContent = q.item.text;
      sizeBig(q.item.text);
      big.classList.add('reveal');
      mean.textContent = q.item.meaning;
      if (run.mode === 'send') {
        card.classList.add(ok ? 'ok' : 'bad');
        if (!ok) pat.replaceChildren();
      }
      if (S.vibrate && navigator.vibrate) navigator.vibrate(ok ? 30 : [60, 60, 60]);
      if (!ok) playMorse(q.item.morse);
      const end = run.answered >= L.total || run.lives === 0;
      if (ok) later(end ? finish : ask, REVEAL_MS);
      else compare(mine, end);
    };

    const ask = () => {
      busy = false;
      q = run.next();
      card.className = 'qcard';
      big.classList.remove('reveal');
      mean.textContent = '';
      pat.replaceChildren();
      sizePattern(q.item.morse);
      if (run.mode === 'receive') askReceive();
      else askSend();
    };

    const markChoice = (btn, ok, right) => {
      btn.classList.add(ok ? 'right' : 'wrong');
      if (!ok && right) right.classList.add('right');
    };

    const askReceive = () => {
      const word = q.item.text.length > 1 && !q.item.text.startsWith('<');
      prompt.textContent = word ? 'Identifica la palabra' : 'Identifica el carácter';
      big.textContent = '?';
      big.classList.remove('long');
      setEye(true);
      eyeBtn.onclick = () => { showPattern(q.item.morse, 'muted-pattern'); setEye(false); };
      if (L.kb) {
        // Teclado completo: solo están activas las teclas ya aprendidas.
        const learned = new Set(L.items.map((i) => i.text));
        const keys = {};
        answers.className = 'answers kb';
        answers.replaceChildren(...L.kb.map((row) => h('div', { class: 'kb-row' }, [...row].map((c) => {
          const on = learned.has(c);
          keys[c] = h('button', {
            class: 'key', disabled: !on,
            onclick: (e) => {
              if (busy) return;
              const ok = c === q.item.text;
              markChoice(e.currentTarget, ok, keys[q.item.text]);
              resolve(ok, { text: c, morse: Morse.encode(c) });
            }
          }, c);
          return keys[c];
        }))));
      } else {
        const long = q.options.some((o) => o.text.length > 4);
        const btns = q.options.map((o) => h('button', {
          class: 'answer',
          onclick: (e) => {
            if (busy) return;
            const ok = o === q.item;
            markChoice(e.currentTarget, ok, btns[q.options.indexOf(q.item)]);
            resolve(ok, o);
          }
        }, o.text));
        answers.className = `answers n${q.options.length}${long ? ' long' : ''}`;
        answers.replaceChildren(...btns);
      }
      later(play, 300);
    };

    const askSend = () => {
      prompt.textContent = 'Enviar señal';
      big.textContent = q.item.text;
      sizeBig(q.item.text);
      const judge = new Morse.SendJudge(q.item.morse);
      let hinted = false;
      let idle = null;
      const sentEl = h('div', { class: 'sent' });
      const startPulse = () => {
        const m = judge.morse();
        const row = m ? patternEl(m, 'live') : h('span', { class: 'pattern live' });
        // Mismo carácter: el pulso se añade a la última letra; si no, empieza una nueva.
        const letter = judge.current ? row.lastElementChild : h('span', { class: 'letter' });
        if (!judge.current) {
          if (m) row.append(h('span', { class: 'gap' }));
          row.append(letter);
        }
        const pulse = h('span', { class: 'dot pulse' });
        letter.append(pulse);
        (hinted ? sentEl : pat).replaceChildren(row);
        growPulse(pulse);
      };
      const draw = (st) => {
        const m = judge.morse();
        if (!hinted || st) pat.replaceChildren(m ? patternEl(m, st || 'live') : '');
        else pat.replaceChildren(patternEl(q.item.morse, 'muted-pattern'), sentEl);
        if (hinted && !st) sentEl.replaceChildren(m ? patternEl(m, 'live') : '');
      };
      setEye(true, true);
      eyeBtn.onclick = () => { hinted = true; setEye(false); draw(); };
      const pad = sendPad();
      answers.className = 'answers single';
      answers.replaceChildren(pad);
      bindKey(pad, {
        // La barra espaciadora se escucha en toda la página: solo vale el de la pregunta actual.
        enabled: () => !busy && pad.isConnected,
        down: () => { clearTimeout(idle); startPulse(); },
        up: (ms) => {
          stopPulse();
          const st = judge.feed(sendTimer.classify(ms));
          if (st === 'progress') {
            draw();
            // Si se deja a medias, cuenta como fallo.
            idle = setTimeout(() => { if (!busy && pad.isConnected) resolve(false, { morse: judge.morse() }); }, Math.max(1500, 7 * sendTimer.dot));
            timers.push(idle);
          } else if (st === 'ok') {
            draw('ok');
            resolve(true);
          } else {
            resolve(false, { morse: judge.morse() });
          }
        }
      });
    };

    if (run.intro.length) intro();
    else ask();
  }

  // Ajustes rápidos dentro de la sesión.
  function quickSettings() {
    const slider = (key, label, min, max, step, fmt) => {
      const out = h('span', { class: 'val' }, fmt(S[key]));
      return h('label', { class: 'field' }, h('span', { class: 'row between' }, label, out),
        h('input', {
          type: 'range', min, max, step, value: S[key],
          oninput: (e) => {
            S[key] = +e.target.value;
            if (key === 'wpm' && S.eff > S.wpm) S.eff = S.wpm;
            if (key === 'eff' && S.eff > S.wpm) S.wpm = S.eff;
            out.textContent = fmt(S[key]);
            save();
          }
        }));
    };
    const close = () => sheet.remove();
    const sheet = h('div', { class: 'sheet-back', onclick: (e) => { if (e.target === sheet) close(); } },
      h('div', { class: 'sheet' },
        h('h2', {}, 'Ajustes'),
        slider('wpm', 'Velocidad de caracteres', 5, 60, 1, (v) => `${v} ppm`),
        slider('eff', 'Velocidad efectiva', 3, 60, 1, (v) => `${v} ppm`),
        slider('freq', 'Tono', 300, 1200, 10, (v) => `${v} Hz`),
        slider('volume', 'Volumen', 0.05, 1, 0.05, (v) => `${Math.round(v * 100)} %`),
        h('button', { class: 'btn primary', onclick: close }, 'Listo')));
    document.body.append(sheet);
    onCleanup(close);
  }

  const RESULT_TITLE = {
    learn: ['Lección superada', 'Lección no superada'],
    review: ['Repaso superado', 'Repaso no superado'],
    challenge: ['Desafío superado', 'Desafío no superado']
  };

  function resultMessage(pct, outOfLives) {
    if (outOfLives) return 'Te has quedado sin vidas. Repasa y vuelve a intentarlo.';
    if (pct === 100) return 'Perfecto, lo tienes dominado.';
    if (pct >= 90) return 'Buen trabajo. Repetirla te ayudará a afianzarlo.';
    if (pct >= Course.PASS) return 'Un poco más de práctica y saldrá solo.';
    return `Necesitas un ${Course.PASS} % de aciertos para superar la sesión. Vuelve a intentarlo.`;
  }

  // Anillo de progreso con el porcentaje de aciertos.
  function ring(pct) {
    const r = 54;
    const c = 2 * Math.PI * r;
    const el = h('div', { class: 'ring' });
    el.innerHTML = `<svg viewBox="0 0 128 128"><circle cx="64" cy="64" r="${r}" class="ring-track"/>` +
      `<circle cx="64" cy="64" r="${r}" class="ring-fill" stroke-dasharray="${(c * pct) / 100} ${c}" transform="rotate(-90 64 64)"/></svg>`;
    return el;
  }

  // Subsección entera superada en recepción con buena media, sin haber propuesto
  // aún subir la velocidad por ella.
  function masteredSub(sub) {
    if (store.offers[sub.id] || S.wpm >= 60 && S.eff >= 60) return false;
    if (!sub.lessons.every((l) => done(l, 'receive'))) return false;
    return sub.lessons.reduce((a, l) => a + best(l, 'receive'), 0) / sub.lessons.length >= 90;
  }

  function speedOffer(run) {
    const sub = run.lesson.sub;
    const to = Recall.fasterSpeed(S.wpm, S.eff);
    const answer = (yes) => {
      run.offer = false;
      store.offers[sub.id] = true;
      if (yes) Object.assign(S, to);
      save();
      box.remove();
      if (yes) toast(`Velocidad: ${to.eff} ppm. Puedes cambiarla en Ajustes.`);
    };
    const box = h('section', { class: 'offer' },
      h('strong', {}, `Dominas «${sub.title}»`),
      h('p', {}, S.eff < S.wpm
        ? `¿Subes de ${S.eff} a ${to.eff} palabras por minuto? Los caracteres suenan igual, con menos pausa entre ellos.`
        : `¿Subes de ${S.wpm} a ${to.wpm} palabras por minuto?`),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => answer(false) }, 'Ahora no'),
        h('button', { class: 'btn', onclick: () => answer(true) }, `Subir a ${to.eff}`)));
    return box;
  }

  // Lo fallado en la sesión, de más a menos. Al tocarlo suena.
  function missedList(run) {
    const top = [...run.missed].sort((a, b) => b[1] - a[1]).slice(0, 6);
    return h('div', { class: 'missed' },
      h('p', { class: 'muted small' }, 'Te han costado. Toca para oírlos:'),
      h('div', { class: 'missed-row' }, top.map(([it, n]) => h('button', {
        class: 'chip', 'aria-label': `${it.text}, ${n} ${n === 1 ? 'fallo' : 'fallos'}`, onclick: () => playMorse(it.morse)
      }, it.text, n > 1 && h('span', { class: 'muted' }, `×${n}`)))));
  }

  function renderResult(run) {
    const L = run.lesson;
    const outOfLives = run.lives === 0;
    const pct = Course.percent(run.correct, run.answered);
    const ok = Course.passed(run.correct, run.answered, outOfLives);
    if (!run.saved) {
      run.saved = true;
      const key = `${L.id}:${run.mode}`;
      const score = outOfLives ? Math.min(pct, Course.PASS - 1) : pct;
      if (!(store.progress[key] >= score)) store.progress[key] = score;
      run.passed = ok;
      run.offer = ok && run.mode === 'receive' && masteredSub(L.sub);
      save();
      bumpStreak();
    }
    const next = ok && COURSE.lessons[L.index + 1];
    view.append(h('div', { class: 'lesson result-screen' },
      lessonHeader(run),
      h('div', { class: 'result-body' + (run.offer ? ' with-offer' : '') },
        h('h2', {}, RESULT_TITLE[L.type][ok ? 0 : 1]),
        h('div', { class: 'ring-wrap' }, ring(pct),
          h('div', { class: 'ring-text' },
            h('strong', {}, `${pct}%`),
            h('span', {}, `${run.correct} / ${run.answered} Correctas`))),
        run.offer ? speedOffer(run) : h('p', { class: 'result-msg' }, resultMessage(pct, outOfLives)),
        run.missed.size > 0 && missedList(run)),
      h('div', { class: 'result-actions' },
        ok
          ? h('button', { class: 'answer', onclick: () => startLesson(L, run.mode) }, 'Reintentar')
          : h('button', { class: 'answer', onclick: toCourse }, 'Lecciones'),
        !ok ? h('button', { class: 'answer primary', onclick: () => startLesson(L, run.mode) }, 'Reintentar')
          : next ? h('button', { class: 'answer primary', onclick: () => startLesson(next, run.mode) },
            'Siguiente', h('span', { class: 'next-name' }, next.title))
            : h('button', { class: 'answer primary', onclick: toCourse }, 'Terminar'))));
  }

  // Zona que se pulsa para transmitir, en las sesiones y en Envío libre.
  function sendPad() {
    return h('button', { class: 'pad', 'aria-label': 'Manipulador: toque corto, punto; mantener, raya' },
      h('span', {}, 'Toque corto: punto'), h('span', {}, 'Mantener: raya'));
  }

  // Conecta un botón como manipulador: tono y salidas mientras está pulsado,
  // y avisa con la duración de cada pulsación. También con la barra espaciadora.
  function bindKey(pad, opts) {
    let downAt = null;
    // La vibración se pide a tramos cortos que se renuevan mientras dura la
    // pulsación: no tiene límite de longitud y, si el móvil no llegara a
    // avisar de que se ha soltado, se apaga sola en un momento.
    let buzz = null;
    const buzzOn = () => {
      if (!S.out.vibrate || !navigator.vibrate) return;
      navigator.vibrate(400);
      buzz = setInterval(() => navigator.vibrate(400), 300);
    };
    const buzzOff = () => {
      if (buzz === null) return;
      clearInterval(buzz);
      buzz = null;
      navigator.vibrate(0);
    };
    const down = (e) => {
      if (opts.enabled && !opts.enabled()) return;
      if (e) e.preventDefault();
      if (downAt !== null) return;
      downAt = performance.now();
      pad.classList.add('down');
      if (S.out.sound) player.toneOn(S.freq, S.volume, S.wave);
      buzzOn();
      light(true);
      if (opts.down) opts.down();
    };
    const up = (e) => {
      if (e && e.cancelable) e.preventDefault();
      if (downAt === null) return;
      const ms = performance.now() - downAt;
      downAt = null;
      pad.classList.remove('down');
      player.toneOff();
      buzzOff();
      light(false);
      opts.up(ms);
    };
    pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); down(e); });
    pad.addEventListener('pointerup', up);
    pad.addEventListener('pointercancel', up);
    // Cualquier otra forma de perder el dedo o la ventana también suelta la tecla.
    pad.addEventListener('lostpointercapture', up);
    const hide = () => { if (document.hidden) up(); };
    window.addEventListener('blur', up);
    document.addEventListener('visibilitychange', hide);
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
    const kd = (e) => {
      if (e.code !== 'Space' || e.repeat || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      down(e);
    };
    const ku = (e) => { if (e.code === 'Space') up(e); };
    document.addEventListener('keydown', kd);
    document.addEventListener('keyup', ku);
    onCleanup(() => {
      document.removeEventListener('keydown', kd);
      document.removeEventListener('keyup', ku);
      window.removeEventListener('blur', up);
      document.removeEventListener('visibilitychange', hide);
      player.toneOff();
      buzzOff();
      light(false);
    });
  }

  // ------------------------------------------------------------ Manipulador

  function makeKey(opts) {
    const live = h('div', { class: 'key-live' });
    const text = h('div', { class: 'key-text' });
    const keyer = new Morse.Keyer({
      unitMs: 1200 / S.sendWpm,
      onChange: (st) => {
        live.replaceChildren(st.morse ? patternEl(st.morse) : h('span', { class: 'muted' }, 'Pulsa la tecla'));
        text.textContent = st.text;
        if (opts.onChange) opts.onChange(st);
      },
      onIdle: opts.onIdle
    });
    const pad = sendPad();
    bindKey(pad, {
      down: () => keyer.down(performance.now()),
      up: () => keyer.up(performance.now())
    });
    onCleanup(() => keyer.reset());
    const el = h('div', { class: 'keyer' },
      live, text, pad,
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost small', onclick: () => keyer.reset() }, 'Borrar'),
        h('span', { class: 'muted small' }, 'Se adapta a tu velocidad · también con la barra espaciadora')));
    keyer.emit();
    return { el, keyer };
  }

  // ------------------------------------------------------------ Práctica

  const SOURCES = [{ id: 'learned', title: 'Lo aprendido en el curso' }, { id: 'weak', title: 'Lo que más fallas' }]
    .concat(COURSE.sections.map((s) => ({ id: s.id, title: s.title })));

  // Lo que más se falla al escuchar, en cualquier parte del curso.
  function weakItems() {
    return Recall.weakest(store.marks, 'receive', Object.values(COURSE.items), 10);
  }

  function sourceItems(id) {
    if (id === 'weak') {
      const w = weakItems();
      return w.length ? w : sourceItems('learned');
    }
    if (id === 'learned') {
      const l = learnedItems();
      return l.length ? l : COURSE.sections[0].items.slice(0, 4);
    }
    return COURSE.sections.find((s) => s.id === id).items;
  }

  function renderPractice() {
    const tabs = h('div', { class: 'tabs' },
      [['receive', 'Recepción'], ['groups', 'Grupos'], ['send', 'Envío libre']].map(([id, t]) =>
        h('button', {
          class: state.practiceTab === id ? 'active' : '',
          onclick: () => { state.practiceTab = id; render(); }
        }, t)));
    view.append(h('div', { class: 'page-outputs' }, outputsBar()), tabs);
    const card = h('section', { class: 'card' });
    view.append(card);
    ({ receive: practiceReceive, groups: practiceGroups, send: practiceSend })[state.practiceTab](card);
  }

  function sourceSelect(onchange) {
    state.practiceSource = state.practiceSource || 'learned';
    const note = h('span', { class: 'muted small source-note' });
    const describe = () => {
      const src = state.practiceSource;
      const w = src === 'weak' ? weakItems() : [];
      if (w.length) note.textContent = w.map((i) => i.text).join(' · ');
      else if (src !== 'weak' && src !== 'learned') note.textContent = '';
      else if (!learnedItems().length) {
        const names = sourceItems('learned').map((i) => i.text);
        note.textContent = `Aún no has superado ninguna lección: practicas con las primeras letras, ${names.slice(0, -1).join(', ')} y ${names.at(-1)}.`;
      } else note.textContent = src === 'weak' ? 'No tienes fallos recientes: practicas lo aprendido.' : '';
    };
    describe();
    return h('label', { class: 'field' }, 'Contenido',
      h('select', { onchange: (e) => { state.practiceSource = e.target.value; describe(); onchange(); } },
        SOURCES.map((s) => h('option', { value: s.id, selected: s.id === state.practiceSource }, s.title))), note);
  }

  function practiceReceive(card) {
    const stats = { ok: 0, total: 0 };
    let current = null;
    const statEl = h('p', { class: 'muted' });
    const fb = h('div', { class: 'feedback-inline' });
    const input = h('input', {
      class: 'answer-input', type: 'text', autocomplete: 'off', autocapitalize: 'characters',
      spellcheck: 'false', placeholder: 'Escribe lo que oyes',
      onkeydown: (e) => { if (e.key === 'Enter') check(); }
    });
    const updateStats = () => {
      statEl.textContent = `Aciertos: ${stats.ok} / ${stats.total}` +
        (stats.total ? ` (${Math.round((stats.ok / stats.total) * 100)} %)` : '');
    };
    const nextItem = () => {
      const items = sourceItems(state.practiceSource);
      let it;
      do { it = items[Math.floor(Math.random() * items.length)]; } while (items.length > 1 && it === current);
      current = it;
      input.value = '';
      fb.replaceChildren();
      input.focus();
      playMorse(current.morse);
    };
    const check = () => {
      if (!current) return nextItem();
      if (!input.value.trim()) return;
      const ok = Course.sameText(input.value, current.text);
      stats.total++;
      Recall.record(store.marks, 'receive', current.text, ok);
      save();
      if (ok) stats.ok++;
      updateStats();
      fb.className = 'feedback-inline ' + (ok ? 'ok' : 'bad');
      fb.replaceChildren(icon(ok ? 'check' : 'close'), h('strong', {}, current.text), patternEl(current.morse));
      current = null;
      if (ok) setTimeout(() => { if (!current && document.body.contains(input)) nextItem(); }, 900);
    };
    updateStats();
    card.append(
      h('p', {}, 'Escucha un elemento al azar y escríbelo. Pulsa Intro para comprobar.'),
      sourceSelect(() => { current = null; }),
      h('div', { class: 'row center' },
        h('button', { class: 'play-btn big', 'aria-label': 'Reproducir', onclick: () => (current ? playMorse(current.morse) : nextItem()) }, icon('play'))),
      input,
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: check }, 'Comprobar'),
        h('button', { class: 'btn', onclick: nextItem }, 'Siguiente')),
      fb, statEl);
  }

  function practiceGroups(card) {
    state.groupCount = state.groupCount || 5;
    const out = h('div', {});
    const input = h('textarea', {
      class: 'answer-input', rows: 3, autocomplete: 'off', autocapitalize: 'characters',
      spellcheck: 'false', placeholder: 'Copia aquí los grupos'
    });
    let text = '';
    const generate = () => {
      const chars = sourceItems(state.practiceSource).filter((i) => i.text.length === 1).map((i) => i.text);
      const pool = chars.length ? chars : ['E', 'T', 'A', 'N'];
      const groups = [];
      for (let g = 0; g < state.groupCount; g++) {
        let w = '';
        for (let c = 0; c < 5; c++) w += pool[Math.floor(Math.random() * pool.length)];
        groups.push(w);
      }
      text = groups.join(' ');
      input.value = '';
      out.replaceChildren();
      playMorse(Morse.encode(text));
    };
    const check = () => {
      if (!text) return;
      const want = text.replace(/\s/g, '');
      const got = Morse.normalize(input.value).replace(/\s/g, '');
      let ok = 0;
      const marks = [...want].map((c, i) => {
        const hit = got[i] === c;
        if (hit) ok++;
        return h('span', { class: hit ? 'hit' : 'miss' }, c);
      });
      const spaced = [];
      marks.forEach((m, i) => { if (i && i % 5 === 0) spaced.push(' '); spaced.push(m); });
      out.replaceChildren(
        h('p', { class: 'groups' }, spaced),
        h('p', {}, `${ok} de ${want.length} caracteres correctos (${Math.round((ok / want.length) * 100)} %)`));
    };
    card.append(
      h('p', {}, 'Copia grupos de 5 caracteres aleatorios, como en el método Koch. Solo se usan caracteres sueltos.'),
      sourceSelect(() => {}),
      h('label', { class: 'field' }, 'Número de grupos',
        h('input', { type: 'number', min: 1, max: 20, value: state.groupCount, onchange: (e) => { state.groupCount = Math.max(1, Math.min(20, +e.target.value || 5)); } })),
      h('button', { class: 'btn primary block', onclick: generate }, 'Nuevos grupos'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => text && playMorse(Morse.encode(text)) }, 'Repetir'),
        h('button', { class: 'btn ghost', onclick: () => player.stop() }, 'Parar')),
      input,
      h('button', { class: 'btn primary block', onclick: check }, 'Corregir'),
      out);
  }

  function practiceSend(card) {
    const key = makeKey({});
    card.append(
      h('p', {}, 'Transmite libremente: el texto se decodifica al momento. Una pausa larga separa palabras.'),
      key.el);
  }

  // ------------------------------------------------------------ Traductor

  function renderTranslator() {
    const output = h('div', { class: 'translation' });
    let morse = '';
    const input = h('textarea', {
      class: 'answer-input', rows: 4, placeholder: 'Escribe texto o código Morse (. - /)',
      value: state.translatorText || '',
      oninput: () => update()
    });
    const update = () => {
      const v = input.value;
      state.translatorText = v;
      output.replaceChildren();
      if (!v.trim()) { morse = ''; return; }
      if (Morse.isMorse(v)) {
        morse = Morse.cleanMorse(v).trim().replace(/\s*[/|]\s*/g, ' / ');
        output.append(h('div', { class: 'out-text' }, Morse.decode(morse)));
      } else {
        morse = Morse.encode(v);
        output.append(h('div', { class: 'out-morse' }, morse), patternEl(morse));
      }
    };
    const playBtn = h('button', {
      class: 'btn primary', onclick: () => {
        if (player.playing) return player.stop();
        if (!morse) return;
        if (!S.out.sound && !S.out.vibrate && !S.out.flash && !S.out.torch) {
          return toast('Activa al menos una salida: sonido, vibración, pantalla o linterna.');
        }
        playBtn.replaceChildren(icon('stop'), 'Parar');
        playMorse(morse).then(() => { playBtn.replaceChildren(icon('play'), 'Reproducir'); });
      }
    }, icon('play'), 'Reproducir');
    view.append(
      h('section', { class: 'card' },
        input,
        output,
        h('p', { class: 'muted small' }, 'Elige cómo transmitir:'),
        outputsBar(),
        h('div', { class: 'row' },
          playBtn,
          h('button', {
            class: 'btn ghost', onclick: (e) => {
              const btn = e.currentTarget;
              const txt = Morse.isMorse(input.value) ? Morse.decode(morse) : morse;
              if (txt && navigator.clipboard) navigator.clipboard.writeText(txt).then(() => { btn.replaceChildren(icon('check'), 'Copiado'); });
            }
          }, icon('copy'), 'Copiar')),
        h('p', { class: 'muted small' }, 'Los prosignos se escriben entre < >, por ejemplo <SK> o <AR>. La linterna funciona en Chrome para Android; en iPhone no está disponible.')));
    update();
  }

  // ------------------------------------------------------------ Utilidades

  function renderUtils() {
    state.utilTab = state.utilTab || 'translator';
    view.append(
      h('div', { class: 'tabs' }, [['translator', 'Traductor'], ['table', 'Tabla']].map(([id, t]) =>
        h('button', {
          class: state.utilTab === id ? 'active' : '',
          onclick: () => { state.utilTab = id; render(); }
        }, t))));
    (state.utilTab === 'translator' ? renderTranslator : renderTable)();
  }

  // ------------------------------------------------------------ Tabla

  function renderTable() {
    const groups = [
      ['Letras', 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'.split('')],
      ['Números', '1234567890'.split('')],
      ['Puntuación', Object.keys(Morse.CHARS).filter((c) => !/[A-ZÑ0-9]/.test(c))],
      ['Prosignos: cómo suenan', Object.keys(Morse.PROSIGNS).map((p) => `<${p}>`)]
    ];
    for (const [title, chars] of groups) {
      view.append(h('section', { class: 'card' },
        h('h2', {}, title),
        // Las letras caben de tres en tres; el resto, con códigos más largos, de dos en dos.
        h('div', { class: title === 'Letras' ? 'grid' : 'grid two' }, chars.map((c) => {
          const m = Morse.encode(c);
          return h('button', {
            class: 'cell', title: Course.MEANINGS[c] || '',
            onclick: (e) => {
              const cell = e.currentTarget;
              cell.classList.add('playing');
              playMorse(m, { sound: true, vibrate: false, onSegment: null }).then(() => cell.classList.remove('playing'));
            }
          }, h('span', { class: 'cell-char' }, c.replace(/[<>]/g, '')), patternEl(m));
        }))));
    }
    const glossary = (title, keys) => h('section', { class: 'card' },
      h('h2', {}, title),
      h('dl', { class: 'glossary' }, keys.map((k) => [
        h('dt', {}, h('button', { class: 'link', onclick: () => playMorse(Morse.encode(k), { sound: true, vibrate: false, onSegment: null }) }, k.replace(/[<>]/g, ''))),
        h('dd', {}, Course.MEANINGS[k])
      ])));
    const items = Object.keys(Course.MEANINGS);
    view.append(
      glossary('Prosignos: qué significan', items.filter((k) => k.startsWith('<'))),
      glossary('Códigos Q', items.filter((k) => /^Q[A-Z]{2}$/.test(k))),
      glossary('Abreviaturas CW', ['CQ', 'DE', '73', 'TNX', 'PSE', 'AGN', 'UR', 'RST', 'ES', 'OM', 'YL', 'FB', 'GM', 'GE', 'HI', 'WX', 'RIG', 'ANT']));
  }

  // ------------------------------------------------------------ Ajustes

  // ------------------------------------------------------------ Recordatorio

  // Deja programados en el móvil los avisos de los próximos días. Se llama al
  // abrir la app, al volver a ella y al terminar una sesión, para que no avise
  // el día que ya has practicado.
  function scheduleReminder() {
    if (!NativeApp) return Promise.resolve();
    const R = S.reminder;
    const ids = Reminder.ids();
    if (!R.on) return NativeApp.reminder.cancel(ids).catch(() => {});
    const plan = Reminder.plan({
      hour: R.hour, minute: R.minute,
      doneToday: !!store.streak && store.streak.last === dayKey(),
      streak: dayStreak()
    });
    return NativeApp.reminder.schedule(plan, ids).catch(() => {});
  }

  function reminderCard() {
    const body = h('div', {});
    const card = h('section', { class: 'card' }, h('h2', {}, 'Recordatorio diario'), body);
    if (!NativeApp) {
      body.append(h('p', { class: 'muted small' }, 'El recordatorio diario está en la app de Android.'));
      return card;
    }
    const R = S.reminder;
    const draw = () => {
      const time = h('input', {
        type: 'time', class: 'time-input', value: Reminder.timeText(R.hour, R.minute),
        onchange: (e) => {
          const t = Reminder.parseTime(e.target.value);
          if (!t) return;
          Object.assign(R, t);
          save();
          if (R.on) scheduleReminder().then(() => toast(`Recordatorio a las ${Reminder.timeText(R.hour, R.minute)}`));
        }
      });
      body.replaceChildren(
        h('label', { class: 'toggle' },
          h('input', {
            type: 'checkbox', checked: R.on,
            onchange: (e) => { const box = e.target; setOn(box.checked).then((ok) => { if (!ok) box.checked = R.on; }); }
          }),
          h('span', {}, h('strong', {}, 'Avisarme cada día'),
            h('small', { class: 'muted' }, 'Salvo si ya has practicado. Funciona sin conexión.'))),
        h('label', { class: 'time-row' }, h('strong', {}, 'Hora'), time),
        h('button', {
          class: 'btn small ghost', onclick: () => ensurePermission()
            .then((ok) => ok && NativeApp.reminder.test().then(() => toast('El aviso llegará en unos segundos.')))
        }, 'Probar aviso'));
    };
    const ensurePermission = () => NativeApp.reminder.permission()
      .then((p) => (p === 'granted' ? p : NativeApp.reminder.requestPermission()))
      .then((p) => {
        if (p !== 'granted') toast('Sin permiso no hay avisos. Actívalo en Ajustes del móvil → Apps → Morse → Notificaciones.');
        return p === 'granted';
      }, () => false);
    const setOn = (on) => (on ? ensurePermission() : Promise.resolve(true)).then((ok) => {
      if (!ok) return false;
      R.on = on;
      save();
      return scheduleReminder().then(() => {
        toast(on ? `Recordatorio activado a las ${Reminder.timeText(R.hour, R.minute)}` : 'Recordatorio desactivado');
        return true;
      });
    });
    draw();
    return card;
  }

  // ------------------------------------------------------------ Copia de seguridad

  function backupCard() {
    const body = h('div', {});
    const card = h('section', { class: 'card' }, h('h2', {}, 'Copia de seguridad'), body);

    const copyText = (area, done) => {
      area.select();
      const ok = () => { toast(done); };
      const fail = () => toast('Mantén pulsado el código y elige Copiar.');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(area.value).then(ok, fail);
      else if (document.execCommand && document.execCommand('copy')) ok();
      else fail();
    };

    const exportView = () => {
      const code = Backup.encode(store);
      const area = h('textarea', { class: 'answer-input code', rows: 4, readonly: true, value: code });
      body.replaceChildren(
        h('p', { class: 'muted small' }, 'Copia este código y pégalo en ', h('strong', {}, 'Importar'),
          ' en la otra app (por ejemplo, de la web a la app Android).'),
        area,
        h('button', { class: 'btn primary block', onclick: () => copyText(area, 'Código copiado') }, 'Copiar código'),
        ...(NativeApp ? [] : [h('button', {
          class: 'btn block', onclick: () => {
            const a = h('a', {
              href: URL.createObjectURL(new Blob([Backup.toJSON(store)], { type: 'application/json' })),
              download: `morse-progreso-${dayKey()}.json`
            });
            document.body.append(a);
            a.click();
            a.remove();
          }
        }, 'Descargar archivo')]),
        h('button', { class: 'btn ghost block', onclick: start }, 'Volver'));
      copyText(area, 'Código copiado');
    };

    const apply = (text) => {
      let data;
      try { data = Backup.decode(text); } catch (e) { toast(e.message); return; }
      const sum = Backup.summary(data, (v) => v >= Course.PASS);
      const when = data.exported ? ` del ${new Date(data.exported).toLocaleDateString('es-ES')}` : '';
      if (!confirm(`La copia${when} tiene ${sum.sessions} sesiones (${sum.passed} superadas) y una racha de ${sum.streak} días.

` +
        'Se combinará con lo que ya tienes: de cada sesión se queda la mejor nota. ¿Importar?')) return;
      const merged = Backup.merge(store, data);
      // S apunta a store.settings: se cambia su contenido sin sustituir el objeto.
      for (const k of Object.keys(S)) delete S[k];
      Object.assign(S, DEFAULTS, merged.settings);
      S.out = Object.assign({}, DEFAULTS.out, merged.settings.out, { torch: false });
      S.reminder = Object.assign({}, DEFAULTS.reminder, merged.settings.reminder);
      store.progress = merged.progress;
      store.streak = merged.streak;
      store.marks = merged.marks;
      save();
      applyTheme();
      scheduleReminder();
      state.sel = undefined;
      render();
      toast('Progreso importado');
    };

    const importView = () => {
      const area = h('textarea', { class: 'answer-input code', rows: 4, placeholder: 'Pega aquí el código' });
      const file = h('input', {
        type: 'file', accept: '.json,.txt,application/json,text/plain', class: 'hidden',
        onchange: () => { const f = file.files[0]; if (f) f.text().then(apply); }
      });
      body.replaceChildren(
        h('p', { class: 'muted small' }, 'Pega el código que copiaste en la otra app o elige el archivo descargado.'),
        area,
        h('button', { class: 'btn primary block', onclick: () => apply(area.value) }, 'Importar código'),
        file,
        h('button', { class: 'btn block', onclick: () => file.click() }, 'Elegir archivo'),
        h('button', { class: 'btn ghost block', onclick: start }, 'Volver'));
      area.focus();
    };

    function start() {
      body.replaceChildren(
        h('p', { class: 'muted small' }, 'Pasa tu progreso, racha y ajustes entre la web y la app Android, o guárdalo por si cambias de móvil.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: exportView }, 'Exportar'),
          h('button', { class: 'btn', onclick: importView }, 'Importar')));
    }
    start();
    return card;
  }

  function renderSettings() {
    const refs = {};
    const sync = () => {
      for (const [k, r] of Object.entries(refs)) {
        r.input.value = S[k];
        r.out.textContent = r.fmt(S[k]);
      }
    };
    const slider = (key, label, min, max, step, fmt) => {
      const out = h('span', { class: 'val' }, fmt(S[key]));
      const input = h('input', {
        type: 'range', min, max, step, value: S[key],
        oninput: (e) => {
          S[key] = +e.target.value;
          // La velocidad efectiva nunca supera la de caracteres.
          if (key === 'wpm' && S.eff > S.wpm) S.eff = S.wpm;
          if (key === 'eff' && S.eff > S.wpm) S.wpm = S.eff;
          save();
          sync();
        }
      });
      refs[key] = { input, out, fmt };
      return h('label', { class: 'field' }, h('span', { class: 'row between' }, label, out), input);
    };
    const toggle = (key, label, desc) => h('label', { class: 'toggle' },
      h('input', { type: 'checkbox', checked: S[key], onchange: (e) => { S[key] = e.target.checked; save(); } }),
      h('span', {}, h('strong', {}, label), desc && h('small', { class: 'muted' }, desc)));
    const choice = (key, label, opts, after) => h('label', { class: 'field' }, label,
      h('select', {
        onchange: (e) => { S[key] = e.target.value; save(); if (after) after(); }
      }, opts.map(([v, t]) => h('option', { value: v, selected: S[key] === v }, t))));
    view.append(
      h('section', { class: 'card' },
        h('h2', {}, 'Apariencia'),
        choice('theme', 'Tema', [['midnight', 'Medianoche'], ['slate', 'Pizarra']], applyTheme)),
      h('section', { class: 'card' },
        h('h2', {}, 'Sonido'),
        choice('wave', 'Timbre', [['clear', 'Nítido (para móvil)'], ['sine', 'Suave (onda pura)']]),
        slider('wpm', 'Velocidad de caracteres', 5, 60, 1, (v) => `${v} ppm`),
        slider('eff', 'Velocidad efectiva (Farnsworth)', 3, 60, 1, (v) => `${v} ppm`),
        h('p', { class: 'muted small' }, 'Aprender con caracteres rápidos y más espacio entre ellos ayuda a reconocer el sonido de cada letra en vez de contar puntos y rayas.'),
        slider('freq', 'Tono', 300, 1200, 10, (v) => `${v} Hz`),
        slider('volume', 'Volumen', 0.05, 1, 0.05, (v) => `${Math.round(v * 100)} %`),
        h('button', { class: 'btn', onclick: () => playMorse(Morse.encode('PARIS')) }, icon('play'), 'Probar con «PARIS»'),
        h('p', { class: 'muted small' }, 'En iPhone, el interruptor de silencio también silencia la app.')),
      h('section', { class: 'card' },
        h('h2', {}, 'Salidas'),
        h('p', { class: 'muted small' }, 'Cómo se transmite el Morse. También puedes cambiarlas durante una lección con los botones que hay debajo de la tarjeta.'),
        outputsBar(),
        !NativeApp && h('p', { class: 'muted small' }, 'La linterna pide permiso de cámara y solo funciona en Android.')),
      h('section', { class: 'card' },
        h('h2', {}, 'Envío'),
        slider('sendWpm', 'Velocidad de envío inicial', 4, 40, 1, (v) => `${v} ppm`),
        h('p', { class: 'muted small' }, 'Punto de partida para distinguir puntos de rayas. Después la app se adapta sola a tu forma de manipular.')),
      reminderCard(),
      backupCard(),
      h('section', { class: 'card' },
        h('h2', {}, 'Curso'),
        toggle('vibrate', 'Vibrar al responder', 'Una vibración corta al acertar y tres al fallar.'),
        toggle('unlockAll', 'Desbloquear todo', 'Acceder a cualquier lección sin completar las anteriores.'),
        h('button', {
          class: 'btn danger', onclick: () => {
            if (confirm('¿Borrar todo el progreso del curso?')) { store.progress = {}; store.marks = {}; store.offers = {}; save(); render(); }
          }
        }, 'Reiniciar progreso')),
      h('p', { class: 'muted small center' }, 'Código Morse Completo · gratis, sin anuncios y de código libre (MIT)'));
  }

  // ------------------------------------------------------------ Inicio

  // La app decide dónde empieza cada pantalla: al recargar no se recupera el desplazamiento.
  history.scrollRestoration = 'manual';
  applyTheme();
  render();

  // Apagar la linterna si la app pasa a segundo plano.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && torch.ready) {
      player.stop();
      torch.release();
      S.out.torch = false;
      document.querySelectorAll('.out-btn[aria-label="Linterna"]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    }
  });

  if (NativeApp) {
    // La APK ya lleva todos los archivos: no hace falta service worker.
    scheduleReminder();
    NativeApp.onResume(() => {
      scheduleReminder();
      // Al volver otro día, que la racha y el progreso estén al día.
      if (state.route === 'course') render();
    });
    // Atrás: cierra la hoja abierta, sale de la lección o vuelve a Lecciones.
    NativeApp.onBack(() => {
      const sheet = document.querySelector('.sheet-back');
      if (sheet) sheet.remove();
      else if (state.route === 'lesson') leaveLesson();
      else if (state.route !== 'course') go('course');
      else NativeApp.exit();
    });
  } else if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
