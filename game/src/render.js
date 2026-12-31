// All drawing: arena, ice, house, stones, sweepers, HUD and overlays.
// The sheet is viewed from above, hack on the left and house on the right
// in landscape; in portrait the whole sheet rotates so the house is on top.

import { SHEET, MATCH, PALETTE, DIFFICULTY } from './config.js';
import { clamp, lerp, makeRng } from './random.js';

export function isPortrait(w, h) { return h > w * 1.05; }
export function fitScale(w, h) {
  return isPortrait(w, h)
    ? Math.min(h / 26.4, w / 8.6)
    : Math.min(w / 26.4, h / 8.6);
}
export function worldToScreen(w, h, cam, x, y) {
  if (isPortrait(w, h)) {
    return { x: w / 2 + (y - cam.cy) * cam.scale, y: h / 2 - (x - cam.cx) * cam.scale };
  }
  return { x: w / 2 + (x - cam.cx) * cam.scale, y: h / 2 + (y - cam.cy) * cam.scale };
}
export function screenToWorld(w, h, cam, sx, sy) {
  if (isPortrait(w, h)) {
    return { x: cam.cx - (sy - h / 2) / cam.scale, y: cam.cy + (sx - w / 2) / cam.scale };
  }
  return { x: cam.cx + (sx - w / 2) / cam.scale, y: cam.cy + (sy - h / 2) / cam.scale };
}

// Deterministic ice pebble and crowd, generated once.
const pebble = [];
{
  const rng = makeRng(1234567);
  for (let i = 0; i < 1100; i++) {
    pebble.push({ x: -1.2 + rng() * 24.4, y: -2.7 + rng() * 5.4, r: 0.008 + rng() * 0.02, a: 0.05 + rng() * 0.13 });
  }
}
const crowd = [];
{
  const rng = makeRng(987654);
  const colours = ['#d96b5a', '#e8c15a', '#5a8fd9', '#7ac74f', '#e8e3d9', '#b45ad9', '#4fb8a8'];
  for (let i = 0; i < 420; i++) {
    crowd.push({ u: rng(), v: rng(), c: colours[(rng() * colours.length) | 0], s: 0.7 + rng() * 0.7 });
  }
}

const FONT = 'system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export function draw(ctx, w, h, st) {
  st.buttons = [];
  const cam = st.camera;
  const P = (x, y) => worldToScreen(w, h, cam, x, y);
  const S = cam.scale;

  drawArena(ctx, w, h, st);
  drawSheet(ctx, w, h, st, P, S);
  if (st.trail && st.trail.length > 1) drawTrail(ctx, st, P, S);
  if ((st.phase === 'aim' || st.phase === 'charge' || st.phase === 'aiThink') && st.previewPath) {
    drawPreview(ctx, st, P, S);
  }
  for (const stone of st.stones) if (!stone.out) drawStoneShadow(ctx, stone, P, S);
  drawFigures(ctx, st, P, S);
  for (const stone of st.stones) if (!stone.out) drawStone(ctx, stone, P, S, st);
  if (st.phase === 'aim' || st.phase === 'charge' || st.phase === 'aiThink') {
    drawStone(ctx, { x: SHEET.hackX, y: 0, team: st.turn, angle: 0.5, seed: 4242, delivered: false, moving: false }, P, S, st);
  }
  drawParticles(ctx, st, P, S);
  drawHud(ctx, w, h, st);
  if (st.phase === 'title') drawTitle(ctx, w, h, st);
  if (st.phase === 'endSummary') drawEndSummary(ctx, w, h, st);
  if (st.phase === 'matchOver') drawMatchOver(ctx, w, h, st);
  if (st.help) drawHelp(ctx, w, h, st);
}

