import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = globalThis.document || { documentElement: { getAttribute: () => 'en' } };

const { default: DriveBackend } = await import('../src/script/DriveBackend.js');
const { translate } = await import('../src/script/i18n.js');

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
    _raw: store
  };
}

function withEnv(t, overrides = {}) {
  const origStorage = globalThis.localStorage;
  const origWindowStorage = globalThis.window?.localStorage;
  const origFetch = globalThis.fetch;
  const origGoogle = globalThis.google;
  const origSaveTextAs = globalThis.window?.saveTextAs;

  const storage = overrides.storage || createMemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
  if (globalThis.window && globalThis.window !== globalThis) {
    Object.defineProperty(globalThis.window, 'localStorage', { value: storage, configurable: true, writable: true });
  }
  if ('fetch' in overrides) globalThis.fetch = overrides.fetch;
  if ('google' in overrides) globalThis.google = overrides.google;
  else delete globalThis.google;
  if ('saveTextAs' in overrides) globalThis.window.saveTextAs = overrides.saveTextAs;
  else delete globalThis.window.saveTextAs;

  DriveBackend.clearPickerConfig();

  t.after(() => {
    DriveBackend.clearPickerConfig();
    if (origStorage === undefined) delete globalThis.localStorage;
    else Object.defineProperty(globalThis, 'localStorage', { value: origStorage, configurable: true, writable: true });
    if (globalThis.window && globalThis.window !== globalThis) {
      if (origWindowStorage === undefined) delete globalThis.window.localStorage;
      else Object.defineProperty(globalThis.window, 'localStorage', { value: origWindowStorage, configurable: true, writable: true });
    }
    if (origFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = origFetch;
    if (origGoogle === undefined) delete globalThis.google;
    else globalThis.google = origGoogle;
    if (origSaveTextAs === undefined) delete globalThis.window.saveTextAs;
    else globalThis.window.saveTextAs = origSaveTextAs;
  });

  return { storage };
}

const requestedScopes = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.install';

test('Drive requests only file and menu access and accepts file access alone', async t => {
  let grant = DriveBackend.DRIVE_INSTALL_SCOPE;
  const requests = [];
  withEnv(t, {
    google: { accounts: { oauth2: {
      initTokenClient(cfg) {
        assert.equal(cfg.scope, requestedScopes);
        return { requestAccessToken() {
          cfg.callback({ scope: grant, access_token: 'test-token', expires_in: 3600 });
        } };
      }
    } } },
    fetch: async (url, init) => {
      requests.push(init.headers.Authorization);
      return Response.json({ id: 'A', name: 'A.xml' });
    }
  });
  DriveBackend.setPickerConfig({ clientId: '123-test', apiKey: 'test' });
  const metadata = () => new Promise((resolve, reject) =>
    DriveBackend.getFileMetadata('A', resolve, (message, code) => reject({ message, code }))
  );
  await assert.rejects(metadata(), { code: 'DRIVE_FILE_PERMISSION_REQUIRED' });
  assert.equal(DriveBackend.hasValidAccessToken(), false);
  assert.deepEqual(requests, []);
  grant = DriveBackend.DRIVE_FILE_SCOPE;
  assert.equal((await metadata()).id, 'A');
  DriveBackend.clearAccessToken(false);
  grant = requestedScopes;
  assert.equal((await metadata()).id, 'A');
  assert.deepEqual(requests, ['Bearer test-token', 'Bearer test-token']);
});

test('localStorage picker configuration normalizes fields, strips client_secret, and derives appId', t => {
  const { storage } = withEnv(t);

  assert.equal(DriveBackend.isPickerConfigured(), false);
  assert.equal(DriveBackend.isPickerMode(), false);
  assert.deepEqual(DriveBackend.getPickerConfig(), { clientId: '', apiKey: '', appId: '' });

  DriveBackend.setPickerConfig({
    clientId: '  123456789012-abc.apps.googleusercontent.com  ',
    apiKey: '  AIzaFakeTestKey  ',
    appId: '',
    client_secret: 'SHOULD_NEVER_BE_STORED'
  });

  assert.equal(DriveBackend.isPickerConfigured(), true);
  assert.equal(DriveBackend.isPickerMode(), true);

  const savedRaw = storage.getItem(DriveBackend.PICKER_CONFIG_STORAGE_KEY);
  assert.ok(savedRaw && !savedRaw.includes('client_secret') && !savedRaw.includes('SHOULD_NEVER_BE_STORED'));

  const cfg = DriveBackend.getPickerConfig();
  assert.deepEqual(cfg, {
    clientId: '123456789012-abc.apps.googleusercontent.com',
    apiKey: 'AIzaFakeTestKey',
    appId: ''
  });
  assert.equal(DriveBackend.resolveAppId(cfg), '123456789012');

  DriveBackend.setPickerConfig({
    clientId: '123456789012-abc.apps.googleusercontent.com',
    apiKey: 'AIzaFakeTestKey',
    appId: '999888777'
  });
  assert.equal(DriveBackend.resolveAppId(), '999888777');

  DriveBackend.clearPickerConfig();
  assert.equal(DriveBackend.isPickerConfigured(), false);
  assert.equal(storage.getItem(DriveBackend.PICKER_CONFIG_STORAGE_KEY), null);
});

test('Drive REST API v3 request builders include supportsAllDrives=true and valid multipart payloads', () => {
  const listUrl = DriveBackend.buildListFilesRequest();
  assert.match(listUrl, /^https:\/\/www\.googleapis\.com\/drive\/v3\/files\?/);
  assert.match(listUrl, /supportsAllDrives=true/);
  assert.match(listUrl, /includeItemsFromAllDrives=true/);

  const loadUrl = DriveBackend.buildLoadFileRequest('abc/123');
  assert.equal(loadUrl, 'https://www.googleapis.com/drive/v3/files/abc%2F123?alt=media&supportsAllDrives=true');

  const saveReq = DriveBackend.buildSaveFileRequest('file-42', 'family.xml', '<tree/>', 'TESTBOUNDARY');
  assert.equal(saveReq.method, 'PATCH');
  assert.match(saveReq.url, /^https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files\/file-42\?/);
  assert.match(saveReq.url, /uploadType=multipart/);
  assert.match(saveReq.url, /supportsAllDrives=true/);
  assert.equal(saveReq.headers['Content-Type'], 'multipart/related; boundary=TESTBOUNDARY');
  assert.match(saveReq.body, /"name":"family\.xml"/);
  assert.match(saveReq.body, /<tree\/>/);

  const createReq = DriveBackend.buildCreateFileRequest('new.xml', '<tree><indi/></tree>', { folderId: 'shared-folder-1' }, 'B2');
  assert.equal(createReq.method, 'POST');
  assert.match(createReq.url, /^https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files\?/);
  assert.match(createReq.url, /uploadType=multipart/);
  assert.match(createReq.url, /supportsAllDrives=true/);
  assert.match(createReq.body, /"parents":\["shared-folder-1"\]/);
  assert.match(createReq.body, /<tree><indi\/><\/tree>/);

  const createRootReq = DriveBackend.buildCreateFileRequest('root.xml', '<tree/>', {}, 'B3');
  assert.ok(!createRootReq.body.includes('"parents"'));

  const renameReq = DriveBackend.buildRenameFileRequest('file-42', 'renamed.xml');
  assert.equal(renameReq.method, 'PATCH');
  assert.match(renameReq.url, /^https:\/\/www\.googleapis\.com\/drive\/v3\/files\/file-42\?supportsAllDrives=true/);
  assert.deepEqual(JSON.parse(renameReq.body), { name: 'renamed.xml' });
});

test('Picker mode executes list, load, save, create, and rename via mocked fetch with Bearer token', async t => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    if (url.includes('alt=media')) {
      return new Response('<tree><indi id="1"/></tree>', { status: 200 });
    }
    if (url.includes('/upload/drive/v3/files?') && init.method === 'POST') {
      return new Response(JSON.stringify({ id: 'created-99', name: 'new.xml' }), { status: 200 });
    }
    if (url.includes('/upload/drive/v3/files/file-1') && init.method === 'PATCH') {
      return new Response(JSON.stringify({ id: 'file-1', name: 'family.xml' }), { status: 200 });
    }
    if (url.includes('/drive/v3/files/file-1') && init.method === 'PATCH') {
      return new Response(JSON.stringify({ id: 'file-1', name: 'renamed.xml' }), { status: 200 });
    }
    return new Response(JSON.stringify({
      files: [{ id: 'file-1', name: 'family.xml', modifiedTime: '2026-12-01T10:00:00Z', mimeType: 'application/xml' }]
    }), { status: 200 });
  };

  withEnv(t, { fetch: fakeFetch });
  DriveBackend.setPickerConfig({ clientId: '123456-test.apps.googleusercontent.com', apiKey: 'AIzaTest' });
  DriveBackend.setAccessToken('tok-abc', 3600);

  const listed = await new Promise((resolve, reject) => DriveBackend.listXmlFiles(resolve, reject));
  assert.deepEqual(listed, [{ id: 'file-1', name: 'family.xml', lastUpdated: '2026-12-01T10:00:00Z', mimeType: 'application/xml' }]);

  const loaded = await new Promise((resolve, reject) => DriveBackend.loadFile('file-1', resolve, reject));
  assert.equal(loaded, '<tree><indi id="1"/></tree>');

  await new Promise((resolve, reject) => DriveBackend.saveFile('file-1', 'family.xml', '<tree/>', resolve, reject));

  const created = await new Promise((resolve, reject) =>
    DriveBackend.createFile('new.xml', '<tree/>', resolve, reject, { folderId: 'folder-7' })
  );
  assert.deepEqual(created, { id: 'created-99', name: 'new.xml' });

  await new Promise((resolve, reject) => DriveBackend.renameFile('file-1', 'renamed.xml', resolve, reject));

  assert.equal(calls.length, 5);
  for (const call of calls) {
    assert.equal(call.init.headers.Authorization, 'Bearer tok-abc');
    assert.match(call.url, /supportsAllDrives=true/);
  }
});

