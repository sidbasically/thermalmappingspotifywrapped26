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
uniform sampler2D uRamp, uDraw;
uniform float uDrawAmt;
uniform sampler2D uText;
uniform float uTextOn, uTextHalo, uTextY, uTextMelt;
uniform vec3 uTextCol;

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

// --- 5: concentric rings ---
float fRings(vec2 p){
  vec2 q = p; q.x /= max(uStretch, .05);
  float r = length(q);
  float s = fract(r*uSpacing*8. - uBend + 0.15*fbm(p*2. + L));
  float ring = exp(-pow((s-.5)/(0.18*uSoft), 2.));
  return ring * exp(-pow(r/uSize, 2.2)) * mix(1.0, 0.6 + 0.8*fbm(p*3. + L), uBreakup);
}

// --- 6: metaball blobs ---
float fBlobs(vec2 p){
  float v = 0.;
  for(int i=0;i<18;i++){
    float fi = float(i);
    if(fi >= uCount) break;
    vec2 c = vec2(sin(fi*2.4 + L.x*1.3 + uBend*fi), cos(fi*1.7 + L.y*1.1)) * uSize * vec2(0.9, 0.55);
    float r = uSpacing*(0.6 + 0.7*h1(fi));
    v += r*r / (dot(p-c, p-c) + 1e-3);
  }
  return (1.0 - exp(-v*0.35/uSoft)) * mix(1.0, 0.7 + 0.6*fbm(p*3. + L), uBreakup);
}

// --- 7: stacked sine waves ---
float fWaves(vec2 p){
  float v = 0.;
  for(int i=0;i<18;i++){
    float fi = float(i);
    if(fi >= uCount) break;
    float y0 = (fi - (uCount-1.)*0.5) * uSpacing;
    float dy = p.y - y0 - uBend*0.3*sin(p.x*3./uSize + fi*0.7 + L.x*2.);
    float th = 0.035*uSoft*(1.0 + 0.5*sin(p.x*2. + fi));
    float env = exp(-pow(abs(p.x)/(1.3*uSize), 3.));
    v = screenAdd(v, exp(-dy*dy/(th*th)) * env * (0.55 + 0.45*h1(fi)));
  }
  return v * mix(1.0, 0.6 + 0.8*fbm(p*3. + L), uBreakup);
}

// --- 8: petals / flower ---
float fPetals(vec2 p){
  vec2 q = p; q.x /= max(uStretch, .05);
  float r = length(q), a = atan(q.y, q.x);
  float k = abs(cos(a*uCount*0.5 + L.x*0.3));
  float rr = uSize*(0.35 + 0.65*pow(k, 1. + uBend*3.));
  return smoothstep(rr*(1. + 0.3*uSoft), rr*0.15, r) * (0.55 + 0.45*k) * mix(1.0, 0.6 + 0.8*fbm(p*3. + L), uBreakup);
}

// --- 9: starburst rays ---
float fBurst(vec2 p){
  float r = length(p), a = atan(p.y, p.x);
  float ray = pow(abs(cos(a*uCount*0.5 + 0.4*fbm(vec2(a*2., r) + L))), 6./uSoft);
  float v = ray*exp(-r/(uSize*0.6)) + exp(-pow(r/(uSize*(0.2 + uSpacing*0.5)), 2.));
  return clamp(v, 0., 1.) * mix(1.0, 0.6 + 0.8*fbm(p*3. + L), uBreakup);
}

float shape(vec2 p){
  if(uMode==0) return fArcs(p);
  if(uMode==1) return fSpiral(p);
  if(uMode==2) return fBeads(p);
  if(uMode==3) return fRibbon(p);
  if(uMode==4) return fFluid(p);
  if(uMode==5) return fRings(p);
  if(uMode==6) return fBlobs(p);
  if(uMode==7) return fWaves(p);
  if(uMode==8) return fPetals(p);
  if(uMode==9) return fBurst(p);
  return 0.; // 10: drawing only
}

