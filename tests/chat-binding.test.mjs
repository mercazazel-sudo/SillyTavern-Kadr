// A8: долгая операция с анкетами начата в одном чате — в другой она ничего не пишет.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startCards } from '../src/cards-service.js';
import { startTriage } from '../src/triage-service.js';

const entries = { 0: { uid: 0, comment: '[ Гейл ] - Basic Info', content: 'Волшебник из Уотердипа.', key: [], disable: false } };
const card = () => ({ id: 'k1', name: 'Гейл', tier: 'main', aliases: [], image: '', source: { book: 'Книга', uids: ['0'] }, sections: [{ id: 's1', kind: 'basic', title: 'Basic Info', text: 'Old text.' }] });

function setup({ cards = [] } = {}) {
  const chats = { a: { sceneJournalCards: { cards: structuredClone(cards) } }, b: { sceneJournalCards: { cards: structuredClone(cards) } } };
  const context = {
    chatId: 'a', chatMetadata: chats.a, chat: [], name1: 'Тав', characters: [], powerUserSettings: {},
    eventTypes: {}, eventSource: { on() {}, removeListener() {} },
    setExtensionPrompt() {}, saveMetadataDebounced() {}, getWorldInfoNames: () => ['Книга'],
    loadWorldInfo: async () => { s.arrive(); return { entries }; },
    ConnectionManagerRequestService: { sendRequest: async () => { s.arrive(); return { content: s.reply }; } },
  };
  const s = {
    context, chats, reply: '{}', move: false,
    arrive() { if (s.move) { context.chatId = 'b'; context.chatMetadata = chats.b; } },
    in: name => chats[name].sceneJournalCards.cards,
  };
  globalThis.SillyTavern = { getContext: () => context };
  const settings = { enabled: true, cardsOnlyBound: false, aux: { mode: 'profile', profileId: 'p', maxTokens: 4096, minGapMs: 0 }, cards: { cards: [] } };
  s.shared = {};
  s.deps = { settings, shared: s.shared, save() {} };
  s.stop = startCards(s.deps);
  s.api = s.shared.cards;
  return s;
}
const moved = /чат сменился/i;
async function stays(s, run) {
  const before = JSON.stringify(s.chats.b);
  s.move = true;
  await assert.rejects(run, moved);
  assert.equal(JSON.stringify(s.chats.b), before);
  s.stop();
}

test('импорт лорбука', async () => { const s = setup(); await stays(s, () => s.api.importBook('Книга')); });
test('импорт отдельных записей', async () => { const s = setup(); await stays(s, () => s.api.importEntries('Книга', [{ uid: 0, name: 'Гейл' }])); });
test('весь лорбук одной анкетой', async () => { const s = setup(); await stays(s, () => s.api.importBookAsOne('Книга', 'Гейл')); });
test('план «лорбук об одном персонаже»', async () => { const s = setup(); await stays(s, () => s.api.planBookAsOne('Книга')); });
test('загрузить всё', async () => { const s = setup(); await stays(s, () => s.api.importAll()); });
test('обновить всё', async () => { const s = setup({ cards: [card()] }); await stays(s, () => s.api.reloadAll()); });
test('второстепенные', async () => { const s = setup(); await stays(s, () => s.api.importMinor(['Книга|Гейл'])); });
test('перевод анкеты', async () => {
  const s = setup({ cards: [card()] });
  s.reply = '{"title":"Основное","text":"Старый текст.","lead":"л","tagline":"т","facts":[],"titles":["Основное"]}';
  await stays(s, () => s.api.translateCard('k1'));
});

test('без смены чата импорт работает как раньше', async () => {
  const s = setup();
  await s.api.importBook('Книга');
  assert.equal(s.in('a')[0].name, 'Гейл');
  assert.equal(s.in('b').length, 0);
  s.stop();
});

test('разбор лорбука: чат сменили, пока создавались анкеты — мест и пометок в новом чате нет', async () => {
  const s = setup();
  const added = [];
  s.shared.scene = { get: () => ({ hasChat: false, placeNodes: [] }), subscribe: () => () => {}, addPlace: p => { added.push(p); return 'p1'; }, addPlaceLink: () => true };
  const stop = startTriage(s.deps);
  const before = JSON.stringify(s.chats.b);
  s.move = true;
  await assert.rejects(() => s.shared.triage.apply('Книга', [{ kind: 'person', uid: 0, name: 'Гейл', title: 'Гейл' }, { kind: 'place', uid: 1, name: 'Башня', title: 'Башня' }]), moved);
  assert.deepEqual(added, []);
  assert.equal(JSON.stringify(s.chats.b), before);
  stop(); s.stop();
});
