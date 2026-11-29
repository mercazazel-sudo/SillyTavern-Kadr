/**
 * Лорбук «об одном персонаже» с выбором: какие записи станут разделами его анкеты, а какие уйдут в другие анкеты (NPC),
 * на «Карту» (места) или останутся в лорбуке. Пример: «Вестор Соблазн» — внешность и близость это Вестор,
 * а «Орин» и «Дарна» отдельные люди, «Змеиная скала» место, «Мёртвая тройка» правила мира.
 * Здесь чистые функции: кандидаты, начальная оценка по названию, запрос модели и проверка ответа, план для применения.
 * Ничего не меняет: план правит человек.
 */
import { heuristicKind, nameFromTitle, annotateMatches } from './triage.js';

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const SECRET = /^\s*\[\s*(?:секрет|secret)/iu;
const NUMBER = /^\s*\d+\s*[.)\-–:]\s*/;

export const WHOLE_KINDS = Object.freeze(['self', 'person', 'place', 'other']);
export const WHOLE_RU = Object.freeze({ self: 'В анкету', person: 'NPC', place: 'Место', other: 'Оставить' });
export const WHOLE_HINT = Object.freeze({
  self: 'раздел этой анкеты',
  person: 'отдельная анкета второстепенного',
  place: 'место на «Карте» со ссылкой на запись',
  other: 'остаётся в лорбуке как есть',
});

/** Название записи без номера в начале: «6. Орин» → «Орин». */
export const bareTitle = title => clip(String(title ?? '').replace(NUMBER, ''), 120);

/** Записи, из которых можно выбирать: включённые, с текстом, не секреты (секреты ведёт «Тайны»). */
export function wholeCandidates(entries) {
  const out = [];
  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e || e.disable || typeof e.content !== 'string' || !e.content.trim()) continue;
    const title = clip(e.comment, 160);
    if (SECRET.test(title)) continue;
    out.push({ uid: String(e.uid), title, label: bareTitle(title) || `Запись ${out.length + 1}`, text: String(e.content).trim() });
  }
  return out;
}

// Слова личных разделов: если они в названии записи, это почти наверняка сам персонаж.
const SELF_WORD = /(?:^|[^\p{L}])(?:внешн|облик|одежд|наряд|характер|психолог|голос|реч[ьи]|манер|привычк|быт|кабинет|покои|близост|интим|романт|постел|прошл|биограф|детств|юност|родител|семь|отношени|знал|знает|помни|памят|желани|страх|мечт|навык|умени|тело|руки|look|appearance|outfit|voice|speech|personality|psycholog|habits?|daily|intimacy|closeness|romance|nsfw|backstory|biography|childhood|family|parents|knew|knows|memor|skills?)/iu;
// Название записи похоже на имя человека: одно-три слова с заглавной, без союзов, двоеточий и запятых.
const NAME_SHAPE = /^\p{Lu}[\p{L}'’.-]*(?:\s+\p{Lu}[\p{L}'’.-]*){0,2}$/u;
// Места, которых нет в общем словаре разбора: смотрится только часть названия до двоеточия («Змеиная скала: инаугурация»).
const MORE_PLACE = /(?:^|[^\p{L}])(?:скал|утёс|утес|дворц|дворец|особняк|бассейн|гаван|залив|бухт|склеп|гробниц|катакомб|канализац|подвал|арен|казарм|тюрьм|темниц|академи|библиотек|кварта|площад|палат|chamber|palace|mansion|pool|crypt|tomb|prison|arena|barracks|library|square|rock)/iu;

/**
 * Начальная оценка без модели: { kind, sure }. Лорбук про одного персонажа, поэтому сомнительное по умолчанию
 * остаётся в анкете (как было раньше), но помечается «не уверен».
 */
export function wholeHeuristic(label, text = '', cardName = '') {
  const t = clip(label, 120);
  if (SELF_WORD.test(t)) return { kind: 'self', sure: true };
  const own = String(cardName ?? '').trim().toLowerCase().split(/\s+/).filter(w => w.length >= 3);
  const mentionsOwn = own.some(w => t.toLowerCase().includes(w));
  const h = heuristicKind(t, text);
  if (!mentionsOwn && NAME_SHAPE.test(t) && h.kind === 'person') return { kind: 'person', sure: h.conf >= 2 };
  if (!mentionsOwn && ((h.kind === 'place' && h.conf >= 1) || MORE_PLACE.test(t.split(/\s*[:—–]\s+/)[0]))) return { kind: 'place', sure: false };
  return { kind: 'self', sure: false };
}

// ---------- запрос к модели ----------
const SYSTEM = 'You sort lorebook entries of a roleplay for a tool that builds one character sheet. Output JSON only.';
export const WHOLE_BATCH = 30;

