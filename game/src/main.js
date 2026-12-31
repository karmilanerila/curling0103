// Button & Broom — Championship Curling. Match flow and game loop:
// title, aim/charge/throw, sweeping, AI turns, ends, hammer and scoring.

import { SHEET, PHYSICS, MATCH, DIFFICULTY, powerForSpeed, drawSpeed } from './config.js';
import { clamp, lerp, makeRng } from './random.js';
import {
  makeStone, stepPhysics, simulateShot, settleRules, scoreEnd,
  stonesInHouse, aiChooseShot, expectedCurl, allStopped,
} from './world.js';
import { draw, fitScale, screenToWorld } from './render.js';
import { attachInput } from './input.js';
import { SoundBank } from './audio.js';
import { shotScene } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const rng = makeRng(Number(params.get('seed')) || 20270101);
const sound = new SoundBank();

const SPIN_STEPS = [-1, -0.66, -0.33, 0, 0.33, 0.66, 1];

const st = {
  phase: 'title', stones: [], delivered: null, turn: 0, hammer: 0,
  end: 1, scores: [0, 0], endScores: [], thrown: [0, 0],
  aim: { x: SHEET.teeX, y: 0 }, spin: 0.33, power: 0, chargeDir: 1,
  suggestedPower: null, shotCall: 'DRAW', previewPath: null,
  message: '', messageUntil: 0, sweeping: false, sweepStamina: 100,
  trail: [], trailTeam: 0, particles: [], buttons: [], time: 0,
  camera: { cx: 11, cy: 0.35, scale: 48 }, camTarget: null, shake: 0,
  difficulty: 1, soundOn: true, help: false, aiPlan: null, aiTimer: 0,
  settleTimer: -1, summaryTitle: '', summarySub: '', matchDecided: false,
  winner: -1, shotStoneId: -1, sequence: [], seqIndex: 0,
};

let viewW = 1280; let viewH = 720;
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = window.innerWidth; viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function setMessage(text, seconds = 0) {
  st.message = text;
  st.messageUntil = seconds ? st.time + seconds : 0;
  if (statusEl) statusEl.textContent = text;
}

function aimAngle() {
  const dist = Math.hypot(st.aim.x - SHEET.hackX, st.aim.y);
  // The skip's broom is where the stone should pass, so the delivery line
  // is offset against the expected curl.
  return Math.atan2(st.aim.y - expectedCurl(st.spin, dist), st.aim.x - SHEET.hackX);
}

function updatePreview() {
  if (st.phase !== 'aim' && st.phase !== 'charge' && st.phase !== 'aiThink') {
    st.previewPath = null;
    return;
  }
  if (st.phase === 'aiThink' && st.aiPlan) {
    st.previewPath = simulateShot(st.stones, 1, st.aiPlan.angle, st.aiPlan.power,
      st.aiPlan.spin, { recordPath: true, sweepAssist: 0.86 }).path;
    return;
  }
  const power = st.phase === 'charge' ? st.power : (st.suggestedPower ?? powerForSpeed(drawSpeed(20)));
  st.previewPath = simulateShot(st.stones, 0, aimAngle(), Math.max(0.04, power),
    st.spin, { recordPath: true }).path;
}

function refreshShotStone() {
  const ranked = stonesInHouse(st.stones);
  st.shotStoneId = ranked.length ? ranked[0].stone.id : -1;
}

function callShot(call) {
  st.shotCall = call;
  const ranked = stonesInHouse(st.stones);
  const oppBest = ranked.find((e) => e.stone.team === 1);
  if (call === 'DRAW') {
    st.aim = { x: SHEET.teeX, y: 0 };
    st.suggestedPower = powerForSpeed(drawSpeed(SHEET.teeX));
  } else if (call === 'GUARD') {
    st.aim = { x: 16.9, y: 0 };
    st.suggestedPower = powerForSpeed(drawSpeed(16.9));
  } else if (call === 'TAKEOUT') {
    const t = oppBest ? oppBest.stone : { x: SHEET.teeX, y: 0 };
    st.aim = { x: t.x, y: t.y };
    st.suggestedPower = powerForSpeed(drawSpeed(Math.hypot(t.x, t.y)) + 1.15);
  } else if (call === 'PEEL') {
    const guard = st.stones.find((s) => !s.out && s.team === 1
      && s.x > SHEET.farHogX && s.x < SHEET.teeX - SHEET.houseR && Math.abs(s.y) < 1.2);
    const t = guard || (oppBest ? oppBest.stone : { x: SHEET.teeX, y: 0 });
    st.aim = { x: t.x, y: t.y };
    st.suggestedPower = powerForSpeed(drawSpeed(Math.hypot(t.x, t.y)) + 2.0);
  }
  updatePreview();
}

