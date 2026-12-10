// node scripts/click.mjs <url> <w> <h> <step...>   steps: text=Label | wait=ms | shot=file | css=selector | eval=js
import { chromium } from 'playwright-core';
const [url, w, h, ...steps] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, hasTouch: +w < 700 });
p.on('console', m => { if (m.type() === 'error' || m.type() === 'log') console.log(m.type(), m.text().slice(0, 500)); }); p.on('pageerror', e => console.log('ERR', e.message, e.stack?.split('\n')[1]));
await p.goto(url);
for (const s of steps) { const i = s.indexOf('='), k = s.slice(0, i), v = s.slice(i + 1);
  try { if (k === 'text') await p.getByRole('button', { name: v }).first().click({ timeout: 4000 }); if (k === 'css') await p.locator(v).first().click({ timeout: 4000 }); if (k === 'wait') await p.waitForTimeout(+v); if (k === 'shot') await p.screenshot({ path: v }); if (k === 'eval') console.log('eval', JSON.stringify(await p.evaluate(v))); } catch (e) { console.log('STEP FAILED', s, e.message.split('\n')[0]); } }
await b.close();
