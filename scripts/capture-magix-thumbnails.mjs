import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const html = await fs.readFile('index.html', 'utf8');
const match = html.match(/const MAGIX_GAMES = (\[[\s\S]*?\]);/);
if (!match) throw new Error('MAGIX_GAMES list not found in index.html');
const games = JSON.parse(match[1]);
await fs.mkdir('assets/magix-thumbs', { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader']
});
for (const [id, name] of games) {
  const output = `assets/magix-thumbs/${id}.jpg`;
  try { await fs.access(output); console.log(`Already exists, skip: ${id}`); continue; } catch {}
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(30000);
  const url = `http://127.0.0.1:8080/magix/${id}.html`;
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForTimeout(6500);
    const start = page.getByRole('button', { name: /^(start|play|играть|начать|старт|new game|один игрок|1 player)$/i }).first();
    if (await start.count()) {
      try { await start.click({ timeout: 1800 }); await page.waitForTimeout(3500); } catch {}
    }
    await page.screenshot({
      path: output,
      type: 'jpeg',
      quality: 86,
      animations: 'disabled',
      timeout: 120000
    });
    console.log(`Captured: ${id} — ${name}`);
  } catch (error) {
    console.error(`Failed: ${id}: ${error.message}`);
    try {
      const canvas = page.locator('canvas').first();
      if (await canvas.count()) {
        await canvas.screenshot({ path: output, type: 'jpeg', quality: 86, timeout: 60000 });
        console.log(`Captured canvas fallback: ${id} — ${name}`);
      }
    } catch (fallbackError) {
      console.error(`Canvas fallback failed: ${id}: ${fallbackError.message}`);
    }
  } finally {
    await page.close().catch(() => {});
  }
}
await browser.close();
