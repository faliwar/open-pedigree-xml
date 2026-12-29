// Reproducible, independent cross-validation of the actual cascade evidence
// builder, origin solver, kinship and F. Cases are synthetic: no patient data.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { P, makeGraph } from '../helpers.mjs';
import { dialog, A, B, C, negative } from '../cascadeMolecularFixture.mjs';
import { computeScopedVariantRisks, molecularEvidence } from '../../src/script/model/cascadeMolecularEvidence.ts';
import { makeInbreeding } from '../../src/script/model/kinship.ts';

const seed=0x4f505832;
let state=seed;
function random() {state=(Math.imul(state,1664525)+1013904223)>>>0;return state/2**32;}
const pick = a => a[Math.floor(random()*a.length)];
const fixtures=[], signatures=new Set();
// 48 different ordered pedigree structures; half contain deliberate consanguinity.
// Each model gets 12 without loops and 12 with loops. All are connected and small
// enough for exact enumeration. Topology and clinical observations are seeded.
for (const mode of ['AD','AR']) for(const loop of [false,true]) {
  let count=0;
  while(count<12) {
    const people={1:P('M'),2:P('F'),3:P('M'),4:P('F'),5:P('M',1,2),6:loop?P('F',1,2):P('F',3,4),7:P('F',5,6)};
    if(loop) {people[8]=P('M',3,4);people[9]=P('M',8,7);}
    const n=9+Math.floor(random()*4);
    for(let id=Object.keys(people).length+1;id<=n;id++) {
      const pair=loop?[pick(Object.keys(people).map(Number).filter(k=>people[k].sex==='M')),pick(Object.keys(people).map(Number).filter(k=>people[k].sex==='F'))]:pick([[1,2],[3,4],[5,6]]);
      people[id]=P(pick(['M','F']),...pair);
    }
    const sig=JSON.stringify(people);
    if(signatures.has(sig))continue;
    signatures.add(sig);
    const index=mode==='AD' && count%2===0 ? 1 : 7;
    const founders={1:'1/2',2:mode==='AR'&&loop?'1/3':'1/1',3:'1/1',4:mode==='AR'&&!loop?'1/3':'1/1'};
    const observations={};
    for(const id of Object.keys(people).map(Number).filter(i=>i>4&&i!==index)) {
      const obs={age:pick([10,25,35,50,75]),affected:random()<.35};
      if(random()<.55) obs.test={allele:mode==='AD'?2:pick([2,3]),positive:random()<.4};
      observations[id]=obs;
    }
    fixtures.push({name:mode+'-'+(loop?'loop':'tree')+'-'+(++count),mode,loop,people,index,founders,observations,
      pen:pick([.5,.8,1]),eps:pick([.001,.01,.05,.12]),from:15,to:65,sensitivity:pick([.8,.9,.99]),specificity:pick([.9,.95,.99])});
  }
}
assert.equal(signatures.size,48);
const script=fileURLToPath(new URL('./clipp-reference.R',import.meta.url));
const ref=spawnSync(process.env.RSCRIPT||'Rscript',['--vanilla',script],{encoding:'utf8',input:JSON.stringify(fixtures),maxBuffer:8*1024*1024});
if(ref.error||ref.status!==0)throw Error('clipp reference failed: '+(ref.error||ref.stderr||ref.stdout));
const r=JSON.parse(ref.stdout);
console.log('clipp',r.clippVersion,'R',r.RVersion,'seed',seed,'families',r.families.length);
const rows=[],diffs=[],approx=[];
function compare(f,what,actual,expected,tol=1e-10) {
  const delta=Math.abs(actual-expected);
  assert.ok(Number.isFinite(actual)&&Number.isFinite(expected)&&delta<=tol,f+' '+what+' OPX='+actual+' R='+expected+' delta='+delta);
  diffs.push(delta);rows.push([f,what,actual,expected,delta]);
}
for(let j=0;j<fixtures.length;j++) {
  const f=fixtures[j], expected=r.families[j], isAR=f.mode==='AR', genotype=isAR?'biallelic':'het';
  assert.equal(f.name,expected.name);
  const tests={[f.index]:isAR?[B,C]:[A]},ages={},affected={};
  for(const [id,o] of Object.entries(f.observations)) {
    ages[id]=o.age;affected[id]=o.affected;
    if(o.test) {
      const record=isAR?(o.test.allele===2?B:C):A;
      tests[id]=[o.test.positive?record:negative(record)];
    }
  }
  const x=dialog(f.people,f.index,tests,{mode:f.mode,genotype,ages,affected,realPhenotypes:true,model:{usePhenotypes:true,unrecordedUnaffected:true,penetrance:100*f.pen,femalePen:100*f.pen,phenocopy:100*f.eps,onsetFrom:f.from,onsetTo:f.to,testSensitivity:100*f.sensitivity,testSpecificity:100*f.specificity}});
  const scope=x.d._molecularScope(isAR);
  const baseline={};
  // Condition both programs on identical known founder genotypes. Their model
  // of population risk is otherwise different, because OPX tracks familial copies.
  for(const [id,g] of Object.entries(f.founders)) {
    if(+id===f.index)continue;
    const recs=isAR?(g==='1/2'?[B,negative(C)]:g==='1/3'?[C,negative(B)]:[negative(B),negative(C)]):(g==='1/2'?[A]:[negative(A)]);
    baseline[id]=molecularEvidence(recs,scope,{useTests:true,testSensitivity:100,testSpecificity:100}).likelihood;
  }
  const clinical=x.d._buildEvidence(x.model);
  const evidence={...clinical,...baseline};
  const calculate=(L,exact)=>computeScopedVariantRisks(x.graph,f.index,f.mode,genotype,.005,{deNovo:0,likelihood:L,exact},scope);
  const k=makeInbreeding(x.graph);
  const ids=Object.keys(f.people).map(Number);
  for(const id of ids) {
    compare(f.name,'F '+id,k.inbreeding(id),expected.F[id-1]);
    for(const other of ids)compare(f.name,'phi '+id+':'+other,k.kinship(id,other),expected.phi[id-1][other-1]);
  }
  // The two programs report different absolute likelihood conditioning.
  // Ratios give P(clinical data | index AND known founder genotypes).
  const deltaFor=(result,base,tag,strict)=>{
    assert.ok(!result.warning && !base.warning && base.evidenceLikelihood>0,f.name+' '+tag+' nonzero evidence');
    const lik=result.evidenceLikelihood/base.evidenceLikelihood;
    const check=(what,actual,ref)=>{
      if(strict)compare(f.name,tag+' '+what,actual,ref);
      else {
        assert.ok(Number.isFinite(actual)&&actual>=0&&actual<=1+1e-10,f.name+' approximate '+what);
        approx.push({family:f.name,what,actual,expected:ref,delta:Math.abs(actual-ref)});
      }
    };
    check('likelihood',lik,expected.likelihood);
    if(strict) compare(f.name,tag+' log likelihood',Math.log(lik),expected.logLikelihood);
    for(const id of ids) {
      const [zero,a,b,two]=result.probs[id], [z,one,t]=expected.dosage[id-1];
      check('dose0 '+id,zero,z);check('dose1 '+id,a+b,one);check('dose2 '+id,two,t);
      check('carrier '+id,a+b+two,one+t);
      assert.ok(Math.abs(zero+a+b+two-1)<1e-10);
    }
  };
  for(const [exact,tag] of [[true,'exact'],[undefined,'automatic']]){
    const base=calculate(baseline,exact),result=calculate(evidence,exact);
    assert.equal(result.approximate.loop,false,f.name+' '+tag+' must be exact');
    assert.equal(base.approximate.loop,false,f.name+' '+tag+' baseline must be exact');
    assert.ok(!result.approximate.truncated&&!result.approximate.depthLimited);
    deltaFor(result,base,tag,true);
  }
  const fast=calculate(evidence,false),base=calculate(baseline,false);
  const approximate=fast.approximate.loop || base.approximate.loop;
  deltaFor(fast,base,'fast',!approximate);
}
const approxFamilies=new Set(approx.map(x=>x.family));
const max=xs=>xs.length?Math.max(...xs):null;
const summary={seed,R:r.RVersion,clipp:r.clippVersion,uniquePedigrees:fixtures.length,loopPedigrees:fixtures.filter(x=>x.loop).length,
  comparisons:diffs.length,maxAbsoluteError:max(diffs),
  maxLogLikelihoodError:max(rows.filter(x=>x[1].includes('log likelihood')).map(x=>x[4])),
  maxProbabilityError:max(rows.filter(x=>!x[1].includes('log likelihood')).map(x=>x[4])),
  approximateFamilies:approxFamilies.size,approximateComparisons:approx.length,
  approximateMaxLikelihoodError:max(approx.filter(x=>x.what==='likelihood').map(x=>x.delta)),
  approximateMaxPosteriorError:max(approx.filter(x=>x.what!=='likelihood').map(x=>x.delta))};
console.log(JSON.stringify(summary,null,2));
if(process.env.OPX_REFERENCE_REPORT) {
  // Optional reproducibility artifacts, not generated in a normal test run.
  writeFileSync(process.env.OPX_REFERENCE_REPORT+'.json',JSON.stringify({summary,fixtures,approx},null,2)+'\n');
  writeFileSync(process.env.OPX_REFERENCE_REPORT+'.csv','family,quantity,opx,clipp_or_R,absolute_difference\n'+rows.map(r=>r.join(',')).join('\n')+'\n');
}
