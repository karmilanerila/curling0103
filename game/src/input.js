// Pointer and keyboard plumbing. The game supplies handlers; this module
// normalises mouse/touch/pen into one pointer stream and tracks held keys.

export function attachInput(canvas, handlers) {
  const keys = new Set();
  let pointerDown = false;

  const pos = (e) => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  canvas.addEventListener('pointermove', (e) => {
    handlers.onMove(pos(e), pointerDown);
  });
  canvas.addEventListener('pointerdown', (e) => {
    pointerDown = true;
    canvas.setPointerCapture(e.pointerId);
    handlers.onDown(pos(e));
  });
  const release = (e) => {
    if (!pointerDown) return;
    pointerDown = false;
    handlers.onUp(pos(e));
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    handlers.onWheel(e.deltaY);
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    if (!e.repeat) handlers.onKey(e.code, true);
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    handlers.onKey(e.code, false);
  });
  window.addEventListener('blur', () => keys.clear());

  return {
    held: (code) => keys.has(code),
    get pointerDown() { return pointerDown; },
  };
}