test('interactive 401 refreshes token once and retries; non-interactive expired token returns AUTH_EXPIRED', async t => {
  let tokenRequests = 0;
  let fetchCount = 0;
  const fakeGoogle = {
    accounts: {
      oauth2: {
        initTokenClient(cfg) {
          assert.equal(cfg.scope, requestedScopes);
          return {
            requestAccessToken() {
              tokenRequests++;
              cfg.callback({ access_token: 'fresh-tok-' + tokenRequests, expires_in: 3600 });
            }
          };
        }
      }
    }
  };
  const fakeFetch = async (url, init) => {
    fetchCount++;
    if (init.headers.Authorization === 'Bearer stale-tok') {
      return new Response(JSON.stringify({ error: { message: 'Invalid Credentials' } }), { status: 401 });
    }
    return new Response(JSON.stringify({ id: 'file-1', name: 'ok.xml' }), { status: 200 });
  };

  withEnv(t, { fetch: fakeFetch, google: fakeGoogle });
  DriveBackend.setPickerConfig({ clientId: '123456-test.apps.googleusercontent.com', apiKey: 'AIzaTest' });
  DriveBackend.setAccessToken('stale-tok', 3600);

  await new Promise((resolve, reject) =>
    DriveBackend.saveFile('file-1', 'ok.xml', '<tree/>', resolve, reject, { interactive: true })
  );
  assert.equal(tokenRequests, 1);
  assert.equal(fetchCount, 2);

  // Now simulate token expiration during background autosave (interactive: false).
  DriveBackend.clearAccessToken(false);
  const failed = await new Promise(resolve =>
    DriveBackend.saveFile('file-1', 'ok.xml', '<tree/>', () => resolve(null), (msg, code) => resolve({ msg, code }), { interactive: false })
  );
  assert.equal(failed.code, 'AUTH_EXPIRED');
  assert.match(failed.msg, /expired/i);
  assert.equal(tokenRequests, 1); // no popup attempted
});

