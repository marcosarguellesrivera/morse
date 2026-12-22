const test = require('node:test');
const assert = require('node:assert');
const Morse = require('../js/morse.js');
const Course = require('../js/course.js');

test('codifica y decodifica texto', () => {
  assert.strictEqual(Morse.encode('SOS'), '... --- ...');
  assert.strictEqual(Morse.encode('hola  mundo'), '.... --- .-.. .- / -- ..- -. -.. ---');
  assert.strictEqual(Morse.encode('Año'), '.- --.-- ---');
  assert.strictEqual(Morse.encode('canción'), Morse.encode('CANCION'));
  assert.strictEqual(Morse.decode('.... --- .-.. .- / -- ..- -. -.. ---'), 'HOLA MUNDO');
});

test('prosignos', () => {
  assert.strictEqual(Morse.encode('<SK>'), '...-.-');
  assert.strictEqual(Morse.encode('73 <SK>'), '--... ...-- / ...-.-');
  assert.strictEqual(Morse.decode('...-.-'), '<SK>');
  assert.strictEqual(Morse.decode('.-.-.'), '+');
});

test('detecta texto Morse', () => {
  assert.ok(Morse.isMorse('... --- ...'));
  assert.ok(Morse.isMorse('.- / -...'));
  assert.ok(!Morse.isMorse('hola'));
  assert.ok(!Morse.isMorse('   '));
});

test('temporización PARIS = 50 unidades', () => {
  const t = Morse.timing(20, 20);
  const segs = Morse.timeline(Morse.encode('PARIS'), t);
  const total = Morse.duration(segs) + t.wordGap;
  assert.ok(Math.abs(total - 3) < 1e-9); // 20 ppm → PARIS dura 3 s
});

test('Farnsworth mantiene la velocidad efectiva', () => {
  const t = Morse.timing(18, 10);
  const segs = Morse.timeline(Morse.encode('PARIS'), t);
  const total = Morse.duration(segs) + t.wordGap;
  assert.ok(Math.abs(total - 6) < 1e-9); // 10 ppm efectivas → 6 s
  assert.ok(t.charGap > 3 * t.unit);
});

test('decodifica pulsaciones del manipulador', () => {
  const u = 100;
  const presses = [];
  let t = 0;
  const key = (len, gapAfter) => { presses.push({ down: t, up: t + len }); t += len + gapAfter; };
  // S (...), pausa de letra, O (---), pausa de palabra, E (.)
  key(u, u); key(u, u); key(u, 3 * u);
  key(3 * u, u); key(3 * u, u); key(3 * u, 7 * u);
  key(u, 0);
  assert.deepStrictEqual(Morse.decodeTimings(presses, u), { morse: '... --- / .', text: 'SO E' });
});

test('Keyer en tiempo real', async () => {
  const u = 10;
  const morse = await new Promise((resolve) => {
    const k = new Morse.Keyer({ unitMs: u, onIdle: resolve });
    k.down(0); k.up(5); // punto
    k.down(15); k.up(50); // raya
  });
  assert.strictEqual(morse, '.-');
});

test('el umbral de punto/raya se adapta a quien manipula', () => {
  const t = new Morse.AdaptiveTimer(150); // empieza esperando puntos de 150 ms
  // Alguien que manipula mucho más rápido: puntos de 60 ms y rayas de 180 ms.
  const seq = [60, 180, 60, 60, 180, 180, 60, 180];
  for (let i = 0; i < 3; i++) seq.forEach((ms) => t.classify(ms));
  assert.strictEqual(seq.map((ms) => t.classify(ms)).join(''), '.-..--.-');
  assert.ok(t.threshold > 60 && t.threshold < 180);
});

test('una raya muy larga no desajusta el umbral', () => {
  const t = new Morse.AdaptiveTimer(100);
  [100, 300, 100, 300, 100, 300].forEach((ms) => t.classify(ms));
  assert.strictEqual(t.classify(3000), '-'); // pulsación de 3 s: sigue siendo raya
  // Las rayas y puntos normales se siguen leyendo bien después.
  assert.strictEqual([100, 300, 300, 100, 300].map((ms) => t.classify(ms)).join(''), '.--.-');
});

test('SendJudge acepta sin esperar pausas y detecta fallos al momento', () => {
  const ok = new Morse.SendJudge(Morse.encode('TNX'));
  const states = [...'--.-..-'].map((e) => ok.feed(e));
  assert.deepStrictEqual(states.slice(0, -1).every((s) => s === 'progress'), true);
  assert.strictEqual(states.at(-1), 'ok');
  assert.strictEqual(ok.morse(), '- -. -..-');

  const bad = new Morse.SendJudge(Morse.encode('A'));
  assert.strictEqual(bad.feed('.'), 'progress');
  assert.strictEqual(bad.feed('.'), 'bad');
});

