const test = require('node:test');
const assert = require('node:assert');
const Backup = require('../js/backup.js');

const sample = () => ({
  settings: { v: 3, wpm: 20, eff: 12, theme: 'slate', out: { sound: true, torch: false }, reminder: { on: true, hour: 7, minute: 0 } },
  progress: { 'a1-1:receive': 90, 'a1-1:send': 70 },
  streak: { count: 5, last: '2026-12-08' }
});

test('exporta e importa el mismo contenido, con tildes', () => {
  const data = sample();
  data.settings.note = 'Ñandú';
  const code = Backup.encode(data, new Date('2026-12-09T10:00:00Z'));
  assert.match(code, /^MORSE1:/);
  const back = Backup.decode(code);
  assert.deepStrictEqual(back.progress, data.progress);
  assert.deepStrictEqual(back.streak, data.streak);
  assert.strictEqual(back.settings.note, 'Ñandú');
  assert.strictEqual(back.exported, '2026-12-09T10:00:00.000Z');
});

test('admite el código con espacios o saltos de línea al pegarlo', () => {
  const code = Backup.encode(sample());
  const messy = `  ${code.slice(0, 20)}\n${code.slice(20)}  `;
  assert.deepStrictEqual(Backup.decode(messy).progress, sample().progress);
});

test('admite el JSON del archivo descargado', () => {
  const json = Backup.toJSON(sample());
  assert.deepStrictEqual(Backup.decode(json).streak, sample().streak);
});

test('rechaza textos que no son una copia', () => {
  assert.throws(() => Backup.decode('hola'), /no es una copia/i);
  assert.throws(() => Backup.decode('MORSE1:%%%'), /no es una copia/i);
  assert.throws(() => Backup.decode('{"a":1}'), /no es una copia/i);
  assert.throws(() => Backup.decode(''), /no es una copia/i);
});

test('al importar se queda con la mejor nota de cada sesión', () => {
  const cur = { settings: {}, progress: { x: 50, y: 95 }, streak: null };
  const inc = { settings: {}, progress: { x: 85, y: 60, z: 80 }, streak: null };
  assert.deepStrictEqual(Backup.merge(cur, inc).progress, { x: 85, y: 95, z: 80 });
});

test('al importar se queda con la racha más reciente', () => {
  const a = { count: 3, last: '2026-12-09' };
  const b = { count: 9, last: '2026-12-01' };
  assert.deepStrictEqual(Backup.merge({ progress: {}, streak: a }, { progress: {}, streak: b }).streak, a);
  assert.deepStrictEqual(Backup.merge({ progress: {}, streak: b }, { progress: {}, streak: a }).streak, a);
  assert.deepStrictEqual(Backup.merge({ progress: {}, streak: null }, { progress: {}, streak: b }).streak, b);
  // Mismo día: la racha más larga.
  const c = { count: 7, last: '2026-12-09' };
  assert.deepStrictEqual(Backup.merge({ progress: {}, streak: a }, { progress: {}, streak: c }).streak, c);
});

test('si las dos rachas se tocan, las une', () => {
  // 12 días en la web hasta ayer y hoy empezada en la app: 13 días.
  const web = { count: 12, last: '2026-12-08' };
  const app = { count: 1, last: '2026-12-09' };
  assert.deepStrictEqual(Backup.merge({ progress: {}, streak: app }, { progress: {}, streak: web }).streak,
    { count: 13, last: '2026-12-09' });
  // Se solapan: del 1 al 9 de diciembre.
  const x = { count: 5, last: '2026-12-05' };
  const y = { count: 6, last: '2026-12-09' };
  assert.deepStrictEqual(Backup.merge({ progress: {}, streak: y }, { progress: {}, streak: x }).streak,
    { count: 9, last: '2026-12-09' });
  // Cruzando fin de mes.
  const n = { count: 3, last: '2026-11-30' };
  const d = { count: 2, last: '2026-12-02' };
  assert.deepStrictEqual(Backup.merge({ progress: {}, streak: n }, { progress: {}, streak: d }).streak,
    { count: 5, last: '2026-12-02' });
});

test('importa los ajustes pero conserva el recordatorio y las salidas de este dispositivo', () => {
  const cur = sample();
  const inc = { settings: { wpm: 25, theme: 'midnight', out: { sound: false, torch: true }, reminder: { on: false, hour: 9, minute: 30 } }, progress: {}, streak: null };
  const s = Backup.merge(cur, inc).settings;
  assert.strictEqual(s.wpm, 25);
  assert.strictEqual(s.theme, 'midnight');
  assert.deepStrictEqual(s.reminder, cur.settings.reminder);
  assert.deepStrictEqual(s.out, cur.settings.out);
});

test('los fallos viajan en la copia y las copias antiguas siguen valiendo', () => {
  const data = Object.assign(sample(), { marks: { 'receive:Ñ': '0101' } });
  const back = Backup.decode(Backup.encode(data));
  assert.deepStrictEqual(back.marks, data.marks);
  assert.deepStrictEqual(Backup.merge({ progress: {}, marks: { 'send:A': '1' } }, back).marks,
    { 'send:A': '1', 'receive:Ñ': '0101' });
  assert.deepStrictEqual(Backup.merge(data, { progress: {} }).marks, data.marks);
});

test('resume lo que trae una copia', () => {
  const sum = Backup.summary(sample(), (s) => s >= 80);
  assert.deepStrictEqual(sum, { sessions: 2, passed: 1, streak: 5 });
});
