import { decodeEntities } from './entities.js';
import type { Converter } from '../core/types.js';

export interface HtmlToTextOptions {
  /** Preserve newlines implied by `<br>` and block boundaries. Default `true`. */
  preserveLineBreaks?: boolean;
  /** Collapse runs of whitespace. Default `true`. */
  collapseWhitespace?: boolean;
}

const BLOCK_TAGS = 'p|div|section|article|header|footer|main|aside|nav|h[1-6]|ul|ol|li|blockquote|pre|table|hr|br';
const CELL_SEPARATOR = '\u0001';

/**
 * Strip markup and produce readable plain text. Block-level elements become
 * blank-line separated paragraphs and `<li>` becomes a `•` bullet.
 *
 * Output is plain text, not Markdown: headings lose their `#` markers, links
 * become `label (href)` and images keep only their alt text. Use `htmlToMarkdown`
 * when markup is wanted.
 */
export const htmlToText: Converter<HtmlToTextOptions> = {
  from: 'html',
  to: 'text',
  name: 'builtin:html->text',
  convert(input, options = {}) {
    const preserveLineBreaks = options.preserveLineBreaks ?? true;
    const collapseWhitespace = options.collapseWhitespace ?? true;

    let html = String(input)
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1>/gi, '');

    html = html
      .replace(/<h([1-6])\b[^>]*>/gi, '\n\n')
      .replace(/<\/h[1-6]>/gi, '\n\n')
      .replace(/<li\b[^>]*>/gi, '\n• ')
      .replace(/<\/li>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<hr\s*\/?>/gi, '\n\n')
      .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, label: string) => {
        const text = label.replace(/<[^>]+>/g, '').trim();
        if (!text) return '';
        return text !== href ? `${text} (${href})` : href;
      })
      .replace(/<img\b[^>]*>/gi, (tag: string) => {
        const alt = /\balt=["']([^"']*)["']/i.exec(tag)?.[1];
        if (alt !== undefined) return alt;
        const src = /\bsrc=["']([^"']+)["']/i.exec(tag)?.[1];
        return src ?? '';
      })
      .replace(/<\/t[dh]>\s*(?=<t[dh]\b)/gi, CELL_SEPARATOR)
      .replace(/<\/tr>/gi, '\n')
      .replace(/<tr\b[^>]*>/gi, '')
      .replace(new RegExp(`<(?:${BLOCK_TAGS})\\b[^>]*>`, 'gi'), '\n\n')
      .replace(new RegExp(`</(?:${BLOCK_TAGS})>`, 'gi'), '\n\n')
      .replace(/<[^>]+>/g, '');

    html = decodeEntities(html);

    if (collapseWhitespace) {
      html = html.replace(/[ \t\f\v]+/g, ' ').replace(/ *\n */g, '\n');
      // Keep list items visually grouped.
      html = html.replace(/\n{2,}(?=• )/g, '\n');
    }

    if (preserveLineBreaks) {
      html = html.replace(/\n{3,}/g, '\n\n').trim();
    } else {
      html = html.replace(/\s+/g, ' ').trim();
    }

    return html.replaceAll(CELL_SEPARATOR, '\t');
  },
};

export { decodeEntities };
