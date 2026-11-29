// A small deterministic 2D rigid-body engine: circles and oriented boxes,
// gravity, and a sequential-impulse solver with accumulated impulses (the
// Box2D-lite shape of it), so a crate resting on two supports below it gets
// half the stopping impulse from each and stays put instead of jittering
// apart. No Math.random anywhere in a step: the same placements and the same
// seed always simulate the same way, which is what the screenshot scenes need.
import { SOLVER_ITERATIONS, WALL_LEFT, WALL_RIGHT } from './config.js';

let nextId = 1;

/** Density (mass per square pixel) every dynamic body is built from. */
const DENSITY = 0.0012;

function circleMass(r) {
  return DENSITY * Math.PI * r * r;
}
function boxMass(hw, hh) {
  return DENSITY * 4 * hw * hh;
}

function makeBody(shape, opts) {
  const body = {
    id: nextId++,
    shape,
    x: opts.x,
    y: opts.y,
    vx: 0,
    vy: 0,
    angle: opts.angle ?? 0,
    va: 0,
    restitution: opts.restitution ?? 0.25,
    friction: opts.friction ?? 0.45,
    static: opts.static ?? false,
    color: opts.color ?? '#b98a4e',
    kind: opts.kind ?? 'part',
    // A body the level owns (tower crate, star, cart) vs one the player placed.
    owned: opts.owned ?? false,
    sleeping: false,
    sleepTime: 0,
    dead: false,
  };
  if (shape === 'circle') {
    body.r = opts.r;
    const m = circleMass(opts.r);
    body.mass = m;
    body.invMass = body.static ? 0 : 1 / m;
    body.inertia = 0.5 * m * opts.r * opts.r;
    body.invInertia = body.static ? 0 : 1 / body.inertia;
  } else {
    body.hw = opts.hw;
    body.hh = opts.hh;
    const m = boxMass(opts.hw, opts.hh);
    body.mass = m;
    body.invMass = body.static ? 0 : 1 / m;
    body.inertia = (m * (4 * opts.hw * opts.hw + 4 * opts.hh * opts.hh)) / 12;
    body.invInertia = body.static ? 0 : 1 / body.inertia;
  }
  return body;
}

/** The four corners of a box body, in world space. */
function boxVertices(body) {
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  const { hw, hh, x, y } = body;
  const corners = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  return corners.map(([cx, cy]) => ({
    x: x + cx * cos - cy * sin,
    y: y + cx * sin + cy * cos,
  }));
}

function boxAxes(body) {
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  return [
    { x: cos, y: sin },
    { x: -sin, y: cos },
  ];
}

