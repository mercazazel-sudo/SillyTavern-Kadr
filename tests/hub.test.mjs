import test from 'node:test';
import assert from 'node:assert/strict';

// минимальная подставная страница: пульту нужны только элементы, классы и dataset
const element = () => {
  const classes = new Set();
  return {
    dataset: {}, hidden: false, style: { setProperty() {}, removeProperty() {} },
    classList: { toggle: (c, on) => { if (on ?? !classes.has(c)) classes.add(c); else classes.delete(c); }, add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
    setAttribute() {}, addEventListener() {}, removeEventListener() {}, remove() {}, querySelector: () => element(),
  };
};
let narrow = false;
const made = [];
globalThis.window = { matchMedia: q => ({ matches: q.includes('max-width') ? narrow : false }), innerWidth: 1920, innerHeight: 1000, addEventListener() {}, removeEventListener() {} };
globalThis.document = { documentElement: element(), body: { append: el => made.push(el) }, createElement: element, getElementById: () => null };
globalThis.localStorage = { getItem: () => null, setItem() {} };

const { startHub } = await import('../src/ui/hub.js');
const { syncMobile } = await import('../src/ui/mobile.js');

function hub(settings, { phone = false } = {}) {
  narrow = phone;
  syncMobile();
  const stop = startHub({ settings, shared: { scene: { get: () => ({ hasChat: true }), subscribe: () => () => {} } } });
  const root = made.at(-1);
  stop();
  return root;
}

test('компьютер: выключенная кнопка «К» не прячет пульт', () => {
  assert.equal(hub({ enabled: true, hub: false }).hidden, false);
});

test('телефон: выключенная кнопка «К» прячет только саму кнопку, меню остаётся для шторки', () => {
  const root = hub({ enabled: true, hub: false }, { phone: true });
  assert.equal(root.hidden, false);
  assert.equal(root.classList.contains('sj-nofab'), true);
});

test('выключенное расширение пульт прячет', () => {
  assert.equal(hub({ enabled: false, hub: true }).hidden, true);
});
