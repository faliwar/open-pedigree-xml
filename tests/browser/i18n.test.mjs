import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = new URL('../../', import.meta.url);
const origin = 'http://opx.test';

async function openEditor(browser, query, { hostLanguage = 'en', appsScriptLanguage } = {}) {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  if (appsScriptLanguage) {
    await page.addInitScript(lang => {
      window.google = { script: {
        run: {},
        url: { getLocation: callback => setTimeout(() => callback({ parameter: { lang } }), 0) }
      } };
    }, appsScriptLanguage);
  }
  // Serve the built editor locally and block all external lookups.
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/') {
      const html = await readFile(new URL('index.html', root), 'utf8');
      return route.fulfill({ contentType: 'text/html', body: html.replace('<html lang="en">', '<html lang="' + hostLanguage + '">') });
    }
    if (!/^\/(public\/|assets\/|pedigree\.min\.js$|version\.json$)/.test(url.pathname)) {
      return route.fulfill({ status: 404 });
    }
    return route.fulfill({ path: fileURLToPath(new URL('.' + url.pathname, root)) });
  });
  await page.goto(origin + '/' + query);
  await page.waitForFunction(() => Boolean(window.editor && window.editor.getDriveFileSelector()));
  return { page, errors };
}

async function openTrio(browser, lang) {
  const { page, errors } = await openEditor(browser, '?lang=' + lang);
  assert.equal(await page.locator('html').getAttribute('lang'), lang);
  const start = lang === 'en' ? 'Start with a blank trio' : 'Começar com um trio em branco';
  await page.getByText(start, { exact: true }).click({ timeout: 10000 });
  return { page, errors };
}

