// A roadside pond, by night and by day. Everything here runs in the browser.
import * as T from './three.module.min.js';

// ---------------------------------------------------------------------------
// The numbers this scene is built to. Change them here and the scene follows.
// ---------------------------------------------------------------------------
export const SPEC = {
  normalStrength: 0.6,          //  1  road and brick
  roughDry: 0.85,               //  2  dry asphalt
  roughPuddle: 0.08,            //  2  puddles
  lightWidth: 1.0,              //  3  main light, metres across
  aoRadius: 0.4,                //  4  metres, ambient light only
  fogDensity: 0.02,             //  5  per metre
  neon: 5,                      //  6  times brighter than white
  bloomThreshold: 1.0,          //  6  white
  bloomAmount: 0.055,           //  6  low
  keyToFill: 4,                 //  8  main light against the blue fill
  fishDepth: [0.10, 0.40],      // 14  metres
  apparentDepth: 0.75,          // 15  a quarter shallower
  fishCount: 6,                 // 17  five to seven
  ringReach: 1.0,               // 18  metres
  flies: 26,                    // 19  twenty to thirty
  frogRoughness: 0.25,          // 22
  wakeAngle: 40                 // 23  degrees, whole V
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

// Layout, in metres. The camera stands in the pond and looks across the road at the wall.
const WALL_Z = -6, PAVE_Z = -5, ROAD_Z = [-.42, -5], ROAD_Y = .04, FAR_BANK = 0;
const KEY = { near: 3, far: 30, angle: .66 };
const LAMPS = [V3(-2.75, 2.62, -4.35), V3(4.1, 2.62, -4.35)];

// ---------------------------------------------------------------------------
// Shared shader pieces
// ---------------------------------------------------------------------------
const U = {                                                     // uniforms every material can see
  uT: { value: 0 }, uDay: { value: 0 }, uMirror: { value: 0 }, uGobo: { value: null },
  uSkyTop: { value: C3(0, 0, 0) }, uSkyHor: { value: C3(0, 0, 0) }, uGnd: { value: C3(0, 0, 0) },
  uRefl: { value: null }, uReflMat: { value: new T.Matrix4() }, uPuddle: { value: null }, uKeyCol: { value: C3(1, 1, 1) }, uKeyDir: { value: V3(0, 1, 0) }
};
const IGN = `float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}`;

// Point 3: a light with real width. Blockers near the surface give sharp shadows, far ones give soft shadows.
{
  const c = T.ShaderChunk.shadowmap_pars_fragment.replace('float getShadow(', 'float getShadowPlain('), at = c.lastIndexOf('#endif');
  const [B, F] = small ? [8, 12] : [12, 18];
  T.ShaderChunk.shadowmap_pars_fragment = c.slice(0, at) + `
  ${IGN}
  float metres(float z){ return ${(KEY.near * KEY.far).toFixed(4)} / (${KEY.far.toFixed(4)} - z * ${(KEY.far - KEY.near).toFixed(4)}); }
  vec2 disk(int i, float n, float a){ float r = sqrt((float(i) + .5) / n), t = float(i) * 2.39996323 + a; return r * vec2(cos(t), sin(t)); }
  float getShadow(sampler2D map, vec2 size, float strength, float bias, float width, vec4 coord){
    vec3 c = coord.xyz / coord.w;
    if (coord.w <= 0. || c.z > 1. || any(lessThan(c.xy, vec2(0.))) || any(greaterThan(c.xy, vec2(1.)))) return 1.;
    float gobo = mix(1., texture2D(uGobo, c.xy).r, uDay), here = metres(c.z), eps = .018 + .0009 * here;
    if (uMirror > .5) return gobo * step(here - eps * 2., metres(unpackRGBAToDepth(texture2D(map, c.xy))));
    float uvPerMetre = 1. / (2. * here * ${Math.tan(KEY.angle).toFixed(5)}), turn = ign(gl_FragCoord.xy) * 6.2831853;
    if (vW.y < -.5) { float s = 0.; for (int i = 0; i < 5; i++) s += step(here - eps * 3., metres(unpackRGBAToDepth(texture2D(map, c.xy + disk(i, 5., turn) * .05 * uvPerMetre)))); return gobo * s * .2; }
    float sum = 0., n = 0., reach = .5 * width * uvPerMetre * .8;
    for (int i = 0; i < ${B}; i++) { float d = metres(unpackRGBAToDepth(texture2D(map, c.xy + disk(i, ${B}., turn) * reach))); if (d < here - eps) { sum += d; n += 1.; } }
    if (n < .5) return gobo;
    float blocker = sum / n, blur = max(.5 * width * (here - blocker) / blocker * uvPerMetre, 1.1 / size.x), lit = 0.;
    for (int i = 0; i < ${F}; i++) lit += step(here - eps * (1. + blur * 22.), metres(unpackRGBAToDepth(texture2D(map, c.xy + disk(i, ${F}., turn + 1.7) * blur))));
    return gobo * lit / ${F}.;
  }
` + c.slice(at);
}

{
  const c = 'lights_fragment_begin', call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  T.ShaderChunk[c] = T.ShaderChunk[c].replaceAll(call, 'if ( directLight.visible && max( directLight.color.r, max( directLight.color.g, directLight.color.b ) ) > .0015 ) ' + call)
    .replace('( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap', '( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0. ) ? getShadow( spotShadowMap');
}

const HEAD = `
layout(location = 1) out highp vec4 outAmb;
uniform float uT, uDay, uMirror; uniform sampler2D uGobo; uniform vec3 uSkyTop, uSkyHor, uGnd, uKeyCol, uKeyDir; varying vec3 vW; varying vec3 vL;
vec3 skyEnv(vec3 d, float r){ vec3 c = mix(uSkyHor, uSkyTop, smoothstep(0., .7, d.y)); return mix(uGnd, c, smoothstep(-.25 - .3 * r, .12 + .3 * r, d.y)); }
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
const mat3 RT = mat3(.36, .48, -.80, -.80, .60, 0., .48, .64, .60);
float fb(vec3 p){ float a = n3(p) * .5; p = RT * p * 2.03; a += n3(p) * .28; p = RT * p * 2.07; a += n3(p) * .15; p = RT * p * 2.11; return a + n3(p) * .07; }
vec3 bump(vec3 n, vec3 p, float h){ vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx); float d = dot(sx, r1); return normalize(abs(d) * n - sign(d) * (dFdx(h) * r1 + dFdy(h) * r2)); }
float caustic(vec2 p, float t){ p *= 5.5; vec2 i = p; float c = 1.; for (int n = 0; n < 4; n++) { float s = t * (1. - 3.5 / float(n + 1)); i = p + vec2(cos(s - i.x) + sin(s + i.y), sin(s - i.y) + cos(s + i.x)); c += 1. / length(vec2(p.x / (sin(i.x + s) / .012), p.y / (cos(i.y + s) / .012))); } c = 1.17 - pow(c / 4., 1.4); return pow(abs(c), 8.); }
`;
// Every solid surface writes direct light and ambient light separately, so point 4's
// shading in the creases can be applied to the ambient part alone.
let programs = 0;
function lit(mat, o = {}) {
  const key = 'lit' + programs++;
  mat.customProgramCacheKey = () => key;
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
    s.fragmentShader = (HEAD + (o.fhead || '') + '\n' + s.fragmentShader)
      .replace('#include <color_fragment>', (o.keepColor ? '' : '#include <color_fragment>\n') + (o.color || ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (o.rough || '') + (o.wet ? `
        float wt = 1. - smoothstep(.012, ${o.wet.toFixed(3)}, vW.y); roughnessFactor = mix(roughnessFactor, .10, wt); diffuseColor.rgb *= mix(1., .5, wt);` : ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (o.normal || ''))
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        { vec3 rd = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix); radiance += skyEnv(rd, material.roughness) * ${(o.env ?? 1).toFixed(2)}; }`)
      .replace('#include <opaque_fragment>', `
        vec3 dirL = reflectedLight.directDiffuse + reflectedLight.directSpecular * ${o.noSpec || '1.'} + totalEmissiveRadiance;
        vec3 ambL = reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular;
        if (uDay > .01 && vW.y < -.01) dirL *= mix(1., .55 + 1.1 * min(caustic(vW.xz, uT * .55), 2.2), uDay * .85);
        ${o.out || ''}
        outAmb = vec4(ambL, 1.); gl_FragColor = vec4(dirL + ambL * uMirror, ${o.alpha || 'vViewPosition.z'});`)
      .replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '').replace('#include <fog_fragment>', '').replace('#include <premultiplied_alpha_fragment>', '').replace('#include <dithering_fragment>', '');
  };
  return mat;
}
const std = (p, o) => lit(new T.MeshStandardMaterial(p), o);

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------
const loader = new T.TextureLoader();
const tex = (name, srgb, rep) => new Promise((ok, no) => loader.load(HERE + 'tex/' + name, t => {
  t.wrapS = t.wrapT = T.RepeatWrapping; if (rep) t.repeat.set(...rep); t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.anisotropy = 8; ok(t);
}, undefined, no));

function unpack(idx, buf, k, linear) {
  const e = idx[k], g = new T.BufferGeometry(), n = e.n, p = new Uint16Array(buf, e.p, n * 4), P = new Float32Array(n * 3), c8 = new Uint8Array(buf, e.c, n * 4), C = new Float32Array(n * 3), X = new Float32Array(n), x8 = new Uint8Array(buf, e.x, n * 4);
  for (let i = 0; i < n; i++) { for (let a = 0; a < 3; a++) { P[i * 3 + a] = e.lo[a] + p[i * 4 + a] / 65535 * e.sc[a]; const c = c8[i * 4 + a] / 255; C[i * 3 + a] = linear ? c : Math.pow(c, 2.2); } X[i] = x8[i * 4] / 255; }
  g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('color', new T.BufferAttribute(C, 3)); g.setAttribute('aX', new T.BufferAttribute(X, 1));
  g.setAttribute('normal', new T.InterleavedBufferAttribute(new T.InterleavedBuffer(new Int8Array(buf, e.q, n * 4), 4), 3, 0, true));
  g.setIndex(new T.BufferAttribute(new Uint16Array(buf, e.i, e.t * 3), 1)); return g;
}

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------
export async function start(canvas, hooks = {}) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false });
  if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2 is needed');
  renderer.getContext().getExtension('EXT_color_buffer_float'); renderer.getContext().getExtension('EXT_color_buffer_half_float');
  renderer.toneMapping = T.NoToneMapping; renderer.outputColorSpace = T.LinearSRGBColorSpace; renderer.autoClear = false;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.BasicShadowMap; renderer.shadowMap.autoUpdate = false;

  const [bc, bn, ba, ac, an, pud, idx, buf] = await Promise.all([
    tex('brick_color.webp', 1), tex('brick_normal.webp'), tex('brick_arm.webp'), tex('asphalt_color.webp', 1), tex('asphalt_normal.webp'), tex('puddles.webp'),
    fetch(HERE + 'models/life.json').then(r => r.json()), fetch(HERE + 'models/life.bin').then(r => r.arrayBuffer())]);
  pud.wrapS = pud.wrapT = T.ClampToEdgeWrapping; U.uPuddle.value = pud;
  const model = (k, lin) => unpack(idx, buf, k, lin);

  const scene = new T.Scene(), glass = new T.Scene();           // solid things / see-through things
  const cam = new T.PerspectiveCamera(50, 1, .1, 120);
  const add = (g, m, o = {}) => { const x = new T.Mesh(g, m); x.castShadow = o.cast ?? true; x.receiveShadow = o.recv ?? true; if (o.at) x.position.set(...o.at); if (o.rot) x.rotation.set(...o.rot); if (o.scale) x.scale.setScalar(o.scale); (o.to || scene).add(x); return x; };
  const R = rng(7), rr = (a, b) => a + (b - a) * R();

  // ---- lights: one wide warm light from the side, one cool fill (point 8)
  const key = new T.SpotLight(0xffffff, 1, 0, KEY.angle, .25, 0); key.castShadow = true; key.shadow.mapSize.setScalar(small ? 1024 : 2048);
  key.shadow.camera.near = KEY.near; key.shadow.camera.far = KEY.far; key.shadow.radius = SPEC.lightWidth; key.shadow.normalBias = .012; scene.add(key, key.target);
  const fill = new T.HemisphereLight(0xffffff, 0xffffff, 1); scene.add(fill);
  const lamps = LAMPS.map(p => { const l = new T.SpotLight(0xffffff, 1, 0, .62, .75, 2); l.position.copy(p); l.target.position.set(p.x, 0, p.z); scene.add(l, l.target); return l; });

  // ---- sky
  const sky = new T.Mesh(new T.SphereGeometry(60, 32, 16), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms: U,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `layout(location = 1) out highp vec4 outAmb; uniform vec3 uSkyTop, uSkyHor; varying vec3 vD; void main(){ float y = normalize(vD).y; outAmb = vec4(0.,0.,0.,1.); gl_FragColor = vec4(mix(uSkyHor, uSkyTop, smoothstep(0., .6, y)), 1000.); }`
  })); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  // ---- brick wall (points 1, 9)
  const NS = new T.Vector2(SPEC.normalStrength, SPEC.normalStrength);
  const wallW = 24, wallH = 5.2; for (const t of [bc, bn, ba]) t.repeat.set(wallW / 1.8, wallH / 1.8);
  const brick = std({ map: bc, normalMap: bn, normalScale: NS, roughnessMap: ba, roughness: 1 }, { env: .25, color: 'diffuseColor.rgb *= mix(1., .72, smoothstep(1.1, .1, vW.y)) * mix(1., .8, n3(vW * 1.3));', rough: 'roughnessFactor = mix(roughnessFactor, .55, smoothstep(.9, .15, vW.y) * .6);' });
  add(new T.PlaneGeometry(wallW, wallH), brick, { at: [0, wallH / 2, WALL_Z], cast: false });
  const stone = std({ color: C3(.17, .155, .13), roughness: .9, normalMap: an, normalScale: new T.Vector2(.5, .5) }, { env: .3, color: 'diffuseColor.rgb *= .7 + .6 * n3(vW * 5.);' });
  add(new T.BoxGeometry(wallW, .16, .22), stone, { at: [0, wallH + .06, WALL_Z] });
  add(new T.BoxGeometry(wallW, .10, .09), stone, { at: [0, 3.62, WALL_Z + .03] });

  // ---- pavement and road (points 1, 2, 10)
  add(new T.BoxGeometry(wallW, .16, 1), std({ color: C3(.15, .14, .125), roughness: .9, normalMap: an, normalScale: NS }, {
    env: .35, color: 'vec2 sl = abs(fract(vec2(vW.x / .9, (vW.z + 6.) / .5)) - .5); float jn = smoothstep(.487, .497, max(sl.x, sl.y * .99)); diffuseColor.rgb *= (.75 + .5 * n3(vW * 4.)) * (1. - .6 * jn);' }), { at: [0, .08, PAVE_Z - .5] });
  for (const t of [ac, an]) t.repeat.set(wallW / 2.4, (ROAD_Z[0] - ROAD_Z[1]) / 2.4);
  const PUD = `vec3 pd = texture2D(uPuddle, vec2((vW.x + 12.) / 24., (vW.z - (${ROAD_Z[1].toFixed(2)})) / ${(ROAD_Z[0] - ROAD_Z[1]).toFixed(2)})).rgb;`;
  add(new T.PlaneGeometry(wallW, ROAD_Z[0] - ROAD_Z[1]), std({ map: ac, normalMap: an, normalScale: NS, roughness: 1 }, {
    env: .25, fhead: 'uniform sampler2D uPuddle, uRefl; uniform mat4 uReflMat;',
    color: PUD + 'diffuseColor.rgb *= mix(1., .58, pd.g) * mix(1., .45, pd.r);',
    rough: `roughnessFactor = mix(${SPEC.roughDry.toFixed(2)}, ${SPEC.roughPuddle.toFixed(2)}, pd.r);`,
    normal: 'vec3 bumpN = normal; normal = normalize(mix(normal, normalize(vNormal), pd.r));', noSpec: '(1. - pd.r)',
    out: `{ vec4 q = uReflMat * vec4(vW.x, 0., vW.z, 1.); vec2 ru = q.xy / q.w; vec3 V = normalize(cameraPosition - vW); float cs = clamp(V.y, 0., 1.), fr = .02 + .98 * pow(1. - cs, 5.);
      vec2 rip = vec2(n3(vec3(vW.xz * 9., uT * .7)), n3(vec3(vW.zx * 9. + 7., uT * .7))) - .5; vec2 bumpy = (bumpN - normalize(vNormal)).xy;
      vec3 sharp = texture2D(uRefl, ru + rip * .0035).rgb, smear = .5 * (texture2D(uRefl, ru + bumpy * .05, 3.2).rgb + texture2D(uRefl, ru + bumpy * .09, 4.4).rgb);
      if (uMirror < .5) { ambL *= 1. - pd.r * .8; dirL += sharp * fr * pd.r + smear * fr * .34 * (1. - pd.r) * (.35 + .65 * pd.g); } }` }), { at: [0, ROAD_Y, (ROAD_Z[0] + ROAD_Z[1]) / 2], rot: [-Math.PI / 2, 0, 0], cast: false });

  // ---- windows
  const winTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 320; const g = c.getContext('2d'), q = rng(21);
    const s = g.createLinearGradient(0, 0, 0, 320); s.addColorStop(0, '#ffd08a'); s.addColorStop(.55, '#ffad52'); s.addColorStop(1, '#a8501a'); g.fillStyle = s; g.fillRect(0, 0, 256, 320);
    g.filter = 'blur(3px)'; for (let r = 0; r < 3; r++) { const y = 120 + r * 72; g.fillStyle = 'rgba(70,28,8,.75)'; g.fillRect(0, y, 256, 7); for (let x = 6; x < 250;) { const w = 7 + q() * 20, h = 18 + q() * 36; g.fillStyle = `rgba(${60 + q() * 70 | 0},${26 + q() * 30 | 0},10,.8)`; g.fillRect(x, y - h, w, h); x += w + 2 + q() * 9; } }
    g.fillStyle = 'rgba(255,236,190,.95)'; g.beginPath(); g.arc(70, 46, 19, 0, 7); g.arc(182, 40, 15, 0, 7); g.fill();
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  })();
  const pane = std({ color: C3(.018, .02, .02), roughness: .12, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 1 }, { env: 1.1 });
  const paneDark = std({ color: C3(.014, .016, .018), roughness: .12 }, { env: 1.1 }), frame = std({ color: C3(.045, .036, .026), roughness: .6 }, { env: .5 });
  const windowAt = (x, y, w, h, on) => {
    add(new T.PlaneGeometry(w, h), on ? pane : paneDark, { at: [x, y, WALL_Z + .012], cast: false });
    const b = (bw, bh, bx, by, d = .07, m = frame) => add(new T.BoxGeometry(bw, bh, d), m, { at: [x + bx, y + by, WALL_Z + d / 2] });
    b(w + .12, .07, 0, h / 2 + .02); b(.07, h, -w / 2 - .02, 0); b(.07, h, w / 2 + .02, 0); b(.035, h, 0, 0, .045); b(w, .035, 0, h * .17, .045); b(w + .26, .09, 0, -h / 2 - .045, .16, stone); b(w + .2, .17, 0, h / 2 + .14, .05, stone);
  };
  windowAt(-4.75, 2.15, 1.35, 1.75, 1); windowAt(5.35, 2.15, 1.35, 1.75, 1); windowAt(-7.9, 2.15, 1.35, 1.75, 0); windowAt(8.3, 2.15, 1.35, 1.75, 1);
  for (const [x, on] of [[-4.75, 0], [-1.6, 1], [1.6, 0], [5.35, 1]]) windowAt(x, 4.35, 1.1, .95, on);
  const pipe = add(new T.CylinderGeometry(.045, .045, 5, 10), frame, { at: [-3.45, 2.6, WALL_Z + .08] }); pipe.castShadow = true;

  // ---- neon (points 6, 9, 12)
  const tubeOf = (pts, r, closed, seg = 90) => new T.TubeGeometry(new T.CatmullRomCurve3(pts, closed, 'centripetal', .5), seg, r, 9, closed);
  const soften = (p, r = .07) => {                               // round the corners of a hand-drawn stroke
    const o = [], n = p.length; p.forEach((q, i) => { if (i === 0 || i === n - 1) { o.push(V3(q[0], q[1], 0)); return; }
      const A = V3(...p[i - 1], 0), B = V3(...q, 0), D = V3(...p[i + 1], 0), a = B.clone().lerp(A, Math.min(.45, r / B.distanceTo(A))), d = B.clone().lerp(D, Math.min(.45, r / B.distanceTo(D)));
      for (const t of [0, .25, .5, .75, 1]) o.push(a.clone().multiplyScalar((1 - t) ** 2).addScaledVector(B, 2 * t * (1 - t)).addScaledVector(d, t * t)); }); return o;
  };
  const oval = (w, h, n = 26) => Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); return V3(Math.sign(c) * Math.abs(c) ** .8 * w / 2, h / 2 + Math.sign(s) * Math.abs(s) ** .8 * h / 2, 0); });
  const signs = [];
  function sign(col, strokes, x, y, s, r, lights, board) {
    const tube = std({ color: C3(.34, .33, .30), roughness: .18, emissive: col, emissiveIntensity: SPEC.neon }, { env: .6 }), g = new T.Group(); g.position.set(x, y, WALL_Z + .15); scene.add(g);
    const back = board && std({ color: C3(.30, .20, .055), roughness: .55, metalness: .35 }, { env: .5 });
    for (const k of strokes) {
      const pts = (k.oval ? oval(...k.oval) : soften(k.p, k.r)).map(p => V3((p.x + (k.x || 0)) * s, p.y * s, 0));
      add(tubeOf(pts, r, !!k.oval), tube, { to: g, recv: false });
      if (board) { const b = add(tubeOf(pts, r * 3.1, !!k.oval), back, { to: g, at: [0, 0, -.085] }); b.scale.z = .28; }
      if (!k.oval) for (const e of [pts[0], pts[pts.length - 1]]) add(new T.SphereGeometry(r * 1.25, 10, 8), frame, { to: g, at: [e.x, e.y, 0] });
    }
    const L = lights.map(([lx, ly, lz, i]) => { const l = new T.PointLight(col, i, 9, 2); l.position.set(x + lx, y + ly, WALL_Z + lz); l.userData.i = i; scene.add(l); return l; });
    signs.push({ tube, L, x, y, col, flick: 1 }); return signs[signs.length - 1];
  }
  const RED = C3(1, .022, .070), AMBER = C3(1, .36, .045), BLUE = C3(.02, .115, 1);
  const four = [[.60, 0], [.60, 1], [0, .30], [.80, .30]];
  sign(RED, [{ p: four, x: -1.42 }, { oval: [.70, 1], x: 0 }, { p: four, x: .62 }], 0, 1.62, 1.12, .030, [[-.78, .55, .50, 2.0], [.78, .55, .50, 2.0], [0, .35, 1.5, 4.6]], true);
  const A = { N: [[[0, 0], [0, 1], [.55, 0], [.55, 1]]], O: 0, T: [[[0, 1], [.6, 1]], [[.3, 1], [.3, 0]]], F: [[[.5, 1], [0, 1], [0, 0]], [[0, .52], [.4, .52]]], U: [[[0, 1], [0, .0], [.55, .0], [.55, 1]]], D: [[[0, 0], [0, 1], [.34, 1], [.58, .72], [.58, .28], [.34, 0], [0, 0]]] };
  { const st = []; let x = 0; for (const ch of 'NOT FOUND') { if (ch === ' ') { x += .5; continue; } if (ch === 'O') { st.push({ oval: [.58, 1, 18], x: x + .29 }); x += .84; continue; } for (const p of A[ch]) st.push({ p, x, r: ch === 'U' ? .24 : .05 }); x += .84; } for (const k of st) k.x -= x / 2 - .13;
    sign(AMBER, st, 0, 1.16, .245, .0125, [[0, .12, .36, .78], [0, 0, 1.3, 1.5]]); }
  sign(BLUE, [{ p: [[1.0, .62], [.62, .30], [.1, .22], [-.25, .48], [.1, .74], [.62, .66], [1.0, .34], [.92, .48], [1.0, .62]], r: .12 }, { oval: [.07, .07, 10], x: .06 }], 2.55, 2.28, .74, .0165, [[.3, .36, .34, .75], [.3, .2, 1.3, 2.2]]);

  // ---- street lamps (point 5)
  const iron = std({ color: C3(.022, .024, .024), roughness: .5, metalness: .4 }, { env: .7 });
  const bulb = std({ color: C3(.5, .45, .35), roughness: .4, emissive: C3(1, .58, .22), emissiveIntensity: 8 }, { env: .3 });
  for (const p of LAMPS) {
    add(new T.CylinderGeometry(.035, .055, 2.75, 12), iron, { at: [p.x, 1.53, PAVE_Z - .14] }); add(new T.CylinderGeometry(.085, .11, .35, 12), iron, { at: [p.x, .32, PAVE_Z - .14] });
    add(tubeOf([V3(p.x, 2.82, PAVE_Z - .14), V3(p.x, 3.04, PAVE_Z - .06), V3(p.x, 3.10, PAVE_Z + .28), V3(p.x, 2.92, p.z)], .022, false, 30), iron);
    add(new T.ConeGeometry(.24, .17, 24, 1, true), std({ color: C3(.022, .024, .024), roughness: .5, side: T.DoubleSide }, { env: .5 }), { at: [p.x, 2.82, p.z] });
    add(new T.SphereGeometry(.075, 16, 12), bulb, { at: [p.x, 2.72, p.z], cast: false });
  }

  // ---- bank: stones, soil, grass, reeds, ivy, an overhanging branch
  const merge = list => { const g = new T.BufferGeometry(), P = [], N = [], C = [], I = []; let b = 0; for (const { g: q, c } of list) { const p = q.attributes.position, n = q.attributes.normal; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(...c(p.getX(i), p.getY(i), p.getZ(i), n.getY(i))); } const ix = q.index.array; for (const i of ix) I.push(i + b); b += p.count; } g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); return g; };
  { const L = []; for (let x = -9.5; x < 9.5;) {
      const w = rr(.26, .58), g = new T.BoxGeometry(1, 1, 1, 7, 6, 6), p = g.attributes.position, sd = rr(0, 99), q = V3(0, 0, 0), tone = rr(.75, 1.25);
      for (let i = 0; i < p.count; i++) { q.fromBufferAttribute(p, i); const s = V3(q.x, q.y, q.z).normalize().multiplyScalar(.62); q.lerp(s, .42); const n = .05 * Math.sin(q.x * 7 + sd) * Math.cos(q.y * 6 + sd * 2) + .04 * Math.sin(q.z * 9 + sd * 3 + q.x * 4); q.multiplyScalar(1 + n); p.setXYZ(i, q.x * w * 1.02, q.y * .46, q.z * .44); }
      g.computeVertexNormals(); g.rotateY(rr(-.14, .14)); g.rotateX(rr(-.06, .06)); g.translate(x + w / 2, -.145 + rr(-.035, .03), -.17 + rr(-.04, .05)); L.push({ g, c: (X, Y, Z, ny) => { const m = clamp((ny - .35) * 1.6 + .5 * Math.sin(X * 9 + Z * 7)) * .75; return [lerp(.135, .060, m) * tone, lerp(.120, .095, m) * tone, lerp(.095, .024, m) * tone]; } }); x += w * .98; }
    add(merge(L), std({ vertexColors: true, roughness: .85 }, { wet: .075, env: .5, color: 'float st = fb(vW * 11.); diffuseColor.rgb *= .35 + 1.3 * st; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.15, .15, .11), smoothstep(.60, .70, fb(vW * 6. + 4.)) * .5);', normal: 'normal = bump(normal, -vViewPosition, fb(vW * 26.) * .020);' })); }
  add(new T.BoxGeometry(wallW, .62, .12), std({ color: C3(.022, .018, .012), roughness: 1 }, { env: .1 }), { at: [0, -.30, -.17], cast: false });
  add(new T.PlaneGeometry(wallW, .5, 60, 2), std({ color: C3(.060, .045, .028), roughness: .95 }, { env: .2, color: 'diffuseColor.rgb *= .6 + .8 * n3(vW * 30.);' }), { at: [0, .046, -.36], rot: [-Math.PI / 2, 0, 0], cast: false });

  const blade = (w, h, bend, n = 5) => { const P = [], N = [], I = []; for (let i = 0; i <= n; i++) { const t = i / n, ww = w * (1 - t * t) + .0006; P.push(-ww, h * t, bend * t * t, 0, h * t, bend * t * t + w * .35 * (1 - t), ww, h * t, bend * t * t); N.push(-.5, .2, .85, 0, .2, 1, .5, .2, .85); if (i < n) { const a = i * 3; I.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setIndex(I); return g; };
  const M4 = new T.Matrix4(), Q4 = new T.Quaternion(), EU = new T.Euler();
  const scatter = (g, m, n, fn, o = {}) => { const x = new T.InstancedMesh(g, m, n), c = new T.Color(); for (let i = 0; i < n; i++) { const d = fn(i); EU.set(...d.r); M4.compose(V3(...d.p), Q4.setFromEuler(EU), V3(...[].concat(d.s, d.s, d.s).slice(0, 3))); x.setMatrixAt(i, M4); x.setColorAt(i, c.setRGB(...d.c)); } x.castShadow = o.cast ?? true; x.receiveShadow = true; x.frustumCulled = false; (o.to || scene).add(x); return x; };
  const WIND = k => `{ float a = uT * 1.1 + wP.x * 1.7 + wP.z; float up = max(wP.y, 0.); wP.x += (sin(a) + .5 * sin(a * 2.3)) * ${k} * up * up; wP.z += cos(a * .8) * ${k} * .6 * up * up; }`;
  const leafy = (o = {}) => std({ side: T.DoubleSide, roughness: o.rough ?? .55 }, { env: .45, sway: WIND(o.wind ?? '.012'), color: o.color, out: 'dirL += diffuseColor.rgb * uKeyCol * .10 * uDay;' });
  scatter(blade(.0045, 1, .28), leafy({ rough: .7 }), small ? 700 : 1500, () => { const x = rr(-9, 9), h = rr(.05, .15) * (Math.abs(x) > 2.4 ? 1.5 : 1); return { p: [x, .03, rr(-.47, -.2)], r: [rr(-.3, .3), rr(0, 6.3), rr(-.3, .3)], s: [1, h, h], c: [rr(.05, .13), rr(.11, .20), rr(.015, .035)] }; });
  const reedAt = (cx, cz, n, lo, hi, w) => scatter(blade(.011, 1, .22, 8), leafy({ wind: '.010' }), n, () => { const a = rr(0, 6.3), d = Math.sqrt(R()) * w, h = rr(lo, hi); return { p: [cx + Math.cos(a) * d, -.25, cz + Math.sin(a) * d * .5], r: [rr(-.10, .10), rr(0, 6.3), rr(-.12, .12)], s: [1, h, h * rr(.5, 1.6)], c: [rr(.045, .12), rr(.09, .17), rr(.015, .035)] }; });
  reedAt(-3.15, .55, 90, .9, 1.9, .55); reedAt(3.55, .45, 80, .9, 1.75, .5); reedAt(-2.45, 1.5, 34, .5, 1.1, .25); reedAt(2.75, 1.9, 40, .5, 1.25, .28);
  const headG = new T.CapsuleGeometry(.019, .13, 4, 10), stemG = new T.CylinderGeometry(.004, .006, 1, 6); stemG.translate(0, .5, 0);
  const cat = std({ color: C3(.14, .07, .032), roughness: .95 }, { env: .3, sway: WIND('.010') }), stalk = std({ color: C3(.07, .10, .03), roughness: .7 }, { env: .3, sway: WIND('.010') });
  for (const [x, z, h] of [[-3.0, .7, 1.55], [-3.35, .45, 1.8], [-2.75, .4, 1.35], [3.35, .6, 1.5], [3.75, .35, 1.72], [3.1, .35, 1.28]]) { const s = add(stemG, stalk, { at: [x, -.2, z] }); s.scale.y = h + .2; add(headG, cat, { at: [x, h, z] }); }
  const leafG = (() => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, -.42, .30, .05, -.34, .72, .0, 0, 1, -.06, .34, .72, .0, .42, .30, .05, 0, .5, .09], 3)); g.setIndex([0, 6, 1, 1, 6, 2, 2, 6, 3, 3, 6, 4, 4, 6, 5, 5, 6, 0].reverse()); g.computeVertexNormals(); return g; })();
  const ivyC = () => [rr(.02, .075), rr(.055, .13), rr(.010, .028)];
  scatter(leafG, leafy({ wind: '.0012' }), small ? 900 : 2200, i => { const L = i % 2, x = L ? -6.35 + (R() ** 1.3) * 1.15 * (R() < .5 ? -2.6 : 1) : 7.0 + (R() ** 1.3) * 1.1 * (R() < .5 ? 2.6 : -1), y = .2 + 4.9 * R() ** .8, k = .5 + .5 * Math.sin(x * 5 + y * 2.3); return { p: [x + Math.sin(y * 2) * .15, y, WALL_Z + .02 + rr(0, .06) + k * .03], r: [rr(-.5, .2), rr(-.5, .5), rr(2.4, 3.9)], s: rr(.05, .12), c: ivyC() }; });
  scatter(leafG, leafy({ wind: '.0010' }), small ? 300 : 620, i => { const L = i % 2 ? -1 : 1, t = R() ** .7, x = L * lerp(6.2, 2.0, t) + rr(-.3, .3); return { p: [x, 3.10 + .25 * Math.sin(x * 2.2) - .16 * t - rr(0, .42), -1.6 + rr(-.5, .5)], r: [rr(-.8, .8), rr(-.8, .8), rr(2.2, 4.1)], s: rr(.07, .15), c: ivyC() }; });
  for (const L of [-1, 1]) add(tubeOf([V3(L * 6.4, 3.4, -1.6), V3(L * 4.4, 3.32, -1.5), V3(L * 3.0, 3.05, -1.65), V3(L * 2.1, 2.98, -1.55)], .018, false, 40), std({ color: C3(.05, .035, .022), roughness: .9 }, { env: .2 }));

  scatter(leafG, leafy({ wind: '.0002' }), small ? 900 : 2400, () => { const x = rr(-10, 10), y = 5.1 + R() ** 1.15 * (4.2 + 1.0 * Math.sin(x * .9) + .8 * Math.sin(x * 2.3 + 1.)); return { p: [x, y, -7 + rr(-.6, .6)], r: [rr(-.7, .7), rr(-.7, .7), rr(0, 6.3)], s: rr(.16, .40), c: ivyC() }; }, { cast: false });

  // ---- pond floor
  add(new T.PlaneGeometry(20, 7.4, 60, 30), std({ color: C3(.070, .060, .032), roughness: .9 }, { env: 0, color: 'float pb = n3(vW * 7.) * .6 + n3(vW * 21.) * .45; diffuseColor.rgb *= .45 + 1.1 * pb; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.045, .052, .016), smoothstep(.45, .75, n3(vW * 2.4)));' }), { at: [0, -.72, 3.5], rot: [-Math.PI / 2, 0, 0], cast: false });

  // ---- lily pads
  const padGeo = (r, seed) => { const q = rng(seed), P = [], N = [], C = [], I = [], S = 44, K = 7, notch = .22, ph = q() * 6.3; const rim = a => r * (1 + .025 * Math.sin(a * 5 + ph) + .018 * Math.sin(a * 9 + ph * 2));
    for (let k = 0; k <= K + 1; k++) for (let i = 0; i <= S; i++) { const a = notch / 2 + (2 * Math.PI - notch) * i / S, skirt = k > K, t = skirt ? 1 : k / K, e = rim(a) * t, lift = .018 * ease(.78, 1, t) * (1 + .8 * Math.sin(a * 3 + ph)), y = skirt ? -.05 : .0115 + lift * r * 3 - .0022 * Math.sin(Math.PI * t); P.push(Math.cos(a) * e, y, Math.sin(a) * e); N.push(0, 1, 0); C.push(t, i / S, skirt ? 1 : 0); }
    for (let k = 0; k <= K; k++) for (let i = 0; i < S; i++) { const a = k * (S + 1) + i; I.push(a, a + 1, a + S + 1, a + 1, a + S + 2, a + S + 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
  const padMat = std({ vertexColors: true, roughness: .42, side: T.DoubleSide }, { env: .38, keepColor: true,
    color: `float pr = vColor.r, pa = vColor.g; float vein = pow(abs(cos(pa * 3.14159 * 15.)), 26.) * (1. - pr * .35) * smoothstep(.04, .2, pr); vec3 pc = mix(vec3(.045, .115, .022), vec3(.085, .165, .030), n3(vW * 9.)); pc = mix(pc, vec3(.17, .25, .07), vein * .55); pc = mix(pc, vec3(.17, .085, .03), smoothstep(.90, 1., pr) * .75); pc = mix(pc, vec3(.20, .16, .04), smoothstep(.66, .8, n3(vW * 4. + 3.)) * .5); if (vColor.b > .5) pc = vec3(.03, .028, .014); diffuseColor.rgb = pc;`,
    normal: 'normal = normalize(normal + (vec3(n3(vW * 55.), n3(vW * 55. + 9.), n3(vW * 55. + 21.)) - .5) * .18);' });
  const PADS = [[-1.55, 1.05, .24], [-1.12, .72, .17], [-1.95, 1.52, .20], [-1.35, 1.72, .15], [-2.35, 1.02, .22], [-.72, .46, .14], [.55, .42, .13], [2.35, .52, .22], [2.0, 1.72, .23], [1.58, 2.05, .15], [2.5, 1.32, .18], [-1.75, 2.2, .24], [-2.5, 1.9, .2], [2.45, 2.35, .25], [-2.9, 1.3, .2], [-.05, .30, .10]];
  const pads = PADS.map(([x, z, r], i) => { const m = add(padGeo(r, 50 + i), padMat, { at: [x, 0, z], rot: [0, i * 2.1, 0] }); m.userData = { x, z, i }; return m; });

  // ---- frog on its pad (point 22)
  const frogPad = new T.Group(), frog = new T.Group(); scene.add(frogPad); const bigPad = add(padGeo(.36, 99), padMat, { to: frogPad, rot: [0, 2.5, 0] });
  const FS = .262, throat = { value: 0 }, blink = { value: 0 };
  add(model('frog'), std({ vertexColors: true, roughness: SPEC.frogRoughness }, { env: .62, uniforms: { uThroat: throat }, vhead: 'attribute float aX; uniform float uThroat; varying float vTh;\n', vert: 'vTh = aX; transformed += normal * aX * uThroat * .075;', fhead: 'varying float vTh;',
    color: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .55, .26), vTh * .35);', normal: 'normal = normalize(normal + (vec3(n3(vL * 60.), n3(vL * 60. + 9.), n3(vL * 60. + 21.)) - .5) * .34);' }), { to: frog });
  const eyeMat = (dir, kind) => std({ roughness: .04 }, { env: 1.6, uniforms: { uBlink: blink }, fhead: 'uniform float uBlink;', color: kind === 'frog'
    ? `vec3 e = normalize(vL), f = normalize(vec3(${dir})); vec3 rt = normalize(cross(vec3(0.,1.,0.), f)), up = cross(f, rt); float ex = dot(e, rt), ey = dot(e, up), ef = dot(e, f); float ir = length(vec2(ex, ey)); vec3 ec = mix(vec3(.55, .33, .03), vec3(.80, .58, .10), n3(e * 16.)); ec = mix(ec, vec3(.10, .05, .01), smoothstep(.52, .74, ir)); ec = mix(ec, vec3(.002), 1. - smoothstep(.9, 1.1, length(vec2(ex / .44, ey / .20)))); if (ef < .1) ec = vec3(.05, .07, .02); ec = mix(ec, vec3(.07, .12, .03), smoothstep(.0, .06, e.y - 1.05 + 2.1 * uBlink)); diffuseColor.rgb = ec;`
    : 'diffuseColor.rgb = vec3(.004);' });
  for (const s of [-1, 1]) add(new T.SphereGeometry(1, 28, 20), eyeMat(`${(.80 * s).toFixed(2)}, .16, .58`, 'frog'), { to: frog, at: [.248 * s, .918, .392], scale: .104, cast: false });
  frog.scale.setScalar(FS); scene.add(frog);

  // ---- the one pink lotus (point 13); it closes at night, as real ones do
  const lotusAt = V3(-.74, .105, 1.42), lg = model('lotus', 1), lc = model('lotus_closed', 1); lg.setAttribute('pos2', lc.attributes.position); lg.setAttribute('nor2', lc.attributes.normal);
  const open = { value: 1 }, lotus = add(lg, std({ vertexColors: true, roughness: .55, side: T.DoubleSide }, { env: .5, keepColor: true, uniforms: { uOpen: open }, vhead: 'attribute vec3 pos2, nor2; attribute float aX; uniform float uOpen; varying float vPod;\n', vert: 'vPod = aX; transformed = mix(pos2, transformed, uOpen);', fhead: 'varying float vPod; uniform float uOpen;',
    color: `float u = vColor.r; vec3 pet = mix(vec3(.50, .30, .29), vec3(.47, .060, .135), smoothstep(.15, 1., u)); pet *= .86 + .2 * vColor.g; pet = mix(pet, vec3(.62, .55, .22), (1. - smoothstep(0., .16, u)) * .8); diffuseColor.rgb = vPod > .5 ? mix(vec3(.62, .40, .05), vec3(.80, .62, .12), u) : pet * mix(.42, .86, uOpen);`,
    out: 'dirL += diffuseColor.rgb * uKeyCol * (.19 * uDay);' }), { at: lotusAt.toArray() });
  add(new T.CylinderGeometry(.007, .009, .7, 8), stalk, { at: [lotusAt.x, lotusAt.y - .345, lotusAt.z] });

  // ---- turtle on a half-sunk log (point 24)
  const logG = new T.Group(); logG.position.set(1.62, -.012, .98); logG.rotation.set(0, .16, -.045); scene.add(logG);
  add(model('log'), std({ vertexColors: true, roughness: .92 }, { wet: .055, env: .35, color: 'diffuseColor.rgb *= .45 + 1.1 * fb(vL * vec3(16., 46., 46.));', normal: 'normal = bump(normal, -vViewPosition, fb(vL * vec3(12., 44., 44.)) * .018);' }), { to: logG });
  const turtle = new T.Group(); turtle.position.set(-.16, .102, .085); turtle.rotation.set(-.14, -1.30, -.27, 'YXZ'); turtle.scale.setScalar(.43); logG.add(turtle);
  add(model('turtle'), std({ vertexColors: true, roughness: .95 }, { wet: .105, env: .55, vhead: 'attribute float aX; varying float vSh;\n', vert: 'vSh = aX;', fhead: 'varying float vSh;', rough: 'roughnessFactor = mix(.55, .95, vSh);', color: 'diffuseColor.rgb *= .82 + .36 * n3(vL * 40.);' }), { to: turtle });
  for (const s of [-1, 1]) add(new T.SphereGeometry(.014, 12, 10), eyeMat('', 'x'), { to: turtle, at: [.052 * s, .262, .785], cast: false });

  // ---- duck (point 23)
  const duck = new T.Group(); duck.scale.setScalar(.37); scene.add(duck);
  add(model('duck'), std({ vertexColors: true, roughness: .92 }, { env: .22, wet: .012, vhead: 'attribute float aX; varying float vB;\n', vert: 'vB = aX;', fhead: 'varying float vB;', rough: 'roughnessFactor = mix(.92, .42, vB);', color: 'diffuseColor.rgb *= vec3(1.06, .97, .80) * (.72 + .56 * fb(vec3(vL.xy * 34., vL.z * 15.)));', normal: 'normal = normalize(normal + (vec3(n3(vL * vec3(70., 70., 26.)), n3(vL * vec3(70., 70., 26.) + 9.), 0.) - .5) * .30 * (1. - vB));' }), { to: duck });
  for (const s of [-1, 1]) add(new T.SphereGeometry(.0135, 12, 10), eyeMat('', 'x'), { to: duck, at: [.0815 * s, .668, .470], cast: false });

  // ---- fish (points 14 to 18)
  const NF = SPEC.fishCount, fg = model('fish', 1), swim = new T.InstancedBufferAttribute(new Float32Array(NF * 4), 4), look = new T.InstancedBufferAttribute(new Float32Array(NF * 2), 2); fg.setAttribute('aSwim', swim); fg.setAttribute('aLook', look); swim.setUsage(T.DynamicDrawUsage); look.setUsage(T.DynamicDrawUsage);
  const fishMesh = new T.InstancedMesh(fg, std({ vertexColors: true, roughness: .34, side: T.DoubleSide }, { env: .22, keepColor: true, vhead: 'attribute vec4 aSwim; attribute vec2 aLook; attribute float aX; varying float vFin; varying vec2 vLook;\n',
    vert: 'vFin = aX; vLook = aLook; { float s = .5 - position.z; transformed.x += aSwim.y * .17 * s * s * sin(5.2 * s - aSwim.x) + aSwim.z * .34 * (s - .25) * (s - .25) * step(.25, s) + aSwim.z * .10 * (s - .25) * (s - .25) * step(s, .25); if (aX > .5 && abs(position.x) > .05) transformed.y += .02 * sin(aSwim.x * .8 + position.x * 9.); }', fhead: 'varying float vFin; varying vec2 vLook;',
    color: `float up = vColor.r, row = vL.z * 62., col = atan(vL.y, abs(vL.x) + 1e-4) * 11.; float sc = .5 + .5 * sin(row + step(.5, fract(col * .5)) * 3.14) * cos(col * 3.14);
      vec3 backC = mix(vec3(.022, .026, .012), vec3(.045, .030, .010), vLook.y), sideC = mix(vec3(.17, .125, .035), vec3(.24, .12, .030), vLook.y), bellyC = vec3(.62, .57, .42);
      vec3 fc = mix(bellyC, sideC, smoothstep(.18, .46, up)); fc = mix(fc, backC, smoothstep(.52, .80, up)); fc *= .72 + .5 * sc * (1. - vFin); fc = mix(fc, vec3(.085, .055, .018) * (.7 + .5 * sin(vColor.b * 30.)), vFin);
      float eye = length(vec2(vL.z - .405, vL.y - .014)); fc = mix(fc, vec3(.45, .34, .08), 1. - smoothstep(.013, .016, eye)); fc = mix(fc, vec3(.004), 1. - smoothstep(.007, .009, eye));
      float flank = smoothstep(.20, .42, up) * (1. - smoothstep(.62, .84, up)) * (1. - vFin); fc = mix(fc, vec3(.90, .92, .88), flank * vLook.x); diffuseColor.rgb = fc;`,
    rough: 'roughnessFactor = mix(roughnessFactor, .12, vLook.x);', out: 'dirL += vec3(.80, .86, .82) * flank * vLook.x * sc * (uKeyCol * .16 + ambL);' }), NF);
  fishMesh.castShadow = true; fishMesh.receiveShadow = true; fishMesh.frustumCulled = false; scene.add(fishMesh);

  // ---- dragonfly (point 20)
  const fly = new T.Group(); scene.add(fly); const DS = .165;
  const flyBody = add(model('dragonfly'), std({ vertexColors: true, roughness: .32 }, { env: .9 }), { to: fly, scale: DS });

  // -------------------------------------------------------------------------
  // See-through things: wings, flies, fireflies. They test depth themselves.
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

  // point 19: tiny flies, bright only when a sunbeam comes from behind them. point 21: they never give off light.
  const pts = (n, fn) => { const g = new T.BufferGeometry(), a = new Float32Array(n * 4), q = rng(n * 13); for (let i = 0; i < n; i++) a.set(fn(q), i * 4); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('s', new T.BufferAttribute(a, 4)); return g; };
  const swarm = { value: V3(0, 0, 0) };
  const flies = new T.Points(pts(SPEC.flies, q => [q() * 99, q() * 99, q() * 99, .7 + q() * .6]), overlay(`attribute vec4 s; uniform float uT, uPx; uniform vec3 uSwarm; varying float vZ, vLit, vH;` + SUN + `
      float w(float t, float k){ return sin(t * 1.7 + k) * .5 + sin(t * 3.9 + k * 2.3) * .28 + sin(t * 8.3 + k * 5.1) * .11 + sin(t * 17. + k * 7.7) * .035; }
      void main(){ vec3 p = uSwarm + vec3(w(uT * .9, s.x) * .55, w(uT, s.y) * .33, w(uT * .8, s.z) * .42); vec3 V = normalize(p - cameraPosition); vLit = keySeen(p) * (.02 + 6.5 * hg(-dot(V, uKeyDir), .62)); vH = p.y;
        vec4 m = viewMatrix * vec4(p, 1.); vZ = -m.z; gl_Position = projectionMatrix * m; gl_PointSize = max(2., .0095 * s.w * uPx / vZ); }`,
    SEEN + `uniform vec3 uKeyCol; uniform float uDay, uWhite; varying float vLit, vH; void main(){ if (hidden()) discard; vec2 q = gl_PointCoord * 2. - 1.; float d = dot(q, q); if (d > 1.) discard; float near = uMirror > .5 ? .35 * smoothstep(.45, .05, vH) : 1.; gl_FragColor = vec4(min(vec3(.012, .010, .006) + uKeyCol * vLit, vec3(.94 * uWhite)), (1. - d * .5) * mix(.55, .95, clamp(vLit * 3., 0., 1.)) * uDay * near); }`, { uSwarm: swarm }));
  flies.frustumCulled = false; glass.add(flies);
  const fireflies = new T.Points(pts(18, q => [lerp(-3.2, 3.2, q()), lerp(.12, 1.15, q()), lerp(-.3, 1.5, q()), q() * 50]), overlay(`attribute vec4 s; uniform float uT, uPx; varying float vZ, vB; void main(){ float t = uT * .35 + s.w; vec3 p = s.xyz + vec3(sin(t) * .35 + sin(t * 2.3) * .1, sin(t * 1.4 + 1.) * .16, cos(t * .8) * .25); p.y = max(p.y, .05); float b = fract(uT * .17 + s.w * .37); vB = smoothstep(0., .08, b) * (1. - smoothstep(.12, .34, b)); vec4 m = viewMatrix * vec4(p, 1.); vZ = -m.z; gl_Position = projectionMatrix * m; gl_PointSize = max(2., .040 * uPx / vZ); }`,
    SEEN + `uniform float uDay; varying float vB; void main(){ if (hidden()) discard; float d = length(gl_PointCoord * 2. - 1.); float c = smoothstep(.30, .08, d) * 3.4 + pow(max(0., 1. - d), 3.) * .35; gl_FragColor = vec4(vec3(1., .62, .13) * c * vB * (1. - uDay), 1.); }`, {}, T.AdditiveBlending));
  fireflies.frustumCulled = false; glass.add(fireflies);

  // -------------------------------------------------------------------------
  // Water (points 10, 14, 15, 18, 23, 25)
  // -------------------------------------------------------------------------
  const RINGS = 14, rings = Array.from({ length: RINGS }, () => new T.Vector4(0, 0, -99, 0)); let ringI = 0;
  const ring = (x, z, a) => { rings[ringI].set(x, z, now, a); ringI = (ringI + 1) % RINGS; };
  const srcs = Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, 1));
  const W = { ...U, ...G, uRing: { value: rings }, uSrc: { value: srcs }, uDuck: { value: new T.Vector4(0, 0, 1, 0) }, uDuckV: { value: 0 }, uDeep: { value: C3(0, 0, 0) }, uProj: { value: new T.Vector2(1, 1) }, uCalm: { value: 1 }, uFly: { value: V3(0, 9, 0) }, uFlyD: { value: new T.Vector3(0, 0, 0) } };
  const water = new T.Mesh(new T.PlaneGeometry(20, 7).rotateX(-Math.PI / 2).translate(0, 0, 3.45), new T.ShaderMaterial({ uniforms: W, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec3 vP; varying float vZ; void main(){ vP = (modelMatrix * vec4(position, 1.)).xyz; vec4 m = viewMatrix * vec4(vP, 1.); vZ = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: SUN + `
      uniform sampler2D uScene, uRefl; uniform mat4 uReflMat; uniform vec2 uRes, uProj; uniform float uT, uDuckV, uCalm; uniform vec4 uRing[${RINGS}], uSrc[4], uDuck; uniform vec3 uDeep, uSkyTop, uSkyHor, uFly, uFlyD; varying vec3 vP; varying float vZ;
      vec2 slope(vec2 p){
        vec2 g = vec2(0.); float t = uT;
        g += vec2(.8, .6) * cos(dot(p, vec2(.8, .6)) * 9. - t * 1.5 + sin(p.y * 2.1)) * .0085; g += vec2(-.5, .87) * cos(dot(p, vec2(-.5, .87)) * 14. - t * 2.1 + sin(p.x * 3.)) * .0075;
        g += vec2(.97, -.24) * cos(dot(p, vec2(.97, -.24)) * 23. - t * 2.7 + sin(p.y * 5.)) * .0060; g += vec2(.2, .98) * cos(dot(p, vec2(.2, .98)) * 37. + t * 3.3) * .0040; g *= uCalm * (.65 + .35 * sin(p.x * .9 + p.y * .7 + t * .2));
        for (int i = 0; i < ${RINGS}; i++) { vec4 r = uRing[i]; float age = t - r.z; if (age < 0. || age > 4. || r.w <= 0.) continue; vec2 d = p - r.xy; float l = length(d) + 1e-4, front = age * .34, e = (l - front) / .085;
          g += d / l * cos((l - front) * 78.) * exp(-e * e) * r.w * (1. - smoothstep(.12, ${SPEC.ringReach.toFixed(2)}, l)); }                      // rings are gone within a metre
        for (int i = 0; i < 4; i++) { vec4 s = uSrc[i]; vec2 d = p - s.xy; float l = length(d) + 1e-4; g += d / l * cos((l - s.w) * 62. - t * 4.6) * s.z * exp(-max(l - s.w, 0.) / .16) * step(s.w * .8, l); }
        vec2 f = uDuck.zw, d = p - uDuck.xy; float back = -dot(d, f), side = d.x * f.y - d.y * f.x, arm = abs(side) - max(back, 0.) * ${Math.tan(SPEC.wakeAngle / 2 * Math.PI / 180).toFixed(5)} - .035;   // a 40 degree V
        float w = .028 + back * .045, fade = smoothstep(-.02, .12, back) * exp(-back / 1.6) * uDuckV; vec2 out_ = vec2(f.y, -f.x) * sign(side);
        g += out_ * cos(arm / w * 2.2) * exp(-arm * arm / (w * w)) * .20 * fade; g += -f * cos(back * 58. - t * 3.) * .030 * fade * smoothstep(.02, -.05, arm);
        return g; }
      void main(){
        vec2 uv = gl_FragCoord.xy / uRes; float behind = texture2D(uScene, uv).a; if (behind < vZ - .004) discard;
        vec3 V = normalize(cameraPosition - vP); vec2 g = slope(vP.xz); vec3 N = normalize(vec3(-g.x, 1., -g.y)); float cs = max(dot(N, V), .02);
        // how deep is whatever lies under this pixel?
        vec3 ray = -V; float flatD = max((behind - vZ) / vZ * length(vP - cameraPosition) * -ray.y, 0.) / ${SPEC.apparentDepth.toFixed(3)};
        vec3 nv = (viewMatrix * vec4(N.x, 0., N.z, 0.)).xyz; vec2 off = nv.xy * min(flatD, .6) * .95 / vZ * uProj * .5; vec2 ru = clamp(uv + off, vec2(.002), vec2(.998));
        vec4 under = texture2D(uScene, ru); if (under.a < vZ) { under = texture2D(uScene, uv); }
        float deep = max((under.a - vZ) / vZ * length(vP - cameraPosition) * -ray.y, 0.) / ${SPEC.apparentDepth.toFixed(3)};
        float path = deep * (1. + 1. / sqrt(1. - (1. - cs * cs) / 1.77)); vec3 T = exp(-vec3(1.55, .92, 1.85) * path);                             // red goes first: deeper is greener and fainter
        float sun = keySeen(vP); vec3 body = under.rgb * T + uDeep * (.45 + .9 * sun) * (1. - T);
        vec4 q = uReflMat * vec4(vP, 1.); vec2 mu = q.xy / q.w + N.xz * vec2(.16, .30) * clamp(1.5 / vZ + .35, 0., 1.); float lod = clamp(4.9 - vZ * 1.45, 0., 3.) * mix(.22, 1., uDay); mu = clamp(mu, vec2(.002), vec2(.998)); vec3 mir = texture2D(uRefl, mu, lod).rgb; if (lod > .3) { vec2 o = vec2(.0052, .0088) * lod; mir = mir * .28 + .18 * (texture2D(uRefl, mu + o, lod).rgb + texture2D(uRefl, mu - o, lod).rgb + texture2D(uRefl, mu + o * vec2(1., -1.), lod).rgb + texture2D(uRefl, mu - o * vec2(1., -1.), lod).rgb); }
        float F = .02 + .98 * pow(1. - cs, 5.); vec3 H = normalize(V - uKeyDir); float nh = max(dot(N, H), 0.), a2 = .0009, k = nh * nh * (a2 - 1.) + 1.; float glint = a2 / (3.1416 * k * k);
        vec3 c = mix(body, mir, F) + min(uKeyCol * sun * glint * F * .22, vec3(3.));
        float line = exp(-flatD / .010) * step(behind, vZ + .5) + .35 * exp(-flatD / .045) * step(behind, vZ + .5); c *= 1. - .78 * clamp(line, 0., 1.);                 // the dark line where something meets the water
        if (uFlyD.z > .01) { vec3 rr = reflect(-V, normalize(vec3(N.x * .6, N.y, N.z * .6))); vec3 sg = vec3(uFlyD.x, 0., uFlyD.y) * -.155, ca = cross(uFly - sg * .35 - vP, rr), cb = cross(sg, rr); float m = length(ca + cb * clamp(-dot(ca, cb) / max(dot(cb, cb), 1e-5), 0., 1.)); float w = length(cross(uFly + vec3(uFlyD.x, 0., uFlyD.y) * .02 - vP, rr)); c *= 1. - uFlyD.z * (.85 * smoothstep(.018, .004, m) + .30 * smoothstep(.075, .030, w)); }   // insects show here only when they are low
        gl_FragColor = vec4(c, vZ); }` })); water.frustumCulled = false;
  const waterScene = new T.Scene(); waterScene.add(water);

  // -------------------------------------------------------------------------
  // Full-screen passes
  // -------------------------------------------------------------------------
  const HF = { type: T.HalfFloatType, format: T.RGBAFormat, colorSpace: T.NoColorSpace, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter };
  const rt = (o = {}) => new T.WebGLRenderTarget(4, 4, { ...HF, ...o });
  const A0 = rt({ count: 2, depthBuffer: true, minFilter: T.NearestFilter, magFilter: T.NearestFilter }), litRT = rt(), B0 = rt(), refl = rt({ depthBuffer: true, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }), aoRT = rt(), aoBlur = rt(), volRT = rt(), ldr = rt({ type: T.UnsignedByteType });
  const LV = small ? 4 : 5, down = Array.from({ length: LV }, () => rt()), up = Array.from({ length: LV - 1 }, () => rt());
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), flat = new T.Scene(), fc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; flat.add(quad);
  const pass = (fs, u = {}) => new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 vUv;\n' + fs });
  const run = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(flat, fc); };
  const uv1 = x => ({ value: x });

  // point 4: occlusion from whatever lies within 0.4 m, rebuilt from depth
  const pAO = pass(`uniform sampler2D tD; uniform vec2 uProj, uTexel; ${IGN}
    float dz(vec2 u){ return texture2D(tD, u).a; } vec3 at(vec2 u){ float d = min(dz(u), 200.); return vec3((u * 2. - 1.) / uProj * d, -d); }
    void main(){ vec3 P = at(vUv); if (-P.z > 60.) { gl_FragColor = vec4(1., -P.z, 0., 1.); return; }
      vec2 e = uTexel; vec3 r = at(vUv + vec2(e.x, 0.)) - P, l = P - at(vUv - vec2(e.x, 0.)), u = at(vUv + vec2(0., e.y)) - P, d = P - at(vUv - vec2(0., e.y)); vec3 dx = abs(r.z) < abs(l.z) ? r : l, dy = abs(u.z) < abs(d.z) ? u : d; vec3 N = normalize(cross(dx, dy));
      const float R = ${SPEC.aoRadius.toFixed(3)}; float sr = min(R * uProj.y * .5 / -P.z, .22), a = ign(gl_FragCoord.xy) * 6.2831, sum = 0.; const int K = ${small ? 9 : 14}; float asp = uTexel.x / uTexel.y;
      for (int i = 0; i < K; i++) { float f = (float(i) + .5) / float(K), t = a + float(i) * 2.39996; vec2 o = vec2(cos(t) * asp, sin(t)) * f * f * sr; vec3 v = at(vUv + o) - P; float vv = dot(v, v), vn = dot(v, N) - .012 - .0018 * -P.z; float w = max(0., 1. - vv / (R * R)); sum += w * w * max(vn, 0.) / (sqrt(vv) + .01) ; }
      gl_FragColor = vec4(clamp(1. - sum / float(K) * 2.9, 0., 1.), -P.z, 0., 1.); }`, { tD: uv1(null), uProj: uv1(new T.Vector2()), uTexel: uv1(new T.Vector2()) });
  const pAOB = pass(`uniform sampler2D tA; uniform vec2 uTexel; void main(){ vec2 c = texture2D(tA, vUv).rg; float s = 0., w = 0.; for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) { vec2 q = texture2D(tA, vUv + vec2(x, y) * uTexel).rg; float k = exp(-abs(q.g - c.g) * 14. / (1. + c.g * .3)); s += q.r * k; w += k; } gl_FragColor = vec4(s / w, c.g, 0., 1.); }`, { tA: uv1(null), uTexel: uv1(new T.Vector2()) });
  const pLit = pass(`uniform sampler2D tD, tM, tA; void main(){ vec4 d = texture2D(tD, vUv); gl_FragColor = vec4(min(d.rgb + texture2D(tM, vUv).rgb * texture2D(tA, vUv).r, vec3(60.)), d.a); }`, { tD: uv1(null), tM: uv1(null), tA: uv1(null) });
  const pCopy = pass('uniform sampler2D tD; void main(){ gl_FragColor = texture2D(tD, vUv); }', { tD: uv1(null) });
  // point 5: thin fog. Light only shows in it where a beam crosses it.
  const pVol = pass(SUN + IGN + `uniform sampler2D tD; uniform mat4 uInv; uniform vec3 uEye, uLampP[2], uLampC, uAmb; uniform float uDens; 
    void main(){ float dist = texture2D(tD, vUv).a; vec4 f = uInv * vec4(vUv * 2. - 1., 1., 1.); vec3 rd = normalize(f.xyz / f.w - uEye); vec3 fw = normalize((uInv * vec4(0., 0., 1., 1.)).xyz / (uInv * vec4(0., 0., 1., 1.)).w - uEye); float end = min(dist / max(dot(rd, fw), .2), 16.);
      const int K = ${small ? 16 : 26}; float ds = end / float(K), s = ds * ign(gl_FragCoord.xy), T = 1.; vec3 L = vec3(0.); float ph = hg(-dot(rd, uKeyDir), .58);
      for (int i = 0; i < K; i++) { vec3 p = uEye + rd * (s + ds * float(i)); vec3 c = uAmb; if (p.y > 0.) c += uKeyCol * keySeen(p) * ph * mix(.55, .95, uDay);
        for (int j = 0; j < 2; j++) { vec3 v = p - uLampP[j]; float d2 = dot(v, v) + .03, ca = -v.y / sqrt(d2); float cone = smoothstep(.80, .93, ca); c += uLampC * cone / d2 * hg(-dot(rd, normalize(v)), .35) * 2.4; }
        L += c * uDens * ds * T; T *= exp(-uDens * ds); }
      gl_FragColor = vec4(L, exp(-uDens * min(end, 16.))); }`, { ...U, ...G, tD: uv1(null), uInv: uv1(new T.Matrix4()), uEye: uv1(V3(0, 0, 0)), uLampP: uv1(LAMPS), uLampC: uv1(C3(0, 0, 0)), uAmb: uv1(C3(0, 0, 0)), uDens: uv1(SPEC.fogDensity) });
  // point 6: only what is brighter than white may glow
  const pBright = pass(`uniform sampler2D tD; uniform vec2 uTexel; uniform float uExp; vec3 over(vec2 u){ vec3 c = texture2D(tD, u).rgb * uExp; float m = max(c.r, max(c.g, c.b)); return c * max(m - ${SPEC.bloomThreshold.toFixed(2)}, 0.) / max(m, 1e-4); }
    void main(){ vec3 s = vec3(0.); float w = 0.; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -.5 : .5, (i == 0 || i == 2) ? -.5 : .5) * uTexel; vec3 c = over(vUv + o); float k = 1. / (1. + max(c.r, max(c.g, c.b)) * .25); s += c * k; w += k; } gl_FragColor = vec4(s / w, 1.); }`, { tD: uv1(null), uTexel: uv1(new T.Vector2()), uExp: uv1(1) });
  const pDown = pass(`uniform sampler2D tD; uniform vec2 uTexel; void main(){ vec3 s = texture2D(tD, vUv).rgb * 4.; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1. : 1., (i == 0 || i == 2) ? -1. : 1.) * uTexel; s += texture2D(tD, vUv + o).rgb; } gl_FragColor = vec4(s / 8., 1.); }`, { tD: uv1(null), uTexel: uv1(new T.Vector2()) });
  const pUp = pass(`uniform sampler2D tD, tB; uniform vec2 uTexel; void main(){ vec3 s = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture2D(tD, vUv + vec2(x, y) * uTexel).rgb * float((2 - abs(x)) * (2 - abs(y))); gl_FragColor = vec4(s / 16. + texture2D(tB, vUv).rgb, 1.); }`, { tD: uv1(null), tB: uv1(null), uTexel: uv1(new T.Vector2()) });
  // points 7 and 11: AgX, exposure, darker edges
  const pOut = pass(T.ShaderChunk.common + '\n' + T.ShaderChunk.tonemapping_pars_fragment + '\n' + IGN + `uniform sampler2D tD, tV, tG; uniform vec2 uTexel, uCentre; uniform float uT, uBloom, uAspect, uDay, uSat;
    void main(){ vec3 c = texture2D(tD, vUv).rgb; vec4 v = vec4(0.); for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) v += texture2D(tV, vUv + (vec2(x, y) * 2. - 1.) * uTexel * 1.1); v *= .25;
      c = c * v.a + v.rgb; c += texture2D(tG, vUv).rgb * uBloom / max(toneMappingExposure, .001);
      vec2 q = (vUv - uCentre) * vec2(min(uAspect, 1.6) / 1.25, 1.05); float vg = smoothstep(.20, .98, length(q)); c *= mix(1., mix(.26, .56, uDay), vg);
      float gx = max(c.g - max(c.r, c.b), 0.) * (1. - uDay); c += vec3(.30, -.62, -.02) * gx; float l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, uSat), 0.); c = AgXToneMapping(c); l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, mix(1.38, 1.18, uDay)), 0.); c = pow(c, vec3(mix(1.07, 1.34, uDay)));
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c)); c += (ign(gl_FragCoord.xy + fract(uT) * 61.) - .5) * (.011 - .005 * uDay); gl_FragColor = vec4(c, dot(c, vec3(.299, .587, .114))); }`,
    { toneMappingExposure: uv1(1), tD: uv1(null), tV: uv1(null), tG: uv1(null), uTexel: uv1(new T.Vector2()), uCentre: uv1(new T.Vector2(.5, .56)), uT: U.uT, uBloom: uv1(SPEC.bloomAmount), uAspect: uv1(1), uDay: U.uDay, uSat: uv1(1) });
  const pAA = pass(`uniform sampler2D tD; uniform vec2 uTexel; void main(){ vec2 p = uTexel; vec4 m = texture2D(tD, vUv); float nw = texture2D(tD, vUv + vec2(-1., 1.) * p).a, ne = texture2D(tD, vUv + p).a, sw = texture2D(tD, vUv - p).a, se = texture2D(tD, vUv + vec2(1., -1.) * p).a; float lo = min(m.a, min(min(nw, ne), min(sw, se))), hi = max(m.a, max(max(nw, ne), max(sw, se)));
      if (hi - lo < max(.035, hi * .11)) { gl_FragColor = vec4(m.rgb, 1.); return; } vec2 d = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se)); d.x = -((nw + ne) - (sw + se)); d.y = ((nw + sw) - (ne + se)); float rd = max((nw + ne + sw + se) * .03125, .0078); d = clamp(d / (min(abs(d.x), abs(d.y)) + rd), -8., 8.) * p;
      vec3 a = .5 * (texture2D(tD, vUv + d * (1. / 3. - .5)).rgb + texture2D(tD, vUv + d * (2. / 3. - .5)).rgb); vec4 b1 = texture2D(tD, vUv - d * .5), b2 = texture2D(tD, vUv + d * .5); vec3 b = a * .5 + .25 * (b1.rgb + b2.rgb); float lb = dot(b, vec3(.299, .587, .114)); gl_FragColor = vec4(lb < lo || lb > hi ? a : b, 1.); }`, { tD: uv1(null), uTexel: uv1(new T.Vector2()) });

  // ---- light through leaves: where the day light reaches the pond (points 13, 19)
  const goboCv = document.createElement('canvas'); goboCv.width = goboCv.height = 512; const gobo = new T.CanvasTexture(goboCv); gobo.colorSpace = T.NoColorSpace; U.uGobo.value = gobo;
  function paintGobo(hits) {
    const g = goboCv.getContext('2d'), q = rng(77); g.filter = 'none'; g.fillStyle = 'rgb(9,9,9)'; g.fillRect(0, 0, 512, 512); g.filter = 'blur(5px)';
    for (let i = 0; i < 62; i++) { const r = 5 + q() ** 2 * 24; g.fillStyle = `rgba(255,255,255,${.35 + q() * .6})`; g.beginPath(); g.ellipse(q() * 512, q() * 512, r, r * (.6 + q() * .5), q() * 3, 0, 7); g.fill(); }
    g.filter = 'blur(9px)'; for (const [u, v, r, a] of hits) { g.fillStyle = `rgba(255,255,255,${a})`; g.beginPath(); g.ellipse(u * 512, (1 - v) * 512, r, r * .8, .4, 0, 7); g.fill(); }
    g.filter = 'blur(2px)'; for (let i = 0; i < 520; i++) { const x = q() * 512, y = q() * 512; g.fillStyle = `rgba(20,20,20,${.25 + q() * .35})`; g.beginPath(); g.ellipse(x, y, 2 + q() * 7, 1 + q() * 3, q() * 3, 0, 7); g.fill(); }
    gobo.needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  // Night and day
  // -------------------------------------------------------------------------
  const WARM = [unit(C3(1, .56, .24)), unit(C3(1, .80, .50))], COOL = [unit(C3(.16, .36, 1)), unit(C3(.52, .74, 1))];
  const KP = [V3(-9.2, 4.6, 1.6), V3(-9.4, 7.4, -2.9)], KT = [V3(.5, .25, -1.5), V3(.45, .1, -1.0)], KE = [1.4, 5.2], EXPO = [1.28, 2.6];
  const mixC = (a, b, t) => a.clone().lerp(b, t); let day = 0, goboDone = false;
  function setTime(m) {
    day = m; U.uDay.value = m; const E = lerp(...KE, m), warm = mixC(...WARM, m), cool = mixC(...COOL, m);
    key.position.lerpVectors(...KP, m); key.target.position.lerpVectors(...KT, m); key.color.copy(warm); key.intensity = E;
    fill.color.copy(cool); fill.groundColor.copy(cool).multiplyScalar(.5); fill.intensity = E / SPEC.keyToFill;                                   // point 8: exactly a quarter of the main light
    U.uKeyCol.value.copy(warm).multiplyScalar(E); U.uKeyDir.value.copy(key.target.position).sub(key.position).normalize(); G.uFillCol.value.copy(cool).multiplyScalar(E / SPEC.keyToFill); G.uKeyPos.value.copy(key.position);
    const night = 1 - m; U.uSkyTop.value.copy(mixC(C3(.006, .013, .040), C3(.26, .36, .50), m)); U.uSkyHor.value.copy(mixC(C3(.018, .030, .075), C3(1.05, .88, .58), m)); U.uGnd.value.copy(mixC(C3(.014, .012, .012), C3(.10, .095, .055), m));
    lamps.forEach(l => { l.color.copy(unit(C3(1, .55, .22))); l.intensity = 30 * night; }); pVol.uniforms.uLampC.value.copy(unit(C3(1, .55, .22))).multiplyScalar(30 * night); pVol.uniforms.uAmb.value.copy(mixC(C3(.010, .018, .045), C3(.022, .024, .022), m));
    bulb.emissiveIntensity = 8 * night; pane.emissiveIntensity = lerp(1.25, .05, m); W.uDeep.value.copy(mixC(C3(.0035, .0095, .0125), C3(.0100, .0098, .0036), m)); W.uCalm.value = lerp(.85, 1, m);
    signs.forEach(s => { s.tube.emissiveIntensity = SPEC.neon / lerp(...EXPO, 0) * night * s.flick; s.L.forEach(l => l.intensity = l.userData.i * 1.5 * night * s.flick); });
    const ex = lerp(...EXPO, m); G.uWhite.value = 1 / ex; pOut.uniforms.toneMappingExposure.value = ex; pBright.uniforms.uExp.value = ex; pOut.uniforms.uSat.value = lerp(1.14, 1.04, m); open.value = lerp(.10, 1, ease(.2, 1, m));
    if (!goboDone) { const k = key.position.clone(), t = key.target.position.clone(); key.position.copy(KP[1]); key.target.position.copy(KT[1]); key.updateMatrixWorld(); key.target.updateMatrixWorld(); key.shadow.updateMatrices(key);
      const P = (v, r, a) => { const q = v.clone().applyMatrix4(key.shadow.matrix); return [q.x, q.y, r, a]; }; paintGobo([P(lotusAt, 21, 1), P(lotusAt, 21, 1), P(V3(.15, .15, 1.28), 20, .95), P(V3(1.5, .2, .95), 20, .9), P(V3(-.1, 1.75, WALL_Z), 46, .95), P(V3(1.3, 2.5, WALL_Z), 26, .8), P(V3(-.2, 0, -2.6), 34, .9), P(V3(-.34, .40, .82), 27, 1), P(V3(-.34, .40, .82), 20, 1), P(V3(-.1, -.2, 2.0), 26, .7), P(V3(2.6, 0, -2.2), 20, .8)]); goboDone = true; key.position.copy(k); key.target.position.copy(t); }
  }

  // -------------------------------------------------------------------------
  // Camera and size
  // -------------------------------------------------------------------------
  let quality = clamp(+qs.get('q') || 1, .3, 2), wide = 1.6, sx = 1, size = [0, 0]; const frogAt = V3(.16, 0, 1.28), look0 = V3(0, 0, 0), par = { x: 0, y: 0, tx: 0, ty: 0 };
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; wide = w / h; cam.aspect = wide;
    cam.fov = clamp(wide < 1.25 ? lerp(66, 50, clamp((wide - .45) / .8)) : 50, 44, 66); sx = clamp(wide / 1.5, .52, 1);
    const budget = (small ? .85e6 : 1.5e6) * quality, want = Math.min(devicePixelRatio || 1, 2) * (devicePixelRatio > 1.4 ? 1 : 1.2), sc = Math.min(want, Math.sqrt(budget / (w * h))) ;
    const W_ = Math.max(2, Math.round(w * sc)), H_ = Math.max(2, Math.round(h * sc)); if (size[0] === W_ && size[1] === H_) { cam.updateProjectionMatrix(); return; } size = [W_, H_];
    renderer.setPixelRatio(1); renderer.setSize(W_, H_, false); const S = (r, k) => r.setSize(Math.max(2, W_ * k | 0), Math.max(2, H_ * k | 0)); S(A0, 1); S(litRT, 1); S(B0, 1); S(ldr, 1); S(refl, small ? .4 : .55); S(aoRT, .5); S(aoBlur, .5); S(volRT, .5); down.forEach((r, i) => S(r, .5 / 2 ** i)); up.forEach((r, i) => S(r, .5 / 2 ** i)); cam.updateProjectionMatrix();
    lotus.position.x = lotusAt.x = -.74 * lerp(.72, 1, clamp((sx - .5) * 2)); stem.position.x = lotusAt.x; { const k = clamp((sx - .52) / .48); logG.position.set(lerp(1.24, 1.62, k), -.012, lerp(.62, .98, k)); turtle.position.x = lerp(-.52, -.16, k); frogAt.x = lerp(-.06, .16, k); } LAMPS[0].x = lerp(-1.95, -2.75, clamp((sx - .52) / .48)); goboDone = false; setTime(day);
  }
  const stem = scene.children[scene.children.indexOf(logG) - 1];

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
  let now = 0; const B = rng(1234), br = (a, b) => a + (b - a) * B();
  const school = { x: 0, z: 1.95, tx: .3, tz: 1.9, next: 0 };
  const fish = Array.from({ length: NF }, (_, i) => ({ x: br(-.8, .8), z: br(1.55, 2.25), y: -lerp(...SPEC.fishDepth, (i + .5) / NF), base: lerp(...SPEC.fishDepth, (i + .5) / NF), yaw: br(0, 6.3), rate: 0, v: 0, amp: .1, ph: br(0, 9), st: 'glide', end: br(.2, 1.5), ox: br(-.55, .55), oz: br(-.35, .35), len: br(.25, .36), tone: B(), flash: 0, roll: 0, rise: 0, bend: 0 }));
  let riseAt = 5.5, scare = -9, scareX = 0, scareZ = 0;
  function swimFish(dt) {
    if (now > school.next) { school.tx = br(-.85, .85) * sx; school.tz = br(1.55, 2.25); school.next = now + br(5, 10); } school.x += (school.tx - school.x) * dt * .35; school.z += (school.tz - school.z) * dt * .35;
    if (now > riseAt) { const f = fish[B() * NF | 0]; if (!f.rise) { f.rise = now; f.hit = false; } riseAt = now + br(9, 16); }
    fish.forEach((f, i) => {
      if (now > f.end) { const r = B(); if (f.st === 'flick') { f.st = 'glide'; f.end = now + br(.9, 2.6); } else if (f.st === 'glide') { f.st = r < .5 ? 'pause' : 'flick'; f.end = now + (f.st === 'pause' ? br(.7, 2.8) : br(.35, .8)); } else { f.st = 'flick'; f.end = now + br(.35, .85); } if (f.st === 'flick') { f.ox = clamp(f.ox + br(-.3, .3), -.75, .75); f.oz = clamp(f.oz + br(-.2, .2), -.42, .42); } }
      const spook = now - scare < 1.3, dx = spook ? f.x - scareX : school.x + f.ox * sx - f.x, dz = spook ? f.z - scareZ : school.z + f.oz - f.z, want = Math.atan2(dx, dz); let dy = ((want - f.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      const far = Math.hypot(dx, dz), flick = f.st === 'flick' || spook, tr = clamp(dy * (flick ? 2.6 : .7), -3.1, 3.1) * (far < .12 && !spook ? .2 : 1); f.rate += (tr - f.rate) * Math.min(1, dt * 7); f.yaw += f.rate * dt;
      const tv = spook ? 1.1 : flick ? .46 : f.st === 'pause' ? .012 : 0; f.v += (tv - f.v) * Math.min(1, dt * (flick ? 5 : f.st === 'pause' ? 2.2 : .75)); const ta = flick ? 1 : f.st === 'pause' ? .10 : .20; f.amp += (ta - f.amp) * Math.min(1, dt * 6); f.ph += dt * (flick ? 19 : 3.2 + f.v * 9);
      f.x += Math.sin(f.yaw) * f.v * dt; f.z += Math.cos(f.yaw) * f.v * dt; f.z = clamp(f.z, .5, 3.2); f.bend += (-f.rate * .5 - f.bend) * Math.min(1, dt * 8);
      let y = -clamp(f.base + .035 * Math.sin(now * .31 + i * 2.1), ...SPEC.fishDepth);
      if (f.rise) { const a = now - f.rise; y = lerp(y, -.018, ease(0, 1.5, a) * (1 - ease(1.75, 3.3, a))); if (a > 1.5 && !f.hit) { f.hit = true; ring(f.x + Math.sin(f.yaw) * f.len * .4, f.z + Math.cos(f.yaw) * f.len * .4, .17); } if (a > 3.3) f.rise = 0; } f.y = y;
      const turning = ease(1.15, 2.1, Math.abs(f.rate)); f.flash += (turning - f.flash) * Math.min(1, dt * (turning > f.flash ? 16 : 5)); f.roll += (clamp(f.rate * .34, -.75, .75) - f.roll) * Math.min(1, dt * 7);
      EU.set(f.rise ? -.32 * (1 - ease(1.6, 2.4, now - f.rise)) * ease(0, .5, now - f.rise) : 0, f.yaw, -f.roll, 'YXZ'); M4.compose(V3(f.x, f.y, f.z), Q4.setFromEuler(EU), V3(f.len, f.len, f.len)); fishMesh.setMatrixAt(i, M4); swim.setXYZW(i, f.ph, f.amp, f.bend, 0); look.setXY(i, f.flash, f.tone);
    }); EU.order = 'XYZ'; fishMesh.instanceMatrix.needsUpdate = swim.needsUpdate = look.needsUpdate = true;
  }
  const dk = { a: 4.36, x: 0, z: 0, yaw: 0 }, DA = 4.6;
  function moveDuck(dt) { const rate = .165 / Math.hypot(DA * Math.sin(dk.a), .17 * Math.cos(dk.a) + .02); dk.a += dt * Math.min(rate, .5); dk.x = Math.cos(dk.a) * DA; dk.z = .60 - .17 * Math.sin(dk.a); const vx = -Math.sin(dk.a) * DA, vz = -.17 * Math.cos(dk.a), l = Math.hypot(vx, vz); const want = Math.atan2(vx, vz); let d = ((want - dk.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; dk.yaw += d * Math.min(1, dt * 1.5);
    duck.position.set(dk.x, -.037 + .003 * Math.sin(now * 2.1), dk.z); duck.rotation.set(.018 * Math.sin(now * 1.7), dk.yaw, .02 * Math.sin(now * 1.3)); W.uDuck.value.set(dk.x + Math.sin(dk.yaw) * .10, dk.z + Math.cos(dk.yaw) * .10, Math.sin(dk.yaw), Math.cos(dk.yaw)); W.uDuckV.value = 1; }
  const df = { p: V3(.72, .50, 1.35), from: V3(.72, .50, 1.35), to: V3(.72, .50, 1.35), t0: 0, dur: 1, hold: 1.5, yaw: -.9, dart: false };
  function moveDragonfly(dt) {                                   // hover, dart, stop
    if (df.dart) { const t = (now - df.t0) / df.dur; if (t >= 1) { df.dart = false; df.hold = now + br(1.1, 3.4); df.p.copy(df.to); } else df.p.lerpVectors(df.from, df.to, 1 - (1 - t) ** 3.2); }
    else if (now > df.hold) { df.from.copy(df.p); df.to.set(br(-1.0, 1.35) * sx, B() < .3 ? br(.10, .22) : br(.34, .95), br(.75, 1.75)); if (Math.hypot(df.to.x - frogAt.x, df.to.z - frogAt.z) < .42) df.to.x += df.to.x < frogAt.x ? -.45 : .45; df.t0 = now; df.dur = .22 + df.from.distanceTo(df.to) * .28; df.dart = true; }
    const dx = df.to.x - df.from.x, dz = df.to.z - df.from.z, want = df.dart && Math.hypot(dx, dz) > .05 ? Math.atan2(dx, dz) : df.yaw + .25 * Math.sin(now * .9) * dt; let d = ((want - df.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; df.yaw += d * Math.min(1, dt * 14);
    const j = df.dart ? 0 : 1; fly.position.set(df.p.x + j * .006 * Math.sin(now * 5.3), df.p.y + j * .009 * Math.sin(now * 3.7), df.p.z + j * .006 * Math.cos(now * 4.4)); fly.rotation.set(df.dart ? .22 : -.05, df.yaw, 0, 'YXZ'); flyGlass.position.copy(fly.position); flyGlass.rotation.copy(fly.rotation);
  }
  const hop = { on: false, t0: 0, tx: 0, tz: 0, back: false, hid: false };
  function moveFrog() {
    const breathe = .5 + .5 * Math.sin(now * 7.4), burst = ease(-.35, .25, Math.sin(now * .62)); throat.value = breathe * (.35 + .65 * burst); const b = now % 5.3; blink.value = b < .22 ? Math.sin(b / .22 * Math.PI) : 0;
    let on = 1, y = 0, px = frogAt.x, pz = frogAt.z, pitch = 0, yaw = -.34, sq = 1;
    if (hop.on) { const a = now - hop.t0, D = .62; if (a < .18) { sq = 1 - .18 * a / .18; } else if (a < .18 + D) { const t = (a - .18) / D; px = lerp(px, hop.tx, t); pz = lerp(pz, hop.tz, t); y = 1.15 * t * (1 - t) * 1.0 - .30 * t * t; pitch = lerp(-.55, 1.0, t); yaw = hop.yaw; on = 0; sq = 1.1; if (t > .84 && !hop.hit) { hop.hit = true; ring(hop.tx, hop.tz, .42); ring(hop.tx, hop.tz, .25); scare = now; scareX = hop.tx; scareZ = hop.tz; } }
      else if (a < 2.9) { on = 0; y = -9; } else if (a < 2.9 + D) { const t = (a - 2.9) / D; if (!hop.back) { hop.back = true; ring(hop.tx, hop.tz, .3); } px = lerp(hop.tx, px, t); pz = lerp(hop.tz, pz, t); y = -.30 * (1 - t) * (1 - t) + 1.05 * t * (1 - t); pitch = lerp(-.8, .25, t); yaw = lerp(hop.yaw + Math.PI, -.34 + (hop.yaw > 0 ? 2 * Math.PI : 0), t); on = 0; sq = 1.08; }
      else { if (!hop.hid) { hop.hid = true; ring(frogAt.x, frogAt.z, .22); hooks.found && hooks.found(); } const t = a - 2.9 - D; sq = 1 - .14 * Math.sin(Math.min(1, t / .25) * Math.PI); if (t > .4) hop.on = false; } }
    padW += ((on ? 1 : .0) - padW) * .09; frogPad.position.set(frogAt.x, -.0100 * padW + .0018 * Math.sin(now * 1.5), frogAt.z); frogPad.rotation.set(.030 * padW + .005 * Math.sin(now * 1.1), 0, -.018 * padW + .006 * Math.sin(now * .9));        // the pad dips under the weight
    frog.position.set(px, y + (on ? .0085 + frogPad.position.y : .01), pz - (on ? .0 : 0)); frog.rotation.set(pitch + (on ? frogPad.rotation.x : 0), yaw, 0, 'YXZ'); frog.scale.set(FS / Math.sqrt(sq), FS * sq, FS / Math.sqrt(sq) * (on ? 1 : 1.12));
  }
  let padW = 1;
  function step(dt) {
    now += dt; U.uT.value = now; swimFish(dt); moveDuck(dt); moveDragonfly(dt); moveFrog();
    pads.forEach(p => { const { x, z, i } = p.userData; p.position.y = .0015 * Math.sin(now * 1.2 + i * 2); p.rotation.x = .007 * Math.sin(now * .9 + i); p.rotation.z = .007 * Math.cos(now * .8 + i * 1.7); });
    srcs[0].set(frogAt.x, frogAt.z, .020 * padW, .36); srcs[1].set(dk.x, dk.z, .030, .10); srcs[2].set(logG.position.x - .02, logG.position.z + .05, .012, .16); srcs[3].set(lotusAt.x, lotusAt.z, .016, .012);
    swarm.value.set(-.34 * sx, .40, .82); turtle.rotation.x = -.14 + .006 * Math.sin(now * .8);
    const night = 1 - day; if (night > .01) { const s = signs[0], n = Math.sin(now * 31) * Math.sin(now * 17.3), dip = (now % 11) < .32 ? .55 + .45 * Math.sign(n) * .8 : 1; s.flick = clamp(dip, .15, 1); s.tube.emissiveIntensity = SPEC.neon / EXPO[0] * night * s.flick; s.L.forEach(l => l.intensity = l.userData.i * 1.5 * night * s.flick); }
  }

  // -------------------------------------------------------------------------
  // One frame
  // -------------------------------------------------------------------------
  const eye0 = V3(0, 1.27, 4.05);
  let drawn = 0;
  function draw(all) {
    const both = all || drawn++ < 2, doMirror = both || drawn & 1, doShadow = both || !doMirror;
    par.x += (par.tx - par.x) * .05; par.y += (par.ty - par.y) * .05; const back = wide < 1.25 ? lerp(.55, 0, clamp((wide - .45) / .8)) : 0;
    cam.position.set(eye0.x + par.x * .16, eye0.y + par.y * .07 + back * .22, eye0.z + back); look0.set(par.x * .05, lerp(-1.02, -1.30, clamp(back * 2)), WALL_Z); cam.lookAt(look0); cam.updateMatrixWorld(); if (doMirror) aimMirror();
    G.uRes.value.set(...size); G.uPx.value = size[1] * cam.projectionMatrix.elements[5] * .5; const pj = [cam.projectionMatrix.elements[0], cam.projectionMatrix.elements[5]]; W.uProj.value.set(...pj);
    renderer.shadowMap.needsUpdate = doShadow;
    // mirror image for puddles and pond; insects only show in it near the surface (point 25)
    W.uFly.value.copy(fly.position); W.uFlyD.value.set(Math.sin(fly.rotation.y), Math.cos(fly.rotation.y), .62 * (1 - ease(.14, .46, fly.position.y))); if (doMirror) { flyBody.visible = false; fishMesh.visible = false; U.uMirror.value = 1; U.uRefl.value = null;
    renderer.setRenderTarget(refl); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, mirrorCam); G.uShadow.value = key.shadow.map.texture; G.uKeyMat.value.copy(key.shadow.matrix); wings.visible = false; G.uPx.value *= .55; renderer.render(glass, mirrorCam); G.uPx.value /= .55; wings.visible = true; U.uMirror.value = 0; }
    U.uRefl.value = refl.texture; flyBody.visible = true; fishMesh.visible = true;
    renderer.setRenderTarget(A0); renderer.clear(); renderer.render(scene, cam);
    const t2 = (r, v) => v.set(1 / r.width, 1 / r.height);
    pAO.uniforms.tD.value = A0.textures[0]; pAO.uniforms.uProj.value.set(...pj); t2(A0, pAO.uniforms.uTexel.value); run(pAO, aoRT); pAOB.uniforms.tA.value = aoRT.texture; t2(aoRT, pAOB.uniforms.uTexel.value); run(pAOB, aoBlur);
    pLit.uniforms.tD.value = A0.textures[0]; pLit.uniforms.tM.value = A0.textures[1]; pLit.uniforms.tA.value = aoBlur.texture; run(pLit, litRT); G.uScene.value = litRT.texture; pCopy.uniforms.tD.value = litRT.texture; run(pCopy, B0);
    renderer.setRenderTarget(B0); renderer.render(waterScene, cam); renderer.render(glass, cam);
    pVol.uniforms.tD.value = B0.texture; pVol.uniforms.uInv.value.copy(cam.projectionMatrix).multiply(cam.matrixWorldInverse).invert(); pVol.uniforms.uEye.value.copy(cam.position); run(pVol, volRT);
    pBright.uniforms.tD.value = B0.texture; t2(B0, pBright.uniforms.uTexel.value); run(pBright, down[0]); for (let i = 1; i < LV; i++) { pDown.uniforms.tD.value = down[i - 1].texture; t2(down[i - 1], pDown.uniforms.uTexel.value); run(pDown, down[i]); }
    let src = down[LV - 1]; for (let i = LV - 2; i >= 0; i--) { pUp.uniforms.tD.value = src.texture; pUp.uniforms.tB.value = down[i].texture; t2(src, pUp.uniforms.uTexel.value); run(pUp, up[i]); src = up[i]; }
    pOut.uniforms.tD.value = B0.texture; pOut.uniforms.tV.value = volRT.texture; pOut.uniforms.tG.value = src.texture; t2(volRT, pOut.uniforms.uTexel.value); pOut.uniforms.uAspect.value = wide; run(pOut, ldr);
    pAA.uniforms.tD.value = ldr.texture; t2(ldr, pAA.uniforms.uTexel.value); run(pAA, null);
  }

  // -------------------------------------------------------------------------
  // Running it
  // -------------------------------------------------------------------------
  let target = hooks.day ? 1 : 0, raf = 0, last = 0, slow = 0, count = 0, stopped = false;
  setTime(target); resize(); new ResizeObserver(() => { resize(); if (calm || stopped) draw(true); }).observe(canvas);
  for (let i = 0, n = Math.round((+qs.get('at') || 2) * 30); i < n; i++) step(1 / 30);
  draw(true);
  const gl = renderer.getContext(), timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'), asked = []; let gpu = 0, seen = 0;
  const ask = () => { if (!timer || asked.length > 3) return null; const q = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, q); return q; };
  const collect = () => { while (asked.length && gl.getQueryParameter(asked[0], gl.QUERY_RESULT_AVAILABLE)) { const q = asked.shift(), ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); if (!gl.getParameter(timer.GPU_DISJOINT_EXT) && ms > 0 && ms < 400) { gpu = gpu ? lerp(gpu, ms, .1) : ms; seen++; } } };
  // Sharpness is lowered only when frames are late and drawing is the reason, and only kept low if that helped.
  let skip = 0, trial = null, rest = 0, raiseAt = 300;
  const setQuality = q => { quality = clamp(q, .25, 1.4); gpu = slow = seen = 0; skip = 10; resize(); };
  function tune() {                                              // called every 30 frames
    if (!slow) return;
    if (trial) { const t = trial; trial = null; if (slow > t.slow * .92) { rest = count + 1800; setQuality(t.q); return; } }
    if (count < rest) return;
    if (slow > 21 && (!timer || gpu > 11) && quality > .25) { trial = { slow, q: quality }; setQuality(quality * clamp(16.5 / slow, .6, .88)); }
    else if (slow < 12.5 && (!timer || gpu < 8) && quality < 1.4 && count > raiseAt) { raiseAt = count + 300; setQuality(quality * 1.12); }
  }
  const tick = t => {
    raf = requestAnimationFrame(tick); const ms = t - last; last = t; const dt = Math.min(.05, ms / 1000); if (document.hidden) return;
    if (day !== target) { const d = clamp(day + Math.sign(target - day) * dt / 2.6); setTime(Math.abs(d - target) < .004 ? target : d); }
    step(dt); const q = ask(); draw(); if (q) { gl.endQuery(timer.TIME_ELAPSED_EXT); asked.push(q); } if (timer) collect();
    if (++count > 20 && ms < 400) { if (skip) skip--; else slow = slow ? lerp(slow, ms, .1) : ms; } if (count > 20 && count % 30 === 0) tune();
  };
  if (!calm && !qs.has('still')) raf = requestAnimationFrame(t => { last = t; tick(t); });
  const ray = new T.Raycaster(), ground = new T.Plane(V3(0, 1, 0), 0), hit = V3();
  return {
    setDay(d) { target = d ? 1 : 0; if (calm || qs.has('still')) { setTime(target); draw(true); } },
    pointer(nx, ny) { par.tx = nx; par.ty = ny; },
    tap(nx, ny) { ray.setFromCamera(new T.Vector2(nx, ny), cam); if (!ray.ray.intersectPlane(ground, hit) || hit.z < .05 || hit.z > 4) return false; ring(hit.x, hit.z, .3); scare = now; scareX = hit.x; scareZ = hit.z; if (calm) draw(true); return true; },
    dive() { if (hop.on) return false; if (calm) { hooks.found && hooks.found(); return true; } const s = B() < .5 ? -1 : 1; Object.assign(hop, { on: true, t0: now, tx: frogAt.x + s * br(.42, .58) * lerp(.8, 1, sx), tz: 1.28 + br(.45, .62), hit: false, back: false, hid: false }); hop.yaw = Math.atan2(hop.tx - frogAt.x, hop.tz - frogAt.z); return true; },
    advance(sec) { for (let i = 0, n = Math.round(sec * 60); i < n; i++) step(1 / 60); draw(true); }, get busy() { return hop.on; }, info: () => ({ quality, size, calls: renderer.info.render.calls, ms: slow, gpu, timer: !!timer, fly: fly.position.toArray(), duck: dk.x, day }), spec: SPEC
  };
}
