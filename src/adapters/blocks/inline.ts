import type { InlineRun } from './types.js';

const ESCAPABLE = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;

/** Strip inline markers for formats that cannot express them (plain-text targets). */
export function cleanInline(text: string): string {
  return parseInlineRuns(text)
    .map((run) => run.text)
    .join('');
}

/** Tokenize inline emphasis so writers can emit styled runs. */
export function parseInlineRuns(text: string): InlineRun[] {
  const runs: InlineRun[] = [];
  parseRuns(text, {}, runs);
  return runs.length > 0 ? runs : [{ text }];
}

interface RunFlags {
  bold?: boolean;
  italic?: boolean;
}

function parseRuns(text: string, flags: RunFlags, runs: InlineRun[]): void {
  let plain = '';
  const flush = () => {
    if (plain) {
      runs.push({ text: plain, ...flags });
      plain = '';
    }
  };

  let index = 0;
  while (index < text.length) {
    const char = text[index]!;

    if (char === '\\' && index + 1 < text.length && ESCAPABLE.test(text[index + 1]!)) {
      plain += text[index + 1]!;
      index += 2;
      continue;
    }

    if (char === '`') {
      const run = countRun(text, index, '`');
      const close = findRun(text, index + run, '`', run);
      if (close !== -1) {
        flush();
        let code = text.slice(index + run, close).replace(/\n/g, ' ');
        if (code.length >= 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim() !== '') {
          code = code.slice(1, -1);
        }
        runs.push({ text: code, ...flags, code: true });
        index = close + run;
        continue;
      }
      plain += text.slice(index, index + run);
      index += run;
      continue;
    }

    if (char === '!' && text[index + 1] === '[') {
      const image = /^!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/.exec(text.slice(index));
      if (image) {
        flush();
        runs.push({ text: image[1]!, ...flags });
        index += image[0].length;
        continue;
      }
    }

    if (char === '[') {
      const link = /^\[([^\]]+)\]\(([^)\s]+)[^)]*\)/.exec(text.slice(index));
      if (link) {
        flush();
        runs.push({ text: `${link[1]} (${link[2]})`, ...flags });
        index += link[0].length;
        continue;
      }
    }

    if (char === '~') {
      const run = countRun(text, index, '~');
      if (run >= 2) {
        const close = findClosing(text, index + 2, '~', 2);
        if (close !== -1 && close > index + 2 && canOpen(text, index, '~', 2) && canClose(text, close, '~', 2)) {
          flush();
          parseRuns(text.slice(index + 2, close), flags, runs);
          index = close + 2;
          continue;
        }
      }
      plain += text.slice(index, index + run);
      index += run;
      continue;
    }

    if (char === '*' || char === '_') {
      const run = countRun(text, index, char);

      if (run >= 3) {
        const close = findClosing(text, index + 3, char, 3);
        if (close !== -1 && close > index + 3 && canOpen(text, index, char, 3) && canClose(text, close, char, 3)) {
          flush();
          parseRuns(text.slice(index + 3, close), { ...flags, bold: true, italic: true }, runs);
          index = close + 3;
          continue;
        }
      }

      if (run >= 2) {
        const close = findClosing(text, index + 2, char, 2);
        if (close !== -1 && close > index + 2 && canOpen(text, index, char, 2) && canClose(text, close, char, 2)) {
          flush();
          parseRuns(text.slice(index + 2, close), { ...flags, bold: true }, runs);
          index = close + 2;
          continue;
        }
      }

      if (run === 1) {
        const close = findClosing(text, index + 1, char, 1);
        if (close !== -1 && close > index + 1 && canOpen(text, index, char, 1) && canClose(text, close, char, 1)) {
          flush();
          parseRuns(text.slice(index + 1, close), { ...flags, italic: true }, runs);
          index = close + 1;
          continue;
        }
      }

      plain += text.slice(index, index + run);
      index += run;
      continue;
    }

    plain += char;
    index += 1;
  }

  flush();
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
    if (length === 1) {
      if (run === 1) return index;
      if (run >= 3) return index + run - 1;
      index += run;
      continue;
    }
    if (run >= length) return index + run - length;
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