test('Open with uses the Drive account for metadata, download and 401 renewal, then forgets it on sign-out', async t => {
  const hints = [], headers = [];
  const userId = '123456789012345678901';
  const { storage } = withEnv(t, {
    google: { accounts: { oauth2: {
      initTokenClient(cfg) {
        assert.equal(cfg.scope, requestedScopes);
        return { requestAccessToken() {
          hints.push(cfg.login_hint);
          cfg.callback({ access_token: 'token-' + hints.length, expires_in: 3600 });
        } };
      }
    } } },
    fetch: async (url, init) => {
      headers.push(init.headers.Authorization);
      if (!url.includes('alt=media')) return Response.json({ id: 'file-1', name: 'family.xml' });
      if (headers.length === 2) return new Response('', { status: 401 });
      return new Response('<tree/>');
    }
  });
  DriveBackend.setPickerConfig({ clientId: '123-test', apiKey: 'test' });
  DriveBackend.setAccessToken('unidentified', 3600);
  await new Promise((resolve, reject) =>
    DriveBackend.getFileMetadata('file-1', resolve, reject, { loginHint: userId })
  );
  const xml = await new Promise((resolve, reject) =>
    DriveBackend.loadFile('file-1', resolve, reject)
  );
  assert.equal(xml, '<tree/>');
  assert.deepEqual(headers, ['Bearer token-1', 'Bearer token-1', 'Bearer token-2']);
  assert.equal(await DriveBackend.requestAccessToken({ loginHint: userId }), 'token-2');
  assert.equal(await DriveBackend.requestAccessToken({ loginHint: '456' }), 'token-3');
  DriveBackend.clearAccessToken(true);
  assert.equal(await DriveBackend.requestAccessToken(), 'token-4');
  assert.deepEqual(hints, [userId, userId, '456', undefined]);
  assert.ok(!JSON.stringify([...storage._raw]).includes(userId));
});

test('a cancelled Google popup cannot supply a token to a later account request', async t => {
  const popups = [];
  withEnv(t, { google: { accounts: { oauth2: {
    initTokenClient(cfg) { return { requestAccessToken() { popups.push(cfg); } }; }
  } } } });
  DriveBackend.setPickerConfig({ clientId: '123-test', apiKey: 'test' });
  const first = DriveBackend.requestAccessToken({ loginHint: '111' });
  const second = DriveBackend.requestAccessToken({ loginHint: '222' });
  await assert.rejects(first, { code: 'AUTH_CANCELLED' });
  popups[0].callback({ access_token: 'stale', expires_in: 3600 });
  assert.equal(DriveBackend.hasValidAccessToken(), false);
  popups[1].callback({ access_token: 'current', expires_in: 3600 });
  assert.equal(await second, 'current');
});

