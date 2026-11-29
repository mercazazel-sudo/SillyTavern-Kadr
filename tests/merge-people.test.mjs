import test from 'node:test';
import assert from 'node:assert/strict';
import { mergePeople } from '../src/core/merge-people.js';

const base = () => ({
  cast: [{ id: 'lil', name: 'Лилит', persona: true, present: true }, { id: 'ast', name: 'Astarion Ancunín', persona: false, present: true }],
  bodies: { ast: { tier: 0 }, rus: { tier: 2 } },
  inventory: [{ id: 'i1', name: 'Кинжал', ownerId: 'rus' }],
  relations: {
    people: [{ id: 'rus', name: 'Астарион', aliases: ['Аст'] }],
    lines: [{ id: 'l1', from: 'rus', to: 'lil' }, { id: 'l2', from: 'lil', to: 'rus' }, { id: 'l3', from: 'ast', to: 'lil' }],
    headcanons: [{ id: 'h', pair: ['lil', 'rus'].sort().join('|'), text: 'держит дистанцию' }],
    triangles: [{ id: 't', centerId: 'rus', firstId: 'lil', secondId: 'ast' }],
    log: [],
  },
  knowledge: { events: [{ id: 'e', witnessIds: ['rus', 'ast'] }], learned: [{ eventId: 'e', entityId: 'rus' }, { eventId: 'e', entityId: 'ast' }], acquaintances: { [['lil', 'rus'].sort().join('|')]: 'known' }, deaths: {} },
  cards: { ids: [], entered: { rus: 5 } }, fate: {},
});

test('объединение: чувства, вещи, знания и имена лишнего переходят к основному, повторы не множатся', () => {
  const s = base();
  const r = mergePeople(s, 'ast', 'rus');
  assert.equal(r.ok, true);
  assert.deepEqual(s.relations.people.map(p => p.id), ['ast']);
  assert.deepEqual(s.relations.people[0].aliases.sort(), ['Аст', 'Астарион']);
  assert.deepEqual(s.relations.lines.map(l => `${l.from}>${l.to}`).sort(), ['ast>lil', 'lil>ast']);   // ast>lil уже была: из rus>lil повтор отброшен
  assert.equal(s.inventory[0].ownerId, 'ast');
  assert.deepEqual(s.knowledge.events[0].witnessIds, ['ast']);
  assert.equal(s.knowledge.learned.length, 1);
  assert.deepEqual(Object.keys(s.knowledge.acquaintances), [['ast', 'lil'].sort().join('|')]);
  assert.equal(s.relations.headcanons[0].pair, ['ast', 'lil'].sort().join('|'));
  assert.equal(s.relations.triangles.length, 0);                      // центр и «второй» стали одним человеком: треугольник теряет смысл
  assert.equal(s.cards.entered.ast, 5);
  assert.equal(s.bodies.ast.tier, 0); assert.equal(s.bodies.rus, undefined);
});
test('объединение: нельзя с самим собой и с неизвестным', () => {
  assert.equal(mergePeople(base(), 'ast', 'ast').ok, false);
  assert.equal(mergePeople(base(), 'ast', 'нет').ok, false);
});

// ---------- A7: что терялось при объединении ----------
const rich = () => {
  const s = base();
  s.bodies = { ast: { tier: 0, wounds: [{ id: 'w1', t: 'царапина' }], conds: [] }, rus: { tier: 2, wounds: [{ id: 'w2', t: 'укус' }], conds: [{ id: 'c1', t: 'голоден' }] } };
  s.relations.lines = [
    { id: 'k', from: 'ast', to: 'lil', scales: { love: 10 }, memories: [{ id: 'm1', text: 'первое' }], tensions: [], factors: [], stage: '', goal: '' },
    { id: 'd', from: 'rus', to: 'lil', scales: { love: 50, fear: 5 }, memories: [{ id: 'm2', text: 'второе' }], tensions: [], factors: [], stage: 'знакомые', goal: '' },
  ];
  s.relations.shared = [{ id: 'sh', text: 'костёр', who: ['rus', 'lil'] }, { id: 'self', text: 'сам с собой', who: ['rus', 'ast'] }];
  s.relations.log = [
    { id: '1', kind: 'rel', fromId: 'rus', toId: 'lil', scale: 'love', delta: 5 },          // шкала лишнего не взята: отменять нечего
    { id: '2', kind: 'rel', fromId: 'rus', toId: 'lil', scale: 'fear', delta: 5 },          // шкала переехала: отмена остаётся
    { id: '3', kind: 'cast', personId: 'rus', addedToCast: true, createdPerson: true },
    { id: '4', kind: 'item', before: [{ id: 'i1', ownerId: 'rus' }] },
    { id: '5', kind: 'know', meet: { [['lil', 'rus'].sort().join('|')]: null } },
    { id: '6', kind: 'moment', sharedId: 'sh', removed: { id: 'old', who: ['rus', 'lil'] } },
  ];
  return s;
};

test('объединение: общие воспоминания, воспоминания повторной линии и раны не теряются', () => {
  const s = rich();
  mergePeople(s, 'ast', 'rus');
  assert.deepEqual(s.relations.shared.map(x => [x.id, x.who]), [['sh', ['ast', 'lil']]]);
  const line = s.relations.lines.find(l => l.from === 'ast' && l.to === 'lil');
  assert.deepEqual(line.memories.map(m => m.text), ['первое', 'второе']);
  assert.deepEqual(line.scales, { love: 10, fear: 5 });
  assert.equal(line.stage, 'знакомые');
  assert.deepEqual(s.bodies.ast.wounds.map(w => w.id), ['w1', 'w2']);
  assert.deepEqual(s.bodies.ast.conds.map(c => c.id), ['c1']);
  assert.equal(s.bodies.ast.tier, 0);
});

test('объединение: журнал отмены переходит на основного, а опасные записи убираются', () => {
  const s = rich();
  mergePeople(s, 'ast', 'rus');
  const log = Object.fromEntries(s.relations.log.map(e => [e.id, e]));
  assert.equal(log['1'], undefined);
  assert.deepEqual([log['2'].fromId, log['2'].toId], ['ast', 'lil']);
  assert.equal(log['3'], undefined);                                  // отмена «новый герой» убрала бы основного
  assert.equal(log['4'].before[0].ownerId, 'ast');
  assert.deepEqual(Object.keys(log['5'].meet), [['ast', 'lil'].sort().join('|')]);
  assert.deepEqual(log['6'].removed.who, ['ast', 'lil']);
});
