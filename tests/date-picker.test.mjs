// Мини-календарь в шторке «Обстановка»: сетка по правилам мира, листание, списки месяцев и лет.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CALENDARS, locate, weekdayOf } from '../src/core/calendars.js';
import { periodStart, stepView, sameView, yearList, pickerHtml } from '../src/ui/date-picker.js';

const earth = CALENDARS.earth, harptos = CALENDARS.harptos;
const html = (cal, view, selected = { year: view.year, doy: 1 }, today = selected) => pickerHtml(cal, { view, selected, today });
const count = (text, re) => (text.match(re) ?? []).length;

test('обычный мир: пустые клетки до первого числа, все дни месяца, выбранный и сегодняшний отмечены', () => {
  const view = { year: 2026, index: 10 };                          // ноябрь
  const start = periodStart(earth, 2026, 10);
  const out = html(earth, view, { year: 2026, doy: start + 29 }, { year: 2026, doy: start });
  assert.equal(count(out, /data-dpday=/g), 30);
  assert.equal(count(out, /class="sj-dp-blank"/g), weekdayOf(earth, 2026, start));
  assert.match(out, new RegExp(`class="sj-dp-day on" data-dpday="${start + 29}"`));
  assert.match(out, new RegExp(`class="sj-dp-day today" data-dpday="${start}"`));
  assert.match(out, /<option value="10" selected>Ноябрь<\/option>/);
  assert.match(out, /<option value="2026" selected>2026<\/option>/);
});

test('выбранный день из другого месяца в сетке не подсвечен', () => {
  assert.equal(count(html(earth, { year: 2026, index: 0 }, { year: 2026, doy: 200 }), /sj-dp-day on/g), 0);
});

test('Харптос: декады без пустых клеток, праздник между месяцами выбирается одной кнопкой', () => {
  const periods = harptos.periods(1492);
  const out = html(harptos, { year: 1492, index: 0 });
  assert.equal(count(out, /data-dpday=/g), 30);
  assert.equal(count(out, /sj-dp-blank/g), 0);
  const fest = periods.findIndex(p => p.type === 'festival');
  const one = html(harptos, { year: 1492, index: fest });
  assert.equal(count(one, /data-dpday=/g), periods[fest].days);
  assert.match(one, /\(праздник\)<\/option>/);
  assert.equal(locate(harptos, 1492, Number(/data-dpday="(\d+)"/.exec(one)[1])).index, fest);
});

test('стрелки переходят через край года', () => {
  assert.deepEqual(stepView(earth, { year: 2026, index: 11 }, 1), { year: 2027, index: 0 });
  assert.deepEqual(stepView(earth, { year: 2026, index: 0 }, -1), { year: 2025, index: 11 });
});

test('смена года держит тот же месяц, даже если перед ним появился високосный день', () => {
  const periods = harptos.periods(1493);
  const eleasis = periods.findIndex((p, i) => p.type === 'month' && i > 8);
  const next = sameView(harptos, { year: 1493, index: eleasis }, 1492);
  assert.equal(harptos.periods(1492)[next.index].id, periods[eleasis].id);
});

test('список лет широкий и не уходит ниже первого года', () => {
  const years = yearList(1492);
  assert.equal(years[0], 1392);
  assert.equal(years.at(-1), 1592);
  assert.equal(yearList(30)[0], 1);
});
