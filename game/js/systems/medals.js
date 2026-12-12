// Twelve medals: readable goals that reward different ways of flowing.

export const MEDALS = [
  { id: 'first-seal', name: 'First Seal', how: 'Stamp any exit seal', test: s => s.won },
  { id: 'swift-ink', name: 'Swift Ink', how: 'Win under par time', test: s => s.won && s.seconds <= s.par },
  { id: 'under-60', name: 'Under Sixty', how: 'Win in under 60 seconds', test: s => s.won && s.seconds < 60 },
  { id: 'full-page', name: 'Full Page', how: 'Wet 90% of the map', test: s => s.mapPercent >= 90 },
  { id: 'half-page', name: 'Half Page', how: 'Wet 50% of the map', test: s => s.mapPercent >= 50 },
  { id: 'stamp-master', name: 'Stamp Master', how: 'Collect all 3 stamps', test: s => s.stamps >= 3 },
  { id: 'dry-run', name: 'Dry Run', how: 'Win without an ink well', test: s => s.won && s.wellsUsed === 0 },
  { id: 'full-bottle', name: 'Full Bottle', how: 'Win with 60+ ink left', test: s => s.won && s.inkLeft >= 60 },
  { id: 'no-pulse', name: 'Quiet Brush', how: 'Win without Ink Pulse', test: s => s.won && s.pulses === 0 },
  { id: 'golden-touch', name: 'Golden Touch', how: 'Pick up the golden brush', test: s => s.brushTaken },
  { id: 'deep-pages', name: 'Deep Pages', how: 'Reach Endless floor 3', test: s => s.floor >= 3 },
  { id: 's-rank', name: 'S-Rank Scribe', how: 'Earn an S rank', test: s => s.rank === 'S' },
];

export function evaluateMedals(stats, alreadyEarned) {
  const fresh = [];
  for (const medal of MEDALS) {
    if (!alreadyEarned.has(medal.id) && medal.test(stats)) fresh.push(medal);
  }
  return fresh;
}
