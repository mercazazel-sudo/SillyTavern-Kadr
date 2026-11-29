// Правка ответа разбирает его заново; кубик на тот же ход тот же; героя узнают по расе и в падеже во всех задачах.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startScene } from '../src/scene-service.js';
import { startChronicle } from '../src/chronicle-service.js';
import { getSettings } from '../src/settings.js';
import { parseItems, parseRelations, parseScene } from '../src/core/chronicle.js';

const tick = () => new Promise(r => setTimeout(r, 30));
const LINE = '[[КУБ: уйти от удара | сложность 15]]';
const msg = (i, text, user = false) => ({ name: user ? 'Me' : 'N', is_user: user, mes: text, send_date: `2026-11-30T10:${String(i).padStart(2, '0')}:00.000Z` });

function setup({ auto = true } = {}) {
  const handlers = {}, extensionSettings = {};
  const chat = [msg(0, 'Start.'), msg(1, 'I draw back.', true)];
  const chatMetadata = { sceneJournal: { cast: [{ id: 'me', name: 'Me', persona: true, present: true }, { id: 'bo', name: 'Borin', persona: false, present: false }] } };
  const names = ['MESSAGE_SENT', 'MESSAGE_RECEIVED', 'MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_DELETED', 'CHAT_CHANGED'];
  const model = { requests: 0, answer: () => ({ present: ['Borin'], new: [] }) };
  globalThis.SillyTavern = { getContext: () => ({
    chat, chatId: 'A', chatMetadata, name1: 'Me', extensionSettings,
    eventTypes: Object.fromEntries(names.map(n => [n, n])),
    eventSource: { on: (t, f) => (handlers[t] ??= []).push(f), removeListener() {} },
    setExtensionPrompt() {}, saveMetadataDebounced() {},
    ConnectionManagerRequestService: { sendRequest: async () => { model.requests += 1; return { content: JSON.stringify(await model.answer()) }; } },
  }) };
  const settings = getSettings({ extensionSettings });
  Object.assign(settings.aux, { mode: 'profile', profileId: 'p', minGapMs: 0, fallbackToMain: false });
  Object.assign(settings.chronicle, { auto: false, newToCards: false, requestMode: 'grouped', scene: true, autoApplyScene: true, items: false, itemsAlways: false, body: false, place: false, know: false, journal: false, relations: false });
  const shared = {}, deps = { settings, shared, save() {} };
  const stops = [startScene(deps), startChronicle(deps)];
  const emit = (type, ...args) => { for (const fn of handlers[type] ?? []) fn(...args); };
  emit('CHAT_CHANGED');
  const scene = shared.scene;
  return {
    chat, model, settings, scene, chronicle: shared.chronicle, emit, auto: () => { settings.chronicle.auto = auto; },
    reply(text, type = 'normal') { chat.push(msg(chat.length, text)); emit('MESSAGE_RECEIVED', chat.length - 1, type); },
    there: () => scene.get().cast.find(p => p.id === 'bo').present,
    wounds: () => scene.get().bodies.me?.wounds.length ?? 0,
    check: () => scene.get().fate.check,
    stop() { for (const f of stops.reverse()) f?.(); },
  };
}
async function analysed(opts) {
  const s = setup(opts);
  s.reply('Borin enters the hall.');
  await s.chronicle.run(2, { force: true });
  assert.equal(s.there(), true);
  s.auto();
  return s;
}
const edit = async (s, text) => { s.chat[2].mes = text; s.emit('MESSAGE_EDITED', 2); await tick(); };

test('правка: ответ разбирается заново, а не просто теряет записи', async () => {
  const s = await analysed();
  const before = s.model.requests;
  await edit(s, 'Borin enters the great hall.');
  assert.equal(s.model.requests, before + 1);
  assert.equal(s.there(), true);
  assert.equal(s.scene.get().relations.log.filter(e => e.kind === 'cast').length, 1);
  s.stop();
});

test('правка: разбор не вышел, прежние записи остаются', async () => {
  const s = await analysed();
  s.model.answer = () => { throw new Error('500'); };
  await edit(s, 'Borin enters the great hall.');
  assert.equal(s.there(), true);
  s.stop();
});

test('правка без изменения текста запроса не делает', async () => {
  const s = await analysed();
  const before = s.model.requests;
  s.emit('MESSAGE_EDITED', 2);
  await tick();
  assert.equal(s.model.requests, before);
  assert.equal(s.there(), true);
  s.stop();
});

test('правка без автозапуска: как раньше, записи ответа снимаются', async () => {
  const s = await analysed({ auto: false });
  const before = s.model.requests;
  await edit(s, 'Nobody came.');
  assert.equal(s.model.requests, before);
  assert.equal(s.there(), false);
  s.stop();
});

test('куб: свайп и перегенерация на тот же ход дают тот же бросок, рана одна', () => {
  const s = setup();
  s.reply(`The blade falls. ${LINE}`);
  s.scene.rollCheck({ dice: [2] });
  assert.equal(s.wounds(), 1);
  // свайп на новую генерацию
  s.chat[2] = { ...msg(7, '...') }; s.emit('MESSAGE_SWIPED', 2);
  s.chat[2].mes = `Another blade. [[КУБ: отскочить | сложность 12]]`; s.emit('MESSAGE_RECEIVED', 2, 'swipe');
  assert.deepEqual(s.check().roll.dice, [2]);
  assert.equal(s.scene.rollCheck({ dice: [20] }), null);
  assert.equal(s.wounds(), 1);
  assert.equal(s.scene.get().fate.event.sent, false);          // результат ещё должен уйти рассказчику
  // перегенерация: удалили и получили заново
  s.chat.pop(); s.emit('MESSAGE_DELETED', 2);
  s.reply(`Third blade. ${LINE}`);
  assert.deepEqual(s.check().roll.dice, [2]);
  assert.equal(s.wounds(), 1);
  s.stop();
});

test('куб: новый ход игрока даёт новый бросок', () => {
  const s = setup();
  s.reply(`The blade falls. ${LINE}`);
  s.scene.rollCheck({ dice: [2] });
  s.chat.push(msg(3, 'I roll aside.', true)); s.emit('MESSAGE_SENT', 3);
  s.reply(`Again. ${LINE}`);
  assert.equal(s.check().roll, null);
  s.stop();
});

const people = [{ id: 'az', name: 'Тарен', persona: false, present: true, aliases: [], race: 'тифлинг' }, { id: 'as', name: 'Мирель', persona: false, present: false, aliases: [], race: 'эльф' }];

test('вещи: раса и падеж ведут к хозяину', () => {
  for (const owner of ['тифлинг', 'Тарена']) assert.equal(parseItems({ changes: [{ owner, op: 'gain', item: 'кинжал' }] }, { people, items: [] })[0]?.ownerId, 'az', owner);
});

test('состав: раса не плодит нового героя и узнаётся как известный', () => {
  const out = parseScene({ present: ['тифлинг', 'эльфа'], new: [{ name: 'Тифлинг' }] }, people, 'Тифлинг и эльфа вошли.');
  assert.deepEqual(out.map(p => [p.kind, p.personId]), [['arrive', 'as']]);
});

test('отношения: раса и падеж ведут к людям', () => {
  const out = parseRelations({ changes: [{ from: 'эльф', to: 'Тарена', scale: 'trust', delta: 5, evidence: 'смотрит' }] }, { cast: people.map(p => ({ ...p, present: true })), lines: [], shared: [] });
  assert.deepEqual(out.map(p => [p.fromId, p.toId]), [['as', 'az']]);
});