test('pickXmlFile and pickFolder configure Shared Drives and handle PICKED and CANCEL', async t => {
  const views = [];
  const builderCalls = [];
  let pendingCallback = null;
  let nextAction = 'PICKED';
  let nextDoc = { id: 'picked-1', name: 'Case_01.xml', mimeType: 'application/xml', driveId: 'drive-team' };

  class FakeDocsView {
    constructor(viewId) {
      this.viewId = viewId;
      this.opts = {};
      views.push(this);
    }
    setIncludeFolders(v) { this.opts.includeFolders = v; return this; }
    setEnableDrives(v) { this.opts.enableDrives = v; return this; }
    setSelectFolderEnabled(v) { this.opts.selectFolderEnabled = v; return this; }
    setMimeTypes(v) { this.opts.mimeTypes = v; return this; }
    setMode(v) { this.opts.mode = v; return this; }
    setParent(v) { this.opts.parent = v; return this; }
    setOwnedByMe(v) { this.opts.ownedByMe = v; return this; }
    setLabel(v) { this.opts.label = v; return this; }
  }

  class FakePickerBuilder {
    addView(v) { builderCalls.push(['addView', v.viewId]); return this; }
    enableFeature(f) { builderCalls.push(['enableFeature', f]); return this; }
    setOAuthToken(tok) { builderCalls.push(['setOAuthToken', tok]); return this; }
    setDeveloperKey(k) { builderCalls.push(['setDeveloperKey', k]); return this; }
    setAppId(id) { builderCalls.push(['setAppId', id]); return this; }
    setOrigin(o) { builderCalls.push(['setOrigin', o]); return this; }
    setTitle(title) { builderCalls.push(['setTitle', title]); return this; }
    setCallback(cb) { pendingCallback = cb; return this; }
    build() {
      return {
        setVisible(visible) {
          if (visible && pendingCallback) {
            pendingCallback({
              action: nextAction,
              docs: nextAction === 'PICKED' ? [nextDoc] : []
            });
          }
        }
      };
    }
  }

  const fakeGoogle = {
    accounts: { oauth2: { initTokenClient() { return { requestAccessToken() {} }; } } },
    picker: {
      ViewId: { DOCS: 'DOCS', FOLDERS: 'FOLDERS' },
      DocsViewMode: { LIST: 'LIST' },
      Feature: { SUPPORT_DRIVES: 'SUPPORT_DRIVES' },
      Action: { PICKED: 'PICKED', CANCEL: 'CANCEL' },
      DocsView: FakeDocsView,
      PickerBuilder: FakePickerBuilder
    }
  };

  withEnv(t, { google: fakeGoogle });
  DriveBackend.setPickerConfig({ clientId: '555666777-xyz.apps.googleusercontent.com', apiKey: 'AIzaPickerKey' });
  DriveBackend.setAccessToken('tok-picker', 3600);

  const pickedFile = await DriveBackend.pickXmlFile();
  assert.deepEqual(pickedFile, nextDoc);
  assert.equal(views.length, 3);
  assert.equal(views[0].viewId, 'DOCS');
  assert.equal(views[0].opts.parent, 'root');
  assert.equal(views[0].opts.enableDrives, undefined);
  assert.equal(views[0].opts.includeFolders, true);
  assert.equal(views[0].opts.selectFolderEnabled, false);
  assert.equal(views[0].opts.label, 'My Drive');
  assert.match(views[0].opts.mimeTypes, /text\/xml/);
  assert.match(views[0].opts.mimeTypes, /application\/xml/);
  assert.equal(views[1].viewId, 'DOCS');
  assert.equal(views[1].opts.ownedByMe, false);
  assert.equal(views[1].opts.enableDrives, undefined);
  assert.equal(views[1].opts.label, 'Shared with me');
  assert.equal(views[2].viewId, 'DOCS');
  assert.equal(views[2].opts.enableDrives, true);
  assert.equal(views[2].opts.includeFolders, true);
  assert.equal(views[2].opts.selectFolderEnabled, false);
  assert.equal(views[2].opts.label, 'Shared drives');
  assert.ok(builderCalls.some(([k, v]) => k === 'enableFeature' && v === 'SUPPORT_DRIVES'));
  assert.ok(builderCalls.some(([k, v]) => k === 'setAppId' && v === '555666777'));
  assert.ok(builderCalls.some(([k, v]) => k === 'setDeveloperKey' && v === 'AIzaPickerKey'));

  nextDoc = { id: 'folder-9', name: 'GeneticaEquipe', driveId: 'drive-team' };
  const pickedFolder = await DriveBackend.pickFolder();
  assert.deepEqual(pickedFolder, { id: 'folder-9', name: 'GeneticaEquipe', driveId: 'drive-team' });
  assert.equal(views.length, 6);
  for (const fv of views.slice(3, 6)) {
    assert.equal(fv.viewId, 'FOLDERS');
    assert.equal(fv.opts.selectFolderEnabled, true);
  }
  assert.equal(views[3].opts.parent, 'root');
  assert.equal(views[4].opts.ownedByMe, false);
  assert.equal(views[5].opts.enableDrives, true);

  nextAction = 'CANCEL';
  const cancelled = await DriveBackend.pickXmlFile();
  assert.equal(cancelled, null);
});

