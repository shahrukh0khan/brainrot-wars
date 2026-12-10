import { HalfFloatType, Vector2, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/** One grading pass holds every screen-space "edit" effect, so cinematics only tween numbers. */
const Edit = {
  uniforms: {
    tDiffuse: { value: null }, uT: { value: 0 }, uAspect: { value: 1 }, uFocus: { value: new Vector2(0.5, 0.5) },
    aberr: { value: 0 }, grain: { value: 0.055 }, vig: { value: 0.55 }, mono: { value: 0 }, lines: { value: 0 }, flash: { value: 0 }, dark: { value: 0 },
    kaleido: { value: 0 }, warm: { value: 0 }, glitch: { value: 0 }, zoom: { value: 0 }, hue: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `
  uniform sampler2D tDiffuse;uniform vec2 uFocus;uniform float uT,uAspect,aberr,grain,vig,mono,lines,flash,dark,kaleido,warm,glitch,zoom,hue;varying vec2 vUv;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){
    vec2 uv=vUv;vec2 d=(uv-uFocus)*vec2(uAspect,1.);
    if(kaleido>0.){float n=1.+floor(kaleido*2.01);vec2 k=abs(fract((uv-.5)*n*.5+.5)*2.-1.);k=mix(uv,k*.5+.25,step(.02,kaleido));uv=mix(uv,k,step(.25,kaleido));}
    uv=uFocus+(uv-uFocus)*(1.-zoom);
    if(glitch>0.){float r=floor(uv.y*26.),t=floor(uT*16.);float g=h(vec2(r,t));uv.x+=step(1.-glitch*.5,g)*(h(vec2(t,r))-.5)*.16*glitch;}
    vec2 o=(uv-uFocus)*(aberr*.03)+vec2(glitch*.006,0.);
    vec3 c=vec3(texture2D(tDiffuse,uv+o).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv-o).b);
    if(hue>0.){float a=hue*6.2831;vec3 k=vec3(.57735);float cs=cos(a),s=sin(a);c=max(vec3(0.),c*cs+cross(k,c)*s+k*dot(k,c)*(1.-cs));}
    float l=dot(c,vec3(.3,.59,.11));
    c=mix(c,vec3(pow(l,1.15)*1.25),mono);
    c=mix(c,vec3(l*1.25,l*.92,l*.62)+c*.28,warm*.6);
    if(lines>0.){float a=atan(d.y,d.x);float b=floor(a*46.);float q=h(vec2(b,floor(uT*14.)));float r=length(d);float m=step(.66,q)*smoothstep(.26+q*.2,.75,r);c=mix(c,vec3(1.),m*lines*.5);}
    float v=smoothstep(1.15,.25,length((vUv-.5)*vec2(min(uAspect,1.5),1.)));c*=mix(1.,v,vig);
    c*=1.-dark;c+=flash*vec3(1.,.96,1.);c+=(h(vUv*917.+fract(uT)*31.)-.5)*grain;
    gl_FragColor=vec4(c,1.);}`,
};

export class Post {
  composer: EffectComposer; bloom: UnrealBloomPass; edit: ShaderPass; private pass: RenderPass; low = false;
  constructor(private r: WebGLRenderer, private scene: Scene, private camera: Camera) {
    this.composer = new EffectComposer(r, new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 }));
    this.pass = new RenderPass(scene, camera); this.bloom = new UnrealBloomPass(new Vector2(4, 4), 0.5, 0.55, 1.02); this.edit = new ShaderPass(Edit);
    for (const p of [this.pass, this.bloom, new OutputPass(), this.edit]) this.composer.addPass(p);
  }
  get u() { return this.edit.uniforms as { [K in keyof typeof Edit.uniforms]: { value: number } } & { uFocus: { value: Vector2 } }; }
  size(w: number, h: number, dpr: number) { this.composer.setPixelRatio(dpr); this.composer.setSize(w, h); this.u.uAspect.value = w / h; }
  render(dt: number) { this.u.uT.value += dt; this.bloom.enabled = !this.low; this.composer.render(dt); }
  reset() { for (const k of ['aberr', 'mono', 'lines', 'flash', 'dark', 'kaleido', 'warm', 'glitch', 'zoom', 'hue'] as const) this.u[k].value = 0; }
}
