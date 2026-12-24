// Keyboard and mouse input, translated into vale-space movement.
// Screen-up in isometric view is the (-1, -1) diagonal of the world, so
// WASD is rotated 45 degrees to match what the player sees.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: 0, y: 0, down: false, clicked: false };
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if (!this.keys.has(key)) this.pressed.add(key);
      this.keys.add(key);
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
    });
    canvas.addEventListener('mousedown', (e) => {
      this.mouse.down = true;
      this.mouse.clicked = true;
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
    });
    window.addEventListener('mouseup', () => { this.mouse.down = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  justPressed(...names) {
    return names.some((n) => this.pressed.has(n));
  }

  // Movement intent in world axes, already rotated for the isometric camera.
  moveVector() {
    let sx = 0, sy = 0;
    if (this.down('w', 'arrowup')) sy -= 1;
    if (this.down('s', 'arrowdown')) sy += 1;
    if (this.down('a', 'arrowleft')) sx -= 1;
    if (this.down('d', 'arrowright')) sx += 1;
    if (sx === 0 && sy === 0) return { x: 0, y: 0, active: false };
    // Screen (sx, sy) -> world: right is (+1, -1), down is (+1, +1).
    const wx = (sx + sy) * Math.SQRT1_2;
    const wy = (sy - sx) * Math.SQRT1_2;
    const len = Math.hypot(wx, wy) || 1;
    return { x: wx / len, y: wy / len, active: true, screenX: sx, screenY: sy };
  }

  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
  }
}
