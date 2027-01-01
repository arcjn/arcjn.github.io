// The words, the buttons and the switch between night and day.
const $ = id => document.getElementById(id), pond = $('pond'), msg = $('msg'), START = msg.textContent;
const FINDS = [
  'He found a boot. Wrong size, and still not your page.',
  "He found a teapot. That's error 418, and you have error 404.",
  'He found a message in a bottle. It says "Page moved" and doesn\'t say where.',
  'He found a carp who has lived here nine years and never heard of that page.'
];
let n = 0, scene = null;
const saved = () => { try { return localStorage.getItem('pond-time'); } catch { return null; } };
let day = location.hash === '#day' || (location.hash !== '#night' && saved() !== 'night');

const label = () => { $('time').textContent = day ? 'Switch to night' : 'Switch to day'; $('still').src = `/assets/${day ? 'day' : 'night'}.jpg`; };
const ready = () => { $('dive').removeAttribute('aria-disabled'); $('dive').textContent = n >= FINDS.length ? 'Start again' : 'Send him again'; };
const found = () => { msg.textContent = FINDS[n++]; ready(); };
label();

$('time').addEventListener('click', () => { day = !day; try { localStorage.setItem('pond-time', day ? 'day' : 'night'); } catch {} label(); scene?.setDay(day); });
$('dive').addEventListener('click', () => {
  if ($('dive').getAttribute('aria-disabled')) return;
  if (n >= FINDS.length) { n = 0; msg.textContent = START; $('dive').textContent = 'Send the frog'; return; }
  if (!scene) return found();
  $('dive').setAttribute('aria-disabled', 'true'); msg.textContent = "He's looking. Give him a second."; scene.dive();
});

const spot = e => { const r = pond.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2]; };
pond.addEventListener('pointerdown', e => scene?.tap(...spot(e)));
addEventListener('pointermove', e => { if (e.pointerType === 'mouse') scene?.pointer(...spot(e)); });

import('./main.js?v=3').then(m => m.start(pond, { day, found })).then(s => { scene = s; window.pond = s; if (day !== (location.hash === '#day' || (location.hash !== '#night' && saved() !== 'night'))) s.setDay(day); document.body.classList.add('live'); window.__ready = 1; })
  .catch(e => {                                                   // no WebGL 2: keep the picture, and offer the cartoon pond
    console.error(e); pond.remove(); const a = document.createElement('p'); a.innerHTML = 'This browser can\'t draw the 3D pond. <a href="/cartoon.html" style="color:#ffc873;pointer-events:auto">See the cartoon one</a>'; $('row').after(a); window.__ready = 1;
  });
