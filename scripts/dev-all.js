import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// Normalize Windows PATH / ComSpec so child processes launch cleanly
if (process.platform === 'win32') {
  const sysRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  const sys32 = path.join(sysRoot, 'System32');
  const winPsh = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0');
  const currentPath = process.env.PATH || '';
  const lower = currentPath.split(';').map((p) => p.trim().toLowerCase());
  const missing = [sys32, sysRoot, winPsh].filter((p) => fs.existsSync(p) && !lower.includes(p.toLowerCase()));
  if (missing.length > 0) process.env.PATH = `${missing.join(';')};${currentPath}`;
  if (!process.env.ComSpec || !fs.existsSync(process.env.ComSpec)) {
    const cmdExe = path.join(sys32, 'cmd.exe');
    if (fs.existsSync(cmdExe)) process.env.ComSpec = cmdExe;
  }
}

function readEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (k) result[k] = v;
  }
  return result;
}

const serverEnv = readEnvFile(path.join(rootDir, 'server', '.env'));
const aiEnv = readEnvFile(path.join(rootDir, 'ai-service', '.env'));

const HOST = process.env.DEV_HOST || '127.0.0.1';
const FRONTEND_PORT = Number(process.env.VITE_PORT) || 5173;
const BACKEND_PORT = Number(process.env.PORT || serverEnv.PORT) || 5000;
const AI_PORT = Number(process.env.AI_SERVICE_PORT || aiEnv.AI_SERVICE_PORT) || 8000;

const FRONTEND_URL = `http://${HOST}:${FRONTEND_PORT}`;
const BACKEND_URL = `http://${HOST}:${BACKEND_PORT}`;
const AI_URL = `http://${HOST}:${AI_PORT}`;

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

function probeBind(port, host) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', (err) => {
      resolve(err.code === 'EADDRINUSE' || err.code === 'EACCES');
    });
    probe.once('listening', () => {
      probe.close(() => resolve(false));
    });
    probe.listen(port, host);
  });
}

function probeConnect(port, host) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ port, host });
    const done = (inUse) => {
      sock.removeAllListeners();
      sock.destroy();
      resolve(inUse);
    };
    sock.setTimeout(350);
    sock.once('connect', () => done(true));
    sock.once('timeout', () => done(false));
    sock.once('error', () => done(false));
  });
}

async function isPortOccupied(port, host = '127.0.0.1') {
  // Run connect checks BEFORE temporary probeBind so probeConnect never connects to our own probe socket.
  const hostsToConnect = host === '127.0.0.1' || host === 'localhost' ? [host, '::1'] : [host];
  const connected = await Promise.all(hostsToConnect.map((h) => probeConnect(port, h)));
  if (connected.some(Boolean)) return true;
  return probeBind(port, host);
}

