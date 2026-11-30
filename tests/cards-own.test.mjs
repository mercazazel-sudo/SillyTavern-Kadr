// Раздел, влитый при объединении анкет, лорбук не заменяет и не удаляет.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLibrary, mergeCardsInto, mergeBookCards } from '../src/core/cards.js';

const book = name => ({ book: name, uids: [1] });
const sec = (id, title, text) => ({ id, title, text, keys: [] });
const lib = (dropSource) => normalizeLibrary({ cards: [
  { id: 'k', name: 'Астра', source: book('Книга'), sections: [sec('s1', 'Описание', 'из книги')] },
  { id: 'd', name: 'Астра', source: dropSource, sections: [sec('s1', 'Привычки', 'набрано руками')] },
] });
const refresh = (l, text = 'книжный текст') => mergeBookCards(l, [{ name: 'Астра', source: book('Книга'), sections: [{ title: 'Привычки', text, keys: [] }, { title: 'Описание', text: 'новое из книги', keys: [] }] }], () => 'new');
const textOf = (l, title) => l.cards[0].sections.find(s => s.title === title).text;

test('влитый руками набранный раздел переживает обновление из лорбука', () => {
  const l = lib(undefined);
  assert.equal(mergeCardsInto(l, 'k', 'd').ok, true);
  const saved = normalizeLibrary(l);                          // метка переживает сохранение
  const r = refresh(saved);
  assert.equal(textOf(saved, 'Привычки'), 'набрано руками');
  assert.equal(textOf(saved, 'Описание'), 'новое из книги');   // свои разделы книги обновляются как прежде
  assert.equal(r.kept, 1);
});

test('раздел из другой книги после объединения тоже не заменяется', () => {
  const l = lib(book('Другая'));
  mergeCardsInto(l, 'k', 'd');
  refresh(l);
  assert.equal(textOf(l, 'Привычки'), 'набрано руками');
});

test('дубль из той же книги остаётся обновляемым', () => {
  const l = lib(book('Книга'));
  mergeCardsInto(l, 'k', 'd');
  refresh(l);
  assert.equal(textOf(l, 'Привычки'), 'книжный текст');
});
