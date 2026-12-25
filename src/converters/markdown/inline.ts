import { escapeAttribute, escapeText } from '../escape.js';
import type { MarkdownToHtmlOptions } from './types.js';

const CODE_PLACEHOLDER = /\u0000CODE(\d+)\u0000/g;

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
  const value = url.trim();
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(value)?.[1];
  if (!scheme || SAFE_URL_SCHEME.test(`${scheme}:`)) return value;
  if (options.allowDataImages && /^data:image\//i.test(value)) return value;
  return undefined;
}

/** Inline span renderer: code, images, links, emphasis, strikethrough. */
export function renderInline(text: string, options: MarkdownToHtmlOptions = {}): string {
  const codes: string[] = [];
  let output = text.replace(/`([^`]+)`/g, (_match, code: string) => {
    codes.push(`<code>${escapeText(code)}</code>`);
    return `\u0000CODE${codes.length - 1}\u0000`;
  });

  if (options.escapeHtml) output = escapeText(output);

  const attr = options.escapeHtml ? (value: string) => value.replace(/"/g, '&quot;') : escapeAttribute;

  output = output.replace(
    /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g,
    (_m, alt: string, src: string, title?: string) => {
      const url = safeUrl(src, { allowDataImages: true });
      if (url === undefined) return alt;
      const titleAttr = title ? ` title="${attr(title)}"` : '';
      return `<img src="${attr(url)}" alt="${attr(alt)}"${titleAttr}>`;
    },
  );
  output = output.replace(
    /\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g,
    (_m, label: string, href: string, title?: string) => {
      const url = safeUrl(href);
      if (url === undefined) return label;
      const titleAttr = title ? ` title="${attr(title)}"` : '';
      return `<a href="${attr(url)}"${titleAttr}>${label}</a>`;
    },
  );
  output = output.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  output = output.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  output = output.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  output = output.replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>');
  output = output.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  output = output.replace(/ {2,}\n/g, '<br>\n');

  return output.replace(CODE_PLACEHOLDER, (_m, index: string) => codes[Number(index)] ?? '');
}
