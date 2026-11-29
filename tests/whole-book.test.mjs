import test from 'node:test';
import assert from 'node:assert/strict';
import { wholeCandidates, wholeHeuristic, buildWholePlan, parseWhole, buildWholeRequest, wholeCounts, wholeToTriage, wholeMemory, shortName } from '../src/core/whole-book.js';
import { cardFromWholeBook, normalizeLibrary } from '../src/core/cards.js';

// записи как в лорбуке «Вестор Соблазн»: всё вперемешку
const book = [
  { uid: 0, comment: '1. Врата Балдура и власть', content: 'Baldur\'s Gate is a coastal city.', key: [] },
  { uid: 5, comment: '6. Орин', content: 'Orin the Red is the Chosen of Bhaal. She is a shapeshifter. Her knives. She hates him.', key: [] },
  { uid: 6, comment: '7. Кетерик Торм', content: 'Ketheric Thorm is the Chosen of Myrkul. He was a paladin. His wife. He fell.', key: [] },
  { uid: 8, comment: '9. Дом Надежды: Рафаил и Нубалдин', content: 'The House of Hope is Raphael\'s home in the Hells.', key: [] },
  { uid: 10, comment: '11. Внешность, одежда, руки', content: 'GORTASH\'S LOOK IN DETAIL. Long face.', key: ['/кафтан/i'] },
  { uid: 12, comment: '13. Близость', content: 'CLOSENESS. Vestor is dominant.', key: [] },
  { uid: 17, comment: '18. Что он знал и когда', content: 'WHAT GORTASH KNEW.', key: [] },
  { uid: 18, comment: '[Секрет: Вестор] Око', content: 'THE EYE.', key: [] },
  { uid: 30, comment: '31. Старое', content: 'off', key: [], disable: true },
  { uid: 31, comment: '32. Пустое', content: '   ', key: [] },
];

test('лорбук одного персонажа: секреты, выключенные и пустые записи не предлагаются, номер снимается', () => {
  const c = wholeCandidates(book);
  assert.deepEqual(c.map(x => x.uid), ['0', '5', '6', '8', '10', '12', '17']);
  assert.equal(c.find(x => x.uid === '5').label, 'Орин');
  assert.equal(c.find(x => x.uid === '5').title, '6. Орин');          // полное название для ссылки на запись
});

test('оценка без модели: личные разделы в анкету, имена в NPC, место по слову «дом»', () => {
  assert.equal(wholeHeuristic('Внешность, одежда, руки', '', 'Вестор').kind, 'self');
  assert.equal(wholeHeuristic('Близость', 'he his him he his', 'Вестор').kind, 'self');
  assert.equal(wholeHeuristic('Что он знал и когда', '', 'Вестор').kind, 'self');
  assert.equal(wholeHeuristic('Орин', book[1].content, 'Вестор').kind, 'person');
  assert.equal(wholeHeuristic('Кетерик Торм', book[2].content, 'Вестор').kind, 'person');
  assert.equal(wholeHeuristic('Дом Надежды: Рафаил и Нубалдин', book[3].content, 'Вестор').kind, 'place');
  // название с именем самого персонажа остаётся у него
  assert.equal(wholeHeuristic('Вестор', 'he his him he', 'Вестор').kind, 'self');
  // непонятное по умолчанию в анкету (как раньше), но с пометкой «не уверен»
  const lore = wholeHeuristic('Врата Балдура и власть', book[0].content, 'Вестор');
  assert.equal(lore.kind, 'self');
  assert.equal(lore.sure, false);
});

test('имя места до двоеточия, имя человека как есть', () => {
  assert.equal(shortName('Дом Надежды: Рафаил и Нубалдин', 'place'), 'Дом Надежды');
  assert.equal(shortName('Кетерик Торм', 'person'), 'Кетерик Торм');
});

