// Keyboard + mouse, both first-class: WASD/arrows flow, mouse aims the
// brush cone, click sets an A* dotted path, right-click fires Ink Pulse.

export function createInputState(canvas, toGameCoords) {
  const input = {
    keys: new Set(), mouseX: 640, mouseY: 360, mouseDown: false,
    clickQueue: [], rightClickQueue: [], keyPressQueue: [],
  };
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (!input.keys.has(k)) input.keyPressQueue.push(k);
    input.keys.add(k);
  });
  window.addEventListener('keyup', (e) => input.keys.delete(e.key.toLowerCase()));
  // Losing focus must never leave a key or the mouse stuck down.
  const releaseAllInput = () => { input.keys.clear(); input.mouseDown = false; };
  window.addEventListener('blur', releaseAllInput);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAllInput(); });
  canvas.addEventListener('mousemove', (e) => {
    const p = toGameCoords(e);
    input.mouseX = p.x; input.mouseY = p.y;
  });
  canvas.addEventListener('mousedown', (e) => {
    const p = toGameCoords(e);
    input.mouseX = p.x; input.mouseY = p.y;
    if (e.button === 2) input.rightClickQueue.push(p);
    else { input.mouseDown = true; input.clickQueue.push(p); }
  });
  window.addEventListener('mouseup', () => { input.mouseDown = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  return input;
}

export function keyboardFlowVector(input) {
  let dx = 0, dy = 0;
  if (input.keys.has('a') || input.keys.has('arrowleft')) dx -= 1;
  if (input.keys.has('d') || input.keys.has('arrowright')) dx += 1;
  if (input.keys.has('w') || input.keys.has('arrowup')) dy -= 1;
  if (input.keys.has('s') || input.keys.has('arrowdown')) dy += 1;
  return { dx, dy };
}