function startMatch() {
  st.scores = [0, 0];
  st.endScores = [];
  st.end = 1;
  st.hammer = 0;
  st.matchDecided = false;
  st.winner = -1;
  startEnd();
}

function startEnd() {
  st.stones = [];
  st.delivered = null;
  st.thrown = [0, 0];
  st.trail = [];
  st.sequence = [];
  for (let i = 0; i < MATCH.stonesPerEnd; i++) st.sequence.push(1 - st.hammer, st.hammer);
  st.seqIndex = 0;
  refreshShotStone();
  beginTurn();
}

function beginTurn() {
  st.turn = st.sequence[st.seqIndex];
  st.power = 0;
  st.sweeping = false;
  st.sweepStamina = 100;
  st.settleTimer = -1;
  if (st.turn === 0) {
    st.phase = 'aim';
    callShot(st.shotCall || 'DRAW');
    const left = MATCH.stonesPerEnd - st.thrown[0];
    setMessage(st.hammer === 0 && left === 1
      ? 'Last stone — the hammer is yours. Make it count!'
      : 'Your stone. Aim, set the curl, hold to charge.');
  } else {
    st.phase = 'aiThink';
    st.aiTimer = 1.25;
    st.aiPlan = aiChooseShot(st.stones, 1, rng, DIFFICULTY[st.difficulty], st.thrown[1]);
    st.aim = { x: st.aiPlan.tx, y: st.aiPlan.ty };
    st.spin = st.aiPlan.spin;
    setMessage(`North AI calls: ${st.aiPlan.label}`);
    updatePreview();
  }
}

function deliver(team, angle, power, spin) {
  const stone = makeStone(team, SHEET.hackX, 0);
  const speed = PHYSICS.minSpeed + (PHYSICS.maxSpeed - PHYSICS.minSpeed) * clamp(power, 0, 1);
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  stone.spin = spin;
  stone.moving = true;
  stone.delivered = true;
  for (const s of st.stones) s.delivered = false;
  st.stones.push(stone);
  st.delivered = stone;
  st.thrown[team]++;
  st.trail = [{ x: stone.x, y: stone.y }];
  st.trailTeam = team;
  st.sweepStamina = 100;
  st.sweeping = false;
  st.previewPath = null;
  st.phase = team === 0 ? 'slide' : 'aiSlide';
  sound.release();
  setMessage(team === 0 ? 'Away she goes — sweep when it needs carry!' : `North AI throws: ${st.aiPlan ? st.aiPlan.label : ''}`);
}

function spawnParticles(x, y, count, colour, speed, confetti = false) {
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const v = (0.3 + rng() * 0.7) * speed;
    st.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (confetti ? 1.6 : 0),
      life: 0, maxLife: confetti ? 2.6 + rng() : 0.45 + rng() * 0.4,
      size: confetti ? 0.09 + rng() * 0.08 : 0.02 + rng() * 0.035,
      colour, confetti, rot: rng() * 7, vrot: (rng() - 0.5) * 9,
    });
  }
}

function finishShot() {
  const notes = settleRules(st.stones, st.delivered);
  const hogged = notes.some((n) => n.startsWith('Hogged'));
  st.stones = st.stones.filter((s) => !s.out);
  st.delivered = null;
  st.sweeping = false;
  sound.setSlide(0, false);
  refreshShotStone();
  st.seqIndex++;
  if (hogged) sound.hogged();
  if (st.seqIndex >= st.sequence.length) {
    finishEnd(notes);
    return;
  }
  if (notes.length) setMessage(notes[0], 2.6);
  const keepMessage = notes.length > 0;
  beginTurn();
  if (keepMessage) setMessage(notes[0], 2.6);
}

