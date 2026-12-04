// WebGL2 renderer. Passes:
//   0. background (depth of field): the far and mid parallax layers are lit into their own targets and gaussian
//              blurred (far wide, mid light), so the playfield stays pixel-sharp and the city behind melts into soft light.
//   1. scene:  composite blurred background + play layer + dynamic layer + front layer, light every pixel (falloff,
//              cones, 2D shadows), add haze in-scatter and rain that only shows where light reaches. HDR target.
//              Alpha carries keepHue (how much a pixel keeps its colour under the Sandevistan grade).
//   2. reflect: wet surfaces mirror the lit scene above their surface line, with ripples and fresnel.
//   2b. ghost: in time slow, a little of the previous frame (reprojected by the camera move) is blended in.
//   3. bloom:  soft-knee bright pass at half res, then a 5-level gaussian pyramid (half to 1/32 res): a tight core
//              plus wide, smooth halos, sampled at sub-pixel positions in the final pass.
//   4. final:  screen shake, tonemap, grade, Sandevistan green grade (frame.slow), vignette, ordered dither +
//              palette quantize, HUD (never shaken or graded), integer upscale.
import { W, H, ART, PC } from './core.js';
import { refineLegacy, upscaleLayer } from './painter.js';
import { getPaletteLUT } from './pc-palette.js';

const RW = W * ART, RH = H * ART; // render size in art px

export const MAX_LIGHTS = 24;