export function buildWholeRequest(batch, cardName) {
  const list = batch.map((e, i) => `${i + 1} | ${e.label} | ${clip(e.text, 220)}`).join('\n');
  const user = `This lorebook belongs to the character "${clip(cardName, 80)}". Entries (number | title | start of text):
${list}

Decide for each entry:
- "self": about ${clip(cardName, 80)} personally: looks, clothes, voice, character, habits, home and daily life, intimacy, backstory, family history, what they know or remember, their deals and goals.
- "person": mainly about ONE other named individual (another character), even if ${clip(cardName, 80)} is mentioned.
- "place": mainly a location: building, settlement, region, room, landmark.
- "other": world lore, gods, factions, groups, events, rules, entries about several other people.

Return JSON: {"items":[{"n":1,"kind":"self|person|place|other","name":"<for person or place: short name in the language of the title, else empty>"}]}
Include every entry. Do not invent entries.`;
  return [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }];
}

/** Ответ модели → { uid: { kind, name } }; лишнее и неверное отбрасывается. */
export function parseWhole(data, batch) {
  const out = {};
  for (const it of Array.isArray(data?.items) ? data.items : []) {
    const e = batch[Math.trunc(Number(it?.n)) - 1];
    if (!e) continue;
    const kind = WHOLE_KINDS.includes(it?.kind) ? it.kind : 'self';
    const name = clip(it?.name, 80);
    out[e.uid] = { kind, name: name.length >= 2 ? name : '' };
  }
  return out;
}

/** Имя из названия записи: «Дом Надежды: Рафаил и Нубалдин» → «Дом Надежды»; «Орин» как есть. */
export const shortName = (label, kind = 'person') => clip(nameFromTitle(String(label ?? '').split(/\s*[:—–]\s+/)[0], kind), 80);

/**
 * План: [{ uid, title, label, snippet, chars, kind, name, sure, byModel }].
 * previous: прошлая сборка { pick: uid «в анкету», kinds: { uid: вид } для остальных }. Записи из неё получают прежний вид;
 * новые записи (их не было при прошлой сборке) оцениваются заново и помечаются «не уверен».
 */
export function buildWholePlan(candidates, cardName, verdicts = {}, previous = null) {
  const pick = previous ? new Set((previous.pick ?? []).map(String)) : null;
  const kinds = previous?.kinds && typeof previous.kinds === 'object' ? previous.kinds : {};
  return candidates.map(e => {
    const h = wholeHeuristic(e.label, e.text, cardName);
    const v = verdicts[e.uid];
    let kind = v ? v.kind : h.kind;
    let sure = v ? true : h.sure;
    if (pick) {
      if (pick.has(e.uid)) { kind = 'self'; sure = true; }
      else if (WHOLE_KINDS.includes(kinds[e.uid])) { kind = kinds[e.uid]; sure = true; }
      else sure = false;                                   // новая запись после прошлой сборки
    }
    const name = kind === 'person' || kind === 'place' ? (v?.name || shortName(e.label, kind)) : '';
    return { uid: e.uid, title: e.title, label: e.label, snippet: clip(e.text, 120), chars: e.text.length, kind, name, sure, byModel: Boolean(v) };
  });
}

/** Что запомнить в анкете после сборки: { pick, kinds } (виды только у записей не «в анкету»). */
export const wholeMemory = plan => ({
  pick: (plan ?? []).filter(p => p.kind === 'self').map(p => String(p.uid)),
  kinds: Object.fromEntries((plan ?? []).filter(p => p.kind !== 'self' && WHOLE_KINDS.includes(p.kind)).map(p => [String(p.uid), p.kind])),
});

/** Сводка плана для кнопки: сколько куда. */
export const wholeCounts = plan => Object.fromEntries(WHOLE_KINDS.map(k => [k, (plan ?? []).filter(p => p.kind === k).length]));

/**
 * Отмечает у мест плана, с каким местом карты их связать: сначала то, к которому запись уже привязана
 * (повторная сборка не должна плодить дубли), иначе найденное по названию.
 */
export function annotateWholePlaces(plan, nodes, links = [], book = '') {
  const low = s => String(s ?? '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  for (const p of plan) {
    if (p.kind !== 'place') { delete p.matchId; delete p.link; continue; }
    const had = links.find(l => low(l.entry) === low(clip(p.title, 120)) && (!l.book || !book || l.book === book));
    const node = had ? (nodes ?? []).find(n => n.id === had.placeId) : null;
    if (node) Object.assign(p, { matchId: node.id, matchName: node.name, matchExact: true, link: true });
    else annotateMatches([p], nodes);
  }
  return plan;
}

/** Часть плана для «Разбора лорбука»: люди и места в его формате ({ uid, title, kind, name, parentTitle }). */
export const wholeToTriage = plan => (plan ?? []).filter(p => (p.kind === 'person' || p.kind === 'place') && p.name)
  .map(p => ({ uid: p.uid, title: p.title, kind: p.kind, name: p.name, parentTitle: '', snippet: p.snippet, ...(p.kind === 'place' && p.link && p.matchId ? { link: true, matchId: p.matchId } : {}) }));
