/**
 * Объединение двух записей об одном человеке («Arvenn Velúrin» из анкеты и «Арвенн» из текста): всё, что связано
 * с лишним (dropId), переходит к основному (keepId), имя лишнего становится «другим именем» основного.
 * Чистая функция над состоянием чата: правит его на месте, Таверны и DOM не знает.
 */
import { pairKey } from './secrets.js';

const swapPair = (key, dropId, keepId) => {
  const [a, b] = String(key).split('|');
  if (a !== dropId && b !== dropId) return key;
  const x = a === dropId ? keepId : a, y = b === dropId ? keepId : b;
  return x === y ? null : pairKey(x, y);
};
const swap = (id, dropId, keepId) => (id === dropId ? keepId : id);
/** Складывает два списка записей, не повторяя одинаковый текст (у ран и состояний он в поле t). */
const union = (mine = [], other = []) => {
  const key = x => `${x.zone ?? ''}|${x.scaleId ?? ''}|${x.direction ?? ''}|${x.t ?? x.text ?? x.id}`;
  const have = new Set((mine ?? []).map(key));
  return [...(mine ?? []), ...(other ?? []).filter(x => !have.has(key(x)))];
};
/** Вливает вторую линию чувств той же пары в первую: своё главнее, недостающее добирается. Лишнее сверх лимитов срежет нормализация. */
function absorbLine(line, other) {
  line.scales = { ...(other.scales ?? {}), ...(line.scales ?? {}) };
  for (const field of ['memories', 'tensions', 'factors']) line[field] = union(line[field], other[field]);
  line.stage ||= other.stage ?? '';
  line.goal ||= other.goal ?? '';
}

