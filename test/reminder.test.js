const test = require('node:test');
const assert = require('node:assert');
const Reminder = require('../js/reminder.js');

const at = (y, m, d, hh = 0, mm = 0) => new Date(y, m - 1, d, hh, mm);
const ymdhm = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()];

test('si aún no es la hora y no has practicado, el primer aviso es hoy', () => {
  const plan = Reminder.plan({ hour: 8, minute: 15, now: at(2026, 12, 9, 7, 0), doneToday: false, days: 3 });
  assert.deepStrictEqual(plan.map((p) => ymdhm(p.at)), [
    [2026, 12, 9, 8, 15], [2026, 12, 10, 8, 15], [2026, 12, 11, 8, 15]
  ]);
});

test('si ya has practicado hoy, empieza mañana', () => {
  const plan = Reminder.plan({ hour: 8, minute: 15, now: at(2026, 12, 9, 7, 0), doneToday: true, days: 2 });
  assert.deepStrictEqual(plan.map((p) => ymdhm(p.at)), [[2026, 12, 10, 8, 15], [2026, 12, 11, 8, 15]]);
});

test('si ya ha pasado la hora, empieza mañana', () => {
  const plan = Reminder.plan({ hour: 8, minute: 15, now: at(2026, 12, 9, 8, 15), doneToday: false, days: 1 });
  assert.deepStrictEqual(plan.map((p) => ymdhm(p.at)), [[2026, 12, 10, 8, 15]]);
});

test('mantiene la hora local al cruzar fin de mes y cambio de hora', () => {
  const plan = Reminder.plan({ hour: 8, minute: 15, now: at(2027, 3, 27, 9, 0), doneToday: false, days: 6 });
  assert.deepStrictEqual(plan.map((p) => ymdhm(p.at)), [
    [2027, 3, 28, 8, 15], [2027, 3, 29, 8, 15], [2027, 3, 30, 8, 15],
    [2027, 3, 31, 8, 15], [2027, 4, 1, 8, 15], [2027, 4, 2, 8, 15]
  ]);
});

test('ids estables y distintos para poder cancelarlos', () => {
  const plan = Reminder.plan({ hour: 8, minute: 15, now: at(2026, 12, 9), doneToday: false, days: 30 });
  assert.strictEqual(plan.length, 30);
  assert.deepStrictEqual(Reminder.ids(30), plan.map((p) => p.id));
  assert.strictEqual(new Set(plan.map((p) => p.id)).size, 30);
});

test('el texto menciona la racha solo cuando sigue viva ese día', () => {
  // Practicó hoy con racha 5: mañana la racha sigue viva.
  const done = Reminder.plan({ hour: 8, minute: 15, now: at(2026, 12, 9, 20), doneToday: true, streak: 5, days: 2 });
  assert.match(done[0].body, /5 días/);
  assert.doesNotMatch(done[1].body, /días/);
  // No ha practicado hoy pero ayer sí (racha 3): el aviso de hoy la menciona.
  const pending = Reminder.plan({ hour: 8, minute: 15, now: at(2026, 12, 9, 7), doneToday: false, streak: 3, days: 2 });
  assert.match(pending[0].body, /3 días/);
  assert.doesNotMatch(pending[1].body, /días/);
  // No ha practicado y ya pasó la hora: mañana la racha estará rota.
  const late = Reminder.plan({ hour: 8, minute: 15, now: at(2026, 12, 9, 22), doneToday: false, streak: 3, days: 1 });
  assert.doesNotMatch(late[0].body, /días/);
  // Sin racha, texto normal.
  const none = Reminder.plan({ hour: 8, minute: 15, now: at(2026, 12, 9, 7), doneToday: false, streak: 0, days: 1 });
  assert.doesNotMatch(none[0].body, /días/);
});

test('formatea la hora', () => {
  assert.strictEqual(Reminder.timeText(8, 5), '08:05');
  assert.deepStrictEqual(Reminder.parseTime('21:30'), { hour: 21, minute: 30 });
  assert.strictEqual(Reminder.parseTime('xx'), null);
});
