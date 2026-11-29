// The screenshot scenes behind ?shot=start|play|build|end. Each one plays the
// real rules forward from a fresh world — real sling shots, real bombs, real
// beams placed through the same place() calls the player's mouse uses — so the
// frame is what a short game really looks like and the same seed always gives
// the same frame.
import { STEP } from './config.js';
import { EVENT_WIN } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** Fire the sling with a fixed pull, then let the world run. */
function fireAndRun(world, pullX, pullY, seconds) {
  world.fireSling(pullX, pullY);
  for (let i = 0; i < seconds / STEP; i += 1) world.step(STEP);
}

/**
 * Set `world` to the named scene and return the screen to draw over it and
 * the best score to show. start: the title over a fresh tower with one ball
 * already flying. play: mid-collapse, two balls in and the tower tumbling.
 * build: the bridge level, beams across the chasm, the cart mid-roll. end:
 * the tower bombed flat, all three stars collected, confetti in the air.
 */
export function stageShot(name, world) {
  if (name === 'build') {
    world.reset(1);
    // A static ramp up from the left floor onto the ledge, then one long
    // beam from the ledge's edge down to the right floor: the way a player
    // bridges the chasm. The beam's ends rest on the ledge and the floor,
    // so it stays put while the cart crosses.
    world.place('ramp', 430, 650, { x: 470, y: 638 });
    world.place('beam', 650, 640, { x: 911, y: 679 });
    world.run();
    for (let i = 0; i < 2.6 / STEP; i += 1) world.step(STEP);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'end') {
    world.reset(0);
    // Two bombs at the tower's feet: the honest way to flatten it.
    world.place('bomb', 940, 640, null);
    world.place('bomb', 1020, 640, null);
    let won = false;
    for (let i = 0; i < 12 / STEP; i += 1) {
      if (world.step(STEP) & EVENT_WIN) {
        won = true;
        break;
      }
    }
    if (!won) {
      // A stubborn star: one more ball straight at it.
      fireAndRun(world, 60, 590, 4);
    }
    return { screen: SCREEN_OVER, best: world.state.score };
  }
  if (name === 'play') {
    world.reset(0);
    fireAndRun(world, 60, 580, 1.1);
    fireAndRun(world, 90, 540, 1.6);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  // start
  world.reset(0);
  fireAndRun(world, 70, 570, 0.55);
  return { screen: SCREEN_TITLE, best: 0 };
}
