// INKVEIN — wet the dry paper corridors before you dry out; stamp your
// red seal at the edge of the page. A living ink blob, a braided paper
// maze, a map that fills with ink as you flow, 4 modes, 5 papers, 12 medals.
import { generateInkveinPage, astarPath, bfsDistanceField, mulberry32SeededRng } from './maze/generator.js';
import { PAPER_BIOMES, paperBiomeById } from './maze/paperBiomes.js';
import { createInkField, countFloorTiles, inkSpread, dryWetPaperToMemory, mapFilledPercent, stainBlotchSeed, PAPER_DRY, PAPER_MEMORY, PAPER_WET } from './maze/ink.js';
import { createInkBlobPlayer, moveInkBlobWithWallSliding, emitInkTrailDroplets, emitDashAfterimage } from './entities/player.js';
import { GAME_MODES, DIFFICULTIES, dailySeedForDate, modeById } from './systems/modes.js';
import { MEDALS, evaluateMedals } from './systems/medals.js';
import { liveScore, rankForRun, formatClock } from './systems/score.js';
import { InkwellAudio } from './audio/sfx.js';
import { createInputState, keyboardFlowVector } from './core/input.js';
import { drawPaperPanel, drawInkMeterBar, drawAbilityDockSlot, drawStampPips } from './ui/hud.js';

const VIEW_W = 1280, VIEW_H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W; canvas.height = VIEW_H;
const statusEl = document.getElementById('status');
const audio = new InkwellAudio();
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot'); // deterministic frozen scenes for screenshots
const SHOT_SCENES = ['cover', 'title', 'pulse', 'victory'];
const SHOT_NOW = 12.34; // frozen clock: ?shot= frames never depend on wall time

function toGameCoords(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * VIEW_W / r.width, y: (e.clientY - r.top) * VIEW_H / r.height };
}
const input = createInputState(canvas, toGameCoords);

// Meta progression persists offline: medals, wins, unlocked ink palettes.
const meta = loadMetaProgress();
function loadMetaProgress() {
  const clean = { medals: [], wins: 0, bestDaily: null };
  try {
    const raw = localStorage.getItem('inkvein-meta-v1');
    if (!raw) return clean;
    const saved = JSON.parse(raw);
    // Never trust stored shapes: a corrupt save must not break the game.
    if (Array.isArray(saved.medals)) clean.medals = saved.medals.filter(m => typeof m === 'string');
    if (Number.isFinite(saved.wins) && saved.wins >= 0) clean.wins = Math.floor(saved.wins);
    if (Number.isFinite(saved.bestDaily) && saved.bestDaily > 0) clean.bestDaily = saved.bestDaily;
  } catch { /* private mode or corrupt JSON: start clean */ }
  return clean;
}
function saveMetaProgress() {
  try { localStorage.setItem('inkvein-meta-v1', JSON.stringify(meta)); } catch { /* offline ok */ }
}
const INK_PALETTES = ['#1d2a6b', '#7a1f4d', '#0d5c46', '#b3540e', '#3d2a8f'];

const game = {
  screen: 'title', // title | playing | victory | dried
  modeId: 'standard', biomeId: 'washi', difficultyId: 'M',
  page: null, field: null, player: null, biome: PAPER_BIOMES[0],
  ink: 100, seconds: 0, steps: 0, stampsCollected: 0, wellsUsed: 0,
  pulses: 0, brushTaken: false, brushTimer: 0, floor: 1,
  path: null, bookmarks: [], particles: [], pulseRing: null,
  cooldowns: { pulse: 0, bookmark: 0, dash: 0 }, dashTimer: 0,
  message: '', messageUntil: 0, won: false, rank: '—', newMedals: [],
  paperTexture: null, tile: 32, originX: 16, originY: 66, frozen: false,
  paletteIndex: 0, seed: 1, toast: '',
};

function selectedDifficulty() { return DIFFICULTIES.find(d => d.id === game.difficultyId) ?? DIFFICULTIES[1]; }

function startNewPage(seedOverride = null) {
  const diff = selectedDifficulty();
  const scarcity = game.modeId === 'endless' ? 1 + (game.floor - 1) * 0.35 : 1;
  game.seed = seedOverride ?? (game.modeId === 'daily' ? dailySeedForDate() : (Math.random() * 2 ** 31) | 0);
  game.page = generateInkveinPage({ cols: diff.cols, rows: diff.rows, seed: game.seed, inkScarcity: scarcity });
  game.biome = paperBiomeById(game.biomeId);
  game.field = createInkField(diff.cols, diff.rows);
  game.field.floorCount = countFloorTiles(game.page.grid);
  game.player = createInkBlobPlayer(game.page.start);
  game.ink = 100; game.seconds = 0; game.steps = 0; game.stampsCollected = 0;
  game.wellsUsed = 0; game.pulses = 0; game.brushTaken = false; game.brushTimer = 0;
  game.path = null; game.bookmarks = []; game.particles = []; game.pulseRing = null;
  game.cooldowns = { pulse: 0, bookmark: 0, dash: 0 }; game.dashTimer = 0;
  game.won = false; game.newMedals = [];
  game.tile = Math.floor(Math.min(918 / diff.cols, 640 / diff.rows));
  game.originX = 16 + Math.floor((918 - game.tile * diff.cols) / 2);
  game.originY = 66 + Math.floor((640 - game.tile * diff.rows) / 2);
  game.paperTexture = bakePaperTexture(game.biome, game.seed);
  game.page.stamps.forEach(s => { s.taken = false; });
  game.page.wells.forEach(w => { w.taken = false; });
  if (game.page.brush) game.page.brush.taken = false;
  inkSpread(game.field, game.page.grid, game.page.start.x, game.page.start.y, sightRadius());
  setMessage(game.modeId === 'endless' ? `Floor ${game.floor} — ink is scarcer here.` : 'Collect 3 stamps, then stamp the red exit seal.', 4);
  statusEl.textContent = 'INKVEIN started. Collect 3 stamps, then reach the red exit seal.';
}

function sightRadius() {
  const base = 3.4 * (game.biome.spreadMul ?? 1);
  return game.brushTimer > 0 ? base + 1.6 : base;
}
function setMessage(text, seconds = 3) {
  game.message = text;
  game.messageUntil = (shotMode ? SHOT_NOW : performance.now() / 1000) + seconds;
}
function playerTile() { return { x: Math.floor(game.player.x), y: Math.floor(game.player.y) }; }
function exitIsOpen() { return game.stampsCollected >= 3; }
function currentScore() {
  return liveScore({ stamps: game.stampsCollected, mapPercent: mapFilledPercent(game.field), seconds: game.seconds, par: game.page.parSeconds, scoreMul: game.biome.scoreMul ?? 1 });
}

