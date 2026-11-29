// F5: две карточки одного места объединяются; B6: список лорбуков не приходит от прежнего чата.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergePlaces, normalizeLibrary, normalizeMap } from '../src/core/places.js';
import { startCards } from '../src/cards-service.js';

const lib = () => normalizeLibrary({ nodes: [
  { id: 'town', name: 'Город' },
  { id: 'keep', name: 'Дворец', parentId: 'town', description: 'Старый дворец.', traits: ['мрамор'] },
  { id: 'libdup', name: 'Дворец лорда', parentId: 'town', description: 'Другое описание.', traits: ['колонны', 'мрамор'], aliases: ['палаты'] },
] });
const map = () => normalizeMap({
  current: 'dup', seen: ['dup'], pin: ['dup', 'keep'], loreOff: ['dup|запись'],
  nodes: [{ id: 'dup', name: 'Дом лорда', description: 'Из разбора.', traits: ['тишина'], notes: ['выбита дверь'], image: '/user/images/a.png' }, { id: 'hall', name: 'Зал', parentId: 'dup' }],
  links: [{ placeId: 'dup', entry: 'Запись', book: 'Книга' }],
});
const merge = (keepId, dropId, l = lib(), m = map(), links = []) => mergePlaces(l, m, links, keepId, dropId);

test('место чата вливается в общее: всё переезжает, общая карточка не засоряется переменами чата', () => {
  const r = merge('keep', 'dup');
  assert.equal(r.ok, true);
  const keep = r.lib.nodes.find(n => n.id === 'keep');
  assert.deepEqual(r.map.nodes.map(n => [n.id, n.parentId]), [['hall', 'keep']]);
  assert.equal(r.map.current, 'keep');
  assert.deepEqual(keep.aliases, ['Дом лорда']);
  assert.equal(keep.description, 'Старый дворец.');
  assert.equal(keep.image, '/user/images/a.png');
  assert.deepEqual(keep.traits, ['мрамор']);                                   // перемены этого чата лежат слоем чата
  assert.deepEqual(r.map.over.keep, { traits: ['тишина'], notes: ['выбита дверь'] });
  assert.deepEqual(r.links.map(l => [l.placeId, l.entry]), [['keep', 'Запись']]);
  assert.deepEqual(r.map.links, []);
  assert.deepEqual([r.map.seen, r.map.pin, r.map.loreOff], [['keep'], ['keep'], ['keep|запись']]);
});

test('два общих места: приметы складываются без повторов, оба описания остаются', () => {
  const r = merge('keep', 'libdup', lib(), normalizeMap({}), [{ placeId: 'libdup', entry: 'Э', book: 'К' }]);
  const keep = r.lib.nodes.find(n => n.id === 'keep');
  assert.deepEqual(r.lib.nodes.map(n => n.id), ['town', 'keep']);
  assert.deepEqual(keep.traits, ['мрамор', 'колонны']);
  assert.deepEqual(keep.aliases, ['Дворец лорда', 'палаты']);
  assert.match(keep.description, /Старый дворец\.[\s\S]*Другое описание\./);
  assert.deepEqual(r.links.map(l => l.placeId), ['keep']);
});

test('вливаем родителя в его же вложенное место: дерево не замыкается', () => {
  const r = merge('hall', 'dup');
  assert.equal(r.ok, true);
  assert.equal(r.map.nodes.find(n => n.id === 'hall').parentId, '');
});

test('нельзя: общее место в место чата, группу, само в себя', () => {
  assert.equal(merge('dup', 'keep').reason, 'scope');
  assert.equal(merge('keep', 'keep').ok, false);
  const l = lib(); l.nodes.push({ id: 'f', name: 'Группа', kind: 'folder', parentId: '', aliases: [], traits: [], notes: [], description: '' });
  assert.equal(merge('keep', 'f', l).reason, 'folder');
});

test('сменили чат, пока собирался список лорбуков: чужой список не подставляется', async () => {
  const chats = { a: { world_info: 'КнигаА' }, b: { world_info: 'КнигаБ' } };
  const context = { chatId: 'a', chatMetadata: chats.a, chat: [], name1: 'Me', characters: [], powerUserSettings: {}, eventTypes: {}, eventSource: { on() {}, removeListener() {} }, setExtensionPrompt() {}, saveMetadataDebounced() {}, getWorldInfoNames: () => ['КнигаА', 'КнигаБ'] };
  globalThis.SillyTavern = { getContext: () => ({ ...context }) };
  const shared = {};
  const stop = startCards({ settings: { enabled: true, cardsOnlyBound: true, cards: { cards: [] }, aux: {} }, shared, save() {} });
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(shared.cards.bookNames(), ['КнигаА']);
  context.chatId = 'b'; context.chatMetadata = chats.b;
  await shared.cards.boundBooks();
  assert.deepEqual(shared.cards.bookNames(), ['КнигаБ']);
  context.chatId = 'a'; context.chatMetadata = chats.a;
  const late = shared.cards.boundBooks();                      // начали в «а»
  context.chatId = 'b'; context.chatMetadata = chats.b;        // и тут же ушли
  await late;
  assert.deepEqual(shared.cards.bookNames(), ['КнигаБ']);
  stop();
});
