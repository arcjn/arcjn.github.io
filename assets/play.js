// The 404 as three things that really float: push one and it slides, tilts, turns, bumps its neighbours, and drifts home.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), cap = (x, m) => clamp(x, -m, m);

export function makeFloats({ digits, group, home, ring, sound }) {
  const B = digits.map((g, k) => ({ g, k, x: 0, z: 0, vx: 0, vz: 0, yaw: 0, w: 0, y: 0, vy: 0, rx: 0, vrx: 0, rz: 0, vrz: 0, run: 0, free: -99, ringAt: -9, L: .267, R: .114 })), I = .085;
  let s = 1, held = null, bound = { x: 2, z0: -1.05, z1: 1.1 }, solids = [], pads = [], ready = false, lastBump = -9;
  const seg = b => { const c = Math.cos(b.yaw) * b.L * s, q = -Math.sin(b.yaw) * b.L * s; return [b.x - c, b.z - q, b.x + c, b.z + q]; };
  // nearest points of two short lines on the water
  const near = (a, px, pz) => { const [x0, z0, x1, z1] = a, dx = x1 - x0, dz = z1 - z0, t = clamp(((px - x0) * dx + (pz - z0) * dz) / (dx * dx + dz * dz)); return [x0 + dx * t, z0 + dz * t]; };
  const closest = (a, b) => { let best = null; const go = (p, q) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (!best || d < best.d) best = { d, p, q }; }; go([a[0], a[1]], near(b, a[0], a[1])); go([a[2], a[3]], near(b, a[2], a[3])); let q = near(a, b[0], b[1]); go(q, [b[0], b[1]]); q = near(a, b[2], b[3]); go(q, [b[2], b[3]]);
    let p = near(a, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2); for (let i = 0; i < 3; i++) { const r = near(b, p[0], p[1]); p = near(a, r[0], r[1]); go(p, r); } return best; };
  const kick = (b, px, pz, jx, jz) => { b.vx += jx; b.vz += jz; b.w += ((pz - b.z) * jx - (px - b.x) * jz) / I * .55; b.vrz += cap(jx, 1) * 1.1; b.vrx -= cap(jz, 1) * 1.1; };

  // on the way home they may be in the wrong order: then each takes its own lane, near, middle or far, until all are back in line
  const LANE = [0, 0, 0]; let lanes = false, sortAt = 0;                                            // whoever is already in front stays in front, so nobody has to cross twice
  function push(now, h) {
    const hx = b => home[b.k] * s + group.position.x; if (!lanes) { for (let i = 0; i < 2; i++) for (let j = i + 1; j < 3; j++) if (B[i].x > B[j].x - .30 * s) lanes = true; } else if (B.every(b => Math.abs(b.x - hx(b)) < .10)) lanes = false;
    if (lanes && now > sortAt) { sortAt = now + 2.5; [...B].sort((a, b) => a.z - b.z).forEach((b, i) => { LANE[b.k] = (i - 1) * .46; }); }
    for (const b of B) {
      let ax = 0, az = 0; const sp = Math.hypot(b.vx, b.vz);
      if (held && held.b === b) {                                                                    // the finger pulls on the spot it took hold of, through a stiff spring
        const c = Math.cos(b.yaw), q = Math.sin(b.yaw), rx = held.ox * c + held.oz * q, rz = held.oz * c - held.ox * q, px = b.x + rx, pz = b.z + rz; ax = (held.x - px) * 62 - b.vx * 12; az = (held.z - pz) * 62 - b.vz * 12; const m = Math.hypot(ax, az), k = m > 34 ? 34 / m : 1; ax *= k; az *= k; b.w += (rz * ax - rx * az) * h / I * .16; b.free = now;
      } else if (now - b.free > 2.4) { const lz = group.position.z + (lanes ? LANE[b.k] : 0), dz = lz - b.z, dx = (hx(b) - b.x) * (lanes && Math.abs(dz) > .16 ? .12 : 1), w = clamp((now - b.free - 2.4) / 1.5); ax = cap(dx * 1.3, .36) * w; az = cap(dz * 1.6, .36) * w; b.w -= b.yaw * 2.2 * h * w; }
      b.vx += ax * h; b.vz += az * h; const drag = Math.exp(-(.75 + 1.9 * sp) * h); b.vx *= drag; b.vz *= drag; b.w *= Math.exp(-(1.9 + 1.2 * Math.abs(b.w)) * h); b.w = cap(b.w, 5); b.x += b.vx * h; b.z += b.vz * h; b.yaw += b.w * h;
      b.vy += (-54 * b.y - 2.9 * b.vy) * h; b.y += b.vy * h; b.vrz += (-34 * b.rz - 3.0 * b.vrz + cap(ax, 7) * 1.25) * h; b.rz = cap(b.rz + b.vrz * h, .42); b.vrx += (-34 * b.rx - 3.0 * b.vrx - cap(az, 7) * 1.25) * h; b.rx = cap(b.rx + b.vrx * h, .34);
      if (Math.abs(b.x) > bound.x) { b.x = Math.sign(b.x) * bound.x; b.vx *= -.3; } if (b.z < bound.z0) { b.z = bound.z0; b.vz *= -.3; } if (b.z > bound.z1) { b.z = bound.z1; b.vz *= -.3; }
      for (const [cx, cz, r] of solids) { const [px, pz] = near(seg(b), cx, cz), d = Math.hypot(px - cx, pz - cz), o = r + b.R * s - d; if (o > 0) { const nx = (px - cx) / (d + 1e-6), nz = (pz - cz) / (d + 1e-6), v = b.vx * nx + b.vz * nz; b.x += nx * o; b.z += nz * o; if (v < 0) kick(b, px, pz, -v * 1.25 * nx, -v * 1.25 * nz); } }
    }
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
      const a = B[i], b = B[j]; if (Math.hypot(a.x - b.x, a.z - b.z) > (a.L + b.L + a.R + b.R) * s + .02) continue; const c = closest(seg(a), seg(b)), wedged = clamp((now - Math.max(a.free, b.free) - 10) / 5), o = (a.R + b.R) * s * (1 - wedged) - c.d; if (o <= 0) continue;      // still jammed after ten seconds: let them squeeze past
      let nx = c.q[0] - c.p[0], nz = c.q[1] - c.p[1]; if (c.d < 1e-4) { nx = b.x - a.x; nz = b.z - a.z; } const l = Math.hypot(nx, nz) + 1e-9; nx /= l; nz /= l; const wa = held && held.b === a ? .12 : held && held.b === b ? .88 : .5; a.x -= nx * o * wa; a.z -= nz * o * wa; b.x += nx * o * (1 - wa); b.z += nz * o * (1 - wa);
      const px = (c.p[0] + c.q[0]) / 2, pz = (c.p[1] + c.q[1]) / 2, v = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; if (v < 0) { const J = -v * .70; kick(a, px, pz, -nx * J, -nz * J); kick(b, px, pz, nx * J, nz * J); if (v < -.25) { a.free = Math.max(a.free, now - 1); b.free = Math.max(b.free, now - 1); } if (v < -.10 && now - lastBump > .12) { lastBump = now; ring(px, pz, clamp(-v * .16, .04, .2)); sound('bump', clamp(-v / 1.6), px); } }
    }
  }
  return {
    bodies: B, get held() { return held && held.b; },
    fit(scale, b, solid, padList) { s = scale; bound = b; solids = solid; pads = padList; for (const q of B) { if (!ready) { q.x = home[q.k] * s + group.position.x; q.z = group.position.z; } else { q.free = -99; } } ready = true; },
    grab(k, x, z) { const b = B[k], c = Math.cos(b.yaw), q = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z; held = { b, ox: dx * c - dz * q, oz: dz * c + dx * q, x, z }; },
    drag(x, z) { if (held) { held.x = clamp(x, -bound.x - .4, bound.x + .4); held.z = clamp(z, bound.z0 - .1, bound.z1 + .1); } },
    release(now) { if (held) held.b.free = now; held = null; },
    dunk(k, now) { const b = B[k]; b.vy = Math.max(b.vy - .78, -1); b.vrz += .5 * (b.k - 1 || .4); b.free = Math.max(b.free, now - 2); ring(b.x - .12 * s, b.z + .06, .20); ring(b.x + .14 * s, b.z + .06, .15); sound('dunk', .5, b.x); },
    clear(x, z, r) { return B.every(b => { const [px, pz] = near(seg(b), x, z); return Math.hypot(px - x, pz - z) > r + b.R * s; }); },
    speed: () => Math.max(...B.map(b => Math.hypot(b.vx, b.vz))),
    step(now, dt) {
      const n = Math.max(1, Math.ceil(dt / .009)); for (let i = 0; i < n; i++) push(now, dt / n);
      for (const b of B) {
        const sp = Math.hypot(b.vx, b.vz); b.run += sp * dt; if (sp > .20 && b.run > .15 && now - b.ringAt > .13) { b.run = 0; b.ringAt = now; ring(b.x + b.vx / sp * .14, b.z + b.vz / sp * .14, clamp(.03 + .10 * sp, .04, .20)); }
        b.g.position.set((b.x - group.position.x) / s, (b.y + .011 * Math.sin(now * (1.15 + b.k * .13) + b.k * 2.1)) / s, (b.z - group.position.z) / s); b.g.rotation.set(-.05 + .020 * Math.sin(now * .7 + b.k) + b.rx, b.yaw, .022 * Math.sin(now * .8 + b.k * 1.9) + b.rz, 'YXZ');
      }
      // lily pads give way and come back
      for (const p of pads) { const d = p.userData; for (const b of B) { if (Math.abs(b.x - p.position.x) > 1 || Math.abs(b.z - p.position.z) > 1) continue; const [px, pz] = near(seg(b), p.position.x, p.position.z), ex = p.position.x - px, ez = p.position.z - pz, l = Math.hypot(ex, ez), o = d.r * .93 + b.R * s * .8 - l; if (o > 0) { const q = Math.min(1, dt * 12) * o / (l + 1e-6); d.ox += ex * q; d.oz += ez * q; } } const back = Math.exp(-dt * .55); d.ox *= back; d.oz *= back; p.position.x = d.bx + d.ox; p.position.z = d.z + d.oz; }
    }
  };
}