test('language links respect the host default without a supported override', async t => {
  const browser = await launch(t);
  for (const [query, host, expected] of [
    ['', 'en', 'en'],
    ['?lang=invalid', 'pt-BR', 'pt-BR'],
    ['?lang=en', 'pt-BR', 'en']
  ]) {
    const { page, errors } = await openEditor(browser, query, { hostLanguage: host });
    const start = expected === 'en' ? 'Start with a blank trio' : 'Começar com um trio em branco';
    await page.getByText(start, { exact: true }).waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'), expected);
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test('Apps Script uses the parent URL language before installing native dialogs', async t => {
  const browser = await launch(t);
  const { page, errors } = await openEditor(browser, '', { appsScriptLanguage: 'pt-BR' });
  assert.equal(await page.locator('html').getAttribute('lang'), 'pt-BR');
  const dialog = page.waitForEvent('dialog');
  const alert = page.evaluate(() => window.alert('Save'));
  const prompt = await dialog;
  await prompt.dismiss();
  await alert;
  assert.equal(prompt.message(), 'Salvar');
  assert.deepEqual(errors, []);
});

test('Drive consumes its launch state while preserving the language and fragment', async t => {
  const browser = await launch(t);
  const state = encodeURIComponent(JSON.stringify({ action: 'create', folderId: 'test-folder' }));
  const { page, errors } = await openEditor(browser, '?state=' + state + '&lang=pt-BR#section');
  assert.equal(page.url(), origin + '/?lang=pt-BR#section');
  assert.deepEqual(await page.evaluate(() => editor.getDriveFileSelector()._defaultFolder), {
    id: 'test-folder', name: 'Pasta do Google Drive selecionada para salvar'
  });
  assert.deepEqual(errors, []);
});

test('legacy translation observes UI changes without modifying form data or nested clinical content', async t => {
  const browser = await launch(t);
  const { page, errors } = await openTrio(browser, 'pt-BR');
  const result = await page.evaluate(async () => {
    const ui = document.createElement('section');
    ui.innerHTML = '<select><option value="Left">Left</option><option>Left</option></select>' +
      '<input type="radio" value="Positive test" title="Positive test">' +
      '<textarea placeholder="Name">Consultand</textarea><input type="button" value="Save">' +
      '<div data-no-translate></div><span>Looking up ClinVar &amp; MyVariant.info…</span>';
    document.body.appendChild(ui);
    await new Promise(requestAnimationFrame);
    const data = ui.querySelector('div');
    data.innerHTML = '<em title="Left">Consultand</em>';
    await new Promise(requestAnimationFrame);
    const em = data.firstChild;
    const initial = [em.title, em.textContent];
    em.title = 'Name';
    em.firstChild.nodeValue = 'Positive test';
    await new Promise(requestAnimationFrame);
    const [choice, implicit] = ui.querySelectorAll('option');
    const [radio, button] = ui.querySelectorAll('input');
    const notes = ui.querySelector('textarea');
    return [choice.value, choice.text, implicit.value, radio.value, radio.title, notes.value,
      notes.placeholder, button.value, ui.lastChild.textContent, initial, em.title, em.textContent];
  });
  assert.deepEqual(result, ['Left', 'Esquerda', 'Left', 'Positive test', 'Positivo', 'Consultand',
    'Nome', 'Salvar', 'Consultando ClinVar e MyVariant.info…', ['Left', 'Consultand'], 'Name', 'Positive test']);
  assert.deepEqual(errors, []);
});

async function launch(t) {
  const executablePath = process.env.CHROME_BIN;
  const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
  t.after(() => browser.close());
  return browser;
}

test('the same clinical choices save identical records in English and Portuguese', async t => {
  const browser = await launch(t);
  const records = [];
  for (const lang of ['en', 'pt-BR']) {
    const { page, errors } = await openTrio(browser, lang);
    const result = await page.evaluate(async () => {
      const person = editor.getNode(editor.getGraph().getProbandId());
      person.setFirstName('Consultand');
      person.setComments('Positive test');
      person.setExternalID('Left');
      person.setAncestry(['Left', 'Ashkenazi Jewish']);
      person.setGeneticTests([
        { gene: 'GBA1', variant: 'c.[1448T>C;1483G>C;1497G>C]', protein: 'RecNciI',
          classification: 'P', lab: 'Positive test', testType: 'targeted' },
        { testType: 'cytogenetics', variant: '46,XX', classification: 'NEG' }
      ]);
      const menu = editor.getNodeMenu();
      menu.show(person, 150, 130);
      const hpo = menu.form.down('input.suggest-hpo[name="hpo_positive"]');
      hpo._suggestPicker.addItem('HP:0001250', 'Consultand', '');
      await new Promise(requestAnimationFrame);
      const phenotype = hpo._getValue()[0][0].getName();
      const ancestry = menu.form.querySelector('.ancestry-chip span').textContent;
      menu.hide();
      editor.getClinicalDetailsDialog().show(person);
      await new Promise(requestAnimationFrame);
      const form = document.querySelector('.clinical-dialog-content');
      const values = [...form.querySelectorAll('datalist option')];
      const option = value => values.find(o => o.value === value);
      const input = form.querySelector('.clinical-method');
      input.value = option('Gene panel').value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const labels = ['Gene panel', 'Heteroplasmy', '20 metaphases'].map(v => option(v).label);
      const who = form.querySelector('.clinical-who').textContent;
      const chart = [...document.querySelectorAll('svg [data-opx-field]')].map(el => el.textContent);
      form.querySelector('.clinical-save').click();
      await new Promise(requestAnimationFrame);
      return { phenotype, ancestry, who, chart, labels, tests: person.getGeneticTests() };
    });
    assert.deepEqual(errors, []);
    assert.equal(result.phenotype, 'Consultand');
    assert.equal(result.ancestry, 'Left');
    assert.equal(result.who, 'Consultand');
    for (const literal of ['Consultand', '[Left]', 'Positive test']) assert.ok(result.chart.includes(literal));
    assert.deepEqual(result.labels, lang === 'en'
      ? ['Gene panel', 'Heteroplasmy', '20 metaphases']
      : ['Painel gênico', 'Heteroplasmia', '20 metáfases']);
    assert.equal(result.tests[0].method, 'Gene panel');
    assert.equal(result.tests[0].protein, 'RecNciI');
    records.push(result.tests);
    await page.close();
  }
  assert.deepEqual(records[0], records[1]);
});
