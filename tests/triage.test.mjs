import test from 'node:test';
import assert from 'node:assert/strict';
import { heuristicKind, nameFromTitle, triageCandidates, parseTriage, buildPlan, freshOf, buildTriageRequest } from '../src/core/triage.js';

const e = (uid, comment, content = 'Some text.') => ({ uid, comment, content, key: [], disable: false });

test('быстрая оценка: люди, места, правила', () => {
  assert.equal(heuristicKind('Anna - Village Baker', 'Anna is a baker. She is kind. Her bread. He loves her.').kind, 'person');
  assert.equal(heuristicKind('Boris - Carpenter & Mill Owner', 'Age: 45. Appearance: broad.').kind, 'person');
  assert.equal(heuristicKind('Greenfield Village', 'Greenfield is a small village in the valley.').kind, 'place');
  assert.equal(heuristicKind('The Inherited Farmhouse', 'The farmhouse is located at the edge.').kind, 'place');
  assert.equal(heuristicKind('RULE - Instinct Never Overrides Consent', 'Never force. Always ask.').kind, 'other');
  assert.equal(heuristicKind('Beastfolk Medicine & Healthcare Access', 'Clinics are rare.').kind, 'other');
  assert.equal(heuristicKind('Law & Civil Rights', 'Beastfolk have rights.').kind, 'other');
});

test('имя Millie не принимается за мельницу', () => {
  assert.notEqual(heuristicKind('Millie - Barmaid', 'She pours drinks. Her laugh. She waves.').kind, 'place');
});

test('имя из названия', () => {
  assert.equal(nameFromTitle('Anna - Village Baker'), 'Anna');
  assert.equal(nameFromTitle('Boris - Carpenter & Mill Owner'), 'Boris');
  assert.equal(nameFromTitle('Дейм Айлин (Dame Ailyn)'), 'Дейм Айлин');
  assert.equal(nameFromTitle('Greenfield Village', 'place'), 'Greenfield Village');
});

test('кандидаты: анкеты в формате, выключенные, пустые и привязанные пропускаются', () => {
  const list = [e(1, '[ Astarion ] - Basic Info'), e(2, 'Greenfield Village'), { ...e(3, 'Off'), disable: true }, e(4, 'Empty', ' '), e(5, 'Anna - Baker'), e(6, '[Секрет: X]')];
  const got = triageCandidates(list, { linkedTitles: new Set(['anna - baker']) });
  assert.deepEqual(got.map(x => x.uid), ['2']);
});

test('ответ модели: проверка и родитель', () => {
  const batch = triageCandidates([e(1, 'Greenfield Village'), e(2, 'Anna - Baker'), e(3, 'Mill')]);
  const v = parseTriage({ items: [{ n: 1, kind: 'place', name: 'Greenfield', parent: null }, { n: 2, kind: 'person', name: 'Anna' }, { n: 3, kind: 'place', name: 'Mill', parent: 1 }, { n: 9, kind: 'person', name: 'Ghost' }, { n: 2, kind: 'bad' }] }, batch);
  assert.equal(v['2'].kind, 'other');            // последний повтор перезаписывает: неверный вид превращается в other
  assert.equal(v['3'].parentUid, '1');
  assert.equal(Object.keys(v).length, 3);
});

test('план: модель главнее эвристики; без модели работает эвристика', () => {
  const cand = triageCandidates([e(1, 'Greenfield Village', 'It is a small village in the valley.'), e(2, 'The Late Grandfather', 'He died. His farm. He was kind. His wife.')]);
  const none = buildPlan(cand);
  assert.equal(none[0].kind, 'place');
  const withModel = buildPlan(cand, { 1: { kind: 'place', name: 'Greenfield', parentUid: '' }, 2: { kind: 'person', name: 'The Late Grandfather', parentUid: '' } });
  assert.equal(withModel[1].kind, 'person');
  assert.equal(withModel[1].byModel, true);
});

test('новые записи по списку виденных', () => {
  const cand = triageCandidates([e(1, 'A one'), e(2, 'B two'), e(3, 'C three')]);
  assert.deepEqual(freshOf(cand, ['1', '2']).map(x => x.uid), ['3']);
  assert.equal(buildTriageRequest(cand).length, 2);
});

import { matchPlace, annotateMatches } from '../src/core/triage.js';
const nodes = [
  { id: 'n1', name: 'Лагерь гоблинов', kind: 'place', aliases: [] },
  { id: 'n2', name: 'Подземный город (Underdark)', kind: 'place', aliases: ['Underdark'] },
  { id: 'n3', name: 'Храм Баала', kind: 'folder', aliases: [] },
  { id: 'n4', name: 'Дом', kind: 'place', aliases: [] },
];
test('сверка с картой: точное совпадение, по псевдониму и похожее', () => {
  assert.equal(matchPlace('Лагерь гоблинов', nodes).node.id, 'n1');
  assert.equal(matchPlace('лагерь  Гоблинов!', nodes).exact, true);
  assert.equal(matchPlace('Underdark', nodes).node.id, 'n2');
  const similar = matchPlace('Подземный город', nodes);
  assert.equal(similar.node.id, 'n2');
  assert.equal(similar.exact, true);                         // скобка в названии отбрасывается: это то же название
  const part = matchPlace('Лагерь гоблинов у реки', nodes);
  assert.equal(part.node.id, 'n1');
  assert.equal(part.exact, false);
});
test('сверка с картой: группы и слишком короткие совпадения не считаются', () => {
  assert.equal(matchPlace('Храм Баала', nodes), null);       // папка
  assert.equal(matchPlace('Дом Скорби', nodes), null);       // одно слово «Дом» короче шести знаков
  assert.equal(matchPlace('', nodes), null);
});
test('пометки плана: связать по умолчанию', () => {
  const plan = [{ kind: 'place', name: 'Лагерь гоблинов' }, { kind: 'place', name: 'Гримфордж' }, { kind: 'person', name: 'Анна' }];
  annotateMatches(plan, nodes);
  assert.equal(plan[0].matchId, 'n1');
  assert.equal(plan[0].link, true);
  assert.equal(plan[1].matchId, undefined);
  assert.equal(plan[2].matchId, undefined);
});

// ---------- F2: оценка без модели на лорбуке об одном персонаже ----------
const about = 'He keeps it close. His hand lingers, and she knows him.';

test('номер перед названием не мешает узнать имя и не попадает в него', () => {
  assert.equal(heuristicKind('2. Казадор', about).kind, 'person');
  assert.equal(nameFromTitle('2. Казадор'), 'Казадор');
  assert.equal(nameFromTitle('18) Дорога до Врат Балдура', 'place'), 'Дорога до Врат Балдура');
  assert.equal(heuristicKind('18. Дорога до Врат Балдура', about).kind, 'place');
});

test('тема с местоимениями в тексте человеком не становится', () => {
  for (const title of ['4. Отказ от дара', '5. Бывшие спутники', '9. Кровь, укус, отражение', '10. Интимный модуль', '12. Обряд обращения',
    '15. Похищение', '16. Динамика: господин и консорт', '17. Прошлое: рабство, псарня, Гоуди', '19. Романтика', '20. Поцелуи и нежность', '23. Внешность', '11. Предложение', '13. Сутки']) {
    assert.notEqual(heuristicKind(title, about).kind, 'person', title);
  }
});