// pen layer: sampled in the warped space so drawings pick up turbulence and smear
float field(vec2 p){
  vec2 uv = p * min(uRes.x, uRes.y) / uRes * 0.5 + 0.5;
  return screenAdd(shape(p), texture(uDraw, uv).r * uDrawAmt);
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (gl_FragCoord.xy - 0.5*uRes) / min(uRes.x, uRes.y) * 2.0; // min() keeps shapes in frame on portrait mockups
  L = vec2(cos(uPhase), sin(uPhase)) * uMotion + uFlow;
  vec2 pScreen = p; // text ignores the shape's offset/rotation/scale

  p -= uOffset;
  p = rot(uRot + sin(uPhase)*uRotWobble) * p;
  p /= uScale;

  // domain warp (makes everything feel liquid/thermal)
  vec2 pPreWarp = p;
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

  // text layer: R = sharp glyphs, G = blurred halo. The halo pulls heat toward one level, so the glow
  // takes that band's palette colour; the warp offset makes the letters melt with the turbulence.
  vec2 tt = vec2(0.);
  if(uTextOn > 0.5){
    float ax = uRes.x / min(uRes.x, uRes.y);
    vec2 q = pScreen + (p - pPreWarp) * uTextMelt;
    tt = texture(uText, vec2(q.x, (q.y - uTextY) * 1.7777778) / (2.0*ax) + 0.5).rg;
    v = mix(v, uTextHalo, tt.g);
  }

  vec3 col = texture(uRamp, vec2(v, .5)).rgb;
  col = mix(uBg, col, smoothstep(0., max(uHalo, 1e-3), v));
  col = mix(col, uTextCol, smoothstep(0.3, 0.7, tt.r));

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
const MODES = { 'Crescents': 0, 'Vortex': 1, 'Bead trail': 2, 'Ribbon': 3, 'Liquid': 4, 'Rings': 5, 'Blobs': 6, 'Waves': 7, 'Petals': 8, 'Starburst': 9, 'Drawing only': 10 };

// Classic thermal palettes for the newer presets
const IRON = [[0.00,'#120c1e'],[0.14,'#3a1061'],[0.30,'#8a1f6e'],[0.46,'#d8433b'],[0.62,'#f5872b'],[0.78,'#ffc53d'],[0.90,'#fff07a'],[1.00,'#fffbe6']];
const ARCTIC = [[0.00,'#0b1020'],[0.16,'#13306b'],[0.34,'#1f6fd1'],[0.52,'#2fd0e0'],[0.68,'#a8f3e8'],[0.82,'#f0fff9'],[0.92,'#ffd27a'],[1.00,'#ff8a5c']];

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
  drawAmt: 1, brushSize: 0.08, brushHeat: 0.15, cooling: 0,
  textOn: false, text: '2026WRAPPED', textSize: 0.42, textSlant: 0.22, textCondense: 0.78, textTrack: -0.02,
  textHaloSize: 0.05, textHaloHeat: 0.14, textMelt: 1, textY: 0, textColor: '#141414',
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
  'Heat Rings': {
    mode: 'Rings', spacing: 0.32, size: 0.9, bend: 0, soft: 1.1, stretch: 1.25, breakup: 0.25,
    warp: 0.18, warpScale: 1.4, motion: 0.35, thresh: 0.03, gain: 1.1, gamma: 0.9, halo: 0.2, hardness: 0.35,
    stops: IRON,
  },
  'Lava Blobs': {
    mode: 'Blobs', count: 7, spacing: 0.3, size: 0.95, bend: 0.6, soft: 1.4, breakup: 0.2,
    warp: 0.12, warpScale: 1.6, motion: 0.6, thresh: 0.05, gain: 1.15, gamma: 0.9, halo: 0.15, hardness: 0.4,
    stops: IRON,
  },
  'Signal Waves': {
    mode: 'Waves', count: 9, spacing: 0.11, size: 0.9, bend: 0.8, soft: 1.2, breakup: 0.25,
    rotation: -0.25, warp: 0.14, warpScale: 1.6, motion: 0.3, smear: 0.1, thresh: 0.03, gain: 1.1, gamma: 0.95, halo: 0.2, hardness: 0.35,
    stops: ARCTIC,
  },
  'Solar Petals': {
    mode: 'Petals', count: 6, spacing: 0.2, size: 0.8, bend: 0.4, soft: 1.2, stretch: 1, breakup: 0.3,
    warp: 0.15, warpScale: 1.5, motion: 0.3, thresh: 0.02, gain: 1.1, gamma: 0.9, halo: 0.2, hardness: 0.35,
    stops: [[0.00,'#1e1e1e'],[0.12,'#4a1f2a'],[0.28,'#e2556c'],[0.44,'#ff9a5a'],[0.58,'#ffd86b'],[0.72,'#9cf08a'],[0.86,'#7ad7ff'],[1.00,'#e6f4ff']],
  },
  'Flare Burst': {
    mode: 'Starburst', count: 14, spacing: 0.3, size: 0.85, soft: 1.2, breakup: 0.2,
    warp: 0.1, warpScale: 1.6, motion: 0.3, thresh: 0.04, gain: 1.05, gamma: 1, halo: 0.25, hardness: 0.3,
    stops: ARCTIC,
  },
  'Hand Drawn': {
    mode: 'Drawing only', warp: 0.12, warpScale: 1.8, motion: 0.35, smear: 0.08, thresh: 0.02, gain: 1.2, gamma: 0.9, halo: 0.18, hardness: 0.35,
    stops: [[0.00,'#1e1e1e'],[0.10,'#5a2c2a'],[0.24,'#e2776c'],[0.36,'#ff8a73'],[0.46,'#32d97c'],[0.58,'#4fb4ff'],[0.74,'#a6ecff'],[0.88,'#aaa6ff'],[1.00,'#bdb8ff']],
  },
  'Wrapped Aurora': {
    mode: 'Liquid', spacing: 0.32, size: 1.0, bend: 0.3, soft: 1, breakup: 0, warp: 0.22, warpScale: 0.9, motion: 0.45,
    thresh: 0.0, gain: 1.0, gamma: 1.0, halo: 0.02, hardness: 0.15, blend: 0.5, bg: '#2a1f73',
    textOn: true, textHaloHeat: 0.1,
    stops: [[0.00,'#2a1f73'],[0.14,'#5b4fd6'],[0.28,'#7fb2e8'],[0.42,'#a8d8f0'],[0.56,'#5b8a24'],[0.68,'#7ea436'],[0.80,'#b9d3c9'],[0.92,'#f2c98f'],[1.00,'#ffe0b0']],
  },
  // Looks for the reference-inspired templates
  'Cura Haze': {
    mode: 'Liquid', spacing: 0.3, size: 1.0, bend: 0.4, soft: 1, breakup: 0, warp: 0.25, warpScale: 0.8, motion: 0.5,
    thresh: 0.0, gain: 0.9, gamma: 1.2, halo: 0.3, hardness: 0.2,
    stops: [[0.00,'#1d1830'],[0.18,'#7d6fb8'],[0.34,'#c9a6e0'],[0.46,'#ffb27a'],[0.58,'#ff5a2a'],[0.70,'#d62a1f'],[0.84,'#6a1a1c'],[1.00,'#120d14']],
  },
  'Prism Bands': {
    mode: 'Waves', count: 5, spacing: 0.28, size: 1.3, bend: 0.2, soft: 1.4, breakup: 0.2, warp: 0.1, warpScale: 1.4, motion: 0.35,
    thresh: 0.03, gain: 1.05, gamma: 1, halo: 0.3, hardness: 0.25,
    stops: [[0.00,'#0d0a12'],[0.20,'#2b2d8f'],[0.36,'#7b5cff'],[0.50,'#ff5fa2'],[0.64,'#ffb36b'],[0.78,'#ffe9a0'],[0.90,'#7fd6ff'],[1.00,'#1a1030']],
  },
  'Acid Lime': {
    mode: 'Blobs', count: 9, spacing: 0.22, size: 1.1, soft: 1.3, breakup: 0.3, warp: 0.15, warpScale: 1.4, motion: 0.6,
    thresh: 0.04, gain: 1.2, gamma: 0.9, halo: 0.35, hardness: 0.2, bg: '#e8ec3a',
    stops: [[0.00,'#e8ec3a'],[0.20,'#d9e83a'],[0.40,'#f5a52a'],[0.55,'#ff4d2e'],[0.70,'#a9a6a0'],[0.85,'#e6e3dc'],[1.00,'#f0f5b0']],
  },
  'Neon Red': {
    mode: 'Liquid', spacing: 0.35, size: 1.1, bend: 0.6, warp: 0.25, warpScale: 1.0, motion: 0.5,
    thresh: 0.02, gain: 1.2, gamma: 0.85, halo: 0.3, hardness: 0.25,
    stops: [[0.00,'#2a0205'],[0.25,'#8c0b10'],[0.50,'#e8262c'],[0.70,'#ff8a2a'],[0.85,'#ffd23f'],[1.00,'#fff6c2']],
  },
};

export { VERT, FRAG, MODES, BASE, PRESETS };
