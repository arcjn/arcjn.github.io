// The pond's sound is real water. Every drop, splash and slosh is a piece of a recording, softened a little; nothing is synthesised.
// Where the recordings come from: audio/CREDITS.txt. Nothing plays before the first touch.
const CUT = {drop_a:[0.12,0.228],drop_b:[0.508,0.227],drop_c:[0.895,0.227],drip_a:[1.282,0.2],drip_b:[1.642,0.2],drip_c:[2.002,0.2],drip_d:[2.362,0.2],blup_a:[2.722,0.275],blup_b:[3.157,0.176],dive_a:[3.4929,1.605],dive_b:[5.258,1.621],out_a:[7.0393,1.212],out_b:[8.4108,1.569],slosh_a:[10.1393,1.3],slosh_b:[11.5993,1.3],slosh_c:[13.0593,1.3],slosh_d:[14.5193,1.3],bob_a:[15.9793,0.72],bob_b:[16.8593,0.73]};                                                                                    // [start, length] in water.mp3
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), rnd = (a, b) => a + (b - a) * Math.random();

export function makeSound(ctx, { day = true, on = true, base = new URL('audio/', import.meta.url).href } = {}) {
  const live = !ctx.startRendering, out = ctx.createGain(), soft = ctx.createBiquadFilter(), calm = ctx.createDynamicsCompressor(); soft.type = 'lowpass'; soft.frequency.value = 6500; soft.Q.value = .4; calm.threshold.value = -20; calm.knee.value = 18; calm.ratio.value = 3; calm.attack.value = .004; out.gain.value = on ? 1 : 0; out.connect(soft).connect(calm).connect(ctx.destination);
  const load = n => fetch(base + n + '.mp3?v=8').then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => { const p = ctx.decodeAudioData(b, ok, no); p && p.catch && p.catch(() => {}); }));
  let water = null, alive = on, isDay = day, slid = -9, early = null; const last = {}, beds = {};
  // backgrounds fade in slowly, and change slowly between day and night
  const LEVEL = { brook: [.095, .070], birds: [.080, 0], crickets: [0, .038] }, ROUND = { brook: 22, birds: 44, crickets: 18 };      // loudness [day, night], and seconds before each one comes round again
  const bed = (n, b) => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.loop = true; s.loopStart = .3; s.loopEnd = .3 + ROUND[n]; g.gain.value = 0; s.connect(g).connect(out); s.start(0, rnd(.3, 12)); g.gain.setTargetAtTime(LEVEL[n][isDay ? 0 : 1], ctx.currentTime + .1, 1.6); beds[n] = g; };
  const ready = Promise.all([load('water').then(b => { water = b; if (early && performance.now() - early.at < 900) play[early.name]?.(early.v, early.x); }), ...Object.keys(LEVEL).map(n => load(n).then(b => bed(n, b)))]).catch(e => console.warn('sound', e));

  function cut(kind, loud, x = 0, r0 = .94, r1 = 1.07, wait = 0, tone = 0) {                         // one piece of a recording, never the same one twice running
    if (!water) return; const all = Object.keys(CUT).filter(k => k.startsWith(kind + '_')); let k; do k = all[Math.random() * all.length | 0]; while (all.length > 1 && k === last[kind]); last[kind] = k;
    const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(), [a, l] = CUT[k]; s.buffer = water; s.playbackRate.value = rnd(r0, r1); g.gain.value = loud * rnd(.85, 1.1); if (p.pan) p.pan.value = clamp(x * .30, -.6, .6); let end = s; if (tone) { end = ctx.createBiquadFilter(); end.type = 'lowpass'; end.frequency.value = tone; end.Q.value = .3; s.connect(end); } end.connect(g).connect(p).connect(out); s.start(ctx.currentTime + wait, a, l + .05);
  }
  const play = {
    tap: (v, x) => cut('drop', .20, x, .80 + .05 * clamp(x, -2, 2), .96 + .05 * clamp(x, -2, 2)),      // a touch on the water: one drop, a little deeper on the left
    drop: (v, x) => cut('drip', .085, x, .80, .92),
    pellet: (v, x) => cut('drip', .030, x, 1.10, 1.45),
    nibble: (v, x) => cut('blup', .085, x, .82, 1.12),
    bump: (v, x) => cut('bob', .06 + .12 * v, x, .90, 1.08),
    dunk: (v, x) => { cut('bob', .20, x, .92, 1.02); cut('slosh', .10, x, .9, 1.05, .05); },
    splash: (v, x) => v > .9 ? cut('dive', .36, x, .94, 1.03) : cut('out', .17 * v / .6, x, .95, 1.05),
    drag: (v, x) => { const t = ctx.currentTime, gap = .62 - .22 * clamp(v / 1.6); if (v > .16 && t - slid > gap) { slid = t; cut('slosh', clamp(v / 1.6) * .10 + .012, x || 0, .82 + .18 * clamp(v / 1.6), 1.0 + .22 * clamp(v / 1.6)); } }
  };
  return {
    ready, play(name, v = 1, x = 0) { if (!alive) return; if (!water) { if (name !== 'drag') early = { name, v, x, at: performance.now() }; return; } if (ctx.state === 'running' || !live) play[name]?.(v, x); },
    setDay(d) { isDay = d; for (const n in beds) beds[n].gain.setTargetAtTime(LEVEL[n][d ? 0 : 1], ctx.currentTime, 1.3); },
    setOn(v) { alive = v; out.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, .18); }
  };
}
