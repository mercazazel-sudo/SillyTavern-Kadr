import test from 'node:test';
import assert from 'node:assert/strict';
import { startScene } from '../src/scene-service.js';
import { startChronicle } from '../src/chronicle-service.js';
import { getSettings } from '../src/settings.js';

const tick = () => new Promise(r => setTimeout(r, 20));

/** Настоящие службы обстановки и Архивариуса; Таверна и модель — подставные. */
function setup({ tasks = ['scene'], mode = 'grouped' } = {}) {
  const handlers = {};
  const extensionSettings = {};
  const chats = {};
  let current;
  const open = id => {
    current = chats[id] ??= { chatId: id, chatMetadata: {}, chat: [{ name: 'N', mes: 'Hello.', is_user: false }, { name: 'N', mes: 'Then Borin walked into the hall and said: I am Borin.', is_user: false }] };
    return current;
  };
  const emit = (type, arg) => { for (const fn of handlers[type] ?? []) fn(arg); };
  const model = { requests: 0, answer: () => ({}), waiting: [] };
  const names = ['MESSAGE_RECEIVED', 'MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_DELETED', 'CHAT_CHANGED', 'MESSAGE_SENT'];
  globalThis.SillyTavern = {
    getContext: () => ({
      ...current, name1: 'Me', extensionSettings,
      eventTypes: Object.fromEntries(names.map(n => [n, n])),
      eventSource: { on: (t, f) => (handlers[t] ??= []).push(f), removeListener() {} },
      setExtensionPrompt() {}, saveMetadataDebounced() {},
      ConnectionManagerRequestService: {
        sendRequest: async (_id, messages) => { model.requests += 1; const out = await model.answer(messages); return { content: JSON.stringify(out) }; },
      },
    }),
  };
  const settings = getSettings({ extensionSettings });
  Object.assign(settings.aux, { mode: 'profile', profileId: 'p', minGapMs: 0, fallbackToMain: false });
  Object.assign(settings.chronicle, { auto: false, newToCards: false, requestMode: mode, scene: false, items: false, itemsAlways: false, body: false, place: false, know: false, journal: false, relations: false });
  for (const t of tasks) settings.chronicle[t] = true;
  const shared = {};
  const deps = { settings, shared, save() {} };
  open('A');
  const stopScene = startScene(deps);
  const stopChronicle = startChronicle(deps);
  const scene = shared.scene, chronicle = shared.chronicle;
  return {
    settings, model, scene, chronicle, emit,
    open: id => { open(id); emit('CHAT_CHANGED'); },
    get chat() { return current; },
    cast: () => scene.get().cast.filter(p => p.present && !p.persona).map(p => p.name),
    /** Ответ модели придёт только по команде. */
    hold() { model.answer = () => new Promise(resolve => model.waiting.push(resolve)); },
    release(value) { model.waiting.shift()(value); },
    stop() { stopChronicle?.(); stopScene?.(); },
  };
}

const newBorin = { present: [], new: [{ name: 'Borin', present: true }] };

test('смена чата во время разбора: в новый чат ничего не пишется', async () => {
  const s = setup();
  s.hold();
  const run = s.chronicle.run(1, { force: true });
  await tick();
  s.open('B');
  s.release(newBorin);
  assert.equal(await run, false);
  assert.deepEqual(s.cast(), []);
  s.stop();
});

test('ответ изменился во время разбора: результат не применяется', async () => {
  const s = setup();
  s.hold();
  const run = s.chronicle.run(1, { force: true });
  await tick();
  s.chat.chat[1].mes = 'Then Borin left.';
  s.release(newBorin);
  assert.equal(await run, false);
  assert.deepEqual(s.cast(), []);
  assert.equal(s.chronicle.get().busy, false);
  s.stop();
});

test('повторный разбор с упавшим запросом не стирает прежние изменения', async () => {
  const s = setup();
  s.model.answer = () => newBorin;
  await s.chronicle.run(1, { force: true });
  assert.deepEqual(s.cast(), ['Borin']);
  s.model.answer = () => { throw new Error('500'); };
  await s.chronicle.run(1, { force: true });
  assert.deepEqual(s.cast(), ['Borin']);
  s.stop();
});