const VS = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main(){ vUv = aPos*0.5+0.5; gl_Position = vec4(aPos,0.,1.); }`;

const SCENE_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uFar, uMid, uPlay, uPlayX, uFront, uFrontX, uDyn, uDynX;
uniform vec2 uCam, uRoom, uFarSize, uMidSize, uScreen;
uniform float uFarP, uMidP, uTime, uIndoor, uRain, uSlow;
uniform float uS, uPlayS, uFrontS, uFarS, uMidS; // art px per world px: the frame, then each layer's own scale
uniform sampler2D uBgFar, uBgMid;
uniform sampler2D uLHard, uLSoft, uLAir; // world-res light buffers (pass 0b), bilinear
uniform float uLScale;
// pixelcore normals: per art px facing of the play and front layers (RG8, 0.5 = flat), and the lamp-weighted direction
// toward the light per world px (pass 0b, xy encoded 0.5 + 0.5 v; length = how much the light comes from one side)
uniform sampler2D uPlayN, uFrontN, uLDirT;
uniform float uPlayHasN, uFrontHasN, uPC, uPCView; // uPCView (?pcview=1 normals, 2 light direction): debug
uniform vec2 uNK; // x: how hard a lamp models a turned px, y: how much the ambient favours up-facing px
uniform vec3 uAmbient, uSkyTint;
uniform int uNumLights;
uniform vec2 uLPos[${MAX_LIGHTS}];
uniform vec3 uLCol[${MAX_LIGHTS}];
uniform float uLRad[${MAX_LIGHTS}];
uniform vec2 uLDir[${MAX_LIGHTS}];
uniform float uLCone[${MAX_LIGHTS}];
uniform float uLHaze[${MAX_LIGHTS}];
uniform float uLShadow[${MAX_LIGHTS}];

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }

float occ(vec2 wp){
  if (wp.x < 0. || wp.y < 0. || wp.x >= uRoom.x || wp.y >= uRoom.y) return 0.;
  return texelFetch(uPlayX, ivec2(floor(wp * uPlayS)), 0).a;
}

float coneMask(int i, vec2 d, float soft){
  if (uLCone[i] < -0.5) return 1.;
  float c = dot(normalize(d + 1e-4), uLDir[i]);
  return smoothstep(uLCone[i] - 0.04 - soft, uLCone[i] + 0.22 + soft * 0.5, c);
}

float attenS(int i, vec2 wp, float soft){
  vec2 d = wp - uLPos[i];
  float dist = length(d);
  float f = clamp(1. - dist / uLRad[i], 0., 1.);
  // long soft tail so light pools on the ground under a lamp, hot core near the source
  return (f * f * 0.6 + f * 0.4) * coneMask(i, d, soft);
}
float atten(int i, vec2 wp){ return attenS(i, wp, 0.); }

float hazeAtten(int i, vec2 wp){
  vec2 d = wp - uLPos[i];
  float f = clamp(1. - length(d) / uLRad[i], 0., 1.);
  return f * f * f * coneMask(i, d, 0.3);
}

float shadow(int i, vec2 wp){
  if (uLShadow[i] < 0.5) return 1.;
  vec2 lp = uLPos[i];
  vec2 d = lp - wp;
  float len = length(d);
  if (len < 3.) return 1.;
  vec2 st = d / len;
  float s = 1.;
  vec2 p = wp + st * 2.5;
  float stepLen = max(2., len / 28.);
  for (int k = 0; k < 28; k++) {
    if (length(lp - p) < 3.) break;
    if (occ(p) > 0.5) { s *= 0.12; break; }
    p += st * stepLen;
  }
  return s;
}

// px and size in world px; ls = the layer's art scale
vec4 tex(sampler2D t, vec2 px, vec2 size, float ls){
  if (px.x < 0. || px.y < 0. || px.x >= size.x || px.y >= size.y) return vec4(0.);
  return texelFetch(t, ivec2(floor(px * ls)), 0);
}

vec2 nrmAt(sampler2D t, vec2 px, vec2 size, float ls){
  if (px.x < 0. || px.y < 0. || px.x >= size.x || px.y >= size.y) return vec2(0.);
  return (texelFetch(t, ivec2(floor(px * ls)), 0).rg * 255. - 128.) / 127.;
}

void main(){
  vec2 sa = floor(vec2(gl_FragCoord.x, uScreen.y - gl_FragCoord.y)) + 0.5; // art px on screen, top-left origin
  vec2 s = sa / uS;                                                         // the same point in world px
  vec2 wp = uCam + s;

  // Light reaching this point in open air (for haze and rain), and on surfaces: computed per world px in pass 0b
  // (lights are soft and low-frequency; per art px it was 9x the shadow marching) and filtered up.
  vec2 suv = gl_FragCoord.xy / uScreen;
  vec3 air = texture(uLAir, suv).rgb * uLScale;

  // Background (far + mid parallax), lit and gaussian blurred in pass 0 at world res. Mid is premultiplied.
  vec3 col = texture(uBgFar, suv).rgb;
  vec4 mb = texture(uBgMid, suv);
  col = col * (1. - mb.a) + mb.rgb;

  // Near group: play layer, dynamic actors, front layer. Fully lit with shadows.
  vec4 play = tex(uPlay, wp, uRoom, uPlayS);
  vec4 playX = tex(uPlayX, wp, uRoom, uPlayS);
  vec4 dyn = texelFetch(uDyn, ivec2(sa), 0);
  vec4 dynX = texelFetch(uDynX, ivec2(sa), 0);
  vec4 front = tex(uFront, wp, uRoom, uFrontS);
  vec4 frontX = tex(uFrontX, wp, uRoom, uFrontS);

  vec3 alb = play.rgb; float a = play.a; float emis = playX.r; bool isActor = false;
  // keepHue (scene alpha): how much this pixel keeps its own colour under the Sandevistan grade. Emissive actors
  // and effects (afterimages, slash arcs) keep the most, emissive set dressing (signs) a little.
  float keepHue = play.a * playX.r * 0.35;
  if (dyn.a > 0.) { alb = mix(alb, dyn.rgb, dyn.a); a = max(a, dyn.a); emis = mix(emis, dynX.r, dyn.a); isActor = dyn.a > 0.5; keepHue = max(keepHue, max(dynX.r, dynX.g) * dyn.a); } // dyn G = keep-hue mask (Kit keeps his colours in time slow)
  if (front.a > 0.) { alb = mix(alb, front.rgb, front.a); a = max(a, front.a); emis = mix(emis, frontX.r, front.a); isActor = isActor && front.a < 0.5; keepHue = mix(keepHue, frontX.r * 0.35, front.a); }

  if (a > 0.) {
    vec2 nn = vec2(0.);
    if (uPC > 0.5 && !isActor) {
      if (front.a > 0.5) { if (uFrontHasN > 0.5) nn = nrmAt(uFrontN, wp, uRoom, uFrontS); }
      else if (uPlayHasN > 0.5) nn = nrmAt(uPlayN, wp, uRoom, uPlayS);
    }
    vec3 L = uAmbient * (1. - uNK.y * nn.y);
    vec3 rim = vec3(0.);
    bool backWall = !isActor && playX.a < 0.5 && front.a < 0.5 && playX.g < 0.01;
    float soft = backWall ? 0.45 : 0.;
    float kWall = backWall ? 0.68 : 1.; // art scale: back walls a little brighter so their 1 art px detail reads
    vec3 lamp = (backWall ? texture(uLSoft, suv).rgb * kWall : texture(uLHard, suv).rgb) * uLScale;
    // a px turned toward where its light comes from takes more of it, one turned away less (pixelcore law 3)
    if (uPC > 0.5) lamp *= max(0.1, 1. + uNK.x * dot(nn, texture(uLDirT, suv).xy * 2. - 1.));
    L += lamp;
    if (isActor) for (int i = 0; i < ${MAX_LIGHTS}; i++) {
      if (i >= uNumLights) break;
      float at = attenS(i, wp, 0.);
      if (at <= 0.) continue;
      {
        // Rim: actor edge facing the light catches it.
        vec2 dir = normalize(uLPos[i] - wp);
        vec2 q = sa + dir * 1.5 * uS;
        float edge = 1. - texelFetch(uDyn, ivec2(q), 0).a;
        rim += uLCol[i] * edge * clamp(at * 3.5, 0., 1.) * 0.9;
      }
    }
    vec3 lit = alb * L + alb * rim + alb * emis * 1.6;
    if (uPCView > 0.5) lit = uPCView < 1.5 ? vec3(nn * 0.5 + 0.5, 0.5) : vec3(texture(uLDirT, suv).xy, 0.5);
    col = mix(col, lit, a);
  }

  // Haze in-scatter: light glows in the rain.
  // Actors take a third of it: haze over a figure flattened its ink outline into the backdrop's value (Dec 4 contrast
  // check, thugs in front of the lit 1-1 stalls).
  col += air * (a > 0. && isActor ? 0.05 : 0.16);

  // Rain at art res, four depths. Far drops are 1 art px hairlines, short and dim; near drops are longer, 2 px wide
  // with a bright head and a tail that fades up; the nearest layer is a few big soft streaks past the lens. Every
  // column runs on a slant (wind from the right), speed and length grow with nearness. uTime is world time, so drops
  // crawl in time slow and their streaks shorten toward dots. Rain shows mainly where light reaches.
  float rain = 0.;
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    float colw = (4. + fk * 3.) * uS / 3. * 3.;       // art px between columns: denser far away
    float slant = 0.16 + fk * 0.035;
    vec2 rp = sa + vec2(sa.y * slant, 0.);
    float cx = floor((rp.x + fk * 113.) / colw);
    float h = hash(vec2(cx, fk + 7.));
    if (h > 0.62 - fk * 0.12) continue;
    float speed = (230. + fk * 150. + h * 70.) * uS;
    float period = (60. + h * 110. + fk * 30.) * uS;
    float y = mod(rp.y - uTime * speed + h * 977., period);
    float len = (4. + fk * 5.5 + h * 3.) * uS * mix(1., 0.25, uSlow);
    float wid = k < 2 ? 1. : 2.;                        // art px wide
    float xin = mod(rp.x + fk * 113., colw) - colw * 0.5;
    if (abs(xin) > wid * 0.5) continue;
    if (y > len) continue;
    float head = y / len;                               // 0 at the tail, 1 at the head
    float b = (0.25 + 0.75 * head * head) * (0.22 + fk * 0.22);
    if (k == 3) b *= 0.55;                              // lens layer: big and faint
    rain += b;
  }
  // Splashes: where rain lands on a solid top, a short-lived crown of droplets jumps up and falls (per 7 art px cell,
  // random period), and wet ground gets expanding ripple rings.
  float splash = 0.;
  if (uIndoor < 0.5 && a < 0.5) {
    // the surface below this px within 3 world px
    float sy = -1.;
    for (int q = 1; q <= 3; q++) { if (occ(wp + vec2(0., float(q))) > 0.5) { sy = floor(wp.y) + float(q); break; } }
    if (sy > 0.) {
      float cw = 7.;
      float cell = floor(sa.x / cw);
      for (int c = -1; c <= 1; c++) {
        float ci = cell + float(c);
        float hh = hash(vec2(ci, 3.1));
        float P = 0.45 + hh * 0.9;
        float age = mod(uTime + hh * 7.3, P);
        if (age > 0.22) continue;
        float x0 = (ci + 0.5) * cw;
        float surf = (sy - uCam.y) * uS;                 // art y of the surface on screen
        for (int d = 0; d < 3; d++) {
          float fd = float(d) - 1.;
          float vx = fd * (28. + hh * 20.) * uS / 3., vy = (70. + hash(vec2(ci, fd)) * 40.) * uS / 3.;
          vec2 dp = vec2(x0 + vx * age * 3., surf - 1. - vy * age * 3. + 900. * uS / 3. * age * age);
          if (dp.y > surf - 0.5) continue;
          vec2 dd = abs(sa - dp);
          if (dd.x < 0.75 && dd.y < 0.75) splash += (1. - age / 0.22) * 0.9;
        }
      }
    }
  }
  float ripple = 0.;
  if (uIndoor < 0.5 && playX.g > 0.01 && playX.b * 255. < 8.) {
    float cw = 23.;
    vec2 cell = floor(vec2(sa.x / cw, wp.y / 3.));
    for (int c = -1; c <= 1; c++) {
      float ci = cell.x + float(c);
      float hh = hash(vec2(ci, cell.y + 5.));
      float P = 0.6 + hh * 1.1;
      float age = mod(uTime + hh * 9.1, P) / P;
      if (age > 0.55) continue;
      float x0 = (ci + 0.3 + hh * 0.4) * cw;
      float y0 = (floor(wp.y) - uCam.y + 0.5 + playX.b * 255.) * uS - uS * 0.5;
      float r = (1. + age * 16.) * uS / 3. * 3.;
      vec2 e = vec2((sa.x - x0) / r, (sa.y - y0) / (r * 0.28));
      float ring = abs(length(e) - 1.) * r;
      if (ring < 0.7) ripple += (1. - age / 0.55) * 0.5;
    }
  }
  // Indoors (room.indoor) it only rains behind see-through pixels, such as window glass.
  if (uIndoor > 0.5) rain *= step(a, 0.5);
  float lum = dot(air, vec3(0.3, 0.5, 0.2));
  col += uRain * rain * (vec3(0.03, 0.034, 0.048) + air * 0.6 + vec3(lum) * 0.32);
  col += uRain * (splash + ripple) * (vec3(0.05, 0.055, 0.07) + air * 0.7 + vec3(lum) * 0.4);

  o = vec4(col, clamp(keepHue, 0., 1.));
}`;

