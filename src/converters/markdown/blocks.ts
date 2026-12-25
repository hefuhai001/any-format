import { escapeAttribute, escapeText } from '../escape.js';
import { renderInline } from './inline.js';
import type { MarkdownToHtmlOptions } from './types.js';

const BLOCK_START = [
  /^(#{1,6})\s+/,
  /^\s*(```|~~~)/,
  /^\s*>/,
  /^\s*([-*+]|\d+\.)\s+/,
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

    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const rendered = renderList(lines, index, options);
      out.push(rendered.html);
      index = rendered.next;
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

function renderList(lines: string[], start: number, options: MarkdownToHtmlOptions): { html: string; next: number } {
  const first = /^(\s*)([-*+]|\d+\.)\s+/.exec(lines[start]!)!;
  const baseIndent = first[1]!.length;
  const ordered = /\d/.test(first[2]!);
  const tag = ordered ? 'ol' : 'ul';
  const items: string[] = [];
  let index = start;

  while (index < lines.length) {
    const match = /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(lines[index]!);
    if (!match || match[1]!.length !== baseIndent) break;

    const content: string[] = [match[3]!];
    index += 1;

    // Indented continuation lines (and nested blocks) belong to this item.
    while (index < lines.length) {
      const line = lines[index]!;
      if (line.trim() === '') break;
      const indent = line.length - line.trimStart().length;
      if (indent <= baseIndent) break;
      content.push(line.slice(Math.min(indent, baseIndent + 2)));
      index += 1;
    }

    const nested = content.slice(1).join('\n');
    const head = renderInline(content[0]!, options);
    const body = nested.trim() ? `\n${renderBlocks(nested.split('\n'), options)}` : '';
    items.push(`<li>${head}${body}</li>`);

    // Skip blank lines between sibling items.
    while (index < lines.length && lines[index]!.trim() === '') {
      const lookahead = lines.slice(index + 1).findIndex((entry) => entry.trim() !== '');
      if (lookahead === -1) break;
      const candidate = lines[index + 1 + lookahead]!;
      if (!/^(\s*)([-*+]|\d+\.)\s+/.test(candidate) || candidate.length - candidate.trimStart().length !== baseIndent) break;
      index += 1;
    }
  }

  return { html: `<${tag}>\n${items.join('\n')}\n</${tag}>`, next: index };
}
