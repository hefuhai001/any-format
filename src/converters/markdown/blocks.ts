import { escapeAttribute, escapeText } from '../escape.js';
import { renderInline } from './inline.js';
import type { MarkdownToHtmlOptions } from './types.js';

const BLOCK_START = [
  /^(#{1,6})\s+/,
  /^\s*(```|~~~)/,
  /^\s*>/,
  /^\s*([-*+]|\d+[.)])\s+/,
  /^\s*([-*_])(\s*\1){2,}\s*$/,
];

export function isBlockStart(line: string): boolean {
  return BLOCK_START.some((pattern) => pattern.test(line));
}

/** Block-level renderer for the block constructs supported by this library. */
export function renderBlocks(lines: string[], options: MarkdownToHtmlOptions = {}): string {
  const out: string[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index]!;

    if (line.trim() === '') {
      index += 1;
      continue;
    }

    const fence = /^\s*(```|~~~)(.*)$/.exec(line);
    if (fence) {
      const lang = fence[2]!.trim().split(/\s+/)[0] ?? '';
      const rendered = renderCodeFence(lines, index, fence[1]!, lang);
      out.push(rendered.html);
      index = rendered.next;
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1]!.length;
      out.push(`<h${level}>${renderInline(heading[2]!.trim(), options)}</h${level}>`);
      index += 1;
      continue;
    }

    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push('<hr>');
      index += 1;
      continue;
    }

    if (isTableStart(lines, index)) {
      const header = splitTableRow(line);
      const alignments = tableAlignments(splitTableRow(lines[index + 1]!));
      const body: string[][] = [];
      index += 2;
      while (
        index < lines.length &&
        lines[index]!.trim() !== '' &&
        hasPipe(lines[index]!) &&
        !isBlockStart(lines[index]!)
      ) {
        body.push(splitTableRow(lines[index]!));
        index += 1;
      }
      out.push(renderTable(header, body, alignments, options));
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^\s*>/.test(lines[index]!)) {
        quote.push(lines[index]!.replace(/^\s*>\s?/, ''));
        index += 1;
      }
      out.push(`<blockquote>\n${renderBlocks(quote, options)}\n</blockquote>`);
      continue;
    }

    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const rendered = renderList(lines, index, options);
      out.push(rendered.html);
      index = rendered.next;
      continue;
    }

    const setext = /^ {0,3}(=+|-+)\s*$/.exec(lines[index + 1] ?? '');
    if (setext && line.trim() !== '') {
      const level = setext[1]![0] === '=' ? 1 : 2;
      out.push(`<h${level}>${renderInline(line.trim(), options)}</h${level}>`);
      index += 2;
      continue;
    }

    const paragraph: string[] = [];
    while (
      index < lines.length &&
      lines[index]!.trim() !== '' &&
      !isBlockStart(lines[index]!) &&
      !isTableStart(lines, index)
    ) {
      paragraph.push(lines[index]!);
      index += 1;
    }
    out.push(`<p>${renderInline(paragraph.join('\n'), options)}</p>`);
  }

  return out.join('\n');
}

const TABLE_SEPARATOR_CELL = /^:?-+:?$/;
type TableAlign = 'left' | 'center' | 'right' | undefined;

function hasPipe(line: string): boolean {
  return /(?<!\\)\|/.test(line);
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, '|').trim());
}

function isTableStart(lines: string[], index: number): boolean {
  const header = lines[index];
  const separator = lines[index + 1];
  if (header === undefined || separator === undefined) return false;
  if (!hasPipe(header) || !hasPipe(separator)) return false;
  const cells = splitTableRow(separator);
  return cells.length > 0 && cells.every((cell) => TABLE_SEPARATOR_CELL.test(cell));
}

function tableAlignments(cells: string[]): TableAlign[] {
  return cells.map((cell) => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    if (left) return 'left';
    return undefined;
  });
}

