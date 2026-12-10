// Dev-only: a turntable for looking at characters up close.
import { ACESFilmicToneMapping, AmbientLight, Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, WebGLRenderer } from 'three';
import { createActor, ACTOR_IDS } from './actors/index.ts';
import type { Fx } from './actors/Actor.ts';
const q = new URLSearchParams(location.search), ids = (q.get('c')?.split(',') ?? ACTOR_IDS) as typeof ACTOR_IDS;
const r = new WebGLRenderer({ antialias: true }); r.setSize(innerWidth, innerHeight); r.toneMapping = ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; document.body.append(r.domElement);
const s = new Scene(); s.background = new Color(0x2a2450); const n = ids.length;
const cam = new PerspectiveCamera(28, innerWidth / innerHeight); const z = +(q.get('z') ?? Math.max(5, n * 2.2)); cam.position.set(0, 1.9, z); cam.lookAt(0, +(q.get('y') ?? 1.05), 0);
const key = new DirectionalLight(0xfff0dd, 3.2); key.position.set(3, 5, 4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); s.add(key, new HemisphereLight(0x8fa0ff, 0x3a2048, 1.3), new AmbientLight(0xffffff, 0.2));
const floor = new Mesh(new PlaneGeometry(40, 40), new MeshStandardMaterial({ color: 0x3b3363 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor);
const fx: Fx = { burst() {}, chunks() {}, ring() {}, sfx() {}, ghost() {} };
const t0 = performance.now();
const actors = ids.map((id, i) => { const a = createActor(id, fx); a.root.position.x = (i - (n - 1) / 2) * 1.9; a.root.rotation.y = +(q.get('ry') ?? 0); a.t = +(q.get('t') ?? 1); if (q.has('f')) a.setFusion(({ sigma: 'ultra-sigma', cat: 'infinite-groove', chill: 'enlightened-chill' } as any)[id] ?? null); s.add(a.root); return a; });
console.log('built in', performance.now() - t0);
for (const [k, v] of q) if (k.startsWith('p.')) actors.forEach(a => ((a.p as any)[k.slice(2)] = +v));
let last = performance.now();
r.setAnimationLoop(now => { const dt = Math.min(0.05, (now - last) / 1000); last = now; actors.forEach(a => a.update(dt)); r.render(s, cam); });
