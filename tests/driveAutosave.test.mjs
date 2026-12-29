import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.Class = { create(methods) {
  function C(...args) { this.initialize?.(...args); }
  C.prototype = methods;
  return C;
} };
globalThis.document = {documentElement:{getAttribute:()=> 'en'},observe(){},fire(){}};
const { default: Drive } = await import('../src/script/DriveBackend.js');
const { default: Selector } = await import('../src/script/view/driveFileSelector.js');
const { default: Export } = await import('../src/script/model/export.js');
const { default: Engine } = await import('../src/script/saveLoadEngine.js');

function fixture(t) {
  const events = {}, alerts = [], loads = [], writes = [], exports = [];
  let title = 'first';
  globalThis.alert = message => alerts.push(message);
  globalThis.confirm = () => true;
  globalThis.prompt = () => 'new.xml';
  globalThis.document.observe = (name, fn) => { events[name] = fn; };
  globalThis.document.fire = name => {
    if (name === 'pedigree:exported') exports.push(name);
    events[name]?.();
  };
  globalThis.window.addEventListener = document.observe;
  const states = [{}];
  let index = 0;
  const graph = {
    fromImport(xml) {
      if (xml === 'bad') throw Error('Invalid XML');
      title = xml;
      return {};
    },
    toJSON: () => '{}'
  };
  const stack = {
    addState() { states.push({}); index++; document.fire('pedigree:changed'); },
    getStates: () => states, getCurrentIndex: () => index
  };
  const engine = new Engine({});
  globalThis.editor = {
    getGraph: () => graph, getActionStack: () => stack, getSaveLoadEngine: () => engine,
    getView: () => ({ applyChanges() {} }),
    getWorkspace: () => ({centerAroundNode(){},revealCanvas(){}})
  };
  // Keep XML parsing in the browser smoke test. These tests isolate Drive callback ordering.
  globalThis.DOMParser = class {
    parseFromString(xml) {
      return {querySelector: () => xml === 'invalid', documentElement: {nodeName:'tree',querySelector:()=>!!xml}};
    }
  };
  t.mock.method(Drive, 'loadFile', (id, ok, fail) => loads.push({id,ok,fail}));
  t.mock.method(Drive, 'saveFile', (id, name, xml, ok, fail) => writes.push({id,xml,ok,fail}));
  t.mock.method(Drive, 'createFile', (name, xml, ok, fail) => writes.push({id:null,xml,ok,fail}));
  t.mock.method(Export, 'exportAsInvitae', () => title);
  const drive = new Selector();
  const open = (id, content) => {
    drive.openFile(id,id+'.xml');
    loads.at(-1).ok(content);
  };
  const change = async value => {
    document.fire('pedigree:changed');
    title = value; // Undo/redo notify before replacing the graph.
    await Promise.resolve();
  };
  const leaving = () => {
    let warned = false;
    events.beforeunload({preventDefault(){ warned = true; }});
    return warned;
  };
  return {drive,alerts,loads,writes,exports,open,change,leaving,undoImport:()=>{index=0;}};
}

test('Drive never attaches an empty or rejected import for autosave', async t => {
  const f = fixture(t);
  for (const xml of [null, undefined, '  ', 'bad']) {
    f.open('broken',xml);
    assert.equal(f.drive.getCurrentFileId(),null);
    await f.change('unrelated');
  }
  assert.equal(f.writes.length,0);
  assert.equal(f.alerts.length,4);
});

test('cancelled and out-of-order Drive reads cannot replace a newer selection', async t => {
  const f = fixture(t);
  f.drive.openFile('cancel','cancel.xml');
  f.drive.hide();
  f.loads[0].ok('unwanted');
  assert.equal(f.drive.getCurrentFileId(),null);
  f.drive.openFile('old','old.xml');
  f.open('new','wanted');
  f.loads[1].ok('old');
  await Promise.resolve();
  assert.equal(f.drive.getCurrentFileId(),'new');
  assert.equal(f.writes.length,0);
  await f.change('edited');
  assert.equal(f.writes[0].id,'new');
});

test('Drive serializes writes, retains the last edit and flags failed saves until retry', async t => {
  const f = fixture(t);
  f.open('A','initial');
  await f.change('one');
  await f.change('two');
  await f.change('three');
  assert.deepEqual(f.writes.map(w=>w.xml),['one']);
  assert.ok(f.leaving());
  f.writes[0].ok();
  assert.deepEqual(f.writes.map(w=>w.xml),['one','three']);
  assert.equal(f.exports.length,0);
  f.writes[1].fail('offline');
  assert.match(f.alerts.at(-1),/Drive.*XML/);
  assert.ok(f.leaving());
  f.drive.saveCurrentPedigree();
  f.writes[2].ok();
  assert.equal(f.exports.length,1);
  assert.equal(f.leaving(),false);
});

test('invalid XML cannot overwrite Drive or be marked saved by a previous callback', async t => {
  const f = fixture(t);
  f.open('A','initial');
  await f.change('one');
  await f.change('invalid');
  f.writes[0].ok();
  assert.equal(f.writes.length,1);
  assert.equal(f.exports.length,0);
  assert.ok(f.leaving());
  assert.match(f.alerts.at(-1),/XML/);
});

test('undo across the Drive import boundary disconnects the file', async t => {
  const f = fixture(t);
  f.open('A','initial');
  f.undoImport();
  await f.change('other pedigree');
  assert.equal(f.drive.getCurrentFileId(),null);
  assert.equal(f.writes.length,0);
});

test('edits during creation use the new Drive ID and a stale callback cannot reattach it', async t => {
  const f = fixture(t);
  f.drive.saveCurrentPedigree();
  await f.change('newer');
  f.writes[0].ok({id:'created',name:'new.xml'});
  assert.equal(f.writes[1].id,'created');
  assert.equal(f.writes[1].xml,'newer');
  f.drive.clearCurrentFile();
  f.writes[1].ok();
  assert.equal(f.drive.getCurrentFileId(),null);
  assert.equal(f.exports.length,0);
});

test('loading another Drive pedigree waits for writes and a failed save requires confirmation', async t => {
  const f = fixture(t);
  f.open('A','initial');
  await f.change('edited');
  f.drive.openFile('B','B.xml');
  assert.equal(f.loads.length,1);
  f.writes[0].fail('offline');
  globalThis.confirm = () => false;
  f.drive.openFile('B','B.xml');
  assert.equal(f.loads.length,1);
  assert.equal(f.drive.getCurrentFileId(),'A');
});

test('Drive distinguishes an explicit negative acknowledgement from a legacy void response', () => {
  let reply;
  globalThis.google = {script:{run:{
    withSuccessHandler(fn) { reply = fn; return this; },
    withFailureHandler() { return this; },
    saveXmlFile() {}
  }}};
  try {
    for (const result of [false, {success:false}, true, undefined, null]) {
      let saved;
      Drive.saveFile('A','A.xml','data',()=>{saved=true;},()=>{saved=false;});
      reply(result);
      assert.equal(saved,result !== false && result?.success !== false);
    }
  } finally {
    delete globalThis.google;
  }
});
