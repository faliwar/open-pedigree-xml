import test from 'node:test';
import assert from 'node:assert/strict';
import { P, carrier, close } from './helpers.mjs';
import { familialScope, molecularEvidence } from '../src/script/model/cascadeMolecularEvidence.ts';

import { rec, A, B, C, negative, defaultModel, childPed, sibPed, dialog } from './cascadeMolecularFixture.mjs';

test('unrelated negative and generic marks never alter familial risk or preselect as already tested', () => {
  for (const records of [[],[rec('BRCA1','c.1A>G','NEG')],[rec('MYBPC3','','NEG')]]) {
    const {d,run,model} = dialog(childPed,1,{1:[A],3:records},{evaluated:{3:'-'},carriers:{3:'carrier'}});
    close(assert,carrier(run(),3),.5);
    assert.equal(d._evidenceCounts.ignored,1);
    d._getModel=()=>model;
    assert.equal(d._getPersonInfo(3).tested,false);
  }
});

test('another variant in same gene, another transcript, or benign result does not confirm or exclude familial copy', () => {
  for (const other of [rec('MYBPC3','c.101A>G'),rec('MYBPC3','c.100A>G','P',{transcript:'NM_000001.1'}),rec('MYBPC3','c.100A>G','B')]) {
    close(assert,carrier(dialog(childPed,1,{1:[A],3:[other]}).run(),3),.5);
  }
  close(assert,carrier(dialog(childPed,1,{1:[A],3:[A]}).run(),3),1);
  close(assert,carrier(dialog(childPed,1,{1:[A],3:[negative(A)]}).run(),3),0);
});

test('screening requires explicit coverage and both performance values: Ogino & Wilson CF example', () => {
  const index = {...B,zygosity:'hom'};
  const tests = {3:[index],4:[rec('CFTR','','NEG')]};
  const model={usePhenotypes:true,unrecordedUnaffected:true,screenSensitivity:90,screenSpecificity:100};
  const base={mode:'AR',genotype:'biallelic',model};
  close(assert,carrier(dialog(sibPed,3,tests,base).run(),4),2/3);
  close(assert,carrier(dialog(sibPed,3,tests,{...base,model:{...model,useGeneScreening:true,screenSensitivity:null}}).run(),4),2/3);
  close(assert,carrier(dialog(sibPed,3,tests,{...base,model:{...model,useGeneScreening:true}}).run(),4),1/6);
});

test('compound index: negative for one allele leaves the other at 50%, even with phase unrecorded', () => {
  const tests={3:[B,C],4:[negative(B)]};
  const {d,run,model}=dialog(sibPed,3,tests,{mode:'AR',genotype:'biallelic',model:{usePhenotypes:true,unrecordedUnaffected:true}});
  for (const exact of [true,false,undefined]) {
    const r=run({exact}); close(assert,carrier(r,4),.5); close(assert,r.probs[4][3],0); close(assert,r.ibd,0);
  }
  d._getModel=()=>model;
  assert.equal(d._getPersonInfo(4).tested,false,'one allele tested does not settle both');
  const both = dialog(sibPed,3,{3:[B,C],4:[negative(B),negative(C)]},{mode:'AR',genotype:'biallelic'});
  close(assert,carrier(both.run(),4),0);
});

test('compound phase is weighted jointly across all observations, with six-state likelihoods', () => {
  const scope = familialScope([B,C],'',true);
  const model={...defaultModel};
  assert.deepEqual(molecularEvidence([negative(B)],scope,model).likelihood,[1,0,1,0,0,1]);
  assert.deepEqual(molecularEvidence([negative(C)],scope,model).likelihood,[1,1,0,0,1,0]);
  const people={...sibPed,5:P('F'),6:P('F',4,5)};
  const {run}=dialog(people,3,{1:[B],2:[C],3:[B,C],4:[negative(B)],6:[C]},{mode:'AR',genotype:'biallelic'});
  const r=run();
  close(assert,carrier(r,4),1); close(assert,carrier(r,6),1);
  close(assert,r.probs[1][1],1); close(assert,r.probs[2][2],1);
});

