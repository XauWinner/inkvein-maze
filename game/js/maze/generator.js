// INKVEIN maze generation: seeded braided maze with carved chambers.
// A living ink blob crosses dry paper; the generator guarantees loops,
// landmark rooms and a BFS par time so every seed is fair and finishable.

export function mulberry32SeededRng(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeedText(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// One call builds a whole page: maze, exit seal, 3 stamps, wells, brush,
// blotter hazards, torn-paper holes and the BFS par time. (Helpers below
// are function declarations, so this entry point can lead the file.)
export function generateInkveinPage({ cols, rows, seed, inkScarcity = 1 }) {
  const rng = mulberry32SeededRng(seed);
  const grid = carveRecursiveBacktrackerMaze(cols, rows, rng);
  const chambers = carveLandmarkChambers(grid, rng, 4);
  const braidedLoops = braidDeadEndsIntoLoops(grid, rng, 0.32);
  const start = { x: 1, y: 1 };
  const dist = bfsDistanceField(grid, start.x, start.y);
  let exit = { x: cols - 2, y: rows - 2, d: -1 };
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
    if (grid[y][x] === 0 && dist[y][x] > exit.d) exit = { x, y, d: dist[y][x] };
  }
  const taken = new Set([`${start.x},${start.y}`, `${exit.x},${exit.y}`]);
  // Placement relaxes its spacing until the promised count is placed:
  // a page always carries exactly 3 stamps, wells, a brush and blotters.
  const place = (count, minGap) => {
    const picked = [];
    for (let gap = minGap; gap >= 0 && picked.length < count; gap -= 2) {
      for (const t of farthestFloorTiles(dist, grid, count * 3, gap, rng)) {
        if (picked.length >= count) break;
        if (taken.has(`${t.x},${t.y}`)) continue;
        taken.add(`${t.x},${t.y}`);
        picked.push({ x: t.x, y: t.y });
      }
    }
    return picked;
  };
  const stamps = place(3, 7);
  const wells = place(Math.max(2, Math.round(4 / inkScarcity)), 6);
  const brush = place(1, 5)[0] ?? null;
  const blotters = place(5, 5);
  // Torn paper: a few floor tiles become holes, but never on the only route —
  // a tile is torn only if stamps, wells, brush and exit all stay reachable.
  const torn = [];
  for (let tries = 0; tries < 80 && torn.length < 4; tries++) {
    const x = 2 + Math.floor(rng() * (cols - 4)), y = 2 + Math.floor(rng() * (rows - 4));
    if (grid[y][x] !== 0 || taken.has(`${x},${y}`) || dist[y][x] < 8) continue;
    grid[y][x] = 2;
    const check = bfsDistanceField(grid, start.x, start.y);
    const stillFair = check[exit.y][exit.x] > 0 && stamps.every(s => check[s.y][s.x] > 0)
      && wells.every(w => check[w.y][w.x] > 0) && (!brush || check[brush.y][brush.x] > 0);
    if (stillFair) { torn.push({ x, y }); taken.add(`${x},${y}`); } else grid[y][x] = 0;
  }
  // Par is measured on the finished page, torn holes included, so the
  // clock never assumes a shortcut through paper the blob cannot cross.
  const finalDist = bfsDistanceField(grid, start.x, start.y);
  const parSeconds = Math.max(35, Math.round(finalDist[exit.y][exit.x] * 0.55));
  return { grid, cols, rows, start, exit, stamps, wells, brush, blotters, torn, chambers, braidedLoops, parSeconds, seed };
}

const DIRS = [[2, 0], [-2, 0], [0, 2], [0, -2]];

// Recursive-backtracker maze on an odd grid; 1 = folded-paper wall, 0 = corridor.
export function carveRecursiveBacktrackerMaze(cols, rows, rng) {
  const grid = Array.from({ length: rows }, () => new Array(cols).fill(1));
  const stack = [[1, 1]];
  grid[1][1] = 0;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRS.map(([dx, dy]) => [x + dx, y + dy])
      .filter(([nx, ny]) => nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[ny][nx] === 1);
    if (!options.length) { stack.pop(); continue; }
    const [nx, ny] = options[Math.floor(rng() * options.length)];
    grid[(y + ny) / 2][(x + nx) / 2] = 0;
    grid[ny][nx] = 0;
    stack.push([nx, ny]);
  }
  return grid;
}

