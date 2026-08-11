import 'server-only';

import { inflateRawSync } from 'node:zlib';

/**
 * Minimal, dependency-free XLSX reader. An .xlsx is a ZIP of XML parts; the GST
 * portal's "Ledger Details" export is a tiny single-sheet workbook, so rather
 * than pull in a spreadsheet library we unzip with the built-in `zlib` and read
 * the sheet + shared-strings XML into a 2-D string grid.
 *
 * Supports the subset XLSX actually uses here: stored/deflated ZIP entries,
 * shared strings (t="s"), inline strings (t="inlineStr") and numeric cells.
 */

interface ZipEntry {
  name: string;
  data: Buffer;
}

function unzip(buf: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  // End of Central Directory record.
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('Not a valid .xlsx file (no ZIP directory)');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break; // central-dir signature
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20); // authoritative size (local header may be 0)
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    // Resolve the data offset via the local file header (its name/extra lengths).
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const comp = buf.subarray(dataStart, dataStart + compSize);
    files.set(name, method === 0 ? Buffer.from(comp) : inflateRawSync(comp));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const decodeXml = (s: string): string =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&');

/** Shared strings: each <si> may hold one <t> or several runs of <t>. */
function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const out: string[] = [];
  for (const si of xml.match(/<si>[\s\S]*?<\/si>/g) ?? []) {
    const parts = [...si.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => decodeXml(m[1] ?? ''));
    out.push(parts.join(''));
  }
  return out;
}

const colToIndex = (ref: string): number => {
  const letters = ref.replace(/\d+/g, '');
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

/** Read the first worksheet of an .xlsx buffer into a dense 2-D string grid. */
export function readXlsxGrid(buf: Buffer): string[][] {
  const files = unzip(buf);
  const shared = parseSharedStrings(files.get('xl/sharedStrings.xml')?.toString('utf8'));
  const sheetName =
    [...files.keys()].find((n) => /^xl\/worksheets\/sheet1\.xml$/.test(n)) ??
    [...files.keys()].find((n) => /^xl\/worksheets\/.*\.xml$/.test(n));
  if (!sheetName) throw new Error('No worksheet found in the .xlsx file');
  const sheet = files.get(sheetName)?.toString('utf8') ?? '';

  const grid: string[][] = [];
  for (const rowXml of sheet.match(/<row[^>]*>[\s\S]*?<\/row>/g) ?? []) {
    const row: string[] = [];
    for (const cell of rowXml.match(/<c\b[^>]*>[\s\S]*?<\/c>|<c\b[^>]*\/>/g) ?? []) {
      const ref = /r="([A-Z]+\d+)"/.exec(cell)?.[1];
      const type = /t="(\w+)"/.exec(cell)?.[1];
      const idx = ref ? colToIndex(ref) : row.length;
      let value = '';
      if (type === 's') {
        const v = /<v>([\s\S]*?)<\/v>/.exec(cell)?.[1];
        value = v != null ? (shared[Number(v)] ?? '') : '';
      } else if (type === 'inlineStr') {
        value = decodeXml(/<t[^>]*>([\s\S]*?)<\/t>/.exec(cell)?.[1] ?? '');
      } else {
        value = decodeXml(/<v>([\s\S]*?)<\/v>/.exec(cell)?.[1] ?? '');
      }
      row[idx] = value;
    }
    for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = '';
    grid.push(row);
  }
  return grid;
}

export type { ZipEntry };
