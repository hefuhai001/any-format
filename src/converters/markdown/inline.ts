import { escapeAttribute, escapeText } from '../escape.js';
import type { MarkdownToHtmlOptions } from './types.js';

const CODE_PLACEHOLDER = /\u0000CODE(\d+)\u0000/g;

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
      const titleAttr = title ? ` title="${attr(title)}"` : '';
      return `<img src="${attr(src)}" alt="${attr(alt)}"${titleAttr}>`;
    },
  );
  output = output.replace(
    /\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g,
    (_m, label: string, href: string, title?: string) => {
      const titleAttr = title ? ` title="${attr(title)}"` : '';
      return `<a href="${attr(href)}"${titleAttr}>${label}</a>`;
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
