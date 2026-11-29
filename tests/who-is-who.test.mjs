// Модель может назвать героя расой или в падеже: это не повод молча терять отметину.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTraces, parseItems, buildTracesRequest } from '../src/core/chronicle.js';

const people = [
  { id: 'az', name: 'Тарен', persona: true, aliases: [], race: 'тифлинг' },
  { id: 'as', name: 'Астарион', persona: false, aliases: [], race: 'эльф (вампир)' },
];
const bodies = { az: { wounds: [], conds: [] }, as: { wounds: [], conds: [] } };
const mark = who => ({ changes: [{ who, kind: 'mark', text: 'синяки на шее', days: 3 }] });
const who = (name, list = people) => parseTraces(mark(name), { people: list, bodies })[0]?.personId ?? null;

test('раса и падеж имени ведут к нужному герою, если подходит ровно один', () => {
  assert.equal(who('тифлинг'), 'az');
  assert.equal(who('Тифлинга'), 'az');
  assert.equal(who('Тарена'), 'az');
  assert.equal(who('Тарену'), 'az');
  assert.equal(who('эльф'), 'as');
});

test('двое подходящих или никто: не угадываем', () => {
  assert.equal(who('тифлинг', [...people, { id: 'zz', name: 'Зевлор', aliases: [], race: 'тифлинг' }]), null);
  assert.equal(who('дварф'), null);
  assert.equal(who('он'), null);
});

test('расы и другие имена уходят модели вместе с правилом отвечать именем из списка', () => {
  const text = buildTracesRequest({ people: [{ ...people[0], aliases: ['Аз'] }], bodies, reply: 'r', userText: '', dateLabel: 'd' })[1].content;
  assert.match(text, /Тарен \(player character\) \[race: тифлинг\] \[also called: Аз\]:/);
  assert.match(text, /write the listed name exactly/);
});

test('отброшенное называется вслух, с причиной', () => {
  const dropped = [];
  parseTraces({ changes: [...mark('дварф').changes, ...mark('Тарен').changes] }, { people, bodies, onDrop: (item, why) => dropped.push([item.who, why]) });
  assert.deepEqual(dropped, [['дварф', 'такого имени нет в кадре']]);
});

// длинный ответ: начало не должно пропадать (живой случай: синяки на 335-м знаке из 8500)
const sentReply = reply => buildTracesRequest({ people, bodies, reply, userText: '', dateLabel: 'd' })[1].content;

test('длинный ответ рассказчика уходит модели целиком', () => {
  const reply = `У тифлинга темнеющие синяки на шее. ${'Свечи догорали. '.repeat(530)}Конец.`;
  assert.ok(reply.length > 8000);
  assert.ok(sentReply(reply).includes('темнеющие синяки'));
});

test('очень длинный ответ режется посередине: начало и конец остаются', () => {
  const reply = `НАЧАЛО ОТВЕТА. ${'Свечи догорали. '.repeat(3000)}КОНЕЦ ОТВЕТА.`;
  const text = sentReply(reply);
  assert.ok(text.includes('НАЧАЛО ОТВЕТА') && text.includes('КОНЕЦ ОТВЕТА'));
  assert.ok(text.length < 16000);
});

// живой случай: flash-модель прислала раздел body голым списком, без {"changes": …}
test('список без обёртки changes принимается', () => {
  const out = parseTraces(mark('Тарен').changes, { people, bodies });
  assert.deepEqual(out.map(p => [p.personId, p.op]), [['az', 'mark']]);
  const got = parseItems([{ owner: 'Тарен', op: 'gain', item: 'кинжал' }], { people, items: [] });
  assert.deepEqual(got.map(p => [p.kind, p.name ?? p.item]).length, 1);
});
