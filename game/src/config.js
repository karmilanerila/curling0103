// Button & Broom — sheet geometry and tuning, in metres.
// World axes: x runs down the sheet from the hack (0) toward the house,
// y runs across the sheet, 0 on the centre line.

export const SHEET = {
  halfWidth: 2.375,
  hackX: 0,
  nearHogX: 2.4,
  farHogX: 13.6,
  teeX: 20,
  backX: 21.83,
  houseR: 1.83,
  ringR: [1.83, 1.22, 0.61, 0.15],
  stoneR: 0.145,
  startX: -0.4,
  endX: 23.2,
};

export const PHYSICS = {
  friction: 0.62,          // m/s^2 of ice drag on a sliding stone
  sweepFrictionScale: 0.60, // sweeping cuts drag almost in half
  sweepCurlScale: 0.5,      // ...and straightens the curl
  curlAccel: 0.04,          // lateral acceleration at full spin
  restitution: 0.94,        // stone-on-stone bounciness
  stopSpeed: 0.035,         // below this a stone is at rest
  minSpeed: 2.1,            // delivery speed at zero power
  maxSpeed: 7.6,            // delivery speed at full power
  timeScale: 1.45,          // game clock runs a touch fast while sliding
};

export const MATCH = {
  ends: 3,
  stonesPerEnd: 6,
  teams: [
    { id: 'you', name: 'YOU', handle: '#e0342b', handleDark: '#8f1d17', cloth: '#c22a22' },
    { id: 'ai', name: 'NORTH AI', handle: '#f5b921', handleDark: '#9a6d05', cloth: '#1d5f7a' },
  ],
};

export const DIFFICULTY = [
  { name: 'Amateur', aimError: 0.011, powerError: 0.045 },
  { name: 'Club', aimError: 0.006, powerError: 0.026 },
  { name: 'Champion', aimError: 0.0032, powerError: 0.014 },
];

export const PALETTE = {
  arenaTop: '#0b1d33',
  arenaBottom: '#123a5c',
  ice: '#e8f3fa',
  iceEdge: '#b9d6e8',
  board: '#0e2c47',
  boardText: '#ffd75e',
  line: '#2b6ea6',
  hogLine: '#d63a2f',
  ringBlue: '#1f6fb4',
  ringRed: '#d63a2f',
  granite: '#9aa3ab',
  graniteDark: '#6d767f',
  ink: '#0d2233',
  panel: 'rgba(8, 28, 46, 0.88)',
  panelEdge: 'rgba(255, 255, 255, 0.22)',
  gold: '#ffd75e',
  white: '#ffffff',
};

export function speedForPower(power) {
  return PHYSICS.minSpeed + (PHYSICS.maxSpeed - PHYSICS.minSpeed) * power;
}
export function powerForSpeed(speed) {
  return (speed - PHYSICS.minSpeed) / (PHYSICS.maxSpeed - PHYSICS.minSpeed);
}
// Speed that friction alone would bring to rest exactly at distance d.
export function drawSpeed(distance) {
  return Math.sqrt(2 * PHYSICS.friction * Math.max(0, distance));
}
