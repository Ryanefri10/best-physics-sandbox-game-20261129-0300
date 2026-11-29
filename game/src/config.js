// TUMBLEWORKS — a physics sandbox game. Every tuning number and colour in
// one place. The playfield is a fixed 1280x720 logical area; the renderer
// scales it to the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second. */
export const STEP = 1 / 60;

/** Gravity, in px per second squared (the slider moves it 0..2000). */
export const GRAVITY = 900;

/** The floor's top edge and the side walls. */
export const FLOOR_Y = 660;
export const WALL_LEFT = 8;
export const WALL_RIGHT = 1272;

/** How many solver iterations each step runs (stability vs cost). */
export const SOLVER_ITERATIONS = 4;

/** Bodies slower than this (px/s) for a while are put to sleep by the world. */
export const SLEEP_SPEED = 6;

/** Points for a star, per unspent budget part, and for finishing fast. */
export const STAR_POINTS = 500;
export const BUDGET_POINTS = 100;
export const TIME_BONUS_MAX = 300;

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'tumbleworks.best';

/** The toolbar buttons, in order, with their hotkeys. */
export const TOOLS = [
  { id: 'ball', key: '1', label: 'Ball' },
  { id: 'box', key: '2', label: 'Box' },
  { id: 'beam', key: '3', label: 'Beam' },
  { id: 'ramp', key: '4', label: 'Ramp' },
  { id: 'wheel', key: '5', label: 'Wheel' },
  { id: 'bomb', key: '6', label: 'Bomb' },
  { id: 'grab', key: '7', label: 'Grab' },
  { id: 'erase', key: '8', label: 'Erase' },
];

/** The three challenges and free play. */
export const LEVELS = [
  {
    id: 'topple',
    name: '1 · Topple the Tower',
    goal: 'Knock all 3 stars off the tower — 6 balls, drag from the sling to aim.',
    budget: 6,
    tool: 'ball',
  },
  {
    id: 'bridge',
    name: '2 · Bridge the Gap',
    goal: 'Build a bridge over the chasm, then press RUN to roll the cart home.',
    budget: 10,
    tool: 'beam',
  },
  {
    id: 'launch',
    name: '3 · Launch the Star',
    goal: 'Drop the weight on the seesaw and fling the star into the basket.',
    budget: 8,
    tool: 'box',
  },
  {
    id: 'free',
    name: 'Free Play',
    goal: 'No budget, no goal — build whatever tumbles. Gravity slider on the right.',
    budget: Infinity,
    tool: 'ball',
  },
];

export const PALETTE = {
  skyTop: '#274b7a',
  skyMid: '#5d8fc4',
  skyLow: '#f2c078',
  horizonGlow: '#ffd98a',
  sun: '#ffd98a',
  sunCore: '#fff3c4',
  hillFar: '#6f8f6a',
  hillNear: '#4e7a4c',
  ground: '#8a6b46',
  groundTop: '#6f9e4e',
  groundDark: '#6e5233',
  chasm: '#1d2b40',
  wood: '#b98a4e',
  woodDark: '#8a6534',
  woodLight: '#d9ab6a',
  metal: '#7d8aa0',
  metalDark: '#55627a',
  metalLight: '#aab6c8',
  ballRed: '#e5534b',
  ballBlue: '#4f9fd8',
  ballGreen: '#5cb85c',
  ballYellow: '#f2c94c',
  ballPurple: '#9b7ede',
  wheel: '#3c3f46',
  wheelHub: '#f2f2e8',
  star: '#ffc93c',
  starGlow: '#ffe9a3',
  flag: '#e5534b',
  flagPole: '#e8eef4',
  goalRing: '#7ee2a0',
  hudPanel: 'rgba(10,18,32,0.74)',
  hudEdge: '#5f7ea6',
  hudText: '#eef3f8',
  hudAmber: '#ffc93c',
  hudGreen: '#7ee2a0',
  hudRed: '#ff6b5e',
  cloud: 'rgba(255,244,224,0.85)',
  particle: '#ffd98a',
  title: '#fff3c4',
  titleShadow: 'rgba(20,30,50,0.55)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_MONO = '"SF Mono", "Cascadia Mono", Consolas, monospace';
