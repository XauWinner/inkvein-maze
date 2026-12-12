// Score and rank: stamps, wet paper and speed all pay.

export function liveScore({ stamps, mapPercent, seconds, par, scoreMul = 1 }) {
  const stampPoints = stamps * 500;
  const mapPoints = mapPercent * 12;
  const speedPoints = Math.max(0, Math.round((par - seconds) * 8));
  return Math.round((stampPoints + mapPoints + speedPoints) * scoreMul);
}

export function rankForRun({ won, seconds, par, mapPercent, stamps, inkLeft }) {
  if (!won) return '—';
  let points = 0;
  if (seconds <= par * 0.8) points += 3; else if (seconds <= par) points += 2; else if (seconds <= par * 1.5) points += 1;
  if (mapPercent >= 70) points += 2; else if (mapPercent >= 45) points += 1;
  if (stamps >= 3) points += 2;
  if (inkLeft >= 40) points += 1;
  return points >= 7 ? 'S' : points >= 5 ? 'A' : points >= 3 ? 'B' : 'C';
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
