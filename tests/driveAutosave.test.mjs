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

test('Apps Script edits during creation use the new Drive ID and a stale callback cannot reattach it', async t => {
  const f = fixture(t);
  t.mock.method(Drive, 'isAppScriptEnvironment', () => true);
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

test('cancelled Save As cannot attach its copy to a different family or mark that family saved', async t => {
  const f = fixture(t);
  f.open('A', 'first family');
  f.drive._createNewAndAttach('copy.xml', '', assert.fail, assert.fail);
  assert.ok(f.leaving());
  f.drive.hide();
  assert.equal(f.leaving(), false);
  f.open('B', 'second family');
  f.writes[0].ok({ id: 'copy' });
  assert.equal(f.drive.getCurrentFileId(), 'B');
  assert.deepEqual(f.exports, []);
  assert.deepEqual(f.alerts, []);
  await f.change('second family edited');
  assert.equal(f.writes[1].id, 'B');
  assert.equal(f.writes[1].xml, 'second family edited');
});

test('only the current Save As can report success or failure, even with out-of-order replies', t => {
  const f = fixture(t);
  f.drive._createNewAndAttach('first.xml', '', assert.fail, assert.fail);
  f.drive._createNewAndAttach('second.xml', '', assert.fail, assert.fail);
  f.drive._createNewAndAttach('third.xml', '');
  f.writes[1].fail('stale error');
  assert.ok(f.leaving());
  f.writes[2].ok({ id: 'third' });
  f.writes[0].ok({ id: 'first' });
  assert.equal(f.drive.getCurrentFileId(), 'third');
  assert.equal(f.exports.length, 1);
  assert.equal(f.alerts.length, 1);
  assert.equal(f.leaving(), false);
});

test('editing during Save As invalidates the old snapshot', async t => {
  const f = fixture(t);
  f.drive._createNewAndAttach('old.xml', '');
  await f.change('new contents');
  f.writes[0].ok({ id: 'old' });
  assert.equal(f.drive.getCurrentFileId(), null);
  assert.equal(f.exports.length, 0);
});

test('Open with keeps the launch account through runtime configuration and checks the cached token', async t => {
  const { drive } = fixture(t);
  const state = Drive.parseDriveStateParam(JSON.stringify({ action: 'open', ids: ['A'], userId: '222' }));
  t.after(() => Drive.clearAccessToken(false));
  Drive.setAccessToken('other-account', 3600, '111');
  let configured = false;
  t.mock.method(Drive, 'isPickerConfigured', () => configured);
  t.mock.method(Drive, 'ensurePickerConfigured', async () => { configured = true; return true; });
  const dialog = t.mock.method(drive, '_showDriveStateOpenDialog', () => {});
  const metadata = t.mock.method(Drive, 'getFileMetadata', () => {});
  drive.handleDriveStateLaunch(state);
  await Promise.resolve();
  assert.deepEqual(dialog.mock.calls[0].arguments, ['A', '222']);
  assert.equal(metadata.mock.callCount(), 0);

  Drive.setAccessToken('same-account', 3600, '222');
  drive.handleDriveStateLaunch(state);
  assert.equal(metadata.mock.calls[0].arguments[3].loginHint, '222');
  drive.handleDriveStateLaunch({ action: 'open', fileId: 'B' });
  assert.equal(metadata.mock.callCount(), 2);
  assert.equal(dialog.mock.callCount(), 1);
});

test('Open with ignores metadata after cancellation, another selection or a graph change', async t => {
  const f = fixture(t);
  const metadata = [];
  t.mock.method(Drive, 'getFileMetadata', (id, ok, fail) => metadata.push({ok, fail}));
  f.drive._openDriveFileById('A', assert.fail);
  f.drive.hide();
  metadata[0].ok({id: 'A', name: 'A.xml'});
  assert.equal(f.loads.length, 0);
  f.drive._openDriveFileById('A', assert.fail);
  await f.change('updated');
  metadata[1].fail('cancelled');
  f.drive._openDriveFileById('A');
  f.drive._openDriveFileById('B');
  metadata[2].ok({id: 'A', name: 'A.json'});
  metadata[3].ok({id: 'B', name: 'B.xml'});
  assert.deepEqual(f.loads.map(load => load.id), ['B']);
  f.loads[0].ok('second family');
  assert.equal(f.drive.getCurrentFileId(), 'B');
  assert.deepEqual(f.alerts, []);
});

test('first Save from Drive New checks runtime configuration on DEV and keeps the launch folder', async t => {
  const f = fixture(t);
  t.mock.method(Drive, 'shouldShowConfigUi', () => true);
  t.mock.method(Drive, 'isPickerConfigured', () => false);
  const config = t.mock.method(Drive, 'ensurePickerConfigured', async () => false);
  const unconfigured = t.mock.method(f.drive, 'showConfigDialog', () => {});
  f.drive.handleDriveStateLaunch({action: 'create', folderId: 'target'});
  f.drive.saveCurrentPedigree();
  await Promise.resolve();
  assert.equal(config.mock.callCount(), 1);
  assert.equal(unconfigured.mock.callCount(), 1);
  assert.equal(f.drive._defaultFolder.id, 'target');
  assert.equal(f.writes.length, 0);
  assert.equal(f.exports.length, 0);
});

test('failed Drive JSON imports never report success or overwrite the current graph', t => {
  const f = fixture(t);
  const graph = editor.getGraph();
  let current = '{"GG":[{"id":0}]}';
  const original = current;
  f.open('existing', 'current family');
  graph.toJSON = () => current;
  graph.fromJSON = data => {
    current = data;
    if (data !== original) throw Error('Invalid graph');
    return {};
  };
  for (const content of ['', '[{"id":0}]', '{"GG":[{}]}']) {
    f.drive._openJsonFromDrive('bad', 'bad.json');
    f.loads.at(-1).ok(content);
    assert.equal(current, original);
    assert.equal(f.drive.getCurrentFileId(), 'existing');
    assert.equal(f.drive._suggestedSaveName, null);
  }
  assert.equal(f.alerts.length, 3);
  assert.ok(f.alerts.every(message => !message.includes('JSON imported')));
  f.drive._openJsonFromDrive('good', 'good.json');
  f.loads.at(-1).ok(original);
  assert.match(f.alerts.at(-1), /JSON imported/);
  assert.equal(f.drive._suggestedSaveName, 'good.xml');
  assert.equal(f.drive.getCurrentFileId(), null);
});

test('Portuguese Drive save and rename notices preserve literal file names', t => {
  const f = fixture(t);
  t.mock.method(document.documentElement, 'getAttribute', () => 'pt-BR');
  t.mock.method(Drive, 'isAppScriptEnvironment', () => true);
  t.mock.method(Drive, 'renameFile', (id, name, ok) => ok());
  const name = 'Positive test $&.xml';
  f.drive.setCurrentFile('id', name);
  f.drive.saveCurrentPedigree();
  f.writes[0].ok();
  assert.equal(f.alerts.at(-1), 'Arquivo "' + name + '" salvo com sucesso!');
  globalThis.prompt = () => 'Consultand.xml';
  f.drive.renameCurrentPedigree();
  assert.equal(f.alerts.at(-1), 'Arquivo renomeado com sucesso para "Consultand.xml"!');
  assert.equal(f.drive.getCurrentFileName(), 'Consultand.xml');
});
