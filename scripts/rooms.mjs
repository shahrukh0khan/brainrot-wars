// Two separate browsers meet through the QR link, play a match to the end, reload once and rematch.
import { chromium } from 'playwright-core';
const base = process.argv[2] ?? 'http://localhost:5199/';
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=metal'] });
const errors = [];
const open = async (name, size) => { const c = await b.newContext({ viewport: size }); const p = await c.newPage(); p.on('pageerror', e => errors.push(name + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { const t = m.text(); if (!/404|GL Driver|GPU stall/.test(t)) errors.push(name + ' ' + t.slice(0, 200)); } }); await p.goto(base); await p.getByRole('button', { name: 'Play online' }).click({ timeout: 30000 }); return p; };
const A = await open('A', { width: 1280, height: 720 }); await A.waitForTimeout(3000); await A.screenshot({ path: '.shots/ra-wait.png' });
const B = await open('B', { width: 390, height: 844 });
const text = async p => (await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 160);
for (const [n, p] of [['A', A], ['B', B]]) { try { await p.getByRole('button', { name: /^(lock in|pass)/i }).waitFor({ timeout: 20000 }); console.log(n, 'in match'); } catch { console.log(n, 'NOT in match:', await text(p)); } }
await A.waitForTimeout(1500); await A.screenshot({ path: '.shots/ra-play.png' }); await B.screenshot({ path: '.shots/rb-play.png' });
const over = async p => /play again|rematch/i.test(await text(p)) || (await p.getByRole('button', { name: /play again|rematch/i }).count()) > 0;
const started = Date.now(); let locks = 0;
while (Date.now() - started < 110000 && !(await over(A) && await over(B))) {
  for (const p of [A, B]) { const l = p.getByRole('button', { name: /^(lock in|pass)/i }); if (await l.count() && await l.isEnabled().catch(() => false)) { await l.click({ timeout: 1500 }).then(() => locks++, () => {}); } const s = p.getByRole('button', { name: 'Speed up' }); if (await s.count()) await s.click({ timeout: 800 }).catch(() => {}); }
  if (locks === 4) { locks++; await B.reload(); await B.getByRole('button', { name: 'Join the match' }).click({ timeout: 20000 }); await B.waitForTimeout(3000); await B.screenshot({ path: '.shots/rb-reload.png' }); console.log('B after reload:', await text(B)); }
  await A.waitForTimeout(500);
}
console.log('finished', await over(A), await over(B), Math.round((Date.now() - started) / 1000) + 's', 'locks', locks);
await A.screenshot({ path: '.shots/ra-end.png' }); await B.screenshot({ path: '.shots/rb-end.png' });
console.log('errors', [...new Set(errors)]); await b.close();
