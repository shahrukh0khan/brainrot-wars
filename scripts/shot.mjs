// node scripts/shot.mjs <url> <out.png> [w] [h] [waitMs]
import { chromium } from 'playwright-core';
const [url, out, w = 1280, h = 720, wait = 1500] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', m => console.log(m.type(), m.text().slice(0, 600))); p.on('pageerror', e => console.log('ERR', e.message));
await p.goto(url); await p.waitForTimeout(+wait); await p.screenshot({ path: out }); await b.close();
