import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

// Evaluate the view's orchestration without a DOM or Raphael. Its installed
// browser bundle is exercised separately for the actual line geometry.
const viewSource = readFileSync(new URL('../src/script/view.js', import.meta.url), 'utf8')
  .replace(/^import .*;$/gm, '')
  .replace(/^export default View;$/m, '');


function runVisibilityRedraw(branchOnlyRelayout, initiallyHidden, hidden) {
  const events = [];
  const makeNode = (id, drawnHidden) => ({
    _drawnHidden: drawnHidden, getGraphics: () => null,
    setPos: () => events.push('move ' + id)
  });
  const graph = {
    getPosition: () => ({ x: 0, y: 0 }),
    isValidID: id => id >= 0 && id <= 3,
    isPerson: id => Number(id) < 2,
    isRelationship: id => Number(id) >= 2,
    isHiddenBranch: id => hidden.includes(Number(id))
  };
  const nodeMap = Object.fromEntries([0, 1, 2, 3].map(id => [id, makeNode(id, initiallyHidden.includes(id))]));
  const editor = {
    getGraph: () => graph, getView: () => view,
    convertGraphCoordToCanvasCoord: (x, y) => ({ x, y })
  };
  const View = runInNewContext(viewSource + '\nView;', {
    Class: { create: methods => function View() { return Object.create(methods); } },
    AbstractHoverbox: {},
    Timer: function () { this.printSinceLast = () => {}; },
    console: { error: (...args) => { throw new Error(args.join(' ')); } },
    editor
  });
  const view = new View();
  Object.assign(view, {
    _nodeMap: nodeMap,
    _lineSet: { removeAllLinesAffectedByOwnerMovement: () => [] },
    unmarkAll() {},
    addNode(id) {
      events.push('replace ' + id);
      nodeMap[id] = makeNode(id, graph.isHiddenBranch(id));
    },
    scheduleLabelSpacing() {}
  });
  view.applyChanges({ moved: [0, 1, 2, 3] }, false, branchOnlyRelayout);
  return events;
}

test('a branch-only relayout updates visibility before the single relationship movement pass', () => {
  const expected = ['move 0', 'move 1', 'replace 1', 'replace 3', 'move 2', 'move 3'];
  assert.deepEqual(runVisibilityRedraw(true, [], [1, 3]), expected, 'collapse');
  assert.deepEqual(runVisibilityRedraw(true, [1, 3], []), expected, 'expand');
});

test('branch-only relayout still moves relationships when visibility does not change', () => {
  assert.deepEqual(runVisibilityRedraw(true, [], []), ['move 0', 'move 1', 'move 2', 'move 3']);
});

test('ordinary edits still sync visibility after their normal movement pass', () => {
  assert.deepEqual(runVisibilityRedraw(false, [], [1, 3]), [
    'move 0', 'move 1', 'move 2', 'move 3', 'replace 1', 'replace 3', 'move 2', 'move 3'
  ]);
});
