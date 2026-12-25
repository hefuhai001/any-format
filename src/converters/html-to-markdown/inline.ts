import { decodeEntities } from '../entities.js';
import { safeUrl } from '../markdown/inline.js';

const EMPHASIS_MARKERS: Record<string, string> = {
  strong: '**',
  b: '**',
  em: '*',
  i: '*',
  del: '~~',
  mark: '==',
};

/** Inline HTML → markdown text (links, images, emphasis, code, entities). */
export function renderInlineMarkdown(html: string): string {
  let out = '';
  let index = 0;

  while (index < html.length) {
    const char = html[index]!;

    if (char !== '<') {
      const next = html.indexOf('<', index);
      const end = next === -1 ? html.length : next;
      out += escapeMarkdownText(decodeEntities(html.slice(index, end)));
      index = end;
      continue;
    }

    if (html.startsWith('<!--', index)) {
      const end = html.indexOf('-->', index + 4);
      index = end === -1 ? html.length : end + 3;
      continue;
    }

    const rest = html.slice(index);

    const codeOpen = /^<code\b[^>]*>/i.exec(rest);
    if (codeOpen) {
      const close = findClosingTag(html, index + codeOpen[0].length, 'code');
      if (!close) {
        index += codeOpen[0].length;
        continue;
      }
      const code = decodeEntities(html.slice(index + codeOpen[0].length, close.start).replace(/<[^>]+>/g, ''));
      out += formatCodeSpan(code);
      index = close.end;
      continue;
    }

    const anchorOpen = /^<a\b([^>]*)>/i.exec(rest);
    if (anchorOpen) {
      const close = findClosingTag(html, index + anchorOpen[0].length, 'a');
      if (!close) {
        index += anchorOpen[0].length;
        continue;
      }
      const attrs = parseAttributes(anchorOpen[1] ?? '');
      const label = renderInlineMarkdown(html.slice(index + anchorOpen[0].length, close.start));
      const href = attrs.href;
      const url = href ? safeUrl(href) : undefined;
      if (url === undefined) {
        out += label;
      } else {
        out += `[${label || escapeMarkdownText(href!)}](${formatDestination(url)})`;
      }
      index = close.end;
      continue;
    }

    const imageOpen = /^<img\b([^>]*)>/i.exec(rest);
    if (imageOpen) {
      const attrs = parseAttributes(imageOpen[1] ?? '');
      const alt = attrs.alt ?? '';
      const src = attrs.src;
      const url = src ? safeUrl(src, { allowDataImages: true }) : undefined;
      out += url === undefined ? escapeMarkdownText(alt) : `![${escapeMarkdownText(alt)}](${formatDestination(url)})`;
      index += imageOpen[0].length;
      continue;
    }

    const br = /^<br\b[^>]*>/i.exec(rest);
    if (br) {
      out += '  \n';
      index += br[0].length;
      continue;
    }

    const emphasisOpen = /^<(strong|b|em|i|del|mark)\b[^>]*>/i.exec(rest);
    if (emphasisOpen) {
      const tag = emphasisOpen[1]!.toLowerCase();
      const close = findClosingTag(html, index + emphasisOpen[0].length, tag);
      if (!close) {
        index += emphasisOpen[0].length;
        continue;
      }
      const inner = renderInlineMarkdown(html.slice(index + emphasisOpen[0].length, close.start));
      const marker = EMPHASIS_MARKERS[tag]!;
      out += `${marker}${inner}${marker}`;
      index = close.end;
      continue;
    }

    const tag = /^<\/?[a-zA-Z][^>]*>/i.exec(rest);
    if (tag) {
      index += tag[0].length;
      continue;
    }

    out += escapeMarkdownText('<');
    index += 1;
  }

  return out;
}

function findClosingTag(html: string, start: number, tag: string): { start: number; end: number } | undefined {
  const openRe = new RegExp(`<${tag}\\b[^>]*>`, 'gi');
  const closeRe = new RegExp(`</${tag}\\s*>`, 'gi');
  let depth = 1;
  let position = start;

  while (position < html.length) {
    openRe.lastIndex = position;
    closeRe.lastIndex = position;
    const open = openRe.exec(html);
    const close = closeRe.exec(html);
    if (!close) return undefined;

    if (open && open.index < close.index) {
      depth += 1;
      position = openRe.lastIndex;
    } else {
      depth -= 1;
      if (depth === 0) return { start: close.index, end: closeRe.lastIndex };
      position = closeRe.lastIndex;
    }
  }

  return undefined;
}

function parseAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(source))) {
    const name = match[1]!.toLowerCase();
    attrs[name] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '');
  }

  return attrs;
}

function formatDestination(url: string): string {
  return /[\s()]/.test(url) && !url.includes('>') ? `<${url}>` : url;
}

function formatCodeSpan(code: string): string {
  const runs = code.match(/`+/g) ?? [];
  const fence = '`'.repeat(Math.max(1, ...runs.map((run) => run.length + 1)));
  const pad = code.trim() !== '' && /^[ `]|[ `]$/.test(code) ? ' ' : '';
  return `${fence}${pad}${code}${pad}${fence}`;
}

function escapeMarkdownText(text: string): string {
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
        .replace(/^(\s*)([#>\-+=])(?=\s|$)/, '$1\\$2')
        .replace(/^(\s*)(\d+)([.)])(?=\s|$)/, '$1$2\\$3');
    })
    .join('\n');

  return out;
}