// ---- abilities -----------------------------------------------------------
function fireInkPulse() {
  if (game.screen !== 'playing' || game.cooldowns.pulse > 0) return;
  game.cooldowns.pulse = 6 * (game.biome.pulseMul ?? 1);
  game.pulses++;
  const t = playerTile();
  game.pulseRing = { x: game.player.x, y: game.player.y, r: 0.5, maxR: 7.5 };
  inkSpread(game.field, game.page.grid, t.x, t.y, 7.5);
  audio.inkPulsePing();
  setMessage('Ink Pulse reveals the folds around you.', 2);
}
function placeBookmarkTrail() {
  if (game.screen !== 'playing' || game.cooldowns.bookmark > 0) return;
  game.cooldowns.bookmark = 1.2;
  game.bookmarks.push({ x: game.player.x, y: game.player.y, n: game.bookmarks.length + 1 });
  if (game.bookmarks.length > 9) game.bookmarks.shift();
  game.bookmarks.forEach((b, i) => { b.n = i + 1; }); // numbers stay 1..9, never duplicate
  audio.bookmarkPlacedSound();
}
function fireInkDash() {
  if (game.screen !== 'playing' || game.cooldowns.dash > 0 || game.ink <= 4) return;
  game.cooldowns.dash = 3.5;
  game.dashTimer = 0.38;
  game.ink = Math.max(1, game.ink - 3);
}

// ---- simulation ----------------------------------------------------------
function updatePlaying(dt, now) {
  const page = game.page, player = game.player;
  game.seconds += dt;
  for (const k of Object.keys(game.cooldowns)) game.cooldowns[k] = Math.max(0, game.cooldowns[k] - dt);
  game.brushTimer = Math.max(0, game.brushTimer - dt);
  game.dashTimer = Math.max(0, game.dashTimer - dt);

  const { dx, dy } = keyboardFlowVector(input);
  let moveX = dx, moveY = dy;
  if (dx || dy) game.path = null;
  else if (game.path && game.path.length) {
    const [tx, ty] = game.path[0];
    const gx = tx + 0.5 - player.x, gy = ty + 0.5 - player.y;
    if (Math.hypot(gx, gy) < 0.12) game.path.shift();
    else { moveX = gx; moveY = gy; }
  } else if (input.mouseDown) {
    const mt = screenToTile(input.mouseX, input.mouseY);
    if (mt) { moveX = mt.x + 0.5 - player.x; moveY = mt.y + 0.5 - player.y; }
  }
  const speed = game.dashTimer > 0 ? 11.5 : 5.6;
  const moved = (moveX || moveY) ? moveInkBlobWithWallSliding(player, page.grid, moveX, moveY, dt, speed) : 0;
  if (moved > 0) {
    player.stepAccumulator += moved;
    if (player.stepAccumulator >= 1) {
      player.stepAccumulator -= 1;
      game.steps++;
      emitInkTrailDroplets(player, now);
      if (game.steps % 2 === 0) audio.wetStepSound();
    }
    if (game.dashTimer > 0) emitDashAfterimage(player, now);
  }
  player.pulsePhase += dt * (moved > 0 ? 9 : 4);
  player.squash = Math.max(0, player.squash - dt * 3);

  const t = playerTile();
  inkSpread(game.field, page.grid, t.x, t.y, sightRadius());
  dryWetPaperToMemory(game.field, t.x, t.y, sightRadius());

  // Ink economy: dry paper drinks you; blotter sponges drink faster.
  const onBlotter = page.blotters.some(b => b.x === t.x && b.y === t.y);
  game.ink -= dt * 0.42 * (game.biome.drainMul ?? 1) * (onBlotter ? 4 : 1) * (game.modeId === 'endless' ? 1 + (game.floor - 1) * 0.12 : 1);
  if (onBlotter && moved > 0) setMessage('Blotter sponge! It is drinking your ink.', 1.2);

  for (const s of page.stamps) {
    if (!s.taken && s.x === t.x && s.y === t.y) {
      s.taken = true; game.stampsCollected++;
      game.ink = Math.min(100, game.ink + 15);
      burstParticles(s.x + 0.5, s.y + 0.5, game.biome.accent, 22);
      audio.stampPickupArpeggio();
      setMessage(exitIsOpen() ? 'All 3 stamps! The exit seal is OPEN — stamp it!' : `Stamp ${game.stampsCollected}/3 collected.`, 3);
    }
  }
  for (const w of page.wells) {
    if (!w.taken && w.x === t.x && w.y === t.y) {
      w.taken = true; game.wellsUsed++;
      game.ink = Math.min(100, game.ink + 45 * (game.biome.wellMul ?? 1));
      burstParticles(w.x + 0.5, w.y + 0.5, '#2b44c8', 18);
      audio.inkWellRefillSound();
      setMessage('Ink well: +ink.', 2);
    }
  }
  if (page.brush && !page.brush.taken && page.brush.x === t.x && page.brush.y === t.y) {
    page.brush.taken = true; game.brushTaken = true; game.brushTimer = 20;
    burstParticles(t.x + 0.5, t.y + 0.5, '#e8b23a', 26);
    audio.goldenBrushSound();
    setMessage('Golden brush! Your ink blooms wider for 20s.', 3);
  }

  if (game.pulseRing) {
    game.pulseRing.r += dt * 14;
    if (game.pulseRing.r > game.pulseRing.maxR) game.pulseRing = null;
  }
  updateParticles(dt);

  if (t.x === page.exit.x && t.y === page.exit.y) {
    if (exitIsOpen()) return winPage();
    setMessage(`The seal is SEALED — ${3 - game.stampsCollected} stamp(s) still missing.`, 2);
  }
  if (game.modeId === 'timeattack' && game.seconds > page.parSeconds * 1.6) return dryOut('The par clock ran out.');
  if (game.ink <= 0) { game.ink = 0; return dryOut('You dried out on the paper.'); }
}

function burstParticles(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, v = 1 + Math.random() * 3.2;
    game.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, life: 0.7 + Math.random() * 0.5, color, r: 0.05 + Math.random() * 0.09 });
  }
}
function updateParticles(dt) {
  for (const p of game.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 4 * dt; p.life -= dt; }
  game.particles = game.particles.filter(p => p.life > 0);
}

function runStats(won) {
  return {
    won, seconds: game.seconds, par: game.page.parSeconds,
    mapPercent: mapFilledPercent(game.field), stamps: game.stampsCollected,
    wellsUsed: game.wellsUsed, inkLeft: game.ink, pulses: game.pulses,
    brushTaken: game.brushTaken, floor: game.floor, rank: game.rank,
  };
}
function awardMedals(won) {
  game.rank = rankForRun(runStats(won));
  const stats = runStats(won);
  game.newMedals = evaluateMedals(stats, new Set(meta.medals));
  for (const m of game.newMedals) meta.medals.push(m.id);
  saveMetaProgress();
}
function winPage() {
  game.won = true;
  audio.sealStampThud();
  audio.victoryChord();
  burstParticles(game.page.exit.x + 0.5, game.page.exit.y + 0.5, game.biome.accent, 60);
  if (game.modeId === 'endless') {
    meta.wins++;
    game.floor++;
    awardMedals(true); // after wins/floor move, so medal tests see the new state
    setMessage(`Seal stamped! Descending to floor ${game.floor}…`, 3);
    const keepFloor = game.floor;
    startNewPage();
    game.floor = keepFloor;
    game.screen = 'playing';
    return;
  }
  meta.wins++;
  if (game.modeId === 'daily' && (meta.bestDaily === null || game.seconds < meta.bestDaily)) meta.bestDaily = Math.round(game.seconds);
  awardMedals(true);
  game.screen = 'victory';
  statusEl.textContent = `Victory in ${formatClock(game.seconds)}. Rank ${game.rank}.`;
}
function dryOut(reason) {
  game.won = false;
  game.toast = reason;
  audio.driedOutSound();
  awardMedals(false);
  game.screen = 'dried';
  statusEl.textContent = reason;
}

