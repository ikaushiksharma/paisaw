import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

/**
 * Starts the built app, and Chrome or the browser at BROWSER_PATH. The tests make up every API answer
 * themselves, so it needs no database or login. Each test file has its own port, as they run together.
 */
export async function startApp(port: number) {
  const site = `http://localhost:${port}`;
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', `${port}`]);
  try {
    for (let tries = 0; !(await fetch(`${site}/app`).catch(() => null))?.ok; tries += 1) {
      assert.ok(tries < 100, 'The app didn’t start. Run npm run build first.');
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const { BROWSER_PATH: executablePath } = process.env;
    const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
    const stop = async () => {
      await browser.close();
      server.kill();
    };
    return { site, browser, stop };
  } catch (error) {
    server.kill();
    throw error;
  }
}
