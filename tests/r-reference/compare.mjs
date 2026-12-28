// Run the independently implemented R reference at test time; fail on missing
// packages or disagreement. No R code is shipped with the browser bundle.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { P, makeGraph, carrier } from '../helpers.mjs';
import { dialog, rec, A, B, C, negative, childPed, sibPed } from '../cascadeMolecularFixture.mjs';
import { makeInbreeding } from '../../src/script/model/kinship.js';

const script = fileURLToPath(new URL('./reference.R', import.meta.url));
const ref = spawnSync(process.env.RSCRIPT || 'Rscript',['--vanilla',script],{encoding:'utf8',maxBuffer:4*1024*1024});
if (ref.error || ref.status !== 0) throw new Error('R reference failed: ' + (ref.error || ref.stderr || ref.stdout));
const r = JSON.parse(ref.stdout);
console.log('R package versions:', JSON.stringify(r.versions));
const diffs = [];
function compare(label,actual,expected) {
  assert.ok(Number.isFinite(actual) && Number.isFinite(expected), label);
  const delta=Math.abs(actual-expected);
  diffs.push(delta);
  assert.ok(delta <= 1e-10, label+': OPX='+actual+', R='+expected+', delta='+delta);
}
const ad = (tests, opts={}) => carrier(dialog(childPed,1,{1:[A],3:tests},opts).run(),3);
const ar = (tests,opts={}) => dialog(sibPed,3,tests,{mode:'AR',genotype:'biallelic',...opts});
compare('AD unrelated negative',ad([rec('BRCA1','c.1G>A','NEG')],{evaluated:{3:'-'}}),r.AD_unrelated);
compare('AD other allele',ad([rec('MYBPC3','c.101A>G')]),r.AD_other_variant);
compare('AD exact positive',ad([A]),r.AD_target_positive);
compare('AD exact negative',ad([negative(A)]),r.AD_target_negative);
compare('AD sensitivity 90%, specificity 95%',ad([negative(A)],{model:{testSensitivity:90,testSpecificity:95}}),r.AD_imperfect_negative);
const phenotype = {usePhenotypes:true,unrecordedUnaffected:true};
const CF = {...B,zygosity:'hom'};
compare('CF healthy sibling',carrier(ar({3:[CF],4:[rec('CFTR','','NEG')]},{model:phenotype}).run(),4),r.CF_prior);
compare('Ogino & Wilson CF negative screen',carrier(ar({3:[CF],4:[rec('CFTR','','NEG')]},{model:{...phenotype,useGeneScreening:true,screenSensitivity:90,screenSpecificity:100}}).run(),4),r.CF_screen);
const partial = ar({3:[B,C],4:[negative(B)]},{model:phenotype}).run();
compare('Compound partial negative carrier',carrier(partial,4),r.compound_partial);
compare('Compound partial negative two copies',partial.probs[4][3],r.compound_biallelic);
compare('Compound both variants negative',carrier(ar({3:[B,C],4:[negative(B),negative(C)]}).run(),4),r.compound_both_negative);
const joint = dialog({...sibPed,5:P('F'),6:P('F',4,5)},3,{1:[B],2:[C],3:[B,C],4:[negative(B)],6:[C]},{mode:'AR',genotype:'biallelic'}).run();
compare('Compound joint posterior parent',carrier(joint,4),r.compound_joint_parent);
compare('Compound joint posterior descendant',carrier(joint,6),r.compound_joint_child);

const X = {1:P('M'),2:P('F'),3:P('M',1,2),4:P('F',1,2),5:P('M'),6:P('M',5,4),7:P('M',5,4),8:P('M',5,4)};
const v = rec('AR','c.100A>G');
const xlr = dialog(X,3,{3:[v],6:[negative(v)],7:[negative(v)],8:[negative(v)]},{mode:'XLR'}).run();
compare('Ogino & Wilson Kennedy 3 unaffected sons (full penetrance)',carrier(xlr,4),r.XLR_Kennedy);

const Xloop = {1:P('F'),2:P('M'),3:P('M',2,1),4:P('F',2,1),5:P('F',3,4),6:P('M'),7:P('M',6,5)};
for (const mode of ['XLR','XLD']) for (const exact of [true,undefined]) {
  const x = dialog(Xloop,1,{1:[v]},{mode}).run({exact});
  assert.equal(x.approximate.loop,false);
  compare(mode+' homozygous daughter',x.probs[5][3],r.X_homozygote);
  compare(mode+' transmission to grandson',carrier(x,7),r.X_grandson);
}

// With complete XLR penetrance and no phenocopies, only the homozygous
// daughter can express disease. Compare the evidence with pedprobr's P(A/A).
for (const exact of [true,undefined]) {
  const x = dialog(Xloop,1,{}, {mode:'XLR',affected:{5:true},model:{usePhenotypes:true}}).run({exact});
  assert.equal(x.warning,'');
  compare('XLR affected daughter likelihood',x.evidenceLikelihood,r.X_homozygote);
}

const complex = {1:P('M'),2:P('F'),3:P('M',1,2),4:P('F',1,2),5:P('M',3,4),6:P('F',3,4),7:P('F',5,4),8:P('F',5,6),9:P('M',5,6),10:P('M',9,7)};
const calc = makeInbreeding(makeGraph(complex));
for (let i=1;i<=10;i++) {
  compare('F '+i,calc.inbreeding(i),r.F[i-1]);
  for(let j=1;j<=10;j++) compare('phi '+i+':'+j,calc.kinship(i,j),r.phi[i-1][j-1]);
}
for(const exact of [true, undefined]) {
  const loop = dialog(complex,8,{1:[B,negative(C)],2:[C,negative(B)],8:[B,C]},{mode:'AR',genotype:'biallelic'}).run({exact});
  assert.equal(loop.approximate.loop,false,'complex fixture must use exact inference');
  for(let id=1;id<=10;id++) {
    const [z,a,b,two]=loop.probs[id];
    [z,a+b,two].forEach((v,dose)=>compare('Compound consanguineous '+id+' dosage '+dose,v,r.complexCompound[id-1][dose]));
  }
}
console.log(diffs.length+' independent comparisons agreed; maximum |delta|='+Math.max(...diffs).toExponential(3));
