// lib/status-screenshot.ts
import { existsSync } from 'node:fs';

import { runHeavyJob } from './heavy-job';
import type { FetchedApplicationPage } from './status-checker';

const ORIGIN = 'https://oldmy.gov.uz:4433';

// ponytail: no bundled-Chromium dependency — reuse whatever browser is
// already installed. Add more candidate paths if this ever runs on a
// machine without Chrome or Edge.
// Edge is last on purpose: on this PC it exits immediately (code 0) when
// launched headless, while Chrome and Yandex Browser (Chromium) work.
// SCREENSHOT_BROWSER in .env.local overrides the search.
function browserCandidates(): string[] {
  if (process.platform !== 'win32') {
    return [
      process.env.SCREENSHOT_BROWSER?.trim() ?? '',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
    ].filter(Boolean);
  }
  const localAppData = process.env.LOCALAPPDATA ?? '';
  return [
    process.env.SCREENSHOT_BROWSER?.trim() ?? '',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    localAppData && `${localAppData}\\Google\\Chrome\\Application\\chrome.exe`,
    localAppData && `${localAppData}\\Yandex\\YandexBrowser\\Application\\browser.exe`,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
}

function findBrowserExecutable(): string | null {
  return browserCandidates().find((candidate) => existsSync(candidate)) ?? null;
}

/**
 * Renders the my.gov.uz status result page (the same HTML fetchApplicationHtml
 * returns) as a full-page PNG via an already-installed Chrome/Edge. Unlike the
 * official "Скачать в формате PDF" download (see status-checker.ts), this is a
 * real browser render, so Cyrillic comes through correctly — and it captures
 * the whole page (payments, ЭЦП, form details), not just the tracked fields.
 * The verification password is redacted before rendering, since a screenshot
 * has no reveal-toggle protection like the app's own UI does. Returns null
 * (not throw) when no supported browser is installed — best-effort enrichment.
 */
export async function captureApplicationStatusScreenshot(
  page: FetchedApplicationPage,
  verificationPassword: string
): Promise<Buffer | null> {
  const executablePath = findBrowserExecutable();
  if (!executablePath) return null;

  const redactedHtml = verificationPassword
    ? page.html.replaceAll(verificationPassword, '••••••')
    : page.html;
  const patched = redactedHtml.includes('<head>')
    ? redactedHtml.replace('<head>', `<head><base href="${ORIGIN}/">`)
    : `<base href="${ORIGIN}/">${redactedHtml}`;

  return runHeavyJob(() => render(executablePath, patched));
}

async function render(executablePath: string, html: string): Promise<Buffer | null> {
  let tab: Awaited<ReturnType<Browser['newPage']>> | null = null;
  try {
    const browser = await getBrowser(executablePath);
    tab = await browser.newPage();
    await tab.setViewport({ width: 1000, height: 800 });
    await tab.setContent(html, { waitUntil: 'load', timeout: 20000 });
    const buffer = await tab.screenshot({ fullPage: true, type: 'png' });
    return Buffer.from(buffer);
  } catch (err) {
    console.error('[StatusScreenshot] Failed to render screenshot:', err);
    await closeBrowser();
    return null;
  } finally {
    await tab?.close().catch(() => {});
    scheduleIdleClose();
  }
}

// One Chrome reused across screenshots (launching it costs several seconds),
// closed soon after the last one: it holds more memory than the tracker itself.
// The state is on globalThis because the build keeps several copies of this
// module, and each copy used to start its own Chrome.
type Browser = Awaited<ReturnType<(typeof import('puppeteer-core'))['default']['launch']>>;
const IDLE_CLOSE_MS = 20 * 1000;
const g = globalThis as typeof globalThis & {
  __mgChrome?: { browser: Promise<Browser> | null; idleTimer: ReturnType<typeof setTimeout> | null };
};
const st = (g.__mgChrome ??= { browser: null, idleTimer: null });

function getBrowser(executablePath: string): Promise<Browser> {
  if (st.idleTimer) { clearTimeout(st.idleTimer); st.idleTimer = null; }
  if (!st.browser) {
    // Dynamic import — puppeteer-core is ESM-only; a static import would break
    // under Jest's CommonJS transform, and it stays unloaded without a browser.
    const launched = import('puppeteer-core').then(({ default: puppeteer }) => puppeteer.launch({
      executablePath,
      headless: true,
      args: ['--disable-gpu', '--disable-extensions', '--renderer-process-limit=1'],
    }));
    st.browser = launched;
    const forget = () => { if (st.browser === launched) st.browser = null; };
    launched.then((b) => b.on('disconnected', forget)).catch(forget);
  }
  return st.browser;
}

function scheduleIdleClose(): void {
  if (st.idleTimer) clearTimeout(st.idleTimer);
  // Through the queue, so it cannot close Chrome under a running screenshot.
  st.idleTimer = setTimeout(() => {
    st.idleTimer = null;
    void runHeavyJob(async () => { if (!st.idleTimer) await closeBrowser(); });
  }, IDLE_CLOSE_MS);
  st.idleTimer.unref?.();
}

export { closeBrowser as closeScreenshotBrowser };

async function closeBrowser(): Promise<void> {
  const pending = st.browser;
  st.browser = null;
  if (st.idleTimer) { clearTimeout(st.idleTimer); st.idleTimer = null; }
  await pending?.then((b) => b.close()).catch(() => {});
}
