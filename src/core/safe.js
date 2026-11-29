/**
 * Убирает «__proto__» из данных, пришедших из файла чата или импорта: такой id, став ключом объекта, открывает общий прототип,
 * и запись в него портит все объекты страницы. Чистые данные возвращаются как есть, без копии.
 */
export function scrubProto(value) {
  if (value === '__proto__') return '';
  if (!value || typeof value !== 'object') return value;
  let changed = false;
  const entries = [];
  for (const key of Object.keys(value)) {
    if (key === '__proto__') { changed = true; continue; }
    const clean = scrubProto(value[key]);
    if (clean !== value[key]) changed = true;
    entries.push([key, clean]);
  }
  if (!changed) return value;
  return Array.isArray(value) ? entries.map(e => e[1]) : Object.fromEntries(entries);
}
