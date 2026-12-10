import type gsap from 'gsap';
import { AdditiveBlending, Color, DoubleSide, Group, LatheGeometry, Mesh, MeshPhysicalMaterial, ShaderMaterial, Vector2 } from 'three';
import type { FusionId } from '../../engine/types.ts';
import { dress } from '../materials.ts';
import { sculpt, type Prim } from '../sculpt.ts';
import { Actor, once, wave, type AttackCtx, type Fx } from './Actor.ts';

const SKIN = 0xb4b4b4, HAIR = 0x0b0b0d, SUIT = 0x303036, SHIRT = 0xe4e4e4, TIE = 0x070708;

const geo = () => once('sigma', () => {
  // Head origin is the top of the neck.
  const head: Prim[] = [
    { s: 'cap', p: [0, -0.16, -0.05], q: [0, 0.08, -0.03], r: [0.135, 0.125], c: SKIN },
    { s: 'ball', p: [0, 0.31, -0.02], r: [0.185, 0.215, 0.215], c: SKIN, k: 0.05 },
    { s: 'box', p: [0, 0.17, 0.045], r: [0.142, 0.15, 0.13], round: 0.06, c: SKIN, k: 0.06 },
    // the jaw
    { s: 'cap', p: [0.145, 0.085, -0.005], q: [0.06, 0.0, 0.15], r: [0.05, 0.04], c: SKIN, k: 0.05, m: true },
    { s: 'cap', p: [0.132, 0.22, -0.02], q: [0.145, 0.085, -0.005], r: [0.046, 0.05], c: SKIN, k: 0.05, m: true },
    { s: 'box', p: [0, 0.0, 0.172], r: [0.062, 0.04, 0.04], round: 0.03, c: SKIN, k: 0.05 },
    { s: 'cap', op: 'cut', p: [0, -0.02, 0.222], q: [0, 0.025, 0.224], r: [0.008, 0.004], k: 0.02 },
    { s: 'ball', p: [0.112, 0.222, 0.115], r: [0.05, 0.026, 0.05], rot: [0, 0.4, 0.3], c: SKIN, k: 0.06, m: true },
    { s: 'ball', op: 'cut', p: [0.128, 0.135, 0.185], r: [0.026, 0.06, 0.04], rot: [0, 0.5, -0.35], k: 0.08, m: true },
    { s: 'box', p: [0, 0.322, 0.168], r: [0.132, 0.022, 0.04], round: 0.02, c: SKIN, k: 0.04 },
    { s: 'ball', op: 'cut', p: [0.07, 0.277, 0.215], r: [0.047, 0.024, 0.045], k: 0.025, m: true },
    { s: 'cap', p: [0, 0.31, 0.2], q: [0, 0.205, 0.258], r: [0.02, 0.031], c: SKIN, k: 0.025 },
    { s: 'ball', p: [0.026, 0.196, 0.228], r: [0.021, 0.017, 0.022], c: SKIN, k: 0.015, m: true },
    { s: 'cap', p: [-0.036, 0.118, 0.176], q: [0.042, 0.124, 0.174], r: [0.019, 0.016], c: 0x858585, k: 0.03 },
    { s: 'cap', p: [-0.028, 0.094, 0.178], q: [0.03, 0.096, 0.178], r: [0.021, 0.019], c: 0x8f8f8f, k: 0.03 },
    { s: 'ball', p: [0.19, 0.245, -0.02], r: [0.022, 0.058, 0.038], rot: [0.1, 0.4, -0.1], c: SKIN, k: 0.02, m: true },
    { s: 'ball', op: 'paint', p: [0, 0.02, 0.08], r: [0.2, 0.09, 0.18], c: 0x747474, soft: 0.1 },
    { s: 'cap', op: 'paint', p: [0.026, 0.312, 0.23], q: [0.128, 0.33, 0.17], r: [0.02, 0.013], c: 0x0c0c0c, soft: 0.012, m: true },
    { s: 'cap', op: 'paint', p: [-0.052, 0.104, 0.195], q: [0.06, 0.116, 0.188], r: [0.007, 0.009], c: 0x141414, soft: 0.01 },
    // slick swept-back hair with a high front
    { s: 'ball', p: [0, 0.43, -0.05], r: [0.195, 0.125, 0.215], c: HAIR, k: 0.012 },
    { s: 'ball', p: [0.152, 0.36, -0.07], r: [0.05, 0.12, 0.14], c: HAIR, k: 0.015, m: true },
    { s: 'ball', p: [0, 0.3, -0.17], r: [0.165, 0.19, 0.09], c: HAIR, k: 0.02 },
    ...[-0.13, -0.078, -0.026, 0.026, 0.078, 0.13].map((x): Prim => ({ s: 'cap', p: [x * 0.95, 0.43 - Math.abs(x) * 0.25, 0.135 - Math.abs(x) * 0.45], q: [x * 1.02, 0.61 - Math.abs(x) * 0.7, -0.06], r: [0.034, 0.05], c: HAIR, k: 0.022 })),
  ];
  const eye: Prim[] = [{ s: 'ball', p: [0, 0, 0], r: [0.03, 0.0115, 0.02], c: 0xbdbdbd }, { s: 'ball', op: 'paint', p: [0.002, 0.003, 0.02], r: 0.0145, c: 0x050505, soft: 0.004 }];
  const torso: Prim[] = [
    { s: 'box', p: [0, 1.46, -0.02], r: [0.36, 0.14, 0.15], round: 0.12, c: SUIT, k: 0.1 },
    { s: 'ball', p: [0, 1.3, 0.03], r: [0.35, 0.22, 0.18], c: SUIT, k: 0.1 },
    { s: 'box', p: [0, 1.08, 0], r: [0.25, 0.22, 0.15], round: 0.1, c: SUIT, k: 0.12 },
    { s: 'box', p: [0, 0.88, 0], r: [0.275, 0.12, 0.165], round: 0.08, c: SUIT, k: 0.08 },
    { s: 'ball', p: [0.37, 1.49, -0.03], r: [0.13, 0.11, 0.13], c: SUIT, k: 0.06, m: true },
    { s: 'cap', p: [0, 1.53, -0.02], q: [0, 1.6, -0.03], r: [0.15, 0.135], c: SHIRT, k: 0.02 },
    { s: 'box', p: [0.085, 1.33, 0.185], r: [0.05, 0.22, 0.018], rot: [-0.12, 0.2, -0.3], round: 0.012, c: 0x4a4a52, k: 0.01, m: true },
    { s: 'box', op: 'paint', p: [0.043, 1.43, 0.2], r: [0.07, 0.24, 0.12], rot: [0, 0, -0.3], c: SHIRT, soft: 0.016, m: true },
    { s: 'cap', p: [0, 1.5, 0.155], q: [0, 1.22, 0.205], r: [0.026, 0.036], c: TIE, k: 0.006 },
    { s: 'ball', p: [0, 1.54, 0.14], r: [0.036, 0.034, 0.03], c: TIE, k: 0.006 },
    { s: 'cap', op: 'paint', p: [0, 1.555, 0.15], q: [0, 1.21, 0.22], r: [0.03, 0.044], c: TIE, soft: 0.012 },
    { s: 'ball', p: [0.02, 1.08, 0.152], r: 0.016, c: 0x777777, k: 0.004 },
    { s: 'box', p: [0.2, 1.36, 0.2], r: [0.05, 0.022, 0.012], rot: [0, 0.25, 0.1], round: 0.006, c: SHIRT, k: 0.006 },
  ];
  const leg: Prim[] = [
    { s: 'cap', p: [0, 0, 0], q: [0.03, -0.42, 0], r: [0.13, 0.095], c: 0x26262b },
    { s: 'cap', p: [0.03, -0.42, 0], q: [0.035, -0.76, -0.01], r: [0.095, 0.085], c: 0x26262b, k: 0.03 },
    { s: 'box', p: [0.04, -0.82, 0.06], r: [0.07, 0.045, 0.17], round: 0.04, c: 0x060606, k: 0.015 },
  ];
  const upper: Prim[] = [{ s: 'cap', p: [0, 0, 0], q: [0, -0.34, 0], r: [0.125, 0.095], c: SUIT }, { s: 'ball', p: [0, -0.14, 0], r: [0.12, 0.14, 0.115], c: SUIT, k: 0.04 }];
  const fore: Prim[] = [
    { s: 'cap', p: [0, 0, 0], q: [0, -0.28, 0], r: [0.095, 0.075], c: SUIT },
    { s: 'cap', p: [0, -0.28, 0], q: [0, -0.305, 0], r: [0.068, 0.068], c: SHIRT, k: 0.005 },
    { s: 'ball', p: [0, -0.39, 0], r: [0.06, 0.075, 0.045], c: SKIN, k: 0.015 },
    ...[-0.04, -0.014, 0.014, 0.04].map((x): Prim => ({ s: 'cap', p: [x, -0.43, 0], q: [x * 1.1, -0.51, 0.015], r: [0.018, 0.014], c: SKIN, k: 0.008 })),
    { s: 'cap', p: [0.05, -0.37, 0.02], q: [0.075, -0.44, 0.04], r: [0.02, 0.015], c: SKIN, k: 0.01 },
  ];
  // Ultra: the suit jacket is gone and the hair has stopped obeying gravity.
  const ultraHair: Prim[] = [];
  for (let i = 0; i < 13; i++) { const a = (i / 13) * Math.PI * 2, r = i % 2 ? 0.12 : 0.07, h = 0.3 + ((i * 7) % 5) * 0.035; ultraHair.push({ s: 'cap', p: [Math.sin(a) * r, 0.43, Math.cos(a) * r - 0.05], q: [Math.sin(a) * r * 2.3, 0.43 + h, Math.cos(a) * r * 1.7 - 0.12], r: [0.085, 0.006], c: 0xf2ecff, k: 0.03 }); }
  ultraHair.push({ s: 'ball', p: [0, 0.43, -0.045], r: [0.218, 0.16, 0.235], c: 0xe8dcff, k: 0.05 });
  return { head: sculpt(head, 0.0125), eye: sculpt(eye, 0.006), torso: sculpt(torso, 0.0145), leg: sculpt(leg, 0.026), upper: sculpt(upper, 0.025), fore: sculpt(fore, 0.0165), ultraHair: sculpt(ultraHair, 0.02) };
});

