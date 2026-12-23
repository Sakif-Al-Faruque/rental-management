import { Router } from 'express';
import { getStore } from '../store/index.js';
import { HttpError, parseId, parseTenant } from '../validate.js';
import { FILE_KINDS } from '../store/naming.js';
import { logReads } from '../reads.js';

const router = Router();
const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

// Current and past tenants. They are added and archived through their property (see properties.js).
// The Tenants page is for the admin only
router.get('/', handle(async (req, res) => {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Only the admin can see the tenants list');
  const rows = await getStore().listTenants(req.user);
  await logReads(req.user, 'tenant', rows);
  res.json(rows);
}));

router.put('/:id', handle(async (req, res) => {
  const { id, ...values } = parseTenant(req.body ?? {});
  const row = await getStore().updateTenant(parseId(req.params.id), values, req.user);
  if (!row) throw new HttpError(404, 'Tenant not found');
  res.json(row);
}));

// The picture of the tenant's NID card or passport, or the rental deed (a PDF)
router.get('/:id/files/:kind', handle(async (req, res) => {
  const { id, kind } = req.params;
  const file = FILE_KINDS.includes(kind) && (await getStore().getTenantFile(parseId(id), kind, req.user));
  if (!file) throw new HttpError(404, 'File not found');
  await logReads(req.user, 'tenant', [file.tenant]);
  // Shown in the browser; saving it uses the stored file name
  res.attachment(file.file_name);
  res.set({ 'Content-Disposition': res.get('Content-Disposition').replace('attachment', 'inline'), 'X-Content-Type-Options': 'nosniff' });
  res.send(file.data);
}));

export default router;
