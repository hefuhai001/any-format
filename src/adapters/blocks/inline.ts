import type { InlineRun } from './types.js';

/** Strip inline markers for formats that cannot express them (plain-text targets). */
export function cleanInline(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, '$1 ($2)')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(?<![\p{L}\p{N}_])__([^_\n]+)__(?![\p{L}\p{N}_])/gu, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/(?<![\p{L}\p{N}_])_([^_\n]+)_(?![\p{L}\p{N}_])/gu, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1');
}

/** Tokenize inline emphasis so writers can emit styled runs. */
export function parseInlineRuns(text: string): InlineRun[] {
  const runs: InlineRun[] = [];
  const pattern =
    /(\*\*)(.+?)\1|(?<![\p{L}\p{N}_])(__)(.+?)\3(?![\p{L}\p{N}_])|(\*)(.+?)\5|(?<![\p{L}\p{N}_])(_)(.+?)\7(?![\p{L}\p{N}_])|`([^`]+)`|!\[([^\]]*)\]\(([^)\s]+)[^)]*\)|\[([^\]]+)\]\(([^)\s]+)[^)]*\)/gu;
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text))) {
    if (match.index > last) runs.push({ text: text.slice(last, match.index) });
    if (match[2] !== undefined) runs.push({ text: match[2], bold: true });
    else if (match[4] !== undefined) runs.push({ text: match[4], bold: true });
    else if (match[6] !== undefined) runs.push({ text: match[6], italic: true });
    else if (match[8] !== undefined) runs.push({ text: match[8], italic: true });
    else if (match[9] !== undefined) runs.push({ text: match[9], code: true });
    else if (match[10] !== undefined) runs.push({ text: match[10] });
    else if (match[12] !== undefined) runs.push({ text: `${match[12]} (${match[13]})` });
    last = match.index + match[0].length;
  }

  if (last < text.length) runs.push({ text: text.slice(last) });
  return runs.length > 0 ? runs : [{ text }];
}
