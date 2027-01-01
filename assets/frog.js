// The frog: 17 bones, and how he sits, turns, leaps, dives, swims and climbs out again.
// Nothing here is a recorded animation. Feet are planted in the world and the legs are solved to reach them,
// the flight is free fall (9.81 m/s2, constant spin), and under water speed only comes from kicks and is lost to drag.
import * as T from './three.pond.min.js?v=11';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), UP = V(0, 1, 0), G = 9.81;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const SIDES = [1, -1], deg = Math.PI / 180;
const turnTo = a => Math.atan2(Math.sin(a), Math.cos(a));
const yawed = (v, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return V(v.x * c + v.z * s, v.y, v.z * c - v.x * s); };

export function makeFrog({ geometry, skin, weight, joints, material, eye, scale: k, ground, ring, splash, drip }) {
  const J = Object.fromEntries(Object.entries(joints).map(([n, a]) => [n, V(...a)])), flip = (v, s) => V(v.x * s, v.y, v.z);
  const PEL = V(0, .02, -.36), CHE = V(0, .05, -.20), HEA = V(0, .02, .21), COM = V(0, -.01, -.10);
  const len = (a, b) => J[a].distanceTo(J[b]), a1 = len('hip', 'knee'), a2 = len('knee', 'ankle'), a3 = len('ankle', 'foot'), a4 = len('foot', 'toe'), b1 = len('sho', 'elb'), b2 = len('elb', 'wri');

  // ---- bones
  const bones = Array.from({ length: 17 }, () => { const b = new T.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
  const rest = [PEL, CHE, HEA]; for (const s of SIDES) for (const n of ['hip', 'knee', 'ankle', 'foot', 'sho', 'elb', 'wri']) rest.push(flip(J[n], s));
  geometry.setAttribute('skinIndex', new T.BufferAttribute(skin, 4)); geometry.setAttribute('skinWeight', new T.BufferAttribute(weight, 4, true));
  const mesh = new T.SkinnedMesh(geometry, material); mesh.bind(new T.Skeleton(bones, rest.map(p => new T.Matrix4().makeTranslation(-p.x, -p.y, -p.z))), new T.Matrix4());
  mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.boundingSphere = new T.Sphere(V(), 1e3);
  const eyes = SIDES.map(s => { const e = new T.Mesh(eye.geometry, eye.material(s)); e.matrixAutoUpdate = e.matrixWorldAutoUpdate = false; e.frustumCulled = false; e.receiveShadow = true; return e; });

  const M = new T.Matrix4(), frame = (dir, up) => { const z = dir.clone().normalize(), x = up.clone().cross(z); if (x.lengthSq() < 1e-8) x.set(1, 0, 0); x.normalize(); return new T.Matrix4().makeBasis(x, z.clone().cross(x), z); };
  const bend = (pole, line, s) => pole.clone().cross(line).multiplyScalar(s).normalize();          // the side a knee or elbow folds to
  const inv = {}; for (const s of SIDES) {
    const q = n => flip(J[n], s), d = (a, b) => q(b).sub(q(a)), n1 = bend(d('hip', 'knee'), d('hip', 'ankle'), s), n2 = bend(d('sho', 'elb'), d('sho', 'wri'), s);
    inv[s] = [frame(d('hip', 'knee'), n1), frame(d('knee', 'ankle'), n1), frame(d('ankle', 'foot'), UP), frame(d('foot', 'toe'), UP), frame(d('sho', 'elb'), n2), frame(d('elb', 'wri'), n2), frame(d('wri', 'fin'), UP)].map(m => m.invert());
  }
  const set = (i, at, R, sx = 1) => { const m = bones[i].matrixWorld; m.copy(R); if (sx !== 1) m.multiply(M.makeScale(sx, 1, 1)); m.scale(V(k, k, k)).setPosition(at); };
  const soft = Array.from({ length: 4 }, () => null); let rate = 1;
  const reach = (from, to, l1, l2, pole, id) => {                                                        // two bones: where does the joint between them go?
    const line = to.clone().sub(from), L = clamp(line.length(), Math.abs(l1 - l2) * 1.02 + 1e-4, (l1 + l2) * .998); line.normalize(); const c = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), p = pole.clone().addScaledVector(line, -pole.dot(line)); if (soft[id]) { const q = soft[id].addScaledVector(line, -soft[id].dot(line)); if (q.lengthSq() > 1e-5) p.normalize().lerp(q.normalize(), 1 - rate); } p.normalize(); soft[id] = p.clone();
    return [from.clone().addScaledVector(line, l1 * c).addScaledVector(p, l1 * Math.sqrt(Math.max(0, 1 - c * c))), from.clone().addScaledVector(line, L), line, p];
  };

  // ---- a pose: where the body is, and where hands and feet should be (all in the world)
  const quat = (yaw, pitch, roll = 0) => new T.Quaternion().setFromEuler(new T.Euler(-pitch, yaw, roll, 'YXZ'));
  const body = (pel, yaw, pitch, chest, head, roll = 0, turn = 0) => ({ pel, yaw, pitch, chest, head, roll, turn, legs: [], arms: [] });
  const spine = p => { const q = quat(p.yaw, p.pitch, p.roll), c = p.pel.clone().add(CHE.clone().sub(PEL).multiplyScalar(k).applyQuaternion(q)), qc = quat(p.yaw, p.pitch + p.chest, p.roll), h = c.clone().add(HEA.clone().sub(CHE).multiplyScalar(k).applyQuaternion(qc)), qh = quat(p.yaw + p.turn, p.pitch + p.chest + p.head, p.roll * .5); return { q, c, qc, h, qh }; };
  const hipOf = (p, S, s) => flip(J.hip, s).sub(PEL).multiplyScalar(k).applyQuaternion(S.q).add(p.pel), shoOf = (S, s) => flip(J.sho, s).sub(CHE).multiplyScalar(k).applyQuaternion(S.qc).add(S.c);
  const comOf = p => { const S = spine(p); return COM.clone().sub(CHE).multiplyScalar(k).applyQuaternion(S.qc).add(S.c); };
  const swing = (x, y, w) => { const o = x.clone().normalize().lerp(y.clone().normalize(), w), d = x.dot(y) / (x.length() * y.length()); if (d < .2) o.y -= Math.sin(Math.PI * w) * .75 * clamp((.2 - d) / .8); return o; };
  const mix = (a, b, w) => { if (w <= 0) return a; if (w >= 1) return b; const v = (x, y) => x.clone().lerp(y, w), o = body(v(a.pel, b.pel), a.yaw + turnTo(b.yaw - a.yaw) * w, lerp(a.pitch, b.pitch, w), lerp(a.chest, b.chest, w), lerp(a.head, b.head, w), lerp(a.roll, b.roll, w), lerp(a.turn, b.turn, w));
    for (const i of [0, 1]) { const A = a.legs[i], B = b.legs[i], C = a.arms[i], D = b.arms[i]; o.legs.push({ F: v(A.F, B.F), A: v(A.A, B.A), td: swing(A.td, B.td, w), kp: v(A.kp, B.kp), up: v(A.up, B.up), web: lerp(A.web, B.web, w) }); o.arms.push({ W: v(C.W, D.W), hd: swing(C.hd, D.hd, w), ep: v(C.ep, D.ep), up: v(C.up, D.up) }); } return o; };
  const limbs = (o, p, w) => { const m = mix(o, { ...o, legs: p.legs, arms: p.arms }, w); return m; };
  const eyeIn = { v: 0, yaw: 0, up: 0 }, look = new T.Quaternion(), lookE = new T.Euler();
  function apply(p) {
    const S = spine(p), R = q => new T.Matrix4().makeRotationFromQuaternion(q); set(0, p.pel, R(S.q)); set(1, S.c, R(S.qc)); set(2, S.h, R(S.qh));
    look.setFromEuler(lookE.set(-eyeIn.up, eyeIn.yaw, 0, 'YXZ'));
    SIDES.forEach((s, i) => {
      const L = p.legs[i], b = 3 + i * 7, H = hipOf(p, S, s), I = inv[s], F = L.F.clone(); let A = F.clone().add(L.A.clone().sub(L.F).setLength(a3 * k));
      const [K, A_, line, pole] = reach(H, A, a1 * k, a2 * k, L.kp, i); if (A_.distanceTo(A) > 1e-4) { const d = F.sub(A_); F.copy(A_).add(d.setLength(a3 * k)); } A = A_;
      const n = bend(pole, line, s), td = F.clone().sub(A), up = L.up.clone().lerp(n, .35);
      set(b, H, frame(K.clone().sub(H), n).multiply(I[0])); set(b + 1, K, frame(A.clone().sub(K), n).multiply(I[1])); set(b + 2, A, frame(td, up).multiply(I[2])); set(b + 3, F, frame(L.td, L.up).multiply(M.makeScale(lerp(.5, 1, L.web), 1, 1)).multiply(I[3]));
      const C = p.arms[i], Sh = shoOf(S, s), [E, W, l2, p2] = reach(Sh, C.W, b1 * k, b2 * k, C.ep, 2 + i), m = bend(p2, l2, s);
      set(b + 4, Sh, frame(E.clone().sub(Sh), m).multiply(I[4])); set(b + 5, E, frame(W.clone().sub(E), m).multiply(I[5])); set(b + 6, W, frame(C.hd, C.up).multiply(I[6]));
      const e = eyes[i]; e.matrixWorld.copy(bones[2].matrixWorld).multiply(M.makeTranslation(J.eye.x * s - .012 * s * eyeIn.v - HEA.x, J.eye.y - HEA.y - .045 * eyeIn.v, J.eye.z - HEA.z)).multiply(M.makeRotationFromQuaternion(look)).scale(V(eye.size, eye.size, eye.size));
    });
  }

  // ---- sitting: body held up on the hands, back legs folded beside him. Every foot stands where the ground is.
  const FEET = { F: V(.405, .030, -.215), td: V(.56, 0, .83), A: V(.235, .060, -.43), W: V(.285, .036, .255), hd: V(-.18, 0, .98) };
  const plant = (v, pos, yaw, s, lift = 0) => { const q = yawed(flip(v, s).multiplyScalar(k), yaw).add(pos); q.y = ground(q.x, q.z) + v.y * k + lift; return q; };
  function sit(pos, yaw, o = {}) {                                                                   // o.feet: yaw, place and lift of each limb while stepping
    const low = o.low || 0, lean = o.lean || 0, pel = yawed(V(0, 0, -.335 + lean * .16).multiplyScalar(k), yaw).add(pos); pel.y = ground(pel.x, pel.z) + k * (.205 - .050 * low + .012 * (o.breath || 0));
    const p = body(pel, yaw, lerp(17, 7, low) * deg + (o.pitch || 0), lerp(17, 9, low) * deg + .010 * (o.breath || 0), lerp(-13, -4, low) * deg + (o.look || 0), o.roll || 0, o.turn || 0);
    SIDES.forEach((s, i) => { const f = o.feet ? o.feet[i] : { pos, yaw, lift: 0 }, h = o.feet ? o.feet[2 + i] : { pos, yaw, lift: 0 }, F = plant(FEET.F, f.pos, f.yaw, s, f.lift), dir = yawed(flip(FEET.td, s), f.yaw), A = plant(FEET.A, f.pos, f.yaw, s, f.lift); const tip = F.clone().addScaledVector(dir, a4 * k * .8); dir.y = (ground(tip.x, tip.z) + .014 * k + f.lift * .4 - F.y) / (a4 * k * .8);
      p.legs.push({ F, A, td: dir, kp: yawed(flip(V(.58, .42, .70), s), yaw), up: UP.clone(), web: .78 });
      const W = plant(FEET.W, h.pos, h.yaw, s, h.lift), hd = yawed(flip(FEET.hd, s), h.yaw); hd.y = -.06 - h.lift * 3; p.arms.push({ W, hd, ep: yawed(flip(V(.86, .12, -.50), s), yaw), up: UP.clone() }); });
    return p;
  }
  // ---- turning on the spot: one limb at a time, hand, opposite foot, other hand, other foot
  const ORDER = [.50, 0, .25, .75];                                                                  // foot, foot, hand, hand
  function stepping(w, u, n, o) {
    const at = x => ({ pos: w.p0.clone().lerp(w.p1, x), yaw: w.y0 + w.dy * x }), feet = ORDER.map((off, i) => { const c = u * n, j = Math.min(n - 1, Math.floor(c - off * .62 + 1e-6)), x = clamp((c - off * .62 - j) / .38), q = at(clamp((j + ease(0, 1, x)) / n)); return { ...q, lift: Math.sin(Math.PI * x) * (x > 0 && x < 1 && j >= 0 ? 1 : 0) * k * (i < 2 ? .075 : .10) }; }), b = at(ease(-.05, 1.05, u));
    return sit(b.pos, b.yaw, { ...o, feet, roll: .035 * Math.sin(u * n * 2 * Math.PI), low: Math.max(.25, o.low || 0) });
  }

  // ---- limb shapes used in the air and in the water, relative to the body
  const fromBody = (p, leg, arm) => { const S = spine(p); SIDES.forEach((s, i) => { const r = v => flip(v, s).applyQuaternion(S.q), c = v => flip(v, s).applyQuaternion(S.qc), H = hipOf(p, S, s), A = H.clone().addScaledVector(r(leg.a), leg.la * k), F = A.clone().addScaledVector(r(leg.t).normalize(), a3 * k);
    p.legs.push({ A, F, td: r(leg.f).normalize(), kp: r(leg.k), up: r(leg.u || UP), web: leg.w }); const W = shoOf(S, s).addScaledVector(c(arm.a).normalize(), arm.la * k); p.arms.push({ W, hd: c(arm.h).normalize(), ep: c(arm.e), up: c(arm.u || UP) }); }); return p; };
  const n_ = (x, y, z) => V(x, y, z).normalize();
  const LEG = {
    trail: { a: n_(.17, -.05, -.98), la: 1.075, t: V(.12, -.08, -.98), f: V(.05, -.14, -.98), k: V(1, .25, .1), w: .15 },   // straight out behind
    loose: { a: n_(.26, -.03, -.96), la: .93, t: V(.20, -.05, -.97), f: V(.12, -.22, -.96), k: V(1, .2, .2), w: .25 },
    fold: { a: n_(.62, -.10, -.50), la: .27, t: V(.86, -.02, .22), f: V(.80, -.06, -.45), k: V(.72, .10, .70), w: .55 },     // drawn up, ready to kick
    sweep: { a: n_(.60, -.05, -.80), la: .74, t: V(.72, 0, -.66), f: V(.97, -.05, -.10), k: V(.90, .10, .45), w: 1 },        // mid-kick, webs spread
    dangle: { a: n_(.50, -.36, -.78), la: .78, t: V(.55, -.45, -.60), f: V(.55, -.55, -.55), k: V(.95, .1, .3), w: .7 }
  };
  const ARM = {
    back: { a: V(.30, -.34, -.90), la: .385, h: V(.05, -.10, -1), e: V(1, .25, .1) }, out: { a: V(.72, -.50, .30), la: .37, h: V(.45, -.25, .85), e: V(.7, .3, -.6) },
    reach: { a: V(.34, -.62, .72), la: .40, h: V(.05, -.15, .98), e: V(.9, .2, -.3) }
  };
  const blendShape = (a, b, w) => { const o = {}; for (const n in a) o[n] = n === 'h' || n === 'f' ? swing(a[n], b[n], w) : a[n].isVector3 ? a[n].clone().lerp(b[n], w) : lerp(a[n], b[n], w); return o; };

  // ---- state
  const S = { home: V(), homeYaw: 0, pos: V(), yaw: 0, walk: null, leap: null, wet: 0, now: 0, throat: 0, lid: 0, under: false, pose: null, gaze: null, near: 0, low: 0, turn: 0, up: 0, stare: 0, calmAt: 0 };
  const walkTo = (p1, yaw, t0) => { const dy = turnTo(yaw - S.yaw), n = Math.max(1, Math.ceil(Math.abs(dy) / .50), Math.ceil(S.pos.distanceTo(p1) / (.35 * k))); S.walk = Math.abs(dy) < .04 && S.pos.distanceTo(p1) < .01 ? null : { p0: S.pos.clone(), p1: p1.clone(), y0: S.yaw, dy, t0, n, T: n * .34 }; return S.walk ? S.walk.T : 0; };
  const fly = (p, v, t) => p.clone().addScaledVector(v, t).add(V(0, -.5 * G * t * t, 0));
  const atCom = (com, yaw, pitch, chest, head, roll = 0) => { const p = body(V(), yaw, pitch, chest, head, roll); const off = comOf(p); p.pel.copy(com).sub(off); return p; };
  const aim = (from, to, angle) => { const d = V(to.x - from.x, 0, to.z - from.z), x = d.length(), drop = from.y - to.y; d.normalize(); const v = Math.sqrt(G * x * x / (2 * Math.cos(angle) ** 2 * Math.max(.05, x * Math.tan(angle) + drop))); return { v: d.multiplyScalar(v * Math.cos(angle)).setY(v * Math.sin(angle)), T: x / (v * Math.cos(angle)), speed: v }; };

  // The whole trip is worked out when he sets off: where he leaves the rock, where he hits the water, the loop he swims, where he comes out.
  function plan(now, target, exit) {
    const yaw = Math.atan2(target.x - S.home.x, target.z - S.home.z), P = { t0: now, yaw, target: target.clone(), exit: exit.clone() }, tw = walkTo(S.home, yaw, now); S.walkEnd = now + tw;
    P.crouch = tw; P.push = tw + .30; const c = sit(S.home, yaw, { low: 1, lean: .5 }); P.c = c; const A0 = 40 * deg, com0 = comOf(c), dir = V(Math.sin(yaw) * Math.cos(A0), Math.sin(A0), Math.cos(yaw) * Math.cos(A0)), d = .84 * k;
    P.com0 = com0; P.off = com0.clone().addScaledVector(dir, d); P.dir = dir; P.d = d; const B = aim(P.off, target, A0); P.v = B.v; P.air = P.push + 2 * d / B.speed; P.T1 = B.T; P.in = P.air + B.T; P.p0 = 36 * deg; P.p1 = Math.atan2(B.v.y - G * B.T, Math.hypot(B.v.x, B.v.z)) * .86;
    // under water: a loop, entered along the line of the dive
    const e = target, f = V(Math.sin(yaw), 0, Math.cos(yaw)), out = e.clone().lerp(exit, .5), ve = V(B.v.x, B.v.y - G * B.T, B.v.z), ue = ve.clone().normalize();
    P.path = new T.CatmullRomCurve3([e.clone(), e.clone().addScaledVector(ue, .20), e.clone().addScaledVector(f, .30).setY(-.27), e.clone().addScaledVector(f, .40).add(V(0, -.29, -.34)), e.clone().addScaledVector(f, .10).add(V(0, -.28, -.62)), out.clone().add(V(.10, -.20, -.42)), exit.clone().add(V(-.10, -.085, -.10)), exit.clone().setY(-.030)], false, 'centripetal', .5);
    const Ls = P.path.getLength(), tab = [0], kicks = [.62]; let s = 0, v = ve.length() * .92, t = 0; const h = 1 / 120; while (s < Ls - .004 && t < 7) { t += h; const last = kicks[kicks.length - 1]; if (t > last + .84 && Ls - s > .22) kicks.push(last + .84); const since = t - kicks[kicks.length - 1]; if (since > 0 && since < .17) v += 7.2 * h; v -= 2.7 * v * v * h; v = Math.max(v, Ls - s < .3 ? .12 + 1.1 * (Ls - s) : .16); s = Math.min(Ls, s + v * h); tab.push(s); }
    P.tab = tab; P.h = h; P.L = Ls; P.kicks = kicks; P.swim = t; P.up = P.in + t; P.rest = .42; P.push2 = P.up + P.rest;
    // out again: a steeper leap, hands first
    const y2 = Math.atan2(S.home.x - exit.x, S.home.z - exit.z), land = sit(S.home, y2, { low: .8, lean: .55 }), A1 = 57 * deg, from = exit.clone().setY(.05), C = aim(from, comOf(land), A1); P.yaw2 = y2; P.land = land; P.from = from; P.v2 = C.v; P.air2 = P.push2 + .15; P.T2 = C.T; P.down = P.air2 + C.T; P.end = P.down + .42;
    return P;
  }

  function swimming(P, t) {                                                                          // t since he hit the water
    const i = clamp(t / P.h, 0, P.tab.length - 1.001), j = Math.floor(i), s = lerp(P.tab[j], P.tab[j + 1], i - j) / P.L, com = P.path.getPointAt(clamp(s)), tg = P.path.getTangentAt(clamp(s + .012)), tb = P.path.getTangentAt(clamp(s + .09)); let pitch = Math.asin(clamp(tg.y, -1, 1)), yaw = Math.atan2(tg.x, tg.z); const roll = clamp(turnTo(Math.atan2(tb.x, tb.z) - yaw), -.6, .6) * -.55;
    pitch = lerp(P.p1, pitch, ease(.03, .46, t)); const end = ease(P.swim - .5, P.swim, t); pitch = lerp(pitch, 20 * deg, end); yaw += turnTo(P.yaw2 - yaw) * end;
    // recover, kick, glide
    let c = LEG.trail, arm = ARM.back; const since = P.kicks.map(x => t - x), kk = since.findLast(x => x > -.34); if (kk !== undefined && kk < .5) { if (kk < 0) { const w = ease(-.34, -.02, kk); c = blendShape(LEG.trail, LEG.fold, w); arm = blendShape(ARM.back, ARM.out, w * .55); } else if (kk < .09) { c = blendShape(LEG.fold, LEG.sweep, kk / .09); arm = blendShape(ARM.back, ARM.out, .55 * (1 - kk / .09)); } else c = blendShape(LEG.sweep, LEG.trail, ease(.09, .22, kk)); }
    c = blendShape(c, LEG.dangle, end); arm = blendShape(arm, ARM.out, end); return fromBody(atCom(com, yaw, pitch, 2 * deg, lerp(2, -6, end) * deg, roll * (1 - end)), c, arm);
  }

  function leaping(P, t, now) {
    if (t < P.push) { const w = ease(P.crouch, P.crouch + .20, t), a = sit(S.home, P.yaw, { low: 0 }); return mix(a, P.c, w); }
    if (t < P.air) {                                                                                 // toes stay put while the legs drive him up and away: hip, knee, ankle, then toes
      const u = (t - P.push) / (P.air - P.push), p = atCom(P.com0.clone().addScaledVector(P.dir, P.d * u * u), P.yaw, lerp(P.c.pitch, P.p0, ease(0, .75, u)), lerp(P.c.chest, .02, ease(0, .7, u)), lerp(P.c.head, -.05, u)); p.legs = P.c.legs.map((L, i) => { const tip = L.F.clone().addScaledVector(L.td.clone().normalize(), a4 * k), g = 68 * deg * ease(.35, 1, u), h = V(L.td.x, 0, L.td.z).normalize(), lie = L.td.clone().normalize().lerp(h, ease(0, .4, u)).normalize(), td = lie.clone().multiplyScalar(Math.cos(g)).add(V(0, -Math.sin(g), 0)).normalize(), F = tip.clone().addScaledVector(td, -a4 * k), H = hipOf(p, spine(p), SIDES[i]);
        const flat = L.A.clone().sub(L.F).normalize(), to = H.clone().sub(F).normalize(), A = F.clone().addScaledVector(flat.lerp(to, ease(.15, .95, u)).normalize(), a3 * k); return { F, A, td, kp: L.kp, up: UP.clone().lerp(h, Math.sin(g)).normalize(), web: lerp(.78, .4, u) }; });
      const free = fromBody(body(p.pel, p.yaw, p.pitch, p.chest, p.head), LEG.trail, ARM.back); p.arms = P.c.arms; return { ...p, arms: mix({ ...p }, { ...p, arms: free.arms }, ease(.28, .85, u)).arms };
    }
    if (t < P.in) {                                                                                  // free fall, turning at a steady rate
      const f = t - P.air, u = f / P.T1, p = fromBody(atCom(fly(P.off, P.v, f), P.yaw, lerp(P.p0, P.p1, u), .02, lerp(-.05, .05, u)), blendShape(LEG.trail, LEG.loose, ease(.25, .6, u) * (1 - ease(.75, 1, u))), ARM.back);
      if (f < .12) { const last = leaping(P, P.air - 1e-4, now); return limbs(p, { legs: mix(last, p, ease(0, .12, f)).legs, arms: p.arms }, 1); } return p;
    }
    if (t < P.up) return swimming(P, t - P.in);
    const float = (() => { const b = .006 * Math.sin((t - P.up) * 7) * Math.exp(-(t - P.up) * 3); return fromBody(atCom(P.exit.clone().setY(-.030 + b), P.yaw2, 20 * deg, 2 * deg, -6 * deg), LEG.dangle, ARM.out); });
    if (t < P.push2) { const w = ease(P.push2 - .22, P.push2, t), a = float(); return mix(a, fromBody(atCom(P.exit.clone().setY(-.055), P.yaw2, 30 * deg, .02, 0), LEG.fold, ARM.out), w); }
    if (t < P.air2) { const u = (t - P.push2) / .15, c = u < .45 ? blendShape(LEG.fold, LEG.sweep, u / .45) : blendShape(LEG.sweep, LEG.trail, (u - .45) / .55); return fromBody(atCom(P.exit.clone().setY(-.055).lerp(P.from, u * u), P.yaw2, lerp(30, 52, u) * deg, .02, 0), c, blendShape(ARM.out, ARM.back, u)); }
    const air = f => { const u = f / P.T2; return fromBody(atCom(fly(P.from, P.v2, f), P.yaw2, lerp(52, -4, u) * deg, .02, lerp(0, .12, u)), blendShape(LEG.trail, LEG.fold, ease(.30, .95, u) * .8), blendShape(ARM.back, ARM.reach, ease(.25, .75, u))); };
    if (t < P.down) return air(t - P.air2);
    { const f = t - P.down, hit = air(P.T2), v = P.v2.clone().add(V(0, -G * P.T2, 0)), a = sit(S.home, P.yaw2, { low: .8 * Math.exp(-f * 7) * Math.cos(f * 13) + .25 * Math.sin(Math.min(1, f / .3) * Math.PI) }), T_ = .26, u = clamp(f / T_), h1 = u * (1 - u) ** 2 * T_; // hands take the landing, the body sinks between them, then the back feet come in
      const seat = a.pel.clone(), o = { ...mix(hit, a, ease(0, 1, u)) }; o.pel = hit.pel.clone().lerp(seat, ease(0, 1, u)).addScaledVector(v, h1 * .55); const g = ground(o.pel.x, o.pel.z) + .135 * k; if (o.pel.y < g) o.pel.y = g;
      o.arms = mix(hit, a, ease(0, .07, f)).arms; const fl = mix(hit, a, ease(.02, .20, f)).legs; fl.forEach((L, i) => { const y = Math.sin(clamp((f - .02) / .18) * Math.PI) * .10 * k; L.F.y += y; L.A.y += y; }); o.legs = fl; return o; }
  }

  return {
    mesh, eyes, state: S,
    place(x, z, yaw) { S.home.set(x, ground(x, z), z); S.pos.copy(S.home); S.homeYaw = S.yaw = yaw; S.walk = S.leap = null; },
    get busy() { return !!S.leap; },
    dive(now, target, exit, done) { if (S.leap) return null; if (S.walk) { S.yaw = turnTo(S.walk.y0 + S.walk.dy * ease(-.05, 1.05, clamp((now - S.walk.t0) / S.walk.T))); S.walk = null; } S.settle = 0; S.leap = Object.assign(plan(now, target, exit), { done }); return S.leap; },
    at(now) { const P = S.leap; return P ? now - P.t0 : -1; },
    // what he is looking at (a point in the world, or nothing) and how close it has come
    watch(at, near) { S.gaze = at; S.near = at ? near : 0; },
    update(now, dt) {
      { // eyes first, then the head, and if that is not enough he shuffles round on his feet: a frog has almost no neck
        let yaw = 0, up = 0; const free = !S.leap && !S.settle; if (S.gaze && free) { const k2 = .45 * k, hx = S.pos.x + Math.sin(S.yaw) * k2, hz = S.pos.z + Math.cos(S.yaw) * k2, hy = S.home.y + .55 * k, dx = S.gaze.x - hx, dz = S.gaze.z - hz, d = Math.hypot(dx, dz); yaw = d < .06 ? 0 : turnTo(Math.atan2(dx, dz) - S.yaw); up = clamp(Math.atan2(S.gaze.y - hy, d + .15), -.5, .5); S.calmAt = now + 5; }
        const big = Math.abs(yaw) > .74; S.stare = big && free && !S.walk ? S.stare + dt : 0; if (S.stare > .5) { S.stare = 0; const to = S.homeYaw + clamp(turnTo(S.yaw + clamp(yaw, -1.15, 1.15) - S.homeYaw), -.48, 1.30); if (Math.abs(turnTo(to - S.yaw)) > .25) walkTo(S.home, to, now); }
        else if (!S.gaze && free && !S.walk && now > S.calmAt && Math.abs(turnTo(S.homeYaw - S.yaw)) > .1) walkTo(S.home, S.homeYaw, now);
        const hy = clamp(yaw, -.40, .40), q = 1 - Math.exp(-dt * 6.5), e = 1 - Math.exp(-dt * 16); S.turn += (hy - S.turn) * q; S.up += (up * .55 - S.up) * q; eyeIn.yaw += (clamp(yaw - S.turn, -.32, .32) - eyeIn.yaw) * e; eyeIn.up += (clamp(up - S.up, -.20, .20) - eyeIn.up) * e; S.low += ((free ? S.near : 0) - S.low) * (1 - Math.exp(-dt * 5.5));
      }
      S.now = now; const breath = Math.sin(now * 1.9), look = .05 * ease(.55, .95, Math.sin(now * .37)) + .02 * Math.sin(now * .8); let p; const P = S.leap, t = P ? now - P.t0 : 0;
      if (P) {
        p = S.walk && now < S.walkEnd ? stepping(S.walk, (now - S.walk.t0) / S.walk.T, S.walk.n, {}) : leaping(P, t, now);
        if (t > P.push && !P.a) { P.a = 1; S.walk = null; } const nose = t > P.in - .09 && t < P.up - .3, comNow = comOf(p);
        if (nose && !P.b) { P.b = 1; splash(P.target.x - Math.sin(P.yaw) * .02, P.target.z - Math.cos(P.yaw) * .02, 1, P.yaw); } if (t > P.in + .07 && !P.c2) { P.c2 = 1; splash(P.target.x, P.target.z, .55, P.yaw); }
        if (t > P.up - .12 && !P.d2) { P.d2 = 1; ring(P.exit.x, P.exit.z, .16); } if (t > P.push2 + .05 && !P.e2) { P.e2 = 1; splash(P.exit.x, P.exit.z, .6, P.yaw2); }
        if (t > P.in) S.wet = 1; if (t > P.air2 && t < P.end + .5) drip(comNow, now); S.under = t > P.in + .1 && t < P.up;
        if (t > P.end) { S.leap = null; S.pos.copy(S.home); S.yaw = P.yaw2; S.settle = now + .55; P.done && P.done(); }
      } else {
        if (S.settle && now > S.settle) { S.settle = 0; walkTo(S.home, S.homeYaw, now); }
        if (S.walk) { const u = (now - S.walk.t0) / S.walk.T; if (u >= 1) { S.yaw = turnTo(S.walk.y0 + S.walk.dy); S.pos.copy(S.walk.p1); S.walk = null; } else p = stepping(S.walk, clamp(u), S.walk.n, { breath: breath * .3, turn: S.turn, look: S.up, low: S.low }); }
        if (!p) p = sit(S.pos, S.yaw, { breath: breath * (1 - .6 * S.low), look: look * (S.gaze ? .2 : 1) + S.up, turn: S.turn, low: S.low, lean: -.25 * S.low, roll: .012 * Math.sin(now * .43) });
      }
      // eyes sink in when he blinks, when he takes off and when he hits the water
      const b = now % 5.3, blink = b < .24 ? Math.sin(b / .24 * Math.PI) : 0, tuck = P ? Math.max(ease(P.push + .05, P.air, t) * (1 - ease(P.air + .05, P.air + .2, t)) * .7, ease(P.in - .10, P.in, t) * (1 - ease(P.in + .25, P.in + .5, t)), ease(P.down - .05, P.down + .02, t) * (1 - ease(P.down + .12, P.down + .3, t))) : 0;
      eyeIn.v = Math.max(blink, tuck); S.lid = Math.max(blink, tuck * .9); S.throat = S.leap && t > P.push ? 0 : (.5 + .5 * Math.sin(now * 11)) * (.35 + .65 * ease(-.35, .25, Math.sin(now * .62))); S.wet = Math.max(0, S.wet - (S.leap ? 0 : dt / 24));
      S.pose = p; rate = 1 - Math.exp(-dt * 20); apply(p); return p;
    }
  };
}
