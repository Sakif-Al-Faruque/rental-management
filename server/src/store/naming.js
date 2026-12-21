// How property IDs and the files of tenants are named. Used by both stores.
import { randomInt } from 'node:crypto';
import { HttpError } from '../validate.js';

/**
 * The property ID: 2 letters of the location, the day it was added (in Bangladesh), 2 letters of the name and
 * 4 random digits, such as DH20261220AP4821. It is made once and stays the same when the property is edited.
 */
export function makeCode({ location, name }, added) {
  const two = (s) => s.normalize('NFKD').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase().padEnd(2, 'X');
  const day = new Date(added.getTime() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10).replaceAll('-', '');
  return `${two(location)}${day}${two(name)}${String(randomInt(10000)).padStart(4, '0')}`;
}

export const memoFileName = (expenseId) => `cash-memo-${expenseId}.pdf`;

// What can be stored for a tenant: pictures of the NID card and passport, and the rental agreement deed
export const FILE_KINDS = ['nid', 'passport', 'deed'];

/**
 * <tenant name>-<NID or passport number>-<property ID>.jpg, or <tenant name>-deed-<property ID>.pdf.
 * Returns '' when the number is missing.
 */
export function tenantFileName(tenant, kind, code) {
  const middle = kind === 'deed' ? 'deed' : tenant[kind];
  if (!middle) return '';
  if (!code) throw new HttpError(400, 'This property has no ID yet. Edit the property and choose its location first, then upload the document.');
  // eslint-disable-next-line no-control-regex
  return `${tenant.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim()}-${middle}-${code}.${kind === 'deed' ? 'pdf' : 'jpg'}`;
}
