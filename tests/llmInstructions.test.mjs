import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import defaultInstructions, { LLM_INSTRUCTIONS } from '../src/script/llmInstructionsContent.js';

const md = fs.readFileSync(new URL('../LLMInstructions.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('llmInstructionsContent.js is strictly synchronized with LLMInstructions.md', () => {
  assert.equal(LLM_INSTRUCTIONS, md);
  assert.equal(defaultInstructions, md);
});

test('LLMInstructions.md documents structured <condition_tests> right after <attrib_data/>', () => {
  const attribIdx = md.indexOf('<attrib_data/>');
  const testsIdx = md.indexOf('<condition_tests>', attribIdx);
  const siblingsIdx = md.indexOf('<siblings>', attribIdx);
  assert.ok(attribIdx !== -1 && testsIdx > attribIdx && testsIdx < siblingsIdx,
    '<condition_tests> must appear right after <attrib_data/> and before <siblings> in the <indi> template');

  for (const token of [
    'testType',
    'zygosity',
    'classification',
    'value',
    'transcript',
    'variant',
    'protein',
    'method',
    'company',
    'date',
    'comment',
    '"targeted"',
    '"cytogenetics"',
    '"het"',
    '"hom"',
    '"hemi"',
    '"mosaic"',
    '"DECLINED"',
    'never had genetic testing',
    'c.644A&gt;G',
    'p.Asn215Ser',
    'Sanger sequencing'
  ]) {
    assert.ok(md.includes(token), `LLMInstructions.md should document ${token}`);
  }
});

test('LLMInstructions.md keeps structured genotypes out of <comments> and clarifies telegraphic kinship', () => {
  assert.ok(!md.includes('GBA1:N215S/N215S'), 'legacy genotype-in-comments example must be removed');
  assert.match(md, /never in `<comments>`/i);
  assert.match(md, /Partner aged 31\. Two sons aged 6 and 3\./);
  assert.match(md, /immediately preceding relative/i);
});