test('duplicate test records do not increase certainty; conflicting results do not silently select one', () => {
  const scope=familialScope([A],'',false), model={...defaultModel,testSensitivity:90,testSpecificity:95};
  assert.deepEqual(molecularEvidence([negative(A),negative(A)],scope,model),molecularEvidence([negative(A)],scope,model));
  assert.equal(molecularEvidence([A,negative(A)],scope,model).conflict,true);
  assert.equal(molecularEvidence([A,negative(A)],scope,model).used,false);
  assert.equal(familialScope([B,C],'',false),null);
  assert.equal(familialScope([B],'',true),null);
});

test('perfect test and contradictory certain genotype returns warning, not a confident result', () => {
  const M={1:P('M'),2:P('F'),3:P('M',1,2),4:P('F',1,2)};
  const v=rec('MT-TL1','m.3243A>G');
  const {run}=dialog(M,3,{3:[v],4:[negative(v)]},{mode:'MT'});
  for (const exact of [true,false]) assert.ok(run({exact}).warning);
});

test('manual finding must agree with the index variant; protein-only and transcript conflicts stay unscoped', () => {
  assert.equal(familialScope([A],'MYBPC3 c.101A>G',false),null);
  assert.equal(familialScope([A],'BRCA1',false),null);
  assert.equal(familialScope([rec('MYBPC3','p.Arg50Ter')],'',false),null);
  assert.equal(familialScope([A],'MYBPC3 c.100A>G',false).alleles.length,1);
  assert.equal(familialScope([B,{...C,transcript:'NM_000492.4'}],'',true),null);
});

test('an explicit conflicting gene or second allele cannot be overridden by one HGVS match', () => {
  assert.equal(familialScope([A],'BRCA1 c.100A>G',false),null);
  assert.equal(familialScope([B,C],'CFTR c.200C>T c.999G>T',true),null);
  assert.equal(familialScope([B,C],'CFTR c.200C>T c.300G>A',true).compound,true);
  assert.equal(familialScope([A],'c.100A>G',false).alleles[0],A);
});

test('targeted positive and negative posteriors use different sensitivity and specificity', () => {
  for (const [result,p] of [[A,.9/(.9+.05)],[negative(A),.1/(.1+.95)]]) {
    const {run} = dialog(childPed,1,{1:[A],3:[result]},{model:{testSensitivity:90,testSpecificity:95}});
    for (const exact of [false,true]) close(assert,carrier(run({exact}),3),p);
  }
});

test('compound phase integration retains relative weights after joint underflow', () => {
  const {run} = dialog(sibPed,3,{3:[B,C]},{mode:'AR',genotype:'biallelic'});
  for (const exact of [false,true]) {
    const r = run({exact,likelihood:{1:[0,3e-200,1e-200,0,0,0],2:[0,1e-200,1e-200,0,0,0],4:[1,1,0,0,1,0]}});
    assert.equal(r.warning,'');
    close(assert,r.logEvidenceLikelihood,2*Math.log(1e-200));
    close(assert,r.probs[4][1],.375);
    close(assert,r.probs[4][2],.125);
  }
});

test('an unscoped targeted negative never becomes a whole-gene screen through capitalization', () => {
  const scope = familialScope([A], '', false);
  const model = {...defaultModel, useGeneScreening:true, screenSensitivity:90, screenSpecificity:100};
  for (const testType of ['targeted', 'Targeted', ' TARGETED ']) {
    const test = rec(A.gene, '', 'NEG', {testType});
    assert.equal(molecularEvidence([test], scope, model).used, false);
    assert.equal(molecularEvidence([{...test,variant:A.variant}], scope, model).used, true);
  }
});

test('English and Portuguese produce identical molecular evidence and posterior probabilities', t => {
  const previous = document.documentElement;
  t.after(() => { document.documentElement = previous; });
  function evaluate(lang) {
    document.documentElement = { getAttribute: () => lang };
    const allele = rec('GBA1', 'c.[1448T>C;1483G>C;1497G>C]', 'P', { protein: 'RecNciI' });
    const other = rec('GBA1', 'c.1226A>G');
    const { d, run } = dialog(sibPed, 3, { 3: [allele, other], 4: [negative(allele)] },
      { mode: 'AR', genotype: 'biallelic', model: { usePhenotypes: true, unrecordedUnaffected: true } });
    const result = run();
    close(assert, carrier(result, 4), 0.5);
    return { probs: result.probs, logLikelihood: result.logEvidenceLikelihood, counts: d._evidenceCounts };
  }
  assert.deepEqual(evaluate('en'), evaluate('pt-BR'));
});