function finishEnd(notes) {
  const { team, points } = scoreEnd(st.stones);
  const row = [0, 0];
  if (team !== -1) row[team] = points;
  st.endScores.push(row);
  st.scores[0] += row[0];
  st.scores[1] += row[1];
  const endLabel = st.end > MATCH.ends ? 'Extra end' : `End ${st.end}`;
  if (team === -1) {
    st.summaryTitle = `${endLabel}: blank end`;
    st.summarySub = 'No stone in the house. The hammer stays where it is.';
  } else if (team === 0) {
    st.summaryTitle = `You score ${points}!`;
    st.summarySub = `${endLabel} to you. North AI takes the hammer next.`;
    spawnParticles(SHEET.teeX, 0, 90, '#e0342b', 2.4, true);
    spawnParticles(SHEET.teeX, 0, 60, '#ffd75e', 2.0, true);
  } else {
    st.summaryTitle = `North AI scores ${points}`;
    st.summarySub = `${endLabel} to the AI. The hammer comes to you next.`;
  }
  if (notes.length && team === -1) st.summarySub = notes[0];
  // Scoring team gives up the hammer; a blank end keeps it.
  if (team !== -1) st.hammer = 1 - team;
  st.matchDecided = st.end >= MATCH.ends && st.scores[0] !== st.scores[1];
  if (st.matchDecided) st.winner = st.scores[0] > st.scores[1] ? 0 : 1;
  if (st.end >= MATCH.ends && !st.matchDecided) {
    st.summarySub += ' Scores level — extra end to decide it!';
  }
  sound.score(team === 0);
  st.phase = 'endSummary';
  setMessage(st.summaryTitle);
}

function continueFromSummary() {
  if (st.matchDecided) {
    st.phase = 'matchOver';
    setMessage(st.winner === 0 ? 'You win the championship!' : 'North AI wins the match.');
    if (st.winner === 0) {
      spawnParticles(SHEET.teeX, 0, 160, '#ffd75e', 3, true);
      spawnParticles(SHEET.teeX - 1, 0.6, 100, '#e0342b', 2.6, true);
    }
    sound.score(st.winner === 0);
  } else {
    st.end++;
    startEnd();
  }
}

function aiSweepDecision() {
  const d = st.delivered;
  if (!d || !d.moving || d.contact) return false;
  if (st.sweepStamina <= 4) return false;
  const speed = Math.hypot(d.vx, d.vy);
  const predictedStopX = d.x + (speed * speed) / (2 * PHYSICS.friction) * Math.max(0.2, d.vx / Math.max(speed, 0.01));
  const targetX = st.aiPlan ? st.aiPlan.tx + (st.aiPlan.extraSpeed > 0 ? 0.4 : 0) : SHEET.teeX;
  return predictedStopX < targetX - 0.1 && d.x < SHEET.teeX - 0.4;
}

function updateSlide(dt, input) {
  const simDt = dt * PHYSICS.timeScale;
  const wantSweep = st.phase === 'slide'
    ? (input.pointerDown || input.held('Space') || input.held('KeyS'))
    : aiSweepDecision();
  st.sweeping = wantSweep && st.sweepStamina > 0 && st.delivered && st.delivered.moving;
  if (st.sweeping) st.sweepStamina = Math.max(0, st.sweepStamina - 34 * dt);
  else st.sweepStamina = Math.min(100, st.sweepStamina + 16 * dt);

  const events = [];
  const sub = 4;
  for (let i = 0; i < sub; i++) {
    stepPhysics(st.stones, simDt / sub, {
      sweepTeam: st.sweeping ? st.delivered.team : -1, events,
    });
  }
  for (const e of events) {
    if (e.type === 'hit') {
      sound.click(e.strength);
      spawnParticles(e.x, e.y, Math.round(6 + e.strength * 16), '#ffffff', 0.9);
      if (e.strength > 0.55) st.shake = Math.min(0.16, e.strength * 0.16);
    }
  }
  const d = st.delivered;
  if (d) {
    st.trail.push({ x: d.x, y: d.y });
    if (st.trail.length > 260) st.trail.shift();
    if (st.sweeping && d.moving && rng() > 0.45) {
      spawnParticles(d.x + 0.4, d.y + (rng() - 0.5) * 0.5, 2, '#ffffff', 0.55);
    }
    sound.setSlide(d.moving ? Math.hypot(d.vx, d.vy) : 0, st.sweeping);
  }
  if (allStopped(st.stones)) {
    if (st.settleTimer < 0) st.settleTimer = 0.85;
    st.settleTimer -= dt;
    if (st.settleTimer <= 0) finishShot();
  }
}

