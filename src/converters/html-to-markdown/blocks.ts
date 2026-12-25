import { decodeEntities } from '../entities.js';
import { renderMarkdownTable } from '../table/markdown-table.js';
import { renderInlineMarkdown } from './inline.js';
import type { HtmlToMarkdownOptions } from './types.js';

const CODE_PLACEHOLDER = /\u0000CODE(\d+)\u0000/g;
const BLOCK_PLACEHOLDER = /\u0000BLOCK(\d+)\u0000/g;

/** Block-level HTML → markdown serializer. */
export function convertBlocks(html: string, bullet: string, options: HtmlToMarkdownOptions): string {
  const codeBlocks: string[] = [];
  const blocks: string[] = [];
  const stashBlock = (markdown: string): string => {
    blocks.push(markdown);
    return `\u0000BLOCK${blocks.length - 1}\u0000`;
  };

  let out = protectCodeBlocks(html, codeBlocks);

  // Lists first: nesting is resolved by balance-scanning the tags, which a
  // non-greedy regex cannot do.
  out = replaceBalanced(out, 'ul', (content) => stashBlock(`\n\n${renderList(content, bullet, false, options)}\n\n`));
  out = replaceBalanced(out, 'ol', (content, openTag) =>
    stashBlock(`\n\n${renderList(content, bullet, true, options, parseListStart(openTag))}\n\n`),
  );

  out = out
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, level: string, content: string) => {
      const text = renderInlineMarkdown(content);
      if (options.headingStyle === 'setext' && (level === '1' || level === '2')) {
        return stashBlock(`\n\n${text}\n${(level === '1' ? '=' : '-').repeat(Math.max(3, text.length))}\n\n`);
      }
      return stashBlock(`\n\n${'#'.repeat(Number(level))} ${text}\n\n`);
    })
    .replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, content: string) => {
      const inner = convertBlocks(content, bullet, options).replace(/\n{3,}/g, '\n\n').trim();
      const quoted: string[] = [];
      for (const line of inner.split('\n')) {
        if (line.trim()) quoted.push(`> ${line}`);
        // Collapse consecutive blank lines into a single quote separator.
        else if (quoted.at(-1) !== '>') quoted.push('>');
      }
      return stashBlock(`\n\n${quoted.join('\n')}\n\n`);
    })
    .replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_m, content: string) => stashBlock(`\n\n${renderTable(content)}\n\n`))
    .replace(/<hr\s*\/?>/gi, () => stashBlock('\n\n---\n\n'))
    .replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (_m, content: string) => stashBlock(`\n\n${renderInlineMarkdown(content)}\n\n`))
    .replace(/<\/?(div|section|article|header|footer|main|aside|nav)\b[^>]*>/gi, '\n\n');

  out = renderInlineMarkdown(out);
  out = out.replace(BLOCK_PLACEHOLDER, (_m, index: string) => blocks[Number(index)] ?? '');
  return out.replace(CODE_PLACEHOLDER, (_m, index: string) => codeBlocks[Number(index)] ?? '');
}

/** Replace every outermost `<tag>...</tag>` block, keeping nested blocks intact. */
export function replaceBalanced(
  html: string,
  tag: 'ul' | 'ol',
  replacer: (content: string, openTag: string) => string,
): string {
  const openRe = new RegExp(`<${tag}\\b[^>]*>`, 'gi');
  const tagRe = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');

  let result = '';
  let cursor = 0;
  let open: RegExpExecArray | null;

  while ((open = openRe.exec(html))) {
    if (open.index < cursor) continue;

    const contentStart = openRe.lastIndex;
    tagRe.lastIndex = contentStart;

    let depth = 1;
    let close: RegExpExecArray | null = null;
    let tagMatch: RegExpExecArray | null;

    while ((tagMatch = tagRe.exec(html))) {
      depth += tagMatch[1] ? -1 : 1;
      if (depth === 0) {
        close = tagMatch;
        break;
      }
    }

    const contentEnd = close ? close.index : html.length;
    const blockEnd = close ? tagRe.lastIndex : html.length;

    result += html.slice(cursor, open.index) + replacer(html.slice(contentStart, contentEnd), open[0]);
    cursor = blockEnd;
    openRe.lastIndex = blockEnd;
  }

  return result + html.slice(cursor);
}

/** Park `<pre>` blocks behind placeholders so inline rules cannot touch them. */
function protectCodeBlocks(html: string, store: string[]): string {
  const push = (code: string, lang?: string) => {
    store.push(`\`\`\`${lang ?? ''}\n${decodeEntities(code).replace(/\n$/, '')}\n\`\`\``);
    return `\u0000CODE${store.length - 1}\u0000`;
  };

  return html
    .replace(
      /<pre\b[^>]*>\s*<code\b[^>]*class=["'][^"']*language-([\w-]+)[^"']*["'][^>]*>([\s\S]*?)<\/code>\s*<\/pre>/gi,
      (_m, lang: string, code: string) => push(code, lang),
    )
    .replace(/<pre\b[^>]*>\s*<code\b[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/gi, (_m, code: string) => push(code))
    .replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_m, code: string) => push(code.replace(/<[^>]+>/g, '')));
}

