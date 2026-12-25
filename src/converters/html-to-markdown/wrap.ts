const FENCE = /^\s*(```|~~~)/;
const TABLE_ROW = /^\s*\|/;
const HEADING = /^\s*#{1,6}\s/;
const SETEXT_UNDERLINE = /^\s*(=+|-+)\s*$/;
const HR = /^\s*([-*_])(\s*\1){2,}\s*$/;
const LIST_ITEM = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;
const QUOTE = /^(\s*(?:>\s?)+)(.*)$/;

/** Wrap prose lines at `width` columns while leaving code, tables and headings intact. */
export function wrapMarkdown(markdown: string, width: number): string {
  if (!Number.isFinite(width) || width <= 0) return markdown;

  const lines = markdown.split('\n');
  const out: string[] = [];
  let fence: string | undefined;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;

    if (fence) {
      out.push(line);
      if (new RegExp(`^\\s*${fence}\\s*$`).test(line)) fence = undefined;
      continue;
    }

    const fenceMatch = FENCE.exec(line);
    if (fenceMatch) {
      fence = fenceMatch[1]!;
      out.push(line);
      continue;
    }

    const next = lines[index + 1];
    if (
      line.trim() === '' ||
      TABLE_ROW.test(line) ||
      HEADING.test(line) ||
      HR.test(line) ||
      SETEXT_UNDERLINE.test(line) ||
      (next !== undefined && SETEXT_UNDERLINE.test(next))
    ) {
      out.push(line);
      continue;
    }

    const list = LIST_ITEM.exec(line);
    if (list) {
      const prefix = `${list[1]!}${list[2]!} `;
      out.push(...wrapTokens(list[3]!, width, prefix, ' '.repeat(prefix.length)));
      continue;
    }

    const quote = QUOTE.exec(line);
    if (quote) {
      const prefix = quote[1]!;
      out.push(...wrapTokens(quote[2]!, width, prefix, prefix));
      continue;
    }

    const indented = /^(\s+)(.*)$/.exec(line);
    if (indented) {
      const prefix = indented[1]!;
      out.push(...wrapTokens(indented[2]!, width, prefix, prefix));
      continue;
    }

    out.push(...wrapTokens(line, width, '', ''));
  }

  return out.join('\n');
}

function wrapTokens(text: string, width: number, firstPrefix: string, nextPrefix: string): string[] {
  if (firstPrefix.length + text.length <= width) return [firstPrefix + text];

  const tokens = tokenize(text);
  if (tokens.length === 0) return [firstPrefix.trimEnd()];

  const lines: string[] = [];
  let current = firstPrefix;

  for (const token of tokens) {
    const separator = current.length > firstPrefix.length ? ' ' : '';
    if (current.length > firstPrefix.length && current.length + separator.length + token.length > width) {
      lines.push(current);
      current = nextPrefix + token;
    } else {
      current += separator + token;
    }
  }

  lines.push(current);
  return lines;
}

function tokenize(text: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let brackets = 0;
  let parens = 0;
  let inCode = false;

  for (const char of text) {
    if (char === '`') inCode = !inCode;
    else if (!inCode && char === '[') brackets += 1;
    else if (!inCode && char === ']' && brackets > 0) brackets -= 1;
    else if (!inCode && char === '(') parens += 1;
    else if (!inCode && char === ')' && parens > 0) parens -= 1;

    if (/\s/.test(char) && !inCode && brackets === 0 && parens === 0) {
      if (current) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += char;
  }

  if (current) tokens.push(current);
  return tokens;
}
