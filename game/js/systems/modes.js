// Four ways to play one page of paper, three page sizes.

export const GAME_MODES = [
  { id: 'standard', name: 'Standard', blurb: 'One page, one seal. Collect 3 stamps, then stamp the exit.' },
  { id: 'daily', name: 'Daily Seed', blurb: 'The same page for everyone today. Beat your best time.' },
  { id: 'endless', name: 'Endless', blurb: 'Page after page. Ink grows scarcer every floor.' },
  { id: 'timeattack', name: 'Time Attack', blurb: 'Race the par clock. The seal only opens at 3 stamps.' },
];

export const DIFFICULTIES = [
  { id: 'S', name: 'Small', cols: 21, rows: 15 },
  { id: 'M', name: 'Medium', cols: 27, rows: 19 },
  { id: 'L', name: 'Large', cols: 33, rows: 23 },
];

export function dailySeedForDate(date = new Date()) {
  const stamp = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  let h = 2166136261;
  for (let i = 0; i < stamp.length; i++) { h ^= stamp.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) || 1;
}

export function modeById(id) {
  return GAME_MODES.find(m => m.id === id) ?? GAME_MODES[0];
}
