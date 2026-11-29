// F3: битый JSON от модели — один повтор, кусок ответа в консоли, честная причина.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateJson, parseJsonObject } from '../src/llm.js';
import { startTriage } from '../src/triage-service.js';

const aux = { mode: 'profile', profileId: 'p', maxTokens: 4096, minGapMs: 0 };
const BAD = '{"items":[{"n":1,"name":"Гейл "Мудрый""}]}';
function context(replies) {
  const calls = { n: 0 };
  return { calls, chatId: 'c', chatMetadata: {}, eventTypes: {}, eventSource: { on() {}, removeListener() {} }, saveMetadataDebounced() {},
    ConnectionManagerRequestService: { sendRequest: async () => { const r = replies[Math.min(calls.n++, replies.length - 1)]; if (r instanceof Error) throw r; return { content: r }; } } };
}
const quiet = async run => { const seen = [], was = console.warn; console.warn = (...a) => seen.push(a.join(' ')); try { return { result: await run(), seen }; } finally { console.warn = was; } };

test('битый ответ переспрашивается один раз', async () => {
  const c = context([BAD, '{"ok":1}']);
  const { result } = await quiet(() => generateJson(c, aux, 'x'));
  assert.deepEqual(result, { ok: 1 });
  assert.equal(c.calls.n, 2);
});

test('два битых ответа подряд — ошибка, третьего запроса нет', async () => {
  const c = context([BAD]);
  await quiet(() => assert.rejects(() => generateJson(c, aux, 'x'), /повреждён/));
  assert.equal(c.calls.n, 2);
});

test('ошибка связи не переспрашивается как битый ответ', async () => {
  const c = context([new Error('Forbidden')]);
  await quiet(() => assert.rejects(() => generateJson(c, aux, 'x'), /Forbidden/));
  assert.equal(c.calls.n, 1);
});

test('в консоль уходит кусок ответа, который не разобрался', async () => {
  const { seen } = await quiet(async () => assert.throws(() => parseJsonObject(BAD), /повреждён/));
  assert.equal(seen.length, 1);
  assert.ok(seen[0].includes('Гейл "Мудрый"'));
});

test('разбор лорбука отдаёт причину, по которой модель не помогла', async () => {
  const c = context([BAD]);
  globalThis.SillyTavern = { getContext: () => c };
  const shared = { cards: { loadEntries: async () => [{ uid: 1, comment: 'Гейл', content: 'Маг.', key: [] }] } };
  const stop = startTriage({ settings: { enabled: true, aux }, shared });
  const was = console.error; console.error = () => {};
  try {
    const { result } = await quiet(() => shared.triage.scan('Книга'));
    assert.equal(result.modelUsed, false);
    assert.match(result.error, /повреждён/);
  } finally { console.error = was; stop(); }
});

// так отвечает связка провайдера с gemini: переносы строк внутри ключей, чисел и значений
test('переносы, вставленные посреди ключей, чисел и строк, не мешают разбору', async () => {
  const raw = '```json\n{\n  "items": [\n    { "\nn": 1\n2, "kind": "other\n", "name": "Kisses\n and Tenderness", "parent": nu\nll }\r\n  ]\n}\n```';
  const { result, seen } = await quiet(async () => parseJsonObject(raw));
  assert.deepEqual(result, { items: [{ n: 12, kind: 'other', name: 'Kisses and Tenderness', parent: null }] });
  assert.equal(seen.length, 0);
});

test('перенос внутри ключа не превращается в чужой ключ', () => {
  assert.deepEqual(parseJsonObject('{"ki\nnd": "person"}'), { kind: 'person' });
});
