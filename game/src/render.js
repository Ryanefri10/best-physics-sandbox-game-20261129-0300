// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin
// filled with the backdrop colour. The toolbar, the physics bodies, the
// particles and the panels are all drawn here; the same geometry drives the
// click hit-testing the input layer uses.
import { FIELD, FLOOR_Y, FONT, LEVELS, PALETTE, TOOLS } from './config.js';
import { SLING as SLING_POS } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** Toolbar geometry, shared with the input layer. */
export const TOOLBAR = { y: 0, height: 64 };
export const TOOL_BUTTONS = TOOLS.map((tool, index) => ({
  id: tool.id,
  label: tool.label,
  key: tool.key,
  x: 16 + index * 84,
  y: 8,
  w: 76,
  h: 48,
}));
export const RUN_BUTTON = { x: 884, y: 8, w: 92, h: 48 };
export const RESET_BUTTON = { x: 984, y: 8, w: 92, h: 48 };
export const GRAVITY_SLIDER = { x: 1100, y: 26, w: 156, h: 12 };
/** Level chips on the title screen. */
export const LEVEL_CHIPS = LEVELS.map((level, index) => ({
  index,
  x: (FIELD.width - 560) / 2,
  y: 392 + index * 60,
  w: 560,
  h: 50,
}));

