import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = path.join(root, 'tools', 'research-disabled.mjs');

async function unusedPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const port = address.port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function waitForHealth(port, child) {
  const deadline = Date.now() + 5000;
  let lastError = 'no response';
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`disabled research adapter exited early: ${child.exitCode ?? child.signalCode}`);
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`, {
        signal: AbortSignal.timeout(300),
      });
      if (response.ok) return response;
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  throw new Error(`disabled research adapter did not become ready: ${lastError}`);
}

test('disabled research adapter stays healthy but reports research routes as unavailable', async () => {
  const port = await unusedPort();
  const child = spawn(process.execPath, [entry], {
    cwd: root,
    env: {
      ...process.env,
      RESEARCH_HOST: '127.0.0.1',
      RESEARCH_PORT: String(port),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { logs += chunk; });
  child.stderr.setEncoding('utf8').on('data', chunk => { logs += chunk; });
  try {
    const healthResponse = await waitForHealth(port, child);
    const health = await healthResponse.json();
    assert.deepEqual(health, {
      ok: true,
      ready: true,
      enabled: false,
      mode: 'disabled',
      reason: 'termux-mobile-profile',
    });

    const researchResponse = await fetch(`http://127.0.0.1:${port}/api/research/status`);
    assert.equal(researchResponse.status, 503);
    const body = await researchResponse.json();
    assert.equal(body.ok, false);
    assert.equal(body.enabled, false);
    assert.equal(body.error, 'research-bridge-disabled');
    assert.match(body.message, /organism runtime and UI remain available/);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      await new Promise(resolve => {
        child.once('exit', resolve);
        setTimeout(() => {
          if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
        }, 1000).unref();
      });
    }
  }
});
