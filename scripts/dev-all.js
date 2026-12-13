import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const tsNodeDevBin = path.resolve(rootDir, 'node_modules', 'ts-node-dev', 'lib', 'bin.js');
const viteBin = path.resolve(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
const venvPython = path.resolve(
  rootDir,
  'ai-service',
  '.venv',
  process.platform === 'win32' ? 'Scripts' : 'bin',
  process.platform === 'win32' ? 'python.exe' : 'python'
);

if (!fs.existsSync(tsNodeDevBin) || !fs.existsSync(viteBin)) {
  console.error('\x1b[31m[error] Node dependencies missing. Run `npm install` first.\x1b[0m');
  process.exit(1);
}

function pipeOutput(child, prefix, colorCode) {
  const prefixStr = `\x1b[${colorCode}m[${prefix}]\x1b[0m `;
  if (child.stdout) {
    readline.createInterface({ input: child.stdout }).on('line', (line) => console.log(`${prefixStr}${line}`));
  }
  if (child.stderr) {
    readline.createInterface({ input: child.stderr }).on('line', (line) => console.error(`${prefixStr}${line}`));
  }
}

console.log('\x1b[32m[dev:all]\x1b[0m Starting Express API, Vite Frontend, and Upasthiti AI FastAPI Service...\n');

const serverProcess = spawn(
  process.execPath,
  [tsNodeDevBin, '--project', 'server/tsconfig.json', '--respawn', '--transpile-only', 'server/src/index.ts'],
  { cwd: rootDir, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] }
);
pipeOutput(serverProcess, 'server', '36');

const clientProcess = spawn(process.execPath, [viteBin], {
  cwd: rootDir,
  env: process.env,
  stdio: ['pipe', 'pipe', 'pipe'],
});
pipeOutput(clientProcess, 'client', '35');

let aiProcess = null;
if (fs.existsSync(venvPython)) {
  aiProcess = spawn(
    venvPython,
    ['-m', 'uvicorn', 'app.main:app', '--app-dir', path.join(rootDir, 'ai-service'), '--host', '127.0.0.1', '--port', '8000'],
    { cwd: path.join(rootDir, 'ai-service'), env: process.env, stdio: ['pipe', 'pipe', 'pipe'] }
  );
  pipeOutput(aiProcess, 'ai-service', '32');
} else {
  console.warn('\x1b[33m[ai-service]\x1b[0m Python venv not found at ai-service/.venv. Running frontend + backend only (see AI_SETUP.md).');
}

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n\x1b[33m[dev:all]\x1b[0m Stopping services (${signal})...`);

  const killChild = (child) => {
    if (!child || !child.pid) return;
    try {
      if (process.platform === 'win32') {
        const taskkillExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
        const killer = spawn(taskkillExe, ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        killer.on('error', () => {
          try {
            child.kill('SIGTERM');
          } catch {
            // ignore
          }
        });
      } else {
        child.kill('SIGTERM');
      }
    } catch {
      // ignore
    }
  };

  killChild(serverProcess);
  killChild(clientProcess);
  killChild(aiProcess);

  setTimeout(() => process.exit(0), 500);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
