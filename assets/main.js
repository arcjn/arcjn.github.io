// A clear pond with a 404 floating in it, by day and by night. Everything here runs in the browser.
import * as T from './three.pond.min.js?v=14';
import { makeFrog } from './frog.js?v=14';
import { makeFloats } from './play.js?v=9';
import { makeKoi, JOINTS, ROW } from './koi.js?v=12';

// ---------------------------------------------------------------------------
// The numbers this scene is built to. Change them here and the scene follows.
// ---------------------------------------------------------------------------
export const SPEC = {
  normalStrength: 0.6,          // pebbles on the pond floor
  roughDry: 0.85,               // dry stone
  roughWet: 0.08,               // stone at and below the waterline
  lightWidth: 1.0,              // main light, metres across
  aoRadius: 0.4,                // metres, ambient light only
  fogDensity: 0.02,             // per metre
  neon: 5,                      // the lit 404 at night, times brighter than white
  bloomThreshold: 1.0,          // white
  bloomAmount: 0.055,           // low
  keyToFill: 4,                 // main light against the blue fill
  fishDepth: [0.10, 0.40],      // metres
  apparentDepth: 0.75,          // a quarter shallower
  fishCount: 6,                 // five to seven
  ringReach: 1.0,               // metres
  flies: 26,                    // twenty to thirty
  frogRoughness: 0.25,          // wet skin
  wakeAngle: 40                 // degrees, whole V
};

const HERE = new URL('.', import.meta.url).href;
const qs = new URLSearchParams(location.search);
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const small = Math.min(innerWidth, innerHeight) < 560 || /Mobi|Android/i.test(navigator.userAgent);
const V3 = (x, y, z) => new T.Vector3(x, y, z), C3 = (r, g, b) => new T.Color().setRGB(r, g, b);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const LUM = c => .2126 * c.r + .7152 * c.g + .0722 * c.b, unit = c => c.clone().multiplyScalar(1 / LUM(c));

// Layout, in metres. Water level is y = 0. The camera stands over the near edge and looks down across the pond.
const KEY = { near: 3, far: 30, angle: .62 };
const bedY = (x, z) => -(.50 + .62 * ease(2.1, .2, z) + .45 * ease(.4, -7, z) + .22 * ease(2.2, 5, Math.abs(x)) + .05 * Math.sin(x * 1.7 + z * .8) + .03 * Math.sin(z * 2.3 - x));

// ---------------------------------------------------------------------------
// Shared shader pieces
// ---------------------------------------------------------------------------
const U = {                                                     // uniforms every material can see
  uT: { value: 0 }, uDay: { value: 0 }, uMirror: { value: 0 }, uGobo: { value: null }, uCaus: { value: null }, uNoise: { value: null },
  uSkyTop: { value: C3(0, 0, 0) }, uSkyHor: { value: C3(0, 0, 0) }, uGnd: { value: C3(0, 0, 0) },
  uStill: { value: 0 }, uRefl: { value: null }, uReflMat: { value: new T.Matrix4() }, uPuddle: { value: null }, uKeyCol: { value: C3(1, 1, 1) }, uKeyDir: { value: V3(0, 1, 0) }
};
const IGN = `float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}`;

// How much work the picture may be. Level 3 draws everything afresh in every frame. The light levels, 0 to 2, hold the camera still and paint whatever never
// moves (floor, rocks, log, resting lily pads) once, at full quality; each frame then only adds what moves, its shadows and the sunlight on the floor.
// 0 and 1 also use smaller textures and draw at most 30 pictures a second. page.js picks the level, and steps down if that was too hopeful.
const LEVELS = [
  { lite: 1, least: .12e6, px: .30e6, dpr: 1.5, fps: 30, shadow: 768, still: 1024, taps: 1, shadowEvery: 2, mirror: .30, mirrorEvery: 4, caustic: 256, stones: 26, grass: 260, leaves: 50, drops: 90, motes: 0, bloom: 3, rings: 8, aa: 1, ao: 8, beams: 0, polish: 4 },
  { lite: 1, least: .40e6, px: 2.4e6, dpr: 2.25, fps: 30, big: 1, shadow: 1024, still: 1536, taps: 4, shadowEvery: 2, mirror: .36, mirrorEvery: 2, caustic: 512, stones: 110, grass: 1300, leaves: 180, drops: 180, motes: 16, bloom: 4, rings: 14, aa: 1, ao: 12, beams: 12, glow: 1, polish: 8 },
  { lite: 1, least: .80e6, px: 3.6e6, dpr: 2, fps: 0, big: 1, shadow: 1024, still: 2048, taps: 4, shadowEvery: 1, mirror: .45, mirrorEvery: 2, caustic: 512, stones: 130, grass: 2600, leaves: 260, drops: 320, motes: 34, bloom: 4, rings: 18, aa: 1, ao: 14, beams: 16, glow: 1, polish: 10 },
  { lite: 0, least: 1.3e6, px: 3.0e6, dpr: 2, fps: 0, glow: 1, search: 12, soft: 18, shadow: 2048, shadowEvery: 2, mirror: .55, mirrorEvery: 2, caustic: 512, stones: 130, grass: 2600, leaves: 260, drops: 320, motes: 34, bloom: 5, rings: 18, aa: 1, ao: 14, beams: 26, blur: 18 }
];
let Q = LEVELS[3]; const PLAIN = { shadow: T.ShaderChunk.shadowmap_pars_fragment, lights: T.ShaderChunk.lights_fragment_begin }, MRT = still => Q.lite && !still ? 'highp vec4 outAmb;' : 'layout(location = 1) out highp vec4 outAmb;';

// Point 3: a light with real width. Blockers near the surface give sharp shadows, far ones give soft shadows.
function setShaders() {
{
  const c = PLAIN.shadow.replace('float getShadow(', 'float getShadowPlain('), at = c.lastIndexOf('#endif');
  const B = Q.search || 12, F = Q.soft || 18;
  T.ShaderChunk.shadowmap_pars_fragment = c.slice(0, at) + `
  ${IGN}
  float metres(float z){ return ${(KEY.near * KEY.far).toFixed(4)} / (${KEY.far.toFixed(4)} - z * ${(KEY.far - KEY.near).toFixed(4)}); }
  vec2 disk(int i, float n, float a){ float r = sqrt((float(i) + .5) / n), t = float(i) * 2.39996323 + a; return r * vec2(cos(t), sin(t)); }
  float getShadow(sampler2D map, vec2 size, float strength, float bias, float width, vec4 coord){
    vec3 c = coord.xyz / coord.w;
    if (coord.w <= 0. || c.z > 1. || any(lessThan(c.xy, vec2(0.))) || any(greaterThan(c.xy, vec2(1.)))) return 1.;
    float gobo = mix(1., textureLod(uGobo, c.xy, 0.).r, uDay), here = metres(c.z), eps = .024 + .0012 * here; if (gobo < .03) return 0.;
    if (uMirror > .5) return gobo * step(here - eps * 2., metres(unpackRGBAToDepth(textureLod(map, c.xy, 0.))));
    #ifdef HARD
    vec2 tx = c.xy * size - .5, f = fract(tx); tx = (floor(tx) + .5) / size; vec2 o = vec2(1. / size.x, 0.); vec4 z = vec4(metres(unpackRGBAToDepth(textureLod(map, tx, 0.))), metres(unpackRGBAToDepth(textureLod(map, tx + o.xy, 0.))), metres(unpackRGBAToDepth(textureLod(map, tx + o.yx, 0.))), metres(unpackRGBAToDepth(textureLod(map, tx + o.xx, 0.)))), t = step(here - eps * 1.7, z); f = smoothstep(.0, 1., f); return gobo * mix(mix(t.x, t.y, f.x), mix(t.z, t.w, f.x), f.y);
    #else
    float uvPerMetre = 1. / (2. * here * ${Math.tan(KEY.angle).toFixed(5)}), turn = ign(gl_FragCoord.xy) * 6.2831853;
    if (vW.y < -.16 || gl_FragCoord.w < .135) { float s = 0.; for (int i = 0; i < 8; i++) s += step(here - eps * 2.5, metres(unpackRGBAToDepth(textureLod(map, c.xy + disk(i, 8., turn) * .045 * uvPerMetre, 0.)))); return gobo * s * .125; }
    float sum = 0., n = 0., reach = .5 * width * uvPerMetre * .8;
    for (int i = 0; i < ${B}; i++) { float d = metres(unpackRGBAToDepth(textureLod(map, c.xy + disk(i, ${B}., turn) * reach, 0.))); if (d < here - eps) { sum += d; n += 1.; } }
    for (int i = 0; i < 5; i++) { float d = metres(unpackRGBAToDepth(textureLod(map, c.xy + (i == 0 ? vec2(0.) : disk(i - 1, 4., turn) * reach * .24), 0.))); if (d < here - eps) { sum += d; n += 1.; } }      // close by too, so a thin blocker is never missed
    if (n < .5) return gobo;
    float blocker = sum / n, blur = max(.5 * width * (here - blocker) / blocker * uvPerMetre, 1.1 / size.x), lit = 0.;
    for (int i = 0; i < ${F}; i++) lit += step(here - eps * (1. + blur * 22.), metres(unpackRGBAToDepth(textureLod(map, c.xy + disk(i, ${F}., turn + 1.7) * blur, 0.))));
    return gobo * lit / ${F}.;
    #endif
  }
` + c.slice(at);
}

{
  const c = 'lights_fragment_begin', call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  T.ShaderChunk[c] = PLAIN.lights.replaceAll(call, 'if ( directLight.visible && max( directLight.color.r, max( directLight.color.g, directLight.color.b ) ) > .0015 ) ' + call)
    .replace('( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap', '( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0. ) ? getShadow( spotShadowMap').replace('#if ( NUM_SPOT_LIGHTS > 0 )', 'vec3 beforeKey = reflectedLight.directDiffuse + reflectedLight.directSpecular;\n#if ( NUM_SPOT_LIGHTS > 0 )');
}
}

