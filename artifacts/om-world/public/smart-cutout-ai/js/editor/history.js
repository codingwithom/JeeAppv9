/* Smart Cutout AI — Undo / Redo Mask History Stack */
export class MaskHistory {
  constructor(limit = 20) {
    this.limit = limit;
    this.stack = [];
    this.index = -1;
  }

  reset(initialMask) {
    this.stack = [new Uint8ClampedArray(initialMask)];
    this.index = 0;
  }

  push(mask) {
    this.stack = this.stack.slice(0, this.index + 1);
    this.stack.push(new Uint8ClampedArray(mask));
    if (this.stack.length > this.limit) this.stack.shift();
    this.index = this.stack.length - 1;
  }

  canUndo() {
    return this.index > 0;
  }

  canRedo() {
    return this.index < this.stack.length - 1;
  }

  undo() {
    if (!this.canUndo()) return null;
    this.index--;
    return new Uint8ClampedArray(this.stack[this.index]);
  }

  redo() {
    if (!this.canRedo()) return null;
    this.index++;
    return new Uint8ClampedArray(this.stack[this.index]);
  }
}