test('Apps Script takes precedence over Picker config and unconfigured browser falls back to local download', t => {
  let gasCalled = false;
  const downloads = [];
  const fakeGasGoogle = {
    script: {
      run: {
        withSuccessHandler(fn) { this._ok = fn; return this; },
        withFailureHandler() { return this; },
        saveXmlFile() { gasCalled = true; this._ok(true); }
      }
    }
  };

  withEnv(t, {
    google: fakeGasGoogle,
    saveTextAs: (content, name) => downloads.push({ content, name })
  });
  DriveBackend.setPickerConfig({ clientId: '123-abc.apps.googleusercontent.com', apiKey: 'AIzaTest' });
  assert.equal(DriveBackend.isAppScriptEnvironment(), true);
  assert.equal(DriveBackend.isPickerMode(), false);

  let gasSaved = false;
  DriveBackend.saveFile('A', 'A.xml', '<tree/>', () => { gasSaved = true; }, () => { gasSaved = false; });
  assert.equal(gasCalled, true);
  assert.equal(gasSaved, true);
  assert.equal(downloads.length, 0);

  // Now simulate standalone unconfigured browser.
  delete globalThis.google;
  DriveBackend.clearPickerConfig();
  let localSaved = false;
  DriveBackend.saveFile('A', 'fallback.xml', '<tree/>', () => { localSaved = true; }, () => { localSaved = false; });
  assert.equal(localSaved, true);
  assert.deepEqual(downloads, [{ content: '<tree/>', name: 'fallback.xml' }]);

  let localCreated = null;
  DriveBackend.createFile('created-local.xml', '<tree/>', info => { localCreated = info; }, () => {});
  assert.deepEqual(localCreated, { id: null, name: 'created-local.xml' });
  assert.equal(downloads.length, 2);
});

test('new Google Drive Picker PT-BR translations are idempotent under MutationObserver re-translation', () => {
  const prevDoc = globalThis.document;
  globalThis.document = { documentElement: { getAttribute: () => 'pt-BR' } };
  try {
    for (const [en, pt] of [
      ['Open from Google Drive', 'Abrir do Google Drive'],
      ['Open from Google Drive (Picker)', 'Abrir do Google Drive (Picker)'],
      ['Save to Google Drive', 'Salvar no Google Drive'],
      ['Save current file', 'Salvar arquivo aberto'],
      ['Save as new in Drive', 'Salvar como novo no Drive'],
      ['Rename in Drive', 'Renomear no Drive'],
      ['Configure Google Drive', 'Configurar Google Drive'],
      ['Google Drive configuration', 'Configuração do Google Drive'],
      ['Save settings', 'Salvar configurações'],
      ['Clear credentials', 'Limpar credenciais'],
      ['Choose folder in Drive…', 'Escolher pasta no Drive…'],
      ['My Drive (root)', 'Meu Drive (raiz)'],
      ['My Drive', 'Meu Drive'],
      ['Shared with me', 'Compartilhados comigo'],
      ['Shared drives', 'Drives compartilhados'],
      ['Maintained by ', 'Mantido por '],
      ['Privacy', 'Privacidade'],
      ['Terms', 'Termos'],
      ['Open file from Google Drive', 'Abrir arquivo do Google Drive'],
      ['Continue with Google Drive', 'Continuar com Google Drive'],
      ['Google Drive integration is not enabled on this host.', 'A integração com o Google Drive não está ativada neste endereço.'],
      ['OAuth Client ID', 'Client ID (OAuth)'],
      ['API Key', 'API Key'],
      ['App ID / Project Number (optional)', 'App ID / Nº do Projeto (opcional)'],
      ['Your Google Drive session has expired. Click Save to Google Drive to sign in again and save your changes.',
        'Sua sessão do Google Drive expirou. Clique em Salvar no Google Drive para autenticar novamente e salvar suas alterações.']
    ]) {
      assert.equal(translate(en), pt);
      assert.equal(translate(pt), pt);
    }
  } finally {
    globalThis.document = prevDoc;
  }
});

