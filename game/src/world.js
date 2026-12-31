// The curling itself: stone physics, sheet rules, end scoring, and an AI
// skip that practises candidate shots in simulation before calling its own.
// Pure logic with no DOM, so it can be exercised headlessly.

import { SHEET, PHYSICS, speedForPower, powerForSpeed, drawSpeed } from './config.js';
import { clamp, bell } from './random.js';

let nextId = 1;
export function makeStone(team, x, y) {
  return {
    id: nextId++, team, x, y, vx: 0, vy: 0,
    spin: 0, angle: 0, moving: false, out: false,
    contact: false, delivered: false, seed: (nextId * 2654435761) % 997,
  };
}
export function cloneStones(stones) {
  return stones.map((s) => ({ ...s }));
}
export function stoneSpeed(s) { return Math.hypot(s.vx, s.vy); }
export function allStopped(stones) {
  return stones.every((s) => !s.moving || s.out);
}

// Advance every moving stone by dt. opts.sweepTeam is the team whose
// sweepers are working (only their delivered stone benefits); events, if
// given, collects collisions and stones leaving play for sound/particles.
export function stepPhysics(stones, dt, opts = {}) {
  const events = opts.events || null;
  for (const s of stones) {
    if (!s.moving || s.out) continue;
    let speed = stoneSpeed(s);
    if (speed <= 0) { s.moving = false; continue; }
    const sweeping = opts.sweepTeam === s.team && s.delivered;
    const friction = PHYSICS.friction * (sweeping ? PHYSICS.sweepFrictionScale : 1);
    // Curl: lateral acceleration grows as the stone slows, the way a real
    // stone bends hardest late in its run. Sweeping straightens it.
    if (s.spin !== 0) {
      const late = clamp(1.25 - speed / 6.5, 0.45, 1.25);
      const a = s.spin * PHYSICS.curlAccel * late * (sweeping ? PHYSICS.sweepCurlScale : 1);
      s.vx += (-s.vy / speed) * a * dt;
      s.vy += (s.vx / speed) * a * dt;
    }
    speed = stoneSpeed(s);
    const slowed = Math.max(0, speed - friction * dt);
    if (slowed <= PHYSICS.stopSpeed && speed < 0.12) {
      s.vx = 0; s.vy = 0; s.moving = false;
    } else {
      s.vx *= slowed / speed; s.vy *= slowed / speed;
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.angle += s.spin * speed * dt * 1.5;
    const r = SHEET.stoneR;
    if (s.x - r > SHEET.backX || Math.abs(s.y) - r > SHEET.halfWidth || s.x + r < SHEET.startX - 0.7) {
      s.out = true; s.moving = false;
      if (events) events.push({ type: 'out', stone: s, x: s.x, y: s.y });
    }
  }
  // Stone-on-stone: equal masses, near-elastic, with a whisper of
  // tangential grip so hits can roll a little sideways.
  const minD = SHEET.stoneR * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (a.out) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (b.out) continue;
      const dx = b.x - a.x; const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d; const ny = dy / d;
      const overlap = (minD - d) / 2 + 0.0005;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const rvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rvn < 0) {
        const impulse = -(1 + PHYSICS.restitution) / 2 * rvn;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        const tx = -ny; const ty = nx;
        const rvt = (b.vx - a.vx) * tx + (b.vy - a.vy) * ty;
        a.vx += rvt * 0.04 * tx; a.vy += rvt * 0.04 * ty;
        b.vx -= rvt * 0.04 * tx; b.vy -= rvt * 0.04 * ty;
        b.spin += a.spin * 0.25;
        a.spin *= 0.55;
        a.moving = stoneSpeed(a) > 0.01;
        b.moving = true;
        if (a.delivered || b.delivered) { a.contact = true; b.contact = true; }
        if (events) events.push({
          type: 'hit', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
          strength: clamp(-rvn / 3, 0.08, 1),
        });
      }
    }
  }
}

// Launch a fresh stone for `team` and run the whole shot out in simulation.
// Used for the aim preview, the AI's practice shots, and headless tests.
export function simulateShot(stones, team, angle, power, spin, opts = {}) {
  const sim = cloneStones(stones).filter((s) => !s.out);
  for (const s of sim) { s.delivered = false; s.contact = false; }
  const stone = makeStone(team, SHEET.hackX, 0);
  const speed = speedForPower(clamp(power, 0, 1));
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  stone.spin = spin;
  stone.moving = true;
  stone.delivered = true;
  sim.push(stone);
  const path = opts.recordPath ? [{ x: stone.x, y: stone.y }] : null;
  const dt = 1 / 120;
  // Optional stand-in for competent sweeping: a steady friction discount.
  const sweepTeam = -1; // the friction discount below stands in for sweeping
  const savedFriction = PHYSICS.friction;
  if (opts.sweepAssist) PHYSICS.friction = savedFriction * opts.sweepAssist;
  let steps = 0;
  while (!allStopped(sim) && steps < 2400) {
    stepPhysics(sim, dt, { sweepTeam });
    if (path && steps % 6 === 0) path.push({ x: stone.x, y: stone.y });
    steps++;
  }
  PHYSICS.friction = savedFriction;
  if (path) path.push({ x: stone.x, y: stone.y });
  return { stones: sim, stone, path, seconds: steps * dt };
}

// After everything stops: hog-line rule for the delivered stone, then drop
// every stone that left play. Returns human-readable rule notes.
export function settleRules(stones, delivered) {
  const notes = [];
  if (delivered && !delivered.out && !delivered.contact) {
    if (delivered.x - SHEET.stoneR <= SHEET.farHogX) {
      delivered.out = true;
      notes.push('Hogged! The stone never fully crossed the far hog line, so it comes off.');
    }
  }
  for (const s of stones) {
    if (s.out && s !== delivered) notes.push('A stone slid out of play and is removed.');
  }
  return notes;
}

