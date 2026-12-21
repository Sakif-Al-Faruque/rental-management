// Works out whether the text read from a document is a Bangladeshi NID card or a passport, and finds the holder's
// name and number. On an NID card only the English lines are used; the parents' names there are in Bangla.

const NID_LENGTHS = [10, 13, 17]; // smart card, old card, old card with the birth year

// The two lines of letters, digits and "<" at the bottom of a passport, as printed for machines
const machineLines = (lines) => lines.map((l) => l.replace(/[«‹]/g, '<').replace(/\s/g, '')).filter((l) => l.length >= 25 && /[<A-Z0-9]{20}/.test(l));

export function documentKind(lines) {
  const text = lines.join('\n');
  if (/pass\s?port/i.test(text) || machineLines(lines).some((l) => /P<[A-Z]{3}[A-Z]+</.test(l))) return 'passport';
  if (/national\s*id\b|\bNID\b|\bID\s*N[O0]\b/i.test(text)) return 'nid';
  return '';
}

// ---- NID card ----
function nidNumbersIn(line) {
  return (line.match(/\d(?:[ -]?\d)*/g) ?? []).map((s) => s.replace(/\D/g, '')).filter((s) => NID_LENGTHS.includes(s.length));
}

function findNid(lines) {
  // Best: a line that says what the number is, or the line below it
  for (let i = 0; i < lines.length; i++) {
    if (!/\b(N?ID|National\s+ID)\b/i.test(lines[i])) continue;
    const found = nidNumbersIn(lines[i])[0] ?? nidNumbersIn(lines[i + 1] ?? '')[0];
    if (found) return found;
  }
  // Otherwise a number of the right length, if there is only one: guessing between two could pick a wrong one
  const all = new Set(lines.flatMap(nidNumbersIn));
  return all.size === 1 ? [...all][0] : '';
}

// The name at the start of a piece of text, without stray characters read from the background
function nameIn(text) {
  const words = text.replace(/^[^A-Za-z]+/, '').split(/\s+/);
  for (const word of [/^[A-Z][A-Z.'-]*$/, /^[A-Z][a-z.'-]*$/]) {
    const end = words.findIndex((w) => !word.test(w));
    const name = (end < 0 ? words : words.slice(0, end)).join(' ').replace(/[-' ]+$/, '');
    if (name.replace(/[^A-Za-z]/g, '').length >= 3) return name.slice(0, 120);
  }
  return '';
}

function findNidName(lines) {
  for (let i = 0; i < lines.length; i++) {
    if (/father|mother|husband|spouse|bangla/i.test(lines[i])) continue;
    const label = /\b(?:name|narne|ame)\b\s*(?:\(\s*english\s*\))?/i.exec(lines[i]);
    if (!label) continue;
    const next = lines[i + 1] ?? '';
    const name = nameIn(lines[i].slice(label.index + label[0].length)) || (/date|birth|\bN?ID\b/i.test(next) ? '' : nameIn(next));
    if (name) return name;
  }
  return '';
}

// ---- Passport ----
// The check digit printed after the number in the machine lines (ICAO 9303)
function checkDigit(value) {
  const values = [...value].map((c) => (c === '<' ? 0 : /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 55));
  return values.reduce((sum, v, i) => sum + v * [7, 3, 1][i % 3], 0) % 10;
}

function findPassport(lines) {
  // Best: the machine line, where the check digit proves that the number was read correctly
  for (const line of machineLines(lines)) {
    const found = /([A-Z0-9]{8}[A-Z0-9<])([0-9OD])([A-Z]{3})[0-9OD]{6}/.exec(line);
    if (!found) continue;
    const check = Number(found[2].replace(/[OD]/, '0'));
    // A zero is easily read as the letter O. Bangladeshi numbers start with one or two letters.
    const options = [found[1], ...[1, 2].map((n) => found[1].slice(0, n) + found[1].slice(n).replace(/[OD]/g, '0'))];
    const right = options.find((o) => /\d{5}/.test(o) && checkDigit(o) === check);
    if (right) return { number: right.replace(/<+$/, ''), checked: true };
  }
  // Otherwise the first number printed in the normal text
  for (let i = 0; i < lines.length; i++) {
    const found = /\b[A-Z]{1,2}\d{7,8}\b/.exec(lines[i]);
    if (found && !/previous/i.test(lines[i] + (lines[i - 1] ?? ''))) return { number: found[0] };
  }
  return { number: '' };
}

function findPassportName(lines) {
  const below = (label) => {
    const i = lines.findIndex((l) => label.test(l));
    return i < 0 ? '' : nameIn(lines[i + 1] ?? '');
  };
  const [given, surname] = [below(/given\s*name/i), below(/surname/i)];
  if (given && surname) return { name: `${given} ${surname}` };
  // "<" is often read as K or L here, so this name only counts when the one above can't be read
  // P<BGDSURNAME<<GIVEN<NAMES<<<<
  for (const line of machineLines(lines)) {
    const found = /P<[A-Z]{3}([A-Z<]+?)<<([A-Z]+(?:<[A-Z]+)*)(?:<<|<?$)/.exec(line);
    if (found) return { name: `${found[2]} ${found[1]}`.replace(/<+/g, ' ').trim(), unsure: true };
  }
  return { name: given || surname, unsure: true };
}

/**
 * kind: what earlier readings of the same document found. A value that was not found is ''.
 * checked: the number is proven right by its check digit. unsure: the name may contain mistakes.
 */
export function parseIdText(text, kind = '') {
  const lines = text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const found = kind || documentKind(lines);
  if (found === 'passport') return { kind: found, ...findPassportName(lines), ...findPassport(lines) };
  if (found === 'nid') return { kind: found, name: findNidName(lines), number: findNid(lines) };
  return { kind: '', name: '', number: '' };
}
