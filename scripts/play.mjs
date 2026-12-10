// Drives the opening tutorial and photographs the key moments. node scripts/play.mjs [w] [h] [prefix]
import { chromium } from 'playwright-core';
const [w = 1440, h = 810, px = 'p', url = 'http://localhost:5199/'] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, hasTouch: +w < 700 }); const errs = [];
p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 300))); p.on('pageerror', e => errs.push('PAGEERR ' + e.message + (e.stack ?? '').split('\n')[1]));
await p.goto(url); await p.waitForSelector('text=Play now', { timeout: 30000 }); let n = 0; const shot = async name => p.screenshot({ path: `.shots/${px}${n++}-${name}.png` });
await p.waitForTimeout(1200); await shot('title'); await p.getByRole('button', { name: 'Play now' }).click(); await p.waitForTimeout(1800);
await p.locator('.held[aria-label^=Sigma]').click(); await p.locator('.slot.mine[data-lane="2"]').click(); await p.mouse.move(5, 300); await p.waitForTimeout(700); await shot('planned');
await p.locator('.ready').click(); for (let i = 0; i < 9; i++) { await p.waitForTimeout(650); await shot('r1'); }
const idle = () => p.waitForFunction(() => !window.bw.s.busy && !window.bw.s.ready[0] || window.bw.s.screen === 'result', null, { timeout: 40000 }); await idle(); await p.waitForTimeout(900);
await p.locator('.held[aria-label^=Phonk]').click(); await p.locator('.slot.mine[data-lane="2"]').click(); await p.mouse.move(5, 300); await p.waitForTimeout(300); await shot('r2plan');
await p.locator('.ready').click(); for (let i = 0; i < 14; i++) { await p.waitForTimeout(430); await shot('fusion'); } await idle(); await p.waitForTimeout(800); await shot('after');
const auto = async () => { for (let k = 0; k < 14; k++) { await idle(); if (await p.evaluate(() => window.bw.s.screen) === 'result') break; await p.evaluate(() => { const g = window.bw; for (let t = 0; t < 4; t++) for (const c of g.s.hand) for (const side of [0, 1]) for (const l of [0, 1, 2]) if (g.can(c.uid, side, l) && g.place(c.uid, side, l)) break; if (!g.s.fast) g.toggleFast(); void g.lock(); }); await p.waitForTimeout(500); } };
await auto(); await p.waitForTimeout(400); for (let i = 0; i < 12; i++) { await shot('result'); await p.waitForTimeout(780); }
console.log('state', JSON.stringify(await p.evaluate(() => ({ aura: window.bw.s.aura, round: window.bw.s.snap.round, found: window.bw.s.found, winner: window.bw.s.winner, replay: window.bw.s.replay, low: window.bw.s.low })))); console.log('errors', errs.filter(e => !/404/.test(e))); await b.close();