function renderTable(
  header: string[],
  body: string[][],
  alignments: TableAlign[],
  options: MarkdownToHtmlOptions,
): string {
  const cell = (tag: 'th' | 'td', value: string, column: number): string => {
    const align = alignments[column];
    const style = align ? ` style="text-align:${align}"` : '';
    return `<${tag}${style}>${renderInline(value, options)}</${tag}>`;
  };
  const head = `<tr>${header.map((value, column) => cell('th', value, column)).join('')}</tr>`;
  const rows = body.map((row) => `<tr>${row.map((value, column) => cell('td', value, column)).join('')}</tr>`);
  return ['<table>', '<thead>', head, '</thead>', '<tbody>', ...rows, '</tbody>', '</table>'].join('\n');
}

function renderCodeFence(lines: string[], start: number, marker: string, lang: string): { html: string; next: number } {
  const code: string[] = [];
  let index = start + 1;

  while (index < lines.length && !new RegExp(`^\\s*${marker}\\s*$`).test(lines[index]!)) {
    code.push(lines[index]!);
    index += 1;
  }
  index += 1; // skip the closing fence

  const className = lang ? ` class="language-${escapeAttribute(lang)}"` : '';
  return { html: `<pre><code${className}>${escapeText(code.join('\n'))}\n</code></pre>`, next: index };
}

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

function markerKind(marker: string): string {
  return /^\d/.test(marker) ? `ordered:${marker.slice(-1)}` : `bullet:${marker}`;
}

function orderedStart(marker: string): number {
  const value = Number.parseInt(marker, 10);
  return Number.isFinite(value) && value >= 0 && value <= 999999999 ? value : 1;
}

function renderList(lines: string[], start: number, options: MarkdownToHtmlOptions): { html: string; next: number } {
  const first = LIST_ITEM.exec(lines[start]!)!;
  const baseIndent = first[1]!.length;
  const firstMarker = first[2]!;
  const ordered = /^\d/.test(firstMarker);
  const kind = markerKind(firstMarker);
  const tag = ordered ? 'ol' : 'ul';
  const startNumber = ordered ? orderedStart(firstMarker) : 1;
  const items: string[] = [];
  let index = start;

  while (index < lines.length) {
    const match = LIST_ITEM.exec(lines[index]!);
    if (!match || match[1]!.length !== baseIndent || markerKind(match[2]!) !== kind) break;

    const continuation: string[] = [];
    index += 1;

    // Indented continuation lines (and nested blocks) belong to this item.
    while (index < lines.length) {
      const line = lines[index]!;
      if (line.trim() === '') break;
      const indent = line.length - line.trimStart().length;
      if (indent <= baseIndent) break;
      continuation.push(line.slice(Math.min(indent, baseIndent + 2)));
      index += 1;
    }

    let split = continuation.findIndex((line, position) => isBlockStart(line) || isTableStart(continuation, position));
    if (split === -1) split = continuation.length;

    const lazy = continuation.slice(0, split);
    const nestedLines = continuation.slice(split);
    const head = renderInline([match[3]!, ...lazy].join('\n'), options);
    const body = nestedLines.length > 0 ? `\n${renderBlocks(nestedLines, options)}` : '';
    items.push(`<li>${head}${body}</li>`);

    // Skip blank lines between sibling items.
    while (index < lines.length && lines[index]!.trim() === '') {
      const lookahead = lines.slice(index + 1).findIndex((entry) => entry.trim() !== '');
      if (lookahead === -1) break;
      const candidate = lines[index + 1 + lookahead]!;
      const next = LIST_ITEM.exec(candidate);
      if (!next || next[1]!.length !== baseIndent || markerKind(next[2]!) !== kind) break;
      index += 1;
    }
  }

  const open = ordered && startNumber !== 1 ? `<ol start="${startNumber}">` : `<${tag}>`;
  return { html: `${open}\n${items.join('\n')}\n</${tag}>`, next: index };
}