/** Hit-test a point in playfield coordinates against the clickable UI. */
export function hitTest(x, y, screen, levelId) {
  if (screen === SCREEN_TITLE) {
    for (const chip of LEVEL_CHIPS) {
      if (x >= chip.x && x <= chip.x + chip.w && y >= chip.y && y <= chip.y + chip.h) {
        return { type: 'level', index: chip.index };
      }
    }
    return null;
  }
  if (y < TOOLBAR.height) {
    for (const button of TOOL_BUTTONS) {
      if (x >= button.x && x <= button.x + button.w && y >= button.y && y <= button.y + button.h) {
        return { type: 'tool', id: button.id };
      }
    }
    if (levelId === 'bridge' || levelId === 'launch') {
      if (x >= RUN_BUTTON.x && x <= RUN_BUTTON.x + RUN_BUTTON.w && y >= RUN_BUTTON.y && y <= RUN_BUTTON.y + RUN_BUTTON.h) {
        return { type: 'run' };
      }
    }
    if (x >= RESET_BUTTON.x && x <= RESET_BUTTON.x + RESET_BUTTON.w && y >= RESET_BUTTON.y && y <= RESET_BUTTON.y + RESET_BUTTON.h) {
      return { type: 'reset' };
    }
    if (
      x >= GRAVITY_SLIDER.x - 6 && x <= GRAVITY_SLIDER.x + GRAVITY_SLIDER.w + 6 &&
      y >= GRAVITY_SLIDER.y - 10 && y <= GRAVITY_SLIDER.y + GRAVITY_SLIDER.h + 10
    ) {
      return { type: 'gravity', value: Math.max(0, Math.min(2000, Math.round(((x - GRAVITY_SLIDER.x) / GRAVITY_SLIDER.w) * 2000))) };
    }
    return { type: 'toolbar' };
  }
  return null;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fixed decor: the same hills and clouds every run.
const decorRandom = mulberry32(20261129);
const CLOUDS = Array.from({ length: 7 }, () => ({
  x: decorRandom() * 1280,
  y: 70 + decorRandom() * 130,
  scale: 0.6 + decorRandom() * 0.9,
  speed: 4 + decorRandom() * 7,
}));
const HILLS_FAR = Array.from({ length: 9 }, (_, i) => ({ x: i * 160, r: 130 + decorRandom() * 90 }));
const HILLS_NEAR = Array.from({ length: 7 }, (_, i) => ({ x: i * 200 + 40, r: 110 + decorRandom() * 80 }));

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('Score ');
  const starsLabel = cachedLabel('Stars ');
  const budgetLabel = cachedLabel('Parts ');
  const gravityLabel = cachedLabel('Gravity ');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, bold) {
    const key = `${size}${bold ? 'b' : ''}`;
    if (!fonts.has(key)) fonts.set(key, `${bold ? '700 ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawSky(state) {
    const gradient = context.createLinearGradient(0, 0, 0, FIELD.height);
    gradient.addColorStop(0, PALETTE.skyTop);
    gradient.addColorStop(0.55, PALETTE.skyMid);
    gradient.addColorStop(0.85, PALETTE.skyLow);
    context.fillStyle = gradient;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Sun with a warm glow.
    const glow = context.createRadialGradient(1120, 110, 10, 1120, 110, 130);
    glow.addColorStop(0, PALETTE.sunCore);
    glow.addColorStop(0.4, PALETTE.sun);
    glow.addColorStop(1, 'rgba(255,217,138,0)');
    context.fillStyle = glow;
    context.fillRect(980, -30, 280, 280);
    context.fillStyle = PALETTE.sunCore;
    context.beginPath();
    context.arc(1120, 110, 34, 0, Math.PI * 2);
    context.fill();
    // Drifting clouds (they move with elapsed time, so a staged shot is fixed).
    context.fillStyle = PALETTE.cloud;
    for (const cloud of CLOUDS) {
      const cx = ((cloud.x + state.elapsed * cloud.speed) % 1400) - 60;
      const cy = cloud.y;
      const s = cloud.scale;
      context.beginPath();
      context.arc(cx, cy, 22 * s, 0, Math.PI * 2);
      context.arc(cx + 24 * s, cy - 8 * s, 18 * s, 0, Math.PI * 2);
      context.arc(cx + 48 * s, cy, 20 * s, 0, Math.PI * 2);
      context.fill();
    }
    // Two parallax hill lines.
    context.fillStyle = PALETTE.hillFar;
    for (const hill of HILLS_FAR) {
      context.beginPath();
      context.arc(hill.x, FLOOR_Y + 40, hill.r, Math.PI, 0);
      context.fill();
    }
    context.fillStyle = PALETTE.hillNear;
    for (const hill of HILLS_NEAR) {
      context.beginPath();
      context.arc(hill.x, FLOOR_Y + 60, hill.r, Math.PI, 0);
      context.fill();
    }
  }

  function drawGround(state) {
    const level = LEVELS[state.levelIndex];
    if (level.id === 'bridge') {
      // The chasm: a dark pit between the two floor segments.
      context.fillStyle = PALETTE.chasm;
      context.fillRect(560, FLOOR_Y - 4, 180, FIELD.height - FLOOR_Y + 4);
      const pit = context.createLinearGradient(0, FLOOR_Y, 0, FIELD.height);
      pit.addColorStop(0, '#2c3f5e');
      pit.addColorStop(1, '#0d1524');
      context.fillStyle = pit;
      context.fillRect(566, FLOOR_Y + 6, 168, FIELD.height - FLOOR_Y - 6);
      context.fillStyle = '#31465f';
      context.font = `700 20px ${FONT}`;
      context.textAlign = 'center';
      context.fillText('THE CHASM', 650, 700);
    }
    context.fillStyle = PALETTE.ground;
    context.fillRect(0, FLOOR_Y, FIELD.width, FIELD.height - FLOOR_Y);
    context.fillStyle = PALETTE.groundTop;
    context.fillRect(0, FLOOR_Y, FIELD.width, 10);
    context.fillStyle = PALETTE.groundDark;
    for (let x = 20; x < FIELD.width; x += 90) {
      context.fillRect(x, FLOOR_Y + 22, 46, 5);
      context.fillRect(x + 30, FLOOR_Y + 38, 30, 4);
    }
  }

  function drawBody(body, state) {
    const { x, y, angle } = body;
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    if (body.shape === 'circle') {
      if (body.kind === 'star') {
        context.fillStyle = PALETTE.starGlow;
        context.beginPath();
        context.arc(0, 0, body.r + 9, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = PALETTE.star;
        context.beginPath();
        for (let i = 0; i < 10; i += 1) {
          const radius = i % 2 === 0 ? body.r + 4 : (body.r + 4) * 0.45;
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          if (i === 0) context.moveTo(Math.cos(a) * radius, Math.sin(a) * radius);
          else context.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
        }
        context.closePath();
        context.fill();
        context.restore();
        return;
      }
      const gradient = context.createRadialGradient(-body.r * 0.3, -body.r * 0.35, body.r * 0.2, 0, 0, body.r);
      gradient.addColorStop(0, '#ffffff');
      gradient.addColorStop(0.25, body.color);
      gradient.addColorStop(1, body.color);
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(0, 0, body.r, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = 'rgba(0,0,0,0.25)';
      context.lineWidth = 2;
      context.stroke();
      if (body.kind === 'wheel' || body.kind === 'cart') {
        context.strokeStyle = 'rgba(255,255,255,0.75)';
        context.lineWidth = 3;
        for (let i = 0; i < 3; i += 1) {
          const a = (i / 3) * Math.PI * 2;
          context.beginPath();
          context.moveTo(0, 0);
          context.lineTo(Math.cos(a) * (body.r - 3), Math.sin(a) * (body.r - 3));
          context.stroke();
        }
        context.fillStyle = PALETTE.wheelHub;
        context.beginPath();
        context.arc(0, 0, Math.max(5, body.r * 0.25), 0, Math.PI * 2);
        context.fill();
      } else {
        // A dot that shows the ball is rolling.
        context.fillStyle = 'rgba(255,255,255,0.8)';
        context.beginPath();
        context.arc(body.r * 0.45, -body.r * 0.4, Math.max(2.5, body.r * 0.14), 0, Math.PI * 2);
        context.fill();
      }
    } else {
      const w = body.hw * 2;
      const h = body.hh * 2;
      if (body.kind === 'floor' || body.kind === 'ledge' || body.kind === 'basket' || body.kind === 'wall2') {
        context.fillStyle = body.color;
        context.fillRect(-body.hw, -body.hh, w, h);
        context.fillStyle = 'rgba(255,255,255,0.18)';
        context.fillRect(-body.hw, -body.hh, w, 3);
      } else if (body.kind === 'ramp') {
        context.fillStyle = PALETTE.woodDark;
        context.fillRect(-body.hw, -body.hh, w, h);
        context.fillStyle = PALETTE.woodLight;
        context.fillRect(-body.hw, -body.hh, w, 3);
      } else {
        // Wooden crate / beam: plank fill, grain lines, darker edge.
        context.fillStyle = body.color;
        context.fillRect(-body.hw, -body.hh, w, h);
        context.strokeStyle = PALETTE.woodDark;
        context.lineWidth = 2;
        context.strokeRect(-body.hw, -body.hh, w, h);
        context.strokeStyle = 'rgba(0,0,0,0.22)';
        context.lineWidth = 1.5;
        context.beginPath();
        context.moveTo(-body.hw + 4, 0);
        context.lineTo(body.hw - 4, 0);
        context.moveTo(-body.hw + 4, -body.hh / 2);
        context.lineTo(body.hw - 4, -body.hh / 2);
        context.moveTo(-body.hw + 4, body.hh / 2);
        context.lineTo(body.hw - 4, body.hh / 2);
        context.stroke();
        // Corner bolts on beams.
        if (body.kind === 'beam') {
          context.fillStyle = PALETTE.metalDark;
          context.beginPath();
          context.arc(-body.hw + 8, 0, 3, 0, Math.PI * 2);
          context.arc(body.hw - 8, 0, 3, 0, Math.PI * 2);
          context.fill();
        }
      }
    }
    context.restore();
  }

  function drawSling(state) {
    if (LEVELS[state.levelIndex].id !== 'topple') return;
    const { x, y } = SLING_POS;
    context.strokeStyle = '#5d4023';
    context.lineWidth = 7;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(x - 16, y + 44);
    context.lineTo(x, y + 8);
    context.lineTo(x + 16, y + 44);
    context.stroke();
    context.fillStyle = '#7a5230';
    context.beginPath();
    context.arc(x, y + 6, 7, 0, Math.PI * 2);
    context.fill();
  }

  function drawSlingBand(pull) {
    if (!pull) return;
    const { x, y } = SLING_POS;
    context.strokeStyle = 'rgba(40,24,12,0.85)';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(x, y + 6);
    context.lineTo(pull.x, pull.y);
    context.stroke();
    context.fillStyle = PALETTE.ballRed;
    context.beginPath();
    context.arc(pull.x, pull.y, 12, 0, Math.PI * 2);
    context.fill();
  }

  function drawGoal(state) {
    const level = LEVELS[state.levelIndex];
    if (level.id === 'bridge' && state.goal) {
      const { x, y } = state.goal;
      context.strokeStyle = PALETTE.flagPole;
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x, y - 120);
      context.stroke();
      context.fillStyle = PALETTE.flag;
      context.beginPath();
      context.moveTo(x, y - 120);
      context.lineTo(x + 46, y - 106);
      context.lineTo(x, y - 92);
      context.closePath();
      context.fill();
      text('GOAL', x, y - 132, 20, PALETTE.hudText, 'center', true);
    }
    if (level.id === 'launch' && state.basket) {
      text('BASKET', state.basket.x, state.basket.top - 14, 20, PALETTE.hudText, 'center', true);
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      const alpha = 1 - p.age / p.life;
      context.globalAlpha = Math.max(0, alpha);
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x, p.y, p.size * alpha + 1, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawToolbar(state, screen, ui) {
    context.fillStyle = PALETTE.hudPanel;
    context.fillRect(0, 0, FIELD.width, TOOLBAR.height);
    context.fillStyle = PALETTE.hudEdge;
    context.fillRect(0, TOOLBAR.height - 2, FIELD.width, 2);
    for (const button of TOOL_BUTTONS) {
      const selected = state.tool === button.id;
      context.fillStyle = selected ? PALETTE.hudAmber : 'rgba(255,255,255,0.10)';
      context.fillRect(button.x, button.y, button.w, button.h);
      context.strokeStyle = selected ? '#fff3c4' : PALETTE.hudEdge;
      context.lineWidth = selected ? 3 : 1;
      context.strokeRect(button.x, button.y, button.w, button.h);
      text(button.label, button.x + button.w / 2, button.y + 21, 15, selected ? '#1d2b40' : PALETTE.hudText, 'center', selected);
      text(`[${button.key}]`, button.x + button.w / 2, button.y + 40, 12, selected ? '#1d2b40' : '#9fb4cc', 'center');
    }
    const level = LEVELS[state.levelIndex];
    const canRun = level.id === 'bridge' || level.id === 'launch';
    if (canRun) {
      const running = state.phase === 'run';
      context.fillStyle = running ? PALETTE.hudGreen : PALETTE.hudAmber;
      context.fillRect(RUN_BUTTON.x, RUN_BUTTON.y, RUN_BUTTON.w, RUN_BUTTON.h);
      text(running ? 'RUNNING' : 'RUN ▶', RUN_BUTTON.x + RUN_BUTTON.w / 2, RUN_BUTTON.y + 31, 17, '#1d2b40', 'center', true);
    } else {
      context.fillStyle = 'rgba(255,255,255,0.07)';
      context.fillRect(RUN_BUTTON.x, RUN_BUTTON.y, RUN_BUTTON.w, RUN_BUTTON.h);
      text('LIVE', RUN_BUTTON.x + RUN_BUTTON.w / 2, RUN_BUTTON.y + 31, 15, '#9fb4cc', 'center', true);
    }
    context.fillStyle = 'rgba(255,255,255,0.10)';
    context.fillRect(RESET_BUTTON.x, RESET_BUTTON.y, RESET_BUTTON.w, RESET_BUTTON.h);
    context.strokeStyle = PALETTE.hudEdge;
    context.lineWidth = 1;
    context.strokeRect(RESET_BUTTON.x, RESET_BUTTON.y, RESET_BUTTON.w, RESET_BUTTON.h);
    text('RESET', RESET_BUTTON.x + RESET_BUTTON.w / 2, RESET_BUTTON.y + 31, 15, PALETTE.hudText, 'center', true);
    // Gravity slider.
    text('GRAVITY', GRAVITY_SLIDER.x + GRAVITY_SLIDER.w / 2, GRAVITY_SLIDER.y - 6, 11, '#9fb4cc', 'center', true);
    context.fillStyle = 'rgba(255,255,255,0.18)';
    context.fillRect(GRAVITY_SLIDER.x, GRAVITY_SLIDER.y, GRAVITY_SLIDER.w, GRAVITY_SLIDER.h);
    context.fillStyle = PALETTE.hudAmber;
    const knob = GRAVITY_SLIDER.x + (state.gravity / 2000) * GRAVITY_SLIDER.w;
    context.fillRect(GRAVITY_SLIDER.x, GRAVITY_SLIDER.y, knob - GRAVITY_SLIDER.x, GRAVITY_SLIDER.h);
    context.fillStyle = '#fff3c4';
    context.fillRect(knob - 3, GRAVITY_SLIDER.y - 5, 6, GRAVITY_SLIDER.h + 10);
    text(gravityLabel(Math.round(state.gravity)), GRAVITY_SLIDER.x + GRAVITY_SLIDER.w / 2, GRAVITY_SLIDER.y + 30, 12, PALETTE.hudText, 'center');
    // Score / stars / budget, under the level name.
    void screen;
    void ui;
  }

  /** The level name and goal as a caption under the toolbar, where the
   * playfield is empty sky — the toolbar itself is too crowded for them. */
  function drawLevelCaption(state) {
    const level = LEVELS[state.levelIndex];
    const name = `${level.name} — `;
    context.font = `700 16px ${FONT}`;
    const nameW = context.measureText(name).width;
    context.font = `13px ${FONT}`;
    const goalW = context.measureText(level.goal).width;
    const w = nameW + goalW + 24;
    context.fillStyle = 'rgba(10,18,32,0.55)';
    context.fillRect(8, 72, w, 26);
    text(name, 20, 90, 16, PALETTE.hudText, 'left', true);
    text(level.goal, 20 + nameW, 90, 13, '#c8d6e6', 'left');
  }

  function drawStatusBar(state) {
    const level = LEVELS[state.levelIndex];
    const budget = level.budget === Infinity ? '∞' : `${budgetLabel(state.budgetUsed)} / ${level.budget}`;
    const left = 16;
    const y = FIELD.height - 18;
    context.fillStyle = 'rgba(10,18,32,0.6)';
    context.fillRect(0, FIELD.height - 34, FIELD.width, 34);
    text(scoreLabel(state.score), left, y, 17, PALETTE.hudText, 'left', true);
    text(starsLabel(`${state.stars}/${state.starsTotal}`), 180, y, 17, PALETTE.hudAmber, 'left', true);
    text(budget, 300, y, 17, PALETTE.hudText, 'left');
    const phase = state.phase === 'won' ? 'COMPLETE!' : state.phase === 'build' ? 'BUILD — place parts, then RUN' : state.phase === 'run' ? 'RUNNING' : '';
    text(phase, FIELD.width - 16, y, 17, state.phase === 'won' ? PALETTE.hudGreen : PALETTE.hudText, 'right', true);
    if (state.message && state.messageTime > 0) {
      text(state.message, FIELD.width / 2, 96, 20, PALETTE.hudAmber, 'center', true);
    }
  }

  function drawTitle(state, best) {
    context.fillStyle = 'rgba(10,18,32,0.45)';
    context.fillRect(0, TOOLBAR.height, FIELD.width, 320);
    context.shadowColor = PALETTE.titleShadow;
    context.shadowBlur = 18;
    text('TUMBLEWORKS', FIELD.width / 2, 190, 72, PALETTE.title, 'center', true);
    context.shadowBlur = 0;
    text('A physics sandbox — build it, break it, launch it.', FIELD.width / 2, 232, 22, PALETTE.hudText, 'center');
    text('Drag parts from the toolbar. Balls, beams, ramps and wheels all tumble for real.', FIELD.width / 2, 264, 17, '#c8d6e6', 'center');
    text('Three challenges plus free play — pick one:', FIELD.width / 2, 330, 19, PALETTE.hudAmber, 'center', true);
    for (const chip of LEVEL_CHIPS) {
      const level = LEVELS[chip.index];
      const selected = state.levelIndex === chip.index;
      context.fillStyle = selected ? 'rgba(255,201,60,0.92)' : PALETTE.hudPanel;
      context.fillRect(chip.x, chip.y, chip.w, chip.h);
      context.strokeStyle = selected ? '#fff3c4' : PALETTE.hudEdge;
      context.lineWidth = selected ? 3 : 1;
      context.strokeRect(chip.x, chip.y, chip.w, chip.h);
      text(level.name, chip.x + 18, chip.y + 20, 18, selected ? '#1d2b40' : PALETTE.hudText, 'left', true);
      text(level.goal, chip.x + 18, chip.y + 40, 12.5, selected ? '#1d2b40' : '#9fb4cc', 'left');
    }
    text(`Best score ${best}`, FIELD.width / 2, 392 + LEVELS.length * 60 + 18, 17, PALETTE.hudText, 'center');
    text('Click a challenge to start — Space starts the highlighted one.', FIELD.width / 2, 392 + LEVELS.length * 60 + 46, 15, '#9fb4cc', 'center');
  }

  function drawPanel(title, lines, prompt) {
    const width = 640;
    const height = 150 + lines.length * 34 + 64;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(10,18,32,0.86)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.hudEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    text(title, FIELD.width / 2, y + 72, 44, PALETTE.title, 'center', true);
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 128 + i * 34, 21, PALETTE.hudText, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 18, PALETTE.hudAmber, 'center');
  }

  /** Paint one frame: sky, ground, bodies, toolbar, status bar, panels. */
  function draw(state, screen, best, ui) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#11141b';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawSky(state);
    drawGround(state);
    drawGoal(state);
    drawSling(state);
    for (const body of state.physics.bodies) {
      if (body.kind === 'floor' || body.kind === 'wall') continue;
      drawBody(body, state);
    }
    drawParticles(state);
    if (ui && ui.slingPull) drawSlingBand(ui.slingPull);
    // A ghost of the part about to be placed, at the mouse.
    if (ui && ui.mouse && ui.ghost && screen === SCREEN_PLAY) {
      context.globalAlpha = 0.45;
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(ui.mouse.x, ui.mouse.y, ui.ghost.r ?? 20, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
      return;
    }
    drawToolbar(state, screen, ui);
    drawLevelCaption(state);
    drawStatusBar(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The tower will wait for you.'], 'Press P or click to resume');
    } else if (screen === SCREEN_OVER) {
      const lines = [
        `Score ${state.score} — best ${Math.max(best, state.score)}`,
        state.starsTotal > 0 ? `Stars ${state.stars} of ${state.starsTotal}` : 'Free play — nothing to win, everything to break.',
      ];
      drawPanel(
        state.phase === 'won' ? 'Challenge complete!' : 'Time to rebuild',
        lines,
        'Press Space for the next challenge, or click a level above',
      );
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