export class Sigma extends Actor {
  id = 'sigma' as const;
  palette = [0x111111, 0xdddddd, 0x777777, 0x9a4dff];
  private torso = new Group(); private head = new Group(); private hair: Mesh; private aura: Mesh; private auraMat: ShaderMaterial;
  private eyes: MeshPhysicalMaterial; private arms: { sh: Group; el: Group; s: number }[] = []; private ultra = 0;
  constructor(fx: Fx) {
    super(fx, 0xffffff, 0.5);
    this.height = 2.3;
    this.look.uMono.value = 1;
    const g = geo();
    const mat = dress(new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 0.2 }), this.look, { bump: 0.0012, scale: 75 });
    this.eyes = dress(new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, emissive: new Color(0xb060ff), emissiveIntensity: 0 }), { ...this.look, uMono: { value: 0 } });
    const mk = (x: keyof ReturnType<typeof geo>, m = mat) => { const o = new Mesh(g[x], m); o.castShadow = o.receiveShadow = true; return o; };
    for (const s of [1, -1]) { const l = mk('leg'); l.position.set(0.125 * s, 0.87, 0); l.scale.x = s; this.body.add(l); }
    this.torso.add(mk('torso'));
    this.head.position.set(0, 1.68, 0); this.head.scale.setScalar(1.12); this.head.add(mk('head'));
    this.hair = mk('ultraHair'); this.hair.scale.setScalar(0.001); this.head.add(this.hair);
    for (const s of [1, -1]) { const e = mk('eye', this.eyes); e.position.set(0.069 * s, 0.283, 0.172); this.head.add(e); }
    this.torso.add(this.head); this.body.add(this.torso);
    for (const s of [1, -1]) {
      const sh = new Group(), el = new Group(); sh.position.set(0.43 * s, 1.48, -0.02); el.position.y = -0.34;
      sh.add(mk('upper'), el); el.add(mk('fore')); this.torso.add(sh); this.arms.push({ sh, el, s });
    }
    this.auraMat = new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      uniforms: { uT: this.look.uTime, uA: { value: 0 } },
      vertexShader: `varying vec2 vU;varying vec3 vN;varying vec3 vV;uniform float uT;void main(){vU=uv;vec3 p=position;p.xz*=1.+.1*sin(p.y*6.-uT*9.)*uv.y;vec4 m=modelViewMatrix*vec4(p,1.);vN=normalMatrix*normal;vV=-m.xyz;gl_Position=projectionMatrix*m;}`,
      fragmentShader: `varying vec2 vU;varying vec3 vN;varying vec3 vV;uniform float uT,uA;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
        void main(){float x=abs(vU.x-.5)*18.;float f=n(vec2(x,vU.y*3.-uT*3.4))*.65+n(vec2(x*2.3,vU.y*7.-uT*6.))*.35;
        float a=smoothstep(vU.y*.95,vU.y*.95+.3,f)*(1.-vU.y)*smoothstep(0.,.08,vU.y);float fr=1.-abs(dot(normalize(vN),normalize(vV)));
        vec3 c=mix(vec3(.45,.08,1.6),vec3(1.5,.9,2.2),smoothstep(.45,.9,f));gl_FragColor=vec4(c,a*uA*(.25+fr*.9));}`,
    });
    const prof = [[0.55, 0], [0.72, 0.4], [0.75, 1.2], [0.6, 2.1], [0.35, 2.9], [0.05, 3.4]].map(([x, y]) => new Vector2(x, y));
    this.aura = new Mesh(new LatheGeometry(prof, 40), this.auraMat); this.aura.visible = false; this.body.add(this.aura);
  }
  protected override onFusion(f: FusionId | null) { this.ultra = f ? 1 : 0; this.size = f ? 1.12 : 1; this.height = f ? 2.75 : 2.3; this.look.uRim.value.set(f ? 0xa34dff : 0xffffff); this.look.uRimPow.value = f ? 1.8 : 0.5; this.look.uMono.value = 1; }
  protected pose(t: number) {
    const p = this.p, u = this.ultra;
    // Slowly turns his face to the camera, holds it, then looks away again.
    const c = (t * 0.13) % 1, look = c < 0.45 ? 1 : c < 0.6 ? 1 - (c - 0.45) / 0.15 : c < 0.9 ? 0 : (c - 0.9) / 0.1, e = look * look * (3 - 2 * look);
    const br = wave(t, 1.3);
    this.torso.scale.set(1 + br * 0.008, 1, 1 + br * 0.012);
    this.torso.rotation.set(-p.hurt * 0.15, -0.28 + e * 0.12 + p.strike * 0.35, 0);
    this.head.rotation.set(-0.06 + e * 0.1 - p.wind * 0.2 - p.hurt * 0.1, (1 - e) * -0.75 * (1 - p.strike) + e * 0.2, e * 0.07);
    for (const { sh, el, s } of this.arms) {
      const raise = s === 1 ? Math.max(p.strike, p.special) : 0, pocket = s === -1 ? 1 - u : 0;
      sh.rotation.set(-raise * 1.5 - pocket * -0.25 - u * 0.1, 0, s * (0.12 + u * 0.22 + p.wind * 0.1 + br * 0.01));
      el.rotation.set(-pocket * 0.75 - raise * 0.12 - u * 0.55 - 0.12, 0, -s * pocket * 0.55);
    }
    this.hair.scale.setScalar(Math.max(0.001, u)); this.hair.rotation.y = wave(t, 11) * 0.02 * u;
    this.eyes.emissiveIntensity = u * (5 + wave(t, 7) * 1.5) + p.wind * 3;
    this.aura.visible = u + p.wind > 0.01; this.auraMat.uniforms.uA.value = Math.max(u * 0.75, p.wind * 0.7) + p.strike * 0.4;
    if (u) this.body.position.y += 0.12 + wave(t, 2) * 0.05;
  }
  /** He does not come to you. The shockwave does. */
  attack(tl: gsap.core.Timeline, c: AttackCtx) {
    const p = this.p;
    tl.to(p, { wind: 1, duration: 0.24, ease: 'power2.out' }, 0).add(() => this.fx.sfx('charge'), 0)
      .to(p, { strike: 1, duration: 0.08, ease: 'power4.out' }, 0.28)
      .add(() => {
        const a = this.at(0.6); this.fx.sfx('aura');
        for (let i = 1; i <= 5; i++) { const v = a.clone().lerp(c.target, i / 5); this.fx.ring(v, i % 2 && c.fused ? 0xa34dff : 0xffffff, 0.5 + i * 0.22 + (c.fused ? 0.4 : 0), 0.34 + i * 0.03, true); }
      }, 0.3)
      .add(() => { this.fx.burst('star', c.target, { n: c.fused ? 30 : 14, speed: 5, color: [0xffffff, 0xa34dff] }); if (c.fused) this.fx.burst('flame', c.target, { n: 22, speed: 3.5, color: [0x9a4dff, 0xff4dd8], up: 2 }); this.fx.sfx(c.fused ? 'bigboom' : 'punch'); c.onHit(); }, 0.42)
      .to(p, { strike: 0, wind: 0, duration: 0.4, ease: 'power2.inOut' }, 0.62);
  }
  /** Freeze frame, adjusts nothing, drops straight through the floor. */
  override defeat() {
    const p = this.p;
    return this.gs().add(() => { this.energy = 0; this.fx.sfx('freeze'); }).to(p, { squash: 0, duration: 0.45 })
      .add(() => this.fx.chunks(this.at(0.2), this.palette, 30, 2.5)).to(p, { lift: -3, duration: 0.45, ease: 'power3.in' });
  }
}
