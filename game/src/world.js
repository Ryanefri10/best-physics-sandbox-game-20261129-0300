// TUMBLEWORKS rules and state, with no drawing and no browser in it: the
// physics world, the three challenges plus free play, the build tools, the
// budget, the score and the win checks. step() advances one fixed step and
// returns what happened as bit flags, so the caller can react without the
// world knowing about screens or sound. Nothing here uses Math.random; the
// seed only decorates the scene (clouds, crate colours).
import { BUDGET_POINTS, FIELD, FLOOR_Y, GRAVITY, LEVELS, STAR_POINTS, STEP, TIME_BONUS_MAX } from './config.js';
import { createPhysics } from './physics.js';
import { createRandom } from './random.js';

export const EVENT_STAR = 1;
export const EVENT_WIN = 2;
export const EVENT_LOST = 4;
export const EVENT_BUDGET = 8;
export const EVENT_PLACE = 16;
export const EVENT_BOMB = 32;
export const EVENT_RUN = 64;
export const EVENT_RESET = 128;

/** The sling the topple level fires from. */
export const SLING = { x: 150, y: 470 };

const BALL_COLORS = ['#e5534b', '#4f9fd8', '#5cb85c', '#f2c94c', '#9b7ede'];
const CRATE_COLORS = ['#b98a4e', '#c99a5e', '#a87a3e'];

function starPoints(cx, cy, r) {
  const points = [];
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? r : r * 0.45;
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    points.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
  }
  return points;
}

