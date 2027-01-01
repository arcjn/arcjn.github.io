// Hands on the pond: press the frog and he jumps, push the 404 and it floats off, hold still over the water and the koi come to eat.
// There are no words on the picture. The first touch also wakes the sound; the speaker in the corner turns it off.
const $ = id => document.getElementById(id), pond = $('pond'), msg = $('msg');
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

// ---- sound: browsers only allow it after a touch, a click or a key
let ctx = null, sound = null, loud = read('pond-sound') !== 'off'; const maker = import('./sound.js?v=8').catch(() => null);
const wake = () => {
  if (!loud || document.hidden) return; const Audio = window.AudioContext || window.webkitAudioContext; if (!Audio) return;
  if (!ctx) { ctx = new Audio(); maker.then(m => { if (m) { sound = m.makeSound(ctx, { day, on: loud }); window.__sound = sound; } }); } if (ctx.state !== 'running') ctx.resume().catch(() => {});
};
for (const e of ['pointerdown', 'pointerup', 'keydown']) addEventListener(e, wake);
document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : loud && ctx.resume().catch(() => {}); });
const hear = (name, v, x) => sound?.play(name, v, x);

const label = () => { $('time').setAttribute('aria-label', day ? 'Switch to night' : 'Switch to day'); $('sound').setAttribute('aria-label', loud ? 'Turn sound off' : 'Turn sound on'); document.body.classList.toggle('night', !day); document.body.classList.toggle('quiet', !loud); $('still').src = `/assets/${day ? 'day' : 'night'}.jpg`; };
const found = () => { msg.textContent = FINDS[n++ % FINDS.length]; };
const jump = () => { if (!scene) return found(); if (scene.dive()) msg.textContent = 'He jumped in to look for your page.'; };
label();

$('time').addEventListener('click', () => { day = !day; keep('pond-time', day ? 'day' : 'night'); label(); scene?.setDay(day); sound?.setDay(day); });
$('sound').addEventListener('click', () => { loud = !loud; keep('pond-sound', loud ? 'on' : 'off'); label(); wake(); sound?.setOn(loud); });
$('dive').addEventListener('click', jump);

// ---- one finger or the mouse
const spot = e => { const r = pond.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2]; }; let finger = null;
pond.addEventListener('pointerdown', e => { if (!scene || finger !== null || e.button > 0) return; finger = e.pointerId; try { pond.setPointerCapture(finger); } catch {} const mouse = e.pointerType === 'mouse'; if (scene.press(...spot(e), mouse ? 1 : 1.35, mouse) === 'frog') msg.textContent = 'He jumped in to look for your page.'; });
addEventListener('pointermove', e => { if (!scene || (finger === null ? e.pointerType !== 'mouse' : e.pointerId !== finger)) return; scene.move(...spot(e), e.pointerType === 'mouse'); });
const lift = e => { if (finger === null || e.pointerId !== finger) return; finger = null; scene?.release(); }; addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
document.documentElement.addEventListener('pointerleave', () => { if (finger === null) scene?.leave(); });
pond.addEventListener('contextmenu', e => { if (e.pointerType !== 'mouse') e.preventDefault(); });

import('./main.js?v=8').then(m => m.start(pond, { day, found, sound: hear })).then(s => { scene = s; window.pond = s; if (day !== startDay()) s.setDay(day); document.body.classList.add('live'); window.__ready = 1; if (loud) setTimeout(() => fetch('/assets/audio/water.mp3?v=8').catch(() => {}), 1200); })
  .catch(e => {                                                   // no WebGL 2: keep the picture, and offer the cartoon pond
    console.error(e); pond.remove(); $('sound').remove(); const a = document.createElement('p'); a.id = 'sorry'; a.innerHTML = 'This browser can\'t draw the 3D pond. <a href="/cartoon.html">See the cartoon one</a>'; $('time').after(a); window.__ready = 1;
  });
