/**
 * Мини-календарь для «Поставить дату и время точно»: списки месяцев и лет, стрелки, сетка дней по правилам мира
 * (неделя, декады, праздничные дни вне месяцев). Только разметка и счёт: что выбрано и что листают, хранит окно.
 * view = { year, index периода }, selected и today = { year, doy }.
 */
import { esc } from './dom.js';
import { locate, weekdayOf } from '../core/calendars.js';

const YEARS = 100;   // в списке лет по стольку в обе стороны от показанного; выбрал крайний, список сдвинулся

export const periodStart = (cal, year, index) => cal.periods(year).slice(0, index).reduce((sum, p) => sum + p.days, 0) + 1;

/** Где лежит дата: что показывать в сетке. */
export const viewOf = (cal, date) => ({ year: date.year, index: locate(cal, date.year, date.doy)?.index ?? 0 });

export function stepView(cal, view, dir) {
  let year = view.year, index = view.index + dir;
  if (index < 0) { year -= 1; index = cal.periods(year).length - 1; }
  else if (index >= cal.periods(year).length) { year += 1; index = 0; }
  return { year, index };
}

/** Тот же месяц в другом году: ищется по имени, потому что високосные дни сдвигают номера. */
export function sameView(cal, view, year) {
  const id = cal.periods(view.year)[view.index]?.id;
  const periods = cal.periods(year);
  const found = periods.findIndex(p => p.id === id);
  return { year, index: found >= 0 ? found : Math.min(view.index, periods.length - 1) };
}

export function yearList(year) {
  const first = Math.min(year, Math.max(1, year - YEARS));
  return Array.from({ length: year + YEARS - first + 1 }, (_, i) => first + i);
}

export function pickerHtml(cal, { view, selected, today }) {
  const periods = cal.periods(view.year);
  const p = periods[view.index];
  const start = periodStart(cal, view.year, view.index);
  const festival = p.type === 'festival' && cal.week.mode === 'tenday';
  const tenday = cal.week.mode === 'tenday';
  const cols = festival ? 1 : cal.week.len;
  const is = (date, doy) => date.year === view.year && date.doy === doy;
  const day = (d, label) => { const doy = start + d - 1; return `<button type="button" class="sj-dp-day${is(selected, doy) ? ' on' : ''}${is(today, doy) ? ' today' : ''}" data-dpday="${doy}">${label}</button>`; };

  const head = festival ? '' : Array.from({ length: cols }, (_, i) => {
    const name = tenday ? null : cal.week.names[i];
    return `<span class="sj-dp-dow"${name ? ` title="${esc(name.ru)}"` : ''}>${esc(name ? name.ru.slice(0, cols === 7 ? 2 : 3) : String(i + 1))}</span>`;
  }).join('');
  const lead = festival || tenday ? 0 : weekdayOf(cal, view.year, start) % cols;
  const cells = '<span class="sj-dp-blank"></span>'.repeat(lead)
    + Array.from({ length: p.days }, (_, i) => day(i + 1, festival ? esc(p.ru) : i + 1)).join('');

  return `<div class="sj-dp">
    <div class="sj-dp-head">
      <button type="button" class="sj-btn" data-dpstep="-1" aria-label="Предыдущий месяц">‹</button>
      <select id="sj-dp-period" aria-label="Месяц">${periods.map((x, i) => `<option value="${i}"${i === view.index ? ' selected' : ''}>${esc(x.ru)}${x.type === 'festival' ? ' (праздник)' : ''}</option>`).join('')}</select>
      <select id="sj-dp-year" aria-label="Год">${yearList(view.year).map(y => `<option value="${y}"${y === view.year ? ' selected' : ''}>${y}</option>`).join('')}</select>
      <button type="button" class="sj-btn" data-dpstep="1" aria-label="Следующий месяц">›</button>
    </div>
    <div class="sj-dp-grid" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${head}${cells}</div>
  </div>`;
}