test('estructura del curso', () => {
  const c = Course.build();
  assert.deepStrictEqual(c.sections.map((s) => s.title), [
    'Caracteres', 'Palabras, frases y oraciones', 'Prosignos', 'Códigos Q', 'Abreviaturas',
    'Conceptos básicos del QSO en CW'
  ]);
  // Práctica usa los elementos de cada sección y, sin progreso, las primeras letras.
  for (const s of c.sections) assert.ok(s.items.length >= 6, s.title);
  assert.deepStrictEqual(c.sections[0].items.slice(0, 4).map((i) => i.text), ['E', 'T', 'A', 'N']);
  const ids = new Set(c.lessons.map((l) => l.id));
  assert.strictEqual(ids.size, c.lessons.length);
  // Alfabeto: 31 sesiones, 6 desafíos; tras el Desafío 3 viene la Lección 8 (L & F).
  const alfa = c.sections[0].subs[0];
  assert.strictEqual(alfa.title, 'Alfabeto');
  assert.strictEqual(alfa.lessons.length, 31);
  assert.strictEqual(alfa.lessons.filter((l) => l.type === 'challenge').length, 6);
  const i = alfa.lessons.findIndex((l) => l.title === 'Desafío 3');
  assert.strictEqual(alfa.lessons[i + 1].title, 'Lección 8');
  assert.strictEqual(alfa.lessons[i + 1].subtitle, 'L & F');
  assert.strictEqual(alfa.lessons[i + 2].type, 'review');
  // Repasos y desafíos de letras usan teclado; cada subsección acaba en desafío.
  assert.ok(alfa.lessons.filter((l) => l.type !== 'learn').every((l) => l.kb));
  for (const sec of c.sections) for (const sub of sec.subs) assert.strictEqual(sub.lessons.at(-1).type, 'challenge');
  const letters = alfa.lessons.flatMap((l) => l.newItems || []).map((i) => i.text).join('');
  for (const ch of 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ') assert.ok(letters.includes(ch), ch);
  for (const it of Object.values(c.items)) assert.ok(it.morse && !it.morse.includes('undefined'), it.text);
});

test('preguntas: opciones correctas y como mucho tres iguales seguidas', () => {
  const c = Course.build();
  for (const l of c.lessons) {
    const next = Course.questions(l);
    const seq = [];
    for (let i = 0; i < l.total; i++) {
      const q = next();
      if (l.kb) {
        assert.strictEqual(q.options, null);
        assert.ok(l.kb.join('').includes(q.item.text));
      } else {
        assert.ok(q.options.includes(q.item));
        assert.ok(q.options.length >= 2 && q.options.length <= 4);
        assert.strictEqual(new Set(q.options).size, q.options.length);
      }
      seq.push(q.item);
    }
    if (l.items.length > 1) assert.ok(Course.longestRun(seq) <= 3, `${l.id}: más de tres seguidas`);
  }
});

test('en las lecciones las opciones no cambian de sitio y lo nuevo va primero', () => {
  const c = Course.build();
  const l = c.lessons.find((x) => x.type === 'learn' && x.subtitle === 'L & F');
  const next = Course.questions(l);
  const first = next().options.map((o) => o.text);
  assert.deepStrictEqual(first.slice(0, 2), ['L', 'F']);
  for (let i = 1; i < 20; i++) assert.deepStrictEqual(next().options.map((o) => o.text), first);
});

test('al final de la sesión ha salido cada letra las mismas veces', () => {
  const c = Course.build();
  const l = c.lessons[0]; // E & T, 20 preguntas
  let sawThree = false;
  for (let k = 0; k < 200; k++) {
    const next = Course.questions(l);
    const seq = Array.from({ length: l.total }, () => next().item.text);
    assert.strictEqual(seq.filter((x) => x === 'E').length, 10);
    assert.strictEqual(seq.filter((x) => x === 'T').length, 10);
    assert.ok(Course.longestRun(seq) <= 3);
    if (Course.longestRun(seq) === 3) sawThree = true;
  }
  assert.ok(sawThree, 'nunca salen tres seguidas');
  // Con reparto no exacto (25 preguntas entre 6), nadie saca más de una de ventaja.
  const counts = {};
  Course.deck(c.lessons[3].items, 25, Math.random).forEach((i) => { counts[i.text] = (counts[i.text] || 0) + 1; });
  const v = Object.values(counts);
  assert.ok(Math.max(...v) - Math.min(...v) <= 1);
});

test('el ritmo aprendido de un toque lento lo da por punto después', () => {
  for (const [dot, dash] of [[80, 350], [160, 450], [225, 500], [270, 600]]) {
    const t = new Morse.AdaptiveTimer(100);
    t.learn(dot, '.');
    t.learn(dash, '-');
    assert.strictEqual(t.classify(dot), '.', `punto de ${dot}`);
    assert.strictEqual(t.classify(dash), '-', `raya de ${dash}`);
  }
});

test('comparación de respuestas escritas', () => {
  assert.ok(Course.sameText('sk', '<SK>'));
  assert.ok(Course.sameText(' tnx  qso 73 sk', 'TNX QSO 73 <SK>'));
  assert.ok(Course.sameText('ñ', 'Ñ'));
  assert.ok(!Course.sameText('E', 'T'));
});

test('una sesión se supera con el 80 % y sin agotar vidas', () => {
  assert.strictEqual(Course.percent(23, 25), 92);
  assert.ok(Course.passed(20, 25));
  assert.ok(!Course.passed(19, 25));
  assert.ok(!Course.passed(14, 15, true));
});
