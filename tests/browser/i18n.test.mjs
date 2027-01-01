import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = new URL('../../', import.meta.url);
const origin = 'http://opx.test';

async function openTrio(browser, lang) {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  // Serve the built editor locally and block all external lookups.
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/') {
      const html = await readFile(new URL('index.html', root), 'utf8');
      return route.fulfill({ contentType: 'text/html', body: html.replace('<html lang="en">', '<html lang="' + lang + '">') });
    }
    if (!/^\/(public\/|assets\/|pedigree\.min\.js$|version\.json$)/.test(url.pathname)) {
      return route.fulfill({ status: 404 });
    }
    return route.fulfill({ path: fileURLToPath(new URL('.' + url.pathname, root)) });
  });
  await page.goto(origin);
  const start = lang === 'en' ? 'Start with a blank trio' : 'Começar com um trio em branco';
  await page.getByText(start, { exact: true }).click({ timeout: 10000 });
  return { page, errors };
}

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