/** Возвращает { ok, moved } или { ok: false, reason }. */
export function mergePeople(state, keepId, dropId) {
  if (!keepId || !dropId || keepId === dropId) return { ok: false, reason: 'same' };
  const reg = state.relations.people;
  const nameOf = id => state.cast.find(p => p.id === id)?.name ?? reg.find(p => p.id === id)?.name ?? '';
  const keepName = nameOf(keepId), dropName = nameOf(dropId);
  if (!keepName || !dropName) return { ok: false, reason: 'unknown' };
  const lower = s => String(s ?? '').trim().toLowerCase().replace(/ё/g, 'е');
  let moved = 0;

  // имена: у основного в «других именах» появляются имя лишнего и его прежние имена
  let keepReg = reg.find(p => p.id === keepId);
  if (!keepReg) { keepReg = { id: keepId, name: keepName, aliases: [] }; reg.push(keepReg); }
  const dropReg = reg.find(p => p.id === dropId);
  for (const a of [dropName, ...(dropReg?.aliases ?? [])]) {
    if (a && lower(a) !== lower(keepName) && !keepReg.aliases.some(x => lower(x) === lower(a)) && keepReg.aliases.length < 10) keepReg.aliases.push(a);
  }
  state.relations.people = reg.filter(p => p.id !== dropId);

  // состав кадра
  const dropCast = state.cast.find(p => p.id === dropId);
  const keepCast = state.cast.find(p => p.id === keepId);
  if (dropCast && !keepCast) { dropCast.id = keepId; dropCast.name = keepName; }
  else if (dropCast) {
    if (dropCast.present && !keepCast.present) keepCast.present = true;
    if (dropCast.persona && !keepCast.persona) keepCast.persona = true;
    state.cast = state.cast.filter(p => p.id !== dropId);
  }

  // чувства: линии лишнего переходят к основному; повторная линия вливается в его линию, «сам к себе» отбрасывается
  const byPair = new Map();
  const lines = [];
  for (const l of state.relations.lines.filter(x => x.from !== dropId && x.to !== dropId)) { byPair.set(`${l.from}>${l.to}`, l); lines.push(l); }
  const own = new Map([...byPair].map(([key, l]) => [key, new Set(Object.keys(l.scales ?? {}))]));   // шкалы, что были у основного сами
  for (const l of state.relations.lines.filter(x => x.from === dropId || x.to === dropId)) {
    const from = swap(l.from, dropId, keepId), to = swap(l.to, dropId, keepId);
    const key = `${from}>${to}`;
    if (from === to) continue;
    const have = byPair.get(key);
    if (have) { absorbLine(have, l); continue; }
    const line = { ...l, from, to };
    byPair.set(key, line); lines.push(line); moved += 1;
  }
  state.relations.lines = lines;
  const hcSeen = new Set();
  state.relations.headcanons = state.relations.headcanons.map(h => ({ ...h, pair: swapPair(h.pair, dropId, keepId) })).filter(h => {
    if (!h.pair) return false;
    const k = `${h.pair}|${h.text}`; if (hcSeen.has(k)) return false; hcSeen.add(k); return true;
  });
  state.relations.triangles = state.relations.triangles.map(t => ({ ...t, centerId: swap(t.centerId, dropId, keepId), firstId: swap(t.firstId, dropId, keepId), secondId: swap(t.secondId, dropId, keepId) }))
    .filter(t => new Set([t.centerId, t.firstId, t.secondId]).size === 3);

  // общие воспоминания: те, что остались «с самим собой», теряют смысл
  const goneShared = new Set();
  state.relations.shared = (state.relations.shared ?? []).filter(r => {
    if (!r.who?.includes(dropId)) return true;
    r.who = [...new Set(r.who.map(id => swap(id, dropId, keepId)))];
    if (r.who.length >= 2) return true;
    goneShared.add(r.id); return false;
  });

  // журнал отмены. Записи «вошёл в кадр» лишнего убираются: их отмена после объединения выкинула бы основного.
  state.relations.log = state.relations.log.filter(e => {
    if (e.kind === 'cast' && e.personId === dropId) return false;
    if (e.kind === 'moment' && goneShared.has(e.sharedId)) return false;
    if (e.personId === dropId) e.personId = keepId;
    if (e.kind === 'rel' && (e.fromId === dropId || e.toId === dropId)) {
      e.fromId = swap(e.fromId, dropId, keepId); e.toId = swap(e.toId, dropId, keepId);
      // шкала лишнего не взята (у основного своя): отмена вычла бы то, что не прибавлялось
      if (e.fromId === e.toId || own.get(`${e.fromId}>${e.toId}`)?.has(e.scale)) return false;
    }
    if (e.kind === 'item') for (const item of e.before ?? []) if (item.ownerId === dropId) item.ownerId = keepId;
    if (e.kind === 'moment' && e.removed?.who) e.removed.who = [...new Set(e.removed.who.map(id => swap(id, dropId, keepId)))];
    if (e.kind === 'know' && e.meet) e.meet = Object.fromEntries(Object.entries(e.meet).map(([key, v]) => [swapPair(key, dropId, keepId), v]).filter(([key]) => key));
    return true;
  });

  // тело, вещи
  if (state.bodies[dropId]) {
    const mine = state.bodies[keepId], other = state.bodies[dropId];
    if (!mine) state.bodies[keepId] = other;
    else { mine.wounds = union(mine.wounds, other.wounds); mine.conds = union(mine.conds, other.conds); mine.mood ??= other.mood; }
    delete state.bodies[dropId];
  }
  for (const item of state.inventory) if (item.ownerId === dropId) item.ownerId = keepId;
  if (state.outfits?.[dropId]) { state.outfits[keepId] = { ...state.outfits[dropId], ...(state.outfits[keepId] ?? {}) }; delete state.outfits[dropId]; }   // комплекты лишнего достаются основному

  // знания: кто что знает, знакомства, гибель
  const k = state.knowledge;
  for (const e of k.events) e.witnessIds = [...new Set((e.witnessIds ?? []).map(id => swap(id, dropId, keepId)))];
  const lSeen = new Set();
  k.learned = k.learned.map(l => { const n = { ...l, entityId: swap(l.entityId, dropId, keepId) }; if (l.fromId) { n.fromId = swap(l.fromId, dropId, keepId); if (n.fromId === n.entityId) delete n.fromId; } return n; })
    .filter(l => { const key = `${l.eventId}|${l.entityId}`; if (lSeen.has(key)) return false; lSeen.add(key); return true; });
  const acq = {};
  for (const [key, status] of Object.entries(k.acquaintances ?? {})) { const nk = swapPair(key, dropId, keepId); if (nk && !(nk in acq)) acq[nk] = status; }
  k.acquaintances = acq;
  if (k.deaths[dropId]) { if (!k.deaths[keepId]) k.deaths[keepId] = k.deaths[dropId]; delete k.deaths[dropId]; }

  // анкеты и режим
  if (state.cards?.entered?.[dropId] !== undefined) { if (state.cards.entered[keepId] === undefined) state.cards.entered[keepId] = state.cards.entered[dropId]; delete state.cards.entered[dropId]; }
  if (state.fate?.event?.target?.id === dropId) state.fate.event.target = { ...state.fate.event.target, id: keepId, name: keepName };
  return { ok: true, moved };
}