test('повторный разбор видит состояние до этого ответа и не удваивает изменения', async () => {
  const s = setup();
  const prompts = [];
  s.model.answer = messages => { prompts.push(messages[1].content); return newBorin; };
  await s.chronicle.run(1, { force: true });
  await s.chronicle.run(1, { force: true });
  assert.deepEqual(s.cast(), ['Borin']);
  assert.equal(prompts[1], prompts[0]);                       // второй запрос построен так, будто первого разбора не было
  assert.equal(s.scene.get().relations.log.filter(e => e.at === 1).length, 1);
  s.stop();
});

test('повторный разбор: упавшая пачка сохраняет прежнее, прошедшая заменяется', async () => {
  const s = setup({ tasks: ['scene', 'items'] });
  const gain = item => ({ changes: [{ op: 'gain', owner: 'party', item }] });
  const things = () => s.scene.get().inventory.map(i => i.name);
  s.model.answer = messages => (/Recorded inventory/.test(messages[1].content) ? gain('rope') : newBorin);
  await s.chronicle.run(1, { force: true });
  assert.deepEqual(s.cast(), ['Borin']);
  assert.deepEqual(things(), ['rope']);
  s.model.answer = messages => { if (/Recorded inventory/.test(messages[1].content)) return gain('lamp'); throw new Error('500'); };
  await s.chronicle.run(1, { force: true });
  assert.deepEqual(s.cast(), ['Borin']);
  assert.deepEqual(things(), ['lamp']);
  s.stop();
});

test('режим «по одной задаче»: повторный разбор не теряет героя, на котором уже есть чувства', async () => {
  const s = setup({ tasks: ['scene', 'relations'], mode: 'split' });
  s.scene.addCast('Ann');
  const feel = { changes: [{ from: 'Borin', to: 'Ann', scale: 'trust', delta: 3, evidence: 'said so' }] };
  s.model.answer = messages => (/"scale"|trust/i.test(messages[1].content) ? feel : newBorin);
  await s.chronicle.run(1, { force: true });
  await s.chronicle.run(1, { force: true });
  assert.ok(s.cast().includes('Borin'));
  const borin = s.scene.get().cast.find(p => p.name === 'Borin').id;
  const line = s.scene.get().relations.lines.find(l => l.from === borin && l.scales.trust);
  assert.equal(line?.scales.trust, 3);
  s.stop();
});

test('очередь разбирается и после отброшенного результата', async () => {
  const s = setup();
  s.hold();
  const first = s.chronicle.run(1, { force: true });
  await tick();
  s.chat.chat[1].mes = 'Then Dora walked in: I am Dora.';
  await s.chronicle.run(1, { force: true });                   // встал в очередь
  s.model.answer = () => ({ present: [], new: [{ name: 'Dora', present: true }] });
  s.release(newBorin);
  await first;
  await tick();
  assert.deepEqual(s.cast(), ['Dora']);
  assert.equal(s.chronicle.get().busy, false);
  s.stop();
});

test('сбой при записи не оставляет службу занятой', async () => {
  const s = setup();
  s.model.answer = () => newBorin;
  const original = s.scene.applyNewPerson;
  s.scene.applyNewPerson = () => { throw new Error('boom'); };
  await s.chronicle.run(1, { force: true });
  assert.equal(s.chronicle.get().busy, false);
  assert.match(s.chronicle.get().error, /boom/);
  s.scene.applyNewPerson = original;
  await s.chronicle.run(1, { force: true });
  assert.deepEqual(s.cast(), ['Borin']);
  s.stop();
});

test('молчащий профиль подключения обрывается по тайм-ауту', async () => {
  const s = setup();
  s.settings.aux.timeoutMs = 30;
  s.model.answer = () => new Promise(() => {});
  await s.chronicle.run(1, { force: true });
  assert.equal(s.chronicle.get().busy, false);
  assert.match(s.chronicle.get().error, /молчит/);
  s.stop();
});

test('занятость и заметки видны только в том чате, где идёт разбор', async () => {
  const s = setup();
  s.hold();
  const run = s.chronicle.run(1, { force: true });
  await tick();
  assert.equal(s.chronicle.get().busy, true);
  s.open('B');
  assert.equal(s.chronicle.get().busy, false);
  assert.equal(s.chronicle.get().note, '');
  s.open('A');
  assert.equal(s.chronicle.get().busy, true);
  s.open('B');
  s.release(newBorin);
  await run;
  assert.equal(s.chronicle.get().note, '');                    // «отброшен» про чат A в чате B не показывается
  s.open('A');
  assert.equal(s.chat.chatMetadata.sceneJournalRuns.find(r => r.index === 1).state, 'отброшен');
  s.stop();
});
