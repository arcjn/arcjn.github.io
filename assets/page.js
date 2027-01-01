// Clicks, taps, and the switch between day and night. There are no words on the picture: click the frog and he jumps.
const $ = id => document.getElementById(id), pond = $('pond'), msg = $('msg');
const FINDS = [                                                   // read out by screen readers
  'He found a boot. Wrong size, and still not your page.',
  "He found a teapot. That's error 418, and you have error 404.",
  'He found a message in a bottle. It says "Page moved" and doesn\'t say where.',
  'He found a carp who has lived here nine years and never heard of that page.'
];
let n = 0, scene = null;
const saved = () => { try { return localStorage.getItem('pond-time'); } catch { return null; } };
const startDay = () => location.hash === '#day' || (location.hash !== '#night' && saved() !== 'night');
let day = startDay();

const label = () => { $('time').setAttribute('aria-label', day ? 'Switch to night' : 'Switch to day'); document.body.classList.toggle('night', !day); $('still').src = `/assets/${day ? 'day' : 'night'}.jpg`; };
const found = () => { msg.textContent = FINDS[n++ % FINDS.length]; };
const jump = () => { if (!scene) return found(); if (scene.dive()) msg.textContent = 'He jumped in to look for your page.'; };
label();

$('time').addEventListener('click', () => { day = !day; try { localStorage.setItem('pond-time', day ? 'day' : 'night'); } catch {} label(); scene?.setDay(day); });
$('dive').addEventListener('click', jump);

const spot = e => { const r = pond.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2]; };
pond.addEventListener('pointerdown', e => { if (!scene) return; const p = spot(e); if (scene.onFrog(...p, e.pointerType === 'mouse' ? 1 : 1.35)) jump(); else scene.tap(...p); });
addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || !scene) return; const p = spot(e); scene.pointer(...p); pond.style.cursor = scene.onFrog(...p) ? 'pointer' : ''; });

import('./main.js?v=6').then(m => m.start(pond, { day, found })).then(s => { scene = s; window.pond = s; if (day !== startDay()) s.setDay(day); document.body.classList.add('live'); window.__ready = 1; })
  .catch(e => {                                                   // no WebGL 2: keep the picture, and offer the cartoon pond
    console.error(e); pond.remove(); const a = document.createElement('p'); a.id = 'sorry'; a.innerHTML = 'This browser can\'t draw the 3D pond. <a href="/cartoon.html">See the cartoon one</a>'; $('time').after(a); window.__ready = 1;
  });
