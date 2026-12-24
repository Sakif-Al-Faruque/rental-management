// A Playwright reporter that writes the outcome of the run into a copy of the test case workbook:
//   e2e/results/Rent-Management-Test-Results.xlsx
// For every test case the run had, it fills in Actual Outcome and Status (Pass, Fail, Not run).
// The Summary sheet counts them when the file is opened in Excel.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';
import { TEST_CASE_FILE } from './env.js';
import { readSheet, unzip } from './excel.js';

const OUT = new URL('../results/Rent-Management-Test-Results.xlsx', import.meta.url);

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
// eslint-disable-next-line no-control-regex
const plain = (s) => String(s ?? '').replace(/\u001b\[[0-9;]*m/g, '');

/** A zip file of these entries ({ name: Buffer }), compressed */
function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const nameBytes = Buffer.from(name, 'utf8');
    const packed = deflateRawSync(data);
    const crc = crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6); // UTF-8 names
    head.writeUInt16LE(8, 8); // deflate
    head.writeUInt16LE(0, 10);
    head.writeUInt16LE(0x21, 12); // 1980-01-01
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(packed.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(nameBytes.length, 26);
    head.writeUInt16LE(0, 28);
    locals.push(head, nameBytes, packed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

/** Puts text into cell `ref` of a sheet's XML, keeping the cell's style */
function setCell(sheetXml, ref, text) {
  const row = ref.replace(/^[A-Z]+/, '');
  const cell = (style) => `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${xml(text)}</t></is></c>`;
  const existing = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
  if (existing.test(sheetXml)) {
    return sheetXml.replace(existing, (_, attrs) => cell(/ s="\d+"/.exec(attrs)?.[0] ?? ''));
  }
  // No such cell yet: add it at the end of its row (G and H come before I, which always has text)
  return sheetXml.replace(new RegExp(`(<row r="${row}"[^>]*>)([\\s\\S]*?)(<c r="I${row}"|</row>)`), (_, open, cells, next) => `${open}${cells}${cell('')}${next}`);
}

export default class ExcelReport {
  constructor() {
    this.results = new Map(); // TC ID -> { status, actual }
  }

  onBegin(config, suite) {
    const ids = new Set(suite.allTests().map((t) => /^TC-\d+/.exec(t.title)?.[0]).filter(Boolean));
    const all = readSheet(TEST_CASE_FILE, 'Test Cases').slice(1).map((r) => r[0]).filter(Boolean);
    const missing = all.filter((id) => !ids.has(id));
    if (missing.length && suite.allTests().length > all.length / 2) console.log(`\nNot automated in this run: ${missing.join(', ')}`);
  }

  onTestEnd(test, result) {
    const id = /^TC-\d+/.exec(test.title)?.[0];
    if (!id) return;
    const when = new Date(result.startTime).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    const seconds = (result.duration / 1000).toFixed(1);
    let status;
    let actual;
    if (result.status === 'passed') {
      status = 'Pass';
      actual = `As expected (automated run, ${when}, ${seconds} s)`;
    } else if (result.status === 'skipped') {
      status = 'Not run';
      actual = `Skipped: ${test.annotations.find((a) => a.type === 'skip')?.description ?? 'not run'}`;
    } else {
      status = 'Fail';
      const message = plain(result.error?.message ?? result.status).split('\n').filter((l) => l.trim()).slice(0, 4).join(' | ');
      actual = `${result.status === 'timedOut' ? 'Timed out' : 'Failed'} (${when}): ${message}`.slice(0, 600);
    }
    this.results.set(id, { status, actual });
  }

  onEnd() {
    if (!this.results.size) return;
    const files = unzip(readFileSync(TEST_CASE_FILE));
    const workbook = files.get('xl/workbook.xml').toString('utf8');
    const rels = files.get('xl/_rels/workbook.xml.rels').toString('utf8');
    const rid = /<sheet [^>]*name="Test Cases"[^>]*r:id="([^"]+)"/.exec(workbook)[1];
    const target = new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Id="${rid}"`).exec(rels);
    const path = 'xl/' + (target[1] || target[2]).replace(/^\/?xl\//, '');

    const rows = readSheet(TEST_CASE_FILE, 'Test Cases');
    let sheet = files.get(path).toString('utf8');
    rows.forEach((r, i) => {
      const result = this.results.get(r[0]);
      if (!result) return;
      sheet = setCell(sheet, `G${i + 1}`, result.actual);
      sheet = setCell(sheet, `H${i + 1}`, result.status);
    });
    files.set(path, Buffer.from(sheet, 'utf8'));
    // Excel works out the Summary counts again when it opens the file
    const calc = workbook.includes('<calcPr') ? workbook.replace(/<calcPr([^>]*?)\/>/, (m, a) => (a.includes('fullCalcOnLoad') ? m : `<calcPr${a} fullCalcOnLoad="1"/>`)) : workbook.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>');
    files.set('xl/workbook.xml', Buffer.from(calc, 'utf8'));
    files.delete('xl/calcChain.xml'); // its cached order would be out of date
    const types = files.get('[Content_Types].xml').toString('utf8').replace(/<Override PartName="\/xl\/calcChain.xml"[^>]*\/>/, '');
    files.set('[Content_Types].xml', Buffer.from(types, 'utf8'));
    const workbookRels = rels.replace(/<Relationship [^>]*Target="calcChain.xml"[^>]*\/>/, '');
    files.set('xl/_rels/workbook.xml.rels', Buffer.from(workbookRels, 'utf8'));

    mkdirSync(new URL('.', OUT), { recursive: true });
    try {
      writeFileSync(OUT, zip([...files]));
    } catch (err) {
      console.log(`\nThe results workbook could not be written (is it open in Excel? Close it and run again): ${err.message}`);
      return;
    }
    const counts = { Pass: 0, Fail: 0, 'Not run': 0 };
    for (const { status } of this.results.values()) counts[status]++;
    console.log(`\nTest cases: ${counts.Pass} pass, ${counts.Fail} fail, ${counts['Not run']} not run. Results written to e2e/results/Rent-Management-Test-Results.xlsx`);
  }

  printsToStdio() {
    return false;
  }
}
