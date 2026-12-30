import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.Class = { create(methods) {
  function C(...args) { this.initialize(...args); }
  C.prototype = methods;
  return C;
} };
globalThis.document = {
  documentElement: { getAttribute: () => 'en' },
  createElement: () => ({ innerHTML: 'https://example.org/opx' }),
  observe() {}, fire() {}
};
window.location = { href: 'https://example.org/opx' };
const { default: Engine } = await import('../src/script/saveLoadEngine.js');

function fixture(save) {
  const requests = [];
  globalThis.Ajax = { Request: function(url, options) { requests.push({ url, ...options }); } };
  const background = { parentNode: {
    removeChild() { background.detached = true; },
    insertBefore() { background.detached = false; }
  } };
  const canvas = {
    getElementsByClassName: () => [background],
    down: () => ({ getBBox: () => ({x: 0, y: 0, width: 1, height: 1}) }),
    innerHTML: '<svg></svg>'
  };
  globalThis.$ = () => canvas;
  const engine = new Engine({save});
  const state = { revision: 1 };
  engine.serialize = () => JSON.stringify(state);
  return {engine, requests, state, canvas, background};
}

test('Close without autosave does not start a write, but waits for a pending one', async () => {
  const {engine, requests} = fixture();
  assert.equal(await engine.canClose('/save', false), true);
  assert.equal(requests.length, 0);
  engine.save('/save');
  const closing = engine.canClose('/save', false);
  assert.equal(requests.length, 1);
  requests[0].onComplete({status: 500});
  assert.equal(await closing, false);
});

test('Close requires an acknowledged write and allows a retry after failure', async () => {
  const {engine, requests} = fixture();
  assert.equal(await engine.canClose('', true), false);
  assert.equal(requests.length, 0);
  for (const status of [0, 403, 500, 204]) {
    const closing = engine.canClose('/save', true);
    const request = requests.at(-1);
    assert.equal(request.url, '/save');
    assert.equal(request.method, 'POST');
    request.onComplete({status});
    assert.equal(await closing, status === 204);
  }
  const closing = engine.canClose('/save', true);
  requests.at(-1).onException();
  assert.equal(await closing, false);
});

test('Close waits for the latest autosave and does not send parallel requests', async () => {
  const {engine, requests, state} = fixture();
  engine.save('/save');
  const closing = engine.canClose('/save', true);
  for (const revision of [2, 3]) {
    state.revision = revision;
    engine.save('/save');
  }
  assert.equal(requests.length, 1);
  requests[0].onComplete({status: 200});
  await Promise.resolve();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].parameters['property#data'], JSON.stringify(state));
  requests[1].onComplete({status: 500});
  assert.equal(await closing, false);
});

test('A successful write of an outdated snapshot cannot close the editor', async () => {
  const {engine, requests, state} = fixture();
  const closing = engine.canClose('/save', true);
  state.revision++;
  requests[0].onComplete({status: 200});
  assert.equal(await closing, false);
});

test('Custom backends must confirm success explicitly before Close can navigate', async () => {
  for (const [save, allowed] of [
    [args => args.onSuccess(), true],
    [args => args.onFailure(), false],
    [args => args.setSaveInProgress(false), false],
    [async () => true, true],
    [async () => false, false],
    [async () => undefined, false],
    [async () => { throw Error('offline'); }, false],
    [() => { throw Error('offline'); }, false]
  ]) {
    assert.equal(await fixture(save).engine.canClose('', true), allowed);
  }
});

test('Failed SVG capture leaves the canvas intact and the editor open', async () => {
  const {engine, canvas, background, requests} = fixture();
  canvas.down = () => { throw Error('unavailable'); };
  assert.equal(await engine.canClose('/save', true), false);
  assert.equal(background.detached, false);
  assert.equal(requests.length, 0);
});