/**
 * Extract `<li>` contents while respecting nesting: an item ends at its own
 * closing tag, not at the first nested `<li>`.
 */
export function extractListItems(html: string): string[] {
  const items: string[] = [];
  const openRe = /<li\b[^>]*>/gi;
  const tagRe = /<\/?li\b[^>]*>/gi;
  let open: RegExpExecArray | null;

  while ((open = openRe.exec(html))) {
    const contentStart = openRe.lastIndex;
    tagRe.lastIndex = contentStart;

    let depth = 1;
    let closed = false;
    let tag: RegExpExecArray | null;

    while ((tag = tagRe.exec(html))) {
      depth += tag[0].startsWith('</') ? -1 : 1;
      if (depth === 0) {
        items.push(html.slice(contentStart, tag.index));
        openRe.lastIndex = tagRe.lastIndex;
        closed = true;
        break;
      }
    }

    if (!closed) {
      // Malformed list: stop at the next sibling item or the end of the block.
      const next = html.slice(contentStart).search(/<li\b/i);
      items.push(next === -1 ? html.slice(contentStart) : html.slice(contentStart, contentStart + next));
      openRe.lastIndex = html.length;
    }
  }

  return items;
}

function renderList(html: string, bullet: string, ordered: boolean, options: HtmlToMarkdownOptions, start = 1): string {
  const items: string[] = [];
  let index = start;

  for (const raw of extractListItems(html)) {
    const content = raw.trim();
    if (!content) continue;

    const { text, nested } = extractNestedLists(content, bullet, options);
    const marker = ordered ? `${index}.` : bullet;
    index += 1;

    const lines = renderInlineMarkdown(text).split('\n');
    const outLines: string[] = [];
    let markerUsed = false;

    for (const line of lines) {
      const placeholder = /^\u0000NESTED(\d+)\u0000$/.exec(line.trim());
      if (placeholder) {
        if (!markerUsed) {
          outLines.push(marker);
          markerUsed = true;
        }
        const block = nested[Number(placeholder[1])] ?? '';
        for (const nestedLine of block.split('\n')) outLines.push(`   ${nestedLine}`);
        continue;
      }

      if (!line.trim()) continue;
      if (!markerUsed) {
        outLines.push(`${marker} ${line}`.trimEnd());
        markerUsed = true;
      } else {
        outLines.push(`   ${line}`);
      }
    }

    if (!markerUsed) outLines.push(marker);
    items.push(outLines.join('\n'));
  }

  return items.join('\n');
}

function extractNestedLists(
  content: string,
  bullet: string,
  options: HtmlToMarkdownOptions,
): { text: string; nested: string[] } {
  const nested: string[] = [];
  let text = '';
  let cursor = 0;

  while (cursor < content.length) {
    const match = /<(ul|ol)\b[^>]*>/i.exec(content.slice(cursor));
    if (!match) {
      text += content.slice(cursor);
      break;
    }

    const openStart = cursor + match.index;
    const tag = match[1]!.toLowerCase() as 'ul' | 'ol';
    const openEnd = openStart + match[0].length;
    const close = findBalancedClose(content, openEnd, tag);
    if (!close) {
      text += content.slice(cursor);
      break;
    }

    text += content.slice(cursor, openStart);
    const block = `<${tag}>${content.slice(openEnd, close.start)}</${tag}>`;
    nested.push(convertBlocks(block, bullet, options).trim());
    text += `\n\u0000NESTED${nested.length - 1}\u0000\n`;
    cursor = close.end;
  }

  return { text, nested };
}

function findBalancedClose(html: string, start: number, tag: 'ul' | 'ol'): { start: number; end: number } | undefined {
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

function parseListStart(openTag: string): number {
  const match = /\bstart\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(openTag);
  const value = match ? Number.parseInt(match[1] ?? match[2] ?? match[3] ?? '', 10) : NaN;
  return Number.isFinite(value) && value >= 0 ? value : 1;
}

function renderTable(html: string): string {
  const rows: string[][] = [];
  const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRe.exec(html))) {
    const cells: string[] = [];
    const cellRe = /<t([hd])\b[^>]*>([\s\S]*?)<\/t\1>/gi;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowMatch[1]!))) {
      cells.push(renderInlineMarkdown(cellMatch[2]!).replace(/[ \t]*\n/g, '<br>'));
    }
    if (cells.length > 0) rows.push(cells);
  }

  return renderMarkdownTable(rows);
}

export function normalizeBlocks(markdown: string): string {
  return `${markdown.replace(/[ \t]+\n{2,}/g, '\n\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}
