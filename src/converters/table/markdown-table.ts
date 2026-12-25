export type TableAlign = 'left' | 'center' | 'right';

const SEPARATORS: Record<TableAlign, string> = {
  left: '---',
  center: ':---:',
  right: '---:',
};

export function escapeTableCell(value: unknown): string {
  return String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, '<br>');
}

/** Render a GitHub-flavoured markdown table from a header row plus body rows. */
export function renderMarkdownTable(rows: string[][], align?: TableAlign, header = true): string {
  if (rows.length === 0) return '';
  const separator = SEPARATORS[align ?? 'left'];

  if (!header) {
    const width = Math.max(...rows.map((row) => row.length));
    if (width === 0) return '';
    const emptyHeader = Array.from({ length: width }, () => '');
    return [
      `| ${emptyHeader.map(escapeTableCell).join(' | ')} |`,
      `| ${emptyHeader.map(() => separator).join(' | ')} |`,
      ...rows.map((row) => `| ${row.map(escapeTableCell).join(' | ')} |`),
    ].join('\n');
  }

  const [head, ...body] = rows;
  if (!head || head.length === 0) return '';
  return [
    `| ${head.map(escapeTableCell).join(' | ')} |`,
    `| ${head.map(() => separator).join(' | ')} |`,
    ...body.map((row) => `| ${row.map(escapeTableCell).join(' | ')} |`),
  ].join('\n');
}

const SEPARATOR_CELL = /^:?-+:?$/;

/** Parse a GitHub-flavoured markdown table (first table found) into rows. */
export function parseMarkdownTable(source: string): string[][] {
  const lines = source.split(/\r?\n/);
  const rows: string[][] = [];
  let inTable = false;

  const splitRow = (line: string): string[] => {
    let trimmed = line.trim();
    if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
    // Split on unescaped pipes only.
    return trimmed.split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, '|').trim());
  };

  const hasPipe = (line: string): boolean => /(?<!\\)\|/.test(line);
  const isSeparator = (cells: string[]): boolean =>
    cells.length > 0 && cells.every((cell) => SEPARATOR_CELL.test(cell));

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    if (!hasPipe(line)) {
      if (inTable) break;
      continue;
    }

    const cells = splitRow(line);
    if (isSeparator(cells)) continue;

    if (!inTable) {
      const next = lines[index + 1];
      if (!next || !hasPipe(next) || !isSeparator(splitRow(next))) continue;
      inTable = true;
    }

    rows.push(cells);
  }

  return rows;
}
