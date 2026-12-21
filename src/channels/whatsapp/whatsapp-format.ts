// Formato de WhatsApp. El modelo escribe el mismo Markdown reducido que en la
// web y aquí se convierte: *negrita*, _cursiva_ y las URLs a la vista (WhatsApp
// no tiene enlaces con texto).

/** Largo máximo de un mensaje de texto (la API admite 4096). */
export const WHATSAPP_MAX_MESSAGE = 4000;

/** Marca temporal para que las negritas no se lean luego como cursivas. */
const BOLD = '\u0001';

export function toWhatsappText(markdown: string): string {
  return markdown
    .trim()
    .replace(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/gm, '**$1**')
    .replace(/^(\s*)\*\s+/gm, '$1- ')
    .replace(
      /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
      (_match, label: string, url: string) =>
        label === url ? url : `${label}: ${url}`,
    )
    .replace(/\*\*([^*\n]+?)\*\*/g, `${BOLD}$1${BOLD}`)
    .replace(/(^|[^\w*])\*([^*\s][^*\n]*?)\*(?!\w)/g, '$1_$2_')
    .replaceAll(BOLD, '*');
}
