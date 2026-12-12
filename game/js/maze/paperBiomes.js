// Five papers, five rules. Each biome re-skins the page AND bends one ink
// rule, so choosing a paper is a real decision, not just a palette swap.

export const PAPER_BIOMES = [
  {
    id: 'washi', name: 'Washi', rule: 'Balanced ink, gentle drain',
    paper: '#f3e9d2', paperShade: '#e7d7b4', wall: '#4a3b2a', wallTop: '#6b543a',
    ink: '#1d2a6b', inkWet: '#2b44c8', accent: '#c8281c', text: '#2a2118',
    drainMul: 1, spreadMul: 1, wellMul: 1,
  },
  {
    id: 'kraft', name: 'Kraft', rule: 'Thirsty: drains fast, wells refill more',
    paper: '#d9b078', paperShade: '#c69a58', wall: '#5a3d1e', wallTop: '#7d5830',
    ink: '#26221c', inkWet: '#45403a', accent: '#b3201a', text: '#33240f',
    drainMul: 1.45, spreadMul: 0.9, wellMul: 1.5,
  },
  {
    id: 'blueprint', name: 'Blueprint', rule: 'White ink; pulse recharges 2x fast',
    paper: '#2a63a8', paperShade: '#1d4e89', wall: '#081f3d', wallTop: '#10335f',
    ink: '#eaf4ff', inkWet: '#ffffff', accent: '#ffcf3f', text: '#eaf4ff',
    drainMul: 1.1, spreadMul: 1, wellMul: 1, pulseMul: 0.5,
  },
  {
    id: 'rice', name: 'Rice Paper', rule: 'Ink blooms wide: spread radius x1.6',
    paper: '#faf3e3', paperShade: '#efe0c2', wall: '#7a6a4f', wallTop: '#9a8663',
    ink: '#7a1f4d', inkWet: '#b02a6e', accent: '#c8281c', text: '#3a2c1c',
    drainMul: 0.9, spreadMul: 1.6, wellMul: 0.9,
  },
  {
    id: 'charcoal', name: 'Charcoal', rule: 'Golden ink: score x1.5, drain x1.2',
    paper: '#23211f', paperShade: '#171614', wall: '#4d443b', wallTop: '#776a5c',
    ink: '#e8b23a', inkWet: '#ffd35c', accent: '#e2483a', text: '#f0e6d2',
    drainMul: 1.2, spreadMul: 1, wellMul: 1, scoreMul: 1.5,
  },
];

export function paperBiomeById(id) {
  return PAPER_BIOMES.find(b => b.id === id) ?? PAPER_BIOMES[0];
}