export function stonesInHouse(stones) {
  return stones
    .filter((s) => !s.out)
    .map((s) => ({ stone: s, d: Math.hypot(s.x - SHEET.teeX, s.y) }))
    .filter((e) => e.d <= SHEET.houseR + SHEET.stoneR)
    .sort((a, b) => a.d - b.d);
}

// Standard scoring: only the team with the closest stone scores, one point
// for each of its stones closer than the opponent's best.
export function scoreEnd(stones) {
  const ranked = stonesInHouse(stones);
  if (ranked.length === 0) return { team: -1, points: 0, ranked };
  const winner = ranked[0].stone.team;
  let points = 0;
  for (const e of ranked) {
    if (e.stone.team !== winner) break;
    points++;
  }
  return { team: winner, points, ranked };
}

// Heuristic worth of a position for `team`, used by the AI skip.
export function positionValue(stones, team) {
  const live = stones.filter((s) => !s.out);
  const { team: scorer, points, ranked } = scoreEnd(live);
  let value = 0;
  if (scorer === team) value += points * 130;
  else if (scorer !== -1) value -= points * 130;
  for (const e of ranked) {
    const worth = (2.0 - e.d) * 16 + (e.stone.x > SHEET.teeX ? 5 : 0);
    value += e.stone.team === team ? worth : -worth;
  }
  if (ranked.length) value += ranked[0].stone.team === team ? 22 : -22;
  for (const s of live) {
    const guardZone = s.x > SHEET.farHogX && s.x < SHEET.teeX - SHEET.houseR && Math.abs(s.y) < 1.25;
    if (guardZone) value += s.team === team ? 11 : -11;
  }
  return value;
}

export function expectedCurl(spin, distance) {
  return spin * 0.5 * Math.pow(clamp(distance / 20, 0, 1.15), 1.7);
}

// The AI skip: build a menu of real curling calls (draws, guards, takeouts,
// freezes), practise each in simulation, keep the best, then add human-ish
// execution error for the chosen difficulty.
export function aiChooseShot(stones, team, rng, difficulty, thrownMine) {
  const opp = 1 - team;
  const candidates = [];
  const add = (label, tx, ty, extraSpeed, spins, powerScales) => {
    const distance = Math.hypot(tx - SHEET.hackX, ty);
    for (const spin of spins) {
      const aimY = ty - expectedCurl(spin, distance);
      const angle = Math.atan2(aimY, tx - SHEET.hackX);
      // The AI sweeps its own stones, so it throws a touch lighter than
      // unswept draw weight; the practice sims use the same discount.
      const basePower = powerForSpeed((drawSpeed(distance) + extraSpeed) * 0.93);
      for (const scale of powerScales) {
        candidates.push({ label, tx, ty, angle, spin, extraSpeed, power: clamp(basePower * scale, 0.05, 1) });
      }
    }
  };

  add('Draw to the button', SHEET.teeX, 0, 0, [-0.7, 0, 0.7], [0.985, 1]);
  add('Draw behind cover', SHEET.teeX + 0.45, 0.42, 0, [-0.7, 0.7], [1]);
  add('Draw behind cover', SHEET.teeX + 0.45, -0.42, 0, [-0.7, 0.7], [1]);
  add('Corner guard', 17.1, 0.85, 0, [-0.5, 0.5], [1]);
  add('Corner guard', 17.1, -0.85, 0, [-0.5, 0.5], [1]);
  if (thrownMine < 3) add('Centre guard', 16.9, 0, 0, [-0.5, 0, 0.5], [1]);

  const ranked = stonesInHouse(stones);
  const ownBest = ranked.find((e) => e.stone.team === team);
  if (ownBest) {
    add('Freeze to our stone', ownBest.stone.x + 0.32, ownBest.stone.y, 0, [-0.5, 0.5], [1]);
  }
  for (const e of ranked.filter((r) => r.stone.team === opp).slice(0, 4)) {
    add('Takeout!', e.stone.x, e.stone.y, 1.15, [0, -0.45, 0.45], [1]);
    add('Peel it out', e.stone.x, e.stone.y, 2.0, [0], [1]);
  }
  // Guards in the way of the house are worth peeling late in the end.
  if (thrownMine >= 3) {
    for (const s of stones.filter((st) => !st.out && st.team === opp
      && st.x > SHEET.farHogX && st.x < SHEET.teeX - SHEET.houseR && Math.abs(st.y) < 1.1).slice(0, 2)) {
      add('Peel the guard', s.x, s.y, 1.7, [0], [1]);
    }
  }

  let best = null;
  for (const c of candidates) {
    const sim = simulateShot(stones, team, c.angle, c.power, c.spin, { sweepAssist: 0.86 });
    let value = positionValue(sim.stones, team);
    if (sim.stone.out) value -= 30;
    if (!sim.stone.contact && sim.stone.x - SHEET.stoneR <= SHEET.farHogX) value -= 60;
    value -= c.extraSpeed * 7; // heavy shots are riskier than the sim admits
    if (thrownMine < 2 && c.label.includes('guard')) value += 9;
    value += rng() * 1.5;
    if (!best || value > best.value) best = { ...c, value };
  }
  best.angle += bell(rng) * difficulty.aimError;
  best.power = clamp(best.power * (1 + bell(rng) * difficulty.powerError), 0.05, 1);
  return best;
}
