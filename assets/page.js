// Hands on the pond: press the frog and he jumps, push the 404 and it floats off, hold still over the water and the koi come to eat.
// There are no words on the picture. The first touch also wakes the sound; the speaker in the corner turns it off.
const $ = id => document.getElementById(id), msg = $('msg'); let pond = $('pond');
const FINDS = [                                                   // read out by screen readers
  'He found a boot. Wrong size, and still not your page.',
  "He found a teapot. That's error 418, and you have error 404.",
  'He found a message in a bottle. It says "Page moved" and doesn\'t say where.',
  'He found a carp who has lived here nine years and never heard of that page.'
];
let n = 0, scene = null;
const read = k => { try { return localStorage.getItem(k); } catch { return null; } }, keep = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const startDay = () => location.hash === '#day' || (location.hash !== '#night' && read('pond-time') !== 'night');
let day = startDay();

// ---- how much this device can draw: 3 is everything, 0 is for machines without real graphics. main.js says what each level means
const params = new URLSearchParams(location.search), phone = Math.min(screen.width, screen.height) < 560 || /Mobi|Android/i.test(navigator.userAgent), saver = navigator.connection?.saveData;
const STEPS = [1.5, 7, 55];                                        // the speeds that levels 1, 2 and 3 need. Level 3 costs three times as much per pixel as level 2, so a laptop's built-in graphics look better sharp on level 2
function speed() {                                               // millions of small sums per millisecond, measured for a few hundredths of a second
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' }); if (!g) return 0;
  const info = g.getExtension('WEBGL_debug_renderer_info'), name = String(g.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : g.RENDERER)); window.__gpu = name;
  const done = v => { g.getExtension('WEBGL_lose_context')?.loseContext(); return v; }; if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)) return done(.001);
  const sh = (t, x) => { const o = g.createShader(t); g.shaderSource(o, x); g.compileShader(o); return o; }, p = g.createProgram();
  g.attachShader(p, sh(g.VERTEX_SHADER, '#version 300 es\nvoid main(){ gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }'));
  g.attachShader(p, sh(g.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; uniform int n; out vec4 o; void main(){ vec4 v = vec4(gl_FragCoord.xy * .01, .3, .7); for (int i = 0; i < n; i++) { v = fract(v * 1.37 + v.yzwx * v.zwxy); } o = v; }'));
  g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) return done(0); g.useProgram(p); const n = g.getUniformLocation(p, 'n'), px = new Uint8Array(4), run = k => { g.uniform1i(n, k); const t = performance.now(); g.drawArrays(g.TRIANGLES, 0, 3); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); return performance.now() - t; };
  run(8); const idle = Math.min(run(1), run(1), run(1), run(1)); let k = 64, all = 0, best = 0;                    // idle: how long an answer takes when there is nothing to work out
  while (all < 110) { const t = run(k), own = t - idle; all += t; if (own > 4 && own > idle) best = Math.max(best, 65536 * k / own / 1e6); if (own > 9 && own > idle * 1.5) { if (all > 45) break; } else if (k < 40000) k = Math.min(40000, k * (own < 2 ? 5 : 2)); else break; }
  const [was, of] = (read('pond-speed') || '').split('|'); if (of === name) best = Math.max(best, +was || 0); keep('pond-speed', best.toFixed(1) + '|' + name); return done(best);              // other programs can slow a reading, nothing can speed it up
}
// A note is kept while the pond starts up. If it is still there on the next visit, the page died: try one level lower, and below the lowest keep to the still picture.
const TRY = 'pond-trying', calmDown = () => { try { localStorage.removeItem(TRY); } catch {} }, trying = l => keep(TRY, l + ':' + Date.now()), DAY = 864e5;
{ const [l, when] = (read(TRY) || '').split(':'); if (when && Date.now() - when < DAY) keep('pond-limit-2', (l - 1) + ':' + Date.now()); calmDown(); }
addEventListener('pagehide', calmDown); document.addEventListener('visibilitychange', () => { if (document.hidden) calmDown(); });
function pick() {
  const asked = params.get('level'); if (asked !== null && asked !== '') return Math.min(3, Math.max(0, +asked || 0));
  const [worst, when, slow] = (read('pond-limit-2') || '').split(':'), cap = when && Date.now() - when < (worst < 0 || slow ? DAY : 14 * DAY) ? +worst : 3; if (cap <= 0) return cap;       // it crashed here not long ago, or was too slow today
  trying(1); const s = window.__speed = speed(); let l = s > STEPS[2] ? 3 : s > STEPS[1] ? 2 : s > STEPS[0] ? 1 : 0;
  if (phone) l = Math.min(l, 2); if (saver || navigator.deviceMemory <= 2 || navigator.hardwareConcurrency <= 2) l = Math.min(l, 1);
  l = Math.min(l, cap);
  return l;
}
let level = pick(), tries = 0;
const V = '?v=12', warm = (href, as) => { const l = document.createElement('link'); l.rel = 'preload'; l.as = as; l.href = href; l.crossOrigin = 'anonymous'; document.head.append(l); };
if (level >= 0) { const m = level ? '' : '-lite', t = m; for (const e of ['json', 'bin']) warm(`/assets/models/life${m}.${e}${V}`, 'fetch'); for (const x of ['pebbles_color', 'pebbles_normal', 'around']) warm(`/assets/tex/${x}${t}.webp`, 'image'); }

