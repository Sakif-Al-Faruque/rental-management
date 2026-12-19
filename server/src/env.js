// Loads settings from server/.env (or .env in the project root). Must be imported before anything that
// reads process.env. Real environment variables, such as those set in Hostinger, always win over the files.
import { join } from 'node:path';
import dotenv from 'dotenv';

const root = join(import.meta.dirname, '..', '..');
dotenv.config({ path: [join(root, 'server', '.env'), join(root, '.env')], quiet: true });

export const isProduction = process.env.NODE_ENV === 'production';
