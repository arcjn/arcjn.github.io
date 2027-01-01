// Every sound is made here from sine waves and noise. No recordings, nothing to download.
// Water sounds are mostly bubbles ringing: each one is a short sine that rises in pitch as it dies.
const DAY = [146.83, 164.81, 185.00, 220.00, 246.94], NIGHT = [146.83, 174.61, 196.00, 220.00, 261.63];       // D major and D minor pentatonic: any two notes sound fine together
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), rnd = (a, b) => a + (b - a) * Math.random();

export function makeSound(ctx, { day = true, on = true } = {}) {
  const out = ctx.createGain(), squash = ctx.createDynamicsCompressor(), wet = ctx.createGain(), room = ctx.createConvolver(); squash.threshold.value = -14; squash.ratio.value = 4; out.gain.value = on ? .85 : 0; out.connect(squash).connect(ctx.destination);
  const sr = ctx.sampleRate, buf = (sec, fn, ch = 1) => { const b = ctx.createBuffer(ch, sr * sec | 0, sr); for (let c = 0; c < ch; c++) { const d = b.getChannelData(c), f = fn(); for (let i = 0; i < d.length; i++) d[i] = f(i / sr, i / d.length); } return b; };
  room.buffer = buf(2.8, () => { let l = 0; return t => { l += (Math.random() * 2 - 1 - l) * (.10 + .5 * Math.exp(-t * 2.2)); return l * Math.exp(-t * 2.3) * Math.min(1, t * 120); }; }, 2); wet.gain.value = .55; wet.connect(room).connect(out);
  const pink = buf(5, () => { let a = 0, b = 0, c = 0; return () => { const w = Math.random() * 2 - 1; a = .997 * a + w * .030; b = .96 * b + w * .075; c = .57 * c + w * .25; return (a + b + c + w * .05) * .55; }; });
  { const d = pink.getChannelData(0), n = sr * .25 | 0; for (let i = 0; i < n; i++) { const k = i / n; d[i] = d[i] * k + d[d.length - n + i] * (1 - k); } }                     // joins up when it loops
  const loop = (type, f, q) => { const s = ctx.createBufferSource(), g = ctx.createGain(), b = ctx.createBiquadFilter(); s.buffer = pink; s.loop = true; s.loopEnd = 4.75; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g); s.start(0, Math.random() * 4); return { g, b }; };
  const lap = loop('lowpass', 430, .3), glitter = loop('bandpass', 1900, .6), swish = loop('bandpass', 620, .7); lap.g.connect(out); glitter.g.connect(out); swish.g.connect(out); swish.g.connect(wet);
  const pan = x => { const p = ctx.createStereoPanner(); p.pan.value = clamp(x * .42, -.8, .8); return p; };
  const tone = (f0, f1, t, dur, peak, to, attack = .003) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(1e-4, t + dur); o.connect(g).connect(to); o.start(t); o.stop(t + dur + .02); };
  const puff = (type, f0, f1, t, dur, peak, to, q = .7) => { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = pink; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + .004); g.gain.exponentialRampToValueAtTime(1e-4, t + dur); s.connect(b).connect(g).connect(to); s.start(t, Math.random() * 4); s.stop(t + dur + .02); };
  const bubble = (t, f, peak, to) => tone(f, f * rnd(1.2, 1.7), t, rnd(.035, .09), peak, to);
  let scale = day ? DAY : NIGHT, last = -1, next = ctx.currentTime, wave = ctx.currentTime, alive = on;
  const place = (x, loud = 1) => { const p = pan(x), w = ctx.createGain(), g = ctx.createGain(); g.gain.value = loud; w.gain.value = .5; g.connect(p); p.connect(out); p.connect(w).connect(wet); return g; };
  function note(x, loud) {                                                                            // left is low, right is high
    let i = Math.round(clamp(x / 2.4 * .5 + .5) * 11); if (i === last) i += i < 11 ? 1 : -1; last = i; const t = ctx.currentTime + .004, f = scale[i % 5] * 2 ** Math.floor(i / 5) * 1.0, to = place(x), a = loud * (.30 - .010 * i);
    tone(f, f, t, 2.3, a, to, .006); tone(f * 2, f * 2, t, 1.1, a * .30, to, .004); tone(f * 3.01, f * 3.01, t, .32, a * .12, to, .002); puff('bandpass', f * 5, f * 4, t, .03, a * .25, to, 1.2);
  }
  const play = {
    tap: (v, x) => { note(x, .8); bubble(ctx.currentTime + .01, rnd(500, 800), .05, place(x)); },
    drop: (v, x) => note(x, .48),
    pellet: (v, x) => { const p = place(x, 5.5); tone(rnd(1500, 2300), rnd(2300, 3000), ctx.currentTime, .035, .022, p); puff('highpass', 2500, 3500, ctx.currentTime, .03, .020, p); },
    nibble: (v, x) => { const p = place(x, 3.6), t = ctx.currentTime; tone(rnd(330, 460), rnd(620, 880), t, .055, .11, p); puff('bandpass', 1300, 800, t, .05, .05, p); },
    bump: (v, x) => { const p = place(x, 2.6), t = ctx.currentTime, a = .10 + .34 * v; tone(168, 118, t, .17, a, p); tone(262, 205, t, .10, a * .45, p); tone(437, 360, t, .05, a * .16, p); puff('lowpass', 900, 300, t, .06, a * .5, p); },
    dunk: (v, x) => { const p = place(x, 2.3), t = ctx.currentTime; puff('bandpass', 700, 260, t, .28, .30, p); tone(150, 88, t, .20, .22, p); for (let i = 0; i < 5; i++) bubble(t + .10 + rnd(0, .35), rnd(280, 720), .05, p); },
    splash: (v, x) => { const p = place(x, 1.9), t = ctx.currentTime; puff('bandpass', 1500, 380, t, .30, .62 * v, p, .5); puff('highpass', 2600, 4200, t + .01, .42, .17 * v, p); tone(300, 92, t, .15, .42 * v, p); tone(165, 430, t + .085, .13, .36 * v, p); for (let i = 0, n = 5 + 9 * v | 0; i < n; i++) bubble(t + .12 + rnd(0, .7) * rnd(.2, 1), rnd(260, 1150), .075 * v * rnd(.3, 1), p); }
  };
  // the pond when nothing happens: a slow lapping, and now and then a bubble
  const idle = (until = ctx.currentTime + .6) => {
    while (wave < until) { const d = rnd(1.6, 3.6), up = wave + d * .45; lap.g.gain.linearRampToValueAtTime(rnd(.055, .105), up); lap.g.gain.linearRampToValueAtTime(rnd(.020, .040), wave + d); glitter.g.gain.linearRampToValueAtTime(rnd(.007, .014), up); glitter.g.gain.linearRampToValueAtTime(.003, wave + d); wave += d; }
    while (next < until) { const n = Math.random() < .3 ? 3 : 1, x = rnd(-2, 2), p = place(x); for (let i = 0; i < n; i++) bubble(next + i * rnd(.05, .12), rnd(420, 1250), rnd(.006, .020), p); next += rnd(.35, 1.9); }
  };
  lap.g.gain.setValueAtTime(0, ctx.currentTime); glitter.g.gain.setValueAtTime(0, ctx.currentTime);
  const timer = ctx.startRendering ? 0 : setInterval(() => { if (alive && ctx.state === 'running') idle(); }, 250);
  return {
    play(name, v = 1, x = 0) { if (!alive || (ctx.state !== 'running' && !ctx.startRendering)) return; if (name === 'drag') { swish.g.gain.setTargetAtTime(clamp(v / 1.8) ** 1.4 * .34, ctx.currentTime, .07); swish.b.frequency.setTargetAtTime(430 + 520 * clamp(v / 1.8), ctx.currentTime, .1); } else play[name]?.(v, x); },
    idle, setDay(d) { scale = d ? DAY : NIGHT; }, setOn(v) { alive = v; if (v) next = wave = Math.max(ctx.currentTime, 0) + .05; out.gain.setTargetAtTime(v ? .85 : 0, ctx.currentTime, .12); }, stop() { clearInterval(timer); }
  };
}
