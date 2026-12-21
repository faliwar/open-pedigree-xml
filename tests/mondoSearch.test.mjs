import test from 'node:test';
import assert from 'node:assert/strict';
import { addMondoSearch } from '../src/script/view/mondoSearch.js';

class Control extends EventTarget {
  children = [];
  attrs = {};
  value = '';
  classList = { toggle() {} };
  append(...children) { this.children.push(...children); }
  replaceChildren() { this.children = []; }
  setAttribute(key, value) { this.attrs[key] = value; }
  removeAttribute(key) { delete this.attrs[key]; }
  getBoundingClientRect() { return { bottom: 0 }; }
  focus() {}
  select() {}
  scrollIntoView() {}
  press(key) { this.dispatchEvent(Object.assign(new Event('keydown'), { key })); }
  typeText(text) { this.value = text; this.dispatchEvent(new Event('input')); }
}

function setup(t) {
  const previous = globalThis.document;
  globalThis.document = { createElement: () => new Control(), documentElement: { getAttribute: () => 'en' } };
  t.after(() => { globalThis.document = previous; });
  const picker = new Control();
  const linked = [];
  const dispose = addMondoSearch(picker, {
    name: 'Migraine', isUsed: id => id === 'MONDO:0001234',
    link: (id, label) => { linked.push([id, label]); }, close() {}
  });
  t.after(dispose);
  const [heading, row, list, status] = picker.children;
  return { reuse: heading.children[1], input: row.children[0], button: row.children[1], list, status, linked, dispose };
}

test('legend search ranks exact synonyms, filters occupied codes and waits for explicit linking', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(new URL(url).searchParams.get('q'));
    return Response.json({ response: { docs: [
      { obo_id: 'MONDO:0001234', label: 'Already linked' },
      { obo_id: 'MONDO:0043219', label: 'Migraine with brainstem aura' },
      { obo_id: 'MONDO:0005277', label: 'Migraine disorder', synonym: ['Migraine'] },
      { obo_id: 'HP:0002076', label: 'Wrong ontology' }
    ] } });
  });
  const { reuse, input, button, list, status, linked } = setup(t);
  assert.deepEqual(requests, []);
  reuse.dispatchEvent(new Event('click'));
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.deepEqual(requests, ['Migraine', 'Migraine']);
  assert.equal(list.children.length, 2);
  assert.equal(button.disabled, true);
  input.press('ArrowDown');
  input.press('Enter');
  assert.equal(input.value, 'Migraine disorder');
  assert.equal(status.textContent, 'MONDO:0005277');
  assert.deepEqual(linked, []);
  button.dispatchEvent(new Event('click'));
  assert.deepEqual(linked, [['MONDO:0005277', 'Migraine disorder']]);
  input.typeText('M');
  assert.equal(button.disabled, true);
  input.press('Enter');
  assert.equal(linked.length, 1);
});

test('pasting a code cancels a stale search and works without a lookup', async t => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const signals = [];
  t.mock.method(globalThis, 'fetch', async (_, { signal }) => {
    signals.push(signal);
    await pending;
    return Response.json({ response: { docs: [{ obo_id: 'MONDO:0005277', label: 'Old result' }] } });
  });
  const { input, linked, list } = setup(t);
  input.typeText('old');
  await new Promise(resolve => setTimeout(resolve, 100));
  input.typeText('mondo:0009878');
  assert.equal(signals.length, 1);
  assert.equal(signals[0].aborted, true);
  finish();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(list.hidden, true);
  input.press('Enter');
  assert.deepEqual(linked, [['MONDO:0009878', null]]);
});
