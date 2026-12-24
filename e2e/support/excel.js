// Reads the test cases from the Excel workbook (docs/Rent-Management-Test-Cases.xlsx), without extra libraries:
// an .xlsx file is a zip of XML files, and Node can unzip and read those itself.
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

// The files inside a zip, by name. Reads the central directory at the end of the file.
export function unzip(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Not a zip file');
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const files = new Map();
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    files.set(name, method === 8 ? inflateRawSync(data) : data);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const decode = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&amp;/g, '&');

// The text of every <t> in a piece of XML, joined (rich text has several)
const textOf = (xml) => decode([...xml.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));

const colIndex = (ref) => [...ref.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** The rows of a sheet as arrays of strings. Merged cells give their value to every cell they cover. */
export function readSheet(file, sheetName) {
  const zip = unzip(readFileSync(file));
  const text = (name) => zip.get(name)?.toString('utf8') ?? '';
  const shared = [...text('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
  // Which XML file holds the sheet with this name
  const workbook = text('xl/workbook.xml');
  const sheet = [...workbook.matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)].find((m) => decode(m[1]) === sheetName);
  if (!sheet) throw new Error(`The workbook has no sheet named "${sheetName}"`);
  const rels = text('xl/_rels/workbook.xml.rels');
  const target = new RegExp(`Id="${sheet[2]}"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Id="${sheet[2]}"`).exec(rels);
  const path = 'xl/' + (target[1] || target[2]).replace(/^\/?xl\//, '');
  const xml = text(path);

  const rows = [];
  for (const [, rowAttrs, body] of xml.matchAll(/<row([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const at = Number(/r="(\d+)"/.exec(rowAttrs)?.[1] ?? rows.length + 1) - 1; // rows can be left out when empty
    while (rows.length < at) rows.push([]);
    const row = [];
    for (const [, attrs, inner] of (body ?? '').matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /r="([A-Z]+\d+)"/.exec(attrs)[1];
      const type = /t="(\w+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(inner ?? '')?.[1];
      let value = '';
      if (type === 's') value = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') value = textOf(inner ?? '');
      else if (v !== undefined) value = decode(v);
      row[colIndex(ref)] = value;
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  // Merged ranges, such as the Test Scenario column: copy the top-left value down
  for (const [, from, to] of xml.matchAll(/<mergeCell ref="([A-Z]+\d+):([A-Z]+\d+)"/g)) {
    const c1 = colIndex(from), r1 = Number(from.replace(/\D/g, '')) - 1;
    const c2 = colIndex(to), r2 = Number(to.replace(/\D/g, '')) - 1;
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (rows[r]) rows[r][c] = rows[r1][c1];
  }
  return rows;
}

/** The sheet as objects, with the first row's headers as keys */
export function readTable(file, sheetName) {
  const [header, ...rows] = readSheet(file, sheetName);
  return rows.filter((r) => r.some(Boolean)).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}
