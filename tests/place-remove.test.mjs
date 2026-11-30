// Удаление места: окно говорит, что именно уйдёт, и вложенное не остаётся висеть без родителя.
import test from 'node:test';
import assert from 'node:assert/strict';
import { removalPlan, removalWarning, childrenOf } from '../src/core/places.js';
import { startScene } from '../src/scene-service.js';
import { getSettings } from '../src/settings.js';

const nodes = [
  { id: 'city', name: 'Город', parentId: '' },
  { id: 'palace', name: 'Дворец', parentId: 'city' },
  { id: 'hall', name: 'Зал', parentId: 'palace' },
  { id: 'niche', name: 'Ниша', parentId: 'hall' },
  { id: 'bed', name: 'Спальня', parentId: 'palace', local: true },
  { id: 'camp', name: 'Лагерь', parentId: '', local: true },
  { id: 'tent', name: 'Шатёр', parentId: 'camp', local: true },
  { id: 'chest', name: 'Сундук', parentId: 'tent', local: true },
];

test('общее место: уходят общие вложенные, места чата поднимаются', () => {
  const plan = removalPlan(nodes, 'palace');
  assert.deepEqual([...plan.gone].sort(), ['hall', 'niche', 'palace']);
  assert.deepEqual(plan.lifted, ['bed']);
  const text = removalWarning(nodes, 'palace');
  assert.match(text, /«Дворец»/);
  assert.match(text, /вложенными \(2\)/);
  assert.match(text, /из других чатов/);
  assert.match(text, /этого чата внутри \(1\).*уровень выше/);
});

test('место чата: уходит всё вложенное на любую глубину, про другие чаты речи нет', () => {
  assert.deepEqual([...removalPlan(nodes, 'camp').gone].sort(), ['camp', 'chest', 'tent']);
  const text = removalWarning(nodes, 'camp');
  assert.match(text, /вложенными \(2\)/);
  assert.doesNotMatch(text, /других чатов|уровень выше/);
});

test('место без вложенных: только имя', () => {
  assert.equal(removalWarning(nodes, 'chest'), 'Удалить «Сундук»?');
});

function setup() {
  let current;
  const chats = {}, extensionSettings = {};
  globalThis.SillyTavern = {
    getContext: () => ({
      ...current, name1: 'Me', extensionSettings, eventTypes: {},
      eventSource: { on() {}, removeListener() {} }, setExtensionPrompt() {}, saveMetadataDebounced() {},
    }),
  };
  current = chats.a = { chatId: 'a', chatMetadata: {}, chat: [{ name: 'N', mes: 'Hello.' }] };
  const shared = {};
  const stop = startScene({ settings: getSettings({ extensionSettings }), shared, save() {} });
  return { scene: shared.scene, stop };
}

test('служба: после удаления общего места комната этого чата поднята, а не потеряна', () => {
  const { scene, stop } = setup();
  const city = scene.addPlace({ name: 'Город' });
  const palace = scene.addPlace({ name: 'Дворец', parentId: city });
  const bed = scene.addPlace({ name: 'Спальня', parentId: palace, scope: 'chat' });
  assert.equal(scene.removePlace(palace), true);
  assert.deepEqual(childrenOf(scene.get().placeNodes, city).map(n => n.id), [bed]);
  stop();
});

test('служба: удаление места чата уносит и внуков', () => {
  const { scene, stop } = setup();
  const camp = scene.addPlace({ name: 'Лагерь', scope: 'chat' });
  const tent = scene.addPlace({ name: 'Шатёр', parentId: camp, scope: 'chat' });
  scene.addPlace({ name: 'Сундук', parentId: tent, scope: 'chat' });
  scene.removePlace(camp);
  assert.deepEqual(scene.get().placeNodes, []);
  stop();
});
