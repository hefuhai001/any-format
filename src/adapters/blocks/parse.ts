import type { Block } from './types.js';

const BLOCK_START = [
  /^(#{1,6})\s+/,
  /^\s*(```|~~~)/,
  /^\s*>/,
  /^\s*([-*+]|\d+\.)\s+/,
  /^\s*([-*_])(\s*\1){2,}\s*$/,
];

function isBlockStart(line: string): boolean {
  return BLOCK_START.some((pattern) => pattern.test(line));
}

/**
 * Split markdown into renderable blocks. Inline markers (`**bold**`, links…)
 * are preserved so each writer can decide between styled runs and plain text.
 */
export function parseMarkdownBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index]!;

    if (line.trim() === '') {
      index += 1;
      continue;
    }

    const fence = /^\s*(```|~~~)(.*)$/.exec(line);
    if (fence) {
      const marker = fence[1]!;
      const lang = fence[2]!.trim().split(/\s+/)[0] || undefined;
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !new RegExp(`^\\s*${marker}\\s*$`).test(lines[index]!)) {
        code.push(lines[index]!);
        index += 1;
      }
      index += 1; // closing fence
      blocks.push({ type: 'code', lang, text: code.join('\n') });
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1]!.length, text: heading[2]!.trim() });
      index += 1;
      continue;
    }

    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ type: 'hr' });
      index += 1;
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^\s*>/.test(lines[index]!)) {
        quote.push(lines[index]!.replace(/^\s*>\s?/, ''));
        index += 1;
      }
      blocks.push({ type: 'quote', text: quote.join('\n') });
      continue;
    }

    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: string[] = [];
      const levels: number[] = [];
      const orderedItems: boolean[] = [];
      const indents: number[] = [];

      while (index < lines.length) {
        const match = /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(lines[index]!);
        if (!match) break;
        const indent = match[1]!.replace(/\t/g, '  ').length;
        while (indents.length > 0 && indent < indents[indents.length - 1]!) indents.pop();
        if (indents.length === 0 || indent > indents[indents.length - 1]!) indents.push(indent);
        items.push(match[3]!);
        levels.push(indents.length - 1);
        orderedItems.push(/^\d+\./.test(match[2]!));
        index += 1;
      }

      blocks.push({ type: 'list', ordered, items, levels, orderedItems });
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && lines[index]!.trim() !== '' && !isBlockStart(lines[index]!)) {
      paragraph.push(lines[index]!);
      index += 1;
    }
    if (paragraph.length === 0) {
      paragraph.push(line);
      index += 1;
    }
    blocks.push({ type: 'paragraph', text: paragraph.join(' ') });
  }

  return blocks;
}
