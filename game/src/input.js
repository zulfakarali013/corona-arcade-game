// Keyboard and mouse state for the keeper: held keys and mouse as a held snapshot the world
// reads each step, plus a queue of one-shot presses (Enter, R, P, digits...) the screen flow
// consumes. Game keys never scroll or tab the page away while the canvas is in play.

const GAME_KEYS = new Set([
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space',
  'KeyA', 'KeyD', 'KeyW', 'KeyS', 'ShiftLeft', 'ShiftRight',
]);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = new Set();
    this.presses = [];
    this.mouse = { x: 0, y: 0, down: false, inside: false };
    this.anyGesture = false; // the first key or click: audio may start, the title may fall

    addEventListener('keydown', (event) => {
      if (GAME_KEYS.has(event.code)) event.preventDefault();
      if (!event.repeat) {
        this.presses.push(event.code);
        this.anyGesture = true;
      }
      this.held.add(event.code);
    });
    addEventListener('keyup', (event) => this.held.delete(event.code));
    addEventListener('blur', () => this.held.clear());

    canvas.addEventListener('pointermove', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = ((event.clientX - rect.left) / rect.width) * canvas.width;
      this.mouse.y = ((event.clientY - rect.top) / rect.height) * canvas.height;
      this.mouse.inside = true;
    });
    canvas.addEventListener('pointerdown', (event) => {
      this.mouse.down = true;
      this.anyGesture = true;
      this.presses.push('PointerDown');
    });
    addEventListener('pointerup', () => {
      this.mouse.down = false;
    });
    canvas.addEventListener('pointerleave', () => {
      this.mouse.inside = false;
    });
  }

  /** -1, 0 or 1: the keeper's turning from the keys. */
  get move() {
    const left = this.held.has('ArrowLeft') || this.held.has('KeyA') ? 1 : 0;
    const right = this.held.has('ArrowRight') || this.held.has('KeyD') ? 1 : 0;
    return right - left;
  }

  get firing() {
    return this.held.has('Space') || this.mouse.down;
  }

  get dashing() {
    return this.held.has('ShiftLeft') || this.held.has('ShiftRight');
  }

  /** Take every one-shot press since the last call (event codes, 'PointerDown' for a click). */
  takePresses() {
    const out = this.presses;
    this.presses = [];
    return out;
  }
}