function cameraTarget() {
  const fit = fitScale(viewW, viewH);
  const portrait = viewH > viewW * 1.05;
  switch (st.phase) {
    case 'title': return { cx: 11, cy: -0.75, scale: fit * 0.97 };
    case 'aim': return { cx: 11.2, cy: portrait ? 0 : 0.62, scale: fit * 1.02 };
    case 'charge': return { cx: 12.1, cy: portrait ? 0 : 0.55, scale: fit * 1.14 };
    case 'aiThink': return { cx: 11.2, cy: portrait ? 0 : 0.5, scale: fit * 1.02 };
    case 'slide':
    case 'aiSlide': {
      const d = st.delivered;
      const cx = d ? clamp(d.x + 2.6, 6.5, 19.7) : 16;
      return { cx, cy: d ? clamp(d.y * 0.45, -0.8, 0.8) : 0, scale: fit * (portrait ? 1.7 : 1.95) };
    }
    case 'endSummary': return { cx: 22.2, cy: 0, scale: fit * 1.85 };
    case 'matchOver': return { cx: 19.5, cy: 0, scale: fit * 2.15 };
    default: return { cx: 11, cy: 0, scale: fit };
  }
}

function updateCamera(dt) {
  const target = st.camTarget || cameraTarget();
  const k = shotMode ? 1 : 1 - Math.exp(-dt * 3.2);
  st.camera.cx = lerp(st.camera.cx, target.cx, k);
  st.camera.cy = lerp(st.camera.cy, target.cy, k);
  st.camera.scale = lerp(st.camera.scale, target.scale, k);
  if (st.shake > 0.001) {
    st.camera.cx += (rng() - 0.5) * st.shake;
    st.camera.cy += (rng() - 0.5) * st.shake;
    st.shake *= Math.exp(-dt * 7);
  }
}

function handleButton(id) {
  sound.ensure(); sound.ui();
  if (id === 'play' || id === 'play-again') startMatch();
  else if (id.startsWith('diff-')) st.difficulty = Number(id.slice(5));
  else if (id.startsWith('call-')) callShot(id.slice(5).toUpperCase());
  else if (id === 'curl-left' || id === 'curl-right') {
    const i = SPIN_STEPS.indexOf(st.spin);
    const next = clamp((i === -1 ? 3 : i) + (id === 'curl-left' ? -1 : 1), 0, SPIN_STEPS.length - 1);
    st.spin = SPIN_STEPS[next];
    updatePreview();
  } else if (id === 'sound') {
    st.soundOn = !st.soundOn;
    sound.muted = !st.soundOn;
    if (!st.soundOn) sound.setSlide(0, false);
  } else if (id === 'help') st.help = true;
  else if (id === 'help-close') st.help = false;
  else if (id === 'restart') { st.help = false; startMatch(); }
  else if (id === 'continue') continueFromSummary();
}

