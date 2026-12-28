import test from 'node:test';
import assert from 'node:assert/strict';
import { P, carrier, close } from './helpers.mjs';
import { dialog } from './cascadeMolecularFixture.mjs';

const family = {1:P('M'), 2:P('F'), 3:P('M',1,2), 4:P('M',1,2)};
const scores = fit => Object.fromEntries(fit.ranking.map(r => [r.mode,r.p]));

function brothers() {
  const {d} = dialog(family,3,{}, {realPhenotypes:true,affected:{3:true,4:true}});
  d._setModel('phenocopy',0);
  return d;
}

test('equal evidence gives equal weight to the five automatic modes regardless of grid size', () => {
  const {d} = dialog(family,3,{}, {affected:{3:true,4:true},
    specs:[{condition:null,pen:0,femalePen:0,phenocopy:.2,ageFraction:()=>1}]});
  const fit = d._rankModes();
  assert.equal(fit.informative,true);
  assert.deepEqual(Object.keys(scores(fit)).sort(),['AD','AR','MT','XLD','XLR']);
  for (const r of fit.ranking) close(assert,r.p,.2);
});

test('two affected brothers with unknown parents match analytic transmission likelihoods', () => {
  const d = brothers();
  // Conditional on ascertainment of the index. The common mean penetrance cancels.
  // AD and X-linked: only an inherited index copy can recur through a parent.
  const x = .5 * (1 - (.02 + .15 + 1/3)/3);
  const expected = {AD:.5 * (1 - (.02 + .2 + .5)/3), AR:.25, XLR:x, XLD:x, MT:1};
  const total = Object.values(expected).reduce((a,b)=>a+b,0);
  const fit = d._rankModes();
  for (const [mode,L] of Object.entries(expected)) close(assert,scores(fit)[mode],L/total);
});

test('the same phenotype evidence is used for all candidates, including unaffected parents only on request', () => {
  const d = brothers();
  const baseline = scores(d._rankModes());
  d._model.MT = {usePhenotypes:false,unrecordedUnaffected:true,onsetTo:60};
  assert.deepEqual(scores(d._rankModes()),baseline);
  d._setModel('unrecordedUnaffected',true);
  const p = scores(d._rankModes());
  // The mother carries the MT variant, while neither AR parent is biallelic.
  const pen = [.5,.8,1];
  close(assert,p.MT/p.AR,pen.reduce((s,v)=>s+v*(1-v),0)/(.25*(.5+.8+1)));
  d._setModel('usePhenotypes',false);
  assert.equal(d._rankModes().informative,false);
});

test('an isolated index does not gain evidence from relatives without recorded diagnoses', () => {
  const {d} = dialog(family,3,{}, {realPhenotypes:true,affected:{3:true}});
  assert.equal(d._rankModes().informative,false);
  d._setModel('unrecordedUnaffected',true);
  assert.equal(d._rankModes().informative,true);
});

test('Y-linked transmission remains available manually and outside the automatic scores', () => {
  const {d,run} = dialog({...family,5:P('F',1,2)},1,{}, {mode:'YL',affected:{1:true,3:true}});
  assert.equal(d._rankModes().ranking.some(r=>r.mode==='YL'),false);
  const risks = run();
  close(assert,carrier(risks,3),1);
  close(assert,carrier(risks,5),0);
});

test('a manual consanguinity flag cannot supply an assumed degree of relationship', () => {
  const d = brothers();
  const graph = editor.getGraph();
  const expected = scores(d._rankModes());
  const node = editor.getNode;
  editor.getNode = id => {
    if (id === graph.getParentRelationship(3)) return {getConsanguinity:()=>'Y'};
    return node(id) && Object.assign(node(id), {getX:()=>id*100,getY:()=>id <= 2 ? 100 : 200});
  };
  d._pedigreeDisorders = () => [];
  d._computeRows();
  assert.deepEqual(scores(d._fit),expected);
});

test('calculation errors do not become biological incompatibility or partial rankings', () => {
  const d = brothers();
  const getModel = d._getModel.bind(d);
  d._getModel = mode => {
    const model = getModel(mode);
    if (mode === 'XLD') {
      Object.defineProperty(model,'mutationRatio',{get() { throw new Error('invalid model'); }});
    }
    return model;
  };
  const fit = d._rankModes();
  assert.equal(fit.informative,false);
  assert.deepEqual(fit.ranking,[]);
  assert.match(fit.warning,/Could not calculate/);
});

test('the ranking flags an approximate candidate even when the selected risk is exact', () => {
  const deep = {1:P('M')};
  for (let id=2; id<=13; id++) {
    deep[id]=P('M',id-1,20+id);
    deep[20+id]=P('F');
  }
  const {d,run}=dialog(deep,13,{}, {mode:'MT',realPhenotypes:true,affected:{13:true,12:true}});
  assert.equal(run().approximate.depthLimited,false);
  d._fit=d._rankModes();
  assert.equal(d._fit.informative,true);
  assert.equal(d._fit.approximate,true);
  d._personLabel=()=>'Index';
  assert.match(d._preamble().flat().join(' '),/Approximate compatibility scores/);
  // A zero from an incomplete origin search is insufficient to rule out a mode.
  d._phenotypeSpecs=()=>[{condition:null,pen:0,femalePen:0,phenocopy:0,ageFraction:()=>1}];
  const limited=d._rankModes();
  assert.equal(limited.informative,false);
  assert.match(limited.warning,/Could not calculate/);
  assert.equal(brothers()._rankModes().approximate,false);
});
