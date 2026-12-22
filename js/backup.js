// Copia de seguridad del progreso: un código de texto (para copiar y pegar
// entre la web y la app Android) o un archivo JSON con lo mismo.
(function (root) {
  'use strict';

  const Recall = root.Recall || require('./recall.js');

  const PREFIX = 'MORSE1:';
  const KIND = 'morse-completo';
  // Ajustes propios de cada dispositivo que no se copian al importar.
  const LOCAL = ['reminder', 'out'];

  const bad = () => new Error('Esto no es una copia de seguridad de Código Morse.');

  function toB64(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  }

  function fromB64(b64) {
    const bin = atob(b64);
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  }

  function toJSON(store, now = new Date()) {
    return JSON.stringify({
      kind: KIND, version: 1, exported: now.toISOString(),
      settings: store.settings || {}, progress: store.progress || {}, streak: store.streak || null,
      marks: store.marks || {}
    });
  }

  const encode = (store, now) => PREFIX + toB64(toJSON(store, now));

  function decode(text) {
    const t = String(text || '').replace(/\s+/g, '');
    let data;
    try {
      data = JSON.parse(t.startsWith(PREFIX) ? fromB64(t.slice(PREFIX.length)) : t);
    } catch (e) {
      throw bad();
    }
    if (!data || data.kind !== KIND || typeof data.progress !== 'object') throw bad();
    return data;
  }

  // Días desde una fecha fija para una fecha «AAAA-MM-DD».
  const dayNum = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    return Date.UTC(y, m - 1, d) / 864e5;
  };

  // La racha más reciente. Si la otra acaba el día antes de que empiece esta
  // (o se solapan), se unen: p. ej., 12 días en la web hasta ayer y hoy en la app.
  function newerStreak(a, b) {
    if (!a || !a.last) return b || null;
    if (!b || !b.last) return a;
    const [newer, older] = a.last > b.last || (a.last === b.last && a.count >= b.count) ? [a, b] : [b, a];
    const end = dayNum(newer.last);
    const startNewer = end - newer.count + 1;
    const startOlder = dayNum(older.last) - older.count + 1;
    if (dayNum(older.last) < startNewer - 1) return newer;
    return { count: end - Math.min(startNewer, startOlder) + 1, last: newer.last };
  }

  // Une la copia con lo que ya hay: la mejor nota de cada sesión, la racha más
  // reciente y los ajustes de la copia, salvo los propios de este dispositivo.
  function merge(current, incoming) {
    const progress = Object.assign({}, current.progress);
    for (const [k, v] of Object.entries(incoming.progress || {})) {
      if (typeof v === 'number' && !(progress[k] >= v)) progress[k] = v;
    }
    const settings = Object.assign({}, current.settings, incoming.settings);
    for (const k of LOCAL) {
      if (current.settings && k in current.settings) settings[k] = current.settings[k];
      else delete settings[k];
    }
    return { settings, progress, streak: newerStreak(current.streak, incoming.streak), marks: Recall.merge(current.marks, incoming.marks) };
  }

  function summary(data, isPassed) {
    const scores = Object.values(data.progress || {});
    return {
      sessions: scores.length,
      passed: scores.filter(isPassed).length,
      streak: (data.streak && data.streak.count) || 0
    };
  }

  const api = { encode, decode, toJSON, merge, summary };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Backup = api;
})(typeof window !== 'undefined' ? window : globalThis);
