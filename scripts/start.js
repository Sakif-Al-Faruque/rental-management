// Starts the app in one of two modes:
//
//   npm start               Local development. Creates server/.env, installs what is missing, then runs
//                           the API (auto-restart) and the React dev server together.
//   node scripts/start.js   Live (Hostinger's entry file). Runs one Express server that serves both the
//                           API and the built React app. Run `npm run build` first.
//
// Hostinger loads this file with require(), which fails on top-level await. Don't use it here or in server/src.
//
// Only Node's own modules are imported here, because in development nothing may be installed yet.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, copyFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const development = process.argv.includes('dev') && process.env.NODE_ENV !== 'production';

if (development) {
  startDevelopment();
} else {
  process.env.NODE_ENV = 'production';
  import('../server/src/index.js').catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

function needsInstall(dir) {
  // npm writes this file at the end of every install
  const marker = join(dir, 'node_modules', '.package-lock.json');
  return !existsSync(marker) || statSync(join(dir, 'package.json')).mtimeMs > statSync(marker).mtimeMs;
}

function startDevelopment() {
  const envFile = join(root, 'server', '.env');
  if (!existsSync(envFile)) {
    copyFileSync(join(root, 'server', '.env.example'), envFile);
    console.log('[setup] Created server/.env from .env.example: edit it to set your database credentials.');
  }

  for (const [name, dir] of [['server', root], ['client', join(root, 'client')]]) {
    if (!needsInstall(dir)) continue;
    console.log(`[setup] Installing ${name} dependencies...`);
    // Run through the shell so npm resolves on every platform
    const r = spawnSync('npm install --no-audit --no-fund', { cwd: dir, stdio: 'inherit', shell: true });
    if (r.status !== 0) {
      console.error(`[setup] npm install failed for the ${name}`);
      process.exit(r.status ?? 1);
    }
  }

  const children = [];
  let stopping = false;
  const shutdown = (code) => {
    if (stopping) return;
    stopping = true;
    for (const c of children) {
      if (c.exitCode !== null) continue;
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
      else c.kill('SIGTERM');
    }
    process.exit(code);
  };

  const run = (name, color, child) => {
    const prefix = `\x1b[${color}m[${name}]\x1b[0m `;
    const pipe = (stream, out) => {
      let buf = '';
      stream.on('data', (d) => {
        buf += d.toString();
        const lines = buf.split(/\r?\n/);
        buf = lines.pop();
        for (const line of lines) out.write(prefix + line + '\n');
      });
    };
    pipe(child.stdout, process.stdout);
    pipe(child.stderr, process.stderr);
    child.on('exit', (code) => {
      console.log(`${prefix}exited with code ${code}`);
      shutdown(code ?? 0);
    });
    children.push(child);
  };

  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  const serverArgs = ['--watch-path=server/src', '--watch-path=server/.env', 'server/src/index.js'];
  run('server', 36, spawn(process.execPath, serverArgs, { cwd: root }));
  run('client', 35, spawn('npm run dev', { cwd: join(root, 'client'), shell: true }));
  console.log('\n  App:  http://localhost:5173\n  API:  http://localhost:5000/api\n');
}
