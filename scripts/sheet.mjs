// node scripts/sheet.mjs out.png cols file...  contact sheet
import { chromium } from 'playwright-core'; import { readFileSync } from 'node:fs';
const [out, cols, ...f] = process.argv.slice(2), b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 1800, height: 400 } });
await p.setContent(`<body style="margin:0;background:#000;display:grid;gap:4px;grid-template-columns:repeat(${cols},1fr)">${f.map(x => `<img style="width:100%" src="data:image/png;base64,${readFileSync(x).toString('base64')}">`).join('')}`); await p.waitForTimeout(300); await p.screenshot({ path: out, fullPage: true }); await b.close();
