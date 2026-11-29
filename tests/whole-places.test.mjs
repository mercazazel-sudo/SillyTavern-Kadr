// F4: в плане «лорбук одной анкетой» место можно связать с уже имеющимся на карте.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startScene } from '../src/scene-service.js';
import { startCards } from '../src/cards-service.js';
import { startTriage } from '../src/triage-service.js';
import { getSettings } from '../src/settings.js';

const entries = { 0: { uid: 0, comment: '1. Внешность', content: 'Белые кудри.', key: [], disable: false }, 1: { uid: 1, comment: '8. Дворец и дом Сзарров', content: 'Дворец тих.', key: [], disable: false } };

function setup() {
  const extensionSettings = {};
  const chat = { chatId: 'A', chatMetadata: {}, chat: [{ name: 'N', mes: 'Hello.' }] };
  globalThis.SillyTavern = { getContext: () => ({
    ...chat, name1: 'Me', extensionSettings, characters: [], powerUserSettings: {},
    eventTypes: {}, eventSource: { on() {}, removeListener() {} }, setExtensionPrompt() {}, saveMetadataDebounced() {},
    getWorldInfoNames: () => ['Книга'], loadWorldInfo: async () => ({ entries }),
  }) };
  const settings = getSettings({ extensionSettings });
  settings.cardsOnlyBound = false;
  const shared = {};
  const deps = { settings, shared, save() {} };
  const stops = [startScene(deps), startCards(deps), startTriage(deps)];
  return { scene: shared.scene, cards: shared.cards, stop() { for (const s of stops.reverse()) s(); } };
}
const place = plan => plan.find(p => p.uid === '1');
const names = s => s.scene.get().placeNodes.map(n => n.name);

test('выбранное место получает привязку, второго не создаётся', async () => {
  const s = setup();
  const id = s.scene.addPlace({ name: 'Замок вампира' });
  const { plan } = await s.cards.planBookAsOne('Книга', 'Астарион');
  Object.assign(place(plan), { kind: 'place', name: 'Дворец и дом Сзарров', link: true, matchId: id });
  await s.cards.importBookAsOne('Книга', 'Астарион', plan);
  assert.deepEqual(names(s), ['Замок вампира']);
  assert.deepEqual(s.scene.get().placeLinks.map(l => [l.placeId, l.entry]), [[id, '8. Дворец и дом Сзарров']]);

  // повторная сборка: прежняя привязка подставляется сама, дубль не появляется
  const again = await s.cards.planBookAsOne('Книга', 'Астарион');
  assert.equal(place(again.plan).kind, 'place');
  assert.equal(place(again.plan).matchId, id);
  assert.equal(place(again.plan).link, true);
  await s.cards.importBookAsOne('Книга', 'Астарион', again.plan);
  assert.deepEqual(names(s), ['Замок вампира']);
  s.stop();
});

test('одноимённое место на карте предлагается сразу', async () => {
  const s = setup();
  const id = s.scene.addPlace({ name: 'Дворец и дом Сзарров' });
  const { plan } = await s.cards.planBookAsOne('Книга', 'Астарион');
  assert.equal(place(plan).kind, 'place');
  assert.equal(place(plan).matchId, id);
  s.stop();
});
