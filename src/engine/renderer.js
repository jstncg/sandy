// WebGL2 renderer. Passes:
//   1. scene:  composite parallax layers + the dynamic layer, light every pixel (falloff, cones, 2D shadows),
//              add haze in-scatter and rain that only shows where light reaches. HDR target.
//   2. reflect: wet surfaces mirror the lit scene above their surface line, with ripples and fresnel.
//   3. bloom:  bright pass, quarter-res separable blur.
//   4. final:  screen shake, tonemap, grade, Sandevistan green grade (frame.slow), vignette, ordered dither +
//              palette quantize, HUD (never shaken or graded), integer upscale.
import { W, H } from './core.js';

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
  return texelFetch(uPlayX, ivec2(wp), 0).a;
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

vec4 tex(sampler2D t, vec2 px, vec2 size){
  ivec2 ip = ivec2(floor(px));
  if (ip.x < 0 || ip.y < 0 || float(ip.x) >= size.x || float(ip.y) >= size.y) return vec4(0.);
  return texelFetch(t, ip, 0);
}

void main(){
  vec2 s = vec2(gl_FragCoord.x, uScreen.y - gl_FragCoord.y); // screen px, top-left origin
  s = floor(s) + 0.5;
  vec2 wp = uCam + s;

  // Light reaching this point in open air (for haze and rain).
  vec3 air = vec3(0.);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uNumLights) break;
    air += uLCol[i] * hazeAtten(i, wp) * uLHaze[i];
  }

  // Far layer: sky and distant towers. Emissive windows only, plus faint sky tint.
  vec4 far = tex(uFar, uCam * uFarP + s, uFarSize);
  bool femit = far.a > 0.975 && far.a < 0.985;
  vec3 col = mix(uSkyTint, femit ? far.rgb * 0.3 : far.rgb * 0.12, femit ? 1. : far.a);

  // Mid layer: unshadowed, softer lights; lit windows are emissive
  vec4 mid = tex(uMid, uCam * uMidP + s, uMidSize);
  if (mid.a > 0.) {
    // alpha 250/255 marks an emissive pixel (lit windows) on the mid layer
    bool memit = mid.a > 0.975 && mid.a < 0.985;
    vec3 L = uAmbient * 0.8;
    for (int i = 0; i < ${MAX_LIGHTS}; i++) { if (i >= uNumLights) break; L += uLCol[i] * atten(i, wp) * 0.35; }
    vec3 m = memit ? mid.rgb * 0.55 : mid.rgb * L;
    col = mix(col, m, memit ? 1. : mid.a);
  }

  // Near group: play layer, dynamic actors, front layer. Fully lit with shadows.
  vec4 play = tex(uPlay, wp, uRoom);
  vec4 playX = tex(uPlayX, wp, uRoom);
  vec4 dyn = texelFetch(uDyn, ivec2(s), 0);
  vec4 dynX = texelFetch(uDynX, ivec2(s), 0);
  vec4 front = tex(uFront, wp, uRoom);
  vec4 frontX = tex(uFrontX, wp, uRoom);

  vec3 alb = play.rgb; float a = play.a; float emis = playX.r; bool isActor = false;
  // keepHue (scene alpha): how much this pixel keeps its own colour under the Sandevistan grade. Emissive actors
  // and effects (afterimages, slash arcs) keep the most, emissive set dressing (signs) a little.
  float keepHue = play.a * playX.r * 0.35;
  if (dyn.a > 0.) { alb = mix(alb, dyn.rgb, dyn.a); a = max(a, dyn.a); emis = mix(emis, dynX.r, dyn.a); isActor = dyn.a > 0.5; keepHue = max(keepHue, dynX.r * dyn.a); }
  if (front.a > 0.) { alb = mix(alb, front.rgb, front.a); a = max(a, front.a); emis = mix(emis, frontX.r, front.a); isActor = isActor && front.a < 0.5; keepHue = mix(keepHue, frontX.r * 0.35, front.a); }

  if (a > 0.) {
    vec3 L = uAmbient;
    vec3 rim = vec3(0.);
    bool backWall = !isActor && playX.a < 0.5 && front.a < 0.5 && playX.g < 0.01;
    float soft = backWall ? 0.45 : 0.;
    float kWall = backWall ? 0.55 : 1.;
    for (int i = 0; i < ${MAX_LIGHTS}; i++) {
      if (i >= uNumLights) break;
      float at = attenS(i, wp, soft) * kWall;
      if (at <= 0.) continue;
      float sh = shadow(i, wp);
      L += uLCol[i] * at * sh;
      if (isActor) {
        // Rim: actor edge facing the light catches it.
        vec2 dir = normalize(uLPos[i] - wp);
        vec2 q = s + dir * 1.5;
        float edge = 1. - texelFetch(uDyn, ivec2(q), 0).a;
        rim += uLCol[i] * edge * clamp(at * 3.5, 0., 1.) * 0.9;
      }
    }
    vec3 lit = alb * L + alb * rim + alb * emis * 1.6;
    col = mix(col, lit, a);
  }

  // Haze in-scatter: light glows in the rain.
  col += air * 0.16;

  // Rain: three depths of streaks, visible mainly where light is. uTime is world time (frame.rainTime), so drops
  // crawl in time slow. Streaks fall DOWN (+y on screen) along a slant: each column runs top-right to bottom-left,
  // so a drop drifts left as it falls (wind from the right). The head (bottom end) is brightest. In time slow the
  // streak shortens toward a dot, since a crawling drop leaves almost no motion blur.
  float rain = 0.;
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float colw = 3. + fk * 2.;
    vec2 rp = s + vec2(s.y * (0.12 + fk * 0.03), 0.);
    float cx = floor((rp.x + fk * 37.) / colw);
    float h = hash(vec2(cx, fk));
    if (h > 0.55 - fk * 0.1) continue;
    float speed = 260. + fk * 140. + h * 60.;
    float period = 70. + h * 90.;
    float y = mod(rp.y - uTime * speed + h * 400., period);
    float len = (5. + fk * 4.) * mix(1., 0.3, uSlow);
    float inCol = step(abs(mod(rp.x + fk * 37., colw) - colw * 0.5), 0.5);
    rain += inCol * step(y, len) * (0.6 + 0.6 * y / len) * (0.35 + fk * 0.3);
  }
  // Indoors (room.indoor) it only rains behind see-through pixels, such as window glass.
  if (uIndoor > 0.5) rain *= step(a, 0.5);
  float lum = dot(air, vec3(0.3, 0.5, 0.2));
  col += uRain * rain * (vec3(0.025, 0.028, 0.04) + air * 0.55 + vec3(lum) * 0.3);

  o = vec4(col, clamp(keepHue, 0., 1.));
}`;

const REFLECT_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uScene, uPlayX, uDyn;
uniform vec2 uCam, uRoom, uScreen;
uniform float uTime;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
void main(){
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec4 c0 = texelFetch(uScene, ip, 0);
  vec3 c = c0.rgb;
  vec2 s = vec2(gl_FragCoord.x, uScreen.y - gl_FragCoord.y);
  s = floor(s) + 0.5;
  vec2 wp = uCam + s;
  ivec2 wi = ivec2(floor(wp));
  if (wp.x >= 0. && wp.y >= 0. && wp.x < uRoom.x && wp.y < uRoom.y) {
    vec4 x = texelFetch(uPlayX, wi, 0);
    float wet = x.g;
    if (wet > 0.01) {
      float dist = x.b * 255.;
      float ry = s.y - 2. * dist - 1.;
      // ripples: horizontal wobble that changes over time per row
      float row = floor(s.y);
      float wob = (hash(vec2(row, floor(uTime * 9.))) - 0.5) * 2.0 * min(1., dist / 6. + 0.3);
      float rx = s.x + wob;
      if (ry >= 0.) {
        // vertical streak: average a few rows above the mirrored point, like rain-roughened water
        vec3 acc = vec3(0.);
        float wsum = 0.;
        for (int k = -1; k < 6; k++) {
          float fk = float(k);
          float wk = 1. / (1. + abs(fk) * 0.6);
          vec2 q = vec2(rx, uScreen.y - (ry - fk * (1. + dist * 0.04)));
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

const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uSrc;
void main(){
  vec3 c = texture(uSrc, vUv).rgb;
  float l = max(c.r, max(c.g, c.b));
  o = vec4(c * smoothstep(0.35, 1.1, l), 1.);
}`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uSrc; uniform vec2 uDir;
void main(){
  vec3 c = texture(uSrc, vUv).rgb * 0.227;
  c += texture(uSrc, vUv + uDir * 1.38).rgb * 0.316;
  c += texture(uSrc, vUv - uDir * 1.38).rgb * 0.316;
  c += texture(uSrc, vUv + uDir * 3.23).rgb * 0.070;
  c += texture(uSrc, vUv - uDir * 3.23).rgb * 0.070;
  o = vec4(c, 1.);
}`;

const FINAL_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uScene, uBloom, uHud;
uniform vec2 uScreen, uOut, uShake, uCam;
uniform float uFade, uFlash, uSlow, uTime;
uniform vec3 uFlashCol;
float bayer(ivec2 p){
  int i = (p.y & 3) * 4 + (p.x & 3);
  int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
  return (float(m[i]) + 0.5) / 16.;
}
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0., 1.); }
// Lit scene + bloom, tonemapped and base-graded, at internal pixel p (y down). Clamped at the screen edge so a
// screen-shake offset repeats the border row instead of showing black.
vec3 sceneAt(vec2 p){
  p = clamp(p, vec2(0.), uScreen - 1.);
  ivec2 tp = ivec2(p.x, uScreen.y - 1. - p.y);
  vec3 c = texelFetch(uScene, tp, 0).rgb;
  c += texture(uBloom, (vec2(tp) + 0.5) / uScreen).rgb * 0.65;
  c = aces(c * 1.8);
  // grade: cool grey-violet shadows, keep blacks deep
  return mix(c, c * vec3(0.92, 0.94, 1.08), 0.5);
}
float keepAt(vec2 p){
  p = clamp(p, vec2(0.), uScreen - 1.);
  return texelFetch(uScene, ivec2(p.x, uScreen.y - 1. - p.y), 0).a;
}
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
// Sandevistan ramp: near-black green -> deep green -> acid green -> pale hot green.
vec3 greenRamp(float l){
  l = clamp(pow(l, 0.8) * 1.25, 0., 1.);
  vec3 a = vec3(0.004, 0.028, 0.014), b = vec3(0.03, 0.26, 0.09), c = vec3(0.42, 0.98, 0.22), d = vec3(0.88, 1., 0.66);
  if (l < 0.35) return mix(a, b, l / 0.35);
  if (l < 0.75) return mix(b, c, (l - 0.35) / 0.4);
  return mix(c, d, (l - 0.75) / 0.25);
}
void main(){
  // Integer upscale: map output pixel to internal pixel.
  vec2 op = vec2(gl_FragCoord.x, uOut.y - gl_FragCoord.y);
  vec2 sc = uOut / uScreen;
  float k = floor(min(sc.x, sc.y));
  k = max(k, 1.);
  vec2 off = floor((uOut - uScreen * k) * 0.5);
  vec2 ip = floor((op - off) / k);
  if (ip.x < 0. || ip.y < 0. || ip.x >= uScreen.x || ip.y >= uScreen.y) { o = vec4(0.,0.,0.,1.); return; }
  // Screen shake moves the world, not the HUD.
  vec2 sp = ip - uShake;
  vec3 c = sceneAt(sp);
  vec2 uv = (ip + 0.5) / uScreen;
  float rad = length(uv - 0.5);
  if (uSlow > 0.001) {
    // Sandevistan: the world turns to a green luminance ramp. Saturated bright pixels (Kit's magenta and cyan
    // afterimages, the slash arc, muzzle flashes) keep part of their hue so the trail still reads.
    float l = luma(c);
    float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
    float keep = smoothstep(0.08, 0.5, keepAt(sp)) * smoothstep(0.08, 0.3, (mx - mn) / max(mx, 1e-3));
    vec3 g = greenRamp(l);
    vec3 hue = clamp(c + (c - vec3(l)) * 1.6, 0., 1.) * 1.05 + g * 0.15; // push saturation so the trail pops on green
    c = mix(c, mix(g, hue, keep * 0.8), uSlow * 0.92);
    // 1 px chromatic split on shape edges: magenta fringe from the right neighbour, green from the left.
    // Stronger toward the screen edges, like a cheap lens.
    float lr = luma(sceneAt(sp + vec2(1., 0.))), ll = luma(sceneAt(sp - vec2(1., 0.)));
    float ek = uSlow * mix(0.55, 1.4, smoothstep(0.15, 0.55, rad));
    c += ek * (vec3(0.85, 0., 0.75) * max(lr - l, 0.) + vec3(0., 0.9, 0.25) * max(ll - l, 0.));
    // faint scanlines (every other row), a slow bright sweep line, and a thin world-aligned grid
    float row = mod(ip.y, 2.);
    c *= 1. - uSlow * 0.1 * row;
    float sweep = 1. - smoothstep(0., 3., abs(ip.y - mod(uTime * 70., uScreen.y + 40.) + 20.));
    c += uSlow * sweep * vec3(0.02, 0.07, 0.03);
    vec2 gp = mod(ip + uCam - uShake, 24.);
    float grid = (gp.x < 1. || gp.y < 1.) ? 1. : 0.;
    c += uSlow * grid * vec3(0.012, 0.05, 0.022);
  }
  float vig = smoothstep(0.95, 0.35, rad * 1.15);
  c *= mix(mix(0.55, 0.32, uSlow), 1., vig);
  c = mix(c, uFlashCol, uFlash);
  c *= uFade;
  // ordered dither then quantize to 6 bits per channel
  float lv = 48.;
  c = floor(c * lv + bayer(ivec2(ip))) / lv;
  vec4 hud = texelFetch(uHud, ivec2(ip), 0);
  c = mix(c, hud.rgb, hud.a);
  o = vec4(c, 1.);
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
    scene: program(gl, SCENE_FS), reflect: program(gl, REFLECT_FS), bright: program(gl, BRIGHT_FS),
    blur: program(gl, BLUR_FS), final: program(gl, FINAL_FS),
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

  const sceneT = target(W, H), reflT = target(W, H, true);
  const qW = W >> 2, qH = H >> 2;
  const bA = target(qW, qH, true), bB = target(qW, qH, true);
  const dynT = texture(W, H, null), dynXT = texture(W, H, null), hudT = texture(W, H, null);

  let room = null;
  function setRoom(r) {
    // r: { far, mid, play, front } layers (painter layers) + parallax factors
    for (const k of ['farT', 'midT', 'playT', 'playXT', 'frontT', 'frontXT']) if (room && room[k]) gl.deleteTexture(room[k]);
    room = {
      ...r,
      farT: texture(r.far.w, r.far.h, r.far.albedo), midT: texture(r.mid.w, r.mid.h, r.mid.albedo),
      playT: texture(r.play.w, r.play.h, r.play.albedo), playXT: texture(r.play.w, r.play.h, r.play.auxBuf),
      frontT: texture(r.front.w, r.front.h, r.front.albedo), frontXT: texture(r.front.w, r.front.h, r.front.auxBuf),
    };
  }
  function updateLayerTexture(t, layer, which = 'albedo') {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, layer.w, layer.h, gl.RGBA, gl.UNSIGNED_BYTE, layer[which]);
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
    if (!room) return;
    const { cam, lights } = frame;
    const worldTime = frame.rainTime ?? frame.time;
    const slow = Math.max(0, Math.min(1, frame.slow || 0));
    const shx = frame.shake ? Math.round(frame.shake.x || 0) : 0, shy = frame.shake ? Math.round(frame.shake.y || 0) : 0;
    const n = Math.min(MAX_LIGHTS, lights.length);
    for (let i = 0; i < n; i++) {
      const l = lights[i];
      LP[i * 2] = l.x; LP[i * 2 + 1] = l.y;
      LC[i * 3] = l.r; LC[i * 3 + 1] = l.g; LC[i * 3 + 2] = l.b;
      LR[i] = l.radius; LD[i * 2] = l.dirX || 0; LD[i * 2 + 1] = l.dirY || 1; LK[i] = l.cone ?? -1;
      LH[i] = l.haze ?? 1; LS[i] = l.shadow === false ? 0 : 1;
    }
    updateLayerTexture(dynT, frame.dyn, 'albedo');
    updateLayerTexture(dynXT, frame.dyn, 'auxBuf');
    updateLayerTexture(hudT, frame.hud, 'albedo');

    // 1. scene
    let pr = P.scene;
    gl.useProgram(pr.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneT.fb);
    gl.viewport(0, 0, W, H);
    bindTex(pr, 'uFar', 0, room.farT); bindTex(pr, 'uMid', 1, room.midT); bindTex(pr, 'uPlay', 2, room.playT);
    bindTex(pr, 'uPlayX', 3, room.playXT); bindTex(pr, 'uFront', 4, room.frontT); bindTex(pr, 'uFrontX', 5, room.frontXT);
    bindTex(pr, 'uDyn', 6, dynT); bindTex(pr, 'uDynX', 7, dynXT);
    gl.uniform2f(pr.loc.uCam, Math.round(cam.x), Math.round(cam.y));
    gl.uniform2f(pr.loc.uRoom, room.play.w, room.play.h);
    gl.uniform2f(pr.loc.uFarSize, room.far.w, room.far.h);
    gl.uniform2f(pr.loc.uMidSize, room.mid.w, room.mid.h);
    gl.uniform2f(pr.loc.uScreen, W, H);
    gl.uniform1f(pr.loc.uFarP, room.farP); gl.uniform1f(pr.loc.uMidP, room.midP);
    gl.uniform1f(pr.loc.uTime, worldTime);
    gl.uniform1f(pr.loc.uSlow, slow);
    gl.uniform1f(pr.loc.uIndoor, room.indoor ? 1 : 0);
    gl.uniform1f(pr.loc.uRain, room.rain ?? (room.indoor ? 0 : 1));
    gl.uniform3fv(pr.loc.uAmbient, room.ambient);
    gl.uniform3fv(pr.loc.uSkyTint, room.sky);
    gl.uniform1i(pr.loc.uNumLights, n);
    gl.uniform2fv(pr.loc.uLPos, LP); gl.uniform3fv(pr.loc.uLCol, LC); gl.uniform1fv(pr.loc.uLRad, LR);
    gl.uniform2fv(pr.loc.uLDir, LD); gl.uniform1fv(pr.loc.uLCone, LK); gl.uniform1fv(pr.loc.uLHaze, LH);
    gl.uniform1fv(pr.loc.uLShadow, LS);
    draw();

    // 2. reflections
    pr = P.reflect;
    gl.useProgram(pr.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, reflT.fb);
    bindTex(pr, 'uScene', 0, sceneT.t); bindTex(pr, 'uPlayX', 1, room.playXT);
    gl.uniform2f(pr.loc.uCam, Math.round(cam.x), Math.round(cam.y));
    gl.uniform2f(pr.loc.uRoom, room.play.w, room.play.h);
    gl.uniform2f(pr.loc.uScreen, W, H);
    gl.uniform1f(pr.loc.uTime, worldTime);
    draw();

    // 3. bloom
    gl.viewport(0, 0, qW, qH);
    pr = P.bright; gl.useProgram(pr.p); gl.bindFramebuffer(gl.FRAMEBUFFER, bA.fb); bindTex(pr, 'uSrc', 0, reflT.t); draw();
    pr = P.blur; gl.useProgram(pr.p);
    for (let k = 0; k < 2; k++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, bB.fb); bindTex(pr, 'uSrc', 0, bA.t); gl.uniform2f(pr.loc.uDir, 1 / qW, 0); draw();
      gl.bindFramebuffer(gl.FRAMEBUFFER, bA.fb); bindTex(pr, 'uSrc', 0, bB.t); gl.uniform2f(pr.loc.uDir, 0, 1 / qH); draw();
    }

    // 4. final
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    pr = P.final; gl.useProgram(pr.p);
    bindTex(pr, 'uScene', 0, reflT.t); bindTex(pr, 'uBloom', 1, bA.t); bindTex(pr, 'uHud', 2, hudT);
    gl.uniform2f(pr.loc.uScreen, W, H);
    gl.uniform2f(pr.loc.uOut, canvas.width, canvas.height);
    gl.uniform1f(pr.loc.uFade, frame.fade ?? 1);
    gl.uniform1f(pr.loc.uFlash, frame.flash ?? 0);
    gl.uniform3fv(pr.loc.uFlashCol, frame.flashCol || [0.5, 0.05, 0.1]);
    gl.uniform2f(pr.loc.uShake, shx, shy);
    gl.uniform2f(pr.loc.uCam, Math.round(cam.x), Math.round(cam.y));
    gl.uniform1f(pr.loc.uSlow, slow);
    gl.uniform1f(pr.loc.uTime, frame.time || 0);
    draw();
  }

  return { gl, setRoom, render, floatOK };
}
