import qrcode from 'qrcode-generator';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';
import { CARDS, FUSIONS, LANES, RULES, FACTION_NAMES } from '../engine/cards.ts';
import type { Action, CardInst, Lane, Side } from '../engine/types.ts';
import { renderPortraits } from '../stage/cardface.ts';
import { Stage } from '../stage/Stage.ts';
import { audio } from '../audio/audio.ts';
import { Card, cardLabel } from './Card.tsx';
import { embedded, fusionCard, game, onlineMode, type UI } from './game.ts';

const useUI = () => useSyncExternalStore(game.sub, game.get);

export function App() {
  const s = useUI(), host = useRef<HTMLDivElement>(null), layer = useRef<HTMLDivElement>(null), cine = useRef<HTMLDivElement>(null), [stage, setStage] = useState<Stage | null>(null), [fail, setFail] = useState('');
  useEffect(() => {
    if (game.stage) return; let st: Stage;
    void (async () => {
      try {
        await Promise.all(['64px Anton', '500 32px "Barlow Condensed"', '700 32px "Barlow Condensed"', '40px "Caveat Brush"', '40px "Bungee Inline"'].map(f => document.fonts.load(f))).catch(() => {});
        st = new Stage(host.current!, layer.current!, cine.current!); game.attach(st); await renderPortraits(st.renderer, (d, n) => game.set({ progress: d / n })); st.resize(); st.start(); game.ready(); setStage(st);
        if (import.meta.env.DEV) (window as never as Record<string, unknown>).bw = game;
      } catch (e) { console.error(e); setFail('This game needs WebGL, and the browser couldn’t start it. Try turning on hardware acceleration or using another browser.'); }
    })();
  }, []);
  const gesture = useCallback(() => game.gesture(), []);
  return <div id="app" onPointerDownCapture={gesture} onKeyDownCapture={gesture} className={`s-${s.screen} ${s.reduced ? 'reduced' : ''}`}>
    <div id="stage" ref={host} aria-hidden="true" /><div id="layer" ref={layer} aria-hidden="true" />
    {s.screen === 'loading' && <Loading p={s.progress} fail={fail} />}
    {s.screen === 'title' && <Title s={s} />}
    {s.screen === 'lobby' && <Lobby s={s} />}
    {s.screen === 'match' && s.snap && stage && <Match s={s} stage={stage} />}
    <div id="cine" ref={cine} aria-hidden="true" />
    {(s.screen === 'result' || s.screen === 'clip') && <Result s={s} />}
    {s.panel === 'settings' && <Settings s={s} />}{s.panel === 'memedex' && <MemeDex s={s} />}{s.panel === 'rules' && <Rules />}
    {s.inspect && <button className="inspect" onClick={() => game.set({ inspect: null })} aria-label="Close card"><Card id={s.inspect.card} fusion={s.inspect.fusion} /></button>}
    {s.toast && <div className="toast" key={s.toast.id} role="status">{s.toast.text}</div>}
  </div>;
}

function Loading({ p, fail }: { p: number; fail: string }) { return <div className="loading"><p className="logo small"><span>Brainrot</span><span>Wars</span></p>{fail ? <p className="note">{fail}</p> : <><div className="bar"><i style={{ width: `${Math.round(p * 100)}%` }} /></div><p className="note">Sculpting characters, {Math.round(p * 100)}%</p></>}</div>; }

