// The koi: how they steer, bend, beat their tails, glide, and come up to eat. Plain numbers in, plain numbers out; main.js draws the result.
//
// A real fish doesn't turn like a car or a toy. It bends its head into the turn, and that bend runs down the body to the tail as it swims through it.
// The tail beat is a wave that grows towards the tail, and it is the only thing that pushes: no beat, no speed. Between kicks it glides and slows down.
// Lengths inside a fish are in body lengths, everything else in metres and seconds. Turning is measured as bend: radians per body length.
export const JOINTS = 12, ROW = 16;                              // points along the spine, and texels per fish in `pose`
const TAU = Math.PI * 2, H = 1 / (JOINTS - 1), PIVOT = .34;      // PIVOT: the point just behind the head that the fish turns about
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const wrap = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const SWAY = s => .022 - .094 * s + .187 * s * s;              // how far each part of a carp swings to the side, nose to tail, at full effort
const GIVE = Array.from({ length: JOINTS }, (_, i) => { const s = i * H; return ease(.12, .34, s) * (1 - .35 * ease(.80, 1, s)); });      // the skull doesn't bend, the middle does
const WIDE = [[1, .060], [3, .078], [5, .078], [7, .050], [9, .026]];                            // half width at a few joints, to keep them from swimming through each other

export function makeKoi({ count, depth, length = [.36, .47], tones = () => .4, random, rocks = [], ring = () => {}, sound = () => {}, bubble = () => {} }) {
  const R = (a, b) => a + (b - a) * random(), pose = new Float32Array(count * ROW * 4);
  const fish = Array.from({ length: count }, (_, i) => ({
    i, x: R(-.8, .8), z: R(1.1, 2.2), y: -lerp(depth[0], depth[1], (i + .5) / count), base: lerp(depth[0], depth[1], (i + .5) / count), len: R(...length), yaw: R(0, TAU), tone: tones(i),
    v: R(.08, .2), k: 0, kv: 0, bend: new Float32Array(JOINTS), phase: R(0, TAU), beat: 1, effort: .3, vy: 0, pitch: 0, lift: 0, roll: 0, flash: 0,
    mode: 'glide', until: R(.2, 1.5), w1: R(.55, .95), w2: R(1.3, 2.1), p1: R(0, TAU), p2: R(0, TAU), ox: R(-.5, .5), oz: R(-.3, .3), scull: R(0, TAU), breath: R(0, TAU), spread: .6, lean: 0,
    gape: 0, flare: 0, eat: null, think: 0, sip: R(4, 16), full: 0, sx: 0, sz: 0, flee: 0, side: random() < .5 ? -1 : 1
  }));

  // ---- the spine: start at the pivot, walk to the nose and to the tail, adding up the bend; then lay the tail wave over it
  const th = new Float32Array(JOINTS), px = new Float32Array(JOINTS), pz = new Float32Array(JOINTS), pivot = PIVOT / H;
  function shape(f) {
    const at = f.i * ROW * 4, i0 = Math.floor(pivot), fr = pivot - i0, q = i => f.bend[i] * GIVE[i];
    th[i0] = q(i0) * fr * H; th[i0 + 1] = -q(i0 + 1) * (1 - fr) * H; for (let i = i0 - 1; i >= 0; i--) th[i] = th[i + 1] + (q(i) + q(i + 1)) * .5 * H; for (let i = i0 + 2; i < JOINTS; i++) th[i] = th[i - 1] - (q(i) + q(i - 1)) * .5 * H;
    px[i0] = Math.sin(th[i0] * .5) * fr * H; pz[i0] = Math.cos(th[i0] * .5) * fr * H; px[i0 + 1] = -Math.sin(th[i0 + 1] * .5) * (1 - fr) * H; pz[i0 + 1] = -Math.cos(th[i0 + 1] * .5) * (1 - fr) * H;
    for (let i = i0 - 1; i >= 0; i--) { const a = (th[i] + th[i + 1]) * .5; px[i] = px[i + 1] + Math.sin(a) * H; pz[i] = pz[i + 1] + Math.cos(a) * H; } for (let i = i0 + 2; i < JOINTS; i++) { const a = (th[i] + th[i - 1]) * .5; px[i] = px[i - 1] - Math.sin(a) * H; pz[i] = pz[i - 1] - Math.cos(a) * H; }
    for (let i = 0; i < JOINTS; i++) {
      const s = i * H, p = f.phase - TAU * s * 1.02, w = f.effort * SWAY(s) * Math.sin(p), dw = f.effort * ((-.094 + .374 * s) * Math.sin(p) - SWAY(s) * TAU * 1.02 * Math.cos(p)), a = th[i], up = ease(.44, 0, s), o = at + i * 4;
      pose[o] = px[i] + Math.cos(a) * w; pose[o + 1] = pz[i] - Math.sin(a) * w; pose[o + 2] = a - Math.atan(dw); pose[o + 3] = f.lift * up * up * .085;
    }
    const o = at + JOINTS * 4, sc = (1 - ease(.25, .8, f.v / f.len)) * .85 + .10; pose[o] = f.gape; pose[o + 1] = f.flare; pose[o + 2] = clamp(f.spread - f.lean); pose[o + 3] = clamp(f.spread + f.lean);
    pose[o + 4] = Math.sin(f.scull) * sc; pose[o + 5] = Math.sin(f.scull + 2.5) * sc; pose[o + 6] = clamp(.45 + .5 * Math.abs(f.k) + .4 * f.spread - .25 * f.v / f.len); pose[o + 7] = f.flash; pose[o + 8] = f.tone;
  }
  // where a joint is in the pond
  const part = (f, i, out) => { const o = (f.i * ROW + i) * 4, c = Math.cos(f.yaw), s = Math.sin(f.yaw), x = pose[o] * f.len, z = pose[o + 1] * f.len * Math.cos(f.pitch); out[0] = f.x + x * c + z * s; out[1] = f.z - x * s + z * c; return out; };
  const M = [0, 0, 0], mouth = f => { const o = f.i * ROW * 4, z = pose[o + 1] + .012 + .02 * f.gape, y = pose[o + 3] - .004, c = Math.cos(f.pitch), s = Math.sin(f.pitch), fw = (z * c - y * s) * f.len, sd = pose[o] * f.len; M[0] = f.x + Math.sin(f.yaw) * fw + Math.cos(f.yaw) * sd; M[1] = f.y + (y * c + z * s) * f.len; M[2] = f.z + Math.cos(f.yaw) * fw - Math.sin(f.yaw) * sd; return M; };

  // ---- one meal: swim over, rise with the head tipped up, open, draw the food in with the water, shut, chew, sink away
  function eating(f, food, now, dt, go) {
    const e = f.eat, c = e.c, t = now - e.t, m = mouth(f), dx = c.x - m[0], dz = c.z - m[2], d = Math.hypot(dx, dz), a = wrap(Math.atan2(c.x - f.x, c.z - f.z) - f.yaw);
    if (e.stage === 'go' || e.stage === 'rise') if (!c.sip && (!food.includes(c) || c.y < -.05 || (c.by && c.by !== f))) { f.eat = null; f.think = now + R(.05, .3); return; }
    if (e.stage === 'go') {
      if (now < e.loop) { go.bend = f.side * 1.5; go.speed = .30; go.y = -.13; return; }                                       // missed it: carry on round in a curve and come back
      go.bend = Math.abs(a) < 1.45 ? clamp(2.2 * Math.sin(a) * f.len / Math.max(d + .10, .22), -2.3, 2.3) : Math.sign(a) * 2.3; go.speed = clamp(.20 + d * .85, .24, .62) * lerp(.55, 1, ease(1.3, .3, Math.abs(a))); go.y = -lerp(.10, .17, ease(.3, .9, d)); go.quick = 1;
      if (d < .30 && Math.abs(a) < .75) { e.stage = 'rise'; e.t = now; } else if (d < .16 && Math.abs(a) > 1.1) { f.side = -Math.sign(a) || 1; e.loop = now + R(.45, .8); }
    } else if (e.stage === 'rise') {
      go.bend = clamp(2.4 * Math.sin(a) * f.len / Math.max(d + .12, .20), -2, 2); go.speed = clamp(.06 + d * 1.35, .07, .38); go.up = .50 * ease(.30, .07, d); go.lift = ease(.24, .05, d); go.y = f.y + (c.y - .004 - m[1]); go.quick = 1; go.brake = ease(1.0, 1.8, f.v / go.speed);
      f.gape += (.16 * ease(.10, .05, d) - f.gape) * Math.min(1, dt * 9);
      if (d < .034 + .012 * (f.v > .1) && Math.abs(c.y - m[1]) < .030) { e.stage = 'gulp'; e.t = now; e.x = c.x; e.z = c.z; e.y = c.y; e.r = c.r; c.by = f; e.slip = !c.sip && random() < .12; e.rung = false; }
      else if (t > 2.2 || (Math.abs(a) > 1.15 && d > .05)) { e.stage = 'go'; f.side = -Math.sign(a) || 1; e.loop = now + R(.3, .7); }
    } else if (e.stage === 'gulp') {
      const open = ease(0, .075, t) * (1 - ease(.13, .27, t)); f.gape = Math.max(open, f.gape - dt * 6); f.flare = ease(.07, .19, t) * (1 - ease(.24, .46, t)); go.up = .50 * (1 - .5 * ease(.16, .46, t)); go.lift = 1 - .6 * ease(.18, .46, t); go.speed = .09; go.y = f.y + (-.004 - m[1]) * (1 - ease(.14, .3, t)) - .05 * ease(.16, .4, t); go.quick = 1; go.bend = f.k * .6;
      if (!e.rung && t > .05) { e.rung = true; ring(m[0], m[2], c.sip ? .11 : .070); sound('nibble', c.sip ? .7 : 1, m[0]); }
      if (!e.done) { const u = clamp((t - .025) / .095), k = u * u; if (e.slip && t > .05) { const q = Math.hypot(c.x - f.x, c.z - f.z) || 1; c.vx = (c.x - f.x) / q * .22; c.vz = (c.z - f.z) / q * .22; c.by = null; e.done = true; e.missed = true; }                 // now and then it bobs away on the wave he makes
        else { c.x = lerp(e.x, m[0] - Math.sin(f.yaw) * .012, k); c.z = lerp(e.z, m[2] - Math.cos(f.yaw) * .012, k); if (!c.sip) { c.y = lerp(e.y, m[1], k); c.r = e.r * (1 - .35 * k); } if (u >= 1) { e.done = true; if (!c.sip) { food.splice(food.indexOf(c), 1); f.full = now; for (let q = food.length; q--;) { const o = food[q]; if (o.wet && !o.by && Math.hypot(o.x - m[0], o.z - m[2]) < .030) food.splice(q, 1); } } } } }
      if (t > .34) { if (e.missed) { e.stage = 'go'; e.t = now; e.missed = e.done = false; return; } e.stage = 'chew'; e.t = now; e.len = R(.45, .95); e.next = null; f.side = random() < .5 ? -1 : 1; if (random() < .5) bubble(m[0], m[2]); }
    } else {                                                                                                  // chewing: the jaw and the gill covers work, one after the other
      const w = TAU * 2.5 * t, fade = 1 - ease(e.len * .55, e.len, t); f.gape = .26 * Math.max(0, Math.sin(w - .6)) * fade; f.flare = .5 * Math.max(0, Math.sin(w - 1.9)) * fade;
      const more = food.some(o => o.wet && o.y > -.03 && !o.by && Math.hypot(o.x - m[0], o.z - m[2]) < .30); go.y = more ? -.085 : -.15; go.speed = more ? .10 : .16; go.bend = f.side * (more ? .5 : .9); go.up = more ? .12 * fade : 0;
      if (t > (more ? .16 + e.len * .22 : e.len)) { f.eat = null; f.think = now; }
    }
  }

  const A = [0, 0], B = [0, 0], go = {};
  function move(now, dt, env) {
    const { food, home, scare, sx = 1 } = env, startled = now - scare.t, hungry = food.some(c => c.wet && c.y > -.03 && !c.by);
    for (const f of fish) {
      go.bend = 0; go.speed = 0; go.y = -f.base; go.up = 0; go.lift = 0; go.brake = 0; go.quick = 0; go.coast = true;
      const near = Math.hypot(f.x - scare.x, f.z - scare.z);
      if (startled >= 0 && startled < .05 && near < 2.6 && !f.flee) { f.flee = now; f.side = Math.sign(wrap(Math.atan2(f.x - scare.x, f.z - scare.z) - f.yaw)) || 1; if (f.eat?.c.by === f) f.eat.c.by = null; f.eat = null; }
      const since = f.flee ? now - f.flee - near * .05 : 99; if (since > 1.25) f.flee = 0;
      if (f.flee && since > 0) {                                                                              // frightened: fold up like a C, then shoot away
        const a = wrap(Math.atan2(f.x - scare.x, f.z - scare.z) - f.yaw); go.bend = since < .09 ? f.side * 3.6 : clamp(a * 2.2, -2.6, 2.6); go.speed = since < .09 ? f.v : lerp(1.0, .35, ease(.5, 1.25, since)); go.y = -Math.min(.42, f.base + .10); go.quick = 4; go.coast = false;
      } else {
        if (!f.eat && now > f.think && hungry) {
          let best = null, bd = 9; const m = mouth(f); for (const c of food) if (c.wet && c.y > -.03 && !c.by) { const a = Math.abs(wrap(Math.atan2(c.x - f.x, c.z - f.z) - f.yaw)); let d = Math.hypot(c.x - m[0], c.z - m[2]) + a * .10; for (const o of fish) if (o !== f && o.eat && o.eat.c === c) d += .5; if (d < bd) { bd = d; best = c; } }
          f.think = now + R(.2, .5); if (best && bd < 4.5) f.eat = { c: best, stage: 'go', t: now, loop: 0 };
        }
        if (!f.eat && !hungry && now > f.sip) { f.sip = now + R(18, 42); const d = .55; f.eat = { c: { x: f.x + Math.sin(f.yaw) * d, z: Math.min(2.5, f.z + Math.cos(f.yaw) * d), y: 0, r: 0, sip: true }, stage: 'go', t: now, loop: 0 }; }        // comes up to sip at nothing in particular, as they do
        if (f.eat) { eating(f, food, now, dt, go); go.coast = false; } else {
          // easy swimming: long uneven curves, leaning towards the others when it strays, and the same way round as they go
          f.gape += (.05 + .05 * Math.sin(f.breath) - f.gape) * Math.min(1, dt * 5); f.flare += (.10 + .12 * Math.sin(f.breath - 1.1) - f.flare) * Math.min(1, dt * 5);
          const keen = ease(7, 1, now - f.full), hx = home.x + f.ox * sx - f.x, hz = home.z + f.oz - f.z, far = Math.hypot(hx, hz), a = wrap(Math.atan2(hx, hz) - f.yaw), pull = ease(.15, .62, far); let mx = 0, mz = 0; for (const o of fish) if (o !== f) { mx += Math.sin(o.yaw); mz += Math.cos(o.yaw); } const along = wrap(Math.atan2(mx, mz) - f.yaw) * Math.hypot(mx, mz) / count;
          const roam = 1.0 * Math.sin(now * f.w1 + f.p1) + .65 * Math.sin(now * f.w2 + f.p2); go.bend = lerp(roam + along * .35, clamp(a * 1.25, -1.5, 1.5) + roam * .35, pull);
          if (now > f.until) { const r = random(); if (f.mode === 'kick') { f.mode = 'glide'; f.until = now + R(.8, 2.2) * (1 - .4 * keen); } else if (f.mode === 'glide' && r < .22 && far < .7 && !keen) { f.mode = 'hover'; f.until = now + R(1.2, 3.2); } else { f.mode = 'kick'; f.until = now + R(1.1, 2.6); f.want = R(.17, .30) * (1 + .5 * keen + .35 * pull); if (random() < .3) { f.ox = clamp(f.ox + R(-.3, .3), -.75, .75); f.oz = clamp(f.oz + R(-.2, .2), -.42, .42); } } }
          go.speed = f.mode === 'kick' ? f.want || .2 : f.mode === 'hover' ? .03 : 0; go.y = -clamp(f.base + .04 * Math.sin(now * .31 + f.i * 2.1) + .03 * Math.sin(now * .13 + f.i), depth[0], depth[1]); if (f.mode === 'hover') { go.bend *= .5; go.brake = .5; }
        }
      }
      // look ahead: bend away from rocks and from whoever is in the way, or slip under them
      let dodge = 0, under = 0; const sn = Math.sin(f.yaw), cs = Math.cos(f.yaw);
      for (const [rx, rz, r] of rocks) { const ex = rx - f.x, ez = rz - f.z, ah = ex * sn + ez * cs, sd = ex * cs - ez * sn, w = r + .13; if (ah > -.05 && ah < .55 + r && Math.abs(sd) < w) dodge += -Math.sign(sd || f.side) * 2.4 * ease(w, w * .3, Math.abs(sd)) * ease(.55 + r, .1 + r * .6, ah); }
      for (const o of fish) if (o !== f) { const ex = o.x - f.x, ez = o.z - f.z, ah = ex * sn + ez * cs, sd = ex * cs - ez * sn, dy = Math.abs(o.y - f.y); if (ah > -.1 && ah < .42 && Math.abs(sd) < .17 && dy < .11) { const w = ease(.42, .1, ah) * ease(.17, .03, Math.abs(sd)) * ease(.11, .05, dy); dodge += -Math.sign(sd || f.side) * 1.5 * w; under += (f.y < o.y || (f.y === o.y && f.i > o.i) ? -.07 : f.eat ? 0 : .05) * w; } }
      if (f.z > 2.0) dodge += clamp(wrap(Math.PI - f.yaw), -1, 1) * 2 * ease(2.0, 2.4, f.z); if (f.z < -2.3) dodge += clamp(wrap(-f.yaw), -1, 1) * 2 * ease(-2.3, -2.6, f.z);
      const top = f.flee ? 3.6 : go.quick ? 2.4 : 1.7, bend = clamp(go.bend + clamp(dodge, -2.6, 2.6), -top, top), w = go.quick > 1 ? 34 : go.quick ? 11 : 5.5;
      f.kv += ((bend - f.k) * w * w - 2 * w * f.kv) * dt; f.k += f.kv * dt;                                       // the bend itself builds up and fades smoothly
      const turn = f.k * (f.v / f.len + .20 + .5 * (go.quick > 1 ? 1 : 0)); f.yaw += turn * dt;
      const run = f.v / f.len + 1.15 + (go.quick > 1 ? 5 : 0); f.bend[0] += (f.k - f.bend[0]) * Math.min(1, dt * 16); for (let i = JOINTS - 1; i > 0; i--) f.bend[i] += (f.bend[i - 1] - f.bend[i]) * Math.min(.9, run * dt / H);      // and runs down the body

      // the tail pushes: faster and wider for more speed, nearly still in a glide
      const need = go.coast && !go.speed ? 0 : go.speed, hard = need > f.v * .92 || go.speed > .3, beat = need ? lerp(.95, 3.3, ease(.10, .95, need)) : .55, push = need ? clamp(need / (.62 * beat * f.len), .15, 1.15) * (hard ? 1 : .35) : .09;
      f.beat += (beat - f.beat) * Math.min(1, dt * 7); f.effort += (Math.max(push, .30 * Math.min(1, Math.abs(f.k) * .4) * (f.v < .1 ? 1 : 0)) - f.effort) * Math.min(1, dt * (push > f.effort ? 6.5 : 3.2) * (go.quick > 1 ? 3 : 1)); f.phase += TAU * f.beat * dt;
      const drive = .62 * f.beat * f.len * Math.max(0, f.effort - .09); f.v += (drive - f.v) * Math.min(1, dt * (drive > f.v ? (go.quick > 1 ? 9 : 3.4) : .62)); f.v -= f.v * go.brake * Math.min(1, dt * 2.8);
      f.x += Math.sin(f.yaw) * f.v * Math.cos(f.pitch) * dt; f.z += Math.cos(f.yaw) * f.v * Math.cos(f.pitch) * dt;

      // up and down, with the nose leading
      const wy = go.quick ? 5.2 : 1.9, ty = Math.min(go.y + under, -.045); f.vy += ((ty - f.y) * wy * wy - 2 * wy * f.vy) * dt; f.vy = clamp(f.vy, -.45, .35); f.y += f.vy * dt;
      const tip = clamp(Math.atan2(f.vy, Math.max(f.v, .13)) * .75, -.45, .45); f.pitch += (Math.max(tip, go.up || -9) * (go.up ? 1 : .85) - f.pitch) * Math.min(1, dt * 6.5); f.lift += (go.lift - f.lift) * Math.min(1, dt * 7);
      f.roll += (clamp(turn * .17, -.28, .28) - f.roll) * Math.min(1, dt * 4); const turning = ease(1.0, 2.4, Math.abs(turn)); f.flash += (turning - f.flash) * Math.min(1, dt * (turning > f.flash ? 10 : 4));
      // breast fins: out to brake, hover and steer, folded along the body at speed
      f.spread += (clamp(lerp(.92, .16, ease(.25, 1.15, f.v / f.len)) + go.brake * .5) - f.spread) * Math.min(1, dt * 5); f.lean += (clamp(f.k * .16, -.32, .32) - f.lean) * Math.min(1, dt * 6); f.scull += TAU * lerp(1.25, .7, ease(.1, .5, f.v / f.len)) * dt; f.breath += TAU * lerp(.75, 1.3, f.effort) * dt;
      shape(f);
    }
    // solid bodies: nobody swims through a rock or through another
    for (const f of fish) for (const [rx, rz, r] of rocks) for (const [j, w] of WIDE) { part(f, j, A); const ex = A[0] - rx, ez = A[1] - rz, l = Math.hypot(ex, ez) + 1e-6, o = r + w * f.len - l; if (o > 0) { f.x += ex / l * o * .6; f.z += ez / l * o * .6; } }
    for (let i = 1; i < count; i++) for (let j = 0; j < i; j++) { const f = fish[i], g = fish[j], dy = f.y - g.y, tall = (f.len + g.len) * .085; if (Math.abs(dy) > tall || Math.hypot(f.x - g.x, f.z - g.z) > .6) continue; let sx_ = 0, sz_ = 0, most = 0;
      for (const [a, wa] of WIDE) { part(f, a, A); for (const [b, wb] of WIDE) { part(g, b, B); const ex = A[0] - B[0], ez = A[1] - B[1], l = Math.hypot(ex, ez) + 1e-6, o = (wa * f.len + wb * g.len) - l; if (o > 0) { sx_ += ex / l * o; sz_ += ez / l * o; most = Math.max(most, o); } } }
      if (most) { const l = Math.hypot(sx_, sz_) + 1e-6, q = most * Math.min(.5, dt * 5) * (1 - Math.abs(dy) / tall * .5), up = Math.min(.5, dt * 3) * most * (dy >= 0 ? 1 : -1); f.x += sx_ / l * q; f.z += sz_ / l * q; g.x -= sx_ / l * q; g.z -= sz_ / l * q; f.y = Math.min(-.045, f.y + up); g.y = Math.min(-.045, g.y - up); } }
  }
  const step = (now, dt, env) => { const n = Math.max(1, Math.ceil(dt / .0125)); for (let k = 1; k <= n; k++) move(now - dt + dt * k / n, dt / n, env); };
  fish.forEach(shape);
  return { fish, pose, step, mouth: f => [...mouth(f)], part: (f, i) => [...part(f, i, A)] };
}