// ---- sound: browsers only allow it after a touch, a click or a key
let ctx = null, sound = null, loud = read('pond-sound') !== 'off'; const maker = import('./sound.js?v=8').catch(() => null);
const wake = () => {
  if (!loud || document.hidden) return; const Audio = window.AudioContext || window.webkitAudioContext; if (!Audio) return;
  if (!ctx) { ctx = new Audio(); maker.then(m => { if (m) { sound = m.makeSound(ctx, { day, on: loud }); window.__sound = sound; } }); } if (ctx.state !== 'running') ctx.resume().catch(() => {});
};
for (const e of ['pointerdown', 'pointerup', 'keydown']) addEventListener(e, wake);
document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : loud && ctx.resume().catch(() => {}); });
const hear = (name, v, x) => sound?.play(name, v, x);

let behind = 0; const label = () => { $('time').setAttribute('aria-label', day ? 'Switch to night' : 'Switch to day'); $('sound').setAttribute('aria-label', loud ? 'Turn sound off' : 'Turn sound on'); document.body.classList.toggle('night', !day); document.body.classList.toggle('quiet', !loud); clearTimeout(behind); behind = setTimeout(() => { $('still').src = `/assets/${day ? 'day' : 'night'}.jpg`; }, scene ? 4500 : 0); };      // the still picture lies hidden behind the live one: swap it when the change is over, not in the middle of it
const found = () => { msg.textContent = FINDS[n++ % FINDS.length]; };
const jump = () => { if (!scene) return found(); if (scene.dive()) msg.textContent = 'He jumped in to look for your page.'; };
label();

$('time').addEventListener('click', () => { day = !day; keep('pond-time', day ? 'day' : 'night'); label(); scene?.setDay(day); sound?.setDay(day); });
$('sound').addEventListener('click', () => { loud = !loud; keep('pond-sound', loud ? 'on' : 'off'); label(); wake(); sound?.setOn(loud); });
$('dive').addEventListener('click', jump);

// ---- one finger or the mouse
const spot = e => { const r = pond.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2]; }; let finger = null;
addEventListener('pointerdown', e => { if (!scene || e.target !== pond || finger !== null || e.button > 0) return; finger = e.pointerId; try { pond.setPointerCapture(finger); } catch {} const mouse = e.pointerType === 'mouse'; if (scene.press(...spot(e), mouse ? 1 : 1.35, mouse) === 'frog') msg.textContent = 'He jumped in to look for your page.'; });
addEventListener('pointermove', e => { if (!scene || (finger === null ? e.pointerType !== 'mouse' : e.pointerId !== finger)) return; scene.move(...spot(e), e.pointerType === 'mouse'); });
const lift = e => { if (finger === null || e.pointerId !== finger) return; finger = null; scene?.release(); }; addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
document.documentElement.addEventListener('pointerleave', () => { if (finger === null) scene?.leave(); });
addEventListener('contextmenu', e => { if (e.target === pond && e.pointerType !== 'mouse') e.preventDefault(); });

// ---- start, and start again one level lower if this device can't keep up, or afresh if the phone took the picture's memory away
const main = import('./main.js?v=14');
function begin() {
  if (level < 0) return main.then(() => give('The 3D pond closed this page last time, so here is the still one.')); const mine = pond; document.body.classList.toggle('light', level < 3); trying(level);
  mine.addEventListener('webglcontextlost', () => { if (mine === pond) again(level); });
  return main.then(m => m.start(mine, { day, found, sound: hear, level, speed: window.__speed, weak: l => { keep('pond-limit-2', l + ':' + Date.now() + ':slow'); again(l); } }))
    .then(s => { if (mine !== pond) return s.stop(); scene = s; window.pond = s; s.setDay(day); document.body.classList.add('live'); window.__ready = 1; setTimeout(calmDown, 6000); })
    .catch(e => { if (mine === pond) give(e); });
}
function again(l) {
  const old = scene, fresh = pond.cloneNode(); scene = null; finger = null; level = l; document.body.classList.remove('live'); pond.replaceWith(fresh); pond = fresh; try { old?.stop(); } catch {}
  if (++tries > 5) return; const go = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', go); setTimeout(begin, 60); } }; document.addEventListener('visibilitychange', go); go();
}
function give(e) {                                                // no WebGL 2: keep the picture, and offer the cartoon pond
  console.error(e); calmDown(); pond.remove(); $('sound').remove(); const a = document.createElement('p'); a.id = 'sorry'; a.innerHTML = level < 0 ? 'The 3D pond crashed here last time, so this is a still picture. <a href="/?level=0">Try the 3D one again</a> or <a href="/cartoon.html">see the cartoon one</a>.' : 'This browser can\'t draw the 3D pond. <a href="/cartoon.html">See the cartoon one</a>'; $('time').after(a); window.__ready = 1;
}
begin().then(() => { if (loud && scene && !saver) setTimeout(() => fetch('/assets/audio/water.mp3?v=8').catch(() => {}), 1200); });