/** Crisp at any size: one SVG path, always dark on white so every phone camera reads it. */
function Qr({ url, label }: { url: string; label: string }) {
  const { d, n } = useMemo(() => { const q = qrcode(0, 'M'); q.addData(url); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`; return { d, n }; }, [url]);
  return <figure className="qr"><svg viewBox={`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label={`QR code: ${label}`} shapeRendering="crispEdges"><rect x="-3" y="-3" width={n + 6} height={n + 6} fill="#fff" /><path d={d} fill="#0b0718" /></svg><figcaption>{label}</figcaption></figure>;
}

function Title({ s }: { s: UI }) {
  return <main className="title">
    <div><h1 className="logo"><span>Brainrot</span><span>Wars</span></h1><p className="tag">Control the algorithm. Destroy their aura.</p></div>
    <nav>
      {s.invite ? <div className="row"><button className="cta" onClick={() => void game.acceptInvite()}>Join the match</button></div>
        : onlineMode === 'off' ? <button className="cta" onClick={() => game.playSolo()}>Play now</button>
          : <div className="row"><button className="cta" onClick={() => void game.quick()}>Play online</button><button className="cta alt" onClick={() => game.playSolo()}>Play the bot</button></div>}
      <div className="row"><button className="btn" onClick={() => game.set({ panel: 'rules' })}>How to play</button>{s.invite ? <button className="btn" onClick={() => game.playSolo()}>Play the bot</button> : onlineMode !== 'off' && <button className="btn" onClick={() => void game.challenge()}>Invite a friend</button>}
        <button className="btn" onClick={() => game.set({ panel: 'memedex' })}>MemeDex {s.found.length}/{FUSIONS.length}</button><button className="btn" onClick={() => game.set({ panel: 'settings' })}>Settings</button></div><p className="turn">Turn your phone sideways for a bigger arena.</p>
    </nav></main>;
}

function Lobby({ s }: { s: UI }) {
  const l = s.lobby, [copied, setCopied] = useState(false), box = useRef<HTMLInputElement>(null);
  const copy = async () => { try { await navigator.clipboard.writeText(l!.link); setCopied(true); } catch { box.current?.select(); } };
  return <main className="lobby"><section><h2>{l?.quick ? 'Finding a match' : 'Challenge a friend'}</h2>
    {l?.quick && !l.error ? <><p className="seats"><b>{s.names[s.side]}</b><span>vs</span><i>Looking for someone…</i></p><p>You’ll be matched with the next person who presses Play online. No one around? The bot is always free.</p></> : l?.error ? <p role="alert">{l.error}</p> : l?.link ? <><p>Let them scan this, or send the link. The match starts the moment they join.</p><Qr url={l.link} label="Scan to join" /><div className="copy"><input ref={box} readOnly value={l.link} aria-label="Invite link" onFocus={e => e.target.select()} /><button className="btn hot" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy link'}</button></div><p className="seats"><b>{s.names[s.side]}</b><span>vs</span><i>Waiting for them…</i></p></> : <p>Connecting…</p>}
    <div className="row">{(l?.error || l?.quick) && <button className="btn hot" onClick={() => game.playSolo()}>Play the bot</button>}<button className="btn" onClick={() => game.toTitle()}>Back</button></div></section></main>;
}

function Aura({ s, side }: { s: UI; side: Side }) {
  const v = s.aura[side], h = s.auraHit?.side === side ? s.auraHit : null, mine = side === s.side;
  return <div className={`aura ${mine ? 'me' : 'foe'} ${v <= 6 ? 'low' : ''}`} key={h?.id ?? 'x'} data-hit={h ? (h.delta < 0 ? 'bad' : 'good') : undefined} role="meter" aria-label={`${mine ? 'Your' : 'Opponent'} Aura`} aria-valuenow={v} aria-valuemin={0} aria-valuemax={RULES.startAura}>
    <b>{v}</b><div><span>{mine ? 'Your Aura' : `${s.names[side]}’s Aura`}</span><div className="meter"><i style={{ width: `${(v / RULES.startAura) * 100}%` }} /></div></div></div>;
}

function Match({ s, stage }: { s: UI; stage: Stage }) {
  const me = s.side, foe = (1 - me) as Side, snap = s.snap!, left = s.deadline ? Math.max(0, Math.ceil((s.deadline - Date.now()) / 1000)) : null, free = snap.clout - game.spent, locked = s.busy || s.ready[me], [quit, setQuit] = useState(false);
  const status = s.busy ? 'Combat' : s.ready[me] ? (s.mode === 'room' ? 'Waiting for opponent' : 'Revealing') : 'Your move';
  return <>
    <header className="top"><Aura s={s} side={foe} /><div className="foe-info"><span className={s.ready[foe] ? 'on' : ''}>{s.busy ? 'Fighting' : s.ready[foe] ? 'Locked in' : 'Choosing'}</span><span>{snap.hand[foe]} in hand, {snap.deck[foe]} in deck</span></div>
      <div className="round"><b>Round {snap.round}</b><span>of {RULES.maxRounds}</span></div>
      <div className="tools"><button className="btn sm" onClick={() => game.set({ panel: 'rules' })}>Rules</button><button className="btn sm" onClick={() => game.set({ panel: 'settings' })}>Settings</button><button className="btn sm" onClick={() => (quit ? game.toTitle() : setQuit(true))} onBlur={() => setQuit(false)}>{quit ? 'Quit match?' : 'Quit'}</button></div></header>
    <div className="slots">{([0, 1, 2] as Lane[]).flatMap(l => [<Slot key={`f${l}`} s={s} stage={stage} side={foe} lane={l} />, <Slot key={`m${l}`} s={s} stage={stage} side={me} lane={l} />])}</div>
    {game.hint && <p className="hint" key={game.hint} role="status">{game.hint}</p>}
    {s.busy && <button className="btn fast" aria-pressed={s.fast} onClick={() => game.toggleFast()}>{s.fast ? 'Normal speed' : 'Speed up'}</button>}
    {s.newFound && <p className="found" role="status">MemeDex updated: {fusionCard(s.newFound).name}</p>}
    <footer className="bottom">
      <div className="mine"><Aura s={s} side={me} /><div className="clout" role="meter" aria-label="Clout" aria-valuenow={free} aria-valuemax={snap.clout}><span>Clout</span><div>{Array.from({ length: RULES.maxClout }, (_, i) => <i key={i} className={i < free ? 'on' : i < snap.clout ? 'used' : ''} />)}</div><b>{free}</b></div><span className="deck">{snap.deck[me]} cards in deck</span></div>
      <Hand s={s} locked={locked} />
      <div className="go"><p className={`status ${left !== null && left <= 10 && !locked ? 'hurry' : ''}`}>{status}{left !== null && !locked ? <b>{left}s</b> : null}</p><button className="ready" disabled={locked} onClick={() => void game.lock()}>{s.ready[me] ? 'Locked in' : s.plan.length ? 'Ready' : 'Pass'}</button><button className="btn sm" disabled={locked || !s.plan.length} onClick={() => game.undo()}>Undo</button></div>
    </footer></>;
}

function Slot({ s, stage, side, lane }: { s: UI; stage: Stage; side: Side; lane: Lane }) {
  const ref = useRef<HTMLButtonElement>(null), mine = side === s.side, unit = s.snap!.lanes[side][lane], planned = mine ? (s.plan.find(a => a.type === 'deploy' && a.lane === lane) as Extract<Action, { type: 'deploy' }> | undefined) : undefined;
  useLayoutEffect(() => stage.anchor(ref.current, () => stage.slot(side, lane, stage.tall ? 0.6 : 0.8)), [stage, side, lane]);
  const uid = unit?.uid ?? planned?.uid, idle = !s.busy && !s.ready[s.side], ok = idle && !!s.selected && game.can(s.selected, side, lane), chips = s.plan.filter(a => 'target' in a && a.target === uid), name = (u: string) => CARDS[s.hand.find(c => c.uid === u)?.card ?? 'npc'].name;
  useEffect(() => { stage.world.pad(side, lane, ok ? 1 : 0.28); return () => stage.world.pad(side, lane, 0.28); }, [ok, stage, side, lane]);
  const click = () => { if (!idle) { if (unit) game.set({ inspect: { card: unit.card, fusion: unit.fusion } }); return; } if (s.selected) { if (!game.place(s.selected, side, lane)) ref.current?.animate([{ marginLeft: '-8px' }, { marginLeft: '8px' }, { marginLeft: '0' }], { duration: 160, iterations: 2 }); } else if (planned) game.unplan(planned.uid); else if (unit) game.set({ inspect: { card: unit.card, fusion: unit.fusion } }); };
  const px = stage.slotPx();
  return <button ref={ref} className={`slot ${mine ? 'mine' : 'foe'} ${ok ? 'ok' : ''}`} data-side={side} data-lane={lane} style={{ width: px, height: px * 1.35, margin: `${-px * 0.68}px 0 0 ${-px / 2}px` }} onClick={click}
    aria-label={`${LANES[lane].name}, ${mine ? 'your' : 'enemy'} side: ${unit ? `${CARDS[unit.card].name}, ${unit.atk} attack, ${unit.hp} health` : planned ? `${name(planned.uid)} planned, tap to take back` : 'empty'}`}>
    {ok && <em>{mine && !uid ? 'Deploy' : 'Use here'}</em>}{chips.length > 0 && <span className="chips">{chips.map(a => <i key={a.uid}>{name(a.uid)}</i>)}</span>}{mine && !unit && !planned && idle && !s.selected && <small>{LANES[lane].name}</small>}</button>;
}

function Hand({ s, locked }: { s: UI; locked: boolean }) {
  const planned = new Set(s.plan.map(a => a.uid)), cards = s.hand.filter(c => !planned.has(c.uid)), drag = useRef<{ c: CardInst; x: number; y: number; on: boolean } | null>(null), ghost = useRef<HTMLDivElement>(null), [dragging, setDragging] = useState<CardInst | null>(null), moved = useRef(false);
  const down = (e: PointerEvent, c: CardInst) => { moved.current = false; if (locked || e.button) return; drag.current = { c, x: e.clientX, y: e.clientY, on: false }; (e.currentTarget as Element).setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => { const d = drag.current; if (!d) return; if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 14) { d.on = true; moved.current = true; setDragging(d.c); if (game.s.selected !== d.c.uid) game.select(d.c.uid); } if (d.on && ghost.current) ghost.current.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; };
  const up = (e: PointerEvent) => { const d = drag.current; drag.current = null; if (!d?.on) return; setDragging(null); if (e.type === 'pointercancel') return; const el = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.closest('.slot'))?.closest<HTMLElement>('.slot'); if (el) game.place(d.c.uid, Number(el.dataset.side) as Side, Number(el.dataset.lane) as Lane); else game.select(null); };
  const n = cards.length, spread = Math.min(7, 30 / Math.max(1, n));
  return <><div className="hand" style={{ '--n': n } as never}>{cards.map((c, i) => { const k = i - (n - 1) / 2, can = !locked && game.playable(c); return <button key={c.uid} className={`held ${s.selected === c.uid ? 'sel' : ''} ${can ? '' : 'no'} ${dragging?.uid === c.uid ? 'gone' : ''}`} style={{ '--r': `${k * spread}deg`, '--y': `${k * k * (n > 5 ? 2.4 : 3.4)}px`, zIndex: i } as never}
    onPointerDown={e => down(e, c)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerEnter={() => audio.sfx('hover')} onClick={() => { if (moved.current) { moved.current = false; return; } if (locked) { game.set({ inspect: { card: c.card, fusion: null } }); return; } if (!can) { audio.sfx('error'); game.toast(`${CARDS[c.card].name} costs ${CARDS[c.card].cost} Clout.`); return; } game.select(c.uid); }} aria-pressed={s.selected === c.uid} aria-label={cardLabel(c.card)}><Card id={c.card} /></button>; })}</div>
    {dragging && <div className="ghost" ref={ghost}><Card id={dragging.card} /></div>}</>;
}

function Result({ s }: { s: UI }) {
  const cv = useRef<HTMLCanvasElement>(null), [busy, setBusy] = useState(false), [note, setNote] = useState(''), won = s.winner === s.side, clip = s.screen === 'clip', canRec = !embedded && 'MediaRecorder' in window, [tapped, setTapped] = useState(!clip);
  const play = useCallback(async (rec = false) => { if (!cv.current) return; setBusy(true); setNote(rec ? 'Recording. This takes about 8 seconds.' : ''); const b = await game.watch(cv.current, rec); setBusy(false); if (rec) { if (!b?.size) { setNote('The recording didn’t work in this browser.'); return; } const a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = `brainrot-wars.${b.type.includes('mp4') ? 'mp4' : 'webm'}`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); setNote('Video saved to your downloads.'); } }, []);
  useEffect(() => { if (s.replay && tapped) void play(); return () => game.stopClip(); }, [tapped]); // eslint-disable-line
  const share = async () => { const l = await game.shareLink(); try { await navigator.clipboard.writeText(l); setNote('Replay link copied.'); } catch { setNote(l); } };
  return <main className={`result ${clip ? 'clip' : won ? 'won' : s.winner === 'draw' ? 'drew' : 'lost'}`}>
    {s.replay && <div className="phone"><canvas ref={cv} width={540} height={960} aria-label="Finishing move replay" role="img" />{!tapped && <button className="cta" onClick={() => setTapped(true)}>Watch the finisher</button>}</div>}
    <section>{clip ? <><h2>{s.replay!.w} beat {s.replay!.o}</h2><p>Think you can do better?</p></> : <><h2>{won ? 'Aura farmed' : s.winner === 'draw' ? 'Double KO' : 'Aura lost'}</h2><p className="score"><b>{s.aura[s.side]}</b> {s.names[s.side]}<br /><b>{s.aura[1 - s.side]}</b> {s.names[1 - s.side]}</p><p>{s.snap?.round} {s.snap?.round === 1 ? 'round' : 'rounds'}, {s.found.length} of {FUSIONS.length} fusions discovered</p></>}
      <div className="col"><button className="cta" onClick={() => (clip ? (history.replaceState(null, '', location.pathname), game.playSolo()) : void game.again())}>{clip ? 'Play now' : s.mode === 'room' ? 'Rematch' : 'Play again'}</button>
        {s.replay && tapped && <div className="row"><button className="btn" disabled={busy} onClick={() => void play()}>Watch again</button>{!embedded && <button className="btn" onClick={() => void share()}>Copy replay link</button>}{canRec && <button className="btn" disabled={busy} onClick={() => void play(true)}>Save video</button>}</div>}
        <div className="row"><button className="btn" onClick={() => game.toTitle()}>Title screen</button></div></div>{note && <p className="note" role="status">{note}</p>}</section></main>;
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null); useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="panel" onClose={() => game.set({ panel: null })} onClick={e => { if (e.target === ref.current) ref.current?.close(); }}><div><h2>{title}</h2>{children}<button className="btn hot" onClick={() => ref.current?.close()}>Done</button></div></dialog>;
}
function Rules() {
  return <Panel title="How to play"><p><b>Knock the other player’s Aura from {RULES.startAura} to 0.</b> After {RULES.maxRounds} rounds, whoever has more wins.</p>
    <ol className="rules">
      <li><b>Spend Clout.</b> Every card costs some. You start with {RULES.startClout} a round and build up to {RULES.maxClout}.</li>
      <li><b>Drag characters into the three lanes.</b> One per lane on your side. The orange number is attack, the red one is health.</li>
      <li><b>Press Lock in.</b> Both players choose in secret, then everything happens at once.</li>
      <li><b>Characters hit whoever is across from them.</b> If nobody is there, they hit the player’s Aura, so don’t leave a lane open.</li>
    </ol>
    <h3>Get ahead</h3>
    <ul className="rules">
      <li><b>Home turf:</b> +{RULES.homeLaneAtk} attack for {LANES.map(l => `${FACTION_NAMES[l.faction]} in ${l.name}`).join(', ')}.</li>
      <li><b>Soundtracks</b> go on one of your characters and stay on. <b>Reactions</b> hit once and are gone.</li>
      <li><b>Fusions:</b> some characters transform with the right track. A card that “craves” something is telling you which.</li>
    </ul></Panel>;
}
function Settings({ s }: { s: UI }) {
  const vol = (k: 'music' | 'fx', label: string) => <label><span>{label}</span><input type="range" min="0" max="1" step="0.05" value={s[k]} onChange={e => game.setting({ [k]: +e.target.value })} /></label>, tog = (k: 'muted' | 'reduced' | 'low', label: string, sub?: string) => <label><span>{label}{sub && <small>{sub}</small>}</span><input type="checkbox" checked={s[k]} onChange={e => game.setting({ [k]: e.target.checked })} /></label>;
  return <Panel title="Settings">{tog('muted', 'Mute everything')}{vol('music', 'Music')}{vol('fx', 'Effects')}{tog('reduced', 'Reduced motion', 'No shake, flashes or smash cuts')}{tog('low', 'Lighter graphics', 'For slower devices')}</Panel>;
}
function MemeDex({ s }: { s: UI }) {
  return <Panel title="MemeDex"><p>Some characters change when they hear the right track.</p><ul className="dex">{FUSIONS.map(f => { const got = s.found.includes(f.id); return <li key={f.id} className={got ? 'got' : ''}>{got ? <Card id={f.card} fusion={f.id} /> : <div className="unknown">?</div>}<b>{got ? f.name : 'Undiscovered'}</b><span>{got ? `${CARDS[f.card].name} with ${CARDS[f.sound].name}. ${f.text}` : f.hint}</span></li>; })}</ul></Panel>;
}
