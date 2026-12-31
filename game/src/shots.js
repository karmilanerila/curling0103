// Deterministic showcase scenes for screenshots (?shot=title|aim|sweep|house).
// Each returns state overrides describing a real moment of a match.

import { makeStone } from './world.js';
import { powerForSpeed, drawSpeed } from './config.js';

function stone(team, x, y, angle = 0.4) {
  const s = makeStone(team, x, y);
  s.angle = angle;
  return s;
}

export function shotScene(name) {
  if (name === 'aim') {
    const target = stone(1, 20.18, 0.28, 0.9);
    const stones = [
      target,
      stone(0, 19.52, -0.72, 2.1),
      stone(1, 17.25, 0.52, 1.4),
      stone(0, 20.78, -0.95, 0.2),
      stone(1, 19.1, 1.05, 2.8),
    ];
    return {
      phase: 'aim', stones, turn: 0, hammer: 0, end: 2,
      scores: [2, 1], endScores: [[2, 0]], thrown: [2, 3],
      aim: { x: target.x, y: target.y }, spin: 0.66, shotCall: 'TAKEOUT',
      suggestedPower: powerForSpeed(drawSpeed(20.2) + 1.15),
      message: 'Your stone — take out the shot stone!',
      shotStoneId: target.id,
      camera: { cx: 11.2, cy: 0.55, zoom: 1.02 },
    };
  }
  if (name === 'sweep') {
    const delivered = stone(0, 15.1, 0.38, 1.2);
    delivered.vx = 3.35; delivered.vy = 0.16;
    delivered.spin = 0.66; delivered.moving = true; delivered.delivered = true;
    const stones = [
      delivered,
      stone(1, 20.12, -0.22, 0.7),
      stone(0, 19.45, 0.78, 2.4),
      stone(1, 17.4, -0.6, 1.1),
    ];
    const trail = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      trail.push({ x: t * 15.1, y: 0.38 * t * t - 0.12 * Math.sin(t * 2.4) });
    }
    return {
      phase: 'slide', stones, delivered, turn: 0, hammer: 1, end: 2,
      scores: [2, 1], endScores: [[2, 0]], thrown: [3, 3],
      sweeping: true, sweepStamina: 64, trail, trailTeam: 0,
      message: 'Sweeping carries it to the house!',
      camera: { cx: 16.9, cy: 0.2, zoom: 2.0 },
    };
  }
  if (name === 'house') {
    const stones = [
      stone(0, 20.08, 0.14, 0.5),
      stone(0, 19.62, -0.48, 1.9),
      stone(1, 20.72, 0.62, 2.6),
      stone(1, 18.95, 1.0, 0.1),
      stone(0, 21.05, -0.85, 1.2),
    ];
    return {
      phase: 'endSummary', stones, turn: 0, hammer: 1, end: 2,
      scores: [4, 1], endScores: [[2, 0], [2, 1]], thrown: [6, 6],
      summaryTitle: 'You score 2!',
      summarySub: 'Two red stones count. North AI takes the hammer for End 3.',
      shotStoneId: stones[0].id,
      camera: { cx: 22.4, cy: 0, zoom: 1.8 },
    };
  }
  // Title scene: a dressed house behind the championship banner.
  const stones = [
    stone(0, 20.05, 0.1, 0.4),
    stone(1, 19.55, -0.55, 1.7),
    stone(0, 20.65, 0.75, 2.9),
    stone(1, 17.3, 0.45, 1.0),
    stone(0, 19.0, 1.1, 0.2),
    stone(1, 21.1, -0.7, 2.2),
  ];
  return {
    phase: 'title', stones, turn: 0, hammer: 0, end: 1,
    scores: [0, 0], endScores: [], thrown: [0, 0],
    camera: { cx: 11.0, cy: -0.75, zoom: 0.97 },
  };
}