async function waitForHttp(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (res.status < 500) {
        const text = await res.text();
        try {
          return { ok: true, status: res.status, body: JSON.parse(text) };
        } catch {
          return { ok: true, status: res.status, body: text };
        }
      }
    } catch {
      // still booting
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  return { ok: false };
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

const childProcesses = [];
let shuttingDown = false;

function shutdown(signal, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n\x1b[33m[dev:all]\x1b[0m Stopping services (${signal})...`);

  for (const child of childProcesses) {
    if (!child || !child.pid) continue;
    try {
      if (process.platform === 'win32') {
        const taskkillExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
        spawn(taskkillExe, ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }).on('error', () => {
          try { child.kill('SIGTERM'); } catch {}
        });
      } else {
        child.kill('SIGTERM');
      }
    } catch {
      // ignore
    }
  }
  setTimeout(() => process.exit(exitCode), 500);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

async function main() {
  console.log('\x1b[32m[dev:all]\x1b[0m Checking development ports & environment configuration...\n');

  const [frontBusy, backBusy, aiBusy] = await Promise.all([
    isPortOccupied(FRONTEND_PORT, HOST),
    isPortOccupied(BACKEND_PORT, HOST),
    isPortOccupied(AI_PORT, HOST),
  ]);

  if (backBusy) {
    console.error(
      `\x1b[31m[error] Express backend port ${BACKEND_PORT} (${HOST}) is already in use.\x1b[0m\n` +
      `Stop the conflicting process or override PORT before running \`npm run dev:all\`.`
    );
    process.exit(1);
  }
  if (frontBusy) {
    console.error(
      `\x1b[31m[error] Vite frontend port ${FRONTEND_PORT} (${HOST}) is already in use.\x1b[0m\n` +
      `Stop the conflicting process or set VITE_PORT to an available port.`
    );
    process.exit(1);
  }

  const sharedAiSecret =
    process.env.AI_SERVICE_SECRET ||
    serverEnv.AI_SERVICE_SECRET ||
    aiEnv.AI_SERVICE_SECRET ||
    'upasthiti_local_internal_secret_change_me';

  const backendEnv = {
    ...process.env,
    PORT: String(BACKEND_PORT),
    AI_SERVICE_URL: AI_URL,
    AI_SERVICE_SECRET: sharedAiSecret,
  };

  const frontendEnv = {
    ...process.env,
    VITE_HOST: HOST,
    VITE_PORT: String(FRONTEND_PORT),
    VITE_PROXY_TARGET: BACKEND_URL,
  };

  // 1. Start Express Backend
  const serverProcess = spawn(
    process.execPath,
    [
      tsNodeDevBin,
      '--project',
      'server/tsconfig.json',
      '--respawn',
      '--transpile-only',
      '--ignore-watch',
      'ai-service',
      '--ignore-watch',
      'data',
      '--ignore-watch',
      'data-synthetic',
      '--ignore-watch',
      'src',
      '--ignore-watch',
      'tests',
      '--ignore-watch',
      'dist',
      'server/src/index.ts',
    ],
    { cwd: rootDir, env: backendEnv, stdio: ['pipe', 'pipe', 'pipe'] }
  );
  childProcesses.push(serverProcess);
  pipeOutput(serverProcess, 'server', '36');
  serverProcess.on('error', (err) => {
    console.error('\x1b[31m[server] Failed to launch Express backend:\x1b[0m', err.message);
    shutdown('server-error', 1);
  });

  // 2. Start Vite Frontend
  const clientProcess = spawn(
    process.execPath,
    [viteBin, '--host', HOST, '--port', String(FRONTEND_PORT), '--strictPort'],
    { cwd: rootDir, env: frontendEnv, stdio: ['pipe', 'pipe', 'pipe'] }
  );
  childProcesses.push(clientProcess);
  pipeOutput(clientProcess, 'client', '35');
  clientProcess.on('error', (err) => {
    console.error('\x1b[31m[client] Failed to launch Vite frontend:\x1b[0m', err.message);
    shutdown('client-error', 1);
  });

  // 3. Start Python FastAPI AI Service (non-fatal if unavailable)
  let aiStatusNote = 'Not started';
  let aiSpawned = false;
  if (aiBusy) {
    aiStatusNote = `Port ${AI_PORT} occupied — checking existing instance`;
  } else if (!fs.existsSync(venvPython)) {
    aiStatusNote = 'Disabled (missing ai-service/.venv — academic portal unaffected)';
    console.warn('\x1b[33m[ai-service]\x1b[0m Virtual environment not found at ai-service/.venv. Core academic modules remain active.');
  } else {
    const aiChildEnv = {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
      AI_SERVICE_SECRET: sharedAiSecret,
    };
    const aiProcess = spawn(
      venvPython,
      ['-m', 'uvicorn', 'app.main:app', '--app-dir', path.join(rootDir, 'ai-service'), '--host', HOST, '--port', String(AI_PORT)],
      { cwd: path.join(rootDir, 'ai-service'), env: aiChildEnv, stdio: ['pipe', 'pipe', 'pipe'] }
    );
    aiSpawned = true;
    childProcesses.push(aiProcess);
    pipeOutput(aiProcess, 'ai-service', '32');
    aiProcess.on('error', (err) => {
      console.warn('\x1b[33m[ai-service] Could not start FastAPI AI service:\x1b[0m', err.message);
    });
  }

  // Verify Readiness Before Reporting Summary
  const [backReady, frontReady, aiReady] = await Promise.all([
    waitForHttp(`${BACKEND_URL}/api/health`, 30000),
    waitForHttp(`${FRONTEND_URL}/`, 25000),
    aiSpawned || aiBusy ? waitForHttp(`${AI_URL}/health`, 20000) : Promise.resolve({ ok: false }),
  ]);

  const storageInfo = backReady.ok && backReady.body && typeof backReady.body === 'object'
    ? `${backReady.body.storage || 'json'}${backReady.body.database?.connected ? ' + PostgreSQL' : ''}`
    : 'Unknown';

  console.log('\n============================================================');
  console.log(' UPASTHITI 3.0 — DEVELOPMENT STARTUP SUMMARY');
  console.log('============================================================');
  console.log(` Frontend status     : ${frontReady.ok ? 'READY' : 'FAILED'}`);
  console.log(` Backend status      : ${backReady.ok ? 'READY' : 'FAILED'}`);
  console.log(` AI service status   : ${aiReady.ok ? 'READY' : aiStatusNote}`);
  console.log(` Storage status      : ${storageInfo}`);
  console.log(` Actual frontend URL : ${FRONTEND_URL}`);
  console.log(` Actual backend URL  : ${BACKEND_URL}/api`);
  console.log(` Actual AI page URL  : ${FRONTEND_URL}/ai`);
  console.log('============================================================\n');

  if (!backReady.ok || !frontReady.ok) {
    console.error('\x1b[31m[dev:all] Required core service (Frontend or Backend) failed readiness verification.\x1b[0m');
    shutdown('readiness-failed', 1);
  }
}

void main();