const input = attachInput(canvas, {
  onMove(p, down) {
    if (st.phase === 'aim' && !down) {
      const world = screenToWorld(viewW, viewH, st.camera, p.x, p.y);
      st.aim.x = clamp(world.x, 8, 22.4);
      st.aim.y = clamp(world.y, -2.6, 2.6);
      updatePreview();
    }
  },
  onDown(p) {
    sound.ensure();
    if (sound.ctx && sound.ctx.state === 'suspended') sound.ctx.resume();
    const hit = st.buttons.find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    if (hit) { handleButton(hit.id); return; }
    if (st.help) { st.help = false; return; }
    if (st.phase === 'aim') {
      st.phase = 'charge';
      st.power = 0;
      st.chargeDir = 1;
    } else if (st.phase === 'endSummary') continueFromSummary();
  },
  onUp() {
    if (st.phase === 'charge') {
      deliver(0, aimAngle(), Math.max(0.05, st.power), st.spin);
    }
  },
  onWheel(delta) {
    if (st.phase === 'aim') {
      st.aim.y = clamp(st.aim.y + Math.sign(delta) * 0.06, -2.6, 2.6);
      updatePreview();
    }
  },
  onKey(code, down) {
    if (down) sound.ensure();
    if (code === 'Space') {
      if (down && st.phase === 'aim') { st.phase = 'charge'; st.power = 0; st.chargeDir = 1; }
      else if (!down && st.phase === 'charge') deliver(0, aimAngle(), Math.max(0.05, st.power), st.spin);
      else if (down && st.phase === 'endSummary') continueFromSummary();
      else if (down && st.phase === 'title') startMatch();
      else if (down && st.phase === 'matchOver') startMatch();
    }
    if (!down) return;
    if (code === 'KeyA' || code === 'KeyD') handleButton(code === 'KeyA' ? 'curl-left' : 'curl-right');
    else if (code === 'KeyM') handleButton('sound');
    else if (code === 'KeyH') st.help = !st.help;
    else if (code === 'KeyR') { st.help = false; startMatch(); }
    else if (code.startsWith('Arrow') && st.phase === 'aim') {
      if (code === 'ArrowUp') st.aim.y -= 0.09;
      if (code === 'ArrowDown') st.aim.y += 0.09;
      if (code === 'ArrowLeft') st.aim.x -= 0.14;
      if (code === 'ArrowRight') st.aim.x += 0.14;
      st.aim.x = clamp(st.aim.x, 8, 22.4);
      st.aim.y = clamp(st.aim.y, -2.6, 2.6);
      updatePreview();
    }
    else if (code === 'Digit1') callShot('DRAW');
    else if (code === 'Digit2') callShot('GUARD');
    else if (code === 'Digit3') callShot('TAKEOUT');
    else if (code === 'Digit4') callShot('PEEL');
  },
});

if (shotMode) {
  Object.assign(st, shotScene(shotMode));
  const fit = fitScale(viewW, viewH);
  const cam = st.camera;
  st.camTarget = { cx: cam.cx, cy: cam.cy, scale: fit * (cam.zoom || 1) };
  st.camera = { ...st.camTarget };
  updatePreview();
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  st.time += dt;
  if (st.messageUntil && st.time > st.messageUntil) { st.message = ''; st.messageUntil = 0; }

  if (!shotMode) {
    if (st.phase === 'charge') {
      st.power += st.chargeDir * dt / 1.65;
      if (st.power >= 1) { st.power = 1; st.chargeDir = -1; }
      if (st.power <= 0) { st.power = 0; st.chargeDir = 1; }
      updatePreview();
    } else if (st.phase === 'aiThink') {
      st.aiTimer -= dt;
      if (st.aiTimer <= 0 && st.aiPlan) {
        deliver(1, st.aiPlan.angle, st.aiPlan.power, st.aiPlan.spin);
      }
    } else if (st.phase === 'slide' || st.phase === 'aiSlide') {
      updateSlide(dt, input);
    }
  }
  for (const p of st.particles) {
    p.life += dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy += (p.confetti ? 1.1 : 2.2) * dt;
    p.vx *= 0.985; p.vy *= p.confetti ? 0.99 : 0.985;
    p.rot += p.vrot * dt;
  }
  st.particles = st.particles.filter((p) => p.life < p.maxLife);
  updateCamera(dt);
  draw(ctx, viewW, viewH, st);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
