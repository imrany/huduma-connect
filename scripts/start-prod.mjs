import {spawn, spawnSync} from 'child_process';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const RESTART_EXIT_CODE = 75;

const envPath = path.join(rootDir, '.env');
const envExamplePath = path.join(rootDir, '.env.example');
if (!fs.existsSync(envPath) && fs.existsSync(envExamplePath)) {
  fs.copyFileSync(envExamplePath, envPath);
  console.log('Created .env from .env.example');
}

function ensureBuiltDist() {
  const distIndexPath = path.join(rootDir, 'dist', 'index.html');
  if (fs.existsSync(distIndexPath)) {
    return;
  }
  console.log('Building frontend production bundle...');
  const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteBin)) {
    console.error('Dependencies are not installed. Run "npm install" first.');
    process.exit(1);
  }
  const buildResult = spawnSync(process.execPath, [viteBin, 'build'], {
    cwd: rootDir,
    stdio: 'inherit',
  });
  if (buildResult.status !== 0) {
    process.exit(buildResult.status ?? 1);
  }
}

function resolveBackendTarget() {
  const requested = (process.env.HUDUMA_BACKEND || 'auto').trim().toLowerCase();
  const exeSuffix = process.platform === 'win32' ? '.exe' : '';
  const rustBin = path.join(rootDir, 'rust', 'target', 'release', `huduma-hub${exeSuffix}`);
  if (requested === 'rust') {
    if (!fs.existsSync(rustBin)) {
      console.error(
        `HUDUMA_BACKEND=rust requested, but compiled binary was not found at ${rustBin}. Build dist + Rust first (npm run build && npm run build:rust).`,
      );
      process.exit(1);
    }
    return {kind: 'rust', command: rustBin, args: []};
  }
  if (requested === 'auto' && fs.existsSync(rustBin)) {
    return {kind: 'rust', command: rustBin, args: []};
  }
  return {kind: 'node', command: process.execPath, args: [path.join(rootDir, 'server.ts')]};
}

let activeChild = null;
let shuttingDown = false;

const forwardSignal = (signal) => {
  shuttingDown = true;
  if (activeChild && !activeChild.killed) {
    activeChild.kill(signal);
  }
};

process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));

function startSupervisedServer() {
  ensureBuiltDist();
  const target = resolveBackendTarget();
  console.log(`Starting Huduma Hub (${target.kind} backend)...`);

  const child = spawn(target.command, target.args, {
    cwd: rootDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HUDUMA_SUPERVISED: '1',
    },
  });
  activeChild = child;

  child.on('exit', (code, signal) => {
    activeChild = null;
    if (!shuttingDown && code === RESTART_EXIT_CODE) {
      console.log('Huduma Hub updated cleanly — restarting service...');
      setTimeout(startSupervisedServer, 250);
      return;
    }
    if (signal) {
      process.kill(process.pid, signal);
    } else {
      process.exit(code ?? 0);
    }
  });
}

startSupervisedServer();
