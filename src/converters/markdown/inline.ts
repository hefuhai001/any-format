import { escapeAttribute, escapeText } from '../escape.js';
import type { MarkdownToHtmlOptions } from './types.js';

const PLACEHOLDER = /\u0000INLINE(\d+)\u0000/g;
const ESCAPABLE = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;

/** URL schemes that are safe to emit into `href`/`src` attributes. */
const SAFE_URL_SCHEME = /^(?:https?:|mailto:|tel:)/i;

/**
 * Drop URLs with dangerous schemes (`javascript:`, `vbscript:`, …). Returns
 * `undefined` for unsafe URLs so callers can omit the link entirely; scheme-less
 * values (relative paths, `#anchors`, `//host`) are allowed. `data:image/*` is
 * accepted for image sources only (`allowDataImages`), so embedded document
 * images survive the html → markdown → html round trip.
 */
export function safeUrl(url: string, options: { allowDataImages?: boolean } = {}): string | undefined {
  const value = url.replace(/^[\u0000-\u0020]+/, '').trim();
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(value)?.[1];
  if (!scheme || SAFE_URL_SCHEME.test(`${scheme}:`)) return value;
  if (options.allowDataImages && /^data:image\//i.test(value)) return value;
  return undefined;
}

/** Inline span renderer: code, images, links, emphasis, strikethrough. */
export function renderInline(text: string, options: MarkdownToHtmlOptions = {}): string {
  const tokens: string[] = [];
  const stash = (html: string): string => {
    tokens.push(html);
    return `\u0000INLINE${tokens.length - 1}\u0000`;
  };

  let output = '';
  let index = 0;

  while (index < text.length) {
    const char = text[index]!;

    if (char === '\\' && index + 1 < text.length && ESCAPABLE.test(text[index + 1]!)) {
      output += stash(escapeText(text[index + 1]!));
      index += 2;
      continue;
    }

    if (char === '`') {
      const run = countRun(text, index, '`');
      const close = findRun(text, index + run, '`', run);
      if (close !== -1) {
        let code = text.slice(index + run, close).replace(/\n/g, ' ');
        if (code.length >= 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim() !== '') {
          code = code.slice(1, -1);
        }
        output += stash(`<code>${escapeText(code)}</code>`);
        index = close + run;
        continue;
      }
      output += escapeText(text.slice(index, index + run));
      index += run;
      continue;
    }

    if (char === '!' && text[index + 1] === '[') {
      const parsed = parseLink(text, index, true);
      if (parsed) {
        const url = safeUrl(parsed.destination, { allowDataImages: true });
        if (url === undefined) {
          output += stash(escapeText(parsed.label));
        } else {
          const title = parsed.title ? ` title="${escapeAttribute(parsed.title)}"` : '';
          output += stash(
            `<img src="${escapeAttribute(url)}" alt="${escapeAttribute(parsed.label)}"${title}>`,
          );
        }
        index = parsed.end;
        continue;
      }
    }

    if (char === '[') {
      const parsed = parseLink(text, index, false);
      if (parsed) {
        const url = safeUrl(parsed.destination);
        if (url === undefined) {
          output += stash(renderInline(parsed.label, options));
        } else {
          const title = parsed.title ? ` title="${escapeAttribute(parsed.title)}"` : '';
          output += stash(`<a href="${escapeAttribute(url)}"${title}>${renderInline(parsed.label, options)}</a>`);
        }
        index = parsed.end;
        continue;
      }
    }

    if (char === '<') {
      const raw = readHtmlTag(text, index);
      if (raw) {
        output += stash(options.escapeHtml ? escapeText(raw) : raw);
        index += raw.length;
        continue;
      }
    }

    output += options.escapeHtml ? escapeText(char) : char;
    index += 1;
  }

  output = renderEmphasis(output);
  output = output.replace(/ {2,}\n/g, '<br>\n');
  return output.replace(PLACEHOLDER, (_match, tokenIndex: string) => tokens[Number(tokenIndex)] ?? '');
}

interface ParsedLink {
  label: string;
  destination: string;
  title?: string;
  end: number;
}

function parseLink(text: string, start: number, image: boolean): ParsedLink | undefined {
  const open = image ? start + 1 : start;
  const close = findMatching(text, open, '[', ']');
  if (close === -1 || text[close + 1] !== '(') return undefined;

  const paren = findMatching(text, close + 1, '(', ')');
  if (paren === -1) return undefined;

  const inner = text.slice(close + 2, paren).trim();
  if (!inner) return undefined;

  let destination: string;
  let title: string | undefined;

  if (inner.startsWith('<')) {
    const end = inner.indexOf('>');
    if (end === -1) return undefined;
    destination = inner.slice(1, end);
    const rest = inner.slice(end + 1).trim();
    if (rest) {
      const quoted = /^["']([\s\S]*)["']$/.exec(rest);
      if (!quoted) return undefined;
      title = quoted[1];
    }
  } else {
    const match = /^(\S+)(?:\s+["']([\s\S]*)["'])?$/.exec(inner);
    if (!match) return undefined;
    destination = match[1]!;
    title = match[2];
  }

  if (!destination) return undefined;
  return { label: text.slice(open + 1, close), destination, title, end: paren + 1 };
}

function findMatching(text: string, start: number, open: string, close: string): number {
  let depth = 0;
  let quote: string | undefined;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index]!;
    if (char === '\\') {
      index += 1;
      continue;
    }
    if (quote) {
      if (char === quote) quote = undefined;
      continue;
    }
    if (open === '(' && (char === '"' || char === "'")) {
      quote = char;
      continue;
    }
    if (char === open) depth += 1;
    else if (char === close) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }

  return -1;
}

function readHtmlTag(text: string, start: number): string | undefined {
  if (text.startsWith('<!--', start)) {
    const end = text.indexOf('-->', start + 4);
    return end === -1 ? undefined : text.slice(start, end + 3);
  }

  const next = text[start + 1];
  if (!next || !/[a-zA-Z/!?]/.test(next)) return undefined;

  let quote: string | undefined;
  for (let index = start + 1; index < text.length; index += 1) {
    const char = text[index]!;
    if (quote) {
      if (char === quote) quote = undefined;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '>') {
      return text.slice(start, index + 1);
    } else if (char === '<') {
      return undefined;
    }
  }

  return undefined;
}

function countRun(text: string, start: number, char: string): number {
  let end = start;
  while (text[end] === char) end += 1;
  return end - start;
}

function findRun(text: string, start: number, char: string, length: number): number {
  let index = start;
  while (index < text.length) {
    if (text[index] !== char) {
      index += 1;
      continue;
    }
    const run = countRun(text, index, char);
    if (run === length) return index;
    index += run;
  }
  return -1;
}

function renderEmphasis(text: string): string {
  let output = '';
  let index = 0;

  while (index < text.length) {
    const char = text[index]!;

    if (char === '\\' && index + 1 < text.length) {
      output += char + text[index + 1]!;
      index += 2;
      continue;
    }

    if (char !== '*' && char !== '_' && char !== '~') {
      output += char;
      index += 1;
      continue;
    }

    const run = countRun(text, index, char);

    if (char === '~') {
      if (run >= 2) {
        const close = findClosing(text, index + 2, '~', 2);
        if (close !== -1) {
          output += `<del>${renderEmphasis(text.slice(index + 2, close))}</del>`;
          index = close + 2;
          continue;
        }
      }
      output += text.slice(index, index + run);
      index += run;
      continue;
    }

    if (run >= 3) {
      const close = findClosing(text, index + 3, char, 3);
      if (close !== -1 && canOpen(text, index, char, 3) && canClose(text, close, char, 3)) {
        output += `<em><strong>${renderEmphasis(text.slice(index + 3, close))}</strong></em>`;
        index = close + 3;
        continue;
      }
    }

    if (run >= 2) {
      const close = findClosing(text, index + 2, char, 2);
      if (close !== -1 && canOpen(text, index, char, 2) && canClose(text, close, char, 2)) {
        output += `<strong>${renderEmphasis(text.slice(index + 2, close))}</strong>`;
        index = close + 2;
        continue;
      }
    }

    const close = findClosing(text, index + 1, char, 1);
    if (close !== -1 && canOpen(text, index, char, 1) && canClose(text, close, char, 1)) {
      output += `<em>${renderEmphasis(text.slice(index + 1, close))}</em>`;
      index = close + 1;
      continue;
    }

    output += text.slice(index, index + run);
    index += run;
  }

  return output;
}

function findClosing(text: string, start: number, char: string, length: number): number {
  let index = start;
  while (index < text.length) {
    if (text[index] === '\\') {
      index += 2;
      continue;
    }
    if (text[index] !== char) {
      index += 1;
      continue;
    }
    const run = countRun(text, index, char);
    if (length === 1 ? run === 1 : run >= length) return index;
    index += run;
  }
  return -1;
}

function canOpen(text: string, index: number, char: string, length: number): boolean {
  const before = text[index - 1];
  const after = text[index + length];
  if (after === undefined || /\s/.test(after)) return false;
  if (char === '_' && before !== undefined && /[\p{L}\p{N}_]/u.test(before)) return false;
  return true;
}

function canClose(text: string, index: number, char: string, length: number): boolean {
  const before = text[index - 1];
  const after = text[index + length];
  if (before === undefined || /\s/.test(before)) return false;
  if (char === '_' && after !== undefined && /[\p{L}\p{N}_]/u.test(after)) return false;
  return true;
}