// ---- rendering -----------------------------------------------------------
function bakePaperTexture(biome, seed) {
  const c = document.createElement('canvas');
  c.width = VIEW_W; c.height = VIEW_H;
  const g = c.getContext('2d');
  const rng = mulberry32SeededRng(seed ^ 0x9e3779b9);
  g.fillStyle = biome.paperShade;
  g.fillRect(0, 0, VIEW_W, VIEW_H);
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(60,40,15,0.05)';
    g.fillRect(rng() * VIEW_W, rng() * VIEW_H, 1 + rng() * 22, 1);
  }
  for (let i = 0; i < 260; i++) { // paper fibres
    g.strokeStyle = `rgba(90,65,35,${0.04 + rng() * 0.06})`;
    const x = rng() * VIEW_W, y = rng() * VIEW_H, a = rng() * Math.PI;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14); g.stroke();
  }
  return c;
}

function tileToScreen(tx, ty) {
  return { x: game.originX + tx * game.tile, y: game.originY + ty * game.tile };
}
function screenToTile(sx, sy) {
  const tx = Math.floor((sx - game.originX) / game.tile);
  const ty = Math.floor((sy - game.originY) / game.tile);
  if (!game.page || tx < 0 || ty < 0 || tx >= game.page.cols || ty >= game.page.rows) return null;
  return { x: tx, y: ty };
}
function hexToRgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
function inkColor() {
  return game.biomeId === 'washi' && meta.wins > 0 ? INK_PALETTES[game.paletteIndex % INK_PALETTES.length] : game.biome.ink;
}

