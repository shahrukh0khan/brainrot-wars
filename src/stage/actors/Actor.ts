import gsap from 'gsap';
import { Group, Mesh, Object3D, Vector3 } from 'three';
import type { CharId, FusionId } from '../../engine/types.ts';
import { makeLook, type Look } from '../materials.ts';

/** What an actor may ask of the world while performing. Implemented by the stage, stubbed for portraits. */
export interface Fx {
  burst(kind: Glyph, at: Vector3, opt?: { n?: number; speed?: number; color?: number[]; size?: number; up?: number; life?: number; gravity?: number; spread?: number }): void;
  chunks(at: Vector3, colors: number[], n?: number, speed?: number): void;
  ring(at: Vector3, color: number, size?: number, dur?: number, vertical?: boolean): void;
  sfx(name: string, v?: number): void;
  ghost(of: Object3D, color: number, life?: number): void;
}
export type Glyph = 'dot' | 'star' | 'heart' | 'skull' | 'L' | 'W' | 'tear' | 'note' | 'flame' | 'petal' | 'square' | 'smoke';

export interface AttackCtx { target: Vector3; onHit: () => void; fused: boolean; heavy: boolean }

/**
 * Base performer. `root` is placed by the stage, `body` carries squash, hops and lunges.
 * Subclasses pose their rig in `pose()` from time plus the tweened values in `p`.
 */
export abstract class Actor {
  root = new Group();
  body = new Group();
  look: Look;
  fusion: FusionId | null = null;
  /** Height of the top of the head, for badges and camera framing. */
  height = 2;
  abstract id: CharId;
  abstract palette: number[];
  /** Tweened pose channels, all 0 at rest. */
  p = { squash: 0, lift: 0, x: 0, z: 0, tilt: 0, spin: 0, wind: 0, strike: 0, hurt: 0, special: 0, win: 0, emerge: 1 };
  t = Math.random() * 10;
  faceY = 0;
  size = 1;
  flatArt = false;
  energy = 1;

  constructor(protected fx: Fx, rim?: number, pow?: number) {
    this.look = makeLook(rim, pow);
    this.root.add(this.body);
  }
  protected abstract pose(t: number, dt: number): void;
  protected onFusion(_f: FusionId | null) {}
  abstract attack(tl: gsap.core.Timeline, c: AttackCtx): void;

  update(dt: number) {
    this.t += dt * this.energy;
    this.look.uTime.value += dt;
    const p = this.p, s = this.size;
    this.body.position.set(p.x, p.lift, p.z);
    const e = p.emerge;
    this.body.scale.set(s * (1 + p.squash * 0.35) * (0.55 + 0.45 * e), s * (1 - p.squash * 0.5) * e, s * (1 + p.squash * 0.35) * (0.08 + 0.92 * e));
    this.body.rotation.set(0, this.faceY + p.spin, p.tilt);
    this.pose(this.t, dt);
  }
  setFusion(f: FusionId | null) { if (f !== this.fusion) { this.fusion = f; this.onFusion(f); } }

  at(y = 0.55) { return this.root.localToWorld(new Vector3(this.p.x, this.p.lift + this.height * y, this.p.z)); }
  /** World direction from this actor to a point, in root space. */
  protected local(v: Vector3) { return this.root.worldToLocal(v.clone()); }

  deploy(): gsap.core.Timeline {
    const p = this.p; p.emerge = 0.001; p.lift = 0.4;
    return gsap.timeline()
      .to(p, { emerge: 1, duration: 0.45, ease: 'back.out(2.2)' })
      .to(p, { lift: 1.1, duration: 0.3, ease: 'power2.out' }, 0)
      .to(p, { lift: 0, duration: 0.2, ease: 'power3.in' }, 0.32)
      .to(p, { squash: 0.55, duration: 0.07 }, 0.5)
      .to(p, { squash: 0, duration: 0.5, ease: 'elastic.out(1.1,.4)' }, 0.57);
  }
  hit(from: Vector3, amount: number): gsap.core.Timeline {
    const p = this.p, dir = Math.sign(this.root.getWorldPosition(new Vector3()).x - from.x) || 1, k = Math.min(1.4, 0.5 + amount * 0.14);
    this.look.uHit.value = 1;
    return gsap.timeline()
      .to(this.look.uHit, { value: 0, duration: 0.22 }, 0.05)
      .to(p, { hurt: 1, tilt: -dir * 0.28 * k, x: dir * 0.3 * k, squash: 0.18, duration: 0.07, ease: 'power4.out' }, 0)
      .to(p, { hurt: 0, tilt: 0, x: 0, squash: 0, duration: 0.5, ease: 'elastic.out(1,.45)' }, 0.16);
  }
  /** Default exit: pixel disintegration. Overridden where a character deserves something dumber. */
  defeat(): gsap.core.Timeline {
    return gsap.timeline()
      .to(this.p, { hurt: 1, squash: -0.12, duration: 0.15 })
      .add(() => { this.fx.chunks(this.at(0.5), this.palette, 60, 3.2); this.fx.sfx('dissolve'); }, 0.15)
      .to(this.look.uDissolve, { value: 1.1, duration: 0.6, ease: 'power1.in' }, 0.12);
  }
  protected gs() { return gsap.timeline(); }
  victory(): gsap.core.Timeline {
    const p = this.p;
    return gsap.timeline().to(p, { win: 1, duration: 0.3 })
      .to(p, { lift: 0.5, duration: 0.22, ease: 'power2.out', yoyo: true, repeat: 5 }, 0);
  }
  dispose() {
    gsap.killTweensOf(this.p); gsap.killTweensOf(this.look.uHit); gsap.killTweensOf(this.look.uDissolve);
    this.root.removeFromParent();
    this.root.traverse(o => {
      const m = o as Mesh;
      if (m.isMesh) for (const x of Array.isArray(m.material) ? m.material : [m.material]) x.dispose();
    });
  }
}

/** Sculpted geometry is expensive; every instance of a character shares it. */
const cache = new Map<string, unknown>();
export function once<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}
export const wave = (t: number, f: number, o = 0) => Math.sin(t * f + o);
