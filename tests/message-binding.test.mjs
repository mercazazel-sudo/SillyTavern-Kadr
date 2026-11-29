// A2, B2: записи держатся за своё сообщение, а не за номер.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alignMarks, markOf } from '../src/core/marks.js';
import { startScene } from '../src/scene-service.js';
import { startChronicle } from '../src/chronicle-service.js';
import { startDigest } from '../src/digest-service.js';
import { getSettings } from '../src/settings.js';

const msg = (i, text = `reply ${i}`) => ({ name: 'N', is_user: false, mes: text, send_date: `2026-11-29T10:${String(i).padStart(2, '0')}:00.000Z` });
const marks = list => list.map(markOf);

test('выравнивание: удаление из середины, правка, свайп и вставка', () => {
  const a = [msg(0), msg(1), msg(2), msg(3)];
  assert.deepEqual(alignMarks(marks(a), marks([a[0], a[2], a[3]])), [0, null, 1, 2]);
  assert.deepEqual(alignMarks(marks(a), marks([a[0], { ...a[1], mes: 'edited' }, a[2], a[3]])), [0, 1, 2, 3]);
  assert.deepEqual(alignMarks(marks(a), marks([a[0], a[1], a[2], { ...msg(9), mes: 'swiped' }])), [0, 1, 2, 3]);
  assert.deepEqual(alignMarks(marks(a), marks([a[0], msg(7), a[1], a[2], a[3]])), [0, 2, 3, 4]);
  const twins = [msg(0), msg(1, 'same'), msg(1, 'same'), msg(2)];
  assert.deepEqual(alignMarks(marks(twins), marks([twins[0], twins[1], twins[3]])).filter(x => x !== null), [0, 1, 2]);
});

function setup() {
  const handlers = {}, extensionSettings = {};
  const chat = [msg(0, 'Start.')];
  const chatMetadata = { sceneJournal: { cast: [{ id: 'bo', name: 'Bo', persona: false, present: false }] } };
  const names = ['MESSAGE_SENT', 'MESSAGE_RECEIVED', 'MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_DELETED', 'CHAT_CHANGED'];
  globalThis.SillyTavern = { getContext: () => ({
    chat, chatId: 'A', chatMetadata, name1: 'Me', extensionSettings,
    eventTypes: Object.fromEntries(names.map(n => [n, n])),
    eventSource: { on: (t, f) => (handlers[t] ??= []).push(f), removeListener() {} },
    setExtensionPrompt() {}, saveMetadataDebounced() {}, executeSlashCommands: async () => {},
  }) };
  const settings = getSettings({ extensionSettings });
  settings.autoStep = true; settings.stepMinutes = 10;
  const shared = {}, deps = { settings, shared, save() {} };
  const stops = [startScene(deps), startChronicle(deps), startDigest(deps)];
  const emit = (type, ...args) => { for (const fn of handlers[type] ?? []) fn(...args); };
  emit('CHAT_CHANGED');
  const s = {
    chat, chatMetadata, settings, scene: shared.scene, emit,
    reply(text) { chat.push(msg(chat.length, text)); emit('MESSAGE_RECEIVED', chat.length - 1); },
    remove(i) { chat.splice(i, 1); emit('MESSAGE_DELETED', chat.length); },
    state: () => shared.scene.get().state,
    present: () => s.state().cast[0].present,
    stop() { for (const f of stops.reverse()) f?.(); },
  };
  return s;
}
const story = () => { const s = setup(); s.reply('one'); s.reply('two'); s.reply('three'); return s; };

test('удаление из середины откатывает записи именно удалённого ответа, остальные переезжают', () => {
  const s = story();
  s.scene.applyCastChange({ personId: 'bo', present: true, at: 1, label: 'пришёл' });
  s.scene.applyBodyChange({ op: 'wound', personId: 'bo', text: 'царапина', zone: 'chest', sev: 1, at: 3 });
  s.remove(1);
  assert.equal(s.present(), false);                                   // изменение удалённого ответа отменено
  assert.deepEqual(s.state().relations.log.map(e => [e.kind, e.at]), [['body', 2]]);
  assert.equal(s.state().bodies.bo.wounds.length, 1);                  // рана из последнего ответа цела
  assert.deepEqual(s.state().timeline.filter(e => e.type === 'step').map(e => e.at), [1, 2]);
  // а теперь удаляем то, что переехало
  s.remove(2);
  assert.equal(s.state().bodies.bo?.wounds.length ?? 0, 0);
  s.stop();
});

test('удаление сообщения без записей ничего не отменяет', () => {
  const s = story();
  s.scene.applyCastChange({ personId: 'bo', present: true, at: 3, label: 'пришёл' });
  s.remove(1);
  assert.equal(s.present(), true);
  assert.equal(s.state().relations.log[0].at, 2);
  s.stop();
});

test('вместе с номерами переезжают история разбора, граница сводки, появление анкет и проверка куба', () => {
  const s = story();
  s.reply('the blade [[КУБ: уйти | сложность 10]]');
  s.chatMetadata.sceneJournalRuns = [{ index: 1, state: 'готов' }, { index: 3, state: 'готов' }];
  s.chatMetadata.sceneJournalDigest = { text: 'сводка', upto: 2, snaps: [{ upto: -1, text: '' }], hidden: [] };
  s.scene.updateEntered({ add: ['k1'], remove: [], at: 5 });
  s.remove(3);
  assert.deepEqual(s.chatMetadata.sceneJournalRuns.map(r => r.index), [1]);
  assert.equal(s.chatMetadata.sceneJournalDigest.upto, 2);            // удалённое было после сводки
  assert.equal(s.state().cards.entered.k1, 4);
  assert.equal(s.state().fate.check.at, 3);
  s.remove(1);                                                        // а это уже внутри сводки: она откатывается
  assert.equal(s.chatMetadata.sceneJournalDigest.upto, -1);
  s.stop();
});

test('открытие чата, где сообщений меньше, само ничего не отменяет', () => {
  const s = story();
  s.scene.applyCastChange({ personId: 'bo', present: true, at: 3, label: 'пришёл' });
  s.chat.length = 2;
  s.emit('CHAT_CHANGED');
  assert.equal(s.present(), true);
  s.stop();
});

test('B2: правка давнего ответа не добавляет времени и не меняет режим', () => {
  const s = setup();
  s.settings.autoStep = false;
  s.reply('Quiet room.'); s.reply('More talk.');
  s.settings.autoStep = true;
  const before = JSON.stringify([s.state().timeline.filter(e => e.type === 'step'), s.state().fate.mode]);
  s.chat[1].mes = 'They attack! Swords drawn, an ambush.';
  s.emit('MESSAGE_EDITED', 1);
  assert.equal(JSON.stringify([s.state().timeline.filter(e => e.type === 'step'), s.state().fate.mode]), before);
  s.stop();
});

// Таверна вместе с новым ответом передаёт тип генерации вторым аргументом: это не «правка»
for (const type of ["normal", "swipe", "first_message"]) {
  test(`новый ответ (тип ${type}) прибавляет время`, () => {
    const s = setup();
    s.chat.push(msg(1, "A reply."));
    s.emit("MESSAGE_RECEIVED", 1, type);
    assert.deepEqual(s.state().timeline.filter(e => e.type === "step").map(e => e.at), [1]);
    s.stop();
  });
}
