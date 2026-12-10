import '@fontsource/anton'; import '@fontsource/barlow-condensed/500.css'; import '@fontsource/barlow-condensed/700.css';
import gsap from 'gsap';
import { ACESFilmicToneMapping, Color, CylinderGeometry, DirectionalLight, Fog, HemisphereLight, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PointLight, Scene, Vector3, WebGLRenderer } from 'three';
import { FACTION_NAMES, FUSIONS, charDef } from '../engine/cards.ts';
import type { CharId } from '../engine/types.ts';
import { ACTOR_IDS, createActor } from './actors/index.ts';
import type { Actor } from './actors/Actor.ts';
import { FxSystem } from './fx.ts';
const $ = (i: string) => document.getElementById(i)!;
const r = new WebGLRenderer({ antialias: true }); r.toneMapping = ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; document.body.prepend(r.domElement);
const s = new Scene(); s.background = new Color(0x0d0b1c); s.fog = new Fog(0x0d0b1c, 8, 18);
const cam = new PerspectiveCamera(30, 1, 0.1, 60), key = new DirectionalLight(0xfff0dd, 3.2); key.position.set(3, 5, 4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
const glow = new PointLight(0x8a5cff, 60, 12); glow.position.set(-2, 2.5, -2.5); s.add(key, glow, new HemisphereLight(0x8fa0ff, 0x3a2048, 1.3));
const floor = new Mesh(new PlaneGeometry(60, 60), new MeshStandardMaterial({ color: 0x231d45 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.25; floor.receiveShadow = true;
const ped = new Mesh(new CylinderGeometry(1.25, 1.4, 0.25, 48), new MeshStandardMaterial({ color: 0x3a3170, roughness: 0.5 })); ped.position.y = -0.125; ped.receiveShadow = true; s.add(floor, ped);
const fx = new FxSystem(s); let a: Actor, id: CharId = 'doge', ry = 0, busy = false;
const GLOW: Record<CharId, number> = { doge: 0xff8a3a, sigma: 0x9a4dff, troll: 0xc6ff3c, sonion: 0x5cc3ff, sixseven: 0xff4fb4, cat: 0xff3cab, chill: 0xffc24a, npc: 0x00ffe1 };
function show(next: CharId) {
  a?.dispose(); id = next; busy = false; a = createActor(id, fx); s.add(a.root); ry = 0; a.deploy(); glow.color.set(GLOW[id]);
  const d = charDef(id), f = FUSIONS.find(x => x.card === id);
  $('nm').textContent = d.name; $('st').textContent = `${FACTION_NAMES[d.faction]}, ${d.cost} Clout, ${d.atk} attack, ${d.hp} health`; $('tx').textContent = d.text;
  $('acts').replaceChildren(...[['Attack', attack], ['Take a hit', () => a.hit(new Vector3(-3, 1, 0), 4)], ...(f ? [[`${f.name}`, () => { a.setFusion(a.fusion ? null : f.id); fx.burst('star', a.at(), { n: 40, speed: 6, color: [GLOW[id], 0xffffff] }); fx.ring(a.at(0), GLOW[id], 3, 0.6); }]] : []), ['Defeat', () => { if (busy) return; busy = true; a.defeat().then(() => gsap.delayedCall(0.6, () => show(id))); }]].map(([t, h]) => { const b = document.createElement('button'); b.textContent = t as string; b.onclick = h as () => void; return b; }));
  document.querySelectorAll<HTMLElement>('#pick button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
}
function attack() { if (busy) return; busy = true; const tl = gsap.timeline({ onComplete: () => { busy = false; } }); a.attack(tl, { target: new Vector3(1.9, 1.1, 0.9), onHit() {}, fused: !!a.fusion, heavy: false }); }
$('pick').append(...ACTOR_IDS.map(i => { const b = document.createElement('button'); b.textContent = charDef(i).name; b.dataset.id = i; b.onclick = () => show(i); return b; }));
let down: number | null = null; r.domElement.onpointerdown = e => { down = e.clientX; r.domElement.setPointerCapture(e.pointerId); }; r.domElement.onpointermove = e => { if (down !== null) { ry += (e.clientX - down) * 0.012; down = e.clientX; } }; r.domElement.onpointerup = r.domElement.onpointercancel = () => { down = null; };
const size = () => { r.setPixelRatio(Math.min(2, devicePixelRatio)); r.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; const z = innerWidth < innerHeight ? 9.6 : 7; cam.position.set(0, 2.1, z); cam.lookAt(0, innerWidth < innerHeight ? 0.75 : 1.2, 0); cam.updateProjectionMatrix(); fx.scale.value = innerHeight * r.getPixelRatio() * 1.8; };
addEventListener('resize', size); size(); show('doge');
let last = performance.now(); r.setAnimationLoop(now => { const dt = Math.min(0.05, (now - last) / 1000); last = now; a.root.rotation.y += (ry - a.root.rotation.y) * 0.2; a.update(dt); fx.update(dt); r.render(s, cam); });
