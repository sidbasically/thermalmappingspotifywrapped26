// Shader + presets, ported verbatim from the original index.html
const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }`;

const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uRes;
uniform float uPhase, uFrame, uFade;
uniform int uMode;
uniform vec2 uOffset, uFlow;
uniform float uRot, uRotWobble, uScale, uStretch;
uniform float uWarp, uWarpScale, uMotion, uSeed;
uniform float uCount, uSpacing, uSize, uBend, uSoft, uBreakup;
uniform float uSmear, uSmearAngle;
uniform float uThresh, uGain, uGamma, uHalo, uHeatNoise;
uniform float uGrain, uGrainSize, uVignette, uBlurGrain;
uniform vec3 uBg;
uniform sampler2D uRamp;

float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float h1(float n){ return fract(sin(n*91.345+uSeed*13.1)*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=.5; } return v; }
float fbm3(vec2 p){ float v=0., a=.55; for(int i=0;i<3;i++){ v+=a*noise(p); p=p*1.9+vec2(1.7,9.2); a*=.45; } return v/0.85; }
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
float screenAdd(float a, float b){ return 1.-(1.-a)*(1.-clamp(b,0.,1.)); }

vec2 L; // looping offset through noise space

// --- 0: stacked crescents (tile 1) ---
float fArcs(vec2 p){
  float v = 0.;
  for(int i=0;i<14;i++){
    float fi = float(i);
    if(fi >= uCount) break;
    float t = fi / max(uCount-1., 1.);
    float w  = uSize * mix(1.0, 0.16, t);
    float cy = -0.55*uSize + fi*uSpacing*mix(1.0, 0.75, t);
    float th = 0.042*uSoft*mix(1.0, 0.6, t);
    float x = p.x / w;
    float y = p.y - cy - uBend*w*x*x;
    float lens = th*(1.0 - 0.6*x*x) + 0.004;
    float g = exp(-y*y/max(lens*lens, 1e-4)) * exp(-pow(abs(x), 2.2));
    g *= mix(1.0, 0.6 + 0.8*fbm(p*vec2(2.5,6.) + L + fi), uBreakup);
    v = max(v, g*mix(1.0, 0.5, t));
  }
  return v;
}

// --- 1: vortex / spiral (tile 2) ---
float fSpiral(vec2 p){
  vec2 q = p; q.x /= max(uStretch, .05);
  float r = length(q), a = atan(q.y, q.x);
  float s = fract(log(r + 1e-3)*uSpacing*6. - a/6.2831853 + uBend);
  float arm = exp(-pow((s-.5)/(0.2*uSoft), 2.));
  float env = exp(-pow(r/uSize, 2.2));
  float rim = exp(-pow((r - uSize*0.82)/(0.09*uSoft*uSize + 1e-3), 2.)) * smoothstep(-0.3, 1.0, sin(a + 0.6));
  float v = arm*env*0.72*smoothstep(0.04, 0.4, r/uSize);
  v = screenAdd(v, rim*0.95);
  v *= mix(1.0, 0.6 + 0.8*fbm(p*2.5 + L), uBreakup);
  return v;
}

// --- 2: bead trail (tile 3) ---
vec2 curve(float t){ return vec2(mix(-1.05, 1.05, t)*uSize*1.35, uBend*0.55*sin(t*3.6 + 0.4) + (t-.5)*0.2); }
float fBeads(vec2 p){
  float v = 0.;
  for(int i=0;i<36;i++){
    float fi = float(i);
    if(fi >= uCount*2.) break;
    float row = mod(fi, 2.);
    float k = floor(fi/2.);
    float t = (k + 0.5*row) / max(uCount-1., 1.);
    if(t > 1.) continue;
    vec2 c = curve(t);
    vec2 tg = normalize(curve(t+0.01) - curve(t-0.01));
    vec2 nm = vec2(-tg.y, tg.x);
    c += nm * row * uSpacing;
    vec2 d = p - c;
    float sz = mix(1.0, 0.55, row) * (0.65 + 0.7*h1(fi));
    float len = 0.075*uSize*sz*(1.0 + 0.35*uSoft);
    float wid = 0.035*uSize*sz*(1.0 + 0.35*uSoft);
    float e = length(vec2(dot(d,tg)/len, dot(d,nm)/wid));
    float g = exp(-e*e*0.9/uSoft);
    float amp = mix(1.0, 0.6, row) * (0.6 + 0.4*h1(fi+7.));
    v = screenAdd(v, g*amp);
  }
  v *= mix(1.0, 0.6 + 0.8*fbm(p*4. + L), uBreakup);
  return v;
}

// --- 3: ribbon with inner beads (tile 4) ---
float fRibbon(vec2 p){
  float k = 1.7/uSize;
  float y0 = uBend*0.45*sin(p.x*k + 0.5);
  float dy = uBend*0.45*k*cos(p.x*k + 0.5);
  float d = (p.y - y0)/sqrt(1. + dy*dy);
  float th = 0.2*uSize*(0.75 + 0.25*sin(p.x*3.1 + 1.))*uSoft;
  float env = exp(-pow(abs(p.x)/(1.15*uSize), 3.));
  float body = exp(-pow(d/th, 2.)) * env * (0.5 + 0.8*fbm(p*3.5 + L));
  float cell = fract(p.x*uCount*0.5/uSize + 0.25*sin(p.y*3.)) - .5;
  float beads = exp(-(pow(cell/(0.2*uSpacing*6.), 2.) + pow(d/(th*0.55), 2.))*1.4) * env * (0.75+0.5*fbm(p*2.+L*1.3+9.));
  float v = body*0.55;
  v = screenAdd(v, beads*0.95);
  return v * mix(1.0, 0.7 + 0.6*fbm(p*3. + L + 3.), uBreakup);
}

// --- 4: liquid field (close-up strip) ---
float fFluid(vec2 p){
  vec2 q = p*0.55/uSize;
  vec2 w1 = vec2(fbm3(q + L), fbm3(q + L + 4.7));
  vec2 w2 = vec2(fbm3(q + 2.0*w1 + vec2(1.7,9.2) + L*0.5), fbm3(q + 2.0*w1 + vec2(8.3,2.8)));
  float v = fbm3(q + uSpacing*8.*w2);
  return smoothstep(0.2, 0.8, v + uBend*0.2*(p.y));
}

float field(vec2 p){
  if(uMode==0) return fArcs(p);
  if(uMode==1) return fSpiral(p);
  if(uMode==2) return fBeads(p);
  if(uMode==3) return fRibbon(p);
  return fFluid(p);
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (gl_FragCoord.xy - 0.5*uRes) / min(uRes.x, uRes.y) * 2.0; // min() keeps shapes in frame on portrait mockups
  L = vec2(cos(uPhase), sin(uPhase)) * uMotion + uFlow;

  p -= uOffset;
  p = rot(uRot + sin(uPhase)*uRotWobble) * p;
  p /= uScale;

  // domain warp (makes everything feel liquid/thermal)
  vec2 wq = p*uWarpScale + uSeed;
  p += (vec2(fbm(wq + L), fbm(wq - L.yx + 5.2)) - 0.5) * uWarp;
  p += (vec2(fbm(wq*2.7 + L*1.7 + 11.), fbm(wq*2.7 - L*1.7 + 3.)) - 0.5) * uWarp * 0.45;

  // directional smear (motion streaks)
  float v = 0.;
  if(uSmear > 0.001){
    vec2 dir = vec2(cos(uSmearAngle), sin(uSmearAngle));
    for(int k=0;k<9;k++){
      float o = (float(k)/8. - .5) * uSmear;
      v += field(p + dir*o) * (1.0 - abs(float(k)/8.-.5));
    }
    v /= 4.5 + 0.5; // sum of tent weights ~ 5
    v *= 1.1;
  } else {
    v = field(p);
  }

  v += (fbm(p*3. + L*0.8 + 17.) - 0.5) * uHeatNoise * smoothstep(0., 0.2, v);
  v = clamp((v - uThresh) * uGain, 0., 1.);
  v = pow(v, uGamma);

  vec3 col = texture(uRamp, vec2(v, .5)).rgb;
  col = mix(uBg, col, smoothstep(0., max(uHalo, 1e-3), v));

  // vignette
  float vig = 1.0 - uVignette*pow(length(uv - .5)*1.35, 2.2);
  col *= vig;

  // film grain (resolution independent)
  float gs = max(uGrainSize * uRes.y/1080., 0.5);
  vec2 gp = floor(gl_FragCoord.xy / gs);
  vec2 fo = vec2(uFrame*17.13, uFrame*3.71);
  float n = (hash(gp + fo) + hash(gp + fo + 31.7) + hash(gp + fo + 71.3)) / 3.0 - 0.5;
  float lum = dot(col, vec3(.299,.587,.114));
  col += n * uGrain * mix(1.0, 0.65, lum*uBlurGrain) * 2.0;

  col *= uFade;
  outColor = vec4(clamp(col,0.,1.), 1.);
}`;

