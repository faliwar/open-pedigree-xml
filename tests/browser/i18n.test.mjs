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
      window.hostDialogs = [window.alert, window.confirm, window.prompt];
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

test('Apps Script localizes OPX dialogs without replacing the host browser dialogs', async t => {
  const browser = await launch(t);
  const { page, errors } = await openEditor(browser, '', { appsScriptLanguage: 'pt-BR' });
  assert.equal(await page.locator('html').getAttribute('lang'), 'pt-BR');
  assert.ok(await page.evaluate(() => [window.alert, window.confirm, window.prompt]
    .every((fn, i) => fn === window.hostDialogs[i])));

  const dialog = page.waitForEvent('dialog');
  const action = page.evaluate(() => document.getElementById('action-expand-all').click());
  const alert = await dialog;
  await alert.dismiss();
  await action;
  assert.equal(alert.message(), 'Nenhum ramo está oculto.');
  assert.deepEqual(errors, []);
});

test('Drive translates OPX diagnostics and keeps external error details verbatim', async t => {
  const browser = await launch(t);
  const { page, errors } = await openEditor(browser, '', { appsScriptLanguage: 'pt-BR' });
  for (const [message, expected] of [
    ['Google sign-in was cancelled.', 'O login no Google foi cancelado.'],
    ['Google Drive request failed (HTTP 503).', 'Falha na solicitação ao Google Drive (HTTP 503).'],
    ['Google Drive request failed (HTTP 403). Left', 'Google Drive request failed (HTTP 403). Left'],
    ['File not found: Positive test · Consultand $&', 'File not found: Positive test · Consultand $&']
  ]) {
    const dialog = page.waitForEvent('dialog');
    const action = page.evaluate(message => {
      google.script.run = {
        withSuccessHandler() { return this; },
        withFailureHandler(handler) { this.fail = handler; return this; },
        loadXmlFile() { this.fail({ message }); }
      };
      editor.getDriveFileSelector().openFile('test-id', 'Consultand.xml');
    }, message);
    const alert = await dialog;
    await alert.dismiss();
    await action;
    assert.equal(alert.message(), 'Erro ao carregar arquivo do Drive: ' + expected);
  }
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

test('Portuguese OPX leaves dynamically inserted host content and form attributes untouched', async t => {
  const browser = await launch(t);
  const { page, errors } = await openTrio(browser, 'pt-BR');
  const result = await page.evaluate(async () => {
    const ui = document.createElement('section');
    ui.innerHTML = '<select><option value="Left">Left</option><option>Left</option></select>' +
      '<input type="radio" value="Positive test" title="Positive test">' +
      '<textarea placeholder="Name">Consultand</textarea><input type="button" value="Save">' +
      '<div></div><span>Looking up ClinVar &amp; MyVariant.info…</span>';
    document.body.appendChild(ui);
    await new Promise(requestAnimationFrame);
    const data = ui.querySelector('div');
    data.innerHTML = '<em title="Left">Consultand</em>';
    await new Promise(requestAnimationFrame);
    const em = data.firstChild;
    const initial = [em.title, em.textContent];
    em.title = 'Name';
    em.firstChild.nodeValue = 'Positive test';
    // A rebuilt menu may detach an item before the mutation is processed.
    const removed = data.appendChild(em.cloneNode(true));
    removed.remove();
    await new Promise(requestAnimationFrame);
    const [choice, implicit] = ui.querySelectorAll('option');
    const [radio, button] = ui.querySelectorAll('input');
    const notes = ui.querySelector('textarea');
    return [choice.value, choice.text, implicit.value, radio.value, radio.title, notes.value,
      notes.placeholder, button.value, ui.lastChild.textContent, initial, em.title, em.textContent, removed.title, removed.textContent];
  });
  assert.deepEqual(result, ['Left', 'Left', 'Left', 'Positive test', 'Positive test', 'Consultand',
    'Name', 'Save', 'Looking up ClinVar & MyVariant.info…', ['Left', 'Consultand'], 'Name', 'Positive test', 'Name', 'Positive test']);
  assert.deepEqual(errors, []);
});

async function launch(t) {
  const executablePath = process.env.CHROME_BIN;
  const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
  t.after(() => browser.close());
  return browser;
}

test('pregnancy loss symbols localize known sex without changing the recorded codes', async t => {
  const browser = await launch(t);
  for (const lang of ['en', 'pt-BR']) {
    const { page, errors } = await openTrio(browser, lang);
    const labels = lang === 'en' ? ['Male', 'Female'] : ['Masculino', 'Feminino'];
    for (const [status, sex, expected] of [
      ['miscarriage', 'M', [labels[0]]],
      ['aborted', 'F', [labels[1]]],
      ['miscarriage', 'U', []]
    ]) {
      const result = await page.evaluate(async ([status, sex]) => {
        const person = editor.getNode(editor.getGraph().getProbandId());
        person.setGender(sex);
        person.setLifeStatus(status);
        await new Promise(requestAnimationFrame);
        const text = [...document.querySelectorAll('svg text')].map(el => el.textContent);
        return {
          status: person.getLifeStatus(), sex: person.getGender(),
          labels: text.filter(value => /^(Male|Female|Masculino|Feminino|Unknown|Desconhecido)$/.test(value))
        };
      }, [status, sex]);
      assert.deepEqual(result, { status, sex, labels: expected });
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
});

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

test('the desktop and mobile menus, news and draft recovery use explicit Portuguese labels', async t => {
  const browser = await launch(t);
  const { page, errors } = await openTrio(browser, 'pt-BR');
  const tools = page.locator('#action-tools-menu');
  assert.equal(await tools.locator('.menu-item-label').textContent(), 'Ferramentas');
  await tools.click();
  const credits = page.locator('.menu-credits');
  await credits.waitFor();
  assert.equal(await credits.locator('strong').textContent(), 'Mantido por Fabiano Poswar');
  await page.locator('#action-whats-new').click();
  assert.equal(await page.locator('.news-title').textContent(), 'Novidades');
  await page.locator('.news-card [aria-label="Fechar"]').click();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.mobile-bar-actions .menu-toggle').click();
  assert.equal(await page.locator('.quick-undo').getAttribute('aria-label'), 'Desfazer');
  await page.locator('#editor-menu-actions > .menu-credits').waitFor();
  assert.equal(await credits.locator('a', { hasText: 'Open Pedigree' }).getAttribute('href'),
    'https://github.com/phenotips/open-pedigree');
  await page.locator('.mobile-bar-actions .menu-toggle').click();

  await page.evaluate(() => {
    localStorage.setItem('openpedigree_draft_v1', JSON.stringify({
      v: 1, label: 'Positive test', savedAt: new Date().getTime() - 86400000,
      people: 3, json: editor.getGraph().toJSON()
    }));
    editor.getStartScreen().start();
  });
  assert.equal(await page.locator('.start-draft-title').textContent(), 'Positive test');
  assert.equal(await page.locator('.start-draft-meta').textContent(), '3 pessoas · editado há 1 dia');
  assert.deepEqual(errors, []);
});

test('the translated HPO checklist preserves names, term IDs and clinical selections', async t => {
  const browser = await launch(t);
  for (const lang of ['en', 'pt-BR']) {
    const { page, errors } = await openTrio(browser, lang);
    await page.route('https://api.monarchinitiative.org/v3/api/association?*', route => {
      const items = ['Left', 'Positive test'].map((label, index) => ({
        subject: 'MONDO:0005148', predicate: 'biolink:has_phenotype', negated: false,
        object: ['HP:0001250', 'HP:0001263'][index], object_label: label
      }));
      return route.fulfill({ json: { total: items.length, items } });
    });
    await page.evaluate(() => {
      const person = editor.getNode(editor.getGraph().getProbandId());
      person.setFirstName('Consultand');
      person.setDisorders(['MONDO:0005148']);
    });
    await page.locator('#action-tools-menu').click();
    await page.locator('#action-hpo-checklist').click();
    assert.match(await page.locator('.opx-hpo-person option:checked').textContent(), /Consultand/);
    await page.getByRole('button', { name: lang === 'en' ? 'Load HPO checklist' : 'Carregar checklist de HPO' }).click();
    const rows = page.locator('.opx-hpo-checklist-row');
    await rows.first().waitFor();
    assert.deepEqual(await rows.locator('a').allTextContents(), ['Left', 'Positive test']);
    assert.equal(await rows.first().locator('option[value="present"]').textContent(),
      lang === 'en' ? 'Present' : 'Presente');
    await rows.first().locator('select').selectOption('present');
    await rows.last().locator('select').selectOption('absent');
    await page.locator('.opx-hpo-checklist-primary').click();
    assert.deepEqual(await page.evaluate(() => {
      const person = editor.getNode(editor.getGraph().getProbandId());
      return [person.getHPOForExport(), person.getHPOAbsentForExport()];
    }), [['HP:0001250'], ['HP:0001263']]);
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test('person, relationship and group menus localize labels while retaining the same codes', async t => {
  const browser = await launch(t);
  for (const lang of ['en', 'pt-BR']) {
    const { page, errors } = await openTrio(browser, lang);
    const pt = lang === 'pt-BR';
    const menus = await page.evaluate(() => {
      const person = editor.getNode(editor.getGraph().getProbandId());
      person.setFirstName('Positive test');
      person.setComments('clinical.gene');
      const menu = editor.getNodeMenu();
      menu.show(person, 150, 130);
      const options = sel => [...menu.form.querySelectorAll(sel)].map(o => [o.value, o.text]);
      const group = editor.getNodeGroupMenu().form;
      const couple = editor.getPartnershipMenu().form;
      return {
        tabs: [...menu.menuBox.querySelectorAll('.tabs dd a')].map(a => a.textContent),
        name: menu.form.querySelector('[name=name]').value,
        comments: menu.form.querySelector('textarea[name=comments]').value,
        weeks: options('select[name=gestation_age] option').slice(1, 4),
        adoption: options('select[name=adoption] option')[1],
        carrier: [...menu.form.querySelectorAll('input[name=carrier]')].map(o => o.value),
        group: group.querySelector('.field-numInGroup .field-name').textContent,
        couple: [...couple.querySelectorAll('input[name=consangr]')].map(o => o.value),
        relationship: couple.querySelector('.field-consangr .field-name').textContent
      };
    });
    assert.deepEqual(menus.tabs, pt ? ['Pessoal', 'Clínico'] : ['Personal', 'Clinical']);
    assert.equal(menus.name, 'Positive test');
    assert.equal(menus.comments, 'clinical.gene');
    assert.deepEqual(menus.weeks, pt
      ? [['0', '0 semanas'], ['1', '1 semana'], ['2', '2 semanas']]
      : [['0', '0 weeks'], ['1', '1 week'], ['2', '2 weeks']]);
    assert.deepEqual(menus.adoption, ['in', pt ? 'Adotado pela família' : 'Adopted in']);
    assert.deepEqual(menus.carrier, ['', 'carrier', 'affected', 'presymptomatic']);
    assert.equal(menus.group, pt ? 'Número de pessoas neste grupo' : 'Number of persons in this group');
    assert.deepEqual(menus.couple, ['A', 'Y', 'N']);
    assert.equal(menus.relationship, pt ? 'Consanguinidade nesta relação' : 'Consanguinity of this relationship');
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test('dynamic clinical fields, ISCN cards and diagnosis details preserve the original record', async t => {
  const browser = await launch(t);
  const records = [];
  for (const lang of ['en', 'pt-BR']) {
    const { page, errors } = await openTrio(browser, lang);
    const pt = lang === 'pt-BR';
    await page.evaluate(() => {
      const person = editor.getNode(editor.getGraph().getProbandId());
      person.setDisorders(['Breast cancer']);
      person.setDisorderDetails({ 'Breast cancer': {
        fields: [{ name: 'Positive test', value: 'Left' }, { name: 'ER', value: 'clinical.title' }]
      } });
      person.setGeneticTests([
        { gene: 'GBA1', classification: 'P', lab: 'Gene panel' },
        { testType: 'cytogenetics', variant: '47,XX,+21', classification: 'P', method: 'G-banding' }
      ]);
      editor.getClinicalDetailsDialog().show(person);
    });
    const row = page.locator('.clinical-test').first();
    assert.equal(await row.locator('.clinical-w-result option:checked').textContent(), pt ? 'Patogênica' : 'Pathogenic');
    await row.locator('.clinical-gene').fill('MT-TL1');
    assert.equal(await row.locator('.clinical-w-gene .clinical-label').textContent(), pt ? 'Gene mitocondrial' : 'Mitochondrial gene');
    await row.locator('.clinical-variant-input').fill('m.3243A>G');
    await row.locator('.clinical-heteroplasmy').fill('65%');
    const cyto = page.locator('.clinical-test').last();
    await cyto.locator('.clinical-variant-lookup').click();
    await page.locator('.variant-card-class').waitFor();
    assert.equal(await page.locator('.variant-card-subtitle').textContent(),
      pt ? 'Trissomia 21 (Síndrome de Down)' : 'Trisomy 21 (Down syndrome)');
    assert.match(await page.locator('.variant-card-title').textContent(), /47,XX,\+21/);
    await page.locator('.variant-card-close').click();

    const basis = page.locator('#clinical-dx-types option').first();
    assert.equal(await basis.getAttribute('label'), pt ? 'Diagnóstico clínico' : 'Clinical Diagnosis');
    await page.locator('input[list=clinical-dx-types]').fill(await basis.getAttribute('value'));
    const laterality = page.locator('.clinical-dx-fields select').first();
    await laterality.selectOption('Left');
    assert.equal(await laterality.locator('option:checked').textContent(), pt ? 'Esquerda' : 'Left');
    assert.equal(await page.locator('.clinical-dx-fields select').nth(1).locator('option:checked').textContent(), 'clinical.title');
    assert.equal(await page.locator('.clinical-dx-fields .clinical-label').last().textContent(), 'Positive test');
    await page.locator('.clinical-save').click();
    const record = await page.evaluate(() => {
      const person = editor.getNode(editor.getGraph().getProbandId());
      return { tests: person.getGeneticTests(), details: person.getDisorderDetails() };
    });
    const dx = record.details['Breast cancer'];
    assert.equal(dx.type, 'Clinical Diagnosis');
    assert.deepEqual(Object.fromEntries(dx.fields.map(f => [f.name, f.value])), {
      'Positive test': 'Left', ER: 'clinical.title', Breast: 'Left'
    });
    assert.equal(record.tests[0].variant, 'm.3243A>G');
    assert.equal(record.tests[0].zygosity, '65%');
    assert.equal(record.tests[0].lab, 'Gene panel');
    assert.equal(record.tests[1].variant, '47,XX,+21');
    assert.equal(record.tests[1].classification, 'P');
    records.push(record);
    assert.deepEqual(errors, []);
    await page.close();
  }
  assert.deepEqual(records[0], records[1]);
});

test('Drive dialogs translate their labels and leave file names intact', async t => {
  const browser = await launch(t);
  const name = 'Positive test & <Consultand> $&.xml';
  for (const lang of ['en', 'pt-BR']) {
    const { page, errors } = await openTrio(browser, lang);
    const pt = lang === 'pt-BR';
    const form = page.locator('.drive-file-selector');
    await page.evaluate(() => editor.getDriveFileSelector()._showDriveStateOpenDialog('test-id', ''));
    assert.equal(await form.locator('[name="continue-drive"]').inputValue(),
      pt ? 'Continuar com Google Drive' : 'Continue with Google Drive');
    assert.equal(await form.locator('[name="cancel"]').inputValue(), pt ? 'Cancelar' : 'Cancel');
    await form.locator('[name="cancel"]').click();
    assert.equal(page.url(), origin + '/?lang=' + lang);

    await page.evaluate(name => {
      const drive = editor.getDriveFileSelector();
      drive.setCurrentFile('test-id', name);
      drive.showConfigDialog();
    }, name);
    const status = await form.locator('.drive-config-status').textContent();
    assert.ok(status.includes((pt ? 'Arquivo aberto: ' : 'Active file: ') + name), status);
    await form.locator('[name="close"]').click();

    const dialog = page.waitForEvent('dialog');
    const save = page.evaluate(() => editor.getDriveFileSelector().saveCurrentPedigree());
    const confirmation = await dialog;
    await confirmation.dismiss();
    await save;
    assert.equal(confirmation.message(), pt
      ? 'Substituir o arquivo "' + name + '" no Google Drive?'
      : 'Overwrite file "' + name + '" on Google Drive?');
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test('the export dialog keeps the chosen name and downloads each format with its own extension', async t => {
  const browser = await launch(t);
  const { page, errors } = await openTrio(browser, 'pt-BR');
  const input = page.getByLabel('Nome do arquivo:', { exact: true });
  const name = 'Família 1.2 - Positive test';
  for (const [type, extension] of [
    ['invitae', '.xml'], ['ped', '.ped'], ['GA4GH', '.json'], ['canrisk', '.txt'],
    ['svg', '.svg'], ['png', '.png'], ['pdf', '.pdf']
  ]) {
    await page.evaluate(() => editor.getExportSelector().show());
    assert.match(await input.inputValue(), /^OPX-\d{4}-\d{2}-\d{2}$/);
    await input.fill(name + '.XML');
    await page.locator('input[name="export-type"][value="' + type + '"]').click();
    assert.equal(await input.inputValue(), name);
    assert.equal(await page.locator('#export-extension').textContent(), extension);
    if (type === 'canrisk') await page.locator('#canrisk-target').selectOption({ index: 0 });
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      type === 'invitae' ? input.press('Enter') : page.locator('#export_button').click()
    ]);
    assert.equal(download.suggestedFilename(), name + extension);
    assert.equal(await download.failure(), null);
  }
  assert.deepEqual(errors, []);
});

test('mobile export starts fresh after cancellation and uses the suggested name when blank', async t => {
  const browser = await launch(t);
  const { page, errors } = await openTrio(browser, 'en');
  await page.setViewportSize({ width: 375, height: 740 });
  const input = page.getByLabel('File name:', { exact: true });
  await page.evaluate(() => editor.getExportSelector().show());
  const suggested = await input.inputValue();
  await input.fill('Previous family');
  await page.locator('.import-selector:visible input[name="cancel"]').click();
  await page.evaluate(() => editor.getExportSelector().show());
  assert.equal(await input.inputValue(), suggested);
  await input.fill('  ');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#export_button').click()]);
  assert.equal(download.suggestedFilename(), suggested + '.xml');
  assert.deepEqual(errors, []);
});

test('import and export translate labels without changing PED identifiers, CanRisk names or PDF settings', async t => {
  const browser = await launch(t);
  const ped = 'FAM Consultand Left Right 2 2\nFAM Left 0 0 1 1\nFAM Right 0 0 2 1';
  const instructions = (await readFile(new URL('LLMInstructions.md', root), 'utf8')).replace(/\r\n/g, '\n');
  const copies = [];
  for (const lang of ['en', 'pt-BR']) {
    const pt = lang === 'pt-BR';
    const { page, errors } = await openTrio(browser, lang);
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: {
        async writeText(text) { window.copiedText = text; }
      } });
      editor.getImportSelector().show();
    });
    const input = page.getByLabel(pt ? 'Importar dados:' : 'Import data:', { exact: true });
    await input.fill(ped);
    await page.locator('.llm-btn-copy').click();
    assert.equal(await page.evaluate(() => window.copiedText), instructions);
    assert.equal((await page.locator('.llm-btn-copy').textContent()).trim(), pt ? 'Copiado!' : 'Copied!');
    await page.locator('[name="select-type"][value="ped"]').check();
    assert.equal(await input.inputValue(), ped);
    assert.equal(await page.locator('#import_button').inputValue(), pt ? 'Importar' : 'Import');
    await page.locator('#import_button').click();
    await page.evaluate(() => editor.getExportSelector().show());
    await page.locator('[name="export-type"][value="ped"]').check();
    assert.equal(await page.locator('[name="ped-options"]:checked').inputValue(), 'external');
    await page.locator('#copy_button').click();
    const copied = await page.evaluate(() => window.copiedText);
    assert.match(copied, /\bConsultand\s+Left\s+Right\b/);
    copies.push(copied);

    const name = 'Consultand - Positive test';
    await page.evaluate(name => {
      editor.getNode(editor.getGraph().getProbandId()).setName(name);
      editor.getExportSelector().show();
    }, name);
    await page.locator('[name="export-type"][value="canrisk"]').check();
    assert.ok((await page.locator('#canrisk-target').textContent()).includes(name));
    assert.ok((await page.locator('#canrisk-checklist').textContent()).includes(
      pt ? 'Informe a idade atual' : 'Add current age'));
    await page.locator('[name="export-type"][value="pdf"]').check();
    for (const [select, value, expected] of [
      ['pdf-page-size', 'LETTER', pt ? 'Carta' : 'Letter'],
      ['pdf-page-orientation', 'portrait', pt ? 'Retrato' : 'Portrait'],
      ['pdf-legend-pos', 'BottomLeft', pt ? 'Inferior esquerdo' : 'Bottom Left']
    ]) {
      const control = page.locator('select[name="' + select + '"]');
      await control.selectOption(value);
      assert.equal(await control.inputValue(), value);
      assert.equal(await control.locator('option:checked').textContent(), expected);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  assert.equal(copies[0], copies[1]);
});

test('Portuguese import prompts preserve the literal file name and malformed input', async t => {
  const browser = await launch(t);
  const { page, errors } = await openTrio(browser, 'pt-BR');
  const fileName = 'Consultand $& {file}.xml';
  const confirm = page.waitForEvent('dialog');
  const drop = page.evaluate(name => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['<tree/>'], name));
    document.querySelector('#work-area').dispatchEvent(new DragEvent('drop', { dataTransfer: transfer }));
  }, fileName);
  const question = await confirm;
  await question.dismiss();
  await drop;
  assert.equal(question.message(), 'Importar o heredograma de "' + fileName + '"?\n\nIsso substituirá o heredograma atual.');

  await page.evaluate(() => editor.getImportSelector().show());
  await page.locator('[name="select-type"][value="ped"]').check();
  await page.locator('#import').fill('Consultand Positive test');
  const alert = page.waitForEvent('dialog');
  const submit = page.locator('#import_button').click();
  const error = await alert;
  await error.dismiss();
  await submit;
  assert.equal(error.message(), 'Erro ao importar o heredograma: A linha não tem colunas suficientes: [Consultand Positive test]');
  assert.deepEqual(errors, []);
});

test('cascade controls, model import and chart legend use localized labels and stable data', async t => {
  const browser = await launch(t);
  const finding = 'GBA1 RecNciI · Positive test';
  let englishState;
  for (const lang of ['en', 'pt-BR']) {
    const pt = lang === 'pt-BR';
    const { page, errors } = await openTrio(browser, lang);
    await page.evaluate(() => editor.getCascadeTestingDialog().show());
    const mode = page.locator('#cascade-mode');
    assert.equal(await mode.locator('[value="AR"]').textContent(), pt ? 'Autossômica recessiva' : 'Autosomal recessive');
    await mode.selectOption('AR');
    await page.locator('#cascade-finding').fill(finding);
    await page.locator('#cascade-genotype').selectOption('biallelic');
    await page.locator('.cascade-fit-head .cascade-help').click();
    assert.match(await page.locator('.cascade-help-bubble').innerText(),
      pt ? /Cada padrão tem o mesmo peso/ : /Each mode has equal weight/);
    await page.locator('.cascade-topline span').first().click();
    const categories = await page.locator('#cascade-preset-select optgroup').evaluateAll(groups => groups.map(g => g.label));
    assert.ok(categories.includes(pt ? 'Câncer hereditário' : 'Hereditary cancer'));
    assert.ok(categories.every(label => !label.startsWith('cascadeCategory.')));

    const message = page.waitForEvent('dialog');
    await page.locator('.cascade-model-file-input').setInputFiles({
      name: 'model.json', mimeType: 'application/json', buffer: Buffer.from('{')
    });
    const warning = await message;
    await warning.dismiss();
    assert.match(warning.message(), pt ? /JSON inválido/ : /not valid JSON/);

    const state = await page.evaluate(() => editor.getCascadeTestingDialog().getPedigreeState());
    assert.equal(state.mode, 'AR');
    assert.equal(state.indexGenotype, 'biallelic');
    assert.equal(state.finding, finding);
    if (pt) assert.deepEqual(state, englishState);
    else englishState = state;
    await page.locator('.cascade-primary').click();
    const legend = await page.locator('.cascade-chart-legend').innerText();
    assert.match(legend, pt ? /Caso índice/ : /Index/);
    assert.match(legend, pt ? /1º grau/ : /1st degree/);
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test('shortcuts and search translate feedback while preserving names, ancestry and filter codes', async t => {
  const browser = await launch(t);
  for (const lang of ['en', 'pt-BR']) {
    const pt = lang === 'pt-BR';
    const { page, errors } = await openTrio(browser, lang);
    const id = await page.evaluate(() => {
      const id = editor.getGraph().getProbandId();
      const person = editor.getNode(id);
      person.setFirstName('Consultand');
      person.setAncestry(['Positive test']);
      const graph = editor.getGraph();
      const parent = graph.DG.GG.getParents(id)[0];
      editor.getNode(parent).setAncestry(['Ashkenazi Jewish']);
      return id;
    });
    await page.keyboard.press('d');
    const feedback = await page.locator('.shortcut-toast').textContent();
    assert.match(feedback, pt ? /^Consultand .*: falecido$/ : /^Consultand .*: deceased$/);
    assert.equal(await page.evaluate(id => editor.getNode(id).getLifeStatus(), id), 'deceased');
    await page.keyboard.press('?');
    assert.equal(await page.locator('.shortcuts-list kbd').first().textContent(), 'P');
    assert.equal(await page.locator('.shortcuts-list dd').first().textContent(), pt ? 'Adicionar pais' : 'Add parents');
    await page.locator('.shortcuts-close-btn').click();

    await page.keyboard.press('/');
    assert.equal(await page.locator('.search-panel-title').textContent(), pt ? 'Buscar pessoas' : 'Find people');
    await page.locator('.search-field').selectOption('ancestry');
    const value = page.locator('.search-value');
    assert.equal(await value.locator('[value="Ashkenazi Jewish"]').textContent(), pt ? 'Judaica asquenaze' : 'Ashkenazi Jewish');
    assert.equal(await value.locator('[value="Positive test"]').textContent(), 'Positive test');
    await value.selectOption('Positive test');
    await page.waitForFunction(id => editor.getSearchPanel()._results[0] === id, id);
    assert.equal(await page.locator('.search-result-name').textContent(), 'Consultand');
    assert.equal(await page.locator('.search-count').textContent(), pt ? '1 de 3 pessoas' : '1 of 3 people');
    assert.deepEqual(await page.evaluate(() => editor.getSearchPanel()._results), [id]);
    await page.locator('.search-panel-close').click();
    assert.equal(await page.locator('.search-chart-legend-text').textContent(),
      pt ? 'Busca: 1 pessoa encontrada' : 'Search: 1 person found');
    await page.getByRole('button', { name: pt ? 'Editar busca' : 'Edit search', exact: true }).click();
    await page.locator('.search-preset').last().click();
    assert.equal(await page.locator('.search-op').inputValue(), 'ancestor');
    assert.equal(await page.locator('.search-count').textContent(), pt ? '2 de 3 pessoas' : '2 of 3 people');
    await page.evaluate(() => {
      editor.getSearchPanel().clear();
      editor.getSearchPanel().close();
      document.getElementById('action-focus-mode').click();
    });
    const focus = page.locator('.focus-person-select');
    assert.equal(await focus.getAttribute('aria-label'), pt ? 'Pessoa em foco' : 'Focused person');
    assert.match(await focus.locator('[value="' + id + '"]').textContent(), /Consultand/);
    const first = page.locator('.focus-degree-btn').first();
    assert.equal(await first.getAttribute('title'), pt ? 'Até 1º grau' : 'Up to 1st degree');
    await first.click();
    assert.equal(await page.evaluate(() => editor.getGraph().getFocusMode().maxDegree), 1);
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test('split and merge localize previews and errors without rewriting names or imported lines', async t => {
  const browser = await launch(t);
  for (const lang of ['en', 'pt-BR']) {
    const pt = lang === 'pt-BR';
    const { page, errors } = await openTrio(browser, lang);
    const pedigree = await page.evaluate(() => {
      const graph = editor.getGraph();
      document.fire('pedigree:node:setproperty', { nodeID: graph.getProbandId(), properties: { setFirstName: 'Consultand' } });
      editor.getSplitMergeDialog().show();
      return JSON.stringify(graph.toCollapsedSerialization());
    });
    const input = page.locator('.splitmerge-text');
    const read = page.getByRole('button', { name: pt ? 'Ler heredograma' : 'Read pedigree', exact: true });
    await input.fill('Consultand Positive test');
    await read.click();
    assert.equal(await page.locator('.splitmerge-status').textContent(), pt
      ? 'Não foi possível ler este heredograma: A linha não tem colunas suficientes: [Consultand Positive test]'
      : 'Could not read this pedigree: Input line has not enough columns: [Consultand Positive test]');
    await input.fill(pedigree);
    await read.click();
    assert.equal(await page.locator('.splitmerge-status').textContent(),
      pt ? '3 pessoas lidas do outro heredograma.' : '3 people read from the other pedigree.');
    assert.equal(await page.locator('[name="splitmerge-linktype"]:checked').inputValue(), 'same');
    for (const label of await page.locator('.splitmerge-link .splitmerge-combo-input').evaluateAll(inputs => inputs.map(i => i.value))) {
      assert.match(label, /Consultand/);
    }
    const alert = page.waitForEvent('dialog');
    const merge = page.locator('.splitmerge-link input[type="button"]').click();
    const error = await alert;
    await error.dismiss();
    await merge;
    assert.match(error.message(), pt ? /As duas cópias desta pessoa têm pais/ : /Both copies of this person have parents/);
    await page.locator('.splitmerge-tab').last().click();
    await page.locator('[name="splitmerge-mode"][value="descendants"]').check();
    assert.equal(await page.locator('.splitmerge-preview').textContent(),
      pt ? 'Mantém 1 de 3 pessoas: Consultand' : 'Keeps 1 of 3 people: Consultand');
    await page.locator('.splitmerge-split input[type="button"]').first().click();
    assert.equal(await page.evaluate(() => editor.getGraph().toCollapsedSerialization().length), 1);
    await page.evaluate(() => editor.getSplitMergeDialog().show('merge'));
    await input.fill(pedigree);
    await read.click();
    await page.locator('.splitmerge-link input[type="button"]').click();
    assert.equal(await page.evaluate(() => editor.getGraph().toCollapsedSerialization().length), JSON.parse(pedigree).length);
    assert.equal(await page.evaluate(() => editor.getNode(editor.getGraph().getProbandId()).getName()), 'Consultand');
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test('chart headers and notes preserve literal text through history restore and CSV export', async t => {
  const browser = await launch(t);
  const title = 'Consultand $& {p}';
  const note = 'Positive test · GBA1 RecNciI';
  for (const lang of ['en', 'pt-BR']) {
    const pt = lang === 'pt-BR';
    const { page, errors } = await openTrio(browser, lang);
    await page.evaluate(() => {
      editor.getHistory().setAuthor('Left');
      editor.getPedigreeHeader().show();
    });
    const fields = page.locator('.pedigree-info-input');
    assert.equal(await page.locator('.pedigree-info-label').first().textContent(), pt ? 'Título' : 'Title');
    await fields.nth(0).fill(title);
    await fields.nth(1).fill('Positive test');
    assert.equal(await fields.nth(2).inputValue(), 'Left');
    await fields.nth(3).fill('2026-10-29');
    await fields.nth(4).fill('Family history summary');
    await page.getByRole('button', { name: pt ? 'Salvar' : 'Save', exact: true }).click();
    assert.equal(await page.locator('.pedigree-header-title').textContent(), title);
    assert.equal(await page.locator('.pedigree-header-sub').textContent(), pt
      ? 'Família: Positive test · 29/10/2026 · Left' : 'Family: Positive test · 29 Oct 2026 · Left');
    assert.equal(await page.locator('.pedigree-header-notes').textContent(), 'Family history summary');

    await page.evaluate(() => editor.getAnnotationLayer().addNote());
    assert.equal(await page.locator('.annotation-editor-title').textContent(), pt ? 'Nova nota' : 'New note');
    const text = page.locator('.annotation-editor-text');
    await text.fill(note);
    await text.press('Control+Enter');
    assert.equal(await page.locator('text[data-opx-annotation]').textContent(), note);
    await page.evaluate(() => editor.getAnnotationLayer().openEditor(editor.getPedigreeInfo().get().annotations[0].id));
    assert.equal(await text.inputValue(), note);
    await text.fill('Consultand');
    await page.locator('.annotation-editor-btn.is-primary').click();
    await page.evaluate(() => editor.getHistory().show());
    const added = pt ? 'Adicionou uma nota no heredograma' : 'Added a note on the chart';
    const item = page.locator('.history-item').filter({ hasText: added });
    await item.getByRole('button', { name: pt ? 'Restaurar' : 'Restore' }).click();
    assert.equal(await page.evaluate(() => editor.getPedigreeInfo().get().annotations[0].text), note);
    assert.equal(await page.locator('.pedigree-header-title').textContent(), title);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.history-buttons .secondary').click()
    ]);
    const csv = (await readFile(await download.path(), 'utf8')).trimStart();
    assert.ok(csv.startsWith(pt ? 'Data,Hora,Autor,Ação,Alteração' : 'Date,Time,Author,Action,Change'));
    assert.ok(csv.includes(',Left,' + (pt ? 'alteração' : 'change') + ',' + added));
    assert.match(csv, pt ? /,Left,restauração,Restaurou a versão de/ : /,Left,restore,Restored the version from/);
    assert.ok(!csv.includes(note));
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test('family summaries, history and relative controls keep clinical data separate from labels', async t => {
  const browser = await launch(t);
  for (const lang of ['en', 'pt-BR']) {
    const pt = lang === 'pt-BR';
    const { page, errors } = await openTrio(browser, lang);
    const history = await page.evaluate(() => {
      const nodeID = editor.getGraph().getProbandId();
      const change = properties => document.fire('pedigree:node:setproperty', { nodeID, properties });
      change({ setFirstName: 'Consultand $& {f}' });
      change({ setAncestry: ['Ashkenazi Jewish', 'Left'] });
      change({ setComments: 'Positive test' });
      editor.getFamilySummaryDialog().show();
      return editor.getHistory().getEntries().map(entry => entry.text);
    });
    const ancestry = pt ? 'Judaica asquenaze, Left' : 'Ashkenazi Jewish, Left';
    const changed = pt ? 'Alterou ancestralidade de' : 'Changed ancestry of';
    assert.ok(history.some(line => line.startsWith(changed + ' Consultand $& {f}') && line.endsWith(ancestry)));
    assert.ok(history.every(line => !line.includes('Positive test')));
    assert.equal(await page.locator('.summary-label').textContent(), pt ? 'Parentes' : 'Relatives');
    await page.locator('.summary-select').selectOption('99');
    const include = page.getByRole('checkbox', { name: pt ? 'Incluir o probando' : 'Include the proband' });
    await include.check();
    const text = await page.locator('.summary-text').inputValue();
    assert.ok(text.includes('Consultand $& {f}, ' + ancestry + ', Positive test'));
    await include.uncheck();
    assert.ok(!(await page.locator('.summary-text').inputValue()).includes('Consultand'));
    assert.equal(await page.locator('.node-type-M').first().getAttribute('title'),
      pt ? 'Criar uma pessoa do sexo masculino' : 'Create a person of male gender');
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test('label options and template descriptions localize without changing settings or template data', async t => {
  const browser = await launch(t);
  const records = [];
  for (const lang of ['en', 'pt-BR']) {
    const { page, errors } = await openTrio(browser, lang);
    const pt = lang === 'pt-BR';
    assert.equal(await page.locator('.pan-home').getAttribute('title'), pt ? 'Centralizar no probando' : 'Center on proband');
    assert.equal(await page.locator('.zoom-in').getAttribute('title'), pt ? 'Aumentar zoom' : 'Zoom in');
    await page.evaluate(() => editor.getLabelOptionsSelector().show());
    const labels = page.locator('.label-options-dialog-content');
    await labels.locator('#select-name-format').selectOption('first_last');
    await labels.locator('#select-variant-format').selectOption('short_protein');
    await labels.locator('#select-chart-diagnoses').selectOption('cancers_only');
    assert.deepEqual(await labels.locator('option:checked').allTextContents(), pt
      ? ['Nome e sobrenome', 'Proteína curta (W402X)', 'Apenas cânceres']
      : ['First & Last Name', 'Short protein (W402X)', 'Cancers only']);
    await labels.locator('.label-options-done-btn').click();
    const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('openpedigree_label_options_v2')));
    assert.equal(settings.nameDisplayFormat, 'first_last');
    assert.equal(settings.shortVariantLabels, true);
    assert.equal(settings.disorderChartMode, 'cancers_only');
    await page.evaluate(() => editor.getTemplateSelector().show());
    const templates = page.locator('.template-picture-container .picture-box');
    assert.equal(await templates.nth(1).getAttribute('title'), pt ? 'Probando com os pais' : 'Proband with parents');
    records.push({ settings, templates: await templates.evaluateAll(items => items.map(item => item.pedigreeData)) });
    assert.deepEqual(errors, []);
    await page.close();
  }
  assert.deepEqual(records[0], records[1]);
});

test('shared children dialog preserves literal names and returns numeric IDs in both languages', async t => {
  const browser = await launch(t);
  for (const lang of ['en', 'pt-BR']) {
    const { page, errors } = await openTrio(browser, lang);
    const pt = lang === 'pt-BR';
    const ids = await page.evaluate(() => {
      const gedcom = [
        '0 HEAD', '0 @I1@ INDI', '1 SEX F', '0 @I2@ INDI', '1 SEX M',
        '0 @I3@ INDI', '1 SEX F', '0 @I4@ INDI', '1 SEX M',
        '0 @F1@ FAM', '1 WIFE @I1@', '1 HUSB @I2@', '1 CHIL @I3@', '1 CHIL @I4@', '0 TRLR'
      ].join('\n');
      editor.getSaveLoadEngine().createGraphFromImportData(gedcom, 'gedcom', {}, false, true);
      const parentID = 0;
      const childrenIDs = editor.getGraph().getAllChildren(parentID);
      editor.getNode(parentID).setFirstName('Consultand <b>Left</b>');
      editor.getNode(childrenIDs[0]).setFirstName('Positive test <i>Left</i>');
      editor.getSharedChildrenDialog().show({
        parentID, childrenIDs,
        onConfirm: ids => { window.selectedChildren = ids; }
      });
      return childrenIDs;
    });
    const form = page.locator('.shared-children-dialog-content');
    assert.equal(await form.locator('.shared-children-intro strong').textContent(), 'Consultand <b>Left</b>');
    assert.equal(await form.locator('.shared-child-name').first().textContent(), 'Positive test <i>Left</i> (ID: ' + ids[0] + ')');
    assert.equal(await form.locator('.shared-children-count').textContent(), pt ? '2 filhos' : '2 children');
    await form.getByText(pt ? 'Desmarcar tudo' : 'Deselect All', { exact: true }).click();
    await form.locator('.shared-child-row').first().click();
    await form.locator('.shared-children-confirm-btn').click();
    assert.deepEqual(await page.evaluate(() => window.selectedChildren), [ids[0]]);
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test('GEDCOM warnings preserve the reported version and allow the import to continue', async t => {
  const browser = await launch(t);
  const { page, errors } = await openTrio(browser, 'pt-BR');
  const messages = [];
  page.on('dialog', async dialog => {
    messages.push(dialog.message());
    await dialog.accept();
  });
  for (const version of ['5.5', '5.5.1', '7.0 Consultand $&']) {
    const imported = await page.evaluate(version => {
      const gedcom = [
        '0 HEAD', '1 GEDC', '2 VERS ' + version,
        '0 @I1@ INDI', '1 SEX F', '0 @I2@ INDI', '1 SEX M',
        '0 @F1@ FAM', '1 WIFE @I1@', '1 HUSB @I2@', '0 TRLR'
      ].join('\n');
      return editor.getSaveLoadEngine().createGraphFromImportData(gedcom, 'gedcom', {}, false, true);
    }, version);
    assert.equal(imported, true);
    if (version.startsWith('7')) {
      assert.match(messages.shift(), /^Versão do GEDCOM incompatível \[7\.0 Consultand \$&\]/);
    }
    assert.match(messages.shift(), /^O editor ainda não aceita famílias sem filhos/);
    assert.deepEqual(messages, []);
  }
  assert.deepEqual(errors, []);
});

test('Portuguese FHIR and GEDCOM errors preserve parser details and the rejected input line', async t => {
  const browser = await launch(t);
  const { page, errors } = await openTrio(browser, 'pt-BR');
  const messages = [];
  page.on('dialog', async dialog => {
    messages.push(dialog.message());
    await dialog.accept();
  });
  const parserDetail = await page.evaluate(() => {
    try { JSON.parse('<'); } catch (error) { return String(error); }
  });
  for (const [type, input, expected] of [
    ['GA4GH', '{}', 'O JSON não está no formato esperado.'],
    ['GA4GH', '<', 'JSON inválido. ' + parserDetail],
    ['gedcom', '0 HEAD\n3 NOTE Positive test $&', 'O GEDCOM saltou um ou mais níveis na linha: [3 NOTE Positive test $&]']
  ]) {
    const imported = await page.evaluate(([type, input]) =>
      editor.getSaveLoadEngine().createGraphFromImportData(input, type, {}, false, true), [type, input]);
    assert.equal(imported, false);
    assert.equal(messages.shift(), 'Erro ao importar o heredograma: ' + expected);
  }
  assert.deepEqual(messages, []);
  assert.deepEqual(errors, []);
});