function drawArena(ctx, w, h, st) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, PALETTE.arenaTop);
  g.addColorStop(0.55, PALETTE.arenaBottom);
  g.addColorStop(1, '#08182a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Crowd bands and a championship banner, screen space.
  const band = Math.min(64, h * 0.09);
  for (const c of crowd) {
    const top = c.v < 0.5;
    const x = c.u * w;
    const y = top ? (c.v * 2) * band : h - ((c.v - 0.5) * 2) * band;
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = c.c;
    ctx.beginPath(); ctx.arc(x, y, 2.5 * c.s, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function worldRect(ctx, P, x0, y0, x1, y1) {
  const a = P(x0, y0); const b = P(x1, y0); const c = P(x1, y1); const d = P(x0, y1);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
  ctx.closePath();
}

function line(ctx, P, x0, y0, x1, y1) {
  const a = P(x0, y0); const b = P(x1, y1);
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}

function drawSheet(ctx, w, h, st, P, S) {
  // Boards, then the ice apron, then the playing surface.
  ctx.fillStyle = PALETTE.board;
  worldRect(ctx, P, -1.75, -3.45, 23.55, 3.45); ctx.fill();
  ctx.strokeStyle = 'rgba(255,215,94,0.55)';
  ctx.lineWidth = Math.max(2, S * 0.045);
  worldRect(ctx, P, -1.75, -3.45, 23.55, 3.45); ctx.stroke();

  const iceA = P(-1.3, -2.85); const iceB = P(23.1, 2.85);
  const grad = ctx.createLinearGradient(iceA.x, iceA.y, iceB.x, iceB.y);
  grad.addColorStop(0, '#dcedf7');
  grad.addColorStop(0.5, PALETTE.ice);
  grad.addColorStop(1, '#cfe6f4');
  ctx.fillStyle = grad;
  worldRect(ctx, P, -1.3, -2.85, 23.1, 2.85); ctx.fill();

  // Pebble texture and faint skate scratches.
  ctx.fillStyle = '#ffffff';
  for (const p of pebble) {
    const s = P(p.x, p.y);
    if (s.x < -4 || s.y < -4 || s.x > w + 4 || s.y > h + 4) continue;
    ctx.globalAlpha = p.a;
    ctx.beginPath(); ctx.arc(s.x, s.y, Math.max(0.7, p.r * S), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // House rings, painted under the ice sheen.
  const tee = P(SHEET.teeX, 0);
  const ringColours = [PALETTE.ringBlue, '#f4f9fc', PALETTE.ringRed, '#f4f9fc'];
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = ringColours[i];
    ctx.beginPath(); ctx.arc(tee.x, tee.y, SHEET.ringR[i] * S, 0, 7); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.beginPath(); ctx.arc(tee.x, tee.y, SHEET.houseR * S, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(13,34,51,0.35)';
  ctx.lineWidth = Math.max(1, S * 0.016);
  for (const r of SHEET.ringR) {
    ctx.beginPath(); ctx.arc(tee.x, tee.y, r * S, 0, 7); ctx.stroke();
  }

  // Lines.
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = Math.max(1.4, S * 0.03);
  line(ctx, P, -1.1, 0, 22.9, 0);                                   // centre line
  line(ctx, P, SHEET.teeX, -SHEET.halfWidth, SHEET.teeX, SHEET.halfWidth); // tee line
  line(ctx, P, SHEET.backX, -SHEET.halfWidth, SHEET.backX, SHEET.halfWidth); // back line
  ctx.lineWidth = Math.max(2, S * 0.055);
  line(ctx, P, -1.1, -SHEET.halfWidth, 22.9, -SHEET.halfWidth);     // side lines
  line(ctx, P, -1.1, SHEET.halfWidth, 22.9, SHEET.halfWidth);
  ctx.strokeStyle = PALETTE.hogLine;
  ctx.lineWidth = Math.max(3, S * 0.11);
  line(ctx, P, SHEET.nearHogX, -SHEET.halfWidth, SHEET.nearHogX, SHEET.halfWidth);
  line(ctx, P, SHEET.farHogX, -SHEET.halfWidth, SHEET.farHogX, SHEET.halfWidth);

  // Hacks: the footholds the thrower pushes from.
  ctx.fillStyle = '#31424f';
  for (const dy of [-0.16, 0.16]) {
    worldRect(ctx, P, SHEET.hackX - 0.28, dy - 0.055, SHEET.hackX - 0.02, dy + 0.055);
    ctx.fill();
  }
  // Free-guard-zone ticks and sheet labels when zoomed out enough to read.
  if (S > 22 && !isPortrait(w, h)) {
    ctx.fillStyle = 'rgba(13,34,51,0.55)';
    ctx.font = `700 ${clamp(S * 0.34, 11, 20)}px ${FONT}`;
    ctx.textAlign = 'center';
    const hog = P(SHEET.farHogX, -SHEET.halfWidth - 0.42);
    ctx.fillText('HOG LINE', hog.x, hog.y);
    const back = P(SHEET.backX, -SHEET.halfWidth - 0.42);
    ctx.fillText('BACK LINE', back.x, back.y);
    const house = P(SHEET.teeX, SHEET.halfWidth + 0.52);
    ctx.fillText('THE HOUSE', house.x, house.y);
  }
  // Board advertising.
  if (!isPortrait(w, h) && S > 26 && st.phase !== 'title') {
    ctx.fillStyle = PALETTE.boardText;
    ctx.font = `900 ${clamp(S * 0.42, 13, 26)}px ${FONT}`;
    ctx.textAlign = 'center';
    const top = P(10.9, -3.16);
    ctx.fillText('B U T T O N   &   B R O O M', top.x, top.y);
    const bot = P(10.9, 3.3);
    ctx.fillText('★  SWEEP HARD  ★  CURL TRUE  ★', bot.x, bot.y);
  }
}

function drawTrail(ctx, st, P, S) {
  const team = MATCH.teams[st.trailTeam ?? 0];
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [width, alpha, colour] of [[0.34, 0.13, '#ffffff'], [0.13, 0.4, team.handle]]) {
    ctx.strokeStyle = colour;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(1.5, S * width);
    ctx.beginPath();
    st.trail.forEach((p, i) => {
      const s = P(p.x, p.y);
      if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    });
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawPreview(ctx, st, P, S) {
  const pts = st.previewPath;
  if (!pts || pts.length < 2) return;
  const team = MATCH.teams[st.turn];
  ctx.fillStyle = team.handle;
  const shown = st.phase === 'charge' ? pts.length : Math.floor(pts.length * 0.92);
  for (let i = 2; i < shown; i += 2) {
    const s = P(pts[i].x, pts[i].y);
    const fade = 1 - i / pts.length;
    ctx.globalAlpha = 0.35 + fade * 0.65;
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.max(3, S * 0.075) * (0.65 + fade * 0.55), 0, 7);
    ctx.fill();
    ctx.globalAlpha *= 0.55;
    ctx.strokeStyle = '#0d2233';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // The skip's broom marks the aim point.
  const aim = P(st.aim.x, st.aim.y);
  const pulse = 1 + Math.sin(st.time * 5) * 0.12;
  ctx.strokeStyle = team.handle;
  ctx.lineWidth = Math.max(2, S * 0.04);
  ctx.beginPath(); ctx.arc(aim.x, aim.y, S * 0.3 * pulse, 0, 7); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(aim.x - S * 0.42, aim.y); ctx.lineTo(aim.x + S * 0.42, aim.y);
  ctx.moveTo(aim.x, aim.y - S * 0.42); ctx.lineTo(aim.x, aim.y + S * 0.42);
  ctx.stroke();
  if (st.phase === 'charge') {
    const end = P(pts[pts.length - 1].x, pts[pts.length - 1].y);
    ctx.strokeStyle = '#0d2233';
    ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.arc(end.x, end.y, SHEET.stoneR * S, 0, 7); ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawStoneShadow(ctx, stone, P, S) {
  const s = P(stone.x + 0.045, stone.y + 0.07);
  ctx.fillStyle = 'rgba(13,34,51,0.28)';
  ctx.beginPath();
  ctx.ellipse(s.x, s.y, SHEET.stoneR * S * 1.02, SHEET.stoneR * S * 0.92, 0, 0, 7);
  ctx.fill();
}

const speckleCache = new Map();
function speckles(seed) {
  if (!speckleCache.has(seed)) {
    const rng = makeRng(seed * 7919 + 13);
    const dots = [];
    for (let i = 0; i < 26; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * 0.82;
      dots.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, s: 0.05 + rng() * 0.1, dark: rng() > 0.5 });
    }
    speckleCache.set(seed, dots);
  }
  return speckleCache.get(seed);
}

function drawStone(ctx, stone, P, S, st) {
  const c = P(stone.x, stone.y);
  const r = SHEET.stoneR * S;
  const team = MATCH.teams[stone.team];
  const g = ctx.createRadialGradient(c.x - r * 0.35, c.y - r * 0.4, r * 0.15, c.x, c.y, r);
  g.addColorStop(0, '#c3ccd4');
  g.addColorStop(0.65, PALETTE.granite);
  g.addColorStop(1, PALETTE.graniteDark);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(13,34,51,0.5)';
  ctx.lineWidth = Math.max(1, r * 0.07);
  ctx.stroke();
  for (const d of speckles(stone.seed)) {
    ctx.fillStyle = d.dark ? 'rgba(40,48,56,0.5)' : 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(c.x + d.x * r, c.y + d.y * r, Math.max(0.6, d.s * r), 0, 7);
    ctx.fill();
  }
  // Coloured top plate and the gooseneck handle, rotating with the stone.
  ctx.fillStyle = team.handle;
  ctx.beginPath(); ctx.arc(c.x, c.y, r * 0.62, 0, 7); ctx.fill();
  ctx.strokeStyle = team.handleDark;
  ctx.lineWidth = Math.max(1, r * 0.08);
  ctx.stroke();
  const portrait = isPortrait(ctx.canvas.width, ctx.canvas.height);
  const ang = stone.angle + (portrait ? -Math.PI / 2 : 0);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(ang);
  ctx.fillStyle = team.handleDark;
  roundedRect(ctx, -r * 0.14, -r * 0.52, r * 0.28, r * 0.72, r * 0.13);
  ctx.fill();
  ctx.fillStyle = '#f7f3ea';
  roundedRect(ctx, -r * 0.3, -r * 0.62, r * 0.6, r * 0.24, r * 0.11);
  ctx.fill();
  ctx.restore();
  if (stone.delivered && stone.moving) {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = Math.max(1.5, r * 0.09);
    ctx.beginPath(); ctx.arc(c.x, c.y, r * 1.28, 0, 7); ctx.stroke();
  }
  if (st.shotStoneId === stone.id && st.phase !== 'slide' && st.phase !== 'aiSlide') {
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = Math.max(2, r * 0.14);
    ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.arc(c.x, c.y, r * 1.45, 0, 7); ctx.stroke();
    ctx.setLineDash([]);
  }
}

// Top-down curlers: head, shoulders in team cloth, arms to a broom.
function drawCurler(ctx, P, S, x, y, facing, cloth, broomTo, scrub) {
  const c = P(x, y);
  const u = S * 0.78;
  // Broom first, under the body.
  if (broomTo) {
    const b = P(broomTo.x, broomTo.y);
    ctx.strokeStyle = '#7a4a21';
    ctx.lineWidth = Math.max(2, u * 0.045);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.atan2(b.y - c.y, b.x - c.x) + Math.PI / 2 + (scrub || 0));
    ctx.fillStyle = '#e0342b';
    roundedRect(ctx, -u * 0.21, -u * 0.055, u * 0.42, u * 0.11, u * 0.04);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    roundedRect(ctx, -u * 0.21, u * 0.03, u * 0.42, u * 0.035, u * 0.015);
    ctx.fill();
    ctx.restore();
  }
  // Shoulders and head.
  ctx.fillStyle = 'rgba(13,34,51,0.25)';
  ctx.beginPath(); ctx.ellipse(c.x + u * 0.04, c.y + u * 0.06, u * 0.3, u * 0.24, facing, 0, 7); ctx.fill();
  ctx.fillStyle = cloth;
  ctx.beginPath(); ctx.ellipse(c.x, c.y, u * 0.3, u * 0.235, facing, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(13,34,51,0.4)';
  ctx.lineWidth = Math.max(1, u * 0.02);
  ctx.stroke();
  ctx.fillStyle = '#f2c49b';
  ctx.beginPath(); ctx.arc(c.x, c.y, u * 0.145, 0, 7); ctx.fill();
  ctx.fillStyle = cloth;
  ctx.beginPath(); ctx.arc(c.x, c.y, u * 0.145, facing - 1.15, facing + 1.15); ctx.fill();
}

function drawFigures(ctx, st, P, S) {
  const portrait = isPortrait(ctx.canvas.width, ctx.canvas.height);
  const face = portrait ? -Math.PI / 2 : 0;
  if (st.phase === 'aim' || st.phase === 'charge' || st.phase === 'aiThink' || st.phase === 'title') {
    const team = MATCH.teams[st.turn];
    // Thrower crouched at the hack, skip holding the broom at the aim point.
    drawCurler(ctx, P, S, SHEET.hackX - 0.8, 0.42, face, team.cloth, null, 0);
    if (st.phase !== 'title') {
      drawCurler(ctx, P, S, st.aim.x + 0.55, st.aim.y + 0.62, face + Math.PI, team.cloth,
        { x: st.aim.x, y: st.aim.y }, 0);
    }
  }
  const d = st.delivered;
  if ((st.phase === 'slide' || st.phase === 'aiSlide') && d && d.moving) {
    const team = MATCH.teams[d.team];
    const speed = Math.hypot(d.vx, d.vy);
    const dirx = speed > 0 ? d.vx / speed : 1;
    const diry = speed > 0 ? d.vy / speed : 0;
    const scrub = st.sweeping ? Math.sin(st.time * 26) * 0.55 : Math.sin(st.time * 4) * 0.08;
    for (const side of [-1, 1]) {
      const bx = d.x + dirx * 0.42 - diry * side * 0.34;
      const by = d.y + diry * 0.42 + dirx * side * 0.34;
      const cx = d.x - dirx * 0.3 - diry * side * 0.98;
      const cy = d.y - diry * 0.3 + dirx * side * 0.98;
      drawCurler(ctx, P, S, cx, cy, Math.atan2(diry, dirx) + (portrait ? -Math.PI / 2 : 0),
        team.cloth, { x: bx, y: by }, scrub * side);
    }
    if (st.sweeping) {
      const c = P(d.x + dirx * 0.45, d.y + diry * 0.45);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, S * 0.55, S * 0.3, Math.atan2(diry, dirx), 0, 7);
      ctx.fill();
    }
  }
}

function drawParticles(ctx, st, P, S) {
  for (const p of st.particles) {
    const s = P(p.x, p.y);
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.colour;
    if (p.confetti) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-p.size * S * 0.5, -p.size * S * 0.28, p.size * S, p.size * S * 0.56);
      ctx.restore();
    } else {
      ctx.beginPath(); ctx.arc(s.x, s.y, Math.max(1, p.size * S), 0, 7); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function panel(ctx, x, y, w, h, r = 14) {
  ctx.fillStyle = PALETTE.panel;
  roundedRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function button(ctx, st, id, x, y, w, h, label, opts = {}) {
  st.buttons.push({ id, x, y, w, h });
  ctx.fillStyle = opts.active ? '#e0342b' : (opts.gold ? '#f5b921' : 'rgba(16,52,80,0.92)');
  roundedRect(ctx, x, y, w, h, Math.min(12, h / 2.4));
  ctx.fill();
  ctx.strokeStyle = opts.active || opts.gold ? 'rgba(255,255,255,0.75)' : PALETTE.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = opts.gold ? '#0d2233' : '#ffffff';
  ctx.font = `800 ${opts.font || clamp(h * 0.42, 12, 21)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

function drawHud(ctx, w, h, st) {
  if (st.phase === 'title') return;
  const u = clamp(Math.min(w, h) / 720, 0.62, 1.25);
  // Scoreboard, top left.
  const bw = 392 * u; const bh = 86 * u;
  panel(ctx, 14, 12, bw, bh);
  ctx.textAlign = 'left';
  for (let t = 0; t < 2; t++) {
    const y = 12 + (t === 0 ? 34 : 68) * u;
    const team = MATCH.teams[t];
    ctx.fillStyle = team.handle;
    ctx.beginPath(); ctx.arc(38 * u, y - 8 * u, 11 * u, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${19 * u}px ${FONT}`;
    ctx.fillText(team.name, 58 * u, y);
    ctx.font = `900 ${26 * u}px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(st.scores[t]), bw - 66 * u, y + 2);
    ctx.textAlign = 'left';
    // Stones still to throw this end.
    const left = MATCH.stonesPerEnd - st.thrown[t];
    for (let i = 0; i < MATCH.stonesPerEnd; i++) {
      ctx.globalAlpha = i < left ? 1 : 0.22;
      ctx.fillStyle = team.handle;
      ctx.beginPath();
      ctx.arc(bw - 48 * u + (i % 3) * 15 * u, y - 16 * u + Math.floor(i / 3) * 15 * u, 5.5 * u, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (st.hammer === t) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `800 ${12.5 * u}px ${FONT}`;
      ctx.fillText('HAMMER', 58 * u + (t === 0 ? 52 : 118) * u, y);
    }
  }
  // End indicator, top right, plus sound/help/restart.
  const ew = 210 * u;
  panel(ctx, w - ew - 14, 12, ew, 52 * u);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${21 * u}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(st.end > MATCH.ends ? `EXTRA END` : `END ${st.end} / ${MATCH.ends}`, w - ew / 2 - 14, 12 + 34 * u);
  const bs = 44 * u;
  button(ctx, st, 'sound', w - ew - 14, 72 * u, bs, bs, st.soundOn ? '♪' : '✕', { font: 20 * u });
  button(ctx, st, 'help', w - ew - 14 + bs + 8, 72 * u, bs, bs, '?', { font: 20 * u });
  button(ctx, st, 'restart', w - ew - 14 + (bs + 8) * 2, 72 * u, bs * 1.9, bs, 'RESTART', { font: 14 * u });

  // Message banner.
  if (st.message) {
    ctx.font = `800 ${clamp(24 * u, 15, 30)}px ${FONT}`;
    const tw = ctx.measureText(st.message).width + 44 * u;
    const bx = (w - tw) / 2;
    const by = 14 + (isPortrait(w, h) ? 118 * u : 6);
    panel(ctx, bx, by, tw, 44 * u, 22 * u);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(st.message, w / 2, by + 30 * u);
  }

  if (st.phase === 'aim' || st.phase === 'charge') drawAimControls(ctx, w, h, st, u);
  if (st.phase === 'slide' || st.phase === 'aiSlide') drawSlideControls(ctx, w, h, st, u);
  if (st.phase === 'aiThink') {
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${20 * u}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(`North AI is reading the ice… ${st.aiPlan ? st.aiPlan.label : ''}`, w / 2, h - 34 * u);
  }
}

function drawAimControls(ctx, w, h, st, u) {
  const barH = 118 * u;
  const y0 = h - barH - 12;
  panel(ctx, 14, y0, w - 28, barH, 16);
  // Shot calls.
  const calls = [['call-draw', 'DRAW'], ['call-guard', 'GUARD'], ['call-takeout', 'TAKEOUT'], ['call-peel', 'PEEL']];
  const cw = Math.min(128 * u, (w - 60) / 7.2);
  calls.forEach(([id, label], i) => {
    button(ctx, st, id, 28 + i * (cw + 8), y0 + 14 * u, cw, 40 * u, label,
      { active: st.shotCall === label, font: 16 * u });
  });
  // Curl selector.
  const curlX = 28 + 4 * (cw + 8) + 12;
  button(ctx, st, 'curl-left', curlX, y0 + 14 * u, 44 * u, 40 * u, '↺', { font: 20 * u });
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${15 * u}px ${FONT}`;
  ctx.textAlign = 'center';
  const spinLabel = st.spin === 0 ? 'STRAIGHT' : `${st.spin < 0 ? '◀' : '▶'} CURL ${Math.abs(Math.round(st.spin * 3))}`;
  ctx.fillText(spinLabel, curlX + 44 * u + 52 * u, y0 + 40 * u);
  button(ctx, st, 'curl-right', curlX + 44 * u + 104 * u, y0 + 14 * u, 44 * u, 40 * u, '↻', { font: 20 * u });
  // Power meter with weight zones and the called shot's target tick.
  const mx = 28; const mw = w - 56 - 190 * u;
  const my = y0 + 74 * u; const mh = 26 * u;
  const zones = [[0, 0.34, '#3d6e96', 'LIGHT'], [0.34, 0.47, '#2e8f6e', 'GUARD'], [0.47, 0.62, '#37b24d', 'DRAW'],
    [0.62, 0.78, '#e8a13a', 'TAKEOUT'], [0.78, 1, '#d63a2f', 'PEEL']];
  for (const [a, b, colour, label] of zones) {
    ctx.fillStyle = colour;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(mx + a * mw, my, (b - a) * mw, mh);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = `800 ${11.5 * u}px ${FONT}`;
    ctx.textAlign = 'center';
    if ((b - a) * mw > 52) ctx.fillText(label, mx + (a + b) / 2 * mw, my + mh / 2 + 4 * u);
  }
  if (st.suggestedPower != null) {
    const tx = mx + st.suggestedPower * mw;
    ctx.fillStyle = PALETTE.gold;
    ctx.beginPath();
    ctx.moveTo(tx, my - 9 * u); ctx.lineTo(tx - 7 * u, my - 20 * u); ctx.lineTo(tx + 7 * u, my - 20 * u);
    ctx.closePath(); ctx.fill();
  }
  if (st.phase === 'charge' || st.power > 0) {
    const grad = ctx.createLinearGradient(mx, 0, mx + mw, 0);
    grad.addColorStop(0, '#37b24d'); grad.addColorStop(0.65, '#ffd75e'); grad.addColorStop(1, '#e0342b');
    ctx.fillStyle = grad;
    ctx.fillRect(mx, my, st.power * mw, mh);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(mx, my, mw, mh);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${17 * u}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(st.phase === 'charge' ? 'RELEASE!' : 'HOLD TO CHARGE', mx + mw + 16 * u, my + 19 * u);
  ctx.font = `600 ${13.5 * u}px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('Mouse aims · A/D curl · wheel fine-aim', mx, y0 + barH - 8 * u);
}

function drawSlideControls(ctx, w, h, st, u) {
  const d = st.delivered;
  const speed = d ? Math.hypot(d.vx, d.vy) : 0;
  const bw = Math.min(560 * u, w - 28);
  const x0 = (w - bw) / 2;
  const y0 = h - 104 * u;
  panel(ctx, x0, y0, bw, 90 * u, 16);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${21 * u}px ${FONT}`;
  ctx.textAlign = 'center';
  const mine = st.phase === 'slide';
  ctx.fillText(st.sweeping ? 'SWEEP! SWEEP! SWEEP!' : (mine ? 'HOLD to sweep — carry it farther, straighten the curl' : 'North AI is sweeping…'),
    w / 2, y0 + 32 * u);
  // Sweep stamina.
  const mx = x0 + 24 * u; const mw = bw - 48 * u;
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(mx, y0 + 46 * u, mw, 14 * u);
  ctx.fillStyle = st.sweepStamina > 25 ? '#37b24d' : '#e8a13a';
  ctx.fillRect(mx, y0 + 46 * u, mw * clamp(st.sweepStamina / 100, 0, 1), 14 * u);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `700 ${14 * u}px ${FONT}`;
  const toHouse = d ? Math.max(0, SHEET.teeX - d.x) : 0;
  ctx.fillText(`Stone ${(speed * 3.6).toFixed(1)} km/h · ${toHouse.toFixed(1)} m to the tee · sweep stamina`, w / 2, y0 + 80 * u);
}

function drawTitle(ctx, w, h, st) {
  const u = clamp(Math.min(w, h) / 720, 0.6, 1.3);
  ctx.fillStyle = 'rgba(5,20,36,0.45)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `900 ${clamp(w * 0.072, 40, 104)}px ${FONT}`;
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 5;
  ctx.fillText('BUTTON & BROOM', w / 2, h * 0.185);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${clamp(w * 0.026, 17, 36)}px ${FONT}`;
  ctx.fillText('C H A M P I O N S H I P   C U R L I N G', w / 2, h * 0.185 + clamp(w * 0.042, 28, 58));
  ctx.font = `600 ${clamp(19 * u, 13, 23)}px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText('Out-draw, out-hit and out-sweep the North AI over 3 ends. Closest stone scores — hammer throws last.',
    w / 2, h * 0.185 + clamp(w * 0.042, 28, 58) + 40 * u);
  // Difficulty + play.
  const bw = 190 * u; const bh = 54 * u;
  DIFFICULTY.forEach((d, i) => {
    button(ctx, st, 'diff-' + i, w / 2 + (i - 1) * (bw + 14) - bw / 2, h * 0.63, bw, bh,
      d.name.toUpperCase(), { active: st.difficulty === i, font: 19 * u });
  });
  button(ctx, st, 'play', w / 2 - 150 * u, h * 0.63 + bh + 20 * u, 300 * u, 68 * u,
    '▶  PLAY THE MATCH', { gold: true, font: 24 * u });
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `600 ${15.5 * u}px ${FONT}`;
  ctx.fillText('Aim with the mouse · A/D sets curl · hold & release to throw · hold again to sweep · H for rules',
    w / 2, h * 0.63 + bh + 20 * u + 68 * u + 34 * u);
}

function scoreTable(ctx, w, y, st, u) {
  const cols = Math.max(MATCH.ends, st.endScores.length);
  const cw = 64 * u;
  const nameW = 150 * u;
  const x0 = w / 2 - (nameW + (cols + 1) * cw) / 2;
  ctx.font = `800 ${16 * u}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('', x0 + cw / 2, y);
  for (let i = 0; i < cols; i++) ctx.fillText(String(i + 1), x0 + nameW + cw * (i + 0.5), y);
  ctx.fillText('TOTAL', x0 + nameW + cw * (cols + 0.5), y);
  for (let t = 0; t < 2; t++) {
    const ry = y + (t + 1) * 34 * u;
    ctx.fillStyle = MATCH.teams[t].handle;
    ctx.beginPath(); ctx.arc(x0 + 14 * u, ry - 6 * u, 9 * u, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${16 * u}px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(MATCH.teams[t].name, x0 + 28 * u, ry);
    ctx.textAlign = 'center';
    ctx.font = `900 ${19 * u}px ${FONT}`;
    for (let i = 0; i < cols; i++) {
      const v = st.endScores[i] ? st.endScores[i][t] : '–';
      ctx.fillText(String(v), x0 + nameW + cw * (i + 0.5), ry);
    }
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(String(st.scores[t]), x0 + nameW + cw * (cols + 0.5), ry);
  }
}

function drawEndSummary(ctx, w, h, st) {
  const u = clamp(Math.min(w, h) / 720, 0.62, 1.25);
  ctx.fillStyle = 'rgba(5,20,36,0.42)';
  ctx.fillRect(0, 0, w, h);
  const pw = Math.min(640 * u, w - 32);
  const ph = 330 * u;
  const cx = w / 2 + (isPortrait(w, h) ? 0 : w * 0.17);
  const x0 = cx - pw / 2; const y0 = (h - ph) / 2;
  panel(ctx, x0, y0, pw, ph, 20);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `900 ${34 * u}px ${FONT}`;
  ctx.fillText(st.summaryTitle || 'End complete', cx, y0 + 56 * u);
  ctx.fillStyle = '#ffffff';
  ctx.font = `600 ${17 * u}px ${FONT}`;
  ctx.fillText(st.summarySub || '', cx, y0 + 88 * u);
  scoreTable(ctx, cx * 2, y0 + 140 * u, st, u);
  button(ctx, st, 'continue', cx - 140 * u, y0 + ph - 76 * u, 280 * u, 56 * u,
    st.matchDecided ? 'SEE THE RESULT' : 'NEXT END  ▶', { gold: true, font: 20 * u });
}

function drawMatchOver(ctx, w, h, st) {
  const u = clamp(Math.min(w, h) / 720, 0.62, 1.25);
  ctx.fillStyle = 'rgba(5,20,36,0.5)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  const won = st.winner === 0;
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `900 ${clamp(w * 0.058, 36, 84)}px ${FONT}`;
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
  ctx.fillText(won ? '★ CHAMPION! ★' : 'NORTH AI TAKES IT', w / 2, h * 0.3);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${clamp(26 * u, 17, 34)}px ${FONT}`;
  ctx.fillText(`Final score  YOU ${st.scores[0]} — ${st.scores[1]} NORTH AI`, w / 2, h * 0.3 + 56 * u);
  ctx.font = `600 ${17 * u}px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillText(won ? 'The button was yours. The brooms rest — until the rematch.'
    : 'So close. Read the ice, call braver shots, and take the rematch.', w / 2, h * 0.3 + 92 * u);
  const pw = Math.min(640 * u, w - 32);
  panel(ctx, (w - pw) / 2, h * 0.3 + 118 * u, pw, 150 * u, 18);
  scoreTable(ctx, w, h * 0.3 + 158 * u, st, u);
  button(ctx, st, 'play-again', w / 2 - 150 * u, h * 0.3 + 292 * u, 300 * u, 64 * u,
    '↻  PLAY AGAIN', { gold: true, font: 23 * u });
}

function drawHelp(ctx, w, h, st) {
  const u = clamp(Math.min(w, h) / 720, 0.6, 1.2);
  ctx.fillStyle = 'rgba(5,20,36,0.72)';
  ctx.fillRect(0, 0, w, h);
  const pw = Math.min(760 * u, w - 28);
  const ph = Math.min(560 * u, h - 28);
  const x0 = (w - pw) / 2; const y0 = (h - ph) / 2;
  panel(ctx, x0, y0, pw, ph, 20);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `900 ${30 * u}px ${FONT}`;
  ctx.fillText('How to curl', x0 + 34 * u, y0 + 52 * u);
  const lines = [
    'GOAL — After each end, only the team with the stone closest to the',
    'button scores: one point per stone closer than the rival’s best.',
    '',
    'THROW — Move the mouse to place the skip’s broom (your aim).',
    'A/D or the curl buttons set spin: the stone bends that way, hardest',
    'as it slows. Hold SPACE / press to charge weight, release to throw.',
    'The gold tick is the called shot’s weight. Shot calls set aim for you.',
    '',
    'SWEEP — While your stone slides, hold to sweep: less friction,',
    'straighter line, more carry. Stamina drains, so time it late.',
    '',
    'RULES — A stone that stops short of the far hog line without',
    'touching another is hogged and removed. Stones past the back line',
    'or off the side are out. The team that scores gives up the hammer',
    '(last stone); a blank end keeps it. Tied after 3 ends? Extra end.',
    '',
    'KEYS — Arrows fine-aim · wheel nudges aim · M sound · R restart.',
  ];
  ctx.fillStyle = '#ffffff';
  ctx.font = `600 ${16.5 * u}px ${FONT}`;
  lines.forEach((line, i) => ctx.fillText(line, x0 + 34 * u, y0 + (92 + i * 25) * u));
  button(ctx, st, 'help-close', w / 2 - 110 * u, y0 + ph - 72 * u, 220 * u, 52 * u,
    'BACK TO THE ICE', { gold: true, font: 18 * u });
}

export { lerp };
