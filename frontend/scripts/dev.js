// scripts/dev.js
// Starts Vite (:5174), Face Login server (:5005), and HRMS Dashboards backend (:5006) if not already running.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const faceServerRoot = path.resolve(rootDir, '../server');
const faceServerEntry = path.join(faceServerRoot, 'backend', 'src', 'server.js');
const hrmsBackendRoot = path.resolve(rootDir, '../backend');
const hrmsBackendEntry = path.join(hrmsBackendRoot, 'src', 'server.js');
const viteEntry = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');

function isPortListening(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    const done = (result) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(700);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

let faceServerProc = null;
let hrmsBackendProc = null;
let frontendProc = null;

async function startServiceIfNeeded(port, entryPath, cwd, relEntry, label) {
  const alreadyUp = await isPortListening(port);
  if (alreadyUp) {
    console.log(`${label} already running on http://127.0.0.1:${port}`);
    return null;
  }
  if (!fs.existsSync(entryPath)) {
    console.warn(`[warn] ${label} entry not found at ${entryPath}.`);
    return null;
  }
  console.log(`Starting ${label} on http://127.0.0.1:${port}...`);
  const proc = spawn(process.execPath, [relEntry], {
    cwd,
    stdio: 'inherit',
    env: { ...process.env }
  });
  proc.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`${label} exited with code ${code}`);
    }
  });
  return proc;
}

async function main() {
  faceServerProc = await startServiceIfNeeded(
    5005,
    faceServerEntry,
    faceServerRoot,
    'backend/src/server.js',
    'Face Login Server (server/)'
  );
  hrmsBackendProc = await startServiceIfNeeded(
    5006,
    hrmsBackendEntry,
    hrmsBackendRoot,
    'src/server.js',
    'HRMS Dashboards Backend (backend/)'
  );

  frontendProc = spawn(process.execPath, [viteEntry], {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env }
  });

  frontendProc.on('exit', (code) => {
    if (faceServerProc && !faceServerProc.killed) faceServerProc.kill('SIGTERM');
    if (hrmsBackendProc && !hrmsBackendProc.killed) hrmsBackendProc.kill('SIGTERM');
    process.exit(code ?? 0);
  });
}

function shutdown(signal) {
  if (frontendProc && !frontendProc.killed) frontendProc.kill(signal);
  if (faceServerProc && !faceServerProc.killed) faceServerProc.kill(signal);
  if (hrmsBackendProc && !hrmsBackendProc.killed) hrmsBackendProc.kill(signal);
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

main().catch((err) => {
  console.error('Failed to start dev environment:', err);
  process.exit(1);
});