// Braiding knocks out about a third of dead ends, turning the maze into loops the
// ink can flow around instead of punishing single-corridor backtracking.
export function braidDeadEndsIntoLoops(grid, rng, braidRatio = 0.18) {
  const rows = grid.length, cols = grid[0].length;
  const deadEnds = [];
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
    if (grid[y][x]) continue;
    const walls = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => grid[y + dy][x + dx] === 1);
    if (walls.length === 3) deadEnds.push([x, y]);
  }
  let knocked = 0;
  for (const [x, y] of deadEnds) {
    if (rng() > braidRatio) continue;
    const candidates = [[2, 0], [-2, 0], [0, 2], [0, -2]]
      .filter(([dx, dy]) => x + dx > 0 && y + dy > 0 && x + dx < cols - 1 && y + dy < rows - 1
        && grid[y + dy][x + dx] === 0 && grid[y + dy / 2][x + dx / 2] === 1);
    if (!candidates.length) continue;
    const [dx, dy] = candidates[Math.floor(rng() * candidates.length)];
    grid[y + dy / 2][x + dx / 2] = 0;
    knocked++;
  }
  return knocked;
}

// 3x3 chambers: breathing rooms where stamps, wells and the exit seal live.
export function carveLandmarkChambers(grid, rng, count = 4) {
  const rows = grid.length, cols = grid[0].length;
  const chambers = [];
  let guard = 0;
  while (chambers.length < count && guard++ < 300) {
    const cx = 2 + Math.floor(rng() * (cols - 4));
    const cy = 2 + Math.floor(rng() * (rows - 4));
    if (chambers.some(c => Math.abs(c.x - cx) < 5 && Math.abs(c.y - cy) < 5)) continue;
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) grid[y][x] = 0;
    chambers.push({ x: cx, y: cy });
  }
  return chambers;
}

export function bfsDistanceField(grid, sx, sy) {
  const rows = grid.length, cols = grid[0].length;
  const dist = Array.from({ length: rows }, () => new Array(cols).fill(-1));
  const queue = [[sx, sy]];
  dist[sy][sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (grid[ny][nx] !== 0 || dist[ny][nx] !== -1) continue; // torn paper (2) blocks like a wall
      dist[ny][nx] = dist[y][x] + 1;
      queue.push([nx, ny]);
    }
  }
  return dist;
}

// A* click-to-move pathfinding for the dotted mouse guide line.
export function astarPath(grid, sx, sy, tx, ty) {
  const rows = grid.length, cols = grid[0].length;
  if (grid[ty]?.[tx] !== 0) return null;
  const key = (x, y) => y * cols + x;
  const open = [{ x: sx, y: sy, g: 0, f: Math.abs(tx - sx) + Math.abs(ty - sy) }];
  const came = new Map(), gScore = new Map([[key(sx, sy), 0]]);
  while (open.length) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[best].f) best = i;
    const cur = open.splice(best, 1)[0];
    if (cur.x === tx && cur.y === ty) {
      const path = [];
      let node = cur;
      while (node) { path.push([node.x, node.y]); node = came.get(key(node.x, node.y)); }
      return path.reverse();
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || grid[ny][nx] !== 0) continue; // never path through torn paper
      const g = cur.g + 1;
      if (g < (gScore.get(key(nx, ny)) ?? Infinity)) {
        gScore.set(key(nx, ny), g);
        came.set(key(nx, ny), cur);
        open.push({ x: nx, y: ny, g, f: g + Math.abs(tx - nx) + Math.abs(ty - ny) });
      }
    }
  }
  return null;
}

function farthestFloorTiles(dist, grid, count, minGap, rng) {
  const tiles = [];
  for (let y = 1; y < grid.length - 1; y++) for (let x = 1; x < grid[0].length - 1; x++) {
    if (grid[y][x] === 0 && dist[y][x] > 6) tiles.push({ x, y, d: dist[y][x] + rng() * 8 });
  }
  tiles.sort((a, b) => b.d - a.d);
  const picked = [];
  for (const t of tiles) {
    if (picked.some(p => Math.abs(p.x - t.x) + Math.abs(p.y - t.y) < minGap)) continue;
    picked.push(t);
    if (picked.length >= count) break;
  }
  return picked;
}

