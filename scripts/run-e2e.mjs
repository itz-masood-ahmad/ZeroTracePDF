import { spawn } from 'node:child_process';
import path from 'node:path';
import { startSubpathServer } from './subpath-server.mjs';

const { url, close } = await startSubpathServer();
console.log(`Serving subpath dist at ${url}`);

const playwrightCli = path.resolve('node_modules', '@playwright', 'test', 'cli.js');

try {
  const exitCode = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [playwrightCli, 'test', ...process.argv.slice(2)], {
      stdio: 'inherit',
      env: {
        ...process.env,
        ZEROTRACEPDF_E2E_URL: url,
      },
    });
    child.on('error', reject);
    child.on('exit', (code) => resolve(code ?? 1));
  });
  process.exitCode = Number(exitCode);
} finally {
  close();
}
