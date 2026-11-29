// Keyboard + pointer input for the sandbox. Pointer down/up pairs are queued
// as events (with the drag start) so the loop can place parts, fire the
// sling, grab bodies or click toolbar buttons; one-shot keys (confirm,
// pause, reset, mute, tool hotkeys) are queued as bit flags and taken once.
import { FIELD } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_RESET = 8;

const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const TOOL_KEYS = { Digit1: 'ball', Digit2: 'box', Digit3: 'beam', Digit4: 'ramp', Digit5: 'wheel', Digit6: 'bomb', Digit7: 'grab', Digit8: 'erase' };

export function createInput(canvas) {
  let actions = 0;
  let toolKey = null;
  const mouse = { x: 0, y: 0, down: false };
  const events = [];
  let dragStart = null;

  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * FIELD.width,
      y: ((event.clientY - rect.top) / rect.height) * FIELD.height,
    };
  }

  function onKeyDown(event) {
    if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
      event.preventDefault();
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
      event.preventDefault();
    } else if (event.code === 'KeyM') {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (event.code === 'KeyR') {
      if (!event.repeat) actions |= ACTION_RESET;
    } else if (TOOL_KEYS[event.code]) {
      toolKey = TOOL_KEYS[event.code];
      event.preventDefault();
    }
  }

  function onPointerDown(event) {
    const pos = pointerPosition(event);
    mouse.x = pos.x;
    mouse.y = pos.y;
    mouse.down = true;
    dragStart = pos;
    events.push({ kind: 'down', x: pos.x, y: pos.y });
  }

  function onPointerMove(event) {
    const pos = pointerPosition(event);
    mouse.x = pos.x;
    mouse.y = pos.y;
  }

  function onPointerUp(event) {
    const pos = pointerPosition(event);
    mouse.x = pos.x;
    mouse.y = pos.y;
    mouse.down = false;
    events.push({ kind: 'up', x: pos.x, y: pos.y, drag: dragStart });
    dragStart = null;
  }

  function onBlur() {
    mouse.down = false;
    dragStart = null;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  return {
    mouse,
    /** The pointer events queued since the last call, then cleared. */
    takeEvents() {
      const taken = events.slice();
      events.length = 0;
      return taken;
    },
    /** The one-shot key presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** A tool hotkey pressed since the last call, or null. */
    takeToolKey() {
      const taken = toolKey;
      toolKey = null;
      return taken;
    },
  };
}
