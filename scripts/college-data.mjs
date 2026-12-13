import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const venvPy = path.join(root, 'ai-service', '.venv', 'Scripts', 'python.exe');
const pyExe = fs.existsSync(venvPy) ? venvPy : 'python';

const [, , action = 'generate', ...restArgs] = process.argv;

function runPy(scriptPath, args) {
  const res = spawnSync(pyExe, [scriptPath, ...args], {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
  if (res.error) {
    console.error('Failed to invoke Python script:', res.error.message);
    process.exit(1);
  }
  process.exit(res.status ?? 0);
}

const dataDir = path.join(root, 'server', 'data-synthetic');

if (action === 'generate') {
  runPy(path.join(root, 'scripts', 'generate_college_data.py'), restArgs);
} else if (action === 'validate') {
  runPy(path.join(root, 'scripts', 'validate_college_data.py'), ['--data-dir', dataDir, ...restArgs]);
} else if (action === 'stats') {
  const metaPath = path.join(dataDir, 'dataset-meta.json');
  if (!fs.existsSync(metaPath)) {
    console.error('Synthetic dataset has not been generated yet. Run: npm run data:generate');
    process.exit(1);
  }
  console.log(fs.readFileSync(metaPath, 'utf8'));
} else if (action === 'seed') {
  // Runs full generate + validate in isolated server/data-synthetic (never touches server/data)
  const gen = spawnSync(pyExe, [path.join(root, 'scripts', 'generate_college_data.py'), ...restArgs], {
    cwd: root,
    stdio: 'inherit',
  });
  if (gen.status !== 0) process.exit(gen.status ?? 1);
  runPy(path.join(root, 'scripts', 'validate_college_data.py'), ['--data-dir', dataDir]);
} else {
  console.error(`Unknown data action: ${action}`);
  process.exit(1);
}
