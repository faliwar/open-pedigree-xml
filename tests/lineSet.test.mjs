import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.Class = {
  create(methods) {
    const constructor = function () { this.initialize(); };
    constructor.prototype = methods;
    return constructor;
  }
};

const { default: LineSet } = await import('../src/script/view/lineSet.js');

test('layout crossing count ignores duplicate segments, shared owners and touching endpoints', () => {
  const lines = new LineSet();
  lines.addLine(1, 0, 5, 10, 5);
  lines.addLine(1, 0, 5, 10, 5);
  lines.addLine(1, 3, 0, 3, 10);
  lines.addLine(2, 7, 0, 7, 10);
  lines.addLine(3, 10, 5, 10, 10);
  assert.equal(lines.countCrossings(), 1);
});