test('DateTimePicker Date.now override does not break tokens, multipart boundaries, or Google Picker ifls', async t => {
  const origDateNow = Date.now;
  const origDateToday = Date.today;
  const origClearTime = Date.prototype.clearTime;

  class FakeDocsView {
    constructor() {}
    setIncludeFolders() { return this; }
    setEnableDrives() { return this; }
    setSelectFolderEnabled() { return this; }
    setMimeTypes() { return this; }
    setMode() { return this; }
    setParent() { return this; }
    setOwnedByMe() { return this; }
    setLabel() { return this; }
  }
  class FakePickerBuilder {
    addView() { return this; }
    enableFeature() { return this; }
    setOAuthToken() { return this; }
    setDeveloperKey() { return this; }
    setAppId() { return this; }
    setOrigin() { return this; }
    setTitle() { return this; }
    setCallback(cb) { this._cb = cb; return this; }
    build() {
      const cb = this._cb;
      return {
        setVisible() {
          cb({ action: 'PICKED', docs: [{ id: 'f1', name: 'a.xml', mimeType: 'application/xml' }] });
        }
      };
    }
  }

  withEnv(t, {
    google: {
      accounts: { oauth2: { initTokenClient() { return { requestAccessToken() {} }; } } },
      picker: {
        ViewId: { DOCS: 'DOCS' },
        DocsViewMode: { LIST: 'LIST' },
        Feature: { SUPPORT_DRIVES: 'SUPPORT_DRIVES' },
        Action: { PICKED: 'PICKED', CANCEL: 'CANCEL' },
        DocsView: FakeDocsView,
        PickerBuilder: FakePickerBuilder
      }
    }
  });

  try {
    // Simulate vendored DateJS (public/vendor/phenotips/DateTimePicker.js).
    Date.prototype.clearTime = function () {
      const copy = new Date(this.getTime());
      copy.setHours(0, 0, 0, 0);
      return copy;
    };
    Date.now = function () { return new Date(); };
    Date.today = function () { return Date.now().clearTime(); };

    DriveBackend.setPickerConfig({ clientId: '123456-abc.apps.googleusercontent.com', apiKey: 'AIzaTest' });
    DriveBackend.setAccessToken('tok-datejs', 3600);
    assert.equal(typeof DriveBackend._tokenExpiresAt, 'number');
    assert.ok(Number.isFinite(DriveBackend._tokenExpiresAt));
    assert.equal(DriveBackend.hasValidAccessToken(), true);

    const mp = DriveBackend.buildMultipartBody({ name: 'a.xml' }, '<tree/>');
    assert.match(mp.boundary, /^[A-Za-z0-9_]+$/);

    const picked = await DriveBackend.pickXmlFile();
    assert.equal(picked.id, 'f1');
    assert.equal(typeof Date.now(), 'number');
    assert.ok(Date.today() instanceof Date);
    assert.equal(Date.today().getHours(), 0);
  } finally {
    Date.now = origDateNow;
    if (origDateToday === undefined) delete Date.today;
    else Date.today = origDateToday;
    if (origClearTime === undefined) delete Date.prototype.clearTime;
    else Date.prototype.clearTime = origClearTime;
  }
});

test('parseDriveStateParam handles open, exportIds, create, and malformed state values', () => {
  const openState = encodeURIComponent(JSON.stringify({ ids: ['file-99'], action: 'open', userId: '123' }));
  assert.deepEqual(DriveBackend.parseDriveStateParam('?state=' + openState), {
    action: 'open',
    fileId: 'file-99',
    ids: ['file-99'],
    userId: '123'
  });

  const exportState = encodeURIComponent(JSON.stringify({ exportIds: ['exp-1'], action: 'open' }));
  assert.deepEqual(DriveBackend.parseDriveStateParam('?state=' + exportState), {
    action: 'open',
    fileId: 'exp-1',
    ids: ['exp-1'],
    userId: ''
  });

  const createState = encodeURIComponent(JSON.stringify({ folderId: 'fld-7', action: 'create' }));
  assert.deepEqual(DriveBackend.parseDriveStateParam('?state=' + createState), {
    action: 'create',
    folderId: 'fld-7',
    userId: ''
  });

  assert.equal(DriveBackend.parseDriveStateParam(''), null);
  assert.equal(DriveBackend.parseDriveStateParam('?foo=bar'), null);
  assert.equal(DriveBackend.parseDriveStateParam('?state={invalid-json'), null);
  assert.equal(DriveBackend.parseDriveStateParam('?state=' + encodeURIComponent(JSON.stringify({ ids: [], action: 'open' }))), null);
  assert.equal(DriveBackend.parseDriveStateParam('?state=' + encodeURIComponent(JSON.stringify({ action: 'delete' }))), null);
});

test('buildFileMetadataRequest and getFileMetadata query Drive REST v3 with supportsAllDrives=true', async t => {
  assert.equal(
    DriveBackend.buildFileMetadataRequest('id/1'),
    'https://www.googleapis.com/drive/v3/files/id%2F1?fields=id%2Cname%2CmimeType&supportsAllDrives=true'
  );

  const calls = [];
  withEnv(t, {
    fetch: async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: 'file-99', name: 'Case_99.xml', mimeType: 'application/xml' }), { status: 200 });
    }
  });
  DriveBackend.setPickerConfig({ clientId: '123456-test.apps.googleusercontent.com', apiKey: 'AIzaTest' });
  DriveBackend.setAccessToken('tok-meta', 3600);

  const meta = await new Promise((resolve, reject) =>
    DriveBackend.getFileMetadata('file-99', resolve, reject, { interactive: true })
  );
  assert.deepEqual(meta, { id: 'file-99', name: 'Case_99.xml', mimeType: 'application/xml' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok-meta');
  assert.match(calls[0].url, /supportsAllDrives=true/);
});

