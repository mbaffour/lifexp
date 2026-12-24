/**
 * Takes the pictures on the front page from the real app with its sample data.
 *   npm run build, serve dist at /lifexp/, then: node tools/shots.cjs http://localhost:4173
 * Needs Playwright, which is not a dependency of the app. Build again afterwards.
 */
const { chromium } = require('playwright');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const out = join(__dirname, '../public/shots'), base = process.argv[2] ?? 'http://localhost:4173';
const PHONE = [['today', '/app'], ['habits', '/app/habits'], ['metric', 'mood'], ['planner', '/app/planner'], ['review', '/app/reports?span=week']];

(async () => {
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const colorScheme of ['light', 'dark']) {
    for (const [size, scale, list] of [[{ width: 390, height: 780 }, 2, PHONE], [{ width: 1280, height: 800 }, 1.5, [['today-wide', '/app']]]]) {
      const page = await (await browser.newContext({ viewport: size, deviceScaleFactor: scale, colorScheme, serviceWorkers: 'block', reducedMotion: 'reduce' })).newPage();
      // A weekday morning, so the day is under way.
      const when = new Date(); when.setHours(10, 40); when.setDate(when.getDate() - ((when.getDay() + 4) % 7));
      await page.clock.install({ time: when });
      await page.goto(`${base}/lifexp/#/app?sample`);
      await page.waitForTimeout(4000);
      const edit = (table, change) => page.evaluate(([name, body]) => new Promise((done) => {
        const open = indexedDB.open('LifeXP');
        open.onsuccess = () => { const store = open.result.transaction(name, 'readwrite').objectStore(name), all = store.getAll(); all.onsuccess = () => { new Function('rows', 'store', body)(all.result, store); setTimeout(() => { open.result.close(); done(); }, 200); }; };
      }), [table, change]);
      await edit('settings', 'rows.forEach((row) => store.put({ ...row, demo: false, lastBackupAt: new Date().toISOString(), backupReminderEnabled: false }))');
      await page.evaluate(() => localStorage.setItem('lifexp.reviewSeen.v1', Array.from({ length: 60 }, (_, i) => `w${new Date(Date.now() - i * 864e5).toISOString().slice(0, 10)}`).join(' ')));
      await page.reload();
      await page.waitForTimeout(1500);
      for (let i = 0; i < 12 && await page.locator('.celebrate-card button').count(); i += 1) { await page.evaluate(() => document.querySelector('.celebrate-card .btn')?.click()); await page.waitForTimeout(300); }
      const quiet = async () => { for (let i = 0; i < 6; i += 1) { await page.evaluate(() => document.querySelector('.celebrate-card .btn')?.click()); await page.waitForTimeout(150); } };
      for (let i = 0; i < 2; i += 1) { await page.evaluate(() => document.querySelector('.check[aria-label^="Complete"]')?.click()); await page.waitForTimeout(500); await quiet(); }
      for (let i = 0; i < 5; i += 1) { await page.evaluate(() => document.querySelector('.check[aria-label^="Drink water"]')?.click()); await page.waitForTimeout(250); }
      await page.waitForTimeout(3600);
      await quiet();
      for (const [name, path] of list) {
        if (path.startsWith('/')) await page.evaluate((to) => { location.hash = to; }, path);
        else { await page.evaluate(() => { location.hash = '/app/metrics'; }); await page.waitForTimeout(500); await page.locator('a[href*="/app/metrics/"]').filter({ hasText: /mood/i }).first().click(); }
        await page.waitForTimeout(1800);
        await page.evaluate(() => { document.querySelectorAll('.toast-stack').forEach((el) => { el.style.display = 'none'; }); }); await page.evaluate((y) => window.scrollTo(0, y), { habits: 330, metric: 190 }[name] ?? 0);
        const png = (await page.screenshot()).toString('base64');
        const webp = await page.evaluate(async (data) => { const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode(); const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height; canvas.getContext('2d').drawImage(image, 0, 0); return canvas.toDataURL('image/webp', 0.82).split(',')[1]; }, png);
        writeFileSync(join(out, `${name}-${colorScheme}.webp`), Buffer.from(webp, 'base64'));
      }
      await page.context().close();
    }
  }
  await browser.close();
})();