// Pass 0b: light per world px into three targets: surface light with hard cones and shadows, the same with the
// back-wall soft cones, and haze in open air. The scene filters them up to art res.
const LIGHT_FS = SCENE_FS.split('void main(){')[0].replace('out vec4 o;', 'layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2; layout(location = 3) out vec4 o3;') + `
void main(){
  vec2 s = floor(vec2(gl_FragCoord.x, uScreen.y - gl_FragCoord.y)) + 0.5;
  vec2 wp = uCam + s;
  vec3 Lh = vec3(0.), Ls = vec3(0.), air = vec3(0.);
  vec2 dsum = vec2(0.); float wsum = 0.;
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uNumLights) break;
    air += uLCol[i] * hazeAtten(i, wp) * uLHaze[i];
    float ah = attenS(i, wp, 0.), as2 = attenS(i, wp, 0.45);
    if (ah <= 0. && as2 <= 0.) continue;
    float sh = shadow(i, wp);
    Lh += uLCol[i] * ah * sh; Ls += uLCol[i] * as2 * sh;
    float wgt = dot(uLCol[i], vec3(0.3, 0.5, 0.2)) * (ah + as2) * sh;
    dsum += normalize(uLPos[i] - wp + vec2(0., 1e-3)) * wgt; wsum += wgt;
  }
  o0 = vec4(Lh / uLScale, 1.); o1 = vec4(Ls / uLScale, 1.); o2 = vec4(air / uLScale, 1.);
  o3 = vec4(0.5 + 0.5 * dsum / max(wsum, 1e-4), 0., 1.);
}`;

// Pass 0: one background layer per draw (uWhich 0 = far, 1 = mid premultiplied), same uniforms as the scene.
const BG_FS = SCENE_FS.split('void main(){')[0] + `
uniform float uWhich;
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
// brightness factor for an emissive background pixel: red beacons blink, a few windows switch off for a while and
// back on, TV-blue windows flicker. cell: the window's cell in layer px (so a window changes as one).
float lifeK(vec3 c, vec2 cell){
  float h = hash(cell + 3.7);
  if (c.r > 0.75 && c.g < 0.3 && c.b < 0.3) return step(0.45, fract(uTime * 0.7 + h)) * 0.85 + 0.15;
  bool warm = c.r > 0.42 && c.r > c.b * 1.3, cool = c.b > 0.55 && c.r > 0.38 && c.b > c.r;
  if (!(warm || cool)) return 1.;
  if (cool && h > 0.6) return 0.72 + 0.28 * hash(cell + floor(uTime * (6. + h * 8.)));
  if (h < 0.14) { float ph = fract(uTime / (9. + h * 140.) + h * 7.); return ph < 0.35 ? 0.1 : 1.; }
  return 1.;
}
void main(){
  vec2 sa = floor(vec2(gl_FragCoord.x, uScreen.y - gl_FragCoord.y)) + 0.5;
  vec2 s = sa / uS;
  vec2 wp = uCam + s;
  if (uWhich < 0.5) {
    // Far layer: sky and distant towers. Emissive windows only, plus faint sky tint.
    vec2 fq = floor(uCam * uFarP) + s;
    vec4 far = tex(uFar, fq, uFarSize, uFarS);
    bool femit = far.a > 0.975 && far.a < 0.985;
    vec3 fc = far.rgb;
    if (femit) {
      // ambient life: windows in the far towers switch on and off over minutes, TV-blue ones flicker, red beacons blink
      fc *= lifeK(fc, floor(fq / vec2(3., 2.)));
      // slow cloud banks drifting across the sky (sky pixels only: dark and unsaturated)
      if (max(fc.r, max(fc.g, fc.b)) < 0.4) {
        float n = vnoise(vec2(fq.x * 0.018 - uTime * 0.35, fq.y * 0.07)) * vnoise(vec2(fq.x * 0.05 - uTime * 0.6, fq.y * 0.11 + 3.));
        fc = mix(fc, fc * 1.35 + vec3(0.025, 0.018, 0.035), n);
      }
    }
    // emissive windows are boosted so they survive the blur as soft bokeh blobs (and feed the bloom)
    o = vec4(mix(uSkyTint, femit ? fc * 1.1 : fc * 0.1, femit ? 1. : far.a), 1.);
    return;
  }
  // Mid layer: unshadowed, softer lights; alpha 250/255 marks an emissive pixel (lit windows)
  vec2 mq = floor(uCam * uMidP) + s;
  vec4 mid = tex(uMid, mq, uMidSize, uMidS);
  if (mid.a <= 0.) { o = vec4(0.); return; }
  bool memit = mid.a > 0.975 && mid.a < 0.985;
  if (memit) mid.rgb *= lifeK(mid.rgb, floor(mq / vec2(2., 2.)) + 71.);
  vec3 L = uAmbient * 0.8;
  for (int i = 0; i < ${MAX_LIGHTS}; i++) { if (i >= uNumLights) break; L += uLCol[i] * atten(i, wp) * 0.35; }
  vec3 m = memit ? mid.rgb * 1.1 : mid.rgb * L;
  float a = memit ? 1. : mid.a;
  o = vec4(m * a, a);
}`;

// Separable gaussian on texels (background depth of field). uDir is (1,0) or (0,1); premultiplied-safe.
const GAUSS_FS = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D uSrc; uniform vec2 uDir; uniform float uSigma;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), sz = textureSize(uSrc, 0) - 1;
  float sg = max(uSigma, 0.01);
  int rr = min(30, int(ceil(sg * 3.)));
  vec4 acc = vec4(0.); float ws = 0.;
  for (int i = -30; i <= 30; i++) {
    if (i < -rr || i > rr) continue;
    float w = exp(-float(i * i) / (2. * sg * sg));
    acc += texelFetch(uSrc, clamp(p + ivec2(uDir) * i, ivec2(0), sz), 0) * w; ws += w;
  }
  o = acc / ws;
}`;

// Pass 2b: slow-motion ghosting. Blends the previous output (moved by the camera delta, so only motion smears).
const GHOST_FS = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D uCur, uPrev; uniform vec2 uDelta; uniform float uGhost;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(uCur, p, 0);
  if (uGhost > 0.001) {
    ivec2 q = p + ivec2(int(uDelta.x), -int(uDelta.y)), sz = textureSize(uPrev, 0);
    if (q.x >= 0 && q.y >= 0 && q.x < sz.x && q.y < sz.y) {
      vec4 pv = texelFetch(uPrev, q, 0);
      // a plain mix smears motion; the max term keeps bright trails (afterimages, slashes) from going grey
      c = vec4(mix(c.rgb, pv.rgb, uGhost) + max(pv.rgb - c.rgb, 0.) * uGhost * 0.35, max(c.a, pv.a * uGhost));
    }
  }
  o = c;
}`;

