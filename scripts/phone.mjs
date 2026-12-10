// Title and first round at phone sizes.
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
await Promise.all([[390, 844, 'p'], [844, 390, 'l'], [667, 375, 's']].map(async ([width, height, n]) => {
  const c = await b.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); const p = await c.newPage(); p.on('pageerror', e => console.log(n, e.message));
  await p.goto('http://localhost:5199/'); const bot = p.getByRole('button', { name: 'Play the bot' }); await bot.waitFor({ timeout: 20000 }); await p.waitForTimeout(1800); await p.screenshot({ path: `.shots/ph-${n}1.png` });
  await bot.tap({ timeout: 5000 }).catch(e => console.log(n, 'bot tap failed')); await p.waitForTimeout(6000); await p.screenshot({ path: `.shots/ph-${n}2.png` });
  const held = p.locator('.held').first(); await held.tap({ timeout: 3000 }).catch(e => console.log(n, 'card tap failed')); await p.waitForTimeout(600); await p.screenshot({ path: `.shots/ph-${n}3.png` });
  await p.locator('.slot.ok').first().tap({ timeout: 3000 }).catch(() => console.log(n, 'slot tap failed')); await p.waitForTimeout(500); console.log(n, 'planned', await p.evaluate(() => window.bw?.s.plan.length));
}));
await b.close();
