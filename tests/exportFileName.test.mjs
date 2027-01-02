import test from 'node:test';
import assert from 'node:assert/strict';
import { exportBaseName, exportExtensions } from '../src/script/model/exportFileName.ts';

test('an export uses only the extension of the selected format', () => {
  for (const ext of Object.values(exportExtensions)) {
    assert.equal(exportBaseName(' Famílias 1.2' + ext.toUpperCase() + ' '), 'Famílias 1.2');
  }
  assert.equal(exportBaseName('Consultand.xml.PDF'), 'Consultand');
  assert.equal(exportBaseName('Positive test & RecNciI'), 'Positive test & RecNciI');
});

test('export names handle empty input, path characters and reserved device names', () => {
  for (const input of ['', '   ', '...', '.xml', ' .png. ']) assert.equal(exportBaseName(input), '');
  assert.equal(exportBaseName('A/B\\C:01?'), 'A_B_C_01_');
  assert.equal(exportBaseName('con.xml'), '_con');
  assert.equal(exportBaseName('LPT1.v2'), '_LPT1.v2');
});
