// B7, B3, A13, A14
import test from 'node:test';
import assert from 'node:assert/strict';
import { startScene } from '../src/scene-service.js';
import { startChronicle } from '../src/chronicle-service.js';
import { getSettings } from '../src/settings.js';
import { normalizeState } from '../src/core/state.js';
import { normalizeMap, normalizeLibrary as normalizePlaces } from '../src/core/places.js';
import { normalizeLibrary as normalizeCards } from '../src/core/cards.js';

const LINE = '[[КУБ: уйти от удара | сложность 15]]';

function setup() {
  const handlers = {}, extensionSettings = {};
  const chat = [{ name: 'N', mes: 'Start.', is_user: false }, { name: 'N', mes: `The blade falls. ${LINE}`, is_user: false }];
  const chatMetadata = { sceneJournal: { cast: [{ id: 'me', name: 'Me', persona: true, present: true }, { id: 'bo', name: 'Bo', present: true }] } };
  const names = ['MESSAGE_RECEIVED', 'MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_DELETED', 'CHAT_CHANGED'];
  const model = { requests: 0 };
  globalThis.SillyTavern = { getContext: () => ({
    chat, chatId: 'A', chatMetadata, name1: 'Me', extensionSettings,
    eventTypes: Object.fromEntries(names.map(n => [n, n])),
    eventSource: { on: (t, f) => (handlers[t] ??= []).push(f), removeListener() {} },
    setExtensionPrompt() {}, saveMetadataDebounced() {},
    ConnectionManagerRequestService: { sendRequest: async () => { model.requests += 1; return { content: '{}' }; } },
  }) };
  const settings = getSettings({ extensionSettings });
  Object.assign(settings.aux, { mode: 'profile', profileId: 'p', minGapMs: 0, fallbackToMain: false });
  Object.assign(settings.chronicle, { auto: false, newToCards: false, requestMode: 'grouped', scene: false, items: false, itemsAlways: false, body: true, autoApplyBody: true, place: false, know: false, journal: false, relations: false });
  const shared = {}, deps = { settings, shared, save() {} };
  const stops = [startScene(deps), startChronicle(deps)];
  const emit = (type, arg) => { for (const fn of handlers[type] ?? []) fn(arg); };
  emit('MESSAGE_RECEIVED', 1);
  const scene = shared.scene;
  return {
    chat, model, scene, chronicle: shared.chronicle, emit,
    wounds: () => scene.get().bodies.me?.wounds.length ?? 0,
    roll: () => scene.rollCheck({ dice: [2] }),
    stop() { for (const s of stops.reverse()) s?.(); },
  };
}

test('B7: повторный разбор ответа не снимает рану от броска куба', async () => {
  const s = setup();
  s.roll();
  assert.equal(s.wounds(), 1);
  await s.chronicle.run(1, { force: true });
  await s.chronicle.run(1, { force: true });
  assert.equal(s.wounds(), 1);
  s.stop();
});

test('B3: правка без изменения проверки не даёт бросить куб заново, рана остаётся', () => {
  const s = setup();
  s.roll();
  s.chat[1].mes = `The heavy blade falls. ${LINE}`;           // поправили слова, строка куба та же
  s.emit('MESSAGE_EDITED', 1);
  assert.equal(s.roll(), null);
  assert.equal(s.wounds(), 1);
  s.stop();
});

test('B3: свайп на новый ответ снимает рану прежнего броска и даёт новый', () => {
  const s = setup();
  s.roll();
  s.chat[1].mes = `A different blade. ${LINE}`;
  s.emit('MESSAGE_SWIPED', 1);
  assert.equal(s.wounds(), 0);
  assert.ok(s.roll());
  assert.equal(s.wounds(), 1);
  s.stop();
});

test('B3: убрали строку куба правкой — рана от броска снимается', () => {
  const s = setup();
  s.roll();
  s.chat[1].mes = 'The blade misses.';
  s.emit('MESSAGE_EDITED', 1);
  assert.equal(s.wounds(), 0);
  s.stop();
});

test('B3: правка давнего ответа не заводит по нему новую проверку', () => {
  const s = setup();
  s.roll();
  s.chat.push({ name: 'N', mes: 'Later.', is_user: false });
  s.emit('MESSAGE_RECEIVED', 2);
  s.emit('MESSAGE_EDITED', 1);
  assert.equal(s.roll(), null);
  assert.equal(s.wounds(), 1);
  s.stop();
});

test('удаление ответа по-прежнему снимает рану от его броска', () => {
  const s = setup();
  s.roll();
  s.chat.pop();
  s.emit('MESSAGE_DELETED', 1);
  assert.equal(s.wounds(), 0);
  s.stop();
});

test('A13: ответ, чьи записи уже выпали из журнала отмены, повторно не разбирается', async () => {
  const s = setup();
  for (let i = 0; i < 700; i++) s.scene.applyCastChange({ personId: 'bo', present: i % 2 === 1, at: 1 + Math.floor(i / 100), label: 'x' });
  for (let i = 0; i < 8; i++) s.chat.push({ name: 'N', mes: 'More text here.', is_user: false });
  assert.equal(await s.chronicle.run(1, { force: true }), false);
  assert.equal(s.model.requests, 0);
  assert.match(s.chronicle.get().note, /слишком давний/);
  // после удаления сообщений номера освобождаются: новые ответы разбираются
  s.chat.length = 2;
  s.emit('MESSAGE_DELETED', 2);
  s.chat.push({ name: 'N', mes: 'A new reply with a wound.', is_user: false });
  await s.chronicle.run(2, { force: true });
  assert.doesNotMatch(s.chronicle.get().note, /слишком давний/);
  s.stop();
});

test('A14: id «__proto__» из чужого файла не доезжает до состояния', () => {
  const dirty = text => JSON.parse(text);
  const state = normalizeState(dirty('{"cast":[{"id":"__proto__","name":"X"}],"relations":{"log":[{"id":"1","at":0,"kind":"body","personId":"__proto__","add":{"conds":["c"]}}]},"map":{"current":"__proto__","over":{"__proto__":{"notes":["n"]}},"nodes":[{"id":"__proto__","name":"Y"}]}}'));
  assert.equal(JSON.stringify(state).includes('__proto__'), false);
  assert.equal(Object.getPrototypeOf(state.map.over), Object.prototype);
  assert.equal(JSON.stringify(normalizeMap(dirty('{"nodes":[{"id":"__proto__","name":"Y"}]}'))).includes('__proto__'), false);
  assert.equal(normalizePlaces(dirty('{"nodes":[{"id":"__proto__","name":"Y"}]}')).nodes.length, 0);
  assert.equal(normalizeCards(dirty('{"cards":[{"id":"__proto__","name":"Z","sections":[{"id":"__proto__","text":"t"}]}]}')).cards.length, 0);
  assert.equal(({}).notes, undefined);
});