const CAUSTIC = () => `${Q.lite ? 'float caustic(vec2 p){ p /= 2.4; float t = uT * .012; vec2 w = .012 * vec2(sin(p.y * 15. + uT * .8), cos(p.x * 13. - uT * .7)); float a = texture2D(uCaus, p + w + vec2(t, t * .6)).r, b = texture2D(uCaus, p * 1.13 - w * 1.4 + vec2(-t * .8, t) + .37).r; return a * (.60 + .85 * min(b, 1.3)); }' : 'float caustic(vec2 p){ return texture2D(uCaus, p / 2.4).r; }'}`;
const HEAD = still => `
${MRT(still)}
uniform float uT, uDay, uMirror, uStill; uniform sampler2D uGobo, uCaus; uniform highp sampler3D uNoise; uniform vec3 uSkyTop, uSkyHor, uGnd, uKeyCol, uKeyDir; varying vec3 vW; varying vec3 vL;
vec3 skyEnv(vec3 d, float r){ vec3 c = mix(uSkyHor, uSkyTop, smoothstep(0., .7, d.y)); return mix(uGnd, c, smoothstep(-.25 - .3 * r, .12 + .3 * r, d.y)); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); return textureLod(uNoise, (i + f*f*(3.-2.*f) + .5) / ${Q.lite && !Q.big ? '32.' : '64.'}, 0.).r; }
const mat3 RT = mat3(.36, .48, -.80, -.80, .60, 0., .48, .64, .60);
${Q.lite && !still ? 'float fb(vec3 p){ return n3(p) * .60 + n3(RT * p * 2.6) * .40; }' : 'float fb(vec3 p){ float a = n3(p) * .5; p = RT * p * 2.03; a += n3(p) * .28; p = RT * p * 2.07; a += n3(p) * .15; p = RT * p * 2.11; return a + n3(p) * .07; }'}
vec3 bump(vec3 n, vec3 p, float h){ vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx); float d = dot(sx, r1); return normalize(abs(d) * n - sign(d) * (dFdx(h) * r1 + dFdy(h) * r2)); }
${CAUSTIC()}
`;
// Every solid surface writes direct light and ambient light separately, so point 4's
// shading in the creases can be applied to the ambient part alone.
function lit(mat, o = {}) {
  const { uniforms, ...words } = o, key = 'lit' + JSON.stringify(words);
  mat.customProgramCacheKey = () => key;
  if (o.still) mat.userData.still = true;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    s.vertexShader = ('varying vec3 vW; varying vec3 vL; uniform float uT, uDay;\n' + (o.vhead || '') + '\n' + s.vertexShader)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position;\n' + (o.vert || ''))
      .replace('#include <project_vertex>', `
        vec4 wP = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wP = instanceMatrix * wP;
        #endif
        wP = modelMatrix * wP; vW = wP.xyz; ${o.sway || ''}
        if (wP.y < 0.) wP.y *= ${SPEC.apparentDepth.toFixed(3)};                // point 15: things under water look a quarter shallower
        vec4 mvPosition = viewMatrix * wP; gl_Position = projectionMatrix * mvPosition;`);
    const wetPart = (o.rough || '') + (o.wet ? `
        float wt = 1. - smoothstep(.012, ${o.wet.toFixed(3)}, vW.y); roughnessFactor = mix(roughnessFactor, ${SPEC.roughWet.toFixed(2)}, wt); diffuseColor.rgb *= mix(1., .55, wt);` : '');
    if (o.plain !== undefined) s.fragmentShader = s.fragmentShader.replace('#include <specularmap_fragment>', `#include <specularmap_fragment>\n float roughnessFactor = ${o.plain.toFixed(3)};\n` + wetPart)
      .replace('#include <lights_phong_fragment>', '#include <lights_phong_fragment>\n float rf2 = max(roughnessFactor * roughnessFactor, .012); material.specularShininess = clamp(2. / (rf2 * rf2) - 2., 2., 700.); material.specularColor = vec3(.040);')
      .replace('#include <lights_fragment_maps>', `{ vec3 rd = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix); float gloss = (1. - roughnessFactor) * ${(o.env ?? 1).toFixed(2)}; reflectedLight.indirectSpecular += skyEnv(rd, roughnessFactor) * gloss * (.035 + .6 * pow(1. - max(dot(geometryNormal, geometryViewDir), 0.), 4.)); }`);
    s.fragmentShader = (HEAD(o.still) + (o.fhead || '') + '\n' + s.fragmentShader)
      .replace('#include <color_fragment>', (o.keepColor ? '' : '#include <color_fragment>\n') + (o.color || ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + wetPart)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (o.normal || ''))
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        { vec3 rd = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix); radiance += skyEnv(rd, material.roughness) * ${(o.env ?? 1).toFixed(2)}; }`)
      .replace('#include <opaque_fragment>', `
        vec3 dirL = reflectedLight.directDiffuse + reflectedLight.directSpecular * ${o.noSpec || '1.'} + totalEmissiveRadiance;
        vec3 ambL = reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular;
        if (uDay > .01 && uMirror + uStill < .5 && vW.y < -.01) dirL *= mix(1., .40 + 2.5 * min(caustic(vW.xz + vW.y * .4), 2.2), uDay * smoothstep(-.01, -.12, vW.y));
        ${o.out || ''}
        ${o.still ? 'vec3 keyL = max(reflectedLight.directDiffuse + reflectedLight.directSpecular - beforeKey, vec3(0.)) * uStill; outAmb = vec4(keyL, 1.); gl_FragColor = vec4(dirL - keyL + ambL * mix(1., .86, uMirror), vViewPosition.z);' : `outAmb = vec4(ambL, 1.); gl_FragColor = vec4(dirL + ambL * ${Q.lite ? '.86' : 'uMirror'}, ${o.alpha || 'vViewPosition.z'});`}`)
      .replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '').replace('#include <fog_fragment>', '').replace('#include <premultiplied_alpha_fragment>', '').replace('#include <dithering_fragment>', '');
  };
  return mat;
}
const std = (p, o = {}) => { if (!Q.lite || o.still) { if (!Q.lite) { const { still, ...w } = o; o = w; } return lit(new T.MeshStandardMaterial(p), o); } const { roughness = 1, ...q } = p; const m = new T.MeshPhongMaterial({ ...q, shininess: 20, specular: 0x000000 }); m.defines = { HARD: '' }; return lit(m, { ...o, plain: roughness }); };

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------
const loader = new T.TextureLoader();
const tex = (name, srgb, rep) => new Promise((ok, no) => loader.load(HERE + 'tex/' + name, t => {
  t.wrapS = t.wrapT = T.RepeatWrapping; if (rep) t.repeat.set(...rep); t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.anisotropy = 8; ok(t);
}, undefined, no));

function unpack(idx, buf, k, linear) {
  const e = idx[k], g = new T.BufferGeometry(), n = e.n, p = new Uint16Array(buf, e.p, n * 4), P = new Float32Array(n * 3), c8 = new Uint8Array(buf, e.c, n * 4), C = new Float32Array(n * 3), X = new Float32Array(n);
  for (let i = 0; i < n; i++) { for (let a = 0; a < 3; a++) { P[i * 3 + a] = e.lo[a] + p[i * 4 + a] / 65535 * e.sc[a]; const c = c8[i * 4 + a] / 255; C[i * 3 + a] = linear ? c : Math.pow(c, 2.2); } X[i] = c8[i * 4 + 3] / 255; }
  g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('color', new T.BufferAttribute(C, 3)); g.setAttribute('aX', new T.BufferAttribute(X, 1));
  g.setAttribute('normal', new T.InterleavedBufferAttribute(new T.InterleavedBuffer(new Int8Array(buf, e.q, n * 4), 4), 3, 0, true));
  g.setIndex(new T.BufferAttribute(new Uint16Array(buf, e.i, e.t * 3), 1)); return g;
}

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------
export async function start(canvas, hooks = {}) {
  const level = clamp(hooks.level ?? +(qs.get('level') ?? 3), 0, 3); Q = LEVELS[level]; const lite = Q.lite, smooth = Q.aa && !(hooks.size < 1), seg = (a, b) => level ? a : b; setShaders();
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false }); renderer.debug.checkShaderErrors = qs.has('still');
  if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2 is needed');
  renderer.getContext().getExtension('EXT_color_buffer_float'); renderer.getContext().getExtension('EXT_color_buffer_half_float');
  renderer.toneMapping = T.NoToneMapping; renderer.outputColorSpace = T.LinearSRGBColorSpace; renderer.autoClear = false;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.BasicShadowMap; renderer.shadowMap.autoUpdate = false;

  const [pc, pn, around, idx, buf] = await Promise.all([
    tex(`pebbles_color${lite && !Q.big ? '-lite' : ''}.webp`, 1), tex(`pebbles_normal${lite && !Q.big ? '-lite' : ''}.webp`), tex(`around${lite && !Q.big ? '-lite' : ''}.webp`, 1),
    fetch(HERE + `models/life${level ? '' : '-lite'}.json?v=12`).then(r => r.json()), fetch(HERE + `models/life${level ? '' : '-lite'}.bin?v=12`).then(r => r.arrayBuffer())]);
  const model = (k, lin) => unpack(idx, buf, k, lin);

  const scene = new T.Scene(), glass = new T.Scene();           // solid things / see-through things
  const cam = new T.PerspectiveCamera(50, 1, .1, 120);
  const add = (g, m, o = {}) => { const x = new T.Mesh(g, m); x.castShadow = o.cast ?? true; x.receiveShadow = o.recv ?? true; if (o.at) x.position.set(...o.at); if (o.rot) x.rotation.set(...o.rot); if (o.scale) x.scale.setScalar(o.scale); (o.to || scene).add(x); return x; };
  const R = rng(7), rr = (a, b) => a + (b - a) * R(), EU0 = new T.Euler();

  // ---- lights: one wide warm light from the side, one cool fill (point 8)
  const key = new T.SpotLight(0xffffff, 1, 0, KEY.angle, .25, 0); key.castShadow = true; key.shadow.mapSize.setScalar(Q.shadow);
  key.shadow.camera.near = KEY.near; key.shadow.camera.far = KEY.far; key.shadow.radius = SPEC.lightWidth; key.shadow.normalBias = .020; scene.add(key, key.target);
  const fill = new T.HemisphereLight(0xffffff, 0xffffff, 1); scene.add(fill);
  const glows = [-.85, 0, .85].map(x => { const l = new T.PointLight(0xffffff, 0, 8, 2); l.userData.x = x; if (!lite || x === 0) scene.add(l); return l; });      // the 404 lights its own water at night

  // ---- what the water mirrors: trees all round, with one gap of sky. The camera itself never looks up at it.
  const moonAt = V3(.325, .2, -1);
  const sky = new T.Mesh(new T.SphereGeometry(60, 48, 24), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms: { ...U, uAround: { value: around }, uMoon: { value: moonAt } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `${MRT()} uniform sampler2D uAround; uniform float uDay; uniform vec3 uMoon; varying vec3 vD;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){ vec3 d = normalize(vD); float az = atan(d.x, -d.z) / 6.2831853 + .5, el = asin(clamp(d.y, 0., 1.)) / 1.0821; vec3 c = textureGrad(uAround, vec2(az, min(el, .995)), vec2(.0006, 0.), vec2(0., .002)).rgb; c = mix(c, vec3(.16, .33, .66), smoothstep(.92, 1., el));
        float open = smoothstep(.20, .42, c.b); vec3 n = mix(vec3(.0012, .0030, .0060), mix(vec3(.024, .046, .110), vec3(.008, .018, .052), el), open);
        vec3 m = normalize(uMoon); float md = dot(d, m); n += vec3(1., .90, .70) * (1.5 * smoothstep(.99945, .99968, md) + .10 * pow(max(md, 0.), 260.)) ; vec2 sg = vec2(az * 420., el * 90.); float st = h2(floor(sg)); n += vec3(.8, .9, 1.) * open * step(.993, st) * smoothstep(.30, .05, length(fract(sg) - .5)) * .30;
        outAmb = vec4(0., 0., 0., 1.); gl_FragColor = vec4(mix(n, c * mix(vec3(1.2), vec3(.98, 1.16, 1.42), open), uDay), 1000.); }`
  })); sky.frustumCulled = false; sky.renderOrder = 9; scene.add(sky);

  // light levels: layer 1 holds what never moves. It is painted once (see `bake`) and only painted again when the light or the window changes
  const casters = new T.Camera(); casters.layers.enableAll(); { const d = renderer.shadowMap.render; renderer.shadowMap.render = (l, s_, c) => d.call(renderer.shadowMap, l, s_, lite ? casters : c); }
  const keepStill = () => { scene.traverse(x => { if (x.isMesh && x.material.userData.still) x.layers.set(1); }); sky.layers.set(1); for (const l of [key, fill, ...glows]) { l.layers.enable(1); l.layers.enable(5); } };
  const deepOnly = [], tiny = [];
  { const q = rng(5), NN = !level ? 32 : 64, d = new (!level ? Uint8Array : Uint16Array)(NN ** 3); for (let i = 0; i < d.length; i++) d[i] = !level ? q() * 255 : T.DataUtils.toHalfFloat(q()); const t = new T.Data3DTexture(d, NN, NN, NN); Object.assign(t, { format: T.RedFormat, type: !level ? T.UnsignedByteType : T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, wrapR: T.RepeatWrapping, needsUpdate: true }); U.uNoise.value = t; }
  // ---- pond floor: pebbles and sand, no green
  for (const t of [pc, pn]) t.repeat.set(36 / 2, 30 / 2);
  { const g = new T.PlaneGeometry(36, 30, seg(84, 44), seg(76, 40)).rotateX(-Math.PI / 2).translate(0, 0, -9), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, bedY(p.getX(i), p.getZ(i))); g.computeVertexNormals();
    add(g, std({ map: pc, normalMap: pn, normalScale: new T.Vector2(SPEC.normalStrength, SPEC.normalStrength), roughness: .6 }, { still: 1, env: 0, color: 'float silt = smoothstep(.46, .74, n3(vW * 1.3 + 2.) * .65 + n3(vW * 4.1) * .35); diffuseColor.rgb = pow(diffuseColor.rgb, vec3(1.45)); diffuseColor.rgb = mix(diffuseColor.rgb * vec3(1.02, 1.0, .93), diffuseColor.rgb * vec3(.30, .25, .185), silt * .85);' }), { cast: false }); }

  { const floor = scene.children[scene.children.length - 1]; floor.renderOrder = 4; deepOnly.push(floor); }                          // the floor comes last: whatever stands on it has already hidden its share

  // ---- rocks: dry on top, wet where the water reaches them
  const rockMat = (moss, o = {}) => std({ vertexColors: true, roughness: SPEC.roughDry }, { still: 1, wet: .035, env: .45, keepColor: true, vhead: 'attribute float aX; varying float vMoss;\n', vert: 'vMoss = aX;', fhead: 'varying float vMoss;',
    color: `float f1 = fb(vW * 3.3), f2 = fb(vW * 13.), ly = .5 + .5 * sin(vW.y * 46. + f1 * 11.); vec3 rc = mix(vec3(.050, .030, .016), vec3(.27, .165, .075), clamp(f1 * 1.7 - .30, 0., 1.)); rc = mix(rc, vec3(.21, .165, .12), ly * .25); rc *= .45 + 1.05 * f2;${moss === 1 ? ' { float gn = n3(vW * 70.), cr = abs(fb(vW * vec3(6., 9., 8.) + 4.) - .5), lc = smoothstep(.60, .68, n3(vW * 21. + 9.) * .7 + n3(vW * 55.) * .3); rc = mix(rc, vec3(.215, .190, .160) * (.35 + 1.15 * f2), .62) * (.78 + .44 * gn); rc *= mix(.58, 1., smoothstep(.0, .022, cr)); rc = mix(rc, vec3(.33, .34, .24) * (.7 + .5 * gn), lc * .55 * smoothstep(.04, .12, vW.y)); }' : ''}
      float under = smoothstep(.01, -.06, vW.y); rc = mix(rc, vec3(.20, .130, .040) * (.3 + 1.2 * f2), under * smoothstep(.40, .75, vColor.g * .6 + f2 * .5) * .65);
      float ms = ${moss.toFixed(2)} * vMoss * smoothstep(.44, .58, f1 * .62 + f2 * .5 + .10 * smoothstep(.10, -.25, vL.z)${moss === 1 ? ' - .55 * smoothstep(.44, .20, length((vL.xz - vec2(-.42, .07)) * vec2(.95, 1.15)))' : ''}) * smoothstep(.02, .07, vW.y); vec3 mc = mix(vec3(.060, .095, .012), vec3(.23, .24, .030), f2 * 1.3 - .15); diffuseColor.rgb = mix(rc, mc, ms);`,
    normal: 'normal = bump(normal, -vViewPosition, (fb(vW * 15.) + .35 * fb(vW * 44.) * vMoss) * .020);' });
  const ROCKS = [[0, -1.62, -.20, 2.20, .44], [1, -2.20, -.10, 1.90, .50], [2, -1.02, -.36, 2.55, .32], [1, -.92, -.40, 1.72, .30], [0, -.62, -.44, 1.20, .30], [2, -1.48, -.42, 1.25, .28], [2, .02, -.52, 2.30, .11], [0, .44, -.54, 1.66, .13], [1, .52, -.50, 2.46, .17], [0, -.30, -.54, 1.98, .12], [1, .98, -.46, 1.20, .25], [2, 1.85, -.36, .95, .34], [2, .20, -.55, 1.15, .12], [0, -.12, -.55, 2.62, .14],
    [0, -3.70, -.12, -2.9, .62], [1, -4.60, -.02, -3.5, .85], [2, -2.95, -.34, -2.3, .42], [1, 4.3, -.10, -2.6, .72], [0, 3.55, -.32, -1.9, .42], [2, -5.4, .0, -1.6, .8], [2, 5.3, .02, -1.0, .8]];
  const boulder = rockMat(.45); for (const k of [0, 1, 2]) { const L = ROCKS.filter(q => q[0] === k), g = model('rock' + k, 1), x = new T.InstancedMesh(g, boulder, L.length); L.forEach(([, a, b, c, q], i) => { EU0.set(.3 * Math.sin(a * 9), a * 5 + c * 3, .25 * Math.cos(c * 7)); x.setMatrixAt(i, new T.Matrix4().compose(V3(a, b, c), new T.Quaternion().setFromEuler(EU0), V3(q, q, q))); }); x.castShadow = x.receiveShadow = true; x.frustumCulled = false; scene.add(x); }
  // loose cobbles between them
  { const g = new T.IcosahedronGeometry(1, seg(3, 2)), a = g.attributes.position, v = V3(); for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); const k = 1 + .10 * Math.sin(v.x * 2.3 + 1) * Math.cos(v.z * 2.9) + .06 * Math.sin(v.y * 4.1 + v.x * 3); a.setXYZ(i, v.x * k, v.y * k * .62, v.z * k * .82); } g.computeVertexNormals();
    const n = Q.stones, x = new T.InstancedMesh(g, std({ roughness: .5 }, { still: 1, env: .2, color: 'float cf = fb(vW * 9.); diffuseColor.rgb *= .45 + 1.1 * cf;', normal: 'normal = bump(normal, -vViewPosition, fb(vW * 26.) * .006);' }), n), m4 = new T.Matrix4(), tint = [C3(.20, .17, .13), C3(.30, .25, .18), C3(.26, .17, .085), C3(.14, .135, .125), C3(.34, .31, .26)];
    for (let i = 0; i < n; i++) { const t = R(), cx = rr(-2.6, 2.6) * (.5 + .7 * t), cz = 2.75 - 4.6 * Math.pow(R(), .8), q = .035 + .085 * R() ** 2; EU0.set(rr(-.3, .3), rr(0, 6.3), rr(-.3, .3)); x.setMatrixAt(i, m4.compose(V3(cx, bedY(cx, cz) + q * .18, cz), new T.Quaternion().setFromEuler(EU0), V3(q * rr(.9, 1.4), q, q))); x.setColorAt(i, tint[R() * 5 | 0]); }
    x.castShadow = !lite; x.receiveShadow = true; x.frustumCulled = false; scene.add(x); deepOnly.push(x); }
  const perch = new T.Group(); scene.add(perch); const slab = add(model('slab', 1), rockMat(1), { to: perch });

  // ---- the 404: pool floats, half sunk, with light inside them at night
  const soften = (p, r = .07) => { const o = [], n = p.length; p.forEach((q, i) => { if (i === 0 || i === n - 1) { o.push(V3(q[0], q[1], 0)); return; } const A = V3(...p[i - 1], 0), B = V3(...q, 0), D = V3(...p[i + 1], 0), a = B.clone().lerp(A, Math.min(.45, r / B.distanceTo(A))), d = B.clone().lerp(D, Math.min(.45, r / B.distanceTo(D)));
      for (const t of [0, .25, .5, .75, 1]) o.push(a.clone().multiplyScalar((1 - t) ** 2).addScaledVector(B, 2 * t * (1 - t)).addScaledVector(d, t * t)); }); return o; };
  const glow = [{ value: 0 }, { value: 0 }, { value: 0 }], floats = new T.Group(), TR = .112; floats.position.set(0, -.115, .15); scene.add(floats);
  const calmSpec = 'min(1., .9 / max(max(reflectedLight.directSpecular.r, reflectedLight.directSpecular.g), 1e-4))';
  const vinyl = (k, ring) => std({ roughness: .20 }, { env: .85, noSpec: calmSpec, uniforms: { uGlow: glow[k] }, vhead: 'varying vec3 vON;\n', vert: 'vON = normal;', fhead: 'varying vec3 vON; uniform float uGlow;',
    color: `vec3 coral = vec3(.86, .140, .080), cream = vec3(.86, .74, .53); float stripe = 0.; ${ring ? 'float sa = atan(vL.x / .267, (vL.y - .44) / .44) / 6.2831853 * 8. + .5; stripe = step(.5, fract(sa * .5)); float weld = 1. - smoothstep(.0, .035, abs(fract(sa + .5) - .5));' : 'float weld = 0.;'} diffuseColor.rgb = mix(coral, cream, stripe) * (1. - .35 * weld) * (.94 + .1 * n3(vL * 9.));`,
    normal: lite ? 'normal = normalize(normal + .022 * vec3(sin(vL.y * 17. + 2. * sin(vL.x * 11.)), sin(vL.x * 19. + 2. * sin(vL.y * 9.)), sin(vL.z * 23. + vL.y * 13.)));' : 'normal = normalize(normal + (vec3(n3(vL * 7.), n3(vL * 7. + 9.), n3(vL * 7. + 21.)) - .5) * .10);',
    out: `vec3 nw = inverseTransformDirection(normal, viewMatrix); dirL += diffuseColor.rgb * uKeyCol * .050 * uDay * (.62 + .38 * nw.y); dirL *= mix(1., (.82 + .26 * nw.y) * (1. + .7 * uMirror), uDay); vec3 lamp = mix(vec3(1., .030, .050), vec3(1., .36, .05), stripe); float sunk = smoothstep(.0, -.03, vW.y) * uDay; dirL *= mix(vec3(1.), vec3(.34, .50, .58), sunk); ambL *= mix(vec3(1.), vec3(.45, .62, .70), sunk); dirL += lamp * uGlow * (.10 + .90 * pow(max(normalize(vON).z, 0.), 16.));` });
  const tube = (pts, closed, along, sides) => new T.TubeGeometry(new T.CatmullRomCurve3(pts, closed, 'centripetal', .5), along, TR, sides, closed);
  const FOUR = [[[-.055, .88], [-.27, .345], [.273, .345]], [[.121, .64], [.121, -.10]]];
  const fuse = list => { let n = 0, m = 0; for (const g of list) { n += g.attributes.position.count; m += g.index.count; } const P = new Float32Array(n * 3), N = new Float32Array(n * 3), I = new Uint32Array(m); let a = 0, b = 0; for (const g of list) { P.set(g.attributes.position.array, a * 3); N.set(g.attributes.normal.array, a * 3); for (let i = 0; i < g.index.count; i++) I[b++] = g.index.array[i] + a; a += g.attributes.position.count; } const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); g.setIndex(new T.BufferAttribute(I, 1)); return g; };
  const shape = (k, sides, along) => k === 1 ? tube(Array.from({ length: 36 }, (_, i) => V3(.267 * Math.sin(i / 36 * 2 * Math.PI), .44 + .44 * Math.cos(i / 36 * 2 * Math.PI), 0)), true, Math.round(along * 1.6), sides) : fuse(FOUR.flatMap(p => { const q = soften(p, .10); return [tube(q, false, along, sides), ...[q[0], q[q.length - 1]].map(e => new T.SphereGeometry(TR * .999, sides, Math.ceil(sides * .7)).translate(e.x, e.y, 0))]; }));
  const digits = [-.785, 0, .785].map((x, k) => { const g = new T.Group(); g.position.x = x; floats.add(g); add(shape(k, seg(20, 12), seg(54, 30)), vinyl(k, k === 1), { to: g }); const rough = new T.Mesh(shape(k, 6, 14)); rough.visible = false; rough.userData.skip = 1; g.add(rough); g.userData.rough = rough;
    add(new T.CylinderGeometry(.022, .026, .035, seg(14, 8)).rotateX(Math.PI / 2), std({ color: C3(.86, .52, .36), roughness: .35 }, { env: .5, uniforms: { uGlow: glow[k] }, fhead: 'uniform float uGlow;', out: 'dirL += diffuseColor.rgb * (uKeyCol * .07 * uDay + uGlow * vec3(.55, .20, .12));' }), { to: g, at: k === 1 ? [.267, .44, TR] : [.215, .345, TR], cast: false }); return g; });

  // ---- plants
  const blade = (w, h, bend, n = 5) => { const P = [], N = [], I = []; for (let i = 0; i <= n; i++) { const t = i / n, ww = w * (1 - t * t) + .0006; P.push(-ww, h * t, bend * t * t, 0, h * t, bend * t * t + w * .35 * (1 - t), ww, h * t, bend * t * t); N.push(-.5, .2, .85, 0, .2, 1, .5, .2, .85); if (i < n) { const a = i * 3; I.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setIndex(I); return g; };
  const M4 = new T.Matrix4(), Q4 = new T.Quaternion(), EU = new T.Euler();
  const scatter = (g, m, n, fn, o = {}) => { const x = new T.InstancedMesh(g, m, n), c = new T.Color(); for (let i = 0; i < n; i++) { const d = fn(i); EU.set(...d.r); M4.compose(V3(...d.p), Q4.setFromEuler(EU), V3(...[].concat(d.s, d.s, d.s).slice(0, 3))); x.setMatrixAt(i, M4); x.setColorAt(i, c.setRGB(...d.c)); } if (o.to) tiny.push(x); x.castShadow = o.cast ?? true; x.receiveShadow = true; x.frustumCulled = false; (o.to || scene).add(x); return x; };
  const WIND = k => `{ float a = uT * 1.1 + wP.x * 1.7 + wP.z; float up = max(wP.y, 0.); wP.x += (sin(a) + .5 * sin(a * 2.3)) * ${k} * up * up; wP.z += cos(a * .8) * ${k} * .6 * up * up; }`;
  const leafy = (o = {}) => std({ side: T.DoubleSide, roughness: o.rough ?? .55 }, { still: o.wind === '.0' ? 1 : undefined, env: .45, sway: WIND(o.wind ?? '.012'), color: o.color, out: 'dirL += diffuseColor.rgb * uKeyCol * .10 * uDay;' });
  const reedAt = (cx, cz, n, lo, hi, w) => scatter(blade(.012, 1, .22, 8), leafy({ wind: '.010' }), n, () => { const a = rr(0, 6.3), d = Math.sqrt(R()) * w, h = rr(lo, hi); return { p: [cx + Math.cos(a) * d, -.25, cz + Math.sin(a) * d * .5], r: [rr(-.10, .10), rr(0, 6.3), rr(-.12, .12)], s: [1, h, h * rr(.5, 1.6)], c: [rr(.06, .16), rr(.11, .22), rr(.015, .035)] }; });
  reedAt(-4.7, -1.5, 80, .7, 1.5, .7); reedAt(5.0, -2.0, 70, .7, 1.5, .7); reedAt(-3.9, 1.2, 40, .5, 1.1, .35);
  const leafG = (() => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, -.42, .30, .05, -.34, .72, .0, 0, 1, -.06, .34, .72, .0, .42, .30, .05, 0, .5, .09], 3)); g.setIndex([0, 6, 1, 1, 6, 2, 2, 6, 3, 3, 6, 4, 4, 6, 5, 5, 6, 0].reverse()); g.computeVertexNormals(); return g; })();
  // a little water weed, kept to two corners so the floor stays clear
  for (const [x, z, n] of [[-1.30, 1.78, 70], [1.30, 1.45, 55]]) scatter(blade(.010, 1, .35, 5), leafy({ wind: '.0' }), n, () => { const a = rr(0, 6.3), d = Math.sqrt(R()) * .24, h = rr(.10, .30); return { p: [x + Math.cos(a) * d, bedY(x, z) + .01, z + Math.sin(a) * d], r: [rr(-.5, .5), rr(0, 6.3), rr(-.5, .5)], s: [1, h, h], c: [rr(.035, .08), rr(.07, .12), rr(.015, .03)] }; });

  // ---- the frog's corner: moss, grass, small flowers, and one long blade with a drop on its tip
  const SP = idx.spots, onRock = fn => { const q = SP[R() * SP.length | 0]; return fn(q); };
  const lit2 = (o = {}) => std({ side: T.DoubleSide, roughness: .5 }, { still: o.wind === '.0' ? 1 : undefined, env: .35, sway: WIND(o.wind ?? '.010'), out: `dirL += diffuseColor.rgb * uKeyCol * ${(o.thru ?? .16).toFixed(2)} * uDay;` });
  scatter(blade(.0042, 1, .35, 3), lit2({ wind: '.02' }), Q.grass, () => onRock(q => { const bare = Math.hypot((q[0] + .42) * .95, (q[2] - .07) * 1.15) < .30, back = q[2] < -.02 || q[0] > .22 || q[0] < -.52, h = bare ? .001 : back ? rr(.022, .070) : rr(.010, .024); return { p: [q[0], q[1] - .004, q[2]], r: [rr(-.5, .5), rr(0, 6.3), rr(-.5, .5)], s: [1, h, h], c: [rr(.10, .24), rr(.17, .30), rr(.015, .04)] }; }), { to: perch });
  scatter(leafG, lit2({ wind: '.01' }), Q.leaves, () => onRock(q => { const out_ = q[2] < -.12 || q[0] > .40; return { p: [q[0] + rr(-.02, .02), q[1] + (out_ ? rr(.01, .10) : -.02), q[2]], r: [rr(-1.1, -.2), rr(0, 6.3), rr(-.4, .4)], s: out_ ? rr(.025, .060) : .008, c: [rr(.12, .26), rr(.20, .33), rr(.02, .05)] }; }), { to: perch });
  const star = (() => { const P = [], I = []; for (let k = 0; k < 7; k++) { const a = k / 7 * 2 * Math.PI, b = P.length / 3; for (const [r, d, y] of [[.05, 0, .0], [.55, -.26, .34], [1, 0, .46], [.55, .26, .34]]) P.push(Math.cos(a + d) * r, y, Math.sin(a + d) * r); I.push(b, b + 2, b + 1, b, b + 3, b + 2); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g; })();
  { const F = Array.from({ length: 15 }, (_, i) => { const back = i < 10; return [back ? rr(-.25, .75) : rr(-.78, .1), back ? rr(-.52, -.26) : rr(-.42, -.30), back ? rr(.24, .46) : rr(.21, .28), rr(.026, .044), i % 3]; });
    for (let t = 0; t < 2; t++) scatter(star, lit2({ wind: '.012', thru: .14 }), F.length, i => { const [x, z, y, q, h] = F[i], c = h === 0 ? [.80, .30, .055] : h === 1 ? [.82, .50, .09] : [.80, .62, .16]; return { p: [x, y + t * q * .25, z], r: [.25, i * 1.3 + t * .45, -.15], s: q * (t ? .62 : 1), c: t ? [c[0] * 1.05, c[1] * 1.3, c[2] * 1.6] : c }; }, { to: perch });
    scatter(blade(.0045, 1, .05, 3), lit2({ wind: '.012' }), F.length, i => ({ p: [F[i][0], .10, F[i][1]], r: [0, i, 0], s: [1, F[i][2] - .10, .1], c: [.16, .20, .04] }), { to: perch }); }
  const ribbon = (ctrl, w, seg = 34, keel = .30, side = V3(.25, 0, 1)) => { const c = new T.CatmullRomCurve3(ctrl), P = [], K = [], I = [], S = V3(), Nn = V3(); for (let i = 0; i <= seg; i++) { const t = i / seg, p = c.getPoint(t), tn = c.getTangent(t); S.crossVectors(tn, side).normalize(); Nn.crossVectors(S, tn).normalize(); S.copy(Nn).lerp(S, .35).normalize(); const ww = w * Math.pow(Math.sin(Math.PI * Math.min(1, .14 + .86 * t)), .7) * (t > .97 ? .35 : 1) + .0015, kx = V3().crossVectors(tn, S).multiplyScalar(ww * keel);
      for (const u of [-1, -.5, 0, .5, 1]) { const q = p.clone().addScaledVector(S, ww * u).addScaledVector(kx, 1 - Math.abs(u)); P.push(q.x, q.y, q.z); K.push(t, Math.abs(u), 0); } if (i < seg) for (let j = 0; j < 4; j++) { const a = i * 5 + j; I.push(a, a + 5, a + 1, a + 1, a + 5, a + 6); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
  const lush = std({ vertexColors: true, side: T.DoubleSide, roughness: .34 }, { env: .5, keepColor: true, color: 'float bt = vColor.r, bu = vColor.g; vec3 bc = mix(vec3(.050, .110, .012), vec3(.215, .345, .035), smoothstep(.0, .75, bt)); bc *= .82 + .30 * pow(abs(cos(bu * 9.)), 2.); bc = mix(bc, vec3(.34, .46, .10), (1. - smoothstep(.0, .10, bu)) * .6); diffuseColor.rgb = bc;', out: 'dirL += diffuseColor.rgb * uKeyCol * .17 * uDay;' });
  const arch = new T.Group(); perch.add(arch); arch.position.set(.20, .20, -.26);
  const TIP = V3(-.92, .58, .30); add(ribbon([V3(0, -.04, 0), V3(-.07, .42, .01), V3(-.26, .88, .05), V3(-.56, 1.07, .13), V3(-.80, .98, .22), V3(-.90, .78, .28), TIP.clone()], .040, 46), lush, { to: arch });
  for (const [a, b, c, d, w] of [[-.10, .72, -.34, .05, .026], [.10, .88, .20, -.04, .030], [-.02, .56, -.42, -.10, .020], [.22, .60, .46, .06, .022], [.05, .40, -.20, .16, .016], [.30, .78, .28, -.12, .026], [-.16, .34, -.30, .10, .014]]) add(ribbon([V3(a * .3, -.04, d * .4), V3(a * .7 + c * .10, b * .45, d * .6), V3(a + c * .45, b * .85, d * .8), V3(a + c, b, d)], w, 24), lush, { to: arch });

  // ---- lily pads
  const padGeo = (r, seed) => { const q = rng(seed), P = [], N = [], C = [], I = [], S = seg(40, 24), K = seg(6, 4), notch = .22, ph = q() * 6.3; const rim = a => r * (1 + .025 * Math.sin(a * 5 + ph) + .018 * Math.sin(a * 9 + ph * 2));
    for (let k = 0; k <= K + 1; k++) for (let i = 0; i <= S; i++) { const a = notch / 2 + (2 * Math.PI - notch) * i / S, skirt = k > K, t = skirt ? 1 : k / K, e = rim(a) * t, lift = .018 * ease(.78, 1, t) * (1 + .8 * Math.sin(a * 3 + ph)), y = skirt ? -.05 : .0115 + lift * r * 3 - .0022 * Math.sin(Math.PI * t); P.push(Math.cos(a) * e, y, Math.sin(a) * e); N.push(0, 1, 0); C.push(t, i / S, skirt ? 1 : 0); }
    for (let k = 0; k <= K; k++) for (let i = 0; i < S; i++) { const a = k * (S + 1) + i; I.push(a, a + 1, a + S + 1, a + 1, a + S + 2, a + S + 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
  const padMat = still => std({ vertexColors: true, roughness: .42, side: T.DoubleSide }, { still, env: .38, keepColor: true,
    color: `float pr = vColor.r, pa = vColor.g; float vein = pow(abs(cos(pa * 3.14159 * 15.)), 26.) * (1. - pr * .35) * smoothstep(.04, .2, pr); vec3 pc = mix(vec3(.085, .170, .022), vec3(.165, .270, .040), n3(vW * 2.3) * .7 + n3(vW * 11.) * .3); pc = mix(pc, vec3(.30, .38, .10), vein * .55); pc = mix(pc, vec3(.34, .36, .09), 1. - smoothstep(.02, .09, pr)); pc = mix(pc, vec3(.13, .10, .025), smoothstep(.95, 1., pr) * .6); pc = mix(pc, vec3(.24, .20, .035), smoothstep(.72, .84, n3(vW * 3.1 + 3.)) * .45); if (vColor.b > .5) pc = vec3(.035, .040, .014); diffuseColor.rgb = pc;`,
    normal: 'normal = normalize(normal + (vec3(n3(vW * 55.), n3(vW * 55. + 9.), n3(vW * 55. + 21.)) - .5) * .18);' });
  const padRest = padMat(1), padLive = lite ? padMat() : padRest;
  const PADS = [[-1.72, 1.22, .34], [-2.36, 1.50, .37], [-1.28, .60, .29], [-1.98, .52, .33], [-2.72, .82, .36], [-1.58, -.10, .27], [-2.34, -.22, .31], [-3.06, .08, .34], [-3.48, .92, .36], [-1.98, -1.00, .26], [-2.84, -1.05, .31], [-1.42, -1.62, .22], [-3.66, -.80, .34], [-2.05, 2.62, .40],
    ...(small ? [[-.50 - .86, 3.16, .30], [.66 + .82, 3.34, .27], [-.80 - .86, 2.66, .24]] : []), [2.28, .92, .33], [2.72, .20, .37], [1.96, .22, .27], [2.20, -.50, .25], [3.20, -.42, .35], [3.34, .74, .37], [1.72, -.86, .19], [3.9, .1, .36],
    [-.70, -2.9, .26], [-1.30, -3.5, .31], [.34, -3.4, .24], [1.55, -3.0, .28], [2.2, -3.7, .34], [-2.45, -3.2, .34], [.9, -4.2, .31], [-.3, -4.9, .32], [3.2, -4.5, .38], [-3.7, -4.7, .42], [1.9, -5.8, .38], [-1.7, -6.0, .40], [.2, -6.9, .4], [-3.3, -7.2, .45], [3.4, -7.4, .45]];
  const KIND = 5, leaves = Array.from({ length: KIND }, (_, k) => { const n = PADS.filter((_, i) => i % KIND === k).length, x = new T.InstancedMesh(padGeo(1 / 3, 50 + k), padRest, n); x.castShadow = x.receiveShadow = true; x.frustumCulled = false; scene.add(x); return x; });
  const pads = PADS.map(([x, z, r], i) => ({ position: V3(x, .011, z), rotation: new T.Euler(0, i * 2.1, 0), size: V3(r * 3, .5, r * 3), userData: { x, z, i, r, bx: x, ox: 0, oz: 0 } }));
  const PM = new T.Matrix4(), PQ = new T.Quaternion(), layPads = () => { pads.forEach((p, i) => leaves[i % KIND].setMatrixAt(i / KIND | 0, PM.compose(p.position, PQ.setFromEuler(p.rotation), p.size))); leaves.forEach(x => { x.instanceMatrix.needsUpdate = true; }); }; layPads();

  // ---- frog: a pond frog's skin, painted from three masks (back, pale lines, dark marks) and fine noise. Movement lives in frog.js
  const throat = { value: 0 }, lid = { value: 0 }, wetSkin = { value: 0 };
  const skinPaint = `float gr = n3(vL * 46.), g1 = n3(vL * 5.3 + 3.), g2 = n3(vL * 16.), g3 = n3(vL * 9.5 + 11.); float bk = vColor.r, headness = smoothstep(.02, .34, vL.z) * (1. - smoothstep(.20, .26, abs(vL.x)));
      vec3 leaf = mix(vec3(.050, .125, .026), vec3(.135, .235, .040), g1), bronze = mix(vec3(.085, .095, .022), vec3(.190, .190, .045), g2); float limb = smoothstep(.27, .40, abs(vL.x)) + smoothstep(-.60, -.75, vL.z); vec3 fc = mix(leaf, bronze, smoothstep(.50, .80, g1 * .45 + g2 * .30 + .25 * (1. - headness)) * .70);
      float bl = smoothstep(.57, .62, g3 * .74 + g2 * .30 - .10 * headness), halo = smoothstep(.50, .57, g3 * .74 + g2 * .30 - .10 * headness) - bl; fc = mix(fc, fc * 1.35 + vec3(.02, .02, .0), halo * .6); fc = mix(fc, vec3(.030, .040, .012), bl * .80 * (1. - .75 * min(limb, 1.)));
      fc = mix(fc, vec3(.46, .44, .14), vColor.g * .78); vec3 pale = mix(vec3(.74, .60, .33), vec3(.84, .72, .42), g1); pale = mix(pale, vec3(.20, .185, .10), smoothstep(.50, .66, g3 * .6 + g2 * .45) * smoothstep(.02, .5, bk) * .9); pale = mix(pale, vec3(.55, .30, .17), smoothstep(-.55, -1.1, vL.z) * .35);
      fc = mix(pale, fc, smoothstep(.14, .74, bk + (g2 - .5) * .16)); fc = mix(fc, mix(vec3(.020, .019, .008), vec3(.045, .060, .018), min(limb, 1.)), vColor.b * mix(.92, .72, min(limb, 1.))); fc *= .84 + .32 * gr; fc = mix(fc, vec3(.66, .60, .36), vTh * .30); fc *= 1. - .22 * uWet; diffuseColor.rgb = fc;`;
  const frogSkin = std({ vertexColors: true, roughness: SPEC.frogRoughness }, { env: .55, keepColor: true, uniforms: { uThroat: throat, uWet: wetSkin }, vhead: 'attribute float aX; uniform float uThroat; varying float vTh;\n', vert: 'vTh = aX; transformed += normal * aX * uThroat * .055;', fhead: 'varying float vTh; uniform float uWet;', color: skinPaint,
    rough: 'roughnessFactor = mix(.25 + .34 * smoothstep(.35, .75, n3(vL * 21.)), .13, uWet);', noSpec: 'min(1., (.55 + .9 * uWet) / max(reflectedLight.directSpecular.r, 1e-4))',
    normal: 'normal = bump(normal, -vViewPosition, (n3(vL * 46.) * .55 + smoothstep(.62, .86, n3(vL * 27. + 5.)) * .9 * vColor.r) * .0030 * (1. - .4 * uWet));', out: 'dirL += diffuseColor.rgb * uKeyCol * .022 * uDay;' });
  const frogEye = s => std({ roughness: .05 }, { env: 1.5, uniforms: { uLid: lid }, fhead: 'uniform float uLid;', color: `vec3 e = normalize(vL), f = normalize(vec3(${(.66 * s).toFixed(2)}, .30, .66)), ux = normalize(cross(vec3(0., 1., 0.), f)), uy = cross(f, ux); float a = dot(e, ux), b = dot(e, uy), rad = length(vec2(a, b)) + step(dot(e, f), 0.) * 2., pup = length(vec2(a / .47, b / .32));
      float ray = n3(vec3(atan(b, a) * 7., rad * 5., 3.)), net = n3(e * 15.); vec3 ec = mix(vec3(.66, .42, .060), vec3(.30, .135, .020), smoothstep(.35, .80, rad) * .7 + .30 * (ray - .5)); ec = mix(ec, vec3(.090, .040, .008), smoothstep(.58, .74, net) * .55); ec = mix(ec, vec3(.78, .56, .13), smoothstep(.16, .05, abs(pup - 1.10)) * .75); ec = mix(ec, vec3(.003), 1. - smoothstep(.93, 1.03, pup)); ec = mix(ec, vec3(.012, .010, .004), smoothstep(.78, .85, rad)); ec = mix(ec, vec3(.075, .135, .028) * (.7 + .6 * net), smoothstep(.90, .97, rad));
      float low = smoothstep(.0, .05, 2.2 * uLid - 1.15 - e.y); ec = mix(ec, vec3(.19, .20, .060) * (.8 + .4 * net), low); diffuseColor.rgb = ec;`, rough: 'roughnessFactor = mix(.05, .35, smoothstep(.0, .05, 2.2 * uLid - 1.15 - normalize(vL).y));',
    out: `dirL += vec3(.95, .97, 1.) * smoothstep(.955, .972, dot(normalize(vL), normalize(vec3(${(.45 * s - .20).toFixed(2)}, .62, .62)))) * (.16 + .45 * uDay) * (1. - uLid);` });
  const FK = .44, slabTop = idx.top; let rig = null;
  const eyeMat = () => std({ roughness: .04 }, { env: 1.6, color: 'diffuseColor.rgb = vec3(.004);' });

  // ---- one pink lotus, a few yellow lilies; they close at night, as real ones do
  const stalk = std({ color: C3(.07, .10, .03), roughness: .7 }, { still: 1, env: .3 });
  const lotusAt = V3(-1.16, .11, 1.16), lg = model('lotus', 1), lc = model('lotus_closed', 1); lg.setAttribute('pos2', lc.attributes.position); lg.setAttribute('nor2', lc.attributes.normal);
  const open = { value: 1 }, petals = (inner, outer) => std({ vertexColors: true, roughness: .55, side: T.DoubleSide }, { env: .4, keepColor: true, uniforms: { uOpen: open }, vhead: 'attribute vec3 pos2, nor2; attribute float aX; uniform float uOpen; varying float vPod;\n', vert: 'vPod = aX; transformed = mix(pos2, transformed, uOpen);', fhead: 'varying float vPod; uniform float uOpen;',
    color: `float u = vColor.r; vec3 pet = mix(vec3(${inner}), vec3(${outer}), smoothstep(.15, 1., u)); pet *= .86 + .2 * vColor.g; pet = mix(pet, vec3(.62, .55, .22), (1. - smoothstep(0., .16, u)) * .8); diffuseColor.rgb = vPod > .5 ? mix(vec3(.62, .40, .05), vec3(.80, .62, .12), u) : pet * mix(.42, .86, uOpen);`,
    out: 'dirL += diffuseColor.rgb * uKeyCol * (.12 * uDay);' }), lotus = add(lg, petals('.56, .32, .32', '.56, .080, .165'), { at: lotusAt.toArray() });
  const gold = petals('.60, .40, .10', '.70, .56, .22'), lilies = [[-2.06, 1.02, .92], [-2.62, .30, .74], [2.52, .58, .80], [-.98, -2.95, .8]].map(([x, z, k], i) => { const f = add(lg, gold, { at: [x, .012, z], rot: [0, i * 1.7, 0], scale: k }); f.userData = { x, z }; return f; });
  { const P = [], I = []; for (let k = 0; k < 5; k++) { const a = k / 5 * 2 * Math.PI, b = P.length / 3; for (const [r, d, y] of [[.06, 0, .10], [.62, -.36, .22], [1, 0, .12], [.62, .36, .22]]) P.push(Math.cos(a + d) * r, y, Math.sin(a + d) * r); I.push(b, b + 2, b + 1, b, b + 3, b + 2); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
    scatter(g, lit2({ wind: '.0', thru: .06 }), 26, i => { const s_ = i % 2 ? 1 : -1; return { p: [s_ * rr(1.0, 2.6), .006, rr(-.6, 2.3)], r: [0, rr(0, 6), 0], s: rr(.016, .026), c: [.78, .77, .68] }; }); }
  add(new T.CylinderGeometry(.007, .009, .7, 8), stalk, { at: [lotusAt.x, lotusAt.y - .345, lotusAt.z] });
  const stem = scene.children[scene.children.length - 1];

  // ---- turtle on a half-sunk log
  const logG = new T.Group(); logG.scale.setScalar(1.12); logG.position.set(2.72, -.012, -1.42); logG.rotation.set(0, .22, -.045); scene.add(logG);
  add(model('log'), std({ vertexColors: true, roughness: .92 }, { still: 1, wet: .055, env: .35, color: 'diffuseColor.rgb *= .45 + 1.1 * fb(vL * vec3(16., 46., 46.));', normal: 'normal = bump(normal, -vViewPosition, fb(vL * vec3(12., 44., 44.)) * .018);' }), { to: logG });
  const turtle = new T.Group(); turtle.position.set(-.16, .102, .085); turtle.rotation.set(-.14, -1.30, -.27, 'YXZ'); turtle.scale.setScalar(.43); logG.add(turtle);
  add(model('turtle'), std({ vertexColors: true, roughness: .95 }, { wet: .105, env: .55, vhead: 'attribute float aX; varying float vSh;\n', vert: 'vSh = aX;', fhead: 'varying float vSh;', rough: 'roughnessFactor = mix(.55, .95, vSh);', color: 'diffuseColor.rgb *= .82 + .36 * n3(vL * 40.);' }), { to: turtle });
  for (const s of [-1, 1]) add(new T.SphereGeometry(.014, 12, 10), eyeMat('', 'x'), { to: turtle, at: [.052 * s, .262, .785], cast: false });

  // ---- duck
  const duck = new T.Group(); duck.scale.setScalar(.37); scene.add(duck);
  add(model('duck'), std({ vertexColors: true, roughness: .92 }, { env: .22, wet: .012, vhead: 'attribute float aX; varying float vB;\n', vert: 'vB = aX;', fhead: 'varying float vB;', rough: 'roughnessFactor = mix(.92, .42, vB);', color: 'diffuseColor.rgb *= vec3(1.06, .97, .80) * (.72 + .56 * fb(vec3(vL.xy * 34., vL.z * 15.)));', normal: 'normal = normalize(normal + (vec3(n3(vL * vec3(70., 70., 26.)), n3(vL * vec3(70., 70., 26.) + 9.), 0.) - .5) * .30 * (1. - vB));' }), { to: duck });
  for (const s of [-1, 1]) add(new T.SphereGeometry(.0135, 12, 10), eyeMat('', 'x'), { to: duck, at: [.0815 * s, .668, .470], cast: false });

  // ---- koi
  // Where every part of every fish is comes from koi.js, as a small table the graphics chip reads: 12 points along the spine, then mouth, gills and fins.
  const NF = SPEC.fishCount, fg = model('fish', 1), poseT = new T.DataTexture(new Float32Array(ROW * 4 * NF), ROW, NF, T.RGBAFormat, T.FloatType), KIND_ = [[.80, .255, .030, 0], [.76, .70, .61, 1], [.33, .190, .062, 0], [.085, .105, .130, 3], [.74, .47, .090, 0], [.77, .71, .62, 2]];      // plain orange, white with red, tea brown, blue-grey net, gold, white with red and black
  fg.setAttribute('aHue', new T.InstancedBufferAttribute(new Float32Array(KIND_.flat()), 4)); const koiU = { uPose: { value: poseT } };
  const koiBend = `uniform sampler2D uPose;
    vec3 koiBend(vec3 p, vec3 c, float fin, inout vec3 n){
      vec4 M = texelFetch(uPose, ivec2(${JOINTS}, gl_InstanceID), 0), W = texelFetch(uPose, ivec2(${JOINTS + 1}, gl_InstanceID), 0); float sd = p.x < 0. ? -1. : 1.;
      if (fin < .5) {                                              // the mouth: lips pushed forward into a ring. The gill covers: lifted at the back edge
        float k = c.r * 2. - 1., d = .5 - p.z, o = M.x * c.g; vec2 dir = vec2(sd * sqrt(max(1. - k * k, 0.)), k); float rt = c.b > .5 ? .0235 : .0260 + .28 * max(d, 0.);
        p.xy = mix(p.xy, vec2(0., -.006) + dir * rt, o); p.z += .030 * o; p.y -= .010 * o * max(-k, 0.);
        float g = smoothstep(.13, .225, d) * (1. - smoothstep(.228, .262, d)) * smoothstep(.85, .2, abs(k)); p.x += sd * g * .015 * M.y; n.z -= g * M.y * .8;
      } else if (c.r > .7) {                                        // breast and belly fins: fold along the body, scull up and down, the soft tip trailing
        bool br = c.r < .9; vec3 b = br ? vec3(sd * .058, -.040, .235) : vec3(sd * .032, -.074, .052), q = p - b; float sp = sd > 0. ? M.w : M.z, fl = sd > 0. ? W.y : W.x; if (!br) { sp = mix(.45, sp, .5); fl *= .35; }
        float a = (1. - sp) * 1.02, x = abs(q.x), lift = fl * (.22 + .50 * c.b); vec2 r = vec2(x * cos(a) + q.z * sin(a), q.z * cos(a) - x * sin(a)); q = vec3(sd * r.x, q.y * (.4 + .6 * sp) + lift * length(r), r.y); p = b + q; n = normalize(vec3(-sd * lift, 1., .0));
      } else if (c.r > .3 && c.r < .5) p.y -= (1. - W.z) * c.b * .046;
      float s = (.5 - p.z) * ${(JOINTS - 1).toFixed(1)}, i = clamp(floor(s), 0., ${(JOINTS - 2).toFixed(1)}), f = s - i, h = ${(1 / (JOINTS - 1)).toFixed(6)}; vec4 A = texelFetch(uPose, ivec2(int(i), gl_InstanceID), 0), B = texelFetch(uPose, ivec2(int(i) + 1, gl_InstanceID), 0);
      vec2 ta = -vec2(sin(A.z), cos(A.z)) * h, tb = -vec2(sin(B.z), cos(B.z)) * h, at; if (f < 0.) at = A.xy + ta * f; else if (f > 1.) at = B.xy + tb * (f - 1.); else { float f2 = f * f, f3 = f2 * f; at = A.xy * (2. * f3 - 3. * f2 + 1.) + ta * (f3 - 2. * f2 + f) + B.xy * (3. * f2 - 2. * f3) + tb * (f3 - f2); }
      float g = mix(A.z, B.z, clamp(f, 0., 1.)), sg = sin(g), cg = cos(g); n = vec3(cg * n.x + sg * n.z, n.y, cg * n.z - sg * n.x); return vec3(at.x + cg * p.x, p.y + mix(A.w, B.w, clamp(f, 0., 1.)), at.y - sg * p.x);
    }