function drawMazePage(now) {
  const { page, field, biome, tile } = game;
  ctx.drawImage(game.paperTexture, 0, 0);
  // page sheet with deckled edge
  const pw = page.cols * tile, ph = page.rows * tile;
  ctx.save();
  ctx.shadowColor = 'rgba(30,20,8,0.45)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8;
  ctx.fillStyle = biome.paper;
  ctx.fillRect(game.originX - 8, game.originY - 8, pw + 16, ph + 16);
  ctx.restore();

  for (let y = 0; y < page.rows; y++) for (let x = 0; x < page.cols; x++) {
    const { x: sx, y: sy } = tileToScreen(x, y);
    const cell = page.grid[y][x];
    const state = field.state[y][x];
    if (cell === 0) {
      if (state === PAPER_MEMORY || state === PAPER_WET) {
        const blotch = stainBlotchSeed(x, y);
        const grain = stainBlotchSeed(x * 3 + 11, y * 5 + 7);
        const wet = state === PAPER_WET;
        // Irregular hand-poured stain: seeded wobbly edge, alpha and depth
        // vary per tile so the filled map reads as ink, not bubble-wrap.
        ctx.fillStyle = hexToRgba(inkColor(), wet ? 0.26 + field.wetness[y][x] * 0.22 + grain * 0.1 : 0.14 + blotch * 0.14);
        ctx.fillRect(sx - 1, sy - 1, tile + 2, tile + 2);
        ctx.fillStyle = hexToRgba(inkColor(), wet ? 0.3 + grain * 0.2 : 0.14 + blotch * 0.14);
        ctx.beginPath();
        const cx = sx + tile * (0.42 + grain * 0.16), cy = sy + tile * (0.42 + blotch * 0.16);
        for (let i = 0; i <= 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          const wobble = 0.72 + stainBlotchSeed(x * 9 + i, y * 7 + i * 3) * 0.5;
          const px = cx + Math.cos(a) * tile * 0.52 * wobble;
          const py = cy + Math.sin(a) * tile * 0.46 * wobble;
          i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.fill();
        if (wet && grain > 0.55) { // sparse, off-centre sheen — never a uniform dot
          ctx.fillStyle = `rgba(255,255,255,${0.08 + grain * 0.12})`;
          ctx.beginPath();
          ctx.ellipse(sx + tile * (0.24 + blotch * 0.4), sy + tile * (0.2 + grain * 0.3),
            tile * (0.1 + blotch * 0.12), tile * 0.05, blotch * 2.4 - 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = hexToRgba(biome.paperShade, 0.35);
        ctx.fillRect(sx, sy, tile, tile);
      }
    } else if (cell === 2) {
      drawTornPaperHole(sx, sy, tile, x, y);
    }
  }
  // blotter sponges under entities
  for (const b of page.blotters) {
    const { x: sx, y: sy } = tileToScreen(b.x, b.y);
    ctx.fillStyle = 'rgba(196,154,92,0.85)';
    ctx.beginPath(); ctx.roundRect(sx + 3, sy + 3, tile - 6, tile - 6, 6); ctx.fill();
    ctx.fillStyle = 'rgba(120,84,40,0.8)';
    for (let i = 0; i < 5; i++) {
      const s = stainBlotchSeed(b.x * 7 + i, b.y * 13 + i);
      ctx.beginPath(); ctx.arc(sx + 6 + s * (tile - 12), sy + 6 + ((s * 7) % 1) * (tile - 12), 2.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  drawExtrudedPaperWalls();
  drawBookmarksAndPath();
  for (const w of page.wells) if (!w.taken) drawInkWell(w, now);
  if (page.brush && !page.brush.taken) drawGoldenBrush(page.brush, now);
  for (const s of page.stamps) if (!s.taken) drawCollectibleStamp(s, now);
  drawExitSeal(now);
  drawMouseBrushCone(now);
  drawInkBlobPlayer(now);
  drawCompassRing(now);
  if (game.pulseRing) drawInkPulseRing();
  for (const p of game.particles) {
    const s = tileToScreen(p.x, p.y);
    ctx.fillStyle = hexToRgba(p.color.startsWith('#') ? p.color : '#c8281c', Math.max(0, p.life));
    ctx.beginPath(); ctx.arc(s.x, s.y, p.r * tile, 0, Math.PI * 2); ctx.fill();
  }
}

function drawTornPaperHole(sx, sy, tile, x, y) {
  ctx.fillStyle = '#14100b';
  ctx.beginPath();
  const rng = mulberry32SeededRng(x * 131 + y * 17);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, r = tile * (0.34 + rng() * 0.16);
    const px = sx + tile / 2 + Math.cos(a) * r, py = sy + tile / 2 + Math.sin(a) * r;
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,250,235,0.7)'; ctx.lineWidth = 1.5; ctx.stroke();
}

// 2.5D folded-paper walls: dark face, lifted top, lit edge. Dry unexplored
// walls stay pale so the maze reads; explored walls darken with ink.
function drawExtrudedPaperWalls() {
  const { page, field, biome, tile } = game;
  for (let y = 0; y < page.rows; y++) for (let x = 0; x < page.cols; x++) {
    if (page.grid[y][x] !== 1) continue;
    const { x: sx, y: sy } = tileToScreen(x, y);
    const explored = field.state[y][x] !== PAPER_DRY;
    const lift = Math.max(3, tile * 0.16);
    ctx.fillStyle = explored ? hexToRgba(biome.wall, 0.96) : hexToRgba(biome.wall, 0.42);
    ctx.fillRect(sx, sy, tile, tile);
    ctx.fillStyle = explored ? biome.wallTop : hexToRgba(biome.wallTop, 0.55);
    ctx.fillRect(sx, sy - lift, tile, tile);
    ctx.fillStyle = 'rgba(255,246,220,0.35)';
    ctx.fillRect(sx, sy - lift, tile, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(sx, sy + tile - 3, tile, 3);
  }
}

function drawSealGlyph(cx, cy, size, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.11);
  ctx.lineCap = 'round';
  const u = size / 2;
  ctx.beginPath();
  ctx.moveTo(cx - u * 0.62, cy - u * 0.62); ctx.lineTo(cx + u * 0.62, cy - u * 0.62);
  ctx.moveTo(cx, cy - u * 0.62); ctx.lineTo(cx, cy + u * 0.62);
  ctx.moveTo(cx - u * 0.62, cy - u * 0.05); ctx.lineTo(cx + u * 0.62, cy - u * 0.05);
  ctx.moveTo(cx - u * 0.45, cy + u * 0.62); ctx.lineTo(cx + u * 0.45, cy + u * 0.62);
  ctx.stroke();
}

function drawExitSeal(now) {
  const { page, biome, tile } = game;
  const { x: sx, y: sy } = tileToScreen(page.exit.x, page.exit.y);
  const cx = sx + tile / 2, cy = sy + tile / 2;
  const open = exitIsOpen();
  const pulse = 1 + Math.sin(now * 3.2) * 0.07;
  ctx.save();
  ctx.shadowColor = biome.accent; ctx.shadowBlur = open ? 26 : 14;
  ctx.translate(cx, cy); ctx.rotate(-0.05); ctx.scale(pulse, pulse);
  ctx.fillStyle = biome.accent;
  const s = tile * 0.92;
  ctx.beginPath(); ctx.roundRect(-s / 2, -s / 2, s, s, 5); ctx.fill();
  drawSealGlyph(0, 0, s * 0.78, '#fff6e6');
  ctx.restore();
  ctx.font = 'bold 13px ui-monospace, Menlo, Consolas, monospace';
  const label = open ? 'EXIT OPEN' : 'EXIT SEAL';
  const lw = ctx.measureText(label).width + 16;
  ctx.fillStyle = biome.accent;
  ctx.beginPath(); ctx.roundRect(cx - lw / 2, sy - 26, lw, 20, 9); ctx.fill();
  ctx.fillStyle = '#fff6e6';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, sy - 15);
}

function drawCollectibleStamp(stamp, now) {
  const { biome, tile } = game;
  const { x: sx, y: sy } = tileToScreen(stamp.x, stamp.y);
  const bob = Math.sin(now * 2.6 + stamp.x) * 2.5;
  ctx.save();
  ctx.shadowColor = biome.accent; ctx.shadowBlur = 12;
  ctx.translate(sx + tile / 2, sy + tile / 2 + bob); ctx.rotate(0.08);
  ctx.fillStyle = biome.accent;
  const s = tile * 0.62;
  ctx.beginPath(); ctx.roundRect(-s / 2, -s / 2, s, s, 4); ctx.fill();
  drawSealGlyph(0, 0, s * 0.8, '#fff6e6');
  ctx.restore();
}

function drawInkWell(well, now) {
  const { tile } = game;
  const { x: sx, y: sy } = tileToScreen(well.x, well.y);
  const cx = sx + tile / 2, cy = sy + tile / 2;
  ctx.save();
  ctx.shadowColor = '#2b44c8'; ctx.shadowBlur = 12;
  ctx.fillStyle = '#23202a';
  ctx.beginPath(); ctx.ellipse(cx, cy + tile * 0.12, tile * 0.34, tile * 0.28, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2b44c8';
  ctx.beginPath(); ctx.ellipse(cx, cy - tile * 0.08, tile * 0.3, tile * 0.17, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = `rgba(255,255,255,${0.45 + Math.sin(now * 4 + well.x) * 0.25})`;
  ctx.beginPath(); ctx.ellipse(cx - tile * 0.1, cy - tile * 0.13, tile * 0.1, tile * 0.05, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawGoldenBrush(brush, now) {
  const { tile } = game;
  const { x: sx, y: sy } = tileToScreen(brush.x, brush.y);
  ctx.save();
  ctx.translate(sx + tile / 2, sy + tile / 2 + Math.sin(now * 3) * 2);
  ctx.rotate(-0.7);
  ctx.shadowColor = '#e8b23a'; ctx.shadowBlur = 16;
  ctx.fillStyle = '#8a5a24';
  ctx.fillRect(-2.5, -tile * 0.42, 5, tile * 0.5);
  ctx.fillStyle = '#e8b23a';
  ctx.beginPath();
  ctx.moveTo(-6, tile * 0.08); ctx.lineTo(6, tile * 0.08); ctx.lineTo(0, tile * 0.44);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawBookmarksAndPath() {
  const { tile } = game;
  if (game.path && game.path.length) {
    ctx.fillStyle = hexToRgba(game.biome.accent, 0.85);
    for (const [tx, ty] of game.path) {
      const s = tileToScreen(tx + 0.5, ty + 0.5);
      ctx.beginPath(); ctx.arc(s.x, s.y, 3.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (const b of game.bookmarks) {
    const s = tileToScreen(b.x, b.y);
    ctx.fillStyle = '#e8b23a';
    ctx.beginPath();
    ctx.moveTo(s.x, s.y - 11); ctx.lineTo(s.x + 8, s.y + 7); ctx.lineTo(s.x, s.y + 2); ctx.lineTo(s.x - 8, s.y + 7);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2a2118';
    ctx.font = 'bold 10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(b.n), s.x, s.y + 1);
  }
}

function drawMouseBrushCone(now) {
  if (game.screen !== 'playing') return;
  const p = tileToScreen(game.player.x, game.player.y);
  const angle = Math.atan2(input.mouseY - p.y, input.mouseX - p.x);
  const grad = ctx.createRadialGradient(p.x, p.y, 6, p.x, p.y, game.tile * 3.4);
  grad.addColorStop(0, 'rgba(255,240,200,0.20)');
  grad.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.arc(p.x, p.y, game.tile * 3.4, angle - 0.42, angle + 0.42);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = hexToRgba(game.biome.accent, 0.75);
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(input.mouseX, input.mouseY, 8 + Math.sin(now * 5) * 1.5, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(input.mouseX - 12, input.mouseY); ctx.lineTo(input.mouseX - 4, input.mouseY);
  ctx.moveTo(input.mouseX + 4, input.mouseY); ctx.lineTo(input.mouseX + 12, input.mouseY);
  ctx.moveTo(input.mouseX, input.mouseY - 12); ctx.lineTo(input.mouseX, input.mouseY - 4);
  ctx.moveTo(input.mouseX, input.mouseY + 4); ctx.lineTo(input.mouseX, input.mouseY + 12);
  ctx.stroke();
}

function drawInkBlobPlayer(now) {
  const { player, tile } = game;
  for (const a of player.afterimages) {
    const age = now - a.born;
    if (age > 0.45) continue;
    const s = tileToScreen(a.x, a.y);
    ctx.fillStyle = hexToRgba(inkColor(), 0.3 * (1 - age / 0.45));
    ctx.beginPath(); ctx.arc(s.x, s.y, tile * 0.44, 0, Math.PI * 2); ctx.fill();
  }
  for (const d of player.trail) {
    const age = now - d.born;
    if (age > 6) continue;
    const s = tileToScreen(d.x, d.y);
    ctx.fillStyle = hexToRgba(inkColor(), 0.22 * (1 - age / 6));
    ctx.beginPath(); ctx.arc(s.x, s.y, d.r * tile, 0, Math.PI * 2); ctx.fill();
  }
  const p = tileToScreen(player.x, player.y);
  const pulse = 1 + Math.sin(player.pulsePhase) * 0.08;
  const squashX = pulse * (1 + player.squash * 0.14), squashY = pulse * (1 - player.squash * 0.1);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.shadowColor = inkColor(); ctx.shadowBlur = 18;
  ctx.fillStyle = inkColor();
  ctx.beginPath();
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const wobble = 1 + Math.sin(a * 3 + player.pulsePhase * 1.4) * 0.09;
    const rx = Math.cos(a) * tile * 0.53 * squashX * wobble;
    const ry = Math.sin(a) * tile * 0.5 * squashY * wobble;
    i === 0 ? ctx.moveTo(rx, ry) : ctx.lineTo(rx, ry);
  }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 3.5; ctx.stroke(); // white rim: readable on any paper
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(-tile * 0.19, -tile * 0.23, tile * 0.16, tile * 0.09, -0.6, 0, Math.PI * 2); ctx.fill();
  const lookX = Math.cos(player.facing) * tile * 0.1, lookY = Math.sin(player.facing) * tile * 0.1;
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#fffaf0';
    ctx.beginPath(); ctx.arc(side * tile * 0.19 + lookX, -tile * 0.05 + lookY, tile * 0.125, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#17130e';
    ctx.beginPath(); ctx.arc(side * tile * 0.19 + lookX * 1.7, -tile * 0.05 + lookY * 1.7, tile * 0.062, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Diegetic compass: a ring around the blob, arrow to the nearest stamp,
// then to the exit seal once all 3 stamps are in. The way out is marked
// in every frame of play.
function drawCompassRing(now) {
  if (game.screen !== 'playing' && !SHOT_SCENES.includes(shotMode)) return;
  const p = tileToScreen(game.player.x, game.player.y);
  const target = compassTarget();
  ctx.save();
  ctx.strokeStyle = hexToRgba(game.biome.accent, 0.65);
  ctx.lineWidth = 2.5;
  ctx.setLineDash([5, 6]);
  ctx.lineDashOffset = -now * 14;
  ctx.beginPath(); ctx.arc(p.x, p.y, game.tile * 1.02, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  if (target) {
    const angle = Math.atan2(target.y + 0.5 - game.player.y, target.x + 0.5 - game.player.x);
    const ax = p.x + Math.cos(angle) * game.tile * 1.02;
    const ay = p.y + Math.sin(angle) * game.tile * 1.02;
    ctx.translate(ax, ay); ctx.rotate(angle);
    ctx.fillStyle = game.biome.accent;
    ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(17, 0); ctx.lineTo(-9, -11); ctx.lineTo(-4, 0); ctx.lineTo(-9, 11);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
function compassTarget() {
  const open = game.page.stamps.filter(s => !s.taken);
  if (!open.length) return game.page.exit;
  return open.sort((a, b) =>
    Math.hypot(a.x - game.player.x, a.y - game.player.y) - Math.hypot(b.x - game.player.x, b.y - game.player.y))[0];
}

function drawInkPulseRing() {
  const ring = game.pulseRing;
  const p = tileToScreen(ring.x, ring.y);
  const alpha = Math.max(0, 1 - ring.r / ring.maxR);
  ctx.strokeStyle = hexToRgba(inkColor(), 0.85 * alpha);
  ctx.lineWidth = 9;
  ctx.beginPath(); ctx.arc(p.x, p.y, ring.r * game.tile, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = hexToRgba(game.biome.accent, 0.65 * alpha);
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(p.x, p.y, ring.r * game.tile * 0.82, 0, Math.PI * 2); ctx.stroke();
}

// ---- HUD + sidebar -------------------------------------------------------
function drawTopTelemetryBar() {
  const biome = game.biome;
  drawPaperPanel(ctx, 12, 10, 922, 48, hexToRgba(biome.paper, 0.94), hexToRgba(biome.wall, 0.55));
  ctx.fillStyle = biome.text;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = 'bold 21px Georgia, serif';
  ctx.fillText('INKVEIN', 28, 35);
  ctx.font = 'bold 17px ui-monospace, Menlo, Consolas, monospace';
  const timeLabel = game.modeId === 'timeattack'
    ? `TIME ${formatClock(game.seconds)} / DEADLINE ${formatClock(game.page.parSeconds * 1.6)}`
    : `TIME ${formatClock(game.seconds)}`;
  ctx.fillText(timeLabel, 152, 35);
  ctx.fillText(`STEPS ${game.steps}`, 444, 35);
  ctx.fillText(`SCORE ${currentScore().toLocaleString('en-US')}`, 572, 35);
  ctx.fillStyle = biome.accent;
  ctx.font = 'bold 15px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(exitIsOpen() ? 'EXIT OPEN →' : `STAMPS ${game.stampsCollected}/3 · EXIT SEALED`, 918, 35);
}

function drawMinimapSidebar(now) {
  const biome = game.biome;
  const x = 946, y = 10, w = 322;
  drawPaperPanel(ctx, x, y, w, 700, hexToRgba(biome.paper, 0.96), hexToRgba(biome.wall, 0.55));
  ctx.fillStyle = biome.text;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 19px Georgia, serif';
  ctx.fillText(modeById(game.modeId).name + (game.modeId === 'endless' ? ` · Floor ${game.floor}` : ''), x + 18, y + 30);
  const ruleLine = `${biome.name} paper — ${biome.rule}`;
  ctx.font = '14px Georgia, serif';
  if (ctx.measureText(ruleLine).width > w - 36) ctx.font = '12px Georgia, serif';
  ctx.fillText(ruleLine, x + 18, y + 54);

  // Minimap: the whole page, filling with ink as you explore.
  const mapX = x + 18, mapY = y + 72, mapW = w - 36;
  const cell = Math.min(mapW / game.page.cols, 236 / game.page.rows);
  const mw = cell * game.page.cols, mh = cell * game.page.rows;
  ctx.fillStyle = hexToRgba(biome.paperShade, 0.8);
  ctx.fillRect(mapX - 4, mapY - 4, mw + 8, mh + 8);
  ctx.strokeStyle = hexToRgba(biome.wall, 0.7); ctx.lineWidth = 2;
  ctx.strokeRect(mapX - 4, mapY - 4, mw + 8, mh + 8);
  for (let ty = 0; ty < game.page.rows; ty++) for (let tx = 0; tx < game.page.cols; tx++) {
    const state = game.field.state[ty][tx];
    const cellKind = game.page.grid[ty][tx];
    if (cellKind === 1) ctx.fillStyle = state === PAPER_DRY ? hexToRgba(biome.wall, 0.35) : biome.wall;
    else if (state === PAPER_WET) ctx.fillStyle = biome.inkWet;
    else if (state === PAPER_MEMORY) ctx.fillStyle = hexToRgba(inkColor(), 0.62);
    else continue;
    ctx.fillRect(mapX + tx * cell, mapY + ty * cell, Math.ceil(cell), Math.ceil(cell));
  }
  const dot = (tx, ty, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(mapX + (tx + 0.5) * cell, mapY + (ty + 0.5) * cell, r, 0, Math.PI * 2); ctx.fill();
  };
  for (const s of game.page.stamps) if (!s.taken) dot(s.x, s.y, biome.accent, 4);
  dot(game.page.exit.x, game.page.exit.y, biome.accent, 6 + Math.sin(now * 4) * 1.2);
  ctx.strokeStyle = '#fff6e6'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(mapX + (game.page.exit.x + 0.5) * cell, mapY + (game.page.exit.y + 0.5) * cell, 7, 0, Math.PI * 2); ctx.stroke();
  dot(Math.floor(game.player.x), Math.floor(game.player.y), '#ffffff', 4.5);
  ctx.strokeStyle = inkColor();
  ctx.beginPath(); ctx.arc(mapX + game.player.x * cell, mapY + game.player.y * cell, 5.5, 0, Math.PI * 2); ctx.stroke();

  ctx.fillStyle = biome.text;
  ctx.font = 'bold 33px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`MAP: ${mapFilledPercent(game.field)}%`, mapX, mapY + mh + 34);
  ctx.font = '13px Georgia, serif';
  ctx.fillText('ink fills as you flow', mapX + 188, mapY + mh + 38);

  const meterY = mapY + mh + 52;
  drawInkMeterBar(ctx, mapX, meterY, mapW, 26, game.ink / 100, inkColor(), `INK ${Math.ceil(game.ink)}`, biome.id === 'blueprint' || biome.id === 'charcoal' ? '#17130e' : '#fffaf0');
  drawStampPips(ctx, mapX + 14, meterY + 52, game.stampsCollected, 3, biome.accent);
  ctx.fillStyle = biome.text;
  ctx.font = 'bold 15px Georgia, serif';
  ctx.fillText(exitIsOpen() ? 'Stamp the red EXIT seal!' : `Find ${3 - game.stampsCollected} more stamp(s)`, mapX + 112, meterY + 52);

  ctx.font = '16.5px Georgia, serif';
  const lines = [
    'WASD flow · Mouse aim, click = A* path',
    'Space pulse · E bookmark · Shift dash',
    'R — new page · T — title screen',
    '',
    `Par ${formatClock(game.page.parSeconds)} · ${game.page.braidedLoops} loop(s) braided`,
    `Medals ${meta.medals.length}/12 · Wins ${meta.wins}`,
    game.brushTimer > 0 ? `Golden brush: ${Math.ceil(game.brushTimer)}s` : 'Golden brush widens your ink',
  ];
  lines.forEach((line, i) => ctx.fillText(line, mapX, meterY + 96 + i * 27));
}

function drawAbilityDock() {
  const biome = game.biome;
  const colors = { panel: hexToRgba(biome.paper, 0.95), stroke: hexToRgba(biome.wall, 0.6), accent: biome.accent, muted: '#8a7a5f', text: biome.text };
  const y = 600, size = 58;
  drawAbilityDockSlot(ctx, 24, y, size, '◎', 'Ink Pulse', 'SPACE', game.cooldowns.pulse / (6 * (game.biome.pulseMul ?? 1)), game.cooldowns.pulse <= 0, colors);
  drawAbilityDockSlot(ctx, 96, y, size, '⚑', 'Bookmark', 'E', game.cooldowns.bookmark / 1.2, game.cooldowns.bookmark <= 0, colors);
  drawAbilityDockSlot(ctx, 168, y, size, '»', 'Ink Dash', 'SHIFT', game.cooldowns.dash / 3.5, game.cooldowns.dash <= 0, colors);
}

function drawMessageToast(now) {
  if (now > game.messageUntil || !game.message) return;
  ctx.font = 'bold 19px Georgia, serif';
  const w = ctx.measureText(game.message).width + 44;
  drawPaperPanel(ctx, 560 - w / 2, 652, w, 40, 'rgba(26,20,12,0.88)', 'rgba(255,240,210,0.5)');
  ctx.fillStyle = '#fff3da';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(game.message, 560, 673);
}

// ---- screens -------------------------------------------------------------
const titleButtons = [];
function drawTitleScreen(now) {
  drawMazePage(now);
  ctx.fillStyle = 'rgba(24,17,9,0.42)';
  ctx.fillRect(0, 0, 934, VIEW_H);
  drawMinimapSidebar(now);
  ctx.fillStyle = 'rgba(24,17,9,0.58)'; // live HUD rests behind the title
  ctx.fillRect(934, 0, VIEW_W - 934, VIEW_H);
  titleButtons.length = 0;
  const biome = game.biome;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#fff6e2';
  ctx.font = 'bold 104px Georgia, "Times New Roman", serif';
  ctx.fillText('INKVEIN', 52, 118);
  ctx.restore();
  ctx.fillStyle = biome.accent === '#ffcf3f' ? '#ffcf3f' : '#ff5a4a';
  ctx.fillRect(56, 172, 430, 6);
  ctx.fillStyle = '#fff3da';
  ctx.font = 'italic 25px Georgia, serif';
  ctx.fillText('Wet the dry paper corridors before you dry out —', 56, 208);
  ctx.fillText('collect 3 stamps, then stamp the red seal.', 56, 240);

  ctx.font = 'bold 16px ui-monospace, monospace';
  ctx.fillStyle = 'rgba(20,14,8,0.78)';
  ctx.beginPath(); ctx.roundRect(48, 274, 176, 28, 8); ctx.fill();
  ctx.fillStyle = '#fff3da';
  ctx.fillText('MODE  (keys 1–4)', 60, 289);
  GAME_MODES.forEach((mode, i) => {
    const x = 56 + i * 214, y = 308, w = 200, h = 74;
    const active = game.modeId === mode.id;
    drawPaperPanel(ctx, x, y, w, h, active ? '#fff6e2' : 'rgba(255,246,226,0.82)', active ? biome.accent : 'rgba(90,65,35,0.6)');
    ctx.fillStyle = '#2a2118';
    ctx.font = 'bold 19px Georgia, serif';
    ctx.fillText(`${i + 1}. ${mode.name}`, x + 14, y + 24);
    ctx.font = '12.5px Georgia, serif';
    wrapText(mode.blurb, x + 14, y + 46, w - 26, 15, 2);
    titleButtons.push({ x, y, w, h, action: () => { game.modeId = mode.id; refreshTitlePage(); } });
  });

  ctx.font = 'bold 16px ui-monospace, monospace';
  ctx.fillStyle = 'rgba(20,14,8,0.78)';
  ctx.beginPath(); ctx.roundRect(48, 400, 520, 28, 8); ctx.fill();
  ctx.fillStyle = '#fff3da';
  ctx.fillText('PAPER  (B to cycle)        SIZE  (S / M / L keys)', 60, 415);
  PAPER_BIOMES.forEach((b, i) => {
    const x = 56 + i * 172, y = 434, w = 160, h = 56;
    const active = game.biomeId === b.id;
    drawPaperPanel(ctx, x, y, w, h, b.paper, active ? b.accent : 'rgba(90,65,35,0.55)');
    ctx.fillStyle = b.text;
    ctx.font = 'bold 17px Georgia, serif';
    ctx.fillText(b.name, x + 12, y + 20);
    ctx.fillStyle = b.ink;
    ctx.beginPath(); ctx.arc(x + 20, y + 40, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = b.accent;
    ctx.fillRect(x + 34, y + 33, 14, 14);
    titleButtons.push({ x, y, w, h, action: () => { game.biomeId = b.id; refreshTitlePage(); } });
  });
  DIFFICULTIES.forEach((d, i) => {
    const x = 56 + i * 110, y = 508, w = 98, h = 42;
    const active = game.difficultyId === d.id;
    drawPaperPanel(ctx, x, y, w, h, active ? '#fff6e2' : 'rgba(255,246,226,0.8)', active ? biome.accent : 'rgba(90,65,35,0.6)');
    ctx.fillStyle = '#2a2118';
    ctx.font = 'bold 16px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${d.id} · ${d.name}`, x + w / 2, y + 22);
    ctx.textAlign = 'left';
    titleButtons.push({ x, y, w, h, action: () => { game.difficultyId = d.id; refreshTitlePage(); } });
  });
  ctx.fillStyle = '#fff3da';
  ctx.font = '15px Georgia, serif';
  ctx.fillText('4 modes · 5 papers · 12 medals · keyboard + mouse · procedural sound', 400, 530);

  const bx = 56, by = 576, bw = 330, bh = 72;
  drawPaperPanel(ctx, bx, by, bw, bh, biome.accent, '#fff6e2');
  ctx.fillStyle = '#fff6e2';
  ctx.font = 'bold 32px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('▶  START FLOWING', bx + bw / 2, by + bh / 2 + 1);
  ctx.textAlign = 'left';
  titleButtons.push({ x: bx, y: by, w: bw, h: bh, action: () => beginRun() });
  ctx.fillStyle = '#ffe9bd';
  ctx.font = '16px Georgia, serif';
  ctx.fillText('Enter to start · WASD flow · mouse aims + click-to-move · Space pulse', 410, 612);
  if (meta.bestDaily !== null) ctx.fillText(`Best Daily Seed: ${formatClock(meta.bestDaily)}`, 410, 640);
}

function wrapText(text, x, y, maxW, lineH, maxLines) {
  const words = text.split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      ctx.fillText(line.trim(), x, y + lines * lineH);
      lines++; line = '';
      if (lines >= maxLines) return;
    }
    line += word + ' ';
  }
  if (line && lines < maxLines) ctx.fillText(line.trim(), x, y + lines * lineH);
}

function drawEndPanel(now, won) {
  drawMazePage(now);
  drawTopTelemetryBar();
  drawMinimapSidebar(now);
  ctx.fillStyle = 'rgba(24,17,9,0.45)';
  ctx.fillRect(0, 0, 934, VIEW_H);
  const biome = game.biome;
  const x = 192, y = 96, w = 560, h = 520;
  drawPaperPanel(ctx, x, y, w, h, hexToRgba(biome.paper, 0.98), biome.accent);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = biome.accent;
  ctx.font = 'bold 46px Georgia, serif';
  ctx.fillText(won ? 'SEAL STAMPED!' : 'DRIED OUT', x + w / 2, y + 58);
  ctx.fillStyle = biome.text;
  ctx.font = 'italic 19px Georgia, serif';
  ctx.fillText(won ? 'The page is yours. The ink remembers.' : game.toast, x + w / 2, y + 98);
  if (won) {
    ctx.save();
    ctx.translate(x + w / 2, y + 168); ctx.rotate(-0.06);
    ctx.fillStyle = biome.accent;
    ctx.beginPath(); ctx.roundRect(-42, -42, 84, 84, 8); ctx.fill();
    drawSealGlyph(0, 0, 66, '#fff6e6');
    ctx.restore();
    ctx.fillStyle = biome.text;
    ctx.font = 'bold 64px Georgia, serif';
    ctx.fillText(game.rank, x + w / 2 + 150, y + 168);
    ctx.font = '15px ui-monospace, monospace';
    ctx.fillText('RANK', x + w / 2 + 150, y + 212);
  }
  const rows = [
    ['Time', `${formatClock(game.seconds)}  (par ${formatClock(game.page.parSeconds)})`],
    ['Steps', String(game.steps)],
    ['Map wet', `${mapFilledPercent(game.field)}%`],
    ['Stamps', `${game.stampsCollected}/3`],
    ['Ink left', `${Math.ceil(game.ink)}`],
    ['Score', currentScore().toLocaleString('en-US')],
  ];
  ctx.font = '20px ui-monospace, Menlo, Consolas, monospace';
  rows.forEach(([label, value], i) => {
    const ry = y + 244 + i * 31;
    ctx.textAlign = 'left'; ctx.fillStyle = biome.text;
    ctx.fillText(label, x + 90, ry);
    ctx.textAlign = 'right';
    ctx.fillText(value, x + w - 90, ry);
  });
  ctx.textAlign = 'center';
  if (game.newMedals.length) {
    ctx.fillStyle = biome.accent;
    ctx.font = 'bold 19px Georgia, serif';
    ctx.fillText(`★ New medal${game.newMedals.length > 1 ? 's' : ''}: ${game.newMedals.map(m => m.name).join(' · ')}`, x + w / 2, y + 438);
  } else {
    ctx.fillStyle = biome.text;
    ctx.font = '16px Georgia, serif';
    ctx.fillText(`Medals ${meta.medals.length}/12 — ${MEDALS.find(m => !meta.medals.includes(m.id))?.how ?? 'all earned!'}`, x + w / 2, y + 438);
  }
  titleButtons.length = 0;
  const bx = x + w / 2 - 150, by = y + h - 62;
  drawPaperPanel(ctx, bx, by, 300, 54, biome.accent, '#fff6e2');
  ctx.fillStyle = '#fff6e2';
  ctx.font = 'bold 24px Georgia, serif';
  ctx.fillText(won ? '↻  NEW PAGE' : '↻  TRY AGAIN', x + w / 2, by + 28);
  titleButtons.push({ x: bx, y: by, w: 300, h: 54, action: () => beginRun() });
  ctx.fillStyle = '#ffe9bd';
  ctx.font = '15px Georgia, serif';
  ctx.fillText('Enter — new page · T — title', x + w / 2, y + h + 26);
}

// ---- flow, input, frozen screenshot scenes, main loop --------------------
function refreshTitlePage() {
  game.floor = 1;
  startNewPage(game.modeId === 'daily' ? dailySeedForDate() : 20261212);
  preWetDemoPath(0.3);
}
function beginRun() {
  audio.unlockAudioOnFirstGesture();
  audio.uiClickSound();
  game.floor = 1;
  startNewPage();
  game.screen = 'playing';
}

// Pre-wet the solution route so title/cover scenes show a filled map.
function preWetDemoPath(fraction) {
  const page = game.page;
  const dist = bfsDistanceField(page.grid, page.exit.x, page.exit.y);
  let cx = page.start.x, cy = page.start.y;
  const route = [[cx, cy]];
  let guard = 0;
  while (!(cx === page.exit.x && cy === page.exit.y) && guard++ < 4000) {
    let best = null, bestD = dist[cy][cx];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (dist[ny]?.[nx] >= 0 && dist[ny][nx] < bestD) { bestD = dist[ny][nx]; best = [nx, ny]; }
    }
    if (!best) break;
    [cx, cy] = best;
    route.push([cx, cy]);
  }
  const upto = Math.max(2, Math.floor(route.length * fraction));
  for (let i = 0; i < upto; i++) {
    const [x, y] = route[i];
    inkSpread(game.field, page.grid, x, y, sightRadius());
    if (i % 14 === 0 && game.bookmarks.length < 5) game.bookmarks.push({ x: x + 0.5, y: y + 0.5, n: game.bookmarks.length + 1 });
  }
  const [px, py] = route[upto - 1];
  game.player.x = px + 0.5; game.player.y = py + 0.5;
  game.steps = upto;
  return route;
}

function setupFrozenShotScene(name) {
  game.frozen = true;
  meta.medals = []; meta.wins = 0; meta.bestDaily = null; // clean meta for deterministic scenes
  game.modeId = 'standard'; game.biomeId = 'washi'; game.difficultyId = 'M';
  startNewPage(3933); // cover/title/victory share one page; MAP climbs 46 -> 72
  if (name === 'title') {
    preWetDemoPath(0.34);
    game.seconds = 0; game.steps = 0;
    game.screen = 'title';
    input.mouseX = 700; input.mouseY = 420;
  } else if (name === 'cover') {
    preWetDemoPath(0.55); // MAP 46%, blob mid-page, exit seal clear of the edges
    game.page.stamps[0].taken = true; game.page.stamps[1].taken = true;
    game.stampsCollected = 2; game.seconds = 74; game.ink = 63;
    game.pulseRing = { x: game.player.x, y: game.player.y, r: 3.4, maxR: 7.5 };
    game.screen = 'playing';
    const p = tileToScreen(game.player.x, game.player.y);
    input.mouseX = p.x + 190; input.mouseY = p.y - 90;
    setMessage('Stamp 2/3 — follow the red compass to the last stamp.', 9999);
  } else if (name === 'pulse') {
    game.biomeId = 'charcoal'; // golden ink on black paper, stamps stay red
    startNewPage(2127);
    preWetDemoPath(0.68);
    const t = playerTile();
    inkSpread(game.field, game.page.grid, t.x, t.y, 7.5); // the pulse just fired: MAP 58%
    game.page.stamps.forEach(s => { s.taken = true; });
    game.stampsCollected = 3; game.seconds = 41; game.ink = 78;
    game.pulseRing = { x: game.player.x, y: game.player.y, r: 4.6, maxR: 7.5 };
    game.cooldowns.pulse = 3.2;
    game.screen = 'playing';
    const p = tileToScreen(game.player.x, game.player.y);
    input.mouseX = p.x + 150; input.mouseY = p.y + 70;
    setMessage('All 3 stamps — EXIT OPEN! Ink Pulse reveals the folds.', 9999);
  } else if (name === 'victory') {
    preWetDemoPath(0.92); // MAP 72%
    game.page.stamps.forEach(s => { s.taken = true; });
    game.stampsCollected = 3; game.seconds = 58; game.ink = 47; game.steps = 168;
    game.player.x = game.page.exit.x + 0.5; game.player.y = game.page.exit.y + 0.5;
    game.won = true;
    game.rank = rankForRun(runStats(true));
    game.newMedals = [MEDALS[5]]; // Stamp Master
    meta.medals = ['stamp-master']; meta.wins = 1; // sidebar agrees with the panel
    game.screen = 'victory';
  }
}

function handleQueuedInput() {
  for (const click of input.clickQueue.splice(0)) {
    audio.unlockAudioOnFirstGesture();
    if (game.screen !== 'playing') {
      const hit = titleButtons.find(b => click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h);
      if (hit) { audio.uiClickSound(); hit.action(); }
      continue;
    }
    const tile = screenToTile(click.x, click.y);
    if (tile && game.page.grid[tile.y][tile.x] === 0) {
      const t = playerTile();
      const path = astarPath(game.page.grid, t.x, t.y, tile.x, tile.y);
      if (path) { game.path = path.slice(1); setMessage('', 0); }
    }
  }
  for (const rc of input.rightClickQueue.splice(0)) {
    audio.unlockAudioOnFirstGesture();
    if (game.screen === 'playing') fireInkPulse();
  }
  for (const key of input.keyPressQueue.splice(0)) {
    audio.unlockAudioOnFirstGesture();
    if (game.screen === 'title') {
      if (key === 'enter' || key === ' ') beginRun();
      else if (['1', '2', '3', '4'].includes(key)) { game.modeId = GAME_MODES[Number(key) - 1].id; refreshTitlePage(); }
      else if (key === 'b') {
        const i = PAPER_BIOMES.findIndex(b => b.id === game.biomeId);
        game.biomeId = PAPER_BIOMES[(i + 1) % PAPER_BIOMES.length].id;
        refreshTitlePage();
      } else if (key === 's' || key === 'm' || key === 'l') {
        // S/M/L also flow the blob in play; on title they pick page size.
        game.difficultyId = key.toUpperCase();
        refreshTitlePage();
      }
    } else if (game.screen === 'playing') {
      if (key === ' ') fireInkPulse();
      else if (key === 'e') placeBookmarkTrail();
      else if (key === 'shift') fireInkDash();
      else if (key === 'r') { game.floor = 1; startNewPage(); }
      else if (key === 't' || key === 'escape') { game.screen = 'title'; refreshTitlePage(); }
      else if (key === 'c' && meta.wins > 0) game.paletteIndex++;
    } else { // victory / dried
      if (key === 'enter' || key === ' ') beginRun();
      else if (key === 't' || key === 'escape') { game.screen = 'title'; refreshTitlePage(); }
    }
  }
  if (game.screen === 'playing' && (input.keys.has('shift'))) fireInkDash();
}

let lastTime = performance.now();
function mainLoop(nowMs) {
  const now = shotMode ? SHOT_NOW : nowMs / 1000; // frozen scenes render one fixed frame
  const dt = Math.min(0.05, (nowMs - lastTime) / 1000);
  lastTime = nowMs;
  if (!game.frozen) {
    handleQueuedInput();
    if (game.screen === 'playing') updatePlaying(dt, now);
    else updateParticles(dt);
  }
  if (game.screen === 'title') drawTitleScreen(now);
  else if (game.screen === 'playing') {
    drawMazePage(now);
    drawTopTelemetryBar();
    drawMinimapSidebar(now);
    drawAbilityDock();
    drawMessageToast(now);
  } else drawEndPanel(now, game.screen === 'victory');
  requestAnimationFrame(mainLoop);
}

// Boot: title over a living demo page, or a frozen ?shot= scene.
// An unknown ?shot= value falls back to the normal title, never a blank page.
if (shotMode && SHOT_SCENES.includes(shotMode)) setupFrozenShotScene(shotMode);
else { game.screen = 'title'; refreshTitlePage(); }
requestAnimationFrame(mainLoop);
