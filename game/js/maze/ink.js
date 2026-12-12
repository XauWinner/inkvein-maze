// The ink itself: tri-state paper (dry / memory stain / wet) and the
// spreading stain that fills the map as the blob flows through the maze.

export const PAPER_DRY = 0;    // unexplored: pale, untouched
export const PAPER_MEMORY = 1; // explored: dried ink stain remains
export const PAPER_WET = 2;    // visible now: bright, glistening

export function createInkField(cols, rows) {
  return {
    state: Array.from({ length: rows }, () => new Uint8Array(cols)),
    wetness: Array.from({ length: rows }, () => new Float32Array(cols)),
    exploredCount: 0,
    floorCount: 0,
  };
}

export function countFloorTiles(grid) {
  let n = 0;
  for (const row of grid) for (const cell of row) if (cell === 0) n++;
  return n;
}

// Ink spreads from the player: tiles inside the sight radius turn wet,
// tiles left behind dry into memory stains. Returns newly explored count.
export function inkSpread(field, grid, px, py, radius) {
  const rows = grid.length, cols = grid[0].length;
  let fresh = 0;
  const r = Math.ceil(radius);
  for (let y = Math.max(0, py - r); y <= Math.min(rows - 1, py + r); y++) {
    for (let x = Math.max(0, px - r); x <= Math.min(cols - 1, px + r); x++) {
      const d = Math.hypot(x - px, y - py);
      if (d > radius) continue;
      if (field.state[y][x] === PAPER_DRY) {
        field.state[y][x] = PAPER_MEMORY;
        if (grid[y][x] === 0) { field.exploredCount++; fresh++; }
      }
      if (d <= radius * 0.72) {
        field.state[y][x] = PAPER_WET;
        field.wetness[y][x] = Math.min(1, field.wetness[y][x] + 0.25);
      }
    }
  }
  return fresh;
}

// Wet tiles dry back to memory stains once the blob flows away.
export function dryWetPaperToMemory(field, px, py, radius) {
  const rows = field.state.length, cols = field.state[0].length;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (field.state[y][x] === PAPER_WET && Math.hypot(x - px, y - py) > radius * 0.85) {
      field.state[y][x] = PAPER_MEMORY;
    }
    if (field.wetness[y][x] > 0.35) field.wetness[y][x] -= 0.002;
  }
}

export function mapFilledPercent(field) {
  if (!field.floorCount) return 0;
  return Math.min(100, Math.round((field.exploredCount / field.floorCount) * 100));
}

// Deterministic per-tile blotch so stains look hand-poured, never noisy.
export function stainBlotchSeed(x, y) {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  return ((h * 1274126177) >>> 0) / 4294967296;
}