`;
  const fishMesh = new T.InstancedMesh(fg, std({ vertexColors: true, roughness: .42, side: T.DoubleSide }, { env: .16, noSpec: 'mix(.20, .9, smoothstep(-.014, .004, vW.y)) * (1. - .8 * vFin)', keepColor: true, uniforms: koiU, vhead: 'attribute vec4 aHue; attribute float aX; varying float vFin, vFlash; varying vec4 vHue;\n' + koiBend,
    vert: 'vFin = aX; vHue = aHue; vFlash = texelFetch(uPose, ivec2(' + (JOINTS + 1) + ', gl_InstanceID), 0).w; { vec3 kn = normal; transformed = koiBend(position, color, aX, kn); vNormal = normalize(normalMatrix * (mat3(instanceMatrix) * kn)); }', fhead: 'varying float vFin, vFlash; varying vec4 vHue;',
    color: `float s = .5 - vL.z, up = vColor.r, kk = up * 2. - 1.; vec3 base = vHue.rgb, pale = vec3(.74, .63, .50), fc; float flank = smoothstep(.20, .42, up) * (1. - smoothstep(.62, .84, up)) * (1. - vFin), rough_ = 0.;
      vec2 blot = vec2(n3(vec3(s * 6.2, vL.x * 11., vHue.w * 7.3 + 1.7)), n3(vec3(s * 15., vL.x * 30., vHue.w * 3.1 + 9.)));
      if (vFin < .5) {
        float ang = acos(clamp(kk, -1., 1.)); vec2 q = vec2(s * 40., ang * 4.1); float fw = max(fwidth(q.x), fwidth(q.y)); q.x += .5 * mod(floor(q.y), 2.); vec2 f = fract(q) - .5; float edge = smoothstep(.30, .56, length(f * vec2(1., 1.08))), on = smoothstep(.215, .29, s) * (1. - smoothstep(.76, .86, s)) * (1. - smoothstep(.40, 1.1, fw));
        fc = base; if (vHue.w > .5 && vHue.w < 2.5) { float red = smoothstep(.50, .56, blot.x + .10 * (up - .6) + .10 * smoothstep(.2, .05, s)); fc = mix(base, vec3(.70, .125, .020), red * smoothstep(.28, .50, up)); if (vHue.w > 1.5) fc = mix(fc, vec3(.030, .028, .030), smoothstep(.66, .71, blot.y) * smoothstep(.5, .7, up)); }
        vec3 belly = vHue.w > 2.5 ? vec3(.52, .24, .08) : mix(fc, pale, .55); fc = mix(belly, fc, smoothstep(.16, .46, up)); fc *= mix(1., .74, smoothstep(.72, 1., up) * step(vHue.w, .5)); fc *= .86 + .28 * n3(vL * 55.);
        fc *= mix(1., vHue.w > 2.5 ? mix(.75, 2.1, edge) : mix(1.10, .68, edge), on); fc *= 1. - .10 * smoothstep(.10, .20, s) * smoothstep(.235, .225, s);                                   // scales, each with its darker rim
        float gill = (s - .228 - .016 * (1. - kk * kk)) / .0055; fc *= 1. - .52 * exp(-gill * gill) * (1. - smoothstep(.45, .75, kk)) * smoothstep(-1., -.6, kk); fc *= 1. + .18 * exp(-pow((s - .215 - .016 * (1. - kk * kk)) / .010, 2.)) * (1. - smoothstep(.45, .75, kk));
        fc = mix(fc, fc * .45, exp(-dot(vec2((s - .046) / .005, (abs(vL.x) - .017) / .005), vec2((s - .046) / .005, (abs(vL.x) - .017) / .005))) * step(.5, up));                            // nostrils
        float e = length(vec2(s - .098, vL.y - .016)) / .0125; fc = mix(fc, vec3(.40, .27, .075), 1. - smoothstep(.92, 1.06, e)); fc = mix(fc, vec3(.006), 1. - smoothstep(.56, .66, e)); rough_ = 1. - smoothstep(.95, 1.05, e);
        fc = mix(fc, mix(fc, vec3(.50, .23, .16), .5), smoothstep(.75, 1., vColor.g)); fc = mix(fc, vec3(.060, .014, .012), step(.5, vColor.b) * smoothstep(.985, .88, vColor.g));
      } else { float rays = .5 + .5 * cos(vColor.g * (up < .3 ? 13. : up < .5 ? 15. : 9.) * 6.2832), fw = fwidth(vColor.g) * 13.; rays = mix(rays, .5, smoothstep(.25, .6, fw)); fc = mix(base * .80, mix(base, vHue.w > 2.5 ? vec3(.20, .22, .25) : pale, .62), smoothstep(.0, .75, vColor.b)); if (vHue.w > .5 && vHue.w < 2.5 && up < .5) fc = mix(fc, vec3(.66, .16, .04), .55 * smoothstep(.5, .6, blot.x)); fc *= .64 + .50 * rays * (1. - .4 * vColor.b); }
      fc = mix(fc, mix(fc, vec3(.90, .86, .76), .5), flank * vFlash * .45); diffuseColor.rgb = fc;`,
    rough: 'roughnessFactor = mix(mix(roughnessFactor, .30, vFlash), .08, rough_);', out: 'dirL += diffuseColor.rgb * uKeyCol * (.030 + .11 * vFin) * uDay + vec3(.80, .82, .74) * flank * vFlash * (uKeyCol * .022 + ambL * .22);' }), NF);
  fishMesh.castShadow = true; fishMesh.receiveShadow = true; fishMesh.frustumCulled = false; scene.add(fishMesh);
  { const d = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide }); d.onBeforeCompile = q => { q.uniforms.uPose = koiU.uPose; q.vertexShader = 'attribute vec3 color; attribute float aX;\n' + koiBend + q.vertexShader.replace('#include <begin_vertex>', 'vec3 kn = vec3(0., 1., 0.); vec3 transformed = koiBend(position, color, aX, kn);'); }; fishMesh.customDepthMaterial = d; }          // the shadow on the floor bends with him

  // ---- dragonfly
  const fly = new T.Group(); scene.add(fly); const DS = .165;
  const flyBody = add(model('dragonfly'), std({ vertexColors: true, roughness: .32 }, { env: .9 }), { to: fly, scale: DS });

  // -------------------------------------------------------------------------
  // See-through things: wings, the drop, flies, fireflies, motes. They test depth themselves.
  // -------------------------------------------------------------------------
  const G = { uScene: { value: null }, uRes: { value: new T.Vector2(1, 1) }, uShadow: { value: null }, uKeyMat: { value: new T.Matrix4() }, uKeyPos: { value: V3(0, 0, 0) }, uFillCol: { value: C3(0, 0, 0) }, uPx: { value: 1 }, uWhite: { value: 1 } };
  const SUN = `uniform sampler2D uShadow, uGobo; uniform mat4 uKeyMat; uniform vec3 uKeyPos, uKeyCol, uKeyDir; uniform float uDay;
    float unpackD(vec4 v){ return dot(v, vec4(255./256./(256.*256.*256.), 255./256./(256.*256.), 255./256./256., 255./256.)); }
    float keySeen(vec3 p){ vec4 q = uKeyMat * vec4(p, 1.); vec3 c = q.xyz / q.w; if (q.w <= 0. || any(lessThan(c.xy, vec2(0.))) || any(greaterThan(c.xy, vec2(1.)))) return 0.; float e = smoothstep(.5, .40, length(c.xy - .5)); return e * step(c.z - .0008, unpackD(texture2D(uShadow, c.xy))) * mix(1., texture2D(uGobo, c.xy).r, uDay); }
    float hg(float c, float g){ return (1. - g*g) / (12.566 * pow(1. + g*g - 2.*g*c, 1.5)); }`;
  const overlay = (vs, fs, u, blend = T.NormalBlending) => new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: blend === T.AdditiveBlending ? T.OneFactor : T.SrcAlphaFactor, blendDst: blend === T.AdditiveBlending ? T.OneFactor : T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, uniforms: { ...U, ...G, ...u }, vertexShader: vs, fragmentShader: fs });
  const SEEN = 'uniform sampler2D uScene; uniform vec2 uRes; uniform float uMirror; varying float vZ; bool hidden(){ return uMirror < .5 && texture2D(uScene, gl_FragCoord.xy / uRes).a < vZ - .01; }';
  const wingG = (() => { const P = [], K = [], I = []; for (const s of [-1, 1]) for (const [z, len, w, sw] of [[.20, .56, .125, .10], [.10, .52, .155, -.10]]) for (let a = 0; a < 13; a++) { const b = P.length / 3, th = lerp(-.34, .46, a / 12); for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const r = .03 + u * len; P.push(s * r * Math.cos(th), .045 + r * Math.sin(th), z + sw * u + (v - .5) * w); K.push(u, v, a); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('k', new T.Float32BufferAttribute(K, 3)); g.setIndex(I); return g; })();
  const wings = new T.Mesh(wingG, overlay(`attribute vec3 k; varying vec3 vK, vP; varying float vZ; void main(){ vK = k; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vec4 m = viewMatrix * w; vZ = -m.z; gl_Position = projectionMatrix * m; }`,
    SEEN + SUN + `uniform vec3 uFillCol; uniform float uT, uWhite; varying vec3 vK, vP; void main(){ if (hidden()) discard; float u = vK.x, v = vK.y * 2. - 1.; float shape = 1. - smoothstep(.75, 1., abs(v) / (pow(sin(3.14159 * pow(clamp(u * .92 + .06, 0., 1.), .62)), .55) + .001)); float edge = abs(vK.z - 6.) / 6.;
      float shimmer = .72 + .28 * sin(uT * 61. + vK.z * .9); float vein = .75 + .25 * sin(u * 60.) * sin(v * 14.); float a = shape * mix(.020, .050, edge * edge) * shimmer * vein * smoothstep(0., .08, u); vec3 V = normalize(vP - cameraPosition); vec3 c = vec3(.75, .74, .66) * (uFillCol * .5 + uKeyCol * keySeen(vP) * (.18 + 1.6 * hg(-dot(V, uKeyDir), .5))); gl_FragColor = vec4(min(c, vec3(.80 * uWhite)), a * 1.25); }`, {}));
  wings.scale.setScalar(DS); wings.frustumCulled = false; const flyGlass = new T.Group(); flyGlass.add(wings); glass.add(flyGlass);

  // ---- the drop: a small lens that shows the pond upside down
  const dropU = { uC: { value: V3(0, 0, 0) }, uR: { value: .03 }, uNeck: { value: 1 }, uSee: { value: null }, uBright: { value: 1 } };
  const drop = new T.Mesh(new T.PlaneGeometry(2, 2), overlay(`uniform vec3 uC; uniform float uR; varying vec2 vQ; varying float vZ; varying vec2 vUvC; void main(){ vec4 m = viewMatrix * vec4(uC, 1.); vQ = position.xy * vec2(1.3, 2.1) + vec2(0., .75); m.xy += vQ * uR; vZ = -m.z; gl_Position = projectionMatrix * m; vec4 c = projectionMatrix * viewMatrix * vec4(uC, 1.); vUvC = c.xy / c.w * .5 + .5; }`,
    `uniform sampler2D uSee; uniform vec2 uRes; uniform float uNeck, uDay, uWhite; uniform vec3 uKeyCol, uFillCol; varying vec2 vQ, vUvC; varying float vZ;
     void main(){ float y = vQ.y, x = vQ.x; float round_ = sqrt(max(1. - y * y, 0.)), tear = y < .25 ? round_ : .968 * pow(max(1. - (y - .25) / 2.35, 0.), 2.1); float w = mix(round_, tear, uNeck); float d = abs(x) / max(w, 1e-4); float aa = fwidth(d) * 1.2; float a = (1. - smoothstep(1. - aa, 1., d)) * step(-1., y) * step(y, mix(1., 2.55, uNeck)); if (a < .01) discard;
       vec2 n = vec2(x / max(w, .05), clamp(y, -1., 1.)); float rr = min(dot(n, n), 1.), nz = sqrt(max(1. - rr, 0.)); vec2 asp = vec2(uRes.y / uRes.x, 1.); vec3 c = texture2D(uSee, clamp(vUvC - n * asp * (.05 + .20 * rr), vec2(.01), vec2(.99))).rgb;
       c = c * (1.05 - .50 * smoothstep(.55, 1., rr)) + (uFillCol * .10 + uKeyCol * .012) * pow(1. - nz, 2.5) * 2.2; float hi = smoothstep(.17, .07, length(n - vec2(-.42, .42))), lo = smoothstep(.16, .0, abs(length(n - vec2(-.05, .08)) - .66)) * smoothstep(.1, .9, n.x - n.y);
       c += (uKeyCol * .14 + uFillCol * .2) * hi * 2.2 + uKeyCol * .050 * lo; gl_FragColor = vec4(min(c, vec3(2.2 * uWhite)), a); }`, dropU)); drop.frustumCulled = false; glass.add(drop);

  // ---- splash: drops (size above zero) and rising bubbles (below zero) share one pool; the crown is a thin sheet of water that lives a quarter of a second
  const DROPS = Q.drops, sprayG = new T.BufferGeometry(), sprayA = new T.BufferAttribute(new Float32Array(DROPS * 4).fill(-99), 4), sprayB = new T.BufferAttribute(new Float32Array(DROPS * 4), 4), crown = { value: new T.Vector4(0, 0, -99, 0) }; sprayG.setAttribute('position', new T.BufferAttribute(new Float32Array(DROPS * 3), 3)); sprayG.setAttribute('a', sprayA); sprayG.setAttribute('b', sprayB);
  const spray = new T.Points(sprayG, overlay(`attribute vec4 a, b; uniform float uT, uPx; varying float vZ, vK, vBub; void main(){ float t = uT - a.w, s = abs(b.w); vBub = step(b.w, 0.); vec3 p = a.xyz + b.xyz * t; float live = step(0., t);
      if (vBub > .5) { float q = 1. - exp(-t * 2.2); p = a.xyz + vec3(b.x, 0., b.z) * q * 1.4 + vec3(sin(t * 9. + a.x * 90.) * .008, b.y * t, cos(t * 8. + a.z * 70.) * .008); live *= step(p.y, -.004) * step(t, 3.); p.y *= ${SPEC.apparentDepth.toFixed(2)}; vK = smoothstep(0., .05, t); } else { p.y -= 4.905 * t * t; live *= step(0., p.y) * step(t, 1.6); vK = 1.; }
      vec4 m = viewMatrix * vec4(p, 1.); vZ = -m.z; gl_Position = live > .5 ? projectionMatrix * m : vec4(2., 2., 2., 1.); gl_PointSize = clamp(s * uPx / vZ * 2. * (1. + .3 * (1. - vBub)), 1.6, 40.); }`,
    SEEN + SUN + `uniform vec3 uFillCol; uniform float uWhite; varying float vK, vBub; void main(){ if (uMirror > .5 || hidden()) discard; vec2 q = gl_PointCoord * 2. - 1.; q.y = -q.y; float d = length(q); if (d > 1.) discard; vec2 uv = gl_FragCoord.xy / uRes; vec3 behind = texture2D(uScene, clamp(uv - q * .022, vec2(.002), vec2(.998))).rgb; float rim = smoothstep(.45, 1., d), hi = smoothstep(.42, .12, length(q - vec2(-.34, .40)));
      vec3 w = uKeyCol * mix(.05, .085, uDay) + uFillCol * .35; vec3 c = vBub > .5 ? behind * .8 + w * (rim * .8 + hi * 1.2) : behind * (1.0 - .70 * rim) + w * (.42 + hi * 3.2 + .60 * smoothstep(.1, .9, -q.y) * rim); float A = vBub > .5 ? (.18 + .55 * rim + hi * .6) * vK : .92; gl_FragColor = vec4(min(c, vec3(1.6 * uWhite)), A * smoothstep(1., .82, d)); }`, {})); spray.frustumCulled = false; glass.add(spray);
  const crownG = new T.CylinderGeometry(1, 1, 1, 168, 5, true); const crownM = new T.Mesh(crownG, overlay(`uniform vec4 uCrown; uniform float uT; varying float vZ, vA, vV; varying vec3 vN2, vP; float h1(float n){ return fract(sin(n * 91.7) * 4375.5); } float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(h1(mod(i, 34.)), h1(mod(i + 1., 34.)), f); }
      void main(){ float t = uT - uCrown.z, v = position.y + .5, th = atan(position.z, position.x), nn = n1((th / 6.2831853 + .5) * 34.); nn = .30 * nn + .95 * nn * nn * nn * (.6 + .8 * n1((th / 6.2831853 + .5) * 5.)); float H = max(0., (1.25 * t - 4.905 * t * t)) * sqrt(uCrown.w) * (.25 + 1.05 * nn), r = (.060 + .62 * t) * (.6 + .4 * uCrown.w); float rr = r * (1. + (.30 + .9 * nn) * v * v); vec3 p = vec3(uCrown.x + cos(th) * rr, H * v, uCrown.y + sin(th) * rr); vP = p; vN2 = normalize(vec3(cos(th), .35, sin(th))); vV = v; vA = smoothstep(.21, .06, t) * step(0., t) * step(t, .21) * smoothstep(0., .03, t);
      vec4 m = viewMatrix * vec4(p, 1.); vZ = -m.z; gl_Position = vA > 0. ? projectionMatrix * m : vec4(2., 2., 2., 1.); }`,
    SEEN + SUN + `uniform vec3 uFillCol; uniform float uWhite; varying float vA, vV; varying vec3 vN2, vP; void main(){ if (uMirror > .5 || hidden()) discard; vec3 N = normalize(vN2), V = normalize(cameraPosition - vP); float fr = pow(1. - abs(dot(N, V)), 2.), st = .5 + .5 * sin(atan(N.z, N.x) * 31. + vV * 5.); vec3 behind = texture2D(uScene, clamp(gl_FragCoord.xy / uRes + N.xz * .012, vec2(.002), vec2(.998))).rgb; vec3 w = uKeyCol * mix(.030, .060, uDay) * keySeen(vP) + uFillCol * .22; vec3 c = behind * .9 + w * (.35 + .9 * fr + .7 * smoothstep(.75, 1., vV) + .25 * st); gl_FragColor = vec4(min(c, vec3(1.3 * uWhite)), vA * (.05 + .22 * fr + .30 * smoothstep(.45, 1., vV) + .10 * st) * smoothstep(1., .97, vV)); }`, { uCrown: crown })); crownM.frustumCulled = false; glass.add(crownM);

  // tiny flies, bright only when a sunbeam comes from behind them. They never give off light.
  const pts = (n, fn) => { const g = new T.BufferGeometry(), a = new Float32Array(n * 4), q = rng(n * 13); for (let i = 0; i < n; i++) a.set(fn(q), i * 4); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('s', new T.BufferAttribute(a, 4)); return g; };
  const swarm = { value: V3(0, 0, 0) };
  const flies = new T.Points(pts(SPEC.flies, q => [q() * 99, q() * 99, q() * 99, .7 + q() * .6]), overlay(`attribute vec4 s; uniform float uT, uPx; uniform vec3 uSwarm; varying float vZ, vLit, vH;` + SUN + `
      float w(float t, float k){ return sin(t * 1.7 + k) * .5 + sin(t * 3.9 + k * 2.3) * .28 + sin(t * 8.3 + k * 5.1) * .11 + sin(t * 17. + k * 7.7) * .035; }
      void main(){ vec3 p = uSwarm + vec3(w(uT * .9, s.x) * .55, w(uT, s.y) * .33, w(uT * .8, s.z) * .42); vec3 V = normalize(p - cameraPosition); vLit = keySeen(p) * (.02 + 6.5 * hg(-dot(V, uKeyDir), .62)); vH = p.y;
        vec4 m = viewMatrix * vec4(p, 1.); vZ = -m.z; gl_Position = projectionMatrix * m; gl_PointSize = max(2., .0095 * s.w * uPx / vZ); }`,
    SEEN + `uniform vec3 uKeyCol; uniform float uDay, uWhite; varying float vLit, vH; void main(){ if (hidden()) discard; vec2 q = gl_PointCoord * 2. - 1.; float d = dot(q, q); if (d > 1.) discard; float near = uMirror > .5 ? .35 * smoothstep(.45, .05, vH) : 1.; gl_FragColor = vec4(min(vec3(.012, .010, .006) + uKeyCol * vLit, vec3(.94 * uWhite)), (1. - d * .5) * mix(.55, .95, clamp(vLit * 3., 0., 1.)) * uDay * near); }`, { uSwarm: swarm }));
  flies.frustumCulled = false; glass.add(flies);
  const fireflies = new T.Points(pts(18, q => [lerp(-3.2, 3.2, q()), lerp(.12, 1.15, q()), lerp(-3.2, 2.2, q()), q() * 50]), overlay(`attribute vec4 s; uniform float uT, uPx; varying float vZ, vB; void main(){ float t = uT * .35 + s.w; vec3 p = s.xyz + vec3(sin(t) * .35 + sin(t * 2.3) * .1, sin(t * 1.4 + 1.) * .16, cos(t * .8) * .25); p.y = max(p.y, .05); float b = fract(uT * .17 + s.w * .37); vB = smoothstep(0., .08, b) * (1. - smoothstep(.12, .34, b)); vec4 m = viewMatrix * vec4(p, 1.); vZ = -m.z; gl_Position = projectionMatrix * m; gl_PointSize = max(2., .040 * uPx / vZ); }`,
    SEEN + `uniform float uDay; varying float vB; void main(){ if (hidden()) discard; float d = length(gl_PointCoord * 2. - 1.); float c = smoothstep(.30, .08, d) * 3.4 + pow(max(0., 1. - d), 3.) * .35; gl_FragColor = vec4(vec3(1., .62, .13) * c * vB * (1. - uDay), 1.); }`, {}, T.AdditiveBlending));
  fireflies.frustumCulled = false; glass.add(fireflies);
  // soft out-of-focus motes of light, drifting
  const motes = new T.Points(pts(Q.motes || 1, q => [(q() < .5 ? -1 : 1) * lerp(1.45, 3.4, q()), lerp(.10, 1.5, q()), lerp(-3.4, 2.6, q()), q() * 50]), overlay(`attribute vec4 s; uniform float uT, uPx; varying float vZ, vA, vK; void main(){ float t = uT * .16 + s.w; vec3 p = s.xyz + vec3(sin(t) * .30, sin(t * .7 + 1.) * .16, cos(t * .9) * .25); vec4 m = viewMatrix * vec4(p, 1.); vZ = -m.z; gl_Position = projectionMatrix * m; float blur = .010 + .030 * smoothstep(3.6, 1.6, vZ) + .012 * smoothstep(5., 8., vZ); vK = fract(s.w * 7.13); gl_PointSize = clamp(blur * (.7 + .8 * fract(s.w * 3.7)) * uPx / vZ * 2., 3., 90.); vA = (.35 + .65 * (.5 + .5 * sin(t * 3.1))) * clamp(.011 / blur, .20, 1.); }`,
    SEEN + `uniform vec3 uKeyCol; uniform float uDay; varying float vA, vK; void main(){ if (uMirror > .5 || hidden()) discard; float d = length(gl_PointCoord * 2. - 1.); float disc = smoothstep(1., .72, d) * (.75 + .25 * smoothstep(.45, .85, d)); vec3 c = vK < .5 ? vec3(1., .78, .34) : vK < .72 ? vec3(1., .62, .50) : vec3(.72, .86, 1.); gl_FragColor = vec4(c * disc * vA * mix(.018, .20, uDay), 1.); }`, {}, T.AdditiveBlending));
  motes.frustumCulled = false; if (Q.motes) glass.add(motes);

  // -------------------------------------------------------------------------
  // Water
  // -------------------------------------------------------------------------
  const RINGS = Q.rings, rings = Array.from({ length: RINGS }, () => new T.Vector4(0, 0, -99, 0)); let ringI = 0;
  const ring = (x, z, a) => { rings[ringI].set(x, z, now, a); ringI = (ringI + 1) % RINGS; };
  const srcs = Array.from({ length: 5 }, () => new T.Vector4(0, 0, 0, 1));
  const foam = new T.Vector4(0, 0, -99, 0), foam2 = new T.Vector4(0, 0, -99, 0);
  const W = { ...U, ...G, uRing: { value: rings }, uSrc: { value: srcs }, uDuck: { value: new T.Vector4(0, 0, 1, 0) }, uDuckV: { value: 0 }, uDeep: { value: C3(0, 0, 0) }, uFoam: { value: foam }, uFoam2: { value: foam2 }, uProj: { value: new T.Vector2(1, 1) }, uCalm: { value: 1 }, uFly: { value: V3(0, 9, 0) }, uFlyD: { value: new T.Vector3(0, 0, 0) }, uLowA: { value: null }, uLowB: { value: null } };
  const RIPPLES = `
      uniform sampler2D uScene, uRefl; uniform mat4 uReflMat; uniform vec2 uRes, uProj; uniform float uT, uDuckV, uCalm; uniform vec4 uRing[${RINGS}], uSrc[5], uDuck, uFoam, uFoam2; float hf(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float froth(vec2 p, vec4 f){ float t = uT - f.z; if (t < 0. || t > 1.9) return 0.; vec2 d = p - f.xy; float R = (.07 + .26 * (1. - exp(-t * 3.))) * sqrt(f.w), l = length(d) / R; if (l > 1.3) return 0.; float s = 0.; for (int k = 0; k < 2; k++) { vec2 q = p * (k == 0 ? 62. : 118.) + float(k) * 17.; vec2 c = floor(q), o = fract(q) - .5; float h = hf(c); vec2 j = (vec2(hf(c + 3.7), hf(c + 8.1)) - .5) * .5; float rad = .18 + .26 * hf(c + 5.3), e = length(o - j) / rad; s = max(s, step(h, (1.15 - l) * .95 * exp(-t * (1.1 + 1.6 * h))) * (smoothstep(1., .82, e) * (.35 + .65 * smoothstep(.45, .95, e)) + smoothstep(.45, .1, length(o - j - vec2(-.25, -.3) * rad) / rad) * .8)); } return s * f.w; } uniform vec3 uDeep, uSkyTop, uSkyHor, uFly, uFlyD, uFillCol; varying vec3 vP; varying float vZ;
      vec2 slope(vec2 p){
        vec2 g = vec2(0.); float t = uT;
        g += vec2(.8, .6) * cos(dot(p, vec2(.8, .6)) * 9. - t * 1.5 + sin(p.y * 2.1)) * .0105; g += vec2(-.5, .87) * cos(dot(p, vec2(-.5, .87)) * 14. - t * 2.1 + sin(p.x * 3.)) * .0095;
        g += vec2(.97, -.24) * cos(dot(p, vec2(.97, -.24)) * 23. - t * 2.7 + sin(p.y * 5.)) * .0080; g += vec2(.2, .98) * cos(dot(p, vec2(.2, .98)) * 37. + t * 3.3) * .0055; g *= uCalm * (.65 + .35 * sin(p.x * .9 + p.y * .7 + t * .2));
        for (int i = 0; i < ${RINGS}; i++) { vec4 r = uRing[i]; float age = t - r.z; if (age < 0. || age > 4. || r.w <= 0.) continue; vec2 d = p - r.xy; float l = length(d) + 1e-4, front = age * .34, e = (l - front) / .085;
          g += d / l * cos((l - front) * 78.) * exp(-e * e) * r.w * (1. - smoothstep(.12, ${SPEC.ringReach.toFixed(2)}, l)); }                      // rings are gone within a metre
        for (int i = 0; i < 5; i++) { vec4 s = uSrc[i]; vec2 d = p - s.xy; float l = length(d) + 1e-4; g += d / l * cos((l - s.w) * 62. - t * 4.6) * s.z * exp(-max(l - s.w, 0.) / .16) * step(s.w * .8, l); }
        vec2 f = uDuck.zw, d = p - uDuck.xy; float back = -dot(d, f), side = d.x * f.y - d.y * f.x, arm = abs(side) - max(back, 0.) * ${Math.tan(SPEC.wakeAngle / 2 * Math.PI / 180).toFixed(5)} - .035;   // a 40 degree V
        float w = .028 + back * .045, fade = smoothstep(-.02, .12, back) * exp(-back / 1.6) * uDuckV; vec2 out_ = vec2(f.y, -f.x) * sign(side);
        g += out_ * cos(arm / w * 2.2) * exp(-arm * arm / (w * w)) * .20 * fade; g += -f * cos(back * 58. - t * 3.) * .030 * fade * smoothstep(.02, -.05, arm);
        return g; }
`;
  const MIRRORED = `vec4 q = uReflMat * vec4(vP, 1.); vec2 mu = q.xy / q.w + N.xz * vec2(.30, .85) * clamp(1.5 / vZ + .35, 0., 1.); float lod = clamp(2.2 - vZ * .35, 0., 1.2) * mix(.3, 1., uDay); mu = clamp(mu, vec2(.002), vec2(.998)); vec3 mir = texture2D(uRefl, mu, lod).rgb;`, INSECT = `vec3 rr = reflect(-V, normalize(vec3(N.x * .6, N.y, N.z * .6))); vec3 sg = vec3(uFlyD.x, 0., uFlyD.y) * -.155, ca = cross(uFly - sg * .35 - vP, rr), cb = cross(sg, rr); float m = length(ca + cb * clamp(-dot(ca, cb) / max(dot(cb, cb), 1e-5), 0., 1.)); float w = length(cross(uFly + vec3(uFlyD.x, 0., uFlyD.y) * .02 - vP, rr)); float fl = 1. - uFlyD.z * (.85 * smoothstep(.018, .004, m) + .30 * smoothstep(.075, .030, w));`;      // insects show here only when they are low
  const water = new T.Mesh(new T.PlaneGeometry(160, 130).rotateX(-Math.PI / 2).translate(0, 0, -59), new T.ShaderMaterial({ uniforms: W, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec3 vP; varying float vZ; void main(){ vP = (modelMatrix * vec4(position, 1.)).xyz; vec4 m = viewMatrix * vec4(vP, 1.); vZ = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: SUN + RIPPLES + `
      ${lite ? 'uniform sampler2D uLowA, uLowB;' : ''}
      void main(){
        vec2 uv = gl_FragCoord.xy / uRes; float behind = texture2D(uScene, uv).a; if (behind < vZ - .004) { gl_FragColor = texture2D(uScene, uv); return; }
        vec3 V = normalize(cameraPosition - vP); ${lite ? 'vec4 la = texture2D(uLowA, uv), lb = texture2D(uLowB, uv); vec2 g = la.xy;' : 'vec2 g = slope(vP.xz);'} vec3 N = normalize(vec3(-g.x, 1., -g.y)); float cs = max(dot(N, V), .02);
        // how deep is whatever lies under this pixel?
        vec3 ray = -V; float flatD = max((behind - vZ) / vZ * length(vP - cameraPosition) * -ray.y, 0.) / ${SPEC.apparentDepth.toFixed(3)};
        vec3 nv = (viewMatrix * vec4(N.x, 0., N.z, 0.)).xyz; vec2 off = nv.xy * min(flatD, .6) * .95 / vZ * uProj * .5; vec2 ru = clamp(uv + off, vec2(.002), vec2(.998));
        vec4 under = texture2D(uScene, ru); if (under.a < vZ) { under = texture2D(uScene, uv); }
        float deep = max((under.a - vZ) / vZ * length(vP - cameraPosition) * -ray.y, 0.) / ${SPEC.apparentDepth.toFixed(3)};
        float path = deep * (1. + 1. / sqrt(1. - (1. - cs * cs) / 1.77)); vec3 T = exp(-vec3(.40, .245, .215) * path);                              // clear water: only a faint cool tint, a little more with depth
        float sun = ${lite ? 'la.z' : 'keySeen(vP)'}; vec3 body = under.rgb * T * 1.04 + uDeep * (.45 + .9 * sun) * (1. - T);
        ${lite ? 'vec3 mir = lb.rgb;' : MIRRORED + `if (lod > .3) { vec2 o = vec2(.0052, .0088) * lod; mir = mir * .28 + .18 * (texture2D(uRefl, mu + o, lod).rgb + texture2D(uRefl, mu - o, lod).rgb + texture2D(uRefl, mu + o * vec2(1., -1.), lod).rgb + texture2D(uRefl, mu - o * vec2(1., -1.), lod).rgb); }`}
        float F = min(.02 + .98 * pow(1. - cs, 5.), 1.); F = min(1., F * mix(1.5, 2.6, uDay)); vec3 H = normalize(V - uKeyDir); float nh = max(dot(N, H), 0.), a2 = .0009, k = nh * nh * (a2 - 1.) + 1.; float glint = a2 / (3.1416 * k * k);
        vec3 c = mix(body, mir, F) + mir * (1. - F) * mix(.10, .28, uDay) * smoothstep(.10, .60, max(mir.r, mir.b)) * smoothstep(14., 5., vZ) * mix(.9 * smoothstep(3.9, 5.6, vZ), 1., smoothstep(-.02, .12, mir.r - mir.b)) + min(uKeyCol * sun * glint * F * .30, vec3(3.));
        float lw = clamp(fwidth(flatD) * 4., .0022, .010), line = exp(-flatD / lw) * step(behind, vZ + .5) + .35 * exp(-flatD / (lw * 4.5)) * step(behind, vZ + .5); c *= 1. - .78 * clamp(line, 0., 1.); c += (uKeyCol * sun * .010 + uFillCol * .018) * smoothstep(.012, .020, flatD) * smoothstep(.040, .026, flatD) * step(behind, vZ + .5);                 // the dark line where something meets the water
        float ft = ${lite ? 'la.w' : 'froth(vP.xz, uFoam) + froth(vP.xz, uFoam2)'}; c = mix(c, uKeyCol * (.035 + .085 * sun) + uFillCol * .30, min(ft, 1.) * .80);
        ${lite ? 'c *= lb.a;' : 'if (uFlyD.z > .01) { ' + INSECT + ' c *= fl; }'}
        gl_FragColor = vec4(c, vZ); }` })); water.frustumCulled = false;
  const waterScene = new T.Scene(); waterScene.add(water);

  // -------------------------------------------------------------------------
  // Full-screen passes
  // -------------------------------------------------------------------------
  const HF = { type: T.HalfFloatType, format: T.RGBAFormat, colorSpace: T.NoColorSpace, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter };
  const rt = (o = {}) => new T.WebGLRenderTarget(4, 4, { ...HF, ...o });
  const A0 = rt({ count: lite ? 1 : 2, depthBuffer: true, minFilter: T.NearestFilter, magFilter: T.NearestFilter }), newKeep = () => ({ pic: rt({ count: 2, depthBuffer: true, minFilter: T.NearestFilter, magFilter: T.NearestFilter }), mir: rt({ depthBuffer: true }) }), litRT = rt(), B0 = rt(), refl = rt(lite ? { depthBuffer: true } : { depthBuffer: true, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }), aoRT = rt(), aoBlur = rt(), volRT = rt(), softRT = rt(), ldr = rt({ type: T.UnsignedByteType });
  const LV = Q.bloom, down = Array.from({ length: LV }, () => rt()), up = Array.from({ length: LV - 1 }, () => rt());
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), flat = new T.Scene(), fc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; flat.add(quad);
  const pass = (fs, u = {}) => new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 vUv;\n' + fs });
  const run = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(flat, fc); };
  const uv1 = x => ({ value: x });

  // point 4: occlusion from whatever lies within 0.4 m, rebuilt from depth
  const pAO = pass(`uniform sampler2D tD; uniform vec2 uProj, uTexel; ${IGN}
    float dz(vec2 u){ return texture2D(tD, u).a; } vec3 at(vec2 u){ float d = min(dz(u), 200.); return vec3((u * 2. - 1.) / uProj * d, -d); }
    void main(){ vec3 P = at(vUv); if (-P.z > 60.) { gl_FragColor = vec4(1., -P.z, 0., 1.); return; }
      vec2 e = uTexel; vec3 r = at(vUv + vec2(e.x, 0.)) - P, l = P - at(vUv - vec2(e.x, 0.)), u = at(vUv + vec2(0., e.y)) - P, d = P - at(vUv - vec2(0., e.y)); vec3 dx = abs(r.z) < abs(l.z) ? r : l, dy = abs(u.z) < abs(d.z) ? u : d; vec3 N = normalize(cross(dx, dy));
      const float R = ${SPEC.aoRadius.toFixed(3)}; float sr = min(R * uProj.y * .5 / -P.z, .22), a = ign(gl_FragCoord.xy) * 6.2831, sum = 0.; const int K = ${Q.ao || 1}; float asp = uTexel.x / uTexel.y;
      for (int i = 0; i < K; i++) { float f = (float(i) + .5) / float(K), t = a + float(i) * 2.39996; vec2 o = vec2(cos(t) * asp, sin(t)) * f * f * sr; vec3 v = at(vUv + o) - P; float vv = dot(v, v), vn = dot(v, N) - .012 - .0018 * -P.z; float w = max(0., 1. - vv / (R * R)); sum += w * w * max(vn, 0.) / (sqrt(vv) + .01) ; }
      gl_FragColor = vec4(clamp(1. - sum / float(K) * 2.9, 0., 1.), -P.z, 0., 1.); }`, { tD: uv1(null), uProj: uv1(new T.Vector2()), uTexel: uv1(new T.Vector2()) });
  const pAOB = pass(`uniform sampler2D tA; uniform vec2 uTexel; void main(){ vec2 c = texture2D(tA, vUv).rg; float s = 0., w = 0.; for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) { vec2 q = texture2D(tA, vUv + vec2(x, y) * uTexel).rg; float k = exp(-abs(q.g - c.g) * 14. / (1. + c.g * .3)); s += q.r * k; w += k; } gl_FragColor = vec4(s / w, c.g, 0., 1.); }`, { tA: uv1(null), uTexel: uv1(new T.Vector2()) });
  const pLit = pass(`uniform sampler2D tD, tM, tA; void main(){ vec4 d = texture2D(tD, vUv); gl_FragColor = vec4(min(d.rgb + texture2D(tM, vUv).rgb * texture2D(tA, vUv).r, vec3(60.)), d.a); }`, { tD: uv1(null), tM: uv1(null), tA: uv1(null) });
  // sunlight focused by ripples: a bright web that tiles every 2.4 m
  const causRT = new T.WebGLRenderTarget(Q.caustic, Q.caustic, { type: T.HalfFloatType, format: T.RGBAFormat, colorSpace: T.NoColorSpace, depthBuffer: false, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, generateMipmaps: true, minFilter: lite ? T.LinearMipmapNearestFilter : T.LinearMipmapLinearFilter, anisotropy: lite ? 1 : 4 }); U.uCaus.value = causRT.texture;
  const pCaus = pass(`uniform float uT; vec2 cell(vec2 c, float t){ vec2 h = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453); return .5 + .42 * sin(t + 6.2831 * h); }
    float web(vec2 p, float n, float t){ vec2 b = floor(p), f = p - b; float a = 9., d = 9.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), q = o + cell(mod(b + o, n), t) - f; float l = dot(q, q); d = l < a ? a : min(d, l); a = min(a, l); } return sqrt(d) - sqrt(a); }
    void main(){ float t = uT * .5; vec2 k = vUv * 6.2831853, p = vUv * 2.4 + .035 * vec2(sin(k.y * 3. + t * 1.3) + sin(k.x * 4. - t), cos(k.x * 3. - t * 1.1) + sin(k.y * 5. + t)); p /= 2.4;
      float w = web(p * 14., 14., t * 1.7), v = web(p * 23. + 7.3, 23., t * 2.1 + 2.), big = .5 + .5 * sin(k.x + t * .5) * sin(k.y - t * .4); gl_FragColor = vec4(.10 + exp(-w * 11.) * (.75 + .9 * big) + exp(-v * 9.) * .42 * big, 0., 0., 1.); }`, { uT: U.uT });
  let K0 = lite && newKeep(), K1 = null; const pMix = lite && pass('uniform sampler2D tA, tB; uniform float uW; void main(){ gl_FragColor = mix(texture2D(tA, vUv), texture2D(tB, vUv), uW); }', { tA: uv1(null), tB: uv1(null), uW: uv1(0) });
  const FULL = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', lowRT = lite && rt({ count: 3 }), spare = lite && rt({ count: 2, depthBuffer: true, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
  const pLow = lite && new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { ...W, tS: uv1(null), uCam: uv1(new T.Matrix4()), uP: uv1(new T.Vector4()), uMap: uv1(Q.shadow), uCaus: U.uCaus }, vertexShader: FULL,
    fragmentShader: `layout(location = 1) out highp vec4 oA; layout(location = 2) out highp vec4 oB; varying vec2 vUv; uniform sampler2D tS, uCaus; uniform mat4 uCam; uniform vec4 uP; uniform float uMap;` + SUN + RIPPLES.replace('varying vec3 vP; varying float vZ;', '') + CAUSTIC() + `
      vec4 far4(ivec2 a){ const vec4 k = vec4(255./256./(256.*256.*256.), 255./256./(256.*256.), 255./256./256., 255./256.); a = clamp(a, ivec2(0), ivec2(int(uMap) - 2)); return vec4(dot(texelFetch(uShadow, a, 0), k), dot(texelFetch(uShadow, a + ivec2(1, 0), 0), k), dot(texelFetch(uShadow, a + ivec2(0, 1), 0), k), dot(texelFetch(uShadow, a + 1, 0), k)); }
      float open(vec2 at, float near){ vec2 tx = at * uMap - .5, f = fract(tx); vec4 z = ${(KEY.near * KEY.far).toFixed(4)} / (${KEY.far.toFixed(4)} - far4(ivec2(floor(tx))) * ${(KEY.far - KEY.near).toFixed(4)}), t = step(near, z); return mix(mix(t.x, t.y, f.x), mix(t.z, t.w, f.x), f.y); }
      void main(){ vec3 eye = uCam[3].xyz, rd = (uCam * vec4((vUv * 2. - 1.) / uP.xy, -1., 0.)).xyz;
        float d = texture2D(tS, vUv).a, lit = 1.; if (d < 900.) { vec3 w = eye + rd * d; if (w.y < 0.) w.y /= ${SPEC.apparentDepth.toFixed(3)}; vec4 q = uKeyMat * vec4(w, 1.); vec3 c = q.xyz / q.w; float here = ${(KEY.near * KEY.far).toFixed(4)} / (${KEY.far.toFixed(4)} - c.z * ${(KEY.far - KEY.near).toFixed(4)}), near = here - .060 - .0020 * here;
          ${Q.taps > 1 ? 'vec2 e = vec2(1.1, .45) / uMap; lit = .25 * (open(c.xy + e, near) + open(c.xy - e, near) + open(c.xy + vec2(-e.y, e.x), near) + open(c.xy + vec2(e.y, -e.x), near));' : 'lit = open(c.xy, near);'}
          if (uDay > .01 && w.y < -.01) lit *= mix(1., .40 + 2.5 * min(caustic(w.xz + w.y * .4), 2.2), uDay * smoothstep(-.01, -.12, w.y)); }
        gl_FragColor = vec4(lit, d, 0., 1.);
        float vZ = rd.y < -.002 ? min(-eye.y / rd.y, 110.) : 110.; vec3 vP = eye + rd * vZ, V = normalize(-rd); vec2 g = slope(vP.xz); vec3 N = normalize(vec3(-g.x, 1., -g.y)); oA = vec4(g, keySeen(vP), froth(vP.xz, uFoam) + froth(vP.xz, uFoam2));
        ${MIRRORED} float fly = 1.; if (uFlyD.z > .01) { ${INSECT} fly = fl; } oB = vec4(mir, fly); }` });
  const pStill = lite && new T.ShaderMaterial({ depthFunc: T.AlwaysDepth, uniforms: { tS: uv1(null), tK: uv1(null), tS2: uv1(null), tK2: uv1(null), tL: uv1(null), uW: uv1(0), uP: uv1(new T.Vector4()), uSmall: uv1(new T.Vector2()) }, vertexShader: FULL,
    fragmentShader: `varying vec2 vUv; uniform sampler2D tS, tK, tS2, tK2, tL; uniform float uW; uniform vec4 uP; uniform vec2 uSmall;
      void main(){ vec4 s = texture2D(tS, vUv); float d = s.a; gl_FragDepth = d > 900. ? 1. : clamp((uP.w / d - uP.z) * .5 + .5, 0., 1.); if (d > 900.) { gl_FragColor = vec4(0., 0., 0., 1000.); return; }
        vec3 k = texture2D(tK, vUv).rgb; if (uW > 0.) { s.rgb = mix(s.rgb, texture2D(tS2, vUv).rgb, uW); k = mix(k, texture2D(tK2, vUv).rgb, uW); }
        vec2 l = texture2D(tL, vUv).rg; if (abs(l.y - d) > .012 * d + .012) { ivec2 b = ivec2(floor(vUv * uSmall - .5)), top = ivec2(uSmall) - 1; float best = 1e9; for (int i = 0; i < 4; i++) { vec2 q = texelFetch(tL, clamp(b + ivec2(i & 1, i >> 1), ivec2(0), top), 0).rg; float e = abs(q.y - d); if (e < best) { best = e; l = q; } } }      // at an edge: the light of whichever neighbour lies on the same thing
        gl_FragColor = vec4(s.rgb + k * l.x, d); }` });
  // the still picture, refined over the next second: shading in the creases, and the average of several views a fraction of a pixel apart, which smooths every edge
  const pCrease = lite && new T.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendSrc: T.ZeroFactor, blendDst: T.SrcColorFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, uniforms: { tO: uv1(null) }, vertexShader: FULL, fragmentShader: 'layout(location = 1) out highp vec4 o1; varying vec2 vUv; uniform sampler2D tO; void main(){ gl_FragColor = vec4(vec3(texture2D(tO, vUv).r), 1.); o1 = vec4(1.); }' });
  const pAdd = lite && new T.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, uniforms: { tA: uv1(null), tB: uv1(null), tO: uv1(null), uN: uv1(1) }, vertexShader: FULL, fragmentShader: 'layout(location = 1) out highp vec4 o1; varying vec2 vUv; uniform sampler2D tA, tB, tO; uniform float uN; void main(){ gl_FragColor = vec4(texture2D(tA, vUv).rgb * texture2D(tO, vUv).r, 1. / uN); o1 = vec4(texture2D(tB, vUv).rgb, 1. / uN); }' });
  // point 5: thin fog. Light only shows in it where a beam crosses it.
  const pVol = pass(SUN + IGN + `uniform sampler2D tD; uniform mat4 uInv; uniform vec3 uEye, uAmb; uniform float uDens; 
    void main(){ float dist = texture2D(tD, vUv).a; vec4 f = uInv * vec4(vUv * 2. - 1., 1., 1.); vec3 rd = normalize(f.xyz / f.w - uEye); vec3 fw = normalize((uInv * vec4(0., 0., 1., 1.)).xyz / (uInv * vec4(0., 0., 1., 1.)).w - uEye); float end = min(dist / max(dot(rd, fw), .2), 16.);
      const int K = ${Q.beams || 1}; float ds = end / float(K), s = ds * ign(gl_FragCoord.xy), T = 1.; vec3 L = vec3(0.); float ph = hg(-dot(rd, uKeyDir), .58);
      for (int i = 0; i < K; i++) { vec3 p = uEye + rd * (s + ds * float(i)); vec3 c = uAmb; if (p.y > 0.) c += uKeyCol * keySeen(p) * ph * mix(.55, .42, uDay);
        L += c * uDens * ds * T; T *= exp(-uDens * ds); }
      gl_FragColor = vec4(L, exp(-uDens * min(end, 16.))); }`, { ...U, ...G, tD: uv1(null), uInv: uv1(new T.Matrix4()), uEye: uv1(V3(0, 0, 0)), uAmb: uv1(C3(0, 0, 0)), uDens: uv1(SPEC.fogDensity) });
  // point 6: only what is brighter than white may glow
  const pBright = pass(`uniform sampler2D tD; uniform vec2 uTexel; uniform float uExp; vec3 over(vec2 u){ vec3 c = texture2D(tD, u).rgb * uExp; float m = max(c.r, max(c.g, c.b)); return c * max(m - ${SPEC.bloomThreshold.toFixed(2)}, 0.) / max(m, 1e-4); }
    void main(){ vec3 s = vec3(0.); float w = 0.; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -.5 : .5, (i == 0 || i == 2) ? -.5 : .5) * uTexel; vec3 c = over(vUv + o); float k = 1. / (1. + max(c.r, max(c.g, c.b)) * .25); s += c * k; w += k; } gl_FragColor = vec4(s / w, 1.); }`, { tD: uv1(null), uTexel: uv1(new T.Vector2()), uExp: uv1(1) });
  const pDown = pass(`uniform sampler2D tD; uniform vec2 uTexel; void main(){ vec3 s = texture2D(tD, vUv).rgb * 4.; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1. : 1., (i == 0 || i == 2) ? -1. : 1.) * uTexel; s += texture2D(tD, vUv + o).rgb; } gl_FragColor = vec4(s / 8., 1.); }`, { tD: uv1(null), uTexel: uv1(new T.Vector2()) });
  const pUp = pass(`uniform sampler2D tD, tB; uniform vec2 uTexel; void main(){ vec3 s = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture2D(tD, vUv + vec2(x, y) * uTexel).rgb * float((2 - abs(x)) * (2 - abs(y))); gl_FragColor = vec4(s / 16. + texture2D(tB, vUv).rgb, 1.); }`, { tD: uv1(null), tB: uv1(null), uTexel: uv1(new T.Vector2()) });
  // soft focus: sharp from the frog to the 404, softer beyond and right at the lens
  const pSoft = pass(`uniform sampler2D tD; uniform vec2 uTexel; uniform float uAspect, uNear, uFar; ${IGN} float coc(float d){ return clamp((d - uFar) / 9., 0., 1.) + clamp((uNear - d) / .7, 0., .8); }
    void main(){ vec4 c = texture2D(tD, vUv); float k = coc(min(c.a, 60.)); vec3 s = min(c.rgb, vec3(3.)); float w = 1.; if (k > .02) { float a = ign(gl_FragCoord.xy) * 6.283, R_ = k * .0115; for (int i = 0; i < ${Q.blur || 1}; i++) { float f = sqrt((float(i) + .5) / ${Q.blur || 1}.), t = a + float(i) * 2.39996; vec4 q = texture2D(tD, vUv + vec2(cos(t) / uAspect, sin(t)) * f * R_); float g = smoothstep(-.9, -.1, q.a - c.a) * (1. + 1.5 * step(.8, dot(q.rgb, vec3(.4)))); s += min(q.rgb, vec3(3.)) * g; w += g; } } gl_FragColor = vec4(s / w, k); }`, { tD: uv1(null), uTexel: uv1(new T.Vector2()), uAspect: uv1(1), uNear: uv1(1.9), uFar: uv1(5.6) });
  const pLay = pass('uniform sampler2D tS; void main(){ vec4 s = texture2D(tS, vUv); gl_FragColor = vec4(s.rgb, smoothstep(.06, .34, s.a)); }', { tS: uv1(null) }); Object.assign(pLay, { transparent: true, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor });
  // AgX, exposure, darker edges, warm light and cool shade
  const GRADE = `vec3 grade(vec3 c){ float gx = max(c.g - max(c.r, c.b), 0.) * (1. - uDay); c += vec3(.30, -.62, -.02) * gx; float l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, uSat), 0.); c = AgXToneMapping(c); l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, mix(1.38, 1.18, uDay)), 0.); c = pow(c, vec3(mix(1.07, 1.58, uDay))); float tl = dot(c, vec3(.2126, .7152, .0722)); c *= mix(vec3(1.), mix(vec3(.86, 1.00, 1.10), vec3(1.07, 1.01, .88), smoothstep(.02, .45, tl)), .8 * uDay);
      return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }`, NL = 48, LK = `const float LK = ${Math.log2(.01).toFixed(5)}, LL = ${(Math.log2(24.01) - Math.log2(.01)).toFixed(5)}; `;
  const LOOKED = LK + `vec3 looked(vec3 c){ vec3 x = clamp((log2(c + .01) - LK) / LL, 0., 1.) * ${NL - 1}.; float z = min(floor(x.b), ${NL - 2}.); vec2 u = vec2((z * ${NL}. + x.r + .5) / ${NL * NL}., (x.g + .5) / ${NL}.); return mix(texture2D(tL, u).rgb, texture2D(tL, u + vec2(${(1 / NL).toFixed(5)}, 0.)).rgb, x.b - z); }`;
  const pOut = pass(T.ShaderChunk.common + '\n' + T.ShaderChunk.tonemapping_pars_fragment + '\n' + IGN + `uniform sampler2D tD, tV, tG, tL; uniform vec2 uTexel, uCentre; uniform float uT, uBloom, uAspect, uDay, uSat; ${lite ? LOOKED : GRADE}
    void main(){ vec3 c = texture2D(tD, vUv).rgb; ${lite ? 'vec4 v = texture2D(tG, vUv); c = c * v.a + v.rgb;' : `vec4 v = vec4(0.); for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) v += texture2D(tV, vUv + (vec2(x, y) * 2. - 1.) * uTexel * 1.1); v *= .25; c = c * v.a + v.rgb;
      if (uBloom > 0.) c += texture2D(tG, vUv).rgb * uBloom / max(toneMappingExposure, .001);`}
      vec2 q = (vUv - uCentre) * vec2(min(uAspect, 1.6) / 1.25, 1.05); float vg = smoothstep(.20, .98, length(q)); c *= mix(1., mix(.26, .56, uDay), vg);
      c = ${lite ? 'looked(c)' : 'grade(c)'}; c += (ign(gl_FragCoord.xy + fract(uT) * 61.) - .5) * (.011 - .005 * uDay); gl_FragColor = vec4(c, ${smooth ? 'dot(c, vec3(.299, .587, .114))' : '1.'}); }`,
    { toneMappingExposure: uv1(1), tL: uv1(null), tD: uv1(null), tV: uv1(null), tG: uv1(null), uTexel: uv1(new T.Vector2()), uCentre: uv1(new T.Vector2(.52, .52)), uT: U.uT, uBloom: uv1(SPEC.bloomAmount), uAspect: uv1(1), uDay: U.uDay, uSat: uv1(1) });
  const lutRT = lite && rt(), pLut = lite && pass(T.ShaderChunk.common + '\n' + T.ShaderChunk.tonemapping_pars_fragment + `\nuniform float uDay, uSat; ${GRADE} ${LK} void main(){ vec2 p = floor(gl_FragCoord.xy); vec3 x = vec3(mod(p.x, ${NL}.), p.y, floor(p.x / ${NL}.)) / ${NL - 1}.; gl_FragColor = vec4(grade(exp2(x * LL + LK) - .01), 1.); }`, { toneMappingExposure: pOut.uniforms.toneMappingExposure, uDay: U.uDay, uSat: pOut.uniforms.uSat });
  const sumRT = lite && rt(), pSum = lite && pass(`uniform sampler2D tV, tG; uniform vec2 uTexel; uniform float uBloom; void main(){ vec4 v = vec4(0., 0., 0., 1.); ${Q.beams ? 'v = vec4(0.); for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) v += .25 * texture2D(tV, vUv + (vec2(x, y) * 2. - 1.) * uTexel * 1.1);' : ''} if (uBloom > 0.) v.rgb += texture2D(tG, vUv).rgb * uBloom; gl_FragColor = v; }`, { tV: uv1(null), tG: uv1(null), uTexel: uv1(new T.Vector2()), uBloom: uv1(0) }); if (lite) lutRT.setSize(NL * NL, NL); let lutFor = '';
  const pAA = pass(`uniform sampler2D tD; uniform vec2 uTexel; void main(){ vec2 p = uTexel; vec4 m = texture2D(tD, vUv); float nw = texture2D(tD, vUv + vec2(-1., 1.) * p).a, ne = texture2D(tD, vUv + p).a, sw = texture2D(tD, vUv - p).a, se = texture2D(tD, vUv + vec2(1., -1.) * p).a; float lo = min(m.a, min(min(nw, ne), min(sw, se))), hi = max(m.a, max(max(nw, ne), max(sw, se)));
      if (hi - lo < max(.035, hi * .11)) { gl_FragColor = vec4(m.rgb, 1.); return; } vec2 d = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se)); d.x = -((nw + ne) - (sw + se)); d.y = ((nw + sw) - (ne + se)); float rd = max((nw + ne + sw + se) * .03125, .0078); d = clamp(d / (min(abs(d.x), abs(d.y)) + rd), -8., 8.) * p;
      vec3 a = .5 * (texture2D(tD, vUv + d * (1. / 3. - .5)).rgb + texture2D(tD, vUv + d * (2. / 3. - .5)).rgb); vec4 b1 = texture2D(tD, vUv - d * .5), b2 = texture2D(tD, vUv + d * .5); vec3 b = a * .5 + .25 * (b1.rgb + b2.rgb); float lb = dot(b, vec3(.299, .587, .114)); gl_FragColor = vec4(lb < lo || lb > hi ? a : b, 1.); }`, { tD: uv1(null), uTexel: uv1(new T.Vector2()) });

  // ---- light through leaves: where the sun reaches the pond
  // Worked out with plain sums. Asking the browser to blur 600 strokes one by one froze a phone for 4 seconds each time.
  const GN = 512, leafMap = new Uint8Array(GN * GN), gobo = new T.DataTexture(leafMap, GN, GN, T.RedFormat, T.UnsignedByteType); Object.assign(gobo, { minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true }); U.uGobo.value = gobo;
  function paintGobo(hits) {
    const q = rng(77), out = new Float32Array(GN * GN).fill(10 / 255), tmp = new Float32Array(GN * GN);
    const stroke = (m, x, y, rx, ry, turn, a) => { const c = Math.cos(turn), n = Math.sin(turn), R = Math.max(rx, ry) + 1, x0 = Math.max(0, Math.floor(x - R)), x1 = Math.min(GN - 1, Math.ceil(x + R)), y0 = Math.max(0, Math.floor(y - R)), y1 = Math.min(GN - 1, Math.ceil(y + R)), lo = Math.min(rx, ry);
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const dx = i + .5 - x, dy = j + .5 - y, u = (dx * c + dy * n) / rx, v = (dy * c - dx * n) / ry, e = clamp((1 - Math.sqrt(u * u + v * v)) * lo + .5) * a; if (e > 0) { const k = j * GN + i; m[k] += (1 - m[k]) * e; } } };
    const soften = (m, s) => { const r = Math.max(1, Math.round((Math.sqrt(4 * s * s + 1) - 1) / 2)), w = 1 / (2 * r + 1);                     // three running averages come close to a true blur of width s
      for (let pass = 0; pass < 3; pass++) for (const [A, B, a, b] of [[m, tmp, 1, GN], [tmp, m, GN, 1]]) for (let l = 0; l < GN; l++) { const o = l * b; let sum = 0; for (let i = 0; i < r; i++) sum += A[o + i * a]; for (let i = 0; i < GN; i++) { if (i + r < GN) sum += A[o + (i + r) * a]; if (i - r - 1 >= 0) sum -= A[o + (i - r - 1) * a]; B[o + i * a] = sum * w; } } return m; };
    const lay = (m, v) => { for (let k = 0; k < out.length; k++) out[k] += (v - out[k]) * m[k]; }, sheet = () => new Float32Array(GN * GN);
    let m = sheet(); for (let i = 0; i < 74; i++) { const r = 4 + q() ** 2 * 20, a = .35 + q() * .6, x = q() * GN, y = q() * GN, k = .6 + q() * .5; stroke(m, x, y, r, r * k, q() * 3, a); } lay(soften(m, 5), 1);
    m = sheet(); for (const [u, v, r, a] of hits) stroke(m, u * GN, (1 - v) * GN, r, r * .8, .4, a); lay(soften(m, 9), 1);
    m = sheet(); for (let i = 0; i < 520; i++) { const x = q() * GN, y = q() * GN, a = .25 + q() * .35, rx = 2 + q() * 7, ry = 1 + q() * 3; stroke(m, x, y, rx, ry, q() * 3, a); } lay(soften(m, 2), 20 / 255);
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) leafMap[(GN - 1 - j) * GN + i] = Math.round(clamp(out[j * GN + i]) * 255);                                            // pictures count rows from the top, textures from the bottom
    gobo.needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  // Night and day
  // -------------------------------------------------------------------------
  const WARM = [unit(C3(1, .56, .24)), unit(C3(1, .84, .56))], COOL = [unit(C3(.16, .36, 1)), unit(C3(.46, .74, 1))];
  const KP = [V3(-6.6, 5.4, 4.9), V3(-6.9, 8.9, -1.2)], KT = [V3(.6, .2, .4), V3(.35, 0, .75)], KE = [1.5, 6.4], EXPO = [1.45, 2.15], REDL = C3(1, .07, .06);
  const mixC = (a, b, t) => a.clone().lerp(b, t); let day = 0, goboDone = true;
  const setGlow = () => { const n = (1 - day) * (1 - day); glow.forEach((g, k) => { g.value = SPEC.neon / EXPO[0] * n; glows[k].intensity = (lite ? 6.2 : 2.5) * n; glows[k].color.copy(k === 1 ? C3(1, lite ? .10 : .17, .055) : REDL); }); };
  function setTime(m) {
    day = m; U.uDay.value = m; const E = lerp(...KE, m), warm = mixC(...WARM, m), cool = mixC(...COOL, m);
    key.position.lerpVectors(...KP, m); key.target.position.lerpVectors(...KT, m); key.color.copy(warm); key.intensity = E;
    fill.color.copy(cool); fill.groundColor.copy(cool).multiplyScalar(.5); fill.intensity = E / SPEC.keyToFill;                                   // exactly a quarter of the main light
    U.uKeyCol.value.copy(warm).multiplyScalar(E); U.uKeyDir.value.copy(key.target.position).sub(key.position).normalize(); G.uFillCol.value.copy(cool).multiplyScalar(E / SPEC.keyToFill); G.uKeyPos.value.copy(key.position);
    U.uSkyTop.value.copy(mixC(C3(.006, .013, .040), C3(.30, .46, .72), m)); U.uSkyHor.value.copy(mixC(C3(.014, .024, .060), C3(.34, .42, .34), m)); U.uGnd.value.copy(mixC(C3(.008, .010, .014), C3(.11, .11, .075), m));
    pVol.uniforms.uAmb.value.copy(mixC(C3(.010, .018, .045), C3(.016, .024, .028), m)); W.uDeep.value.copy(mixC(C3(.0025, .0080, .0150), C3(.011, .023, .034), m)); W.uCalm.value = lerp(.9, 1, m);
    setGlow(); const ex = lerp(...EXPO, m); G.uWhite.value = 1 / ex; pOut.uniforms.toneMappingExposure.value = ex; pBright.uniforms.uExp.value = ex; pOut.uniforms.uSat.value = lerp(1.14, 1.24, m); open.value = lerp(.10, 1, ease(.2, 1, m));
    if (!goboDone) { const k = key.position.clone(), t = key.target.position.clone(); key.position.copy(KP[1]); key.target.position.copy(KT[1]); key.updateMatrixWorld(); key.target.updateMatrixWorld(); key.shadow.updateMatrices(key);
      const P = (v, r, a) => { const q = v.clone().applyMatrix4(key.shadow.matrix); return [q.x, q.y, r, a]; }; const f = frogAt;
      paintGobo([P(V3(-.25, -.5, 2.25), 27, 1), P(V3(.45, -.5, 2.15), 23, 1), P(V3(.0, -.5, 2.9), 30, 1), P(V3(.25, -.7, 1.55), 11, .8), ...[-1.05, -.8, -.5, -.2, .1, .4, .7, 1.0].map(x => P(V3(x, .48, .2), 15, 1)), P(V3(f.x, f.y, f.z), 26, 1), P(V3(f.x - .3, .9, f.z), 20, 1), P(V3(lotusAt.x, .1, lotusAt.z), 12, 1), P(V3(-2.3, 0, .9), 30, .95), P(V3(2.4, 0, .5), 24, .9), P(V3(2.7, .1, -1.4), 24, .85), P(V3(-.6, 0, -2.6), 24, .6), P(V3(.9, 0, -3.8), 26, .5)]); goboDone = true; key.position.copy(k); key.target.position.copy(t); }
  }

  // -------------------------------------------------------------------------
  // Camera and size
  // -------------------------------------------------------------------------
  let timing = false, baked = '', polished = 0, strip = 0, fade = null, quality = clamp(+qs.get('q') || 1, .05, 1), most = 1, wide = 1.6, sx = 1, kw = 1, size = [0, 0]; const frogAt = V3(1.36, .2, 2.26), look0 = V3(0, 0, 0), par = { x: 0, y: 0, tx: 0, ty: 0 };
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; wide = w / h; cam.aspect = wide;
    kw = clamp((wide - .46) / .95); cam.fov = lerp(60, 45, kw); sx = lerp(.62, 1, kw);
    most = Math.min(Q.px, w * h * Math.min(devicePixelRatio || 1, Q.dpr) ** 2); const sc = Math.sqrt(most * quality / (w * h));
    const W_ = Math.max(2, Math.round(w * sc)), H_ = Math.max(2, Math.round(h * sc)); if (size[0] === W_ && size[1] === H_) { cam.updateProjectionMatrix(); return; } size = [W_, H_];
    renderer.setPixelRatio(1); renderer.setSize(W_, H_, false); const S = (r, k) => r.setSize(Math.max(2, W_ * k | 0), Math.max(2, H_ * k | 0)); S(A0, 1); if (lite) { S(K0.pic, 1); S(K0.mir, Q.mirror); K0.pic.scissorTest = false; S(spare, 1); spare.scissorTest = false; S(lowRT, Math.min(.5, Math.sqrt(.42e6 / (W_ * H_)))); S(aoRT, .5); S(aoBlur, .5); if (Q.beams) S(volRT, .25); if (K1) { K1.pic.dispose(); K1.mir.dispose(); K1 = null; } } fade = null; baked = ''; polished = 0; S(litRT, lite ? .01 : 1); S(B0, 1); S(ldr, 1); S(refl, Q.mirror); if (!lite) { S(aoRT, .5); S(aoBlur, .5); S(volRT, .5); S(softRT, .5); } { const k = lite ? Math.min(.25, Math.sqrt(.13e6 / (W_ * H_))) : .5; down.forEach((r, i) => S(r, k / 2 ** i)); up.forEach((r, i) => S(r, k / 2 ** i)); if (lite) S(sumRT, k); } cam.updateProjectionMatrix();
    lotus.position.x = lotusAt.x = lerp(-.66, -1.16, kw); lotus.position.z = lotusAt.z = lerp(1.02, 1.16, kw); stem.position.x = lotusAt.x; stem.position.z = lotusAt.z; logG.position.set(lerp(1.62, 2.72, kw), -.012, lerp(-2.1, -1.42, kw)); floats.scale.setScalar(lerp(.92, 1.16, kw)); moonAt.x = lerp(.16, .325, kw);
    perch.position.set(lerp(1.06, 1.72, kw), lerp(.0, .0, kw), lerp(2.02, 2.30, kw)); perch.rotation.y = .10; perch.scale.setScalar(lerp(.86, 1, kw)); scene.updateMatrixWorld(true);
    { const fx = perch.position.x - .44 * perch.scale.x, fz = perch.position.z + .03, moved = Math.hypot(frogAt.x - fx, frogAt.z - fz) > 1e-4; frogAt.set(fx, rockAt(fx, fz), fz); if (!rig || moved) buildRig(); }
    const sh = lerp(.86, 0, kw); pads.forEach(q => { const d = q.userData; q.position.x = d.bx = d.x + (d.z > -2 ? (d.x < 0 ? sh : -sh * .95) : 0); d.ox = d.oz = 0; }); lilies.forEach(q => { const d = q.userData; q.position.x = d.bx = d.x + (d.z > -2 ? (d.x < 0 ? sh : -sh * .95) : 0); d.pad = pads.reduce((a, p) => Math.hypot(p.position.x - d.bx, p.userData.z - d.z) < Math.hypot(a.position.x - d.bx, a.userData.z - d.z) ? p : a); });
    afloat.fit(floats.scale.x, { x: lerp(1.15, 2.05, kw), z0: -1.05, z1: 1.1 }, [[lotusAt.x, lotusAt.z, .07], [1.85, .95, .20]], pads);
    goboDone = false; setTime(day);
  }

  const mirrorCam = new T.PerspectiveCamera(); const plane = new T.Plane(), q4 = new T.Vector4(), cp = new T.Vector4();
  function aimMirror() {                                         // a second camera under the water, looking up (point 10)
    const eye = V3().setFromMatrixPosition(cam.matrixWorld), f = V3(0, 0, -1).transformDirection(cam.matrixWorld), u = V3(0, 1, 0).transformDirection(cam.matrixWorld);
    mirrorCam.position.set(eye.x, -eye.y, eye.z); mirrorCam.up.set(-u.x, u.y, -u.z).multiplyScalar(1); mirrorCam.up.set(u.x, -u.y, u.z); mirrorCam.lookAt(eye.x + f.x, -eye.y - f.y, eye.z + f.z); mirrorCam.updateMatrixWorld(); mirrorCam.projectionMatrix.copy(cam.projectionMatrix);
    U.uReflMat.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
    plane.setFromNormalAndCoplanarPoint(V3(0, 1, 0), V3(0, .002, 0)).applyMatrix4(mirrorCam.matrixWorldInverse); cp.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const e = mirrorCam.projectionMatrix.elements;
    q4.set((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); cp.multiplyScalar(2 / cp.dot(q4)); e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w; mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert();
  }

  // -------------------------------------------------------------------------
  // Behaviour
  // -------------------------------------------------------------------------
  const hear = (name, v, x) => { if (hooks.sound) hooks.sound(name, v, x); }; let dragOn = false; const afloat = makeFloats({ digits, group: floats, home: [-.785, 0, .785], ring: (x, z, a) => ring(x, z, a), sound: hear });
  let now = 0; const B = rng(1234), br = (a, b) => a + (b - a) * B();
  const FOOD = 64, food = [], crumbG = new T.IcosahedronGeometry(1, 1), crumbs = new T.InstancedMesh(crumbG, std({ roughness: .75 }, { env: .3, color: 'diffuseColor.rgb *= .7 + .6 * n3(vL * 2.3 + vW * 40.);' }), FOOD); crumbs.count = 0; crumbs.castShadow = true; crumbs.frustumCulled = false; scene.add(crumbs); for (let i = 0; i < FOOD; i++) crumbs.setColorAt(i, [C3(.52, .27, .07), C3(.44, .19, .05), C3(.58, .36, .12)][i % 3]);
  const EMERGE = ROCKS.filter(([, , y, , q]) => y + q * .66 > -.05).map(([, x, , z, q]) => [x, z, q * .80]);
  const openWater = (x, z) => !(x > perch.position.x - .98 * perch.scale.x && Math.abs(z - perch.position.z) < .50 * perch.scale.x) && z > -4 && z < 3.1 && !EMERGE.some(([a, b, q]) => Math.hypot(x - a, z - b) < q) && !pads.some(p => Math.hypot(x - p.position.x, z - p.position.z) < p.userData.r * .95) && afloat.clear(x, z, .03);
  function dropFood(x, z) { if (food.length >= FOOD) return false; for (let i = 0; i < 7; i++) { const a = B() * 6.283, q = Math.sqrt(B()) * (.10 + .03 * i), fx = x + Math.cos(a) * q, fz = z + Math.sin(a) * q; if (openWater(fx, fz)) { food.push({ x: fx, z: fz, y: br(.34, .46), vy: 0, vx: br(-.1, .1), vz: br(-.1, .1), t: now, wet: 0, r: br(.0062, .0098), spin: B() * 6 }); return true; } } return false; }
  const FM = new T.Matrix4(), FQ = new T.Quaternion(), FE = new T.Euler(); let fedAt = -99, fedX = 0, fedZ = 0;
  function moveFood(dt) {
    for (let i = food.length; i--;) { const c = food[i]; if (c.by) continue; if (!c.wet) { c.vy -= 9.81 * dt; c.y += c.vy * dt; c.x += c.vx * dt; c.z += c.vz * dt; if (c.y < .006) { c.wet = now; c.y = .006; c.vx *= .25; c.vz *= .25; ring(c.x, c.z, .022); hear('pellet', .7, c.x); } } else { c.vx *= Math.exp(-dt * 1.6); c.vz *= Math.exp(-dt * 1.6); c.x += c.vx * dt; c.z += c.vz * dt; const age = now - c.wet; c.y = age < 24 ? .005 + .003 * Math.sin(now * 2.6 + c.spin * 5) - .010 * Math.exp(-age * 5) * Math.cos(age * 16) : c.y - dt * .05; if (c.y < -.5) { food.splice(i, 1); continue; } } }
    food.forEach((c, i) => crumbs.setMatrixAt(i, FM.compose(V3(c.x, c.y, c.z), FQ.setFromEuler(FE.set(c.spin, c.spin * 2 + (c.wet ? 0 : now * 5), 0)), V3(c.r, c.r * .8, c.r)))); crumbs.count = food.length; crumbs.instanceMatrix.needsUpdate = true;
  }
  const school = { x: 0, z: 1.55, tx: .2, tz: 1.5, next: 0 };
  let scare = -9, scareX = 0, scareZ = 0; const koi = makeKoi({ count: NF, depth: SPEC.fishDepth, random: B, rocks: EMERGE, ring: (x, z, a) => ring(x, z, a), sound: (n, v, x) => hear(n, v, x), bubble: (x, z) => { for (let k = 0; k < 2; k++) spawn(x + br(-.01, .01), -.05 - .02 * k, z + br(-.01, .01), 0, .09, 0, -br(.0022, .0040)); } }), fish = koi.fish; poseT.image.data = koi.pose;
  const waters = { food, home: school, scare: { t: -9, x: 0, z: 0 }, sx: 1 };
  function swimFish(dt) {
    if (now > school.next) { school.tx = br(-.75, .55) * sx; school.tz = br(1.0, 1.75); school.next = now + br(5, 10); } school.x += (school.tx - school.x) * dt * .35; school.z += (school.tz - school.z) * dt * .35;
    if (now - fedAt < 5) { school.tx = fedX; school.tz = clamp(fedZ, -1.6, 2.3); school.next = Math.max(school.next, now + 2); }
    waters.scare.t = scare; waters.scare.x = scareX; waters.scare.z = scareZ; waters.sx = sx; koi.step(now, dt, waters); poseT.needsUpdate = true;
    EU.order = 'YXZ'; fish.forEach((f, i) => { EU.set(-f.pitch, f.yaw, -f.roll, 'YXZ'); fishMesh.setMatrixAt(i, M4.compose(V3(f.x, f.y, f.z), Q4.setFromEuler(EU), V3(f.len, f.len, f.len))); }); EU.order = 'XYZ'; fishMesh.instanceMatrix.needsUpdate = true;
  }
  const dk = { a: 4.40, x: 0, z: 0, yaw: 0 }, DA = 5.2;
  function moveDuck(dt) { const rate = .165 / Math.hypot(DA * Math.sin(dk.a),   .22 * Math.cos(dk.a) + .02); dk.a += dt * Math.min(rate, .5); dk.x = Math.cos(dk.a) * DA; dk.z = -1.55 - .22 * Math.sin(dk.a); const vx = -Math.sin(dk.a) * DA, vz = -.22 * Math.cos(dk.a), l = Math.hypot(vx, vz); const want = Math.atan2(vx, vz); let d = ((want - dk.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; dk.yaw += d * Math.min(1, dt * 1.5);
    duck.position.set(dk.x, -.037 + .003 * Math.sin(now * 2.1), dk.z); duck.rotation.set(.018 * Math.sin(now * 1.7), dk.yaw, .02 * Math.sin(now * 1.3)); W.uDuck.value.set(dk.x + Math.sin(dk.yaw) * .10, dk.z + Math.cos(dk.yaw) * .10, Math.sin(dk.yaw), Math.cos(dk.yaw)); W.uDuckV.value = 1; }
  const df = { p: V3(.55, .52, 1.25), from: V3(.55, .52, 1.25), to: V3(.55, .52, 1.25), t0: 0, dur: 1, hold: 1.5, yaw: -.9, dart: false };
  function moveDragonfly(dt) {                                   // hover, dart, stop
    if (df.dart) { const t = (now - df.t0) / df.dur; if (t >= 1) { df.dart = false; df.hold = now + br(1.1, 3.4); df.p.copy(df.to); } else df.p.lerpVectors(df.from, df.to, 1 - (1 - t) ** 3.2); }
    else if (now > df.hold) { df.from.copy(df.p); df.to.set(br(-1.1, .75) * sx, B() < .35 ? br(.10, .22) : br(.34, .80), br(.75, 1.75)); if (Math.hypot(df.to.x - frogAt.x, df.to.z - frogAt.z) < .42) df.to.x += df.to.x < frogAt.x ? -.45 : .45; df.t0 = now; df.dur = .22 + df.from.distanceTo(df.to) * .28; df.dart = true; }
    const dx = df.to.x - df.from.x, dz = df.to.z - df.from.z, want = df.dart && Math.hypot(dx, dz) > .05 ? Math.atan2(dx, dz) : df.yaw + .25 * Math.sin(now * .9) * dt; let d = ((want - df.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; df.yaw += d * Math.min(1, dt * 14);
    const j = df.dart ? 0 : 1; fly.position.set(df.p.x + j * .006 * Math.sin(now * 5.3), df.p.y + j * .009 * Math.sin(now * 3.7), df.p.z + j * .006 * Math.cos(now * 4.4)); fly.rotation.set(df.dart ? .22 : -.05, df.yaw, 0, 'YXZ'); flyGlass.position.copy(fly.position); flyGlass.rotation.copy(fly.rotation);
  }
  const rockAt = (x, z) => { const c = Math.cos(perch.rotation.y), q = Math.sin(perch.rotation.y), k = perch.scale.x, a = x - perch.position.x, b = z - perch.position.z, u = clamp(((a * c - b * q) / k + 1) / 1.6 * 48, 0, 47.999), v = clamp(((a * q + b * c) / k + .5) * 30, 0, 29.999), i = u | 0, j = v | 0, f = u - i, g = v - j, H = (m, n) => slabTop[m * 31 + n]; return Math.max(.08, lerp(lerp(H(i, j), H(i + 1, j), f), lerp(H(i, j + 1), H(i + 1, j + 1), f), g)) * k + perch.position.y; };
  const buildRig = () => { if (rig) { scene.remove(rig.mesh, ...rig.eyes); } const e = idx.frog; rig = makeFrog({ geometry: frogGeo, skin: new Uint8Array(buf, e.j, e.n * 4), weight: new Uint8Array(buf, e.w, e.n * 4), joints: idx.joints, material: frogSkin, eye: { geometry: eyeGeo, material: s => frogEyes[s], size: .0860 }, scale: FK * perch.scale.x, ground: rockAt, ring, splash: splashAt, drip: dripAt }); scene.add(rig.mesh, ...rig.eyes); rig.place(frogAt.x, frogAt.z, lerp(-1.02, -1.22, kw)); };
  const frogGeo = model('frog', 1), eyeGeo = new T.SphereGeometry(1, 32, 24), frogEyes = { 1: frogEye(1), [-1]: frogEye(-1) };
  // drops of water: thrown up by a splash, or falling off him. Plain ballistics, worked out on the graphics chip
  let dropN = 0, lastDrip = 0; const ringlets = [];
  const spawn = (x, y, z, vx, vy, vz, size) => { const i = dropN = (dropN + 1) % DROPS; sprayA.setXYZW(i, x, y, z, now); sprayB.setXYZW(i, vx, vy, vz, size); sprayA.needsUpdate = sprayB.needsUpdate = true; };
  function splashAt(x, z, a, yaw) {
    if (a > .9 || a > .58) hear('splash', a, x); const fx = Math.sin(yaw), fz = Math.cos(yaw); ring(x, z, .40 * a); if (a > .5) ring(x + fx * .05, z + fz * .05, .26 * a); if (a > .9) { scare = now; scareX = x; scareZ = z; }
    for (let i = 0, n = Math.round(96 * a); i < n; i++) { const t = B() * 6.2832, q = B(), up = (.5 + 2.1 * q * q) * Math.sqrt(a), out = (.18 + .62 * B()) * a; spawn(x + Math.cos(t) * .06, .005, z + Math.sin(t) * .06, Math.cos(t) * out + fx * .35 * a, up, Math.sin(t) * out + fz * .35 * a, .0036 + .0095 * B() ** 3 * a); }
    for (let i = 0, n = Math.round(46 * a); i < n; i++) { const d = B(); spawn(x + fx * d * .24 + br(-.06, .06), -.04 - d * .26 - .05 * B(), z + fz * d * .24 + br(-.06, .06), br(-.05, .05) + fx * .10 * (1 - d), .10 + .16 * B(), br(-.05, .05) + fz * .10, -(.0030 + .0070 * B() ** 2)); }
    crown.value.set(x, z, now, a); (a > .9 ? foam : foam2).set(x, z, now, a > .9 ? 1 : a * .8); for (let i = 0; i < 4; i++) ringlets.push([now + .28 + .30 * B(), x + br(-.34, .34), z + br(-.26, .26), .05]);
  }
  const dripAt = c => { if (now - lastDrip < .035) return; lastDrip = now; spawn(c.x + br(-.10, .10), c.y - .03, c.z + br(-.07, .07), br(-.15, .15), br(-.3, .2), br(-.15, .15), .0038 + .0036 * B()); };
  function moveFrog(dt) { rig.update(now, dt); const L = rig.state.leap; if (L) { const t = now - L.t0; if (t > L.push + .08 && t < L.in) { scare = now; scareX = L.target.x; scareZ = L.target.z; } else if (t >= L.in && t < L.air2) { scare = now - .5; scareX = rig.state.pose.pel.x; scareZ = rig.state.pose.pel.z; } } throat.value = rig.state.throat; lid.value = rig.state.lid; wetSkin.value = rig.state.wet; for (let i = ringlets.length; i--;) if (now > ringlets[i][0]) { const q = ringlets.splice(i, 1)[0]; ring(q[1], q[2], q[3]); } }
  // the drop swells on the tip of the long blade, lets go, and rings the water
  const tipW = V3(), DROP = 7.5;
  function moveDrop() {
    arch.rotation.set(.012 * Math.sin(now * .9), .02 * Math.sin(now * .6), .016 * Math.sin(now * 1.1)); perch.updateMatrixWorld(true); tipW.copy(TIP).applyMatrix4(arch.matrixWorld);
    const a = now % DROP, grow = ease(0, 5.2, a), R0 = .040 * perch.scale.x; if (a < 5.6) { const r0 = R0 * (.30 + .70 * grow); dropU.uC.value.set(tipW.x, tipW.y - r0 * 2.1, tipW.z); dropU.uR.value = r0; dropU.uNeck.value = 1; drop.visible = true; dropU.hit = false; }
    else { const t = a - 5.6, y = tipW.y - R0 * 2.1 - 3.6 * t * t; drop.visible = y > -.01; dropU.uC.value.set(tipW.x, y, tipW.z); dropU.uR.value = R0 * .92; dropU.uNeck.value = Math.max(0, .5 - t * 5); if (y < .01 && !dropU.hit) { dropU.hit = true; ring(tipW.x, tipW.z, .26); hear('drop', 1, tipW.x); } }
  }
  // One pointer, three things to do with it: press the frog, hold a float, or hold still over the water and feed the fish
  const ray = new T.Raycaster(), ground = new T.Plane(V3(0, 1, 0), 0), hit = V3(), held = new T.Plane(V3(0, 1, 0), 0), NDC = new T.Vector2();
  const hand = { x: 0, y: 0, here: false, mouse: false, seen: -99, down: null, t0: 0, sx: 0, sy: 0, feed: 0, over: '' };
  const aimAt = (x, y) => ray.setFromCamera(NDC.set(x, y), cam), onWater = () => ray.ray.intersectPlane(ground, hit) && hit.z > -14 && hit.z < 4;
  const frogFar = () => { const p = rig.state.pose, k = FK * perch.scale.x; return ray.ray.distanceToPoint(p.pel.clone().addScaledVector(V3(Math.sin(p.yaw), 0, Math.cos(p.yaw)), .34 * k).add(V3(0, .12 * k, 0))) / k; };
  const onFrog = loose => { if (rig.busy) return false; const p = rig.state.pose, k = FK * perch.scale.x, f = V3(Math.sin(p.yaw), 0, Math.cos(p.yaw)); return [[.0, .05, .50], [.34, .12, .42], [.62, .22, .36]].some(([z, y, q]) => ray.ray.distanceToPoint(p.pel.clone().addScaledVector(f, z * k).add(V3(0, y * k, 0))) < q * k * loose); };
  const onFloat = () => { const h = ray.intersectObjects(digits.map(g => g.userData.rough), false)[0]; if (!h) return null; if (h.point.y < 0 && !onWater()) return null; return { k: digits.findIndex(g => g.userData.rough === h.object), p: h.point }; };
  function press(x, y, loose) {
    hand.x = hand.sx = x; hand.y = hand.sy = y; hand.here = true; hand.seen = now; hand.t0 = now; hand.feed = 0; aimAt(x, y); if (onFrog(loose)) { hand.down = 'frog'; return 'frog'; }
    const f = onFloat(); if (f) { hand.down = 'float'; held.constant = -clamp(f.p.y, 0, .42); ray.ray.intersectPlane(held, hit); hand.gx = hit.x; hand.gz = hit.z; hand.k = f.k; hand.ax = f.p.x; hand.az = clamp(f.p.z, afloat.bodies[f.k].z - .1, afloat.bodies[f.k].z + .1); hand.pulled = false; return 'float'; }
    if (!onWater()) { hand.down = null; return ''; } hand.down = 'water'; ring(hit.x, hit.z, .16); hear('tap', 1, hit.x); return 'water';
  }
  function release() {
    if (hand.down === 'float') { if (hand.pulled) afloat.release(now); else afloat.dunk(hand.k, now); }
    else if (hand.down === 'water' && !hand.feed) { aimAt(hand.x, hand.y); if (onWater()) { ring(hit.x, hit.z, .30); scare = now; scareX = hit.x; scareZ = hit.z; } }
    hand.down = null; if (!hand.mouse) hand.here = false;
  }
  function handle() {                                                                                // once a frame
    if (calm) return; const active = hand.here || now - hand.seen < 3.5; if (active) aimAt(hand.x, hand.y);
    if (hand.down === 'float') { if (!hand.pulled && Math.hypot(hand.x - hand.sx, hand.y - hand.sy) > .012) { hand.pulled = true; afloat.grab(hand.k, hand.ax, hand.az); } if (hand.pulled && ray.ray.intersectPlane(held, hit)) { const far = Math.hypot(hit.x - cam.position.x, hit.z - cam.position.z); if (far < 12) afloat.drag(hand.ax + hit.x - hand.gx, hand.az + hit.z - hand.gz); } }
    if (hand.down === 'water' && now - hand.t0 > .34 && now > hand.feed && onWater()) { hand.feed = now + .15; fedAt = now; fedX = hit.x; fedZ = hit.z; dropFood(hit.x, hit.z); if (B() < .4) dropFood(hit.x, hit.z); }
    if (!active) rig.watch(null, 0); else { const d = frogFar(), see = onWater() && hit.z > -6 ? V3(hit.x, clamp((2.2 - hit.z) * .10, 0, .5), Math.max(hit.z, -2.5)) : V3(hit.x * .5, .5, -2.5); rig.watch(hand.down === 'float' ? V3(afloat.bodies[hand.k].x, .3, afloat.bodies[hand.k].z) : see, 1 - ease(.55, 1.7, d)); }
    if (hand.mouse) { const over = hand.down === 'float' ? 'grabbing' : !hand.here ? '' : onFrog(1) ? 'pointer' : hand.down ? '' : (hand.look = (hand.look || 0) + 1) % 3 ? hand.was || '' : hand.was = onFloat() ? 'grab' : ''; if (over !== hand.over) canvas.style.cursor = hand.over = over; }
  }

  function step(dt) {
    now += dt; U.uT.value = now; handle(); moveFood(dt); swimFish(dt); moveDuck(dt); moveDragonfly(dt); moveFrog(dt); moveDrop();
    pads.forEach(p => { const { x, z, i } = p.userData; p.position.y = .011 + .0015 * Math.sin(now * 1.2 + i * 2); p.rotation.x = .007 * Math.sin(now * .9 + i); p.rotation.z = .007 * Math.cos(now * .8 + i * 1.7); });
    srcs[1].set(dk.x, dk.z, .030, .10); srcs[3].set(lotusAt.x, lotusAt.z, .014, .012);
    afloat.step(now, dt); lilies.forEach(q => { const d = q.userData; q.position.x = d.bx + d.pad.userData.ox; q.position.z = d.z + d.pad.userData.oz; }); afloat.bodies.forEach((b, k) => { const v = Math.hypot(b.vx, b.vz); srcs[[0, 2, 4][k]].set(b.x, b.z, .010 + .022 * Math.min(1, v), .17); glows[k].position.set(b.x - (k - 1) * .785 * floats.scale.x, 0, b.z - floats.position.z); }); { const v = afloat.speed(); if (v > .04 || dragOn) { dragOn = v > .04; hear('drag', v, afloat.bodies.reduce((a, b) => Math.hypot(b.vx, b.vz) > Math.hypot(a.vx, a.vz) ? b : a).x); } }
    swarm.value.set(-1.75 * sx, .46, -.55); turtle.rotation.x = -.14 + .006 * Math.sin(now * .8);
    if (lite) settle(); if (!lite || stir) layPads();
  }

  // -------------------------------------------------------------------------
  // One frame
  // -------------------------------------------------------------------------
  const eye0 = V3(0, 1.85, 4.3);
  let drawn = 0;
  const at2 = (r, v) => v.set(1 / r.width, 1 / r.height);
  function bloom() {
    pBright.uniforms.tD.value = B0.texture; at2(B0, pBright.uniforms.uTexel.value); run(pBright, down[0]); for (let i = 1; i < LV; i++) { pDown.uniforms.tD.value = down[i - 1].texture; at2(down[i - 1], pDown.uniforms.uTexel.value); run(pDown, down[i]); }
    let src = down[LV - 1]; for (let i = LV - 2; i >= 0; i--) { pUp.uniforms.tD.value = src.texture; pUp.uniforms.tB.value = down[i].texture; at2(src, pUp.uniforms.uTexel.value); run(pUp, up[i]); src = up[i]; }
    return src;
  }
  const fb = t => renderer.properties.get(t).__webglFramebuffer;
  const PARTS = 4, lamp = new T.Camera(); lamp.layers.set(5);          // a camera that sees nothing: drawing with it only refreshes the shadows
  const shade = () => { useMap('live'); renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(refl); renderer.render(scene, lamp); G.uShadow.value = key.shadow.map.texture; G.uKeyMat.value.copy(key.shadow.matrix); };
  // the still things have a finer shadow map of their own, drawn again only when the light or the pads have moved
  const maps = { live: [null, new T.Vector2(Q.shadow, Q.shadow), new T.Matrix4()], still: [null, new T.Vector2(Q.still || 1, Q.still || 1), new T.Matrix4()] }; let stillFor = '', mapNow = 'live';
  const useMap = n => { if (n === mapNow) return; const m = key.shadow; maps[mapNow][0] = m.map; maps[mapNow][2].copy(m.matrix); mapNow = n; m.map = maps[n][0]; m.mapSize.copy(maps[n][1]); m.matrix.copy(maps[n][2]); };      // the matrix belongs to its map
  const asStill = (target, view, paint) => { useMap('still'); const want = stir + day.toFixed(4) + perch.position.x.toFixed(3) + kw.toFixed(3); renderer.shadowMap.needsUpdate = stillFor !== want || !key.shadow.map; stillFor = want; casters.layers.set(1); view.layers.set(1); renderer.setRenderTarget(target); paint(); renderer.render(scene, view); view.layers.set(0); casters.layers.set(0); useMap('live'); };
  function bakePic(k, part = 0, parts = 1, to = k.pic) {           // whole, or one strip at a time
    const h = to.height; to.scissorTest = parts > 1; to.scissor.set(0, Math.floor(h * part / parts), to.width, Math.ceil(h / parts) + 1); U.uStill.value = 1; sky.visible = false; asStill(to, cam, () => { renderer.setClearColor(0, 1000); renderer.clear(); }); sky.visible = true; U.uStill.value = 0; if (part === parts - 1) to.scissorTest = false;
    if (to === k.pic && part === parts - 1) { creases(k); run(pCrease, k.pic); }
  }
  function creases(k) { const u = pAO.uniforms; u.tD.value = k.pic.textures[0]; u.uProj.value.set(cam.projectionMatrix.elements[0], cam.projectionMatrix.elements[5]); u.uTexel.value.set(1 / k.pic.width, 1 / k.pic.height); run(pAO, aoRT); pAOB.uniforms.tA.value = aoRT.texture; pAOB.uniforms.uTexel.value.set(1 / aoRT.width, 1 / aoRT.height); run(pAOB, aoBlur); pCrease.uniforms.tO.value = pAdd.uniforms.tO.value = aoBlur.texture; }
  function bakeMir(k) { aimMirror(); U.uMirror.value = 1; U.uRefl.value = null; asStill(k.mir, mirrorCam, () => { renderer.setClearColor(0, 1); renderer.clear(); }); U.uMirror.value = 0; }
  const STRIPS = 3, near_ = (i, b) => { let f = 1, r_ = 0; while (i > 0) { f /= b; r_ += f * (i % b); i = Math.floor(i / b); } return r_ - .5; };
  function polish() {                                             // one strip of one more view per frame, each a fraction of a pixel aside, averaged in
    const e = cam.projectionMatrix.elements, x = e[8], y = e[9]; if (strip === 0 && polished === 0) creases(K0); e[8] += near_(polished + 1, 2) * 2 / size[0]; e[9] += near_(polished + 1, 3) * 2 / size[1]; bakePic(K0, strip, STRIPS, spare); e[8] = x; e[9] = y;
    if (++strip === STRIPS) { strip = 0; polished++; const u = pAdd.uniforms; u.tA.value = spare.textures[0]; u.tB.value = spare.textures[1]; u.uN.value = polished + 1; run(pAdd, K0.pic); if (polished === Q.polish) spare.dispose(); }      // its memory goes back until the next change
  }
  // Keeps the kept picture right. For the change between day and night the other one is painted first, a strip per frame, and then the two are blended.
  function keepUp() {
    const was = day, whole = k => { bakePic(k); bakeMir(k); return bakeKey(); };
    if (fade && fade.stir !== stir) { setTime(fade.from); baked = whole(K0); if (fade.n > PARTS) { setTime(fade.to); fade.key = whole(K1); } else fade.n = 0; setTime(was); fade.stir = stir; polished = strip = 0; return true; }
    if (fade) { if (fade.n > PARTS) return false; setTime(fade.to); if (fade.n < PARTS) bakePic(K1, fade.n, PARTS); else { bakeMir(K1); fade.key = bakeKey(); } setTime(was); fade.n++; polished = strip = 0; return true; }
    if (baked === bakeKey()) { if (polished < Q.polish && !timing && !stir) polish(); return false; }
    baked = whole(K0); polished = strip = 0; return true;
  }
  let stir = 0, stirAt = -9, sum0 = 0;
  const settle = () => {                                          // light levels: have the pads been pushed lately?
    let m = 0; for (const p of pads) m += p.userData.ox * 1.3 + p.userData.oz; if (Math.abs(m - sum0) > 2e-4) { sum0 = m; stirAt = now; } const live = now - stirAt < 1.2 ? 1 : 0; if (live === stir) return; stir = live;
    leaves.forEach(x => { x.material = live ? padLive : padRest; x.layers.set(live ? 0 : 1); });
  };
  const bakeKey = () => stir + day.toFixed(3) + day.toFixed(3) + size + perch.position.x.toFixed(3) + (day < .9 ? glows[1].position.toArray().map(v => Math.round(v * 20)) : '');
  function draw(all) {
    const both = all || drawn++ < 2, lively = lite && (rig.busy || dragOn || fade); let doMirror = both || drawn % (lively ? 2 : Q.mirrorEvery) === 1; const doShadow = both || drawn % (lively ? 2 : Q.shadowEvery) === 0, night = 1 - day;
    if (!lite) { par.x += (par.tx - par.x) * .05; par.y += (par.ty - par.y) * .05; } const pitch = lerp(34.5, 26.5, kw) * Math.PI / 180;
    cam.position.set(eye0.x + par.x * .16, lerp(2.5, eye0.y, kw) + par.y * .07, lerp(5.05, eye0.z, kw)); look0.set(cam.position.x * .35, cam.position.y - Math.sin(pitch) * 4, cam.position.z - Math.cos(pitch) * 4); cam.lookAt(look0); cam.updateMatrixWorld(); pSoft.uniforms.uFar.value = lerp(6.6, 5.4, kw); if (doMirror) aimMirror();
    if (lite && all && (calm || qs.has('still')) && !timing) { keepUp(); while (polished < Q.polish && !fade) polish(); }
    G.uRes.value.set(...size); G.uPx.value = size[1] * cam.projectionMatrix.elements[5] * .5; const pj = [cam.projectionMatrix.elements[0], cam.projectionMatrix.elements[5]]; W.uProj.value.set(...pj);
    if (lite) { const redo = keepUp(); if (redo || doShadow || !key.shadow.map) shade(); if (redo) { doMirror = true; aimMirror(); } } else renderer.shadowMap.needsUpdate = doShadow; const blend = fade && fade.n > PARTS ? clamp((day - fade.from) / (fade.to - fade.from)) : 0; if (lite ? !causRT.made : day > .01) { causRT.made = true; run(pCaus, causRT); }
    // mirror image for puddles and pond; insects only show in it near the surface (point 25)
    W.uFly.value.copy(fly.position); W.uFlyD.value.set(Math.sin(fly.rotation.y), Math.cos(fly.rotation.y), .62 * (1 - ease(.14, .46, fly.position.y))); if (doMirror) { flyBody.visible = false; fishMesh.visible = false; deepOnly.forEach(q => q.visible = false); tiny.forEach(q => q.visible = false); U.uMirror.value = 1; U.uRefl.value = null;
    renderer.setRenderTarget(refl);
    if (lite) { const g = renderer.getContext(), w = refl.width, h = refl.height; g.bindFramebuffer(g.READ_FRAMEBUFFER, fb(K0.mir)); g.blitFramebuffer(0, 0, w, h, 0, 0, w, h, g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT, g.NEAREST); g.bindFramebuffer(g.READ_FRAMEBUFFER, fb(refl)); if (blend > 0) { pMix.uniforms.tA.value = K0.mir.texture; pMix.uniforms.tB.value = K1.mir.texture; pMix.uniforms.uW.value = blend; run(pMix, refl); } }
    if (!lite) { renderer.setClearColor(0, 1); renderer.clear(); } renderer.render(scene, mirrorCam); G.uShadow.value = key.shadow.map.texture; G.uKeyMat.value.copy(key.shadow.matrix); if (!lite) { wings.visible = false; const dv = drop.visible; drop.visible = false; G.uPx.value *= .55; renderer.render(glass, mirrorCam); G.uPx.value /= .55; wings.visible = true; drop.visible = dv; } U.uMirror.value = 0; }
    U.uRefl.value = refl.texture; flyBody.visible = true; fishMesh.visible = true; deepOnly.forEach(q => q.visible = true); tiny.forEach(q => q.visible = true);
    if (!lite) sky.visible = false; renderer.setRenderTarget(A0); renderer.setClearColor(0, 1000); renderer.clear();
    if (lite) { const e = cam.projectionMatrix.elements, q = pStill.uniforms, l = pLow.uniforms; q.uP.value.set(e[0], e[5], e[10], e[14]); l.uP.value.copy(q.uP.value); l.uCam.value.copy(cam.matrixWorld); l.tS.value = K0.pic.textures[0]; run(pLow, lowRT); q.tL.value = lowRT.textures[0]; W.uLowA.value = lowRT.textures[1]; W.uLowB.value = lowRT.textures[2]; q.uSmall.value.set(lowRT.width, lowRT.height);
      q.tS.value = K0.pic.textures[0]; q.tK.value = K0.pic.textures[1]; q.uW.value = blend; q.tS2.value = (blend ? K1 : K0).pic.textures[0]; q.tK2.value = (blend ? K1 : K0).pic.textures[1]; run(pStill, A0); }
    renderer.render(scene, cam); sky.visible = true; if (!lite && key.shadow.map) G.uKeyMat.value.copy(key.shadow.matrix);
    const t2 = (r, v) => v.set(1 / r.width, 1 / r.height);
    if (lite) {                                                                                       // four full-size steps instead of fifteen: scene, water, the glassy things, and the finish
      G.uScene.value = dropU.uSee.value = A0.texture; renderer.setRenderTarget(B0); renderer.render(waterScene, cam); renderer.render(glass, cam); const glow_ = Q.glow || night > .02;
      const g = pSum.uniforms; if (Q.beams) { const v = pVol.uniforms; v.tD.value = B0.texture; v.uInv.value.copy(cam.projectionMatrix).multiply(cam.matrixWorldInverse).invert(); v.uEye.value.copy(cam.position); run(pVol, volRT); g.tV.value = volRT.texture; t2(volRT, g.uTexel.value); }
      if (glow_) bloom(); g.uBloom.value = glow_ ? SPEC.bloomAmount * (Q.glow ? 1 : ease(0, .35, night)) / Math.max(pOut.uniforms.toneMappingExposure.value, .001) : 0; g.tG.value = glow_ ? up[0].texture : null; run(pSum, sumRT);
      const look = day.toFixed(4) + pOut.uniforms.toneMappingExposure.value.toFixed(4) + pOut.uniforms.uSat.value.toFixed(3); if (look !== lutFor) { lutFor = look; run(pLut, lutRT); }
      pOut.uniforms.tL.value = lutRT.texture; pOut.uniforms.tG.value = sumRT.texture; pOut.uniforms.tD.value = B0.texture; pOut.uniforms.uAspect.value = wide;
      if (smooth) { run(pOut, ldr); pAA.uniforms.tD.value = ldr.texture; t2(ldr, pAA.uniforms.uTexel.value); run(pAA, null); } else run(pOut, null); return;
    }
    pAO.uniforms.tD.value = A0.textures[0]; pAO.uniforms.uProj.value.set(...pj); t2(A0, pAO.uniforms.uTexel.value); run(pAO, aoRT); pAOB.uniforms.tA.value = aoRT.texture; t2(aoRT, pAOB.uniforms.uTexel.value); run(pAOB, aoBlur);
    pLit.uniforms.tD.value = A0.textures[0]; pLit.uniforms.tM.value = A0.textures[1]; pLit.uniforms.tA.value = aoBlur.texture; run(pLit, litRT); G.uScene.value = litRT.texture; dropU.uSee.value = litRT.texture; 
    renderer.setRenderTarget(B0); renderer.render(waterScene, cam);
    pSoft.uniforms.tD.value = B0.texture; pSoft.uniforms.uAspect.value = wide; run(pSoft, softRT); pLay.uniforms.tS.value = softRT.texture; run(pLay, B0); renderer.render(glass, cam);       // blur the distance first, then draw wings, drop and motes sharp on top
    pVol.uniforms.tD.value = B0.texture; pVol.uniforms.uInv.value.copy(cam.projectionMatrix).multiply(cam.matrixWorldInverse).invert(); pVol.uniforms.uEye.value.copy(cam.position); run(pVol, volRT);
    const src = bloom();
    pOut.uniforms.tD.value = B0.texture; pOut.uniforms.tV.value = volRT.texture; pOut.uniforms.tG.value = src.texture; t2(volRT, pOut.uniforms.uTexel.value); pOut.uniforms.uAspect.value = wide; run(pOut, ldr);
    pAA.uniforms.tD.value = ldr.texture; t2(ldr, pAA.uniforms.uTexel.value); run(pAA, null);
  }

  // -------------------------------------------------------------------------
  // Running it
  // -------------------------------------------------------------------------
  // Getting the shaders ready. A desktop browser does this on the side. Without that, 40 of them at once can hold up a whole phone, so there it goes one by one, with a breath in between.
  async function prepare() {
    const g = renderer.getContext(); if (!lite || g.getExtension('KHR_parallel_shader_compile')) return renderer.compileAsync(scene, cam);
    const seen = new Set(), jobs = [], want = (x, c, home, m = x.material) => { if (!seen.has(m)) { seen.add(m); jobs.push([x, c, home, m]); } };
    scene.traverse(x => { if (x.isMesh && x.material.visible && !x.userData.skip) want(x, cam, scene); }); want(leaves[0], cam, scene, padLive);
    want(water, cam, waterScene); glass.traverse(x => { if (x.material) want(x, cam, glass); }); for (const m of [pCaus, pLow, pStill, pCrease, pAdd, pAO, pAOB, ...(Q.beams ? [pVol] : []), pMix, pLut, pSum, pOut, ...(smooth ? [pAA] : []), pBright, pDown, pUp]) want(quad, fc, flat, m);
    for (const [x, c, home, m] of jobs) { const was = x.material; x.material = m; renderer.compile(x, c, home); x.material = was; const p = renderer.info.programs.at(-1); if (p) g.getProgramParameter(p.program, g.LINK_STATUS); await new Promise(r => setTimeout(r)); if (stopped || g.isContextLost()) throw new Error('graphics reset while getting ready'); }
  }
  let target = hooks.day ? 1 : 0, raf = 0, last = 0, slow = 0, count = 0, first = 0, tuned = 0, stopped = false, pace = Q.fps || 60; const fixed = qs.has('q') || qs.has('still');
  const budget = (fps = pace) => 740 / fps, least = () => clamp(Q.least / most, .05, 1);          // ms: a quarter of each frame is left free
  const guess = () => { if (!fixed) quality = clamp((hooks.speed ?? 8) * 7e4 * 60 / pace / most, least(), 1); };
  setTime(target); resize(); guess(); resize(); const watchSize = new ResizeObserver(() => { if (stopped) return; resize(); if (calm) draw(true); }); watchSize.observe(canvas);
  for (let i = 0, n = Math.round((+qs.get('at') || 2) * 30); i < n; i++) step(1 / 30);
  if (lite) { keepStill(); mirrorCam.layers.set(0); cam.layers.enableAll(); } renderer.setRenderTarget(A0); await prepare(); cam.layers.set(0); renderer.setRenderTarget(null);
  draw(true);
  const gl = renderer.getContext(), timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'), asked = []; let gpu = 0, seen = 0;
  const ask = () => { if (!timer || asked.length > 3) return null; const q = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, q); return q; };
  const collect = () => { while (asked.length && gl.getQueryParameter(asked[0], gl.QUERY_RESULT_AVAILABLE)) { const q = asked.shift(), ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); if (!gl.getParameter(timer.GPU_DISJOINT_EXT) && ms > 0 && ms < 400) { gpu = gpu ? lerp(gpu, ms, .1) : ms; seen++; } } };
  // Sharpness. The picture is drawn at the screen's own size, or as near to it as this chip manages in time. What counts is how long the chip needs,
  // not how late the frames are: other programs make frames late too, and a smaller picture wouldn't help with that.
  let skip = 0, load = 0, rest = 0, pause = 5000;
  const setQuality = q => { quality = clamp(q, least(), 1); gpu = slow = seen = 0; skip = 4; resize(); };
  const weaker = to => { const w = hooks.weak; if (!w || level === 0 || qs.has('level')) return false; hooks.weak = null; w(to ?? level - 1); return true; };
  const cost = () => { const px = new Uint8Array(4), see = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); timing = true; draw(); see(); const t = performance.now(); draw(); draw(); see(); timing = false; return (performance.now() - t) / 2; };
  function suit() {                                               // the size follows from the time it takes. Returns false when even the smallest is too slow
    const share = budget() / load; if (share < 1 && quality <= least() * 1.02) { if (pace > 30 && level < 3) { pace = 30; return suit(); } return load < (level === 3 ? budget() * 1.15 : budget(30) * 1.4) || !weaker(); }
    let q = clamp(quality * clamp(share * .96, .35, 3), least(), 1); if (pace > 30 && level < 3 && share < 1 && q < .6) { pace = 30; q = clamp(quality * clamp(budget() / load * .96, .35, 3), least(), 1); }
    if (Math.abs(q / quality - 1) > .04) setQuality(q); return true;
  }
  function fit() {                                                // before the picture is shown
    for (let i = 0; i < 4; i++) { load = Math.min(cost(), cost()); if (pace > 30 && level < 3 && quality < .6 && load > budget() * .78) pace = 30;      // sharp at 30 frames a second beats blurred at 60
      const was = quality, b = budget(); if ((load < b && quality === 1) || (load < b && load > b * .78) || (load > b * 4 && quality <= least() * 1.02)) break; if (!suit()) return; if (quality === was) break; }
    if (load > budget() * 1.2) suit();
  }
  function tune() {                                               // once a second
    const aim = 1000 / pace, b = budget();
    if (timer) { if (seen < 25) return; load = gpu; } else { if (last < rest || (slow < aim * 1.25 && quality === 1)) return; load = Math.min(cost(), cost()); slow = 0; }      // without a timer the only way to know is to stop and measure
    if (load > b * 1.12) { suit(); pause = Math.min(pause * 2, 160000); rest = last + pause; }
    else { if (load < b * .78 && quality < 1 && last > rest) setQuality(quality * clamp(b * .9 / load, 1, 1.5)); if (last > rest) { pause = Math.min(pause * 2, 160000); rest = last + pause; } }
  }
  // `hour` runs evenly from night (0) to day (1). The light follows it on a curve, because the eye sees the last bit of light fade much faster than the first.
  let hour = target; const lightAt = h => Math.pow(ease(0, 1, h), 2.1);
  const turn = dt => {
    if (day === target) { hour = target; if (fade && fade.n <= PARTS) fade = null; return; }
    if (lite && !fade) { if (!baked) return; K1 = K1 || newKeep(); K1.pic.setSize(K0.pic.width, K0.pic.height); K1.mir.setSize(K0.mir.width, K0.mir.height); fade = { from: day, to: target, n: 0, stir }; }
    if (fade && fade.n <= PARTS) return;                         // the other picture isn't ready yet: a few frames
    hour = clamp(hour + Math.sign(target - hour) * dt / 2.8); setTime(hour === target ? target : lightAt(hour));
    if (fade && day === target) { if (day === fade.to) { [K0, K1] = [K1, K0]; baked = fade.key; } K1.pic.dispose(); K1.mir.dispose(); fade = null; }
  };
  const tick = t => {
    raf = requestAnimationFrame(tick); const ms = t - last; if (ms < 1000 / pace - 5) return; last = t; const dt = Math.min(.05, ms / 1000); if (document.hidden) return;
    turn(dt); const plain = !fade && day === target && (!lite || (!stir && baked && polished >= Q.polish));
    step(dt); const q = plain && ask(); draw(); if (q) { gl.endQuery(timer.TIME_ELAPSED_EXT); asked.push(q); } if (timer) collect();
    if (!plain) { skip = Math.max(skip, 4); slow = 0; }            // extra work is going on: this is no time to judge the speed or change the size
    if (!first) first = t; count++; if (ms < 1500) { if (skip) skip--; else slow = slow ? lerp(slow, ms, ms > 60 ? .3 : .1) : ms; }
    if (!fixed && slow && !skip && t - tuned > 1000) { tuned = t; if (slow > 150 && level > 0 && t > rest) { const c = Math.min(cost(), cost()); if (c > 60 && weaker(c > 200 ? 0 : level - 1)) return; if (c <= 60) { rest = t + pause; pause *= 2; slow = 0; } } tune(); }
  };
  if (!fixed) fit(); if (calm) draw(true);
  if (!calm && !qs.has('still')) raf = requestAnimationFrame(t => { last = t; tick(t); });
  return {
    setDay(d) { target = d ? 1 : 0; if (calm || qs.has('still')) { hour = target; fade = null; setTime(target); draw(true); } },
    tap(nx, ny) { ray.setFromCamera(new T.Vector2(nx, ny), cam); if (!ray.ray.intersectPlane(ground, hit) || hit.z < -14 || hit.z > 4) return false; ring(hit.x, hit.z, .3); scare = now; scareX = hit.x; scareZ = hit.z; if (calm) draw(true); return true; },
    press(nx, ny, loose = 1, mouse = true) { hand.mouse = mouse; const what = press(nx, ny, loose); if (what === 'frog') this.dive(); else if (calm && what === 'water') { hand.feed = 1; this.tap(nx, ny); } return what; },
    move(nx, ny, mouse = true) { hand.x = nx; hand.y = ny; hand.here = true; hand.seen = now; hand.mouse = mouse; if (mouse) { par.tx = nx; par.ty = ny; } },
    release() { release(); }, leave() { hand.here = false; }, hand, afloat, food, fish,
    dive() { if (rig.busy) return false; if (calm) { hooks.found && hooks.found(); return true; } const q = perch.scale.x * lerp(.84, 1, kw); rig.dive(now, V3(frogAt.x - br(1.22, 1.34) * q, 0, frogAt.z - br(.12, .30)), V3(frogAt.x - .68 * q, 0, frogAt.z - br(.16, .26)), () => hooks.found && hooks.found()); return true; },
    frame(dt) { turn(dt); step(dt); draw(); }, aim(d) { target = d ? 1 : 0; },
    stop() { stopped = true; cancelAnimationFrame(raf); watchSize.disconnect(); renderer.dispose(); renderer.forceContextLoss(); },
    advance(sec) { for (let i = 0, n = Math.round(sec * 60); i < n; i++) step(1 / 60); draw(true); }, get busy() { return rig.busy; }, rig: () => rig, koi, walk(sec) { for (let i = 0, n = Math.round(sec * 60); i < n; i++) step(1 / 60); }, seen(x, y, z) { const v = V3(x, y < 0 ? y * SPEC.apparentDepth : y, z).project(cam); return [v.x, v.y]; }, info: () => ({ level, quality, size, aim: pace, load, polished, calls: renderer.info.render.calls, ms: slow, gpu, timer: !!timer, fly: fly.position.toArray(), duck: dk.x, day }), spec: SPEC
  };
}
