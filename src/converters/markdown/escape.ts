/** Escape plain text so Markdown renderers keep it as text. */
export function escapeMarkdownText(text: string): string {
  let out = text
    .replace(/\\/g, '\\\\')
    .replace(/([`*_\[\]~<])/g, '\\$1')
    .replace(/==/g, '\\=\\=')
    .replace(/&(?=[a-zA-Z#])/g, '&amp;');

  out = out
    .split('\n')
    .map((line) => {
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line) || /^\s*(=+|-+)\s*$/.test(line)) {
        return line.replace(/^(\s*)(.)/, '$1\\$2');
      }
      return line
        .replace(/^(\s*)(>)/, '$1\\$2')
        .replace(/^(\s*)([#\-+=])(?=\s|$)/, '$1\\$2')
        .replace(/^(\s*)(\d+)([.)])(?=\s|$)/, '$1$2\\$3');
    })
    .join('\n');

  return out;
}
