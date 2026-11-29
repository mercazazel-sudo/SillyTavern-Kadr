// F1: привязка записи лорбука к месту чата живёт в этом чате и не действует там, где такого места нет.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startScene } from '../src/scene-service.js';
import { startPlaceLore } from '../src/placelore-service.js';
import { startTriage } from '../src/triage-service.js';
import { getSettings } from '../src/settings.js';

const tick = () => new Promise(r => setTimeout(r, 20));
const entries = { 0: { uid: 0, comment: 'Дворец', content: 'Дворец тих и пуст.', key: ['дворец'] }, 1: { uid: 1, comment: 'Дорога', content: 'Дорога разбита.', key: ['дорога'] } };

function setup() {
  const handlers = {}, extensionSettings = {}, chats = {};
  let current;
  const open = id => (current = chats[id] ??= { chatId: id, chatMetadata: {}, chat: [{ name: 'N', mes: 'Hello.' }] });
  const emit = (type, arg) => { for (const fn of handlers[type] ?? []) fn(arg); };
  const names = ['CHAT_CHANGED', 'WORLDINFO_ENTRIES_LOADED'];
  globalThis.SillyTavern = {
    getContext: () => ({
      ...current, name1: 'Me', extensionSettings,
      eventTypes: Object.fromEntries(names.map(n => [n, n])),
      eventSource: { on: (t, f) => (handlers[t] ??= []).push(f), removeListener() {} },
      setExtensionPrompt() {}, saveMetadataDebounced() {},
      getWorldInfoNames: () => ['Книга'], loadWorldInfo: async () => ({ entries }),
    }),
  };
  const settings = getSettings({ extensionSettings });
  const shared = { cards: { boundBooks: async () => ['Книга'], loadEntries: async () => Object.values(entries), get: () => ({ cards: [] }) } };
  const deps = { settings, shared, save() {} };
  open('A');
  const stops = [startScene(deps), startPlaceLore(deps), startTriage(deps)];
  const scene = shared.scene;
  return {
    settings, scene, shared,
    open: id => { open(id); emit('CHAT_CHANGED'); },
    links: () => scene.get().placeLinks.map(l => `${l.entry}:${l.when}`),
    /** Что из лорбука осталось после вырезания. */
    sent() { const list = Object.values(entries).map(e => ({ ...e, world: 'Книга' })); emit('WORLDINFO_ENTRIES_LOADED', { list }); return list.map(e => e.comment); },
    offered: async () => (await shared.triage.scan('Книга')).plan.map(p => p.title),
    stop() { for (const s of stops.reverse()) s(); },
  };
}

test('привязка к месту чата хранится в чате, а не в общих настройках', async () => {
  const s = setup();
  const id = s.scene.addPlace({ name: 'Дворец', scope: 'chat' });
  assert.equal(s.scene.addPlaceLink(id, { entry: 'Дворец', book: 'Книга', when: 'here' }), true);
  assert.deepEqual(s.links(), ['Дворец:here']);
  assert.deepEqual(s.settings.placeLinks, []);
  s.open('B');
  assert.deepEqual(s.links(), []);
  await tick();
  assert.deepEqual(s.sent(), ['Дворец', 'Дорога']);
  assert.deepEqual(await s.offered(), ['Дворец', 'Дорога']);
  s.open('A');
  await tick();
  assert.deepEqual(s.sent(), ['Дорога']);
  assert.deepEqual(await s.offered(), ['Дорога']);
  s.stop();
});

test('правило и отвязка у места чата работают и общих настроек не трогают', () => {
  const s = setup();
  const id = s.scene.addPlace({ name: 'Дворец', scope: 'chat' });
  s.scene.addPlaceLink(id, { entry: 'Дворец', book: 'Книга' });
  assert.equal(s.scene.setLoreWhen(id, 'Дворец', 'never'), true);
  assert.deepEqual(s.links(), ['Дворец:never']);
  assert.equal(s.scene.removePlaceLink(id, 'Дворец'), true);
  assert.deepEqual(s.links(), []);
  assert.deepEqual(s.settings.placeLinks, []);
  s.stop();
});

test('привязка к общему месту остаётся общей, удаление места убирает и её', async () => {
  const s = setup();
  const id = s.scene.addPlace({ name: 'Дорога' });
  s.scene.addPlaceLink(id, { entry: 'Дорога', book: 'Книга' });
  s.open('B');
  assert.deepEqual(s.links(), ['Дорога:here_or_keys']);
  s.scene.removePlace(id);
  assert.deepEqual(s.settings.placeLinks, []);
  assert.deepEqual(await s.offered(), ['Дворец', 'Дорога']);
  s.stop();
});

test('старая привязка из общих настроек действует только там, где есть её место', async () => {
  const s = setup();
  const id = s.scene.addPlace({ name: 'Дворец', scope: 'chat' });
  s.settings.placeLinks = [{ placeId: id, entry: 'Дворец', book: 'Книга', when: 'here', how: 'вручную' }];
  assert.deepEqual(s.links(), ['Дворец:here']);
  s.open('B');
  assert.deepEqual(s.links(), []);
  await tick();
  assert.deepEqual(s.sent(), ['Дворец', 'Дорога']);                  // раньше «когда герои здесь» вырезало запись и тут
  s.open('A');
  s.scene.removePlace(id);
  assert.deepEqual(await s.offered(), ['Дворец', 'Дорога']);
  s.stop();
});

test('одноимённая запись из другой книги из разбора не пропадает', async () => {
  const s = setup();
  const id = s.scene.addPlace({ name: 'Дворец', scope: 'chat' });
  s.scene.addPlaceLink(id, { entry: 'Дворец', book: 'Другая' });
  assert.deepEqual(await s.offered(), ['Дворец', 'Дорога']);
  s.stop();
});
