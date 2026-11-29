// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens: title,
// play, paused and game over.
//
// ?seed=N fixes the scene. ?shot=start|play|build|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, FIELD, LEVELS, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  EVENT_BOMB,
  EVENT_BUDGET,
  EVENT_LOST,
  EVENT_PLACE,
  EVENT_STAR,
  EVENT_WIN,
  SLING,
  createWorld,
} from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESET, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, GRAVITY_SLIDER, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, TOOLBAR, hitTest } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, null);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  // The drag in progress: sling pull, gravity slider, grab, or a placement.
  let drag = null;
  const ui = { mouse: input.mouse, slingPull: null, ghost: null };

  function announce(message) {
    status.textContent = message;
  }

  function startLevel(index) {
    world.reset(index);
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce(`Playing. ${LEVELS[index].name}. ${LEVELS[index].goal}`);
  }

  function endLevel() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(
      world.state.phase === 'won'
        ? `Challenge complete! Score ${world.state.score}. Best ${best}.`
        : `Level over. Score ${world.state.score}. Best ${best}.`,
    );
  }

  function handlePointerEvents() {
    for (const event of input.takeEvents()) {
      if (event.kind === 'down') {
        const hit = hitTest(event.x, event.y, screen, LEVELS[world.state.levelIndex].id);
        if (hit && hit.type === 'level') {
          startLevel(hit.index);
          continue;
        }
        if (hit && hit.type === 'tool') {
          world.state.tool = hit.id;
          audio.click();
          continue;
        }
        if (hit && hit.type === 'run') {
          const events = world.run();
          if (events) audio.click();
          continue;
        }
        if (hit && hit.type === 'reset') {
          world.reset(world.state.levelIndex);
          audio.click();
          continue;
        }
        if (hit && hit.type === 'gravity') {
          world.state.gravity = hit.value;
          drag = { kind: 'gravity' };
          continue;
        }
        if (hit && hit.type === 'toolbar') continue;
        if (screen === SCREEN_TITLE) {
          startLevel(world.state.levelIndex);
          continue;
        }
        if (screen !== SCREEN_PLAY) continue;
        // In the play area.
        const levelId = LEVELS[world.state.levelIndex].id;
        if (levelId === 'topple' && Math.hypot(event.x - SLING.x, event.y - SLING.y) < 110) {
          drag = { kind: 'sling', start: { x: event.x, y: event.y } };
          ui.slingPull = { x: event.x, y: event.y };
          continue;
        }
        const tool = world.state.tool;
        if (tool === 'bomb') {
          const events = world.place('bomb', event.x, event.y, null);
          if (events & EVENT_BOMB) audio.bomb();
          else if (events & EVENT_BUDGET) announce('Out of parts! Press R to reset the level.');
          continue;
        }
        if (tool === 'erase') {
          drag = { kind: 'erase' };
          if (world.eraseAt(event.x, event.y)) audio.click();
          continue;
        }
        if (tool === 'grab') {
          const body = world.physics.bodyAt(event.x, event.y);
          if (body) drag = { kind: 'grab', body };
          continue;
        }
        drag = { kind: 'place', tool, start: { x: event.x, y: event.y } };
      } else if (event.kind === 'up') {
        if (drag && drag.kind === 'sling') {
          const events = world.fireSling(event.x, event.y);
          if (events & EVENT_PLACE) audio.place();
          else if (events & EVENT_BUDGET) announce('Out of balls! Press R to reset the level.');
          ui.slingPull = null;
          drag = null;
        } else if (drag && drag.kind === 'place') {
          const moved = Math.hypot(event.x - drag.start.x, event.y - drag.start.y);
          const events = world.place(drag.tool, event.x, event.y, moved > 12 ? drag.start : null);
          if (events & EVENT_PLACE) audio.place();
          else if (events & EVENT_BUDGET) announce('Out of parts! Press R to reset the level.');
          drag = null;
        } else {
          drag = null;
        }
      }
    }
    // Live drags: gravity slider, grab, erase, sling pull.
    if (drag && drag.kind === 'gravity') {
      world.state.gravity = Math.max(0, Math.min(2000, Math.round(((input.mouse.x - GRAVITY_SLIDER.x) / GRAVITY_SLIDER.w) * 2000)));
    } else if (drag && drag.kind === 'grab' && drag.body) {
      const body = drag.body;
      body.sleeping = false;
      body.sleepTime = 0;
      body.vx = (input.mouse.x - body.x) * 12;
      body.vy = (input.mouse.y - body.y) * 12;
      body.va *= 0.7;
    } else if (drag && drag.kind === 'erase') {
      if (world.eraseAt(input.mouse.x, input.mouse.y)) audio.click();
    } else if (drag && drag.kind === 'sling') {
      ui.slingPull = { x: input.mouse.x, y: input.mouse.y };
    }
    const toolKey = input.takeToolKey();
    if (toolKey) world.state.tool = toolKey;
    // The placement ghost, for ball and wheel tools over the play area.
    const tool = world.state.tool;
    ui.ghost =
      screen === SCREEN_PLAY && (tool === 'ball' || tool === 'wheel') && input.mouse.y > TOOLBAR.height
        ? { r: tool === 'ball' ? 22 : 26 }
        : null;
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) audio.toggleMute();
    if (actions & ACTION_RESET && screen === SCREEN_PLAY) {
      world.reset(world.state.levelIndex);
      announce('Level reset.');
    }
    if (actions & ACTION_CONFIRM && screen === SCREEN_TITLE) startLevel(world.state.levelIndex);
    else if (actions & ACTION_CONFIRM && screen === SCREEN_OVER) {
      startLevel((world.state.levelIndex + 1) % LEVELS.length);
    } else if (actions & ACTION_CONFIRM && screen === SCREEN_PLAY) {
      const levelId = LEVELS[world.state.levelIndex].id;
      if (levelId === 'bridge' || levelId === 'launch') world.run();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function stepWorld() {
    const events = world.step(STEP);
    if (events & EVENT_STAR) {
      audio.star();
      announce(`Star! ${world.state.stars} of ${world.state.starsTotal}.`);
    }
    if (events & EVENT_BOMB) audio.bomb();
    if (events & EVENT_PLACE) audio.place();
    if (events & EVENT_LOST) announce(world.state.message);
    if (events & EVENT_WIN) {
      audio.win();
      endLevel();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    handlePointerEvents();
    if (screen !== SCREEN_PAUSED) {
      while (accumulator >= STEP) {
        stepWorld();
        accumulator -= STEP;
        if (screen === SCREEN_OVER) break;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, ui);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Tumbleworks. Pick a challenge, then build and break.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
