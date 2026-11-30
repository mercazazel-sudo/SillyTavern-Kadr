/** «Что изменилось само»: весь журнал отмены, свежее сверху; длинный список прокручивается внутри блока. */
import { esc } from './dom.js';

export function selfLogHtml(log) {
  if (!log.length) return '';
  const rows = [...log].reverse().map(e => `<li><span class="t"><small>ответ ${e.at + 1}</small> ${esc(e.label || (e.kind === 'rel' ? 'сдвиг шкалы' : 'состав кадра'))}</span><button class="sj-st" data-undo="${esc(e.id)}" title="Вернуть как было">отменить</button></li>`).join('');
  // блок .sj-tell оболочка окна превращает в раскрывающийся: закрыт по умолчанию, раскрывается стрелочкой
  return `<div class="sj-tell"><div class="sj-lbl">Что изменилось само · ${log.length}</div><div class="sj-sub" style="margin-bottom:4px">Архивариус применил это по тексту ответов. Если свайпнуть, исправить или удалить ответ, его изменения снимутся сами.</div><ul class="sj-rl sj-log">${rows}</ul></div>`;
}
