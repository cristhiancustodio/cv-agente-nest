// ─────────────────────────────────────────────────────────────
// Formato de Telegram. El modelo escribe el mismo Markdown reducido que en la
// web (**negritas**, listas con guiones, [enlaces](https://...)) y aquí se
// convierte al HTML de Telegram (parse_mode: 'HTML').
//
// Por qué HTML y no MarkdownV2: MarkdownV2 obliga a escapar 18 caracteres
// (. - ! ( ) ...) en todo el texto, y uno solo sin escapar hace que Telegram
// rechace el mensaje. En HTML basta con escapar & < >.
// ─────────────────────────────────────────────────────────────

/** Largo máximo de un mensaje de Telegram. */
export const TELEGRAM_MAX_MESSAGE = 4096;

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function escapeAttribute(text: string): string {
  return escapeHtml(text).replaceAll('"', '&quot;');
}

/** Markdown reducido → HTML de Telegram. Lo demás queda como texto. */
export function toTelegramHtml(markdown: string): string {
  return (
    escapeHtml(markdown.trim())
      .split('\n')
      .map((line) =>
        line
          // Títulos (# ...): el prompt los prohíbe; si aparecen, van en negrita.
          .replace(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/, '**$1**')
          // Viñetas: - item / * item → • item
          .replace(/^(\s*)[-*]\s+/, '$1• '),
      )
      .join('\n')
      // Enlaces, solo http(s): un javascript: u otro esquema queda como texto.
      .replace(
        /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
        (_match, label: string, url: string) =>
          `<a href="${escapeAttribute(url.replaceAll('&amp;', '&'))}">${label}</a>`,
      )
      .replace(/\*\*([^*\n]+?)\*\*/g, '<b>$1</b>')
      // Cursiva solo con *x*: con _x_ se romperían URLs como mi_repo_nuevo.
      .replace(/(^|[^\w*])\*([^*\s][^*\n]*?)\*(?!\w)/g, '$1<i>$2</i>')
  );
}

/** El mismo texto sin marcas, por si Telegram rechaza el HTML. */
export function toPlainText(markdown: string): string {
  return markdown
    .trim()
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1: $2')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^(\s*)[-*]\s+/gm, '$1• ');
}

/**
 * Parte un texto largo en trozos de hasta `max` caracteres, cortando en saltos
 * de línea cuando se puede. Las respuestas del agente casi nunca llegan.
 */
export function splitMessage(
  text: string,
  max = TELEGRAM_MAX_MESSAGE,
): string[] {
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n', max);
    if (cut <= 0) cut = rest.lastIndexOf(' ', max);
    if (cut <= 0) cut = max;
    chunks.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) chunks.push(rest);
  return chunks;
}