const REFLECT_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uScene, uPlayX, uDyn;
uniform vec2 uCam, uRoom, uScreen;
uniform float uTime, uS, uPlayS;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
void main(){
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec4 c0 = texelFetch(uScene, ip, 0);
  vec3 c = c0.rgb;
  vec2 sa = floor(vec2(gl_FragCoord.x, uScreen.y - gl_FragCoord.y)) + 0.5; // art px
  vec2 wp = uCam + sa / uS;
  ivec2 wi = ivec2(floor(wp * uPlayS));
  if (wp.x >= 0. && wp.y >= 0. && wp.x < uRoom.x && wp.y < uRoom.y) {
    vec4 x = texelFetch(uPlayX, wi, 0);
    float wet = x.g;
    if (wet > 0.01) {
      float dist = x.b * 255.; // world px from this px down to its wet surface line
      // mirror about the surface line (world y = floor(wp.y) - dist), in art px
      float ry = sa.y - 2. * (dist + fract(wp.y)) * uS;
      // ripples: horizontal wobble that changes over time per art row (finer and livelier at a higher art scale)
      float row = floor(sa.y);
      float wob = (hash(vec2(row, floor(uTime * 9.))) - 0.5) * 2.0 * min(1., dist / 6. + 0.3) * uS;
      float rx = sa.x + wob;
      if (ry >= 0.) {
        // vertical streak: average a few rows above the mirrored point, like rain-roughened water
        vec3 acc = vec3(0.);
        float wsum = 0.;
        for (int k = -1; k < 6; k++) {
          float fk = float(k);
          float wk = 1. / (1. + abs(fk) * 0.6);
          vec2 q = vec2(rx, uScreen.y - (ry - fk * (1. + dist * 0.04) * uS));
          q = clamp(q, vec2(0.), uScreen - 1.);
          acc += texelFetch(uScene, ivec2(q), 0).rgb * wk; wsum += wk;
        }
        acc /= wsum;
        float fres = mix(1.15, 0.5, clamp(dist / 46., 0., 1.));
        vec3 br = max(acc - 0.02, 0.);
        c = c * (1. - 0.35 * wet) + br * wet * fres;
      }
    }
  }
  o = vec4(c, c0.a); // alpha carries keepHue through to the final pass
}`;

// Bloom downsample: 4 bilinear taps (a 4x4 box). With uThr >= 0 it is also the soft-knee bright pass.
const DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uThr, uKnee, uEmit;
void main(){
  vec4 s4 = (texture(uSrc, vUv + uTexel * vec2(-1., -1.)) + texture(uSrc, vUv + uTexel * vec2(1., -1.))
          + texture(uSrc, vUv + uTexel * vec2(-1., 1.)) + texture(uSrc, vUv + uTexel * vec2(1., 1.))) * 0.25;
  vec3 c = s4.rgb;
  if (uThr >= 0.) {
    float l = max(c.r, max(c.g, c.b));
    float sk = clamp(l - uThr + uKnee, 0., 2. * uKnee);
    sk = sk * sk / (4. * uKnee + 1e-4);
    // lights glow by brightness; emissive pixels (scene alpha = keepHue) glow even below the threshold
    float em = smoothstep(0.02, 0.3, s4.a) * smoothstep(0.12, 0.4, l) * uEmit;
    c *= min(1., max(sk, l - uThr) / max(l, 1e-4) + em);
  }
  o = vec4(c, 1.);
}`;

// Bloom source: box-average the art-res frame down to the world res (uK x uK art px each), so the bloom pyramid
// below sees the same sizes at every art scale. Alpha (keepHue) is averaged too.
const RESOLVE_FS = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D uSrc; uniform int uK;
void main(){
  ivec2 b = ivec2(gl_FragCoord.xy) * uK;
  vec4 acc = vec4(0.);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) { if (i >= uK || j >= uK) continue; acc += texelFetch(uSrc, b + ivec2(i, j), 0); }
  o = acc / float(uK * uK);
}`;

// Bloom gaussian: 17-tap kernel via 9 linear fetches (sigma ~ 3 texels at each pyramid level).
const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uSrc; uniform vec2 uDir;
void main(){
  vec3 c = texture(uSrc, vUv).rgb * 0.1964825;
  c += (texture(uSrc, vUv + uDir * 1.4117647).rgb + texture(uSrc, vUv - uDir * 1.4117647).rgb) * 0.2969069;
  c += (texture(uSrc, vUv + uDir * 3.2941176).rgb + texture(uSrc, vUv - uDir * 3.2941176).rgb) * 0.0944703;
  c += (texture(uSrc, vUv + uDir * 5.1764706).rgb + texture(uSrc, vUv - uDir * 5.1764706).rgb) * 0.0103813;
  o = vec4(c, 1.);
}`;

