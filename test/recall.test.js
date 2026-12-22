const test = require('node:test');
const assert = require('node:assert');
const Recall = require('../js/recall.js');
const Course = require('../js/course.js');

test('guarda solo los últimos resultados, por modo', () => {
  const m = {};
  for (let i = 0; i < 12; i++) Recall.record(m, 'receive', 'A', i > 1);
  Recall.record(m, 'send', 'A', false);
  assert.deepStrictEqual(m, { 'receive:A': '1111111111', 'send:A': '0' });
  assert.strictEqual(Recall.weakness(m, 'receive', 'A'), 0);
  assert.strictEqual(Recall.weakness(m, 'send', 'A'), 0.5);
  assert.strictEqual(Recall.weakness(m, 'send', 'B'), 0);
});

test('ordena lo que más cuesta y descarta lo dominado', () => {
  const m = { 'receive:A': '0001', 'receive:B': '1111111110', 'receive:C': '0101' };
  const items = ['A', 'B', 'C', 'D'].map((text) => ({ text }));
  assert.deepStrictEqual(Recall.weakest(m, 'receive', items, 5).map((i) => i.text), ['A', 'C']);
  assert.deepStrictEqual(Recall.weakest(m, 'receive', items, 1).map((i) => i.text), ['A']);
});

test('al unir historiales se queda el más largo e ignora datos rotos', () => {
  assert.deepStrictEqual(
    Recall.merge({ a: '01', b: '1' }, { a: '1', b: '100', c: 'x', d: 5 }),
    { a: '01', b: '100' });
  assert.deepStrictEqual(Recall.merge(undefined, null), {});
});

test('sube la velocidad efectiva hasta la de caracteres y luego las dos', () => {
  assert.deepStrictEqual(Recall.fasterSpeed(18, 10), { wpm: 18, eff: 12 });
  assert.deepStrictEqual(Recall.fasterSpeed(18, 17), { wpm: 18, eff: 18 });
  assert.deepStrictEqual(Recall.fasterSpeed(18, 18), { wpm: 20, eff: 20 });
  assert.deepStrictEqual(Recall.fasterSpeed(60, 60), { wpm: 60, eff: 60 });
});

const play = (l, weigh) => {
  const next = Course.questions(l, Math.random, weigh);
  return Array.from({ length: l.total }, () => next());
};
const count = (qs, text) => qs.filter((q) => q.item.text === text).length;

test('en los repasos sale más lo que cuesta, sin dejar fuera el resto', () => {
  const review = Course.build().lessons.find((l) => l.type === 'review'); // E T A N
  for (let k = 0; k < 50; k++) {
    const qs = play(review, (i) => (i.text === 'A' ? 0.8 : 0));
    assert.strictEqual(qs.length, 25);
    assert.ok(count(qs, 'A') >= 10, String(count(qs, 'A')));
    for (const t of ['E', 'T', 'N']) assert.ok(count(qs, t) >= 4);
    assert.ok(Course.longestRun(qs.map((q) => q.item)) <= 3);
  }
});

test('los desafíos no se inclinan hacia los fallos', () => {
  const ch = Course.build().lessons.find((l) => l.type === 'challenge');
  const qs = play(ch, (i) => (i.text === 'A' ? 0.9 : 0));
  assert.ok(count(qs, 'A') <= 3);
});

test('las lecciones mezclan hasta dos anteriores, primero las que cuestan', () => {
  const ls = Course.build().lessons;
  const l = ls.find((x) => x.subtitle === 'L & F');
  const qs = play(l, (i) => (i.text === 'S' ? 0.7 : 0));
  assert.strictEqual(qs[0].options.length, 4);
  assert.ok(qs[0].options.some((o) => o.text === 'S'));
  assert.strictEqual(count(qs, 'L'), 7);
  assert.strictEqual(count(qs, 'F'), 7);
  assert.strictEqual(count(qs, 'S'), 3);
  // Las frases largas solo suman una, para que quepan los botones.
  const f = ls.find((x) => x.subtitle === 'HASTA LUEGO & POR FAVOR');
  assert.strictEqual(play(f)[0].options.length, 3);
});
