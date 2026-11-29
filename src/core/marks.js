/**
 * Записи держатся за номер сообщения, а номера съезжают, когда сообщение удаляют или вставляют в середину. Таверна при удалении
 * сообщает только новую длину чата. Поэтому расширение помнит отпечатки сообщений по порядку и, сравнив прежний список с чатом,
 * узнаёт, что куда переехало. В сам чат ничего не пишется. Чистая логика, Таверны не знает.
 */
const hash = text => { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

/** Отпечаток «кто и когда : что». Первая часть переживает правку текста, вторая различает сообщения с одинаковой датой. */
export const markOf = m => `${hash(`${m?.send_date ?? ''}|${m?.name ?? ''}|${m?.is_user ? 1 : 0}`)}:${hash(String(m?.mes ?? ''))}`;
const who = mark => String(mark).split(':')[0];

/**
 * Куда переехало каждое прежнее сообщение: массив «прежний номер → новый номер или null (удалено)».
 * Участок, где было и стало поровну, считается заменой на месте (правка, свайп, продолжение), а не удалением.
 */
export function alignMarks(old, next) {
  const moves = old.map(() => null);
  let head = 0;
  while (head < old.length && head < next.length && old[head] === next[head]) { moves[head] = head; head += 1; }
  let tail = 0;
  while (tail < old.length - head && tail < next.length - head && old[old.length - 1 - tail] === next[next.length - 1 - tail]) {
    moves[old.length - 1 - tail] = next.length - 1 - tail; tail += 1;
  }
  const n = old.length - head - tail, m = next.length - head - tail;
  const anchors = [];
  if (n > 0 && m > 0 && n * m <= 1_000_000) {
    const score = (i, j) => (old[head + i] === next[head + j] ? 3 : who(old[head + i]) === who(next[head + j]) ? 2 : 0);
    const best = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
      const s = score(i, j);
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], s ? s + best[i + 1][j + 1] : 0);
    }
    for (let i = 0, j = 0; i < n && j < m;) {
      const s = score(i, j);
      if (s && best[i][j] === s + best[i + 1][j + 1]) { anchors.push([i, j]); i += 1; j += 1; }
      else if (best[i][j] === best[i + 1][j]) i += 1;
      else j += 1;
    }
  }
  let from = 0, to = 0;
  for (const [i, j] of [...anchors, [n, m]]) {
    for (let k = 0; k < Math.min(i - from, j - to); k++) moves[head + from + k] = head + to + k;   // замена на месте
    if (i < n) moves[head + i] = head + j;
    from = i + 1; to = j + 1;
  }
  return moves;
}

/** Переносчики номеров: at — номер сообщения (null, если удалено), count — «сколько сообщений было к этому моменту». */
export function mover(moves, length) {
  const gone = moves.filter(j => j === null).length;
  const at = i => {
    if (i < moves.length) return moves[i] ?? null;
    return i - gone < length ? i - gone : null;
  };
  const count = c => {
    if (c > moves.length) return c - gone;
    for (let i = c - 1; i >= 0; i--) if (moves[i] !== null) return moves[i] + 1;
    return 0;
  };
  return { at, count };
}

/** Переносит все номера сообщений в состоянии чата (и в отложенных мирах) на месте. */
export function remapState(state, { at, count }) {
  const keep = (list, field) => list.flatMap(x => { const to = at(x[field]); return to === null ? [] : [{ ...x, [field]: to }]; });
  if (Array.isArray(state.timeline)) state.timeline = keep(state.timeline, 'at');
  const rel = state.relations;
  if (rel?.log) rel.log = keep(rel.log, 'at');
  if (Number.isInteger(rel?.logFloor)) { const floor = count(rel.logFloor + 1) - 1; if (floor >= 0) rel.logFloor = floor; else delete rel.logFloor; }
  if (state.fate?.check) { const to = at(state.fate.check.at); state.fate.check = to === null ? null : { ...state.fate.check, at: to }; }
  if (state.cards?.entered) for (const [id, c] of Object.entries(state.cards.entered)) state.cards.entered[id] = count(c);
  for (const world of Object.values(state.worlds ?? {})) remapState(world, { at, count });
  return state;
}
