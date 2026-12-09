// POSIX shell quoting of command lines.

const SAFE = /^[A-Za-z0-9_\-+=.,/:@%^]+$/;

// One argument for a POSIX shell: unchanged when it has only safe characters, otherwise in single quotes, an
// embedded single quote written as '\'' (close, escaped quote, reopen).
export function shellQuote(arg: string): string {
  const s = String(arg);
  if (s !== '' && SAFE.test(s)) return s;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

export function shellJoin(argv: string[]): string {
  return argv.map(shellQuote).join(' ');
}

// Split user input into items: separated by commas, whitespace or newlines; "double" or 'single' quotes keep
// separators inside an item.
export function splitList(input: string, separators: RegExp = /[\s,]/): string[] {
  const items: string[] = [];
  let cur = '';
  let quote: string | null = null;
  let has = false;
  for (const c of String(input ?? '')) {
    if (quote) {
      if (c === quote) quote = null; else cur += c;
    } else if (c === '"' || c === "'") {
      quote = c; has = true;
    } else if (separators.test(c)) {
      if (has || cur !== '') items.push(cur);
      cur = ''; has = false;
    } else {
      cur += c; has = true;
    }
  }
  if (has || cur !== '') items.push(cur);
  return items;
}

// Lines of a multi-line input, trimmed, blank lines dropped (values of 'append' options, which may contain commas).
export function splitLines(input: string): string[] {
  return String(input ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
}
