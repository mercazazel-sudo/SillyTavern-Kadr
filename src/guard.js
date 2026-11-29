/** Ошибка одного модуля не должна ронять остальные. */
export const TAG = '[Кадр]';

export function report(where, error) {
  console.error(`${TAG} ${where}:`, error);
}

/** Вызывает fn; при ошибке пишет в консоль и возвращает fallback. */
export function safe(where, fn, fallback = undefined) {
  try { return fn(); } catch (error) { report(where, error); return fallback; }
}

/**
 * Запоминает открытый чат перед долгой операцией. Вызов результата после ожидания бросает ошибку, если чат сменили:
 * всё, что пишется дальше, ушло бы уже в другой чат. same() то же самое без ошибки.
 */
export function pinChat() {
  const now = () => `${globalThis.SillyTavern.getContext().chatId ?? ''}`;
  const at = now();
  const check = () => { if (now() !== at) throw new Error('Чат сменился, пока шла операция: в другой чат ничего не записано.'); };
  check.same = () => now() === at;
  return check;
}
