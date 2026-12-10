import {
  AdditiveBlending, BackSide, BoxGeometry, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight,
  IcosahedronGeometry, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, PointLight, Scene, ShaderMaterial, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { rng } from '../engine/rng.ts';
import type { Lane, Side } from '../engine/types.ts';
import { canvasTexture } from './materials.ts';
import { sculpt, type Prim } from './sculpt.ts';

/** Lanes are squeezed together on tall screens so all three stay in view. */
export const layout = { gap: 4.7, scale: 1 };
export const laneX = (lane: number) => (lane - 1) * layout.gap;
/** The near player stands front-left of each island, the far player back-right, so both faces stay visible. */
export const slotPos = (lane: Lane, near: boolean) => new Vector3(laneX(lane) + (near ? -0.88 : 0.88) * layout.scale, 0, (near ? 1.15 : -1.15) * layout.scale);

const HASH = 'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}float fbm(vec2 p){return n(p)*.5+n(p*2.1)*.25+n(p*4.3)*.125+n(p*8.7)*.06;}';

/** Everything that isn't a character: three floating biomes under the gaze of The Algorithm. */
export class World {
  t = { value: 0 }; beat = { value: 0 }; private pupil = new Vector3(); private look = new Vector3(0, 0, 8);
  private eye = new Group(); private eyeMat: ShaderMaterial; private bob: { o: Object3D; y: number; f: number; a: number; r?: number }[] = [];
  key: DirectionalLight; lanes: { light: PointLight; base: number; mat: MeshStandardMaterial; pads: Record<Side, MeshBasicMaterial> }[] = [];
  islands: Group[] = []; disco = new Group(); private screens: { c: CanvasRenderingContext2D; t: CanvasTexture; next: number; i: number }[] = [];
  eyeColor = new Color(0x8a3dff);

  constructor(private scene: Scene) {
    scene.fog = new Fog(0x0e0a24, 17, 60);
    this.key = new DirectionalLight(0xffe9d2, 2.9); this.key.position.set(-6, 11, 8); this.key.castShadow = true;
    const s = this.key.shadow; s.mapSize.set(2048, 2048); Object.assign(s.camera, { left: -9, right: 9, top: 7, bottom: -7, near: 1, far: 32 }); s.bias = -0.0006; s.normalBias = 0.03; s.radius = 4;
    scene.add(this.key, new HemisphereLight(0x8d86ff, 0x2a1550, 1.15));
    const rim = new DirectionalLight(0xa56bff, 1.6); rim.position.set(5, 5, -9); scene.add(rim);
    this.sky(); this.eyeMat = this.algorithm();
    this.archive(); this.fyp(); this.edit(); this.debris(); this.discoRig();
  }

  private sky() {
    const m = new ShaderMaterial({ side: BackSide, depthWrite: false, fog: false, uniforms: { uT: this.t, uB: this.beat }, vertexShader: 'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 v;uniform float uT,uB;${HASH}void main(){vec3 d=normalize(v);float y=d.y;vec2 p=vec2(atan(d.x,-d.z)*2.2,y*3.);
      vec3 c=mix(vec3(.04,.018,.1),vec3(.004,.006,.024),smoothstep(-.1,.55,y));float f=fbm(p*1.3+vec2(uT*.012,0.)+fbm(p*2.+uT*.02)*1.3);
      c+=vec3(.15,.025,.25)*smoothstep(.42,.85,f)*smoothstep(.75,.0,abs(y-.16))*.95;c+=vec3(.01,.09,.16)*smoothstep(.5,.9,fbm(p*1.1-vec2(uT*.01,3.)))*.8;
      vec2 g=floor(p*70.);float s=h(g);vec2 q=fract(p*70.)-.5;c+=step(.9965,s)*smoothstep(.45,.0,length(q))*(.5+.5*sin(uT*2.+s*900.))*vec3(1.,.95,1.2);
      c+=vec3(.45,.07,.4)*exp(-abs(y+.035)*16.)*(.22+uB*.12);gl_FragColor=vec4(c,1.);}` });
    const sky = new Mesh(new SphereGeometry(70, 32, 24), m); sky.frustumCulled = false; this.scene.add(sky);
  }

  /** The recommendation algorithm, personified: an eye the size of a moon that watches whatever is interesting. */
  private algorithm() {
    const m = new ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { uT: this.t, uB: this.beat, uP: { value: this.pupil }, uC: { value: this.eyeColor }, uBlink: { value: 0 } },
      vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 u;uniform float uT,uB,uBlink;uniform vec3 uP,uC;${HASH}void main(){float r=length(u);
      float lid=(1.-uBlink)*.56*(1.-u.x*u.x*1.15);float open=smoothstep(.0,.03,lid-abs(u.y));vec2 p=u-uP.xy;float q=length(p),a=atan(p.y,p.x);
      vec3 white=vec3(.12,.075,.22)*(1.-r*.55);float vein=smoothstep(.62,.7,fbm(vec2(a*3.,r*5.)));white+=vec3(.5,.06,.3)*vein*.25*smoothstep(.3,.9,r);
      float fib=fbm(vec2(a*9.,q*7.-uT*.12));float tile=step(.12,fract(a*7.64))*step(.14,fract(q*16.-uT*.25));
      vec3 iris=mix(uC*.35,uC*1.9,fib)*(.55+.65*tile);iris+=vec3(1.,.85,.4)*exp(-abs(q-.16)*34.)*1.3;
      vec3 c=mix(white,iris,smoothstep(.37,.35,q));float pw=.1+.035*sin(uT*.7)+uB*.05;float pup=smoothstep(pw+.012,pw-.008,length(p*vec2(1.6,.85)));c=mix(c,vec3(.005,.0,.015),pup);
      c+=vec3(1.)*smoothstep(.04,.0,length(p-vec2(-.1,.13)))*.9;c*=smoothstep(0.,.17,lid-abs(u.y))*.85+.15;
      float rim=exp(-abs(lid-abs(u.y))*26.)*step(abs(u.x),.93);float a2=max(open,rim*.9);c+=uC*rim*1.5;float glow=exp(-max(0.,abs(u.y)-max(lid,0.))*6.)*smoothstep(1.,.55,abs(u.x))*.22;
      gl_FragColor=vec4(mix(uC*.7,c,a2),max(a2,glow));}` });
    const ball = new Mesh(new PlaneGeometry(27, 27), m); this.eye.position.set(0, 4.6, -34); this.eye.add(ball);
    // Halo of feeds: screens orbiting the eye.
    const g = new PlaneGeometry(0.95, 1.7), cols = [0xff2f92, 0x2fe0ff, 0xc6ff3c, 0x9a4dff, 0xffb52f], r = rng(4);
    for (let k = 0; k < 5; k++) { const im = new InstancedMesh(g, new MeshBasicMaterial({ color: new Color(cols[k]).multiplyScalar(0.55), side: DoubleSide, fog: false, transparent: true, opacity: 0.75 }), 12), q = new Object3D(); for (let i = 0; i < 12; i++) { const a = r() * 6.28, R = 13 + r() * 8; q.position.set(Math.cos(a) * R, Math.sin(a) * R * 0.62, r() * 4); q.rotation.set(0, r() * 0.8 - 0.4, a + 1.57); q.scale.setScalar(0.5 + r()); q.updateMatrix(); im.setMatrixAt(i, q.matrix); } const h = new Group(); h.add(im); h.userData.s = (k % 2 ? 1 : -1) * (0.012 + k * 0.004); this.eye.add(h); }
    this.scene.add(this.eye); return m;
  }

  private std(o: object) { return new MeshStandardMaterial({ roughness: 0.85, ...o }); }
  private add(g: BufferGeometry, m: MeshStandardMaterial | MeshBasicMaterial, p: Object3D, x = 0, y = 0, z = 0, shadow = true) { const o = new Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = shadow; p.add(o); return o; }
  private floatY(o: Object3D, a = 0.15, f = 0.6, r = 0) { this.bob.push({ o, y: o.position.y, a, f: f * (0.8 + Math.random() * 0.4), r }); }

  private island(i: Lane, top: number, rock: number, glow: number, prims: Prim[] = [], lumps = 0.012) {
    const g = new Group(); g.position.x = laneX(i);
    const body: Prim[] = [
      { s: 'box', p: [0, -0.28, 0], r: [2.05, 0.28, 2.55], round: 0.22, c: top }, { s: 'ball', p: [0, -0.8, 0], r: [1.75, 0.8, 2.1], c: rock, k: 0.3 },
      { s: 'ball', p: [0.3, -1.6, 0.1], r: [1.0, 1.1, 1.2], c: rock, k: 0.4 }, { s: 'ball', p: [-0.6, -1.4, -0.5], r: [0.6, 0.9, 0.7], c: rock, k: 0.3 }, { s: 'ball', p: [0.35, -2.5, 0.1], r: [0.35, 0.8, 0.4], c: rock, k: 0.3 },
      { s: 'box', op: 'paint', p: [0, -0.12, 0], r: [2.4, 0.2, 2.9], c: top, soft: 0.07 }, ...prims,
    ];
    const mat = this.std({ vertexColors: true, flatShading: i !== 0 }); const m = new Mesh(sculpt(body, 0.11, lumps), mat); m.receiveShadow = true; m.castShadow = true; g.add(m);
    const light = new PointLight(glow, 14, 9, 1.6); light.position.set(0, 2.6, -2.2); g.add(light);
    const pads = {} as Record<Side, MeshBasicMaterial>;
    for (const side of [0, 1] as Side[]) {
      const pm = new MeshBasicMaterial({ color: glow, transparent: true, opacity: 0.32, blending: AdditiveBlending, depthWrite: false }), z = side ? -1.15 : 1.15, x = side ? 0.88 : -0.88;
      const a = new Mesh(new TorusGeometry(0.78, 0.022, 6, 48), pm), b = new Mesh(new TorusGeometry(0.66, 0.01, 6, 48), pm); for (const q of [a, b]) { q.rotation.x = -Math.PI / 2; q.position.set(x, 0.035, z); g.add(q); } pads[side] = pm;
    }
    this.lanes.push({ light, base: 14, mat, pads }); this.islands.push(g); this.scene.add(g); return g;
  }

  // ---------- The Archive ----------
  private osScreen(i: number) {
    const t = canvasTexture(160, 120, () => {}, true), c = (t.image as HTMLCanvasElement).getContext('2d')!; this.screens.push({ c, t, next: 0, i }); return t;
  }
  private drawOs(c: CanvasRenderingContext2D, i: number, n: number) {
    const win = (x: number, y: number, w: number, h: number, title: string, bar = '#3a2fa8') => { c.fillStyle = '#c9c6bd'; c.fillRect(x, y, w, h); c.fillStyle = '#fff'; c.fillRect(x, y, w, 1); c.fillRect(x, y, 1, h); c.fillStyle = '#555'; c.fillRect(x, y + h - 1, w, 1); c.fillRect(x + w - 1, y, 1, h); c.fillStyle = bar; c.fillRect(x + 2, y + 2, w - 4, 10); c.fillStyle = '#fff'; c.font = '8px monospace'; c.fillText(title, x + 5, y + 10); };
    c.fillStyle = ['#1d7a72', '#25235e', '#0b1a0d'][i % 3]; c.fillRect(0, 0, 160, 120);
    if (i % 3 === 0) { for (let k = 0; k < 4; k++) win(12 + ((n + k) % 6) * 12, 10 + ((n + k) % 6) * 10, 84, 46, 'error'); c.fillStyle = '#c9c6bd'; c.fillRect(0, 108, 160, 12); c.fillStyle = '#2f9e44'; c.fillRect(2, 110, 26, 8); }
    if (i % 3 === 1) { win(14, 16, 130, 84, 'downloading_more_ram'); c.fillStyle = '#222'; c.font = '8px monospace'; c.fillText(`${(n * 7) % 100}% complete`, 26, 50); c.fillStyle = '#fff'; c.fillRect(24, 60, 110, 12); c.fillStyle = '#3a2fa8'; for (let k = 0; k < ((n * 7) % 100) / 9; k++) c.fillRect(26 + k * 9.6, 62, 7, 8); }
    if (i % 3 === 2) { c.fillStyle = '#6dff8a'; c.font = '9px monospace'; ['> dial 56k', '> loading meme', '> who is online', '> 1 user (you)', '> guestbook empty', '> bring it back'].forEach((l, k) => c.fillText(l.slice(0, Math.max(0, n * 3 - k * 14) % 90), 8, 18 + k * 16)); if (n % 2) c.fillRect(8, 108, 6, 8); }
  }
  private crt(p: Object3D, x: number, y: number, z: number, s: number, ry: number, i: number) {
    const g = new Group(), beige = this.std({ color: 0xd9ceb0 }), dark = this.std({ color: 0x8e8468 }); g.position.set(x, y, z); g.rotation.y = ry; g.scale.setScalar(s);
    this.add(new BoxGeometry(1.3, 1.08, 0.36), beige, g, 0, 0.62, 0.3); const back = this.add(new CylinderGeometry(0.45, 0.82, 0.75, 4), beige, g, 0, 0.62, -0.22); back.rotation.set(-Math.PI / 2, Math.PI / 4, 0); back.scale.set(1, 1, 0.82);
    this.add(new BoxGeometry(1.08, 0.84, 0.06), dark, g, 0, 0.66, 0.47); this.add(new PlaneGeometry(0.98, 0.74), new MeshBasicMaterial({ map: this.osScreen(i), color: 0xe6e6e6 }), g, 0, 0.66, 0.505, false);
    this.add(new CylinderGeometry(0.28, 0.36, 0.1, 12), dark, g, 0, 0.04, 0.1); p.add(g); return g;
  }
  private archive() {
    const g = this.island(0, 0x5fae3c, 0x6b4c33, 0x9dffa0, [
      { s: 'ball', p: [-1.1, -0.05, -2.1], r: [1.5, 0.75, 0.9], c: 0x4f9e33, k: 0.4 }, { s: 'ball', p: [1.25, -0.1, -2.35], r: [1.1, 0.55, 0.7], c: 0x6fbf45, k: 0.4 },
    ]);
    this.crt(g, -1.2, 0.58, -2.0, 1.15, 0.25, 0); this.crt(g, 0.35, 0.3, -2.4, 0.85, -0.1, 1); this.crt(g, 1.7, 0.05, 0.75, 0.62, -0.55, 2); this.crt(g, -1.78, 0, -0.55, 0.55, 0.7, 1);
    const tower = this.std({ color: 0xcfc4a5 }); const t = this.add(new BoxGeometry(0.42, 0.95, 0.85), tower, g, 1.55, 0.85, -2.1); t.rotation.y = -0.4;
    // a folder tree: pixel-cube trunk and leaves
    const leaf = this.std({ color: 0xffd257, flatShading: true }); for (const [x, z, s] of [[-1.72, 2.1, 0.7], [1.78, 2.05, 0.55]]) { const f = new Group(); f.position.set(x, 0, z); f.scale.setScalar(s); this.add(new BoxGeometry(0.6, 0.42, 0.07), leaf, f, 0, 0.25, 0); this.add(new BoxGeometry(0.24, 0.08, 0.07), leaf, f, -0.18, 0.5, 0); f.rotation.y = x > 0 ? -0.4 : 0.4; g.add(f); }
    const tuft = new InstancedMesh(new ConeGeometry(0.035, 0.2, 4), this.std({ color: 0x8ad957, emissive: 0x3f8a22, emissiveIntensity: 0.6 }), 150), q = new Object3D(), r = rng(9);
    for (let i = 0; i < 150; i++) { const e = i % 3, v = r() * 2 - 1, d = r() * 0.25; q.position.set(e ? (e === 1 ? -1.95 + d : 1.95 - d) : v * 1.8, 0.07, e ? v * 2.3 : 2.4 - d); q.rotation.set(r() * 0.4, r() * 3, r() * 0.4); q.scale.setScalar(0.6 + r() * 0.8); q.updateMatrix(); tuft.setMatrixAt(i, q.matrix); } g.add(tuft);
    // pixel clouds
    const white = this.std({ color: 0xc9d2ee, emissive: 0x8fa4d8, emissiveIntensity: 0.12 }); const bits = ['0011100', '0111110', '1111111'];
    for (const [x, y, z, s] of [[-3.0, 3.3, -4, 0.34], [0.8, 4.3, -5, 0.28], [-2.4, 1.2, 1.2, 0.13]]) { const c = new Group(); bits.forEach((row, j) => [...row].forEach((b, i) => { if (b === '1') this.add(new BoxGeometry(1, 1, 1.4), white, c, i - 3, 2 - j, 0, false); })); c.position.set(x, y, z); c.scale.setScalar(s); g.add(c); this.floatY(c, 0.16, 0.5); }
  }

  // ---------- For You Page ----------
  private fyp() {
    const g = this.island(1, 0x2a2350, 0x17122e, 0xff3cab, [], 0.03);
    const feed = (i: number) => new ShaderMaterial({ side: DoubleSide, uniforms: { uT: this.t, uI: { value: i * 7.3 }, uB: this.beat }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 u;uniform float uT,uI,uB;${HASH}vec3 pal(float t){return .5+.5*cos(6.283*(t+vec3(0.,.36,.64)));}
      void main(){float sc=uT*.35+uI;float k=floor(sc),f=fract(sc);float sw=smoothstep(.82,1.,f);vec2 p=vec2(u.x,u.y-sw);float id=k;if(p.y<0.){p.y+=1.;id+=1.;}
      float s=h(vec2(id,uI));vec2 q=(p-.5)*vec2(1.,1.75);vec3 c=mix(pal(s),pal(s+.33),p.y)*.5;float m=mod(floor(s*40.),4.);float t=uT*3.;
      if(m<1.){c=mix(c,vec3(1.,.95,.4),step(length(q-vec2(0.,.06*abs(sin(t)))),.24));c*=1.-step(length(vec2(abs(q.x)-.085,q.y-.05-.06*abs(sin(t)))),.035);}
      else if(m<2.){float a=atan(q.y,q.x)+uT;c=mix(c,vec3(1.,.3,.6),step(.0,sin(a*8.))*step(length(q),.55)*.7);}
      else if(m<3.){float b=step(abs(fract(q.x*7.)-.5),.32)*step(abs(q.y),.1+.28*h(vec2(floor(q.x*7.),floor(t*2.))));c=mix(c,vec3(.75,1.,.25),b);}
      else{vec2 z=floor(q*9.);c=mix(c,pal(h(z+floor(t))),.75);}
      c=mix(c,vec3(1.),step(abs(p.x-.88),.045)*step(.15,p.y)*step(p.y,.5)*step(.5,fract(p.y*9.)));c=mix(c,vec3(1.),step(p.x,.6)*step(.07,p.x)*step(abs(p.y-.09),.018)*.9);
      c+=step(.985,h(vec2(floor(u.y*40.),floor(uT*9.)+uI)))*.5;gl_FragColor=vec4(c*(1.15+uB*.5),1.);}` });
    const rim = this.std({ color: 0x0c0a16, metalness: 0.6, roughness: 0.3 });
    const phones: [number, number, number, number, number][] = [[-1.15, 1.75, -2.6, 1.15, 0.22], [0.2, 2.35, -3.1, 1.35, 0], [1.55, 1.6, -2.65, 1.0, -0.28], [-2.35, 3.1, -4.2, 1.0, 0.35], [2.45, 3.4, -4.4, 1.05, -0.35], [1.95, 0.95, 0.9, 0.4, -0.5], [-1.98, 1.0, -0.6, 0.45, 0.55]];
    phones.forEach(([x, y, z, s, ry], i) => { const p = new Group(); p.position.set(x, y, z); p.rotation.y = ry; p.scale.setScalar(s); this.add(new BoxGeometry(0.98, 1.72, 0.07), rim, p, 0, 0, 0); const sc = new Mesh(new PlaneGeometry(0.9, 1.6), feed(i)); sc.position.z = 0.04; p.add(sc); g.add(p); this.floatY(p, 0.1 + s * 0.06, 0.8, 0.03); });
    // cracked signage under the floor
    const strip = new MeshBasicMaterial({ color: new Color(0xff3cab).multiplyScalar(1.3) }), cy = new MeshBasicMaterial({ color: new Color(0x2fe0ff).multiplyScalar(1.1) });
    for (const [x, z, w, r, m] of [[0, 2.5, 3.2, 0, strip], [-2.02, 0.2, 3.8, 1.5708, cy], [2.02, 0.2, 3.8, 1.5708, strip]] as const) { const o = this.add(new BoxGeometry(w, 0.045, 0.045), m, g, x, -0.12, z, false); o.rotation.y = r; }
    for (let i = 0; i < 5; i++) { const b = canvasTexture(128, 128, c => { c.font = '104px Anton, Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 12; c.strokeStyle = '#14102b'; c.fillStyle = ['#ff3cab', '#c6ff3c', '#2fe0ff', '#ffd23c', '#ff5a3c'][i]; const t = ['?!', 'W', 'L', 'XD', '100'][i]; if (t === '100') c.font = '74px Anton, Impact, sans-serif'; c.strokeText(t, 64, 70); c.fillText(t, 64, 70); }); const o = this.add(new PlaneGeometry(0.62, 0.62), new MeshBasicMaterial({ map: b, alphaTest: 0.4, side: DoubleSide }), g, [-1.9, 2.2, -0.6, 1.1, -1.7][i], [2.2, 2.3, 3.4, 3.2, 0.5][i], [-1.5, -1.3, -2.6, -2.4, 1.9][i], false); o.rotation.z = (i % 2 ? 1 : -1) * 0.2; this.floatY(o, 0.14, 1.1, 0.15); }
  }

  // ---------- The Edit Zone ----------
  private edit() {
    const g = this.island(2, 0x241d33, 0x120e1f, 0xa34dff, [], 0.02), r = rng(21);
    const win = canvasTexture(64, 128, c => { c.fillStyle = '#0b0816'; c.fillRect(0, 0, 64, 128); for (let y = 3; y < 128; y += 7) for (let x = 4; x < 62; x += 8) if (r() > 0.45) { c.fillStyle = ['#b47bff', '#ff7bd5', '#7b8cff', '#ffdf9b'][(r() * 4) | 0]; c.globalAlpha = 0.35 + r() * 0.65; c.fillRect(x, y, 4, 4); } c.globalAlpha = 1; }, true);
    const tower = new MeshStandardMaterial({ map: win, emissiveMap: win, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.6 });
    const T: [number, number, number, number][] = [[-1.65, -2.35, 0.7, 2.4], [-0.75, -2.75, 0.8, 3.5], [0.25, -2.5, 0.65, 2.7], [1.1, -2.9, 0.85, 4.3], [1.8, -2.2, 0.55, 1.9], [2.6, -3.6, 1.0, 5.2], [-2.5, -3.8, 1.0, 4.4]];
    T.forEach(([x, z, w, h]) => { const b = this.add(new BoxGeometry(w, h, w), tower, g, x, h / 2 - 0.3, z); b.rotation.y = r() * 0.5 - 0.25; });
    const blade = (txt: string, col: string, x: number, y: number, z: number, h: number) => { const t = canvasTexture(64, 256, c => { c.fillStyle = '#0d0818'; c.fillRect(0, 0, 64, 256); c.strokeStyle = col; c.lineWidth = 6; c.strokeRect(5, 5, 54, 246); c.fillStyle = col; c.font = '44px Anton, Impact, sans-serif'; c.textAlign = 'center'; [...txt].forEach((ch, i) => c.fillText(ch, 32, 56 + i * 49)); }); return this.add(new BoxGeometry(0.4, h, 0.06), new MeshBasicMaterial({ map: t, color: 0xdddddd }), g, x, y, z, false); };
    blade('AURA', '#ff5cd6', -1.15, 1.5, -2.12, 1.5); blade('EDIT', '#b98bff', 0.72, 1.95, -2.2, 1.5);
    const line = new MeshBasicMaterial({ color: new Color(0xb45cff).multiplyScalar(1.5) }); for (const x of [-2.02, 2.02]) this.add(new BoxGeometry(0.05, 0.05, 4.6), line, g, x, -0.1, 0, false); this.add(new BoxGeometry(3.6, 0.05, 0.05), line, g, 0, -0.12, 2.52, false);
    for (let i = 0; i < 5; i++) { const d = this.add(new BoxGeometry(0.09, 0.01, 0.5), new MeshBasicMaterial({ color: 0xffe08a }), g, 0, 0.02, -1.8 + i * 0.92, false); d.rotation.y = 0.65; }
    const fog = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms: { uT: this.t, uB: this.beat }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 u;uniform float uT,uB;${HASH}void main(){float f=fbm(vec2(u.x*4.-uT*.14,u.y*2.+uT*.04));float e=smoothstep(0.,.25,u.x)*smoothstep(1.,.75,u.x)*smoothstep(1.,.2,u.y)*smoothstep(0.,.15,u.y);gl_FragColor=vec4(mix(vec3(.4,.1,.85),vec3(1.,.3,.75),u.y+uB*.3),f*e*.75);}` });
    for (const [z, y, w] of [[-1.95, 0.75, 5], [-3.2, 1.2, 7]]) { const f = new Mesh(new PlaneGeometry(w, 2), fog); f.position.set(0, y, z); g.add(f); }
    const speed = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uT: this.t, uB: this.beat }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 u;uniform float uT,uB;${HASH}void main(){float r=floor(u.y*60.);float s=h(vec2(r,3.));float x=fract(u.x*.5+uT*(.4+s*1.6)+s*9.);float a=step(.8,s)*smoothstep(0.,.35,x)*smoothstep(.5,.35,x);gl_FragColor=vec4(vec3(.8,.55,1.3),a*(.35+uB*.5)*smoothstep(0.,.2,u.x)*smoothstep(1.,.8,u.x));}` });
    const sp = new Mesh(new PlaneGeometry(8, 5), speed); sp.position.set(0.3, 2.8, -3.4); g.add(sp);
  }

  private debris() {
    const r = rng(77), m = this.std({ color: 0x2d2453, flatShading: true });
    for (let i = 0; i < 26; i++) { const g = new IcosahedronGeometry(0.14 + r() * 0.5, 0), x = (r() - 0.5) * 30, z = -3 - r() * 14, o = this.add(g, m, this.scene, x, -2.5 + r() * 5 - Math.abs(x) * 0.05, z, false); o.rotation.set(r() * 3, r() * 3, 0); this.floatY(o, 0.3, 0.35, 0.2); }
    const glyph = new MeshBasicMaterial({ color: 0x6a4bd0 }); for (let i = 0; i < 16; i++) this.floatY(this.add(new BoxGeometry(0.12, 0.12, 0.12), glyph, this.scene, (r() - 0.5) * 18, 0.5 + r() * 5, -2 - r() * 7, false), 0.4, 0.5, 0.5);
  }
  /** Hidden until Infinite Groove calls for it. */
  private discoRig() {
    const ball = new Mesh(new IcosahedronGeometry(0.75, 3), new MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.15, flatShading: true, emissive: 0x8a7bff, emissiveIntensity: 0.4 })); this.disco.add(ball); ball.position.y = 5;
    const beam = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uT: this.t }, vertexShader: 'varying vec2 u;varying vec3 c;uniform float uT;void main(){u=uv;c=.5+.5*cos(uT*3.+float(gl_InstanceID)*1.1+vec3(0.,2.1,4.2));gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;varying vec3 c;void main(){gl_FragColor=vec4(c*1.4,u.y*.34*(1.-u.y*.2));}' });
    const cone = new ConeGeometry(0.75, 6.4, 20, 1, true); cone.translate(0, -3.2, 0); const im = new InstancedMesh(cone, beam, 10), q = new Object3D(); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; q.rotation.set(Math.cos(a) * 0.72, 0, Math.sin(a) * 0.72); q.updateMatrix(); im.setMatrixAt(i, q.matrix); } im.position.y = 5; im.frustumCulled = false; this.disco.add(im); this.disco.visible = false; this.scene.add(this.disco);
  }

  relayout(tall: boolean) { layout.gap = tall ? 3.05 : 4.7; layout.scale = tall ? 0.7 : 1; this.islands.forEach((g, i) => { g.position.x = laneX(i); g.scale.set(layout.scale, tall ? 0.8 : 1, layout.scale); }); }
  /** World point the eye should stare at. */
  watch(p: Vector3) { this.look.copy(p); }
  blink() { this.eyeMat.uniforms.uBlink.value = 1; }
  pad(side: Side, lane: Lane, on: number) { this.lanes[lane].pads[side].opacity = on; }

  update(dt: number) {
    this.t.value += dt; const t = this.t.value; this.beat.value *= Math.exp(-6 * dt);
    for (const b of this.bob) { b.o.position.y = b.y + Math.sin(t * b.f * 2 + b.y * 3) * b.a; if (b.r) b.o.rotation.z += Math.cos(t * b.f * 2 + b.y) * b.r * dt; }
    const want = this.look.clone().sub(this.eye.position).normalize(), k = 1 - Math.exp(-5 * dt);
    this.pupil.x += (Math.max(-0.34, Math.min(0.34, want.x * 1.7)) - this.pupil.x) * k; this.pupil.y += (Math.max(-0.13, Math.min(0.1, want.y * 0.45 + 0.02)) - this.pupil.y) * k;
    const u = this.eyeMat.uniforms.uBlink; if (Math.sin(t * 0.83) > 0.9995 || Math.sin(t * 0.57 + 1) > 0.9997) u.value = 1; u.value *= Math.exp(-7 * dt);
    this.eye.children.forEach(c => { if (c.userData.s) c.rotation.z += c.userData.s * dt * (1 + this.beat.value * 8); });
    this.disco.rotation.y += dt * 1.4; this.lanes.forEach((l, i) => { l.light.intensity = l.base * (1 + this.beat.value * (i === 2 ? 1.6 : 0.5)); });
    for (const s of this.screens) if (t > s.next) { s.next = t + 0.35; this.drawOs(s.c, s.i, Math.floor(t / 0.35) + s.i * 5); s.t.needsUpdate = true; }

  }
}
