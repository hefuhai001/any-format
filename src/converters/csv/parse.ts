export interface CsvParseOptions {
  /** Field delimiter. Default `,` (TSV uses `\t`). */
  delimiter?: string;
  /** Treat the first row as column names. Default `true`. */
  header?: boolean;
  /** Quote character. Default `"`. */
  quote?: string;
  /** Skip whitespace around unquoted fields. Default `false`. */
  trim?: boolean;
}

/** RFC 4180 compliant parser: quoted fields, escaped quotes, embedded newlines, BOM. */
export function parseCsv(source: string, options: CsvParseOptions = {}): string[][] {
  const delimiter = options.delimiter ?? ',';
  const quote = options.quote ?? '"';
  const trim = options.trim ?? false;

  const text = source.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldQuoted = false;
  let rowQuoted = false;
  let afterQuote = false;
  let index = 0;

  const pushField = () => {
    // Trim only unquoted fields: quoting is an explicit request to keep them.
    row.push(trim && !fieldQuoted ? field.trim() : field);
    field = '';
    fieldQuoted = false;
    afterQuote = false;
  };
  const pushRow = () => {
    pushField();
    // Drop rows created purely by a trailing newline, but keep quoted empties.
    if (row.length > 1 || row[0] !== '' || rowQuoted) rows.push(row);
    row = [];
    rowQuoted = false;
  };

  while (index < text.length) {
    const char = text[index]!;

    if (inQuotes) {
      if (char === quote) {
        if (text[index + 1] === quote) {
          field += quote;
          index += 2;
          continue;
        }
        inQuotes = false;
        afterQuote = true;
        index += 1;
        continue;
      }
      field += char;
      index += 1;
      continue;
    }

    if (afterQuote) {
      if (trim && (char === ' ' || char === '\t')) {
        index += 1;
        continue;
      }
      afterQuote = false;
    }

    if (char === quote && (field === '' || (trim && field.trim() === ''))) {
      if (trim) field = '';
      inQuotes = true;
      fieldQuoted = true;
      rowQuoted = true;
      index += 1;
      continue;
    }
    if (char === delimiter) {
      pushField();
      index += 1;
      continue;
    }
    if (char === '\n') {
      pushRow();
      index += 1;
      continue;
    }
    if (char === '\r') {
      pushRow();
      index += text[index + 1] === '\n' ? 2 : 1;
      continue;
    }

    field += char;
    index += 1;
  }

  if (field !== '' || row.length > 0 || rowQuoted) pushRow();
  return rows;
}

/** Make header names unique so duplicate columns do not overwrite each other. */
export function uniqueKeys(head: readonly string[]): string[] {
  const used = new Set<string>();
  return head.map((value, index) => {
    const base = value === '' ? `column_${index + 1}` : value;
    let key = base;
    let suffix = 2;
    while (used.has(key)) {
      key = `${base}_${suffix}`;
      suffix += 1;
    }
    used.add(key);
    return key;
  });
}

/** Convert parsed rows into objects, using the first row as header when enabled. */
export function rowsToRecords(rows: string[][], options: CsvParseOptions = {}): Record<string, string>[] {
  if (rows.length === 0) return [];
  const useHeader = options.header ?? true;
  if (!useHeader) return rows.map((row) => Object.fromEntries(row.map((value, i) => [String(i), value])));

  const [head, ...body] = rows;
  const keys = uniqueKeys(head ?? []);
  return body.map((row) => {
    const record: Record<string, string> = {};
    keys.forEach((key, i) => {
      record[key] = row[i] ?? '';
    });
    return record;
  });
}
