// Плашка под выделенным текстом: кнопка «В тайны» есть только там, где есть сами тайны.
import test from 'node:test';
import assert from 'node:assert/strict';
import { barHtml } from '../src/ui/selection.js';

test('без тайн в плашке только журнал', () => {
  const out = barHtml(false);
  assert.match(out, /data-act="journal"/);
  assert.doesNotMatch(out, /secret|тайн/i);
});

test('с тайнами обе кнопки', () => {
  assert.match(barHtml(true), /data-act="secret">В тайны</);
});