test('план: модель главнее оценки, прежний выбор главнее модели', () => {
  const cand = wholeCandidates(book);
  const verdicts = { 0: { kind: 'other', name: '' }, 8: { kind: 'place', name: 'Дом Надежды' } };
  const plan = buildWholePlan(cand, 'Вестор', verdicts);
  const by = uid => plan.find(p => p.uid === uid);
  assert.equal(by('0').kind, 'other');
  assert.equal(by('0').byModel, true);
  assert.equal(by('8').name, 'Дом Надежды');
  assert.equal(by('5').kind, 'person');
  assert.equal(by('5').name, 'Орин');
  assert.equal(by('10').kind, 'self');
  assert.deepEqual(wholeCounts(plan), { self: 3, person: 2, place: 1, other: 1 });
  // повторная сборка: прежний выбор целиком (и «оставить», и NPC), новая запись оценивается заново с пометкой «не уверен»
  const mem = wholeMemory(plan.map(p => (p.uid === '6' ? { ...p, kind: 'other' } : p)));
  assert.deepEqual(mem.pick.sort(), ['10', '12', '17']);
  assert.equal(mem.kinds['6'], 'other');
  const withNew = [...cand, { uid: '40', title: '41. Привычки', label: 'Привычки', text: 'He drinks.' }];
  const again = buildWholePlan(withNew, 'Вестор', { 6: { kind: 'person', name: 'Кетерик' } }, mem);
  const ag = uid => again.find(p => p.uid === uid);
  assert.equal(ag('6').kind, 'other');                    // прежнее «оставить» главнее модели
  assert.equal(ag('5').kind, 'person');
  assert.equal(ag('0').kind, 'other');
  assert.deepEqual(again.filter(p => p.kind === 'self').map(p => p.uid).sort(), ['10', '12', '17', '40']);
  assert.equal(ag('40').sure, false);
  assert.equal(ag('10').sure, true);
});

test('оценка без модели: места вне общего словаря по части до двоеточия', () => {
  assert.equal(wholeHeuristic('Змеиная скала: инаугурация и крыша', 'Wyrm\'s Rock is a fortress.', 'Вестор').kind, 'place');
  assert.equal(wholeHeuristic('Морфический бассейн', '', 'Вестор').kind, 'place');
  assert.equal(wholeHeuristic('Союз с Соблазном и договор о невмешательстве', '', 'Вестор').kind, 'self');
});

test('ответ модели: неверные номера и виды отбрасываются, короткое имя пустое', () => {
  const cand = wholeCandidates(book);
  const v = parseWhole({ items: [{ n: 2, kind: 'person', name: 'Орин' }, { n: 99, kind: 'person' }, { n: 1, kind: 'weird' }, { n: 4, kind: 'place', name: 'Д' }] }, cand);
  assert.deepEqual(v['5'], { kind: 'person', name: 'Орин' });
  assert.equal(v['0'].kind, 'self');
  assert.equal(v['8'].name, '');
  assert.equal(Object.keys(v).length, 3);
  const msgs = buildWholeRequest(cand, 'Вестор');
  assert.match(msgs[1].content, /character "Вестор"/);
  assert.match(msgs[1].content, /2 \| Орин \|/);
});

test('анкета только из выбранных записей; выбор переживает нормализацию; NPC и места уходят в разбор', () => {
  const card = cardFromWholeBook(book, 'Вестор Соблазн', 'Вестор', { only: ['10', '12'] });
  assert.deepEqual(card.sections.map(s => s.title), ['Внешность, одежда, руки', 'Близость']);
  assert.deepEqual(card.source.uids, ['10', '12']);
  assert.equal(cardFromWholeBook(book, 'Вестор Соблазн', 'Вестор').sections.length, 7);   // без выбора всё, как раньше (кроме секрета)
  const lib = normalizeLibrary({ cards: [{ id: 'g', name: 'Вестор', sections: [{ id: 's1', title: 'Близость', text: 'x' }], source: { book: 'Вестор Соблазн', uids: ['12'], whole: true, pick: [12, '10'] } }] });
  assert.deepEqual(lib.cards[0].source.pick, ['12', '10']);
  const lib2 = normalizeLibrary({ cards: [{ id: 'g', name: 'Вестор', sections: [{ id: 's1', title: 'Близость', text: 'x' }], source: { book: 'B', uids: [], pick: ['1'] } }] });
  assert.equal(lib2.cards[0].source.pick, undefined);                                    // выбор есть только у «целого лорбука»
  const plan = buildWholePlan(wholeCandidates(book), 'Вестор');
  const tri = wholeToTriage(plan);
  assert.deepEqual(tri.map(t => [t.kind, t.name, t.title]), [['person', 'Орин', '6. Орин'], ['person', 'Кетерик Торм', '7. Кетерик Торм'], ['place', 'Дом Надежды', '9. Дом Надежды: Рафаил и Нубалдин']]);
});
