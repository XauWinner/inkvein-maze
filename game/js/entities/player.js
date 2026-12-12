// The player: a living blob of ink that pulses, squashes and leaves a trail.

export function createInkBlobPlayer(startTile) {
  return {
    x: startTile.x + 0.5, y: startTile.y + 0.5,
    vx: 0, vy: 0, radius: 0.34,
    facing: 0, pulsePhase: 0, squash: 0,
    trail: [], afterimages: [], stepAccumulator: 0,
  };
}

export function tileIsSolid(grid, x, y) {
  if (y < 0 || x < 0 || y >= grid.length || x >= grid[0].length) return true;
  return grid[y][x] !== 0; // walls (1) and torn paper (2) both block
}

// Axis-separated movement gives wall-sliding for free: flow along folds.
export function moveInkBlobWithWallSliding(player, grid, dx, dy, dt, speed) {
  const len = Math.hypot(dx, dy);
  if (len > 0.001) { dx /= len; dy /= len; player.facing = Math.atan2(dy, dx); }
  const stepX = dx * speed * dt, stepY = dy * speed * dt;
  const r = player.radius * 0.82;
  const blocked = (nx, ny) =>
    tileIsSolid(grid, Math.floor(nx - r), Math.floor(ny - r)) ||
    tileIsSolid(grid, Math.floor(nx + r), Math.floor(ny - r)) ||
    tileIsSolid(grid, Math.floor(nx - r), Math.floor(ny + r)) ||
    tileIsSolid(grid, Math.floor(nx + r), Math.floor(ny + r));
  let moved = 0;
  if (!blocked(player.x + stepX, player.y)) { player.x += stepX; moved += Math.abs(stepX); }
  if (!blocked(player.x, player.y + stepY)) { player.y += stepY; moved += Math.abs(stepY); }
  player.squash = Math.min(1, player.squash + moved * 2.2);
  return moved;
}

export function emitInkTrailDroplets(player, now) {
  player.trail.push({ x: player.x, y: player.y, born: now, r: 0.16 + Math.random() * 0.14 });
  if (player.trail.length > 90) player.trail.shift();
}

export function emitDashAfterimage(player, now) {
  player.afterimages.push({ x: player.x, y: player.y, born: now });
  if (player.afterimages.length > 24) player.afterimages.shift();
}