// ---------------------------------------------------------------------------
// Presets (tuned to the reference tiles)
// ---------------------------------------------------------------------------
const MODES = { 'Crescents': 0, 'Vortex': 1, 'Bead trail': 2, 'Ribbon': 3, 'Liquid': 4 };

const BASE = {
  mode: 'Crescents', count: 7, spacing: 0.13, size: 0.75, bend: 0.35, soft: 1, stretch: 1, breakup: 0.3,
  offsetX: 0, offsetY: 0, rotation: 0, scale: 1,
  warp: 0.12, warpScale: 1.6, motion: 0.35, rotWobble: 0.04, seed: 3.1,
  smear: 0, smearAngle: 0,
  thresh: 0.02, gain: 1.1, gamma: 0.9, halo: 0.22, hardness: 0.3,
  grain: 0.06, grainSize: 1.3, vignette: 0.15, blurGrain: 0.5,
  bg: '#1e1e1e',
  blend: 0.45, heatNoise: 0.35, speed: 0.25, motionPreset: 'None', motionAmt: 1, flow: 0, flowAngle: 0,
  duration: 6, fps: 30, fade: true, fadeDur: 0.8, gifWidth: 640,
};

const PRESETS = {
  'Ember Arcs': {
    mode: 'Crescents', count: 7, spacing: 0.19, size: 0.85, bend: 0.55, soft: 1.25, breakup: 0.3,
    offsetX: 0.0, offsetY: -0.05, rotation: 0, scale: 1.15,
    warp: 0.16, warpScale: 1.8, motion: 0.25, smear: 0.16, smearAngle: 0, thresh: 0.04, gain: 1.05, gamma: 1.0, halo: 0.22, hardness: 0.3,
    stops: [[0.00,'#1e1e1e'],[0.10,'#5a2c2a'],[0.24,'#e2776c'],[0.36,'#ff8a73'],[0.46,'#32d97c'],[0.58,'#4fb4ff'],[0.74,'#a6ecff'],[0.88,'#aaa6ff'],[1.00,'#bdb8ff']],
  },
  'Indigo Vortex': {
    mode: 'Vortex', spacing: 0.2, size: 0.95, bend: 0.1, soft: 1.3, stretch: 0.6, breakup: 0.3,
    offsetX: 0.0, offsetY: 0, rotation: -0.6, scale: 1.05,
    warp: 0.2, warpScale: 1.3, motion: 0.3, smear: 0, thresh: 0.04, gain: 1.1, gamma: 0.95, halo: 0.3, hardness: 0.35,
    stops: [[0.00,'#1e1e1e'],[0.12,'#2a1f73'],[0.26,'#4f47d6'],[0.40,'#6f8ff2'],[0.52,'#8fc6f7'],[0.60,'#5b8a24'],[0.68,'#7ea436'],[0.74,'#e6f5d8'],[0.84,'#ffc457'],[1.00,'#ffd98f']],
  },
  'Coral Beads': {
    mode: 'Bead trail', count: 13, spacing: 0.12, size: 1.0, bend: 0.5, soft: 1.15, breakup: 0.15,
    offsetX: 0.0, offsetY: 0.0, rotation: -0.6, scale: 1.05,
    warp: 0.15, warpScale: 1.6, motion: 0.25, smear: 0, thresh: 0.05, gain: 1.15, gamma: 0.9, halo: 0.16, hardness: 0.45,
    stops: [[0.00,'#1e1e1e'],[0.10,'#4a2423'],[0.24,'#f0706a'],[0.50,'#f6806f'],[0.62,'#c58ad0'],[0.74,'#9c9dff'],[1.00,'#aab3ff']],
  },
  'Moss Ribbon': {
    mode: 'Ribbon', count: 6, spacing: 0.13, size: 0.95, bend: 0.85, soft: 1.0, breakup: 0.35,
    offsetX: 0.0, offsetY: 0.0, rotation: -0.7, scale: 1.0,
    warp: 0.15, warpScale: 1.6, motion: 0.3, smear: 0, thresh: 0.03, gain: 1.15, gamma: 0.95, halo: 0.22, hardness: 0.4,
    stops: [[0.00,'#1e1e1e'],[0.10,'#2f3b14'],[0.26,'#6f8d2b'],[0.42,'#7a9a34'],[0.52,'#f07272'],[0.64,'#e88fb0'],[0.74,'#b9b6ff'],[0.84,'#e4e4ff'],[0.92,'#3fc2c9'],[1.00,'#38b6be']],
  },
  'Liquid Thermal': {
    mode: 'Liquid', spacing: 0.3, size: 1.0, bend: 0.4, soft: 1, breakup: 0,
    warp: 0.2, warpScale: 0.8, motion: 0.5, smear: 0, thresh: 0.0, gain: 1.05, gamma: 1.0, halo: 0.02, hardness: 0.15,
    stops: [[0.00,'#1a1626'],[0.14,'#2c2470'],[0.28,'#5f3a34'],[0.40,'#e0736a'],[0.50,'#4f8a2b'],[0.60,'#38d07d'],[0.70,'#5fb0ff'],[0.82,'#a7ecff'],[0.92,'#d4ccff'],[1.00,'#fff1c9']],
  },
};

export { VERT, FRAG, MODES, BASE, PRESETS };