const FINAL_FS = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 vUv; out vec4 o;
uniform sampler2D uScene, uHud, uB0, uB1, uB2, uB3, uB4;
// pixelcore palette snap (its shaders/lut.glsl.js): the LUT cell holds the nearest palette entry, its dither partner
// and t (0 .. 0.5) between them; uDither is the WIDTH of the dithered seam (0 = hard edges)
uniform sampler3D uLut; uniform sampler2D uPal; uniform float uSnap, uDither;
uniform vec2 uScreen, uOut, uShake, uCam, uPulseAt;
uniform float uMono, uFade, uFlash, uSlow, uTime, uExposure, uPulse, uHitFlash, uRayT, uS;
uniform vec4 uRay; // x, y, dx, dy (art px on screen)
uniform vec3 uFlashCol;
float bayer(ivec2 p){
  int i = (p.y & 3) * 4 + (p.x & 3);
  int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
  return (float(m[i]) + 0.5) / 16.;
}
vec3 snap(vec3 s, float thr){
  int n = textureSize(uLut, 0).x;
  vec4 e = texelFetch(uLut, min(ivec3(clamp(s, 0., 1.) * float(n)), ivec3(n - 1)), 0);
  int i1 = int(e.r * 255.0 + 0.5), i2 = int(e.g * 255.0 + 0.5);
  float t = e.b * 0.5;
  float p = uDither > 0.0 ? max(0.0, 0.5 - (0.5 - t) / uDither) : 0.0;
  return texelFetch(uPal, ivec2(p > thr ? i2 : i1, 0), 0).rgb;
}
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0., 1.); }
// Bloom pyramid at a continuous internal position (y down): tight core + wide soft halo.
vec3 bloomAt(vec2 q){
  vec2 uv = vec2(q.x / uScreen.x, 1. - q.y / uScreen.y);
  return texture(uB0, uv).rgb * 0.30 + texture(uB1, uv).rgb * 0.34 + texture(uB2, uv).rgb * 0.36
       + texture(uB3, uv).rgb * 0.34 + texture(uB4, uv).rgb * 0.30;
}
vec3 tonemap(vec3 c){
  c = aces(c * uExposure);
  c = mix(c, c * vec3(0.92, 0.94, 1.08), 0.5); // cool grey-violet shadows
  return pow(c, vec3(1.1));                    // deeper blacks
}
// Lit scene (no bloom) at internal pixel p (y down), clamped at the screen edge so a shake repeats the border.
vec4 rawAt(vec2 p){
  p = clamp(floor(p), vec2(0.), uScreen - 1.);
  return texelFetch(uScene, ivec2(p.x, uScreen.y - 1. - p.y), 0);
}
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
// Sandevistan ramp: near-black green -> deep green -> saturated acid green -> hot pale green.
vec3 greenRamp(float l){
  l = clamp(pow(l, 0.95) * 1.05, 0., 1.);
  vec3 a = vec3(0.002, 0.025, 0.01), b = vec3(0.01, 0.24, 0.06), c = vec3(0.22, 0.80, 0.14), d = vec3(0.62, 0.92, 0.50);
  if (l < 0.33) return mix(a, b, l / 0.33);
  if (l < 0.75) return mix(b, c, (l - 0.33) / 0.42);
  return mix(c, d, (l - 0.75) / 0.25);
}
void main(){
  // Runs at the art resolution into a target; the present pass scales it to the canvas. All screen units here are
  // art px (uS per world px); shake, rays and the pulse come in art px, world-sized looks are multiplied by uS.
  vec2 qc = vec2(gl_FragCoord.x, uScreen.y - gl_FragCoord.y);
  vec2 ip = floor(qc);
  vec2 uv = (ip + 0.5) / uScreen;
  float rad = length(uv - 0.5);

  // Where to sample the world: shake (world only, never the HUD), the kill line's cut, the time-slow ripple.
  vec2 sp = ip - uShake, sq = qc - uShake;
  vec2 rn = vec2(0.);
  float rd = 0.;
  if (uRayT > 0.) {
    vec2 rdir = normalize(uRay.zw + 1e-5);
    rn = vec2(-rdir.y, rdir.x);
    rd = dot(sp + 0.5 - uRay.xy, rn);
    // the screen looks sliced: one side of the line slips along it
    if (rd > 0.) { sp -= rdir * floor(2. * uRayT * uS + 0.5); sq -= rdir * floor(2. * uRayT * uS + 0.5); }
  }
  float ring = 0.;
  if (uPulse > 0.) {
    float age = 1. - uPulse;                                   // 0 -> 1 over the pulse
    vec2 dv = sp - uPulseAt; float dl = length(dv);
    float R = age * 560. * uS;
    ring = exp(-pow((dl - R) / ((5. + age * 14.) * uS), 2.)) * uPulse;
    vec2 push = dl > 0.5 ? dv / dl : vec2(0.);
    sp += push * ring * 4. * uS; sq += push * ring * 4. * uS;
  }

  vec4 raw = rawAt(sp);
  // in time slow the bloom drops by more than half, so figures stay crisp instead of glowing blobs
  vec3 c = tonemap(raw.rgb + bloomAt(sq) * (1. - 0.6 * max(uSlow, uMono)));
  float vigK = mix(mix(0.5, 0.12, uSlow), 1., smoothstep(0.95, 0.3, rad * 1.15));
  // the graded world snaps to the stage palette (dither anchored to world px, so seams scroll with the art);
  // time slow, the freeze, flashes and the HUD are added after it
  if (uSnap > 0.5) { c = snap(c * vigK, bayer(ivec2(sp + uCam * uS))); vigK = 1.; }
  if (uSlow > 0.001) {
    // Sandevistan: the world becomes a saturated green luminance ramp. Emissive pixels (Kit's afterimages, the
    // slash arc) keep part of their hue, pushed more saturated, so the coloured trail reads over the green.
    float l = luma(c);
    float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
    // actors (keep mask >= ~0.55: Kit, enemies, live hazards) keep most of their own colour even where it is grey or
    // skin-toned, and get a 1 px ink outline, so a mob doesn't melt into green blobs (3 of 5 fun checks said so)
    float actor = smoothstep(0.45, 0.58, raw.a);
    float keep = smoothstep(0.08, 0.5, raw.a) * max(smoothstep(0.08, 0.3, (mx - mn) / max(mx, 1e-3)), actor * 0.8);
    vec3 g = greenRamp(l);
    vec3 hue = clamp(c + (c - vec3(l)) * 1.6, 0., 1.) * 1.05 + g * 0.15;
    c = mix(c, mix(g, hue, keep * 0.85), uSlow * 0.9);
    float na = max(max(rawAt(sp + vec2(uS, 0.)).a, rawAt(sp - vec2(uS, 0.)).a), max(rawAt(sp + vec2(0., uS)).a, rawAt(sp - vec2(0., uS)).a));
    float edge = smoothstep(0.45, 0.58, na) * (1. - actor);
    c = mix(c, vec3(0.01, 0.035, 0.02), edge * uSlow * 0.85);
    // chromatic split: 1 px in the middle, 2 px toward the screen edges (and during the pulse).
    // Magenta fringe from the right-hand neighbour, green from the left.
    float spl = (1. + floor(smoothstep(0.25, 0.5, rad) + ring * 1.5 + 0.5)) * uS;
    float lr = luma(tonemap(rawAt(sp + vec2(spl, 0.)).rgb)), ll = luma(tonemap(rawAt(sp - vec2(spl, 0.)).rgb));
    float ek = uSlow * mix(0.45, 1.2, smoothstep(0.15, 0.55, rad));
    c += ek * (vec3(1.0, 0., 0.85) * max(lr - l, 0.) + vec3(0., 1.0, 0.3) * max(ll - l, 0.));
    // faint scanlines, a slow bright sweep line, a thin world-aligned grid
    c *= 1. - uSlow * 0.12 * mod(floor(ip.y / uS), 2.);
    float sweep = 1. - smoothstep(0., 3. * uS, abs(ip.y - mod(uTime * 70. * uS, uScreen.y + 40. * uS) + 20. * uS));
    c += uSlow * sweep * vec3(0.02, 0.08, 0.03);
    vec2 gp = mod((ip - uShake) / uS + uCam, 24.);
    c += uSlow * ((gp.x < 1. || gp.y < 1.) ? 1. : 0.) * vec3(0.01, 0.05, 0.02);
  }
  // ??? finale freeze (frame.mono): the world and Kit drop to hard black and white; only pixels with the enemy keep
  // mask (aux G 150: him and his trail) keep their colour. Kit's own mask is 230, so the band leaves him grey too.
  if (uMono > 0.001) {
    float l = luma(c), act = smoothstep(0.5, 0.56, raw.a) * (1. - smoothstep(0.72, 0.82, raw.a));
    vec3 bw = vec3(smoothstep(0.02, 0.75, l)) * vec3(0.96, 0.97, 1.0);
    c = mix(c, bw, uMono * (1. - act));
  }
  // time-slow ripple: a bright green ring with a pale core
  c += ring * vec3(0.25, 0.85, 0.4) * 0.6;
  c *= vigK;
  // hit flash: a 1-2 frame inverted, bleached frame
  c = mix(c, (1. - c) * vec3(0.7, 0.8, 0.92) + 0.04, uHitFlash);
  // kill line: thin white-blue cut across the whole screen, fading with uRayT
  if (uRayT > 0.) {
    float d = abs(rd) / uS;
    float core = 1. - smoothstep(0.35 + uRayT * 0.5, 0.85 + uRayT * 0.5, d);
    float glow = exp(-d / (1.5 + 3. * uRayT)) * 0.45;
    c = mix(c, vec3(0.9, 0.97, 1.0), clamp(core * uRayT, 0., 1.));
    c += vec3(0.35, 0.6, 1.0) * glow * uRayT;
  }
  c = mix(c, uFlashCol, uFlash);
  c *= uFade;
  // ordered dither then quantize to 6 bits per channel
  float lv = 48.;
  if (uSnap < 0.5) c = floor(c * lv + bayer(ivec2(ip))) / lv;
  vec4 hud = texelFetch(uHud, ivec2(floor(ip / uS)), 0);
  c = mix(c, hud.rgb, hud.a);
  o = vec4(c, 1.);
}`;

// Pass 5: present. Scales the art-res frame to the canvas, aspect kept and centred, at any (non-integer) scale with
// sharp bilinear: each art px stays a crisp square, only its edges are blended over one canvas px.
const PRESENT_FS = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D uSrc; uniform vec2 uScreen, uOut;
void main(){
  vec2 op = vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y);
  float k = min(uOut.x / uScreen.x, uOut.y / uScreen.y);
  vec2 off = (uOut - uScreen * k) * 0.5;
  vec2 t = (op - off) / k;
  if (t.x < 0. || t.y < 0. || t.x >= uScreen.x || t.y >= uScreen.y) { o = vec4(0., 0., 0., 1.); return; }
  vec2 f = fract(t) - 0.5;
  vec2 q = floor(t) + 0.5 + clamp(f * k, -0.5, 0.5);
  o = vec4(texture(uSrc, vec2(q.x / uScreen.x, 1. - q.y / uScreen.y)).rgb, 1.);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => i + 1 + ': ' + l).join('\n'));
  return s;
}
function program(gl, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const loc = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    loc[info.name.replace('[0]', '')] = gl.getUniformLocation(p, info.name);
  }
  return { p, loc };
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('WebGL2 is not available in this browser.');
  const floatOK = !!gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const P = {
    scene: program(gl, SCENE_FS), bg: program(gl, BG_FS), light: program(gl, LIGHT_FS), gauss: program(gl, GAUSS_FS), ghost: program(gl, GHOST_FS),
    reflect: program(gl, REFLECT_FS), down: program(gl, DOWN_FS), blur: program(gl, BLUR_FS), final: program(gl, FINAL_FS),
    present: program(gl, PRESENT_FS), resolve: program(gl, RESOLVE_FS),
  };

  function texture(w, h, data, filter = gl.NEAREST) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return t;
  }
  function target(w, h, linear = false) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    const f = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (floatOK) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, fb, w, h };
  }

  const sceneT = target(RW, RH), reflT = target(RW, RH, true);
  // background depth of field at world res (it is blurred anyway; per art px it cost 27x: 9x the px, 3x the kernel)
  const farA = target(W, H, true), farB = target(W, H, true), midA = target(W, H, true), midB = target(W, H, true);
  // light buffers at world res, one framebuffer with three attachments
  const LSCALE = floatOK ? 1 : 4;
  const lightT = [target(W, H, true), target(W, H, true), target(W, H, true), target(W, H, true)];
  const lightFb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, lightFb);
  lightT.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t.t, 0));
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2, gl.COLOR_ATTACHMENT3]);
  const ghostT = [target(RW, RH, true), target(RW, RH, true)];
  const resT = target(W, H, true), finalT = target(RW, RH, true);
  let ghostI = 0, prevCam = null, slowPrev = 0, pulseStart = -10;
  // bloom pyramid: level i is W/2^(i+1); each has a ping-pong pair
  const BL = [];
  for (let i = 0, w = W >> 1, h = H >> 1; i < 5; i++, w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)) BL.push([target(w, h, true), target(w, h, true)]);
  // tuning: exposure, bloom threshold/knee, background blur (sigma in internal px), ghost and pulse
  const LOOK = { nLamp: 1.1, nAmb: 0.3, dither: 0.12, exposure: 1.55, ambient: 0.8, thr: 0.62, knee: 0.4, emit: 0.7, bloom: 1, farBlur: 2.6, midBlur: 1.1, ghost: 0.12, pulseLen: 0.45 };
  const dynT = texture(RW, RH, null), dynXT = texture(RW, RH, null), hudT = texture(W, H, null);

  // normals: RG8, one texel per art px; a room with none binds a 1 x 1 flat one
  function textureRG(w, h, data) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, w, h, 0, gl.RG, gl.UNSIGNED_BYTE, data);
    return t;
  }
  const flatN = textureRG(1, 1, new Uint8Array([128, 128]));
  // palette snap: one 3D LUT + one 256 x 1 palette row per palette (cached by array, built once per stage)
  const NOSNAP = typeof location !== 'undefined' && /[?&]nosnap/.test(location.search); // ?nosnap: the pre-snap frame
  const snapTex = new Map();
  function snapFor(pal) {
    if (!pal) return null;
    let t = snapTex.get(pal);
    if (t) return t;
    const lut = getPaletteLUT(pal), N = lut.size;
    const lutT = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, lutT);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, N, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, lut.data);
    const palT = texture(256, 1, lut.palette);
    t = { lutT, palT, ms: lut.buildMs };
    snapTex.set(pal, t);
    return t;
  }
  const noLut = (() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return t; })();
  const PCVIEW = typeof location !== 'undefined' ? +(new URLSearchParams(location.search).get('pcview') || 0) : 0;

  let room = null;
  const bw = (L) => L.bw || L.w, bh = (L) => L.bh || L.h, ls = (L) => L.s || 1;
  function setRoom(r) {
    // r: { far, mid, play, front } layers (painter layers) + parallax factors
    for (const k of ['farT', 'midT', 'playT', 'playXT', 'frontT', 'frontXT', 'playNT', 'frontNT']) if (room && room[k] && room[k] !== flatN) gl.deleteTexture(room[k]);
    // art scale: rooms still painted at world res are copied up to art scale, then every layer's world-px blocks are
    // smoothed and bevelled (refineLegacy). A layer too wide for a texture at art scale stays at world res.
    const maxT = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    r = { ...r };
    for (const k of ['far', 'mid', 'play', 'front']) {
      if (ART === 3 && (r[k].s || 1) === 1 && r[k].w * 3 <= maxT && r[k].h * 3 <= maxT) r[k] = upscaleLayer(r[k], 3);
      if (!/[?&]norefine/.test(location.search)) refineLegacy(r[k]); // ?norefine: A/B the refine pass
    }
    room = {
      ...r,
      farT: texture(bw(r.far), bh(r.far), r.far.albedo), midT: texture(bw(r.mid), bh(r.mid), r.mid.albedo),
      playT: texture(bw(r.play), bh(r.play), r.play.albedo), playXT: texture(bw(r.play), bh(r.play), r.play.auxBuf),
      frontT: texture(bw(r.front), bh(r.front), r.front.albedo), frontXT: texture(bw(r.front), bh(r.front), r.front.auxBuf),
      playNT: r.play.nrm ? textureRG(bw(r.play), bh(r.play), r.play.nrm) : flatN,
      frontNT: r.front.nrm ? textureRG(bw(r.front), bh(r.front), r.front.nrm) : flatN,
      snap: PC && !NOSNAP ? snapFor(r.palette) : null,
    };
  }
  function updateLayerTexture(t, layer, which = 'albedo') {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, bw(layer), bh(layer), gl.RGBA, gl.UNSIGNED_BYTE, layer[which]);
  }

  function bindTex(prog, name, unit, t) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(prog.loc[name], unit);
  }
  const draw = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  const LP = new Float32Array(MAX_LIGHTS * 2), LC = new Float32Array(MAX_LIGHTS * 3), LR = new Float32Array(MAX_LIGHTS),
    LD = new Float32Array(MAX_LIGHTS * 2), LK = new Float32Array(MAX_LIGHTS), LH = new Float32Array(MAX_LIGHTS), LS = new Float32Array(MAX_LIGHTS);

  function render(frame) {
    // frame: { cam:{x,y}, time, rainTime?, slow?, shake?:{x,y}, lights:[{x,y,r,g,b,radius,dirX,dirY,cone,haze,shadow}],
    //          dyn, hud, fade, flash, flashCol }
    //   time:     real seconds (HUD-side effects such as the Sandevistan sweep line)
    //   rainTime: world seconds, slows in time slow; drives rain and puddle ripples (falls back to time)
    //   slow:     0..1 eased Sandevistan grade amount
    //   shake:    integer pixel offset of the world (not the HUD)
    //   hitFlash: 0..1 inverted, bleached frame (1-2 frames on a kill)
    //   hitRay:   {x,y,dx,dy,t} kill line in screen px through (x,y) along (dx,dy); t = remaining life 1 -> 0
    //   slowAt:   optional {x,y} screen px where the time-slow ripple starts (default: screen centre)
    if (!room) return;
    const { cam, lights } = frame;
    const worldTime = frame.rainTime ?? frame.time;
    const slow = Math.max(0, Math.min(1, frame.slow || 0));
    const shx = frame.shake ? Math.round(frame.shake.x || 0) : 0, shy = frame.shake ? Math.round(frame.shake.y || 0) : 0;
    const n = Math.min(MAX_LIGHTS, lights.length);
    for (let i = 0; i < n; i++) {
      const l = lights[i];
      LP[i * 2] = l.x; LP[i * 2 + 1] = l.y;
      const kk = room.keyK || 1; // look-only lift per room (world.lightLevel, what enemies see, uses the raw lights)
      LC[i * 3] = l.r * kk; LC[i * 3 + 1] = l.g * kk; LC[i * 3 + 2] = l.b * kk;
      LR[i] = l.radius; LD[i * 2] = l.dirX || 0; LD[i * 2 + 1] = l.dirY || 1; LK[i] = l.cone ?? -1;
      LH[i] = l.haze ?? 1; LS[i] = l.shadow === false ? 0 : 1;
    }
    updateLayerTexture(dynT, frame.dyn, 'albedo');
    updateLayerTexture(dynXT, frame.dyn, 'auxBuf');
    updateLayerTexture(hudT, frame.hud, 'albedo');

    const camX = Math.round(cam.x), camY = Math.round(cam.y);
    const amb = room.ambient.map((v) => v * LOOK.ambient * (room.ambK || 1));
    const setLit = (pr, worldRes = false) => {
      gl.uniform2f(pr.loc.uCam, camX, camY);
      gl.uniform2f(pr.loc.uRoom, room.play.w, room.play.h);
      gl.uniform2f(pr.loc.uFarSize, room.far.w, room.far.h);
      gl.uniform2f(pr.loc.uMidSize, room.mid.w, room.mid.h);
      gl.uniform2f(pr.loc.uScreen, worldRes ? W : RW, worldRes ? H : RH);
      gl.uniform1f(pr.loc.uS, worldRes ? 1 : ART);
      gl.uniform1f(pr.loc.uPlayS, ls(room.play)); gl.uniform1f(pr.loc.uFrontS, ls(room.front));
      gl.uniform1f(pr.loc.uFarS, ls(room.far)); gl.uniform1f(pr.loc.uMidS, ls(room.mid));
      gl.uniform1f(pr.loc.uFarP, room.farP); gl.uniform1f(pr.loc.uMidP, room.midP);
      gl.uniform3fv(pr.loc.uAmbient, amb);
      gl.uniform3fv(pr.loc.uSkyTint, room.sky);
      gl.uniform1i(pr.loc.uNumLights, n);
      gl.uniform2fv(pr.loc.uLPos, LP); gl.uniform3fv(pr.loc.uLCol, LC); gl.uniform1fv(pr.loc.uLRad, LR);
      gl.uniform2fv(pr.loc.uLDir, LD); gl.uniform1fv(pr.loc.uLCone, LK); gl.uniform1fv(pr.loc.uLHaze, LH);
      gl.uniform1fv(pr.loc.uLShadow, LS);
    };
    // 0. background layers, lit, then gaussian blurred (depth of field), at world res
    gl.viewport(0, 0, W, H);
    let pr = P.bg;
    gl.useProgram(pr.p);
    bindTex(pr, 'uFar', 0, room.farT); bindTex(pr, 'uMid', 1, room.midT);
    setLit(pr, true);
    gl.uniform1f(pr.loc.uTime, worldTime);
    gl.uniform1f(pr.loc.uWhich, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, farA.fb); draw();
    gl.uniform1f(pr.loc.uWhich, 1); gl.bindFramebuffer(gl.FRAMEBUFFER, midA.fb); draw();
    pr = P.gauss; gl.useProgram(pr.p);
    for (const [a, b, sg] of [[farA, farB, room.farBlur ?? LOOK.farBlur], [midA, midB, room.midBlur ?? LOOK.midBlur]]) {
      gl.uniform1f(pr.loc.uSigma, sg);
      gl.bindFramebuffer(gl.FRAMEBUFFER, b.fb); bindTex(pr, 'uSrc', 0, a.t); gl.uniform2f(pr.loc.uDir, 1, 0); draw();
      gl.bindFramebuffer(gl.FRAMEBUFFER, a.fb); bindTex(pr, 'uSrc', 0, b.t); gl.uniform2f(pr.loc.uDir, 0, 1); draw();
    }

    // 0b. light per world px
    pr = P.light; gl.useProgram(pr.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lightFb);
    bindTex(pr, 'uPlayX', 3, room.playXT);
    setLit(pr, true);
    gl.uniform1f(pr.loc.uLScale, LSCALE);
    draw();

    // 1. scene
    gl.viewport(0, 0, RW, RH);
    pr = P.scene;
    gl.useProgram(pr.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneT.fb);
    bindTex(pr, 'uBgFar', 0, farA.t); bindTex(pr, 'uBgMid', 1, midA.t); bindTex(pr, 'uPlay', 2, room.playT);
    bindTex(pr, 'uPlayX', 3, room.playXT); bindTex(pr, 'uFront', 4, room.frontT); bindTex(pr, 'uFrontX', 5, room.frontXT);
    bindTex(pr, 'uDyn', 6, dynT); bindTex(pr, 'uDynX', 7, dynXT);
    bindTex(pr, 'uLHard', 8, lightT[0].t); bindTex(pr, 'uLSoft', 9, lightT[1].t); bindTex(pr, 'uLAir', 10, lightT[2].t);
    bindTex(pr, 'uPlayN', 11, room.playNT); bindTex(pr, 'uFrontN', 12, room.frontNT); bindTex(pr, 'uLDirT', 13, lightT[3].t);
    gl.uniform1f(pr.loc.uPlayHasN, room.playNT !== flatN ? 1 : 0); gl.uniform1f(pr.loc.uFrontHasN, room.frontNT !== flatN ? 1 : 0);
    gl.uniform1f(pr.loc.uPC, PC ? 1 : 0); gl.uniform1f(pr.loc.uPCView, PCVIEW); gl.uniform2f(pr.loc.uNK, LOOK.nLamp, LOOK.nAmb);
    gl.uniform1f(pr.loc.uLScale, LSCALE);
    setLit(pr);
    gl.uniform1f(pr.loc.uTime, worldTime);
    gl.uniform1f(pr.loc.uSlow, slow);
    gl.uniform1f(pr.loc.uIndoor, room.indoor ? 1 : 0);
    gl.uniform1f(pr.loc.uRain, room.rain ?? (room.indoor ? 0 : 1));
    draw();

    // 2. reflections
    pr = P.reflect;
    gl.useProgram(pr.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, reflT.fb);
    bindTex(pr, 'uScene', 0, sceneT.t); bindTex(pr, 'uPlayX', 1, room.playXT);
    gl.uniform2f(pr.loc.uCam, camX, camY);
    gl.uniform2f(pr.loc.uRoom, room.play.w, room.play.h);
    gl.uniform2f(pr.loc.uScreen, RW, RH);
    gl.uniform1f(pr.loc.uS, ART); gl.uniform1f(pr.loc.uPlayS, ls(room.play));
    gl.uniform1f(pr.loc.uTime, worldTime);
    draw();

    // 2b. ghosting (always runs so the history is fresh the moment time slow starts)
    const gPrev = ghostT[ghostI], gCur = ghostT[ghostI ^ 1];
    ghostI ^= 1;
    pr = P.ghost; gl.useProgram(pr.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gCur.fb);
    bindTex(pr, 'uCur', 0, reflT.t); bindTex(pr, 'uPrev', 1, gPrev.t);
    gl.uniform2f(pr.loc.uDelta, prevCam ? (camX - prevCam.x) * ART : 0, prevCam ? (camY - prevCam.y) * ART : 0);
    gl.uniform1f(pr.loc.uGhost, prevCam && slow > 0.05 ? LOOK.ghost * slow : 0);
    draw();
    prevCam = { x: camX, y: camY };

    // 3. bloom pyramid: each level is downsampled from the blurred level above, then blurred itself, so the
    // gaussians compound: level 0 is a tight core, level 4 a wide, very soft halo.
    // 3a. resolve the art-res frame to world res; the pyramid starts from it exactly as at art scale 1
    gl.viewport(0, 0, W, H);
    pr = P.resolve; gl.useProgram(pr.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, resT.fb); bindTex(pr, 'uSrc', 0, gCur.t); gl.uniform1i(pr.loc.uK, ART); draw();
    let src = resT, sw = W, shh = H;
    for (let i = 0; i < BL.length; i++) {
      const [a, b] = BL[i];
      gl.viewport(0, 0, a.w, a.h);
      pr = P.down; gl.useProgram(pr.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, a.fb); bindTex(pr, 'uSrc', 0, src.t);
      gl.uniform2f(pr.loc.uTexel, 0.5 / sw, 0.5 / shh);
      gl.uniform1f(pr.loc.uThr, i === 0 ? LOOK.thr : -1); gl.uniform1f(pr.loc.uKnee, LOOK.knee); gl.uniform1f(pr.loc.uEmit, LOOK.emit);
      draw();
      pr = P.blur; gl.useProgram(pr.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, b.fb); bindTex(pr, 'uSrc', 0, a.t); gl.uniform2f(pr.loc.uDir, 1 / a.w, 0); draw();
      gl.bindFramebuffer(gl.FRAMEBUFFER, a.fb); bindTex(pr, 'uSrc', 0, b.t); gl.uniform2f(pr.loc.uDir, 0, 1 / a.h); draw();
      src = a; sw = a.w; shh = a.h;
    }

    // time-slow ripple: starts when the grade starts rising
    const t = frame.time || 0;
    if (slow > 0.03 && slowPrev <= 0.03 && t - pulseStart > 0.3) pulseStart = t;
    slowPrev = slow;
    const pulse = Math.max(0, 1 - (t - pulseStart) / LOOK.pulseLen);

    // 4. final, at art res
    gl.bindFramebuffer(gl.FRAMEBUFFER, finalT.fb);
    gl.viewport(0, 0, RW, RH);
    pr = P.final; gl.useProgram(pr.p);
    bindTex(pr, 'uScene', 0, gCur.t); bindTex(pr, 'uHud', 1, hudT);
    BL.forEach(([a], i) => bindTex(pr, 'uB' + i, 2 + i, a.t));
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_3D, room.snap ? room.snap.lutT : noLut); gl.uniform1i(pr.loc.uLut, 7);
    bindTex(pr, 'uPal', 8, room.snap ? room.snap.palT : hudT);
    gl.uniform1f(pr.loc.uSnap, room.snap ? 1 : 0); gl.uniform1f(pr.loc.uDither, LOOK.dither);
    gl.uniform2f(pr.loc.uScreen, RW, RH);
    gl.uniform1f(pr.loc.uS, ART);
    gl.uniform1f(pr.loc.uFade, frame.fade ?? 1);
    gl.uniform1f(pr.loc.uFlash, frame.flash ?? 0);
    gl.uniform3fv(pr.loc.uFlashCol, frame.flashCol || [0.5, 0.05, 0.1]);
    gl.uniform2f(pr.loc.uShake, shx * ART, shy * ART);
    gl.uniform2f(pr.loc.uCam, camX, camY);
    gl.uniform1f(pr.loc.uSlow, slow);
    gl.uniform1f(pr.loc.uMono, Math.max(0, Math.min(1, frame.mono || 0)));
    gl.uniform1f(pr.loc.uTime, t);
    gl.uniform1f(pr.loc.uExposure, LOOK.exposure);
    gl.uniform1f(pr.loc.uPulse, slow > 0.03 ? pulse : 0);
    const pa = frame.slowAt;
    gl.uniform2f(pr.loc.uPulseAt, (pa ? pa.x : W / 2) * ART, (pa ? pa.y : H / 2) * ART);
    gl.uniform1f(pr.loc.uHitFlash, Math.max(0, Math.min(1, frame.hitFlash || 0)));
    const ray = frame.hitRay;
    gl.uniform1f(pr.loc.uRayT, ray ? Math.max(0, Math.min(1, ray.t ?? 1)) : 0);
    gl.uniform4f(pr.loc.uRay, ray ? ray.x * ART : 0, ray ? ray.y * ART : 0, ray ? ray.dx || 1 : 1, ray ? ray.dy || 0 : 0);
    draw();

    // 5. present: fit the art-res frame to the canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    pr = P.present; gl.useProgram(pr.p);
    bindTex(pr, 'uSrc', 0, finalT.t);
    gl.uniform2f(pr.loc.uScreen, RW, RH);
    gl.uniform2f(pr.loc.uOut, canvas.width, canvas.height);
    draw();
  }

  // Live tuning from the console: renderer.look.exposure = 1.4, etc.
  const api = { gl, setRoom, render, floatOK, look: LOOK };
  if (typeof window !== 'undefined') window.__renderer = api; // test and tuning hook
  return api;
}
