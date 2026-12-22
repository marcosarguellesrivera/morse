// Memoria de aciertos y fallos por elemento, para insistir en lo que más cuesta.
// Cada marca es una cadena con los últimos resultados: «1» acierto, «0» fallo.
(function (root) {
  'use strict';

  const KEEP = 10;
  // A partir de aquí se considera que un elemento cuesta.
  const WEAK = 0.2;
  const valid = (s) => typeof s === 'string' && /^[01]+$/.test(s);
  const keyOf = (mode, text) => `${mode}:${text}`;

  function record(marks, mode, text, ok) {
    const k = keyOf(mode, text);
    marks[k] = ((valid(marks[k]) ? marks[k] : '') + (ok ? '1' : '0')).slice(-KEEP);
  }

  // De 0 (sin fallos recientes o sin datos) a casi 1 (falla siempre). Con pocos
  // datos pesa menos: un único fallo suelto da 0,5.
  function weakness(marks, mode, text) {
    const s = marks[keyOf(mode, text)];
    if (!valid(s)) return 0;
    return [...s].filter((c) => c === '0').length / (s.length + 1);
  }

  // Los elementos que más cuestan, de peor a mejor.
  function weakest(marks, mode, items, limit) {
    return items
      .map((it) => ({ it, w: weakness(marks, mode, it.text) }))
      .filter((x) => x.w >= WEAK)
      .sort((a, b) => b.w - a.w)
      .slice(0, limit)
      .map((x) => x.it);
  }

  // Al unir dos dispositivos se queda el historial más largo de cada elemento.
  function merge(a, b) {
    const out = {};
    for (const src of [a || {}, b || {}]) {
      for (const [k, v] of Object.entries(src)) {
        if (valid(v) && !(out[k] && out[k].length >= v.length)) out[k] = v.slice(-KEEP);
      }
    }
    return out;
  }

  // Siguiente escalón de velocidad: primero se acortan las pausas y, cuando ya
  // no quedan pausas de más, se acelera todo.
  function fasterSpeed(wpm, eff) {
    if (eff < wpm) return { wpm, eff: Math.min(wpm, eff + 2) };
    const next = Math.min(60, wpm + 2);
    return { wpm: next, eff: next };
  }

  const api = { record, weakness, weakest, merge, fasterSpeed };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Recall = api;
})(typeof window !== 'undefined' ? window : globalThis);
