import {spawn, spawnSync} from 'child_process';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const envPath = path.join(rootDir, '.env');
const envExamplePath = path.join(rootDir, '.env.example');
if (!fs.existsSync(envPath) && fs.existsSync(envExamplePath)) {
  fs.copyFileSync(envExamplePath, envPath);
  console.log('Created .env from .env.example');
}

function getNodeServerArgs() {
  const [majorStr, minorStr] = process.versions.node.split('.');
  const major = Number(majorStr);
  const minor = Number(minorStr);
  if (major < 22 || (major === 22 && minor < 6)) {
    console.error(
      `Node.js 22.18+ is required to run Huduma Hub (found v${process.versions.node}).`,
    );
    process.exit(1);
  }
  const serverEntry = path.join(rootDir, 'server.ts');
  if (major === 22 && minor < 18) {
    return ['--experimental-strip-types', serverEntry];
  }
  return [serverEntry];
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

let activeChild = null;

const forwardSignal = (signal) => {
  if (activeChild && !activeChild.killed) {
    activeChild.kill(signal);
  }
};

process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));

function startNodeServer() {
  ensureBuiltDist();
  const nodeArgs = getNodeServerArgs();
  console.log('Starting Huduma Hub (Node.js server)...');

  const child = spawn(process.execPath, nodeArgs, {
    cwd: rootDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'production',
    },
  });
  activeChild = child;

  child.on('exit', (code, signal) => {
    activeChild = null;
    if (signal) {
      process.kill(process.pid, signal);
    } else {
      process.exit(code ?? 0);
    }
  });
}

startNodeServer();