test('loadRuntimeConfig loads ./drive-config.json, strips client_secret, and lets localStorage override', async t => {
  withEnv(t, {
    fetch: async url => {
      assert.equal(url, './drive-config.json');
      return new Response(JSON.stringify({
        clientId: '777888999-prod.apps.googleusercontent.com',
        apiKey: 'AIzaRuntimeKey',
        appId: '',
        client_secret: 'NEVER_KEEP'
      }), { status: 200 });
    }
  });

  assert.equal(DriveBackend.isPickerConfigured(), false);
  const loaded = await DriveBackend.ensurePickerConfigured();
  assert.equal(loaded, true);
  assert.equal(DriveBackend.isPickerConfigured(), true);
  assert.deepEqual(DriveBackend.getPickerConfig(), {
    clientId: '777888999-prod.apps.googleusercontent.com',
    apiKey: 'AIzaRuntimeKey',
    appId: ''
  });
  assert.equal(DriveBackend.resolveAppId(), '777888999');

  // localStorage override wins over runtime config (useful for dev testing).
  DriveBackend.setPickerConfig({
    clientId: '111222333-local.apps.googleusercontent.com',
    apiKey: 'AIzaLocalOverride'
  });
  assert.equal(DriveBackend.getPickerConfig().clientId, '111222333-local.apps.googleusercontent.com');

  // 404 or network failure resolves null gracefully.
  DriveBackend.clearPickerConfig();
  globalThis.fetch = async () => new Response('Not found', { status: 404 });
  assert.equal(await DriveBackend.loadRuntimeConfig(true), null);
  assert.equal(DriveBackend.isPickerConfigured(), false);

  globalThis.fetch = async () => { throw new Error('offline'); };
  assert.equal(await DriveBackend.loadRuntimeConfig(true), null);
  assert.equal(DriveBackend.isPickerConfigured(), false);
});

test('official deployments isolate local Picker settings and ignore legacy origin-wide keys', async t => {
  const original = window.location;
  t.after(() => { window.location = original; });
  const hosted = { clientId: '123-prod', apiKey: 'published' };
  const { storage } = withEnv(t, { fetch: async () => Response.json(hosted) });
  const legacy = { clientId: '456-old', apiKey: 'old' };
  storage.setItem(DriveBackend.PICKER_CONFIG_STORAGE_KEY, JSON.stringify(legacy));
  window.location = new URL('https://openpedigreex.org/dev/?drive-config=1');
  assert.equal(DriveBackend.isPickerConfigured(), false);
  DriveBackend.setPickerConfig({ clientId: '789-dev', apiKey: 'dev' });
  window.location = new URL('https://openpedigreex.org/dev/index.html');
  assert.equal(DriveBackend.getPickerConfig().apiKey, 'dev');

  window.location = new URL('https://openpedigreex.org/');
  assert.equal(await DriveBackend.ensurePickerConfigured(), true);
  assert.equal(DriveBackend.getPickerConfig().apiKey, 'published');
  DriveBackend.setPickerConfig({ clientId: '321-override', apiKey: 'prod' });
  window.location = new URL('https://openpedigreex.org/index.html');
  assert.equal(DriveBackend.getPickerConfig().apiKey, 'prod');
  DriveBackend.clearPickerConfig();
  window.location = new URL('https://openpedigreex.org/dev/');
  assert.equal(DriveBackend.getPickerConfig().apiKey, 'dev');
  assert.equal(storage.getItem(DriveBackend.PICKER_CONFIG_STORAGE_KEY), JSON.stringify(legacy));
});

test('shouldShowConfigUi hides technical credential UI in production and Apps Script', t => {
  withEnv(t);
  assert.equal(DriveBackend.shouldShowConfigUi({ protocol: 'https:', hostname: 'openpedigreex.org', pathname: '/', search: '' }), false);
  assert.equal(DriveBackend.shouldShowConfigUi({ protocol: 'https:', hostname: 'openpedigreex.org', pathname: '/', search: '?drive-config=1' }), true);
  assert.equal(DriveBackend.shouldShowConfigUi({ protocol: 'https:', hostname: 'openpedigreex.org', pathname: '/dev/', search: '' }), true);
  assert.equal(DriveBackend.shouldShowConfigUi({ protocol: 'https:', hostname: 'faliwar.github.io', pathname: '/open-pedigree-xml/dev/', search: '' }), true);
  assert.equal(DriveBackend.shouldShowConfigUi({ protocol: 'http:', hostname: 'localhost', pathname: '/', search: '' }), true);
  assert.equal(DriveBackend.shouldShowConfigUi({ protocol: 'http:', hostname: '127.0.0.1', pathname: '/', search: '' }), true);

  globalThis.google = { script: { run: {} } };
  assert.equal(DriveBackend.shouldShowConfigUi({ protocol: 'http:', hostname: 'localhost', pathname: '/', search: '?drive-config=1' }), false);
});