export function createWorld(random) {
  let physics = createPhysics();
  const state = {
    levelIndex: 0,
    phase: 'build', // 'build' | 'run' | 'won'
    score: 0,
    stars: 0,
    starsTotal: 0,
    budgetUsed: 0,
    elapsed: 0,
    runTimer: 0,
    gravity: GRAVITY,
    wind: 0,
    tool: 'ball',
    // The player's own placements this level (for erase + budget display).
    placed: [],
    // Star bodies with their home positions, for the knock check.
    starBodies: [],
    cart: null,
    goal: null,
    basket: null,
    peg: null,
    weight: null,
    particles: [],
    message: '',
    messageTime: 0,
    best: 0,
  };
  // The renderer reads state.physics.bodies; keep the live physics object
  // on the state so it always paints the current world.
  state.physics = physics;

  function addFloor(x0, x1) {
    const cx = (x0 + x1) / 2;
    physics.addStaticBox(cx, FLOOR_Y + 40, (x1 - x0) / 2, 40, { color: '#6e5233', kind: 'floor' });
  }

  function addCrate(x, y, size, color) {
    return physics.addBox(x, y, size / 2, size / 2, 0, {
      color: color ?? CRATE_COLORS[Math.floor(random() * CRATE_COLORS.length)],
      kind: 'crate',
      owned: true,
      restitution: 0.1,
      friction: 0.6,
    });
  }

  function addStar(x, y) {
    const body = physics.addCircle(x, y, 17, {
      color: '#ffc93c',
      kind: 'star',
      owned: true,
      restitution: 0.35,
      friction: 0.4,
    });
    state.starBodies.push({ body, homeX: x, homeY: y, collected: false });
    state.starsTotal += 1;
    return body;
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2;
      const v = speed * (0.4 + random() * 0.6);
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v - 60,
        life: 0.5 + random() * 0.5,
        age: 0,
        size: 3 + random() * 5,
        color,
      });
    }
  }

  function buildTopple() {
    // A crate tower on the right, three stars riding on it.
    const baseY = FLOOR_Y;
    addCrate(920, baseY - 30, 60);
    addCrate(980, baseY - 30, 60);
    addCrate(1040, baseY - 30, 60);
    addCrate(950, baseY - 90, 60);
    addCrate(1010, baseY - 90, 60);
    addCrate(980, baseY - 150, 60);
    addStar(980, baseY - 200);
    // On the outer halves of the bottom crates: any closer to the middle and
    // the star's circle overlaps the middle row's side faces at spawn.
    addStar(890, baseY - 79);
    addStar(1070, baseY - 79);
    // A little ledge on the left so the scene reads as built, not empty.
    physics.addStaticBox(330, FLOOR_Y - 12, 90, 12, { color: '#8a6534', kind: 'ledge', owned: true });
    addCrate(330, FLOOR_Y - 54, 48);
    state.phase = 'run';
  }

  function buildBridge() {
    // The chasm: floor from 8..560 and 740..1272, nothing between.
    state.goal = { x: 1150, y: FLOOR_Y };
    state.cart = physics.addCircle(210, FLOOR_Y - 26, 24, {
      color: '#4f9fd8',
      kind: 'cart',
      owned: true,
      restitution: 0.2,
      friction: 0.15,
    });
    state.cart.vx = 0;
    // A ramp on the left edge hints the way across.
    physics.addStaticBox(520, FLOOR_Y - 30, 60, 10, { color: '#8a6534', kind: 'ledge', owned: true });
    state.phase = 'build';
  }

  function buildLaunch() {
    // The star balances on a peg high on the left; the basket waits below
    // on the right. The player builds a chute to guide it in.
    addStar(300, 330);
    state.peg = physics.addStaticBox(300, 360, 60, 10, { color: '#8a6534', kind: 'ledge', owned: true });
    // The basket: a wide U of three static boxes on the floor. Its walls are
    // low enough that a star arriving on a chute at about y 530 drops in
    // over them, and wide enough to forgive a fast star.
    state.basket = { x: 1060, y: FLOOR_Y - 30, hw: 80, top: FLOOR_Y - 110 };
    physics.addStaticBox(1060, FLOOR_Y - 8, 80, 8, { color: '#55627a', kind: 'basket', owned: true });
    physics.addStaticBox(980, FLOOR_Y - 20, 8, 12, { color: '#55627a', kind: 'basket', owned: true });
    physics.addStaticBox(1140, FLOOR_Y - 20, 8, 12, { color: '#55627a', kind: 'basket', owned: true });
    // A backboard so a wild star can bounce toward the basket, not past it.
    physics.addStaticBox(1180, FLOOR_Y - 120, 10, 120, { color: '#55627a', kind: 'wall2', owned: true });
    state.phase = 'build';
  }

  function reset(levelIndex) {
    physics = createPhysics();
    state.physics = physics;
    state.levelIndex = levelIndex;
    state.phase = 'build';
    state.score = 0;
    state.stars = 0;
    state.starsTotal = 0;
    state.budgetUsed = 0;
    state.elapsed = 0;
    state.runTimer = 0;
    state.placed = [];
    state.starBodies = [];
    state.cart = null;
    state.goal = null;
    state.basket = null;
    state.peg = null;
    state.weight = null;
    state.particles = [];
    state.message = '';
    state.messageTime = 0;
    const level = LEVELS[levelIndex];
    state.tool = level.tool;
    if (level.id === 'bridge') {
      addFloor(8, 560);
      addFloor(740, 1272);
    } else {
      addFloor(8, 1272);
    }
    if (level.id === 'topple') buildTopple();
    else if (level.id === 'bridge') buildBridge();
    else if (level.id === 'launch') buildLaunch();
    else state.phase = 'run';
    return state;
  }

  function level() {
    return LEVELS[state.levelIndex];
  }

  function budgetLeft() {
    const budget = level().budget;
    return budget === Infinity ? Infinity : budget - state.budgetUsed;
  }

  function spendBudget() {
    if (level().budget === Infinity) return true;
    if (state.budgetUsed >= level().budget) return false;
    state.budgetUsed += 1;
    return true;
  }

  /** Place one part at (x, y); for beams/ramps the drag defines size/angle. */
  function place(tool, x, y, drag) {
    let events = 0;
    if (tool === 'bomb') {
      if (!spendBudget()) return EVENT_BUDGET;
      burst(x, y, '#ff9d3c', 26, 320);
      for (const body of physics.bodies) {
        if (body.static) continue;
        const dx = body.x - x;
        const dy = body.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist < 260 && dist > 1) {
          const force = (1 - dist / 260) * 900;
          body.vx += (dx / dist) * force;
          body.vy += (dy / dist) * force - 120;
          body.sleeping = false;
          body.sleepTime = 0;
        }
      }
      return EVENT_BOMB;
    }
    if (tool === 'grab' || tool === 'erase') return 0;
    if (!spendBudget()) return EVENT_BUDGET;
    let body = null;
    const color = BALL_COLORS[Math.floor(random() * BALL_COLORS.length)];
    if (tool === 'ball') {
      const r = drag ? Math.max(14, Math.min(42, Math.hypot(drag.x - x, drag.y - y) / 2)) : 22;
      body = physics.addCircle(x, y, r, { color, kind: 'ball', restitution: 0.45, friction: 0.35 });
    } else if (tool === 'box') {
      body = physics.addBox(x, y, 26, 26, 0, { color: '#b98a4e', kind: 'box', restitution: 0.15, friction: 0.6 });
    } else if (tool === 'beam') {
      const angle = drag ? Math.atan2(drag.y - y, drag.x - x) : -0.35;
      const len = drag ? Math.max(60, Math.min(320, Math.hypot(drag.x - x, drag.y - y))) : 150;
      body = physics.addBox(x, y, len / 2, 8, angle, { color: '#d9ab6a', kind: 'beam', restitution: 0.1, friction: 0.7 });
    } else if (tool === 'ramp') {
      const angle = drag ? Math.atan2(drag.y - y, drag.x - x) : -0.5;
      body = physics.addStaticBox(x, y, 70, 8, { color: '#8a6534', kind: 'ramp' });
      body.angle = angle;
    } else if (tool === 'wheel') {
      body = physics.addCircle(x, y, 26, { color: '#3c3f46', kind: 'wheel', restitution: 0.3, friction: 0.25 });
    }
    if (body) {
      state.placed.push(body);
      events |= EVENT_PLACE;
    }
    return events;
  }

  /** Fire one sling ball: drag from the sling, release to launch. */
  function fireSling(pullX, pullY) {
    if (!spendBudget()) return EVENT_BUDGET;
    const dx = SLING.x - pullX;
    const dy = SLING.y - pullY;
    const power = Math.min(1, Math.hypot(dx, dy) / 220);
    if (power < 0.12) {
      state.budgetUsed -= 1;
      return 0;
    }
    const ball = physics.addCircle(SLING.x, SLING.y, 20, {
      color: BALL_COLORS[Math.floor(random() * BALL_COLORS.length)],
      kind: 'shot',
      restitution: 0.4,
      friction: 0.3,
    });
    ball.vx = (dx / Math.hypot(dx, dy)) * power * 1150;
    ball.vy = (dy / Math.hypot(dx, dy)) * power * 1150;
    state.placed.push(ball);
    return EVENT_PLACE;
  }

  function eraseAt(x, y) {
    const body = physics.bodyAt(x, y);
    if (body && !body.owned && state.placed.includes(body)) {
      physics.removeBody(body);
      state.placed.splice(state.placed.indexOf(body), 1);
      state.budgetUsed = Math.max(0, state.budgetUsed - 1);
      burst(x, y, '#aab6c8', 10, 140);
      return true;
    }
    return false;
  }

  /** Start the run phase (bridge / launch): release the cart, drop the peg. */
  function run() {
    let events = EVENT_RUN;
    if (state.phase !== 'build') return 0;
    state.phase = 'run';
    state.runTimer = 0;
    if (state.cart) {
      state.cart.vx = 400;
      state.cart.sleeping = false;
    }
    if (state.peg) {
      physics.removeBody(state.peg);
      state.peg = null;
      events |= EVENT_PLACE;
    }
    return events;
  }

  function checkWin() {
    if (state.phase === 'won') return 0;
    const levelId = level().id;
    if (levelId === 'topple' || levelId === 'launch') {
      if (state.starsTotal > 0 && state.stars >= state.starsTotal) {
        state.phase = 'won';
        const timeBonus = Math.max(0, TIME_BONUS_MAX - Math.floor(state.elapsed) * 5);
        state.score += state.stars * STAR_POINTS + (level().budget - state.budgetUsed) * BUDGET_POINTS + timeBonus;
        burst(640, 300, '#ffc93c', 60, 420);
        burst(640, 300, '#7ee2a0', 40, 360);
        return EVENT_WIN;
      }
    } else if (levelId === 'bridge') {
      const cart = state.cart;
      if (cart && cart.x > 1000 && cart.y > FLOOR_Y - 80 && Math.abs(cart.vx) < 400) {
        state.phase = 'won';
        const timeBonus = Math.max(0, TIME_BONUS_MAX - Math.floor(state.elapsed) * 5);
        state.score += 1500 + (level().budget - state.budgetUsed) * BUDGET_POINTS + timeBonus;
        burst(state.goal.x, FLOOR_Y - 60, '#7ee2a0', 60, 420);
        return EVENT_WIN;
      }
    }
    return 0;
  }

  function step(dt) {
    let events = 0;
    state.elapsed += dt;
    if (state.phase === 'run' || state.phase === 'won') {
      state.runTimer += dt;
      // The cart is motorised: a steady forward drive while it runs, so a
      // bridge is about building a path, not about preserving one launch's
      // momentum through every bump. Capped, so it never outruns the scene.
      if (state.cart && state.phase === 'run' && state.cart.vx < 320) {
        state.cart.vx += 600 * dt;
      }
      // A stalled cart hops: the drive alone cannot lift it over a low
      // step (a beam's end, a ledge edge), so a short hop pops it up and
      // forward instead of leaving it wedged against the step forever.
      if (state.cart && state.phase === 'run') {
        const cart = state.cart;
        state.hopCooldown = Math.max(0, (state.hopCooldown ?? 0) - dt);
        if (cart.vx < 40 && cart._supported && Math.abs(cart._supportNx ?? 0) < 0.12 && state.hopCooldown <= 0) {
          cart.vy = -240;
          cart.vx = 120;
          state.hopCooldown = 0.6;
        }
      }
      physics.step(dt, state.gravity, state.wind);
    }
    // Stars: collected once knocked far from home (topple) or landed in the
    // basket (launch — falling to the floor alone does not count).
    for (const star of state.starBodies) {
      if (star.collected) continue;
      const moved = Math.hypot(star.body.x - star.homeX, star.body.y - star.homeY);
      const speed = Math.hypot(star.body.vx, star.body.vy);
      let collected = false;
      if (level().id === 'launch') {
        collected =
          star.body.x > 982 && star.body.x < 1138 && star.body.y > FLOOR_Y - 110 && star.body.y < FLOOR_Y + 10;
      } else {
        collected = moved > 90 || (star.body.y > FLOOR_Y - 40 && speed < 30 && moved > 30);
      }
      if (collected) {
        star.collected = true;
        state.stars += 1;
        state.score += STAR_POINTS;
        burst(star.body.x, star.body.y, '#ffc93c', 24, 300);
        events |= EVENT_STAR;
      }
    }
    events |= checkWin();
    // The bridge cart fell in the chasm or rolled away: back to build.
    if (level().id === 'bridge' && state.phase === 'run') {
      const cart = state.cart;
      const lost = !cart || cart.dead || cart.y > FLOOR_Y + 120;
      if (lost || state.runTimer > 14) {
        state.phase = 'build';
        state.runTimer = 0;
        if (cart) physics.removeBody(cart);
        state.cart = physics.addCircle(210, FLOOR_Y - 26, 24, {
          color: '#4f9fd8',
          kind: 'cart',
          owned: true,
          restitution: 0.2,
          friction: 0.3,
        });
        state.message = lost ? 'The cart fell in! Build the bridge stronger.' : 'Time! The cart never made it — adjust and run again.';
        state.messageTime = 3;
        events |= EVENT_LOST;
      }
    }
    // The launch star rolled off with nowhere to go: respawn it on the peg
    // and go back to build — the player's chute stays up.
    if (level().id === 'launch' && state.phase === 'run' && state.runTimer > 10) {
      const star = state.starBodies[0];
      const inBasket = star && star.collected;
      if (!inBasket && state.stars === 0) {
        if (star) physics.removeBody(star.body);
        state.starBodies = [];
        state.starsTotal = 0;
        state.peg = physics.addStaticBox(300, 360, 60, 10, { color: '#8a6534', kind: 'ledge', owned: true });
        addStar(300, 330);
        state.phase = 'build';
        state.runTimer = 0;
        state.message = 'The star missed the basket — build a better chute.';
        state.messageTime = 3;
        events |= EVENT_LOST;
      }
    }
    if (state.messageTime > 0) state.messageTime -= dt;
    // Particles always animate.
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        state.particles.splice(i, 1);
        continue;
      }
      p.vy += 500 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    return events;
  }

  function starPolygon(body) {
    return starPoints(body.x, body.y, body.r + 4);
  }

  reset(0);
  return {
    state,
    level,
    reset,
    place,
    fireSling,
    eraseAt,
    run,
    budgetLeft,
    step,
    starPolygon,
    get physics() {
      return physics;
    },
  };
}
