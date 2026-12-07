/**
 * @fileoverview Playwright E2E smoke test & axe-core WCAG 2.2 AA accessibility audit
 * running against the production dist/ build.
 */

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import axe from 'axe-core';
import { chromium } from 'playwright-core';

const DIST_DIR = path.resolve('dist');
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function startStaticServer() {
  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    const relPath = cleanUrl === '/' ? '/index.html' : cleanUrl;
    const filePath = path.join(DIST_DIR, relPath);
    if (!filePath.startsWith(DIST_DIR) || !existsSync(filePath)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(readFileSync(filePath));
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function findLocalBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p));
}

async function runAxeAudit(page, modeLabel) {
  await page.addScriptTag({ content: axe.source });
  const results = await page.evaluate(async () => {
    return window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] },
    });
  });
  assert.equal(
    results.violations.length,
    0,
    `axe-core found ${results.violations.length} violations in ${modeLabel}: ${JSON.stringify(
      results.violations.map((v) => ({
        id: v.id,
        targets: v.nodes.map((n) => ({ html: n.html.slice(0, 120), summary: n.failureSummary })),
      })),
      null,
      2
    )}`
  );
  return results;
}

const { server, url } = await startStaticServer();
const browserPath = findLocalBrowser();
const browser = await chromium.launch({
  ...(browserPath ? { executablePath: browserPath } : {}),
  headless: true,
});

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  await page.goto(url, { waitUntil: 'networkidle' });

  // 1. Check initial KPI & scroll into impact section for lazy charts
  const savingsText = await page.locator('#kpiMonthlyInr').textContent();
  assert.ok(savingsText && savingsText !== '₹0');

  await page.locator('#impact').scrollIntoViewIfNeeded();
  await page.waitForTimeout(120);
  const hourlyRowCount = await page.locator('#hourlyTableBody tr').count();
  assert.equal(hourlyRowCount, 12);

  // 2. Test 30-second Before/After Demo
  await page.locator('#demoAfterBtn').click();
  const afterStatus = await page.locator('#beforeAfterStatus').textContent();
  assert.ok(afterStatus.includes('After CampusUrja'));

  // 3. Test dynamic <html lang> switch (EN -> HI -> MR -> EN)
  await page.locator('[data-lang="hi"]').click();
  assert.equal(await page.locator('html').getAttribute('lang'), 'hi');
  await page.locator('[data-lang="mr"]').click();
  assert.equal(await page.locator('html').getAttribute('lang'), 'mr');
  await page.locator('[data-lang="en"]').click();
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');

  // 4. Test QR fault triage validation & valid submission
  await page.locator('#reporterInput').fill('<bad>');
  await page.locator('button[type="submit"]').click();
  assert.equal(await page.locator('#ticketError').isHidden(), false);

  await page.locator('#reporterInput').fill('NMIET-TE-CS-042');
  await page.locator('#simulateQrBtn').click();
  await page.locator('#notesInput').fill('AC running in empty room');
  await page.locator('button[type="submit"]').click();
  assert.equal(await page.locator('#ticketFeedback').isHidden(), false);

  // 5. Run axe-core in Dark Mode
  const darkAxe = await runAxeAudit(page, 'Dark Mode');

  // 6. Toggle to Light Mode and run axe-core
  await page.locator('#themeToggleBtn').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  const lightAxe = await runAxeAudit(page, 'Light Mode');

  // 7. Mobile viewport (375px) touch target & hamburger menu test
  await page.setViewportSize({ width: 375, height: 812 });
  const menuBox = await page.locator('#menuToggleBtn').boundingBox();
  assert.ok(menuBox && menuBox.height >= 44 && menuBox.width >= 44);
  await page.locator('#menuToggleBtn').click();
  assert.equal(await page.locator('#menuToggleBtn').getAttribute('aria-expanded'), 'true');

  assert.equal(consoleErrors.length, 0, `Console errors found: ${consoleErrors.join('; ')}`);

  // Save machine-verified accessibility summary for docs
  mkdirSync('docs', { recursive: true });
  writeFileSync(
    path.join('docs', 'accessibility-report.md'),
    [
      '# Accessibility Audit Report — CampusUrja OS',
      '',
      `- **Audit Tool:** \`axe-core\` v${axe.version} (WCAG 2.0/2.1/2.2 A & AA)`,
      `- **Dark Mode Violations:** ${darkAxe.violations.length} (${darkAxe.passes.length} rules passed)`,
      `- **Light Mode Violations:** ${lightAxe.violations.length} (${lightAxe.passes.length} rules passed)`,
      `- **Dynamic \`<html lang>\`:** Verified \`en\`, \`hi\`, \`mr\` switching`,
      `- **44px Touch Targets & Mobile Drawer (375px):** Verified (\`${Math.round(menuBox.width)}x${Math.round(menuBox.height)}px\`)`,
      `- **Console Errors:** 0`,
      '',
    ].join('\n')
  );

  process.stdout.write(
    `E2E + axe-core PASS (Dark passes: ${darkAxe.passes.length}, Light passes: ${lightAxe.passes.length}, 0 violations)\n`
  );
} finally {
  await browser.close();
  server.close();
}
