import { CanvasTexture, Color, LinearFilter, NearestFilter, SRGBColorSpace, type Material, type Texture } from 'three';

/** Per-actor uniforms shared by all of its materials. */
export interface Look {
  uTime: { value: number }; uHit: { value: number }; uDissolve: { value: number }; uGlitch: { value: number };
  uRim: { value: Color }; uRimPow: { value: number }; uHue: { value: number }; uMono: { value: number }; uGlow: { value: Color };
}
export const makeLook = (rim = 0x8a5cff, pow = 0.9): Look => ({
  uTime: { value: 0 }, uHit: { value: 0 }, uDissolve: { value: 0 }, uGlitch: { value: 0 },
  uRim: { value: new Color(rim) }, uRimPow: { value: pow }, uHue: { value: 0 }, uMono: { value: 0 }, uGlow: { value: new Color(0x9a4dff) },
});

const NOISE = `
float bwH(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float bwN(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(bwH(i),bwH(i+vec3(1,0,0)),f.x),mix(bwH(i+vec3(0,1,0)),bwH(i+vec3(1,1,0)),f.x),f.y),
mix(mix(bwH(i+vec3(0,0,1)),bwH(i+vec3(1,0,1)),f.x),mix(bwH(i+vec3(0,1,1)),bwH(i+1.),f.x),f.y),f.z);}`;

/** Adds rim light, hit flash, dissolve, glitch, hue shift, monochrome and procedural surface bump to a stock material. */
export function dress<M extends Material>(mat: M, look: Look, opt: { bump?: number; scale?: number; flat?: boolean } = {}): M {
  const lit = 'roughness' in mat;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, look);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObj;uniform float uTime,uGlitch;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vObj=position;
        if(uGlitch>0.){float t=floor(uTime*14.);float s=floor((modelMatrix*vec4(position,1.)).y*9.);
        float h=fract(sin(s*91.7+t*47.3)*4375.5);transformed.x+=(h-.5)*step(.55,h)*uGlitch*1.4;transformed.z+=(fract(h*13.)-.5)*step(.7,h)*uGlitch;}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObj;uniform float uTime,uHit,uDissolve,uGlitch,uRimPow,uHue,uMono;uniform vec3 uRim,uGlow;${NOISE}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float bwD=0.;if(uDissolve>0.){bwD=bwH(floor(vObj*13.)+3.)*.75+clamp(vObj.y*.12,0.,.25);if(bwD<uDissolve)discard;}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${opt.bump ? `{float b=bwN(vObj*${(opt.scale ?? 30).toFixed(1)})+.5*bwN(vObj*${((opt.scale ?? 30) * 2.7).toFixed(1)});
        vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);vec3 r1=cross(sy,normal),r2=cross(normal,sx);float det=dot(sx,r1);
        vec3 g=sign(det)*(dFdx(b)*r1+dFdy(b)*r2);normal=normalize(abs(det)*normal-${(opt.bump).toFixed(4)}*g);}` : ''}`)
      .replace('#include <opaque_fragment>', `
        if(uHue>0.){float a=uHue*6.2831+vObj.y*2.2;vec3 k=vec3(.57735);float c=cos(a),s=sin(a);outgoingLight=max(vec3(0.),outgoingLight*c+cross(k,outgoingLight)*s+k*dot(k,outgoingLight)*(1.-c));}
        if(uMono>0.){float l=dot(outgoingLight,vec3(.3,.59,.11));outgoingLight=mix(outgoingLight,vec3(mix(l,smoothstep(.0,.8,l),.55)*1.12),uMono);}
        ${lit && !opt.flat ? `{float fr=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.6);outgoingLight+=uRim*fr*uRimPow;}` : ''}
        if(uGlitch>0.){float h=fract(sin(floor(vObj.y*20.)*3.1+floor(uTime*12.))*777.);outgoingLight=mix(outgoingLight,h>.9?vec3(1.6,.1,1.5):vec3(.1,1.5,1.4),step(1.-uGlitch*.6,h));}
        outgoingLight=mix(outgoingLight,vec3(1.5),uHit);
        if(uDissolve>0.)outgoingLight+=uGlow*3.*step(bwD,uDissolve+.06);
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `bw${lit}${opt.bump}${opt.scale}${opt.flat}`;
  return mat;
}

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, pixel = false): CanvasTexture {
  const el = document.createElement('canvas'); el.width = w; el.height = h;
  draw(el.getContext('2d')!);
  const t = new CanvasTexture(el); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  if (pixel) { t.magFilter = NearestFilter; t.minFilter = NearestFilter; t.generateMipmaps = false; }
  return t;
}
export const smoothTex = (t: Texture) => { t.minFilter = LinearFilter; t.generateMipmaps = false; return t; };
