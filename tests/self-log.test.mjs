// «Что изменилось само»: видны и отменяемы все записи, а не последние 14; блок не захлопывается от смены счётчика.
import test from 'node:test';
import assert from 'node:assert/strict';
import { selfLogHtml } from '../src/ui/self-log.js';
import { foldTitle } from '../src/ui/shell.js';

const entry = i => ({ id: `e${i}`, at: i, kind: 'rel', label: `запись <${i}>` });

test('в списке все записи, свежие сверху, у каждой кнопка отмены', () => {
  const html = selfLogHtml(Array.from({ length: 40 }, (_, i) => entry(i)));
  assert.equal(html.match(/data-undo=/g).length, 40);
  assert.ok(html.indexOf('data-undo="e39"') < html.indexOf('data-undo="e0"'));
  assert.match(html, /Что изменилось само · 40/);
  assert.match(html, /class="sj-rl sj-log"/);
  assert.match(html, /запись &lt;0&gt;/);
});

test('пустой журнал: блока нет', () => {
  assert.equal(selfLogHtml([]), '');
});

test('счётчик в заголовке не меняет ключ раскрытого блока', () => {
  assert.equal(foldTitle('Что изменилось само · 40'), foldTitle('Что изменилось само · 39'));
  assert.equal(foldTitle('  Уйдёт\n рассказчику · около 120 токенов'), 'Уйдёт рассказчику · около 120 токенов');
});