function project(vertices, axis) {
  let min = Infinity;
  let max = -Infinity;
  for (const v of vertices) {
    const d = v.x * axis.x + v.y * axis.y;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

/** Apply an impulse at a point on a body (linear + angular). */
function applyImpulse(body, ix, iy, px, py) {
  if (body.invMass === 0 && body.invInertia === 0) return;
  body.vx += ix * body.invMass;
  body.vy += iy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.va += body.invInertia * (rx * iy - ry * ix);
}

function wake(body) {
  body.sleeping = false;
  body.sleepTime = 0;
}

/** The velocity of a point on a body, including its spin. */
function pointVelocity(body, px, py) {
  return {
    x: body.vx - body.va * (py - body.y),
    y: body.vy + body.va * (px - body.x),
  };
}

/** Effective mass along a direction at a contact point (linear + spin). */
function effectiveMass(a, b, px, py, dx, dy) {
  const rax = px - a.x;
  const ray = py - a.y;
  const rbx = px - b.x;
  const rby = py - b.y;
  const ca = rax * dy - ray * dx;
  const cb = rbx * dy - rby * dx;
  return a.invMass + b.invMass + a.invInertia * ca * ca + b.invInertia * cb * cb;
}

function collideCircleCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;
  const radii = a.r + b.r;
  if (distSq >= radii * radii || distSq === 0) return null;
  const dist = Math.sqrt(distSq);
  return {
    nx: dx / dist,
    ny: dy / dist,
    penetration: radii - dist,
    point: { x: a.x + (dx / dist) * a.r, y: a.y + (dy / dist) * a.r },
  };
}

function collideCircleBox(circle, box) {
  // Circle centre in the box's local frame.
  const cos = Math.cos(-box.angle);
  const sin = Math.sin(-box.angle);
  const dx = circle.x - box.x;
  const dy = circle.y - box.y;
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  const cx = Math.max(-box.hw, Math.min(box.hw, lx));
  const cy = Math.max(-box.hh, Math.min(box.hh, ly));
  const ddx = lx - cx;
  const ddy = ly - cy;
  const distSq = ddx * ddx + ddy * ddy;
  if (distSq >= circle.r * circle.r) return null;
  // Closest point back in world space.
  const wcos = Math.cos(box.angle);
  const wsin = Math.sin(box.angle);
  const px = box.x + cx * wcos - cy * wsin;
  const py = box.y + cx * wsin + cy * wcos;
  let nx = circle.x - px;
  let ny = circle.y - py;
  let dist = Math.sqrt(nx * nx + ny * ny);
  if (dist === 0) {
    // Centre inside the box: push out along the shallowest axis.
    const ex = box.hw - Math.abs(lx);
    const ey = box.hh - Math.abs(ly);
    if (ex < ey) {
      nx = lx >= 0 ? 1 : -1;
      ny = 0;
      dist = ex + circle.r;
    } else {
      nx = 0;
      ny = ly >= 0 ? 1 : -1;
      dist = ey + circle.r;
    }
    return { nx, ny, penetration: dist, point: { x: px, y: py } };
  }
  nx /= dist;
  ny /= dist;
  return { nx, ny, penetration: circle.r - dist, point: { x: px, y: py } };
}

function collideBoxBox(a, b) {
  const vertsA = boxVertices(a);
  const vertsB = boxVertices(b);
  const axes = [...boxAxes(a), ...boxAxes(b)];
  let minOverlap = Infinity;
  let bestAxis = null;
  for (const axis of axes) {
    const pa = project(vertsA, axis);
    const pb = project(vertsB, axis);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return null;
    if (overlap < minOverlap) {
      minOverlap = overlap;
      bestAxis = axis;
    }
  }
  // Normal from A to B.
  let nx = bestAxis.x;
  let ny = bestAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  // Contact point: the centre of the contact face — every vertex of each box
  // that lies inside the other, reduced to the two extreme points along the
  // face and averaged. A box resting on a flat floor then resolves at the
  // face's centre, not at one corner, so the normal impulse spins nothing.
  const tx = -ny;
  const ty = nx;
  const candidates = [];
  function depthIn(point, box) {
    const dx = point.x - box.x;
    const dy = point.y - box.y;
    const lx = dx * Math.cos(-box.angle) - dy * Math.sin(-box.angle);
    const ly = dx * Math.sin(-box.angle) + dy * Math.cos(-box.angle);
    return Math.min(box.hw - Math.abs(lx), box.hh - Math.abs(ly));
  }
  for (const v of vertsB) {
    const depth = depthIn(v, a);
    if (depth >= -0.5) candidates.push({ point: v, depth, along: v.x * tx + v.y * ty });
  }
  for (const v of vertsA) {
    const depth = depthIn(v, b);
    if (depth >= -0.5) candidates.push({ point: v, depth, along: v.x * tx + v.y * ty });
  }
  let point;
  if (candidates.length === 0) {
    point = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  } else {
    candidates.sort((p, q) => q.depth - p.depth);
    const deepest = candidates[0].depth;
    const face = candidates.filter((c) => c.depth >= deepest - 1);
    let lo = face[0];
    let hi = face[0];
    for (const c of face) {
      if (c.along < lo.along) lo = c;
      if (c.along > hi.along) hi = c;
    }
    point = { x: (lo.point.x + hi.point.x) / 2, y: (lo.point.y + hi.point.y) / 2 };
  }
  return { nx, ny, penetration: minOverlap, point };
}

function collide(a, b) {
  if (a.shape === 'circle' && b.shape === 'circle') return collideCircleCircle(a, b);
  if (a.shape === 'circle' && b.shape === 'box') {
    const hit = collideCircleBox(a, b);
    if (!hit) return null;
    return { nx: -hit.nx, ny: -hit.ny, penetration: hit.penetration, point: hit.point };
  }
  if (a.shape === 'box' && b.shape === 'circle') return collideCircleBox(b, a);
  return collideBoxBox(a, b);
}

export function createPhysics() {
  const bodies = [];
  // The two side walls, as static bodies the world never removes. The floor
  // is built per level by the world (the bridge level leaves a chasm in it).
  const wallL = makeBody('box', { x: WALL_LEFT - 20, y: 360, hw: 20, hh: 400, static: true, color: '#6e5233', kind: 'wall' });
  const wallR = makeBody('box', { x: WALL_RIGHT + 20, y: 360, hw: 20, hh: 400, static: true, color: '#6e5233', kind: 'wall' });
  bodies.push(wallL, wallR);

  return {
    bodies,
    addStaticBox(x, y, hw, hh, opts = {}) {
      const body = makeBody('box', { x, y, hw, hh, angle: 0, static: true, ...opts });
      bodies.push(body);
      return body;
    },
    addCircle(x, y, r, opts = {}) {
      const body = makeBody('circle', { x, y, r, ...opts });
      bodies.push(body);
      return body;
    },
    addBox(x, y, hw, hh, angle, opts = {}) {
      const body = makeBody('box', { x, y, hw, hh, angle, ...opts });
      bodies.push(body);
      return body;
    },
    removeBody(body) {
      const index = bodies.indexOf(body);
      if (index >= 0) bodies.splice(index, 1);
    },
    /** One fixed step: gravity, wind, integrate, then collide. */
    step(dt, gravity, wind) {
      for (const body of bodies) {
        if (body.static || body.sleeping) continue;
        body.vy += gravity * dt;
        body.vx += wind * dt;
        // A little air drag keeps fast bodies from running away.
        body.vx *= 0.9995;
        body.vy *= 0.9995;
        body.va *= 0.995;
        body.x += body.vx * dt;
        body.y += body.vy * dt;
        body.angle += body.va * dt;
        // Out of the pit: a body that falls below the floor is gone.
        if (body.y > 900) body.dead = true;
      }
      // Build the contact list once for this step.
      const contacts = [];
      for (const body of bodies) {
        body._supported = false;
        body._supportNx = 0;
      }
      for (let i = 0; i < bodies.length; i += 1) {
        const a = bodies[i];
        for (let j = i + 1; j < bodies.length; j += 1) {
          const b = bodies[j];
          if (a.static && b.static) continue;
          if (a.sleeping && b.sleeping) continue;
          const hit = collide(a, b);
          if (!hit) continue;
          const va = pointVelocity(a, hit.point.x, hit.point.y);
          const vb = pointVelocity(b, hit.point.x, hit.point.y);
          const vn0 = (vb.x - va.x) * hit.nx + (vb.y - va.y) * hit.ny;
          // A real impact wakes a sleeping body; a body merely resting on
          // another sleeping body stays asleep.
          if ((a.sleeping || b.sleeping) && (vn0 < -30 || hit.penetration > 2)) {
            wake(a);
            wake(b);
          }
          // Support tracking: a body is supported when the contact normal
          // from it to the other body points mostly downward (the other
          // body is underneath it). The freeze below only trusts a support
          // whose normal is nearly vertical, so nothing freezes on a slope.
          if (hit.ny > 0.5) {
            a._supported = true;
            a._supportNx = hit.nx;
            a._supportBody = b;
          }
          if (hit.ny < -0.5) {
            b._supported = true;
            b._supportNx = -hit.nx;
            b._supportBody = a;
          }
          const restitution = Math.min(a.restitution, b.restitution);
          contacts.push({
            a,
            b,
            nx: hit.nx,
            ny: hit.ny,
            penetration: hit.penetration,
            point: hit.point,
            mu: Math.sqrt(a.friction * b.friction),
            // Bounce only off a fast impact, as a separating velocity.
            bounce: vn0 < -80 ? -restitution * vn0 : 0,
            jn: 0,
            jt: 0,
          });
        }
      }
      // Positional correction, once: push overlapping bodies apart along the
      // normal, split by inverse mass, with a small slop left in.
      for (const c of contacts) {
        const totalInv = c.a.invMass + c.b.invMass;
        if (totalInv === 0) continue;
        const correction = (Math.max(c.penetration - 0.5, 0) / totalInv) * 0.5;
        c.a.x -= c.nx * correction * c.a.invMass;
        c.a.y -= c.ny * correction * c.a.invMass;
        c.b.x += c.nx * correction * c.b.invMass;
        c.b.y += c.ny * correction * c.b.invMass;
      }
      // Sequential impulses with accumulated magnitudes: each pass, a contact
      // only applies the change since its last pass, and a normal impulse
      // never goes negative (contacts push, never pull). Twin supports under
      // one body converge on sharing the load instead of each applying the
      // whole stop in turn.
      for (let iteration = 0; iteration < SOLVER_ITERATIONS; iteration += 1) {
        for (const c of contacts) {
          if (c.a.sleeping && c.b.sleeping) continue;
          const va = pointVelocity(c.a, c.point.x, c.point.y);
          const vb = pointVelocity(c.b, c.point.x, c.point.y);
          const rvx = vb.x - va.x;
          const rvy = vb.y - va.y;
          const vn = rvx * c.nx + rvy * c.ny;
          const kn = effectiveMass(c.a, c.b, c.point.x, c.point.y, c.nx, c.ny);
          if (kn === 0) continue;
          const target = c.bounce;
          const djn = (-(vn - target)) / kn;
          const jnNew = Math.max(0, c.jn + djn);
          const appliedN = jnNew - c.jn;
          c.jn = jnNew;
          applyImpulse(c.a, -appliedN * c.nx, -appliedN * c.ny, c.point.x, c.point.y);
          applyImpulse(c.b, appliedN * c.nx, appliedN * c.ny, c.point.x, c.point.y);
          // Friction, clamped to the normal impulse actually holding.
          const va2 = pointVelocity(c.a, c.point.x, c.point.y);
          const vb2 = pointVelocity(c.b, c.point.x, c.point.y);
          const tx = -c.ny;
          const ty = c.nx;
          const vt = (vb2.x - va2.x) * tx + (vb2.y - va2.y) * ty;
          const kt = effectiveMass(c.a, c.b, c.point.x, c.point.y, tx, ty);
          if (kt === 0) continue;
          const djt = -vt / kt;
          const jtNew = Math.max(-c.mu * c.jn, Math.min(c.mu * c.jn, c.jt + djt));
          const appliedT = jtNew - c.jt;
          c.jt = jtNew;
          applyImpulse(c.a, -appliedT * tx, -appliedT * ty, c.point.x, c.point.y);
          applyImpulse(c.b, appliedT * tx, appliedT * ty, c.point.x, c.point.y);
          if (c.a.sleeping || c.b.sleeping) {
            wake(c.a);
            wake(c.b);
          }
        }
      }
      // Sleep slow bodies that are resting on a nearly flat support, and
      // freeze the level's own crates and stars the moment they are slow
      // and flat-supported: a settled tower stays settled instead of the
      // solver's residual jitter slowly walking it apart and rolling a star
      // off its perch with nobody touching it. A body only freezes while it
      // is slow; any real hit kicks it above the threshold and it tumbles
      // freely again. A body with no support (falling) never freezes.
      for (const body of bodies) {
        if (body.static || body.dead) continue;
        const speed = Math.hypot(body.vx, body.vy) + Math.abs(body.va) * 20;
        const flatSupport = body._supported && Math.abs(body._supportNx) < 0.12;
        if (speed < 6 && flatSupport) {
          body.sleepTime += dt;
          if (body.sleepTime > 0.5) body.sleeping = true;
        } else {
          body.sleepTime = 0;
        }
        // The level's own crates freeze the moment they are slow and
        // flat-supported, so a settled tower never walks itself apart. A
        // star freezes too, but only while it rests on one of the level's
        // own bodies (a crate): a star still rolling on the floor toward a
        // basket must keep rolling, and a crate that cannot tilt cannot
        // roll a star off its perch anyway.
        if (body.owned && speed < 40 && flatSupport) {
          const starOnOwned = body.kind === 'star' && body._supportBody && body._supportBody.owned;
          if (body.kind === 'crate' || starOnOwned) {
            body.vx = 0;
            body.vy = 0;
            body.va = 0;
            if (Math.abs(body.angle) < 0.06) body.angle *= 0.9;
          }
        }
      }
      for (let i = bodies.length - 1; i >= 0; i -= 1) {
        if (bodies[i].dead && bodies[i].kind !== 'floor' && bodies[i].kind !== 'wall') {
          bodies.splice(i, 1);
        }
      }
    },
    /** The body under a point (topmost first), for grabbing and erasing. */
    bodyAt(x, y) {
      for (let i = bodies.length - 1; i >= 0; i -= 1) {
        const body = bodies[i];
        if (body.kind === 'floor' || body.kind === 'wall') continue;
        if (body.shape === 'circle') {
          if (Math.hypot(x - body.x, y - body.y) <= body.r) return body;
        } else {
          const dx = x - body.x;
          const dy = y - body.y;
          const lx = dx * Math.cos(-body.angle) - dy * Math.sin(-body.angle);
          const ly = dx * Math.sin(-body.angle) + dy * Math.cos(-body.angle);
          if (Math.abs(lx) <= body.hw && Math.abs(ly) <= body.hh) return body;
        }
      }
      return null;
    },
  };
}