test('Hostinger language mirrors can use the shared OPX config if their own JSON is missing or invalid', async t => {
  const original = window.location;
  t.after(() => { window.location = original; });
  const requests = [];
  let localResponse;
  const shared = { clientId: '123-shared', apiKey: 'shared-test-key' };
  withEnv(t, {fetch: async url => {
    requests.push(url);
    if (url === './drive-config.json') return localResponse();
    return Response.json(shared);
  }});

  for (const [pathname, response] of [
    ['/heredograma/', () => new Response('Missing', { status: 404 })],
    ['/pedigree/', () => new Response('<html>Not found</html>')],
    ['/heredograma', () => Response.json({ apiKey: 'incomplete' })],
    ['/pedigree/index.html', () => { throw Error('offline'); }]
  ]) {
    DriveBackend.clearPickerConfig();
    window.location = { hostname: 'fabianoposwar.com', pathname };
    localResponse = response;
    requests.length = 0;
    const configured = await Promise.all([DriveBackend.ensurePickerConfigured(), DriveBackend.ensurePickerConfigured()]);
    assert.deepEqual(configured, [true, true]);
    assert.deepEqual(requests, ['./drive-config.json', '/opx/drive-config.json']);
    assert.equal(DriveBackend.getPickerConfig().clientId, shared.clientId);
  }

  DriveBackend.clearPickerConfig();
  requests.length = 0;
  localResponse = () => Response.json({ clientId: '456-local', apiKey: 'local-test-key' });
  assert.equal(await DriveBackend.ensurePickerConfigured(), true);
  assert.equal(DriveBackend.getPickerConfig().clientId, '456-local');
  assert.deepEqual(requests, ['./drive-config.json']);
});

test('unrelated deployments stay isolated and a failed config load can be retried', async t => {
  const original = window.location;
  t.after(() => { window.location = original; });
  const requests = [];
  let ready = false;
  withEnv(t, {fetch: async url => {
    requests.push(url);
    return ready ? Response.json({clientId: '123-test', apiKey: 'test-key'}) : new Response('', {status: 404});
  }});
  for (const [hostname, pathname] of [
    ['openpedigreex.org', '/heredograma/'],
    ['fabianoposwar.com', '/opx/'],
    ['fabianoposwar.com', '/dev/'],
    ['fabianoposwar.com', '/pedigree-other/']
  ]) {
    window.location = {hostname, pathname};
    requests.length = 0;
    assert.equal(await DriveBackend.ensurePickerConfigured(), false);
    assert.deepEqual(requests, ['./drive-config.json']);
  }
  ready = true;
  assert.equal(await DriveBackend.ensurePickerConfigured(), true);
  assert.deepEqual(requests, ['./drive-config.json', './drive-config.json']);
});

test('Drive actions stay hidden until configured, including localhost, file builds and the legacy demo URL', async t => {
  withEnv(t, { fetch: async () => new Response('not found', { status: 404 }) });
  const location = window.location;
  t.after(() => { window.location = location; });
  for (const url of ['file:///tmp/index.html', 'http://localhost:9090/', 'https://example.org/dev/',
    'https://example.org/?drive=1', 'https://example.org/?drive-config=10']) {
    window.location = new URL(url);
    assert.equal(DriveBackend.menuMode(), 'hidden');
    assert.equal(await DriveBackend.ensurePickerConfigured(), false);
    assert.equal(DriveBackend.menuMode(), 'hidden');
  }
  window.location = new URL('http://localhost:9090/?drive-config=1');
  assert.equal(DriveBackend.menuMode(), 'setup');
  DriveBackend.setPickerConfig({ clientId: '123-test', apiKey: 'test-key' });
  assert.equal(DriveBackend.menuMode(), 'picker');
  DriveBackend.clearPickerConfig();
  assert.equal(DriveBackend.menuMode(), 'setup');
});

test('Drive menu waits for runtime configuration and Apps Script keeps its own XML actions', async t => {
  let respond;
  withEnv(t, { fetch: () => new Promise(resolve => { respond = resolve; }) });
  const location = window.location;
  t.after(() => { window.location = location; });
  window.location = new URL('https://example.org/');
  const loading = DriveBackend.ensurePickerConfigured();
  assert.equal(DriveBackend.menuMode(), 'hidden');
  respond(Response.json({ clientId: '123-test', apiKey: 'test-key' }));
  assert.equal(await loading, true);
  assert.equal(DriveBackend.menuMode(), 'picker');
  globalThis.google = { script: { run: {} } };
  assert.equal(DriveBackend.menuMode(), 'apps-script');
  DriveBackend.clearPickerConfig();
  assert.equal(DriveBackend.menuMode(), 'apps-script');
});
