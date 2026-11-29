// Кадр ходит по карте сам. Грань: укрупнить место (дворец → город вокруг него) можно, только если из него явно вышли.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePlace, buildPlaceRequest } from '../src/core/chronicle.js';

const node = (id, name, parentId = '', kind = 'place') => ({ id, name, parentId, kind, aliases: [], traits: [], notes: [] });
const nodes = [node('city', 'Врата Балдура'), node('low', 'Нижний город', 'city', 'folder'), node('palace', 'Дворец наместника', 'low'), node('shop', 'Лавка зеркал', 'low'), node('road', 'Дорога Воскрешения')];
const moved = (name, current, left) => parsePlace({ current: { name, left } }, { nodes, current })?.[0]?.current?.id ?? null;

test('назван город вокруг дворца, а выхода не было: остаёмся во дворце', () => {
  assert.equal(moved('Врата Балдура', 'palace', false), null);
  assert.equal(moved('улицы, Врата Балдура', 'palace', undefined), null);
});

test('явно вышли из дворца в город: место меняется', () => {
  assert.equal(moved('Врата Балдура', 'palace', true), 'city');
});

test('вглубь и в соседнее место переходит без всяких отметок', () => {
  assert.equal(moved('Дворец наместника', 'city', false), 'palace');
  assert.equal(moved('Лавка зеркал', 'palace', false), 'shop');
  assert.equal(moved('Дорога Воскрешения', 'palace', undefined), 'road');
  assert.equal(moved('Врата Балдура', '', false), 'city');
});

test('модели объясняют, когда ставить «вышли»', () => {
  const text = buildPlaceRequest({ nodes, current: 'palace', reply: 'r', userText: '' })[1].content;
  assert.match(text, /"left":true\|false/);
  assert.match(text, /clearly shows the party leaving/);
});

test('в большом списке мест окрестности героев не теряются', () => {
  const many = [...Array.from({ length: 200 }, (_, i) => node(`x${i}`, `Деревня ${i}`)), ...nodes];
  const text = buildPlaceRequest({ nodes: many, current: 'palace', reply: 'r', userText: '' })[1].content;
  assert.match(text, /Дворец наместника {2}<- the party is here now/);
  assert.ok(text.includes('Лавка зеркал'));
});

// живой случай: из дворца «перешли» в спальню, а модель назвала её родителем весь город
const added = (name, parent, current, left, list = nodes) => parsePlace({ current: { name, parent, left } }, { nodes: list, current })?.[0]?.current?.parentId ?? null;

test("новое место без родителя и без выхода ложится внутрь того, где герои", () => {
  assert.equal(added("Тайный ход", "Врата Балдура", "palace", false), "city");           // родитель назван: это не комната, верим модели
  assert.equal(added("Тайный ход", "", "palace", false), "palace");
});

test("комната принадлежит зданию, даже если модель назвала город и отметила выход", () => {
  assert.equal(added("Хозяйская спальня", "Врата Балдура", "palace", true), "palace");
  assert.equal(added("Хозяйская спальня", "", "palace", false), "palace");
});

test("вышли в город: новая лавка лежит в городе, а не во дворце", () => {
  assert.equal(added("Лавка травника", "Врата Балдура", "palace", true), "city");
});

test("из комнаты в комнату: соседние, а не одна внутри другой", () => {
  const rooms = [...nodes, node("bed", "Хозяйская спальня", "palace")];
  assert.equal(added("Рабочий кабинет", "", "bed", false, rooms), "palace");
});

test("названное другое место принимается как есть", () => {
  assert.equal(added("Придорожный шатёр", "Дорога Воскрешения", "palace", true), "road");
});

// живой случай: в дворце уже были «Личные покои», а разбор завёл рядом «Хозяйскую спальню»
const withRooms = [...nodes, node('priv', 'Личные покои', 'palace'), node('far', 'Покои смотрителя', 'road'), node('study', 'Кабинет', 'palace')];
const now = (name, current) => parsePlace({ current: { name, parent: 'Врата Балдура', left: false } }, { nodes: withRooms, current })?.[0]?.current ?? null;

test('такая комната в этом здании уже есть: берётся она, а не новая', () => {
  assert.deepEqual(now('Хозяйская спальня', 'palace'), { id: 'priv', name: 'Личные покои' });
  assert.deepEqual(now('Опочивальня хозяина', 'study'), { id: 'priv', name: 'Личные покои' });
});

test('уже в этих покоях: место не меняется', () => {
  assert.equal(now('Хозяйская спальня', 'priv'), null);
});

test('чужие покои в другом конце карты не подставляются', () => {
  assert.equal(parsePlace({ current: { name: 'Хозяйская спальня' } }, { nodes: withRooms.filter(n => n.id !== 'priv'), current: 'palace' })[0].current.id, '');
});
