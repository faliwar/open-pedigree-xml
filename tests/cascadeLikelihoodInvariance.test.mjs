import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGraph, P, close, carrier } from './helpers.mjs';
import { dialog, A, B, C, negative, childPed } from './cascadeMolecularFixture.mjs';
import { computeVariantRisks } from '../src/script/model/inheritance.ts';
import { makeInbreeding } from '../src/script/model/kinship.js';

test('affected and unaffected likelihoods are complementary at the same observed age', () => {
  for (const [mode, genotype, sex] of [['AD','het','F'],['AR','biallelic','F'],['XLR','het','M'],['XLD','het','F'],['MT','het','F'],['YL','het','M']]) {
    for (const eps of [0,.001,.01,.05,.12]) {
      for (const age of [10,30,50,70]) {
        const people={...childPed,3:P(sex,1,2)};
        const spec={mode,genotype,realPhenotypes:true,ages:{3:age},model:{usePhenotypes:true,useTests:false,unrecordedUnaffected:true,penetrance:80,femalePen:40,phenocopy:100*eps,onsetFrom:20,onsetTo:60}};
        const a=dialog(people,1,{}, {...spec,affected:{3:true}});
        const pos=a.d._buildEvidence(a.model)[3];
        const u=dialog(people,1,{},spec);
        const neg=u.d._buildEvidence(u.model)[3];
        const frac=Math.max(0,Math.min(1,(age-20)/40));
        for (let s=0;s<4;s++) {
          const pen=s===0 || (mode==='AR' && s!==3) ? 0 : mode==='XLD' && s!==3 ? .4 : .8;
          const expected=eps + (1-eps)*pen*frac;
          close(assert,pos[s],expected,1e-13,mode+' affected age '+age);
          close(assert,neg[s],1-expected,1e-13,mode+' unaffected age '+age);
          close(assert,pos[s]+neg[s],1,1e-13,'complementarity');
        }
      }
    }
  }
});

test('unknown ages, congenital onset and piecewise penetrance curves have explicit evidence rules', () => {
  const opts={realPhenotypes:true,model:{usePhenotypes:true,useTests:false,unrecordedUnaffected:true,penetrance:80,femalePen:80,phenocopy:12,onsetFrom:20,onsetTo:60}};
  let x=dialog(childPed,1,{}, {...opts,affected:{3:true}});
  close(assert,x.d._buildEvidence(x.model)[3][1],.824);
  x=dialog(childPed,1,{},opts);
  assert.equal(x.d._buildEvidence(x.model)[3],undefined,'no age and no reported diagnosis: unknown');
  for(const [age,expected] of [[20,.12],[30,.296],[50,.56],[70,.824]]) {
    x=dialog(childPed,1,{}, {...opts,ages:{3:age},affected:{3:true},model:{...opts.model,curve:'20:0 30:20 50:50 70:80'}});
    const p=x.d._buildEvidence(x.model)[3][1];
    close(assert,p,expected,1e-12,'curve age '+age);
  }
});

const complex = {1:P('M'),2:P('F'),3:P('M',1,2),4:P('F',1,2),5:P('M',3,4),6:P('F',3,4),7:P('F',5,4),8:P('F',5,6),9:P('M',5,6),10:P('M',9,7)};
const tree={1:P('M'),2:P('F'),3:P('M',1,2),4:P('F',1,2),5:P('F'),6:P('M',3,5),7:P('F',3,5),8:P('M'),9:P('M',8,4)};
function relabel(people, ids) {
  const map=Object.fromEntries(Object.keys(people).map((k,i)=>[k,ids[i]]));
  const renamed=Object.fromEntries(Object.entries(people).map(([k,p])=>[map[k],{...p,f:p.f===null?null:map[p.f],m:p.m===null?null:map[p.m]}]));
  return {map,renamed};
}
function equivalent(actual, expected, map) {
  assert.equal(actual.warning,expected.warning);
  close(assert,actual.evidenceLikelihood,expected.evidenceLikelihood,1e-12,'evidence probability');
  if(expected.ibd!==null) close(assert,actual.ibd,expected.ibd,1e-12,'IBD');
  if(expected.deNovoIndex!==null) close(assert,actual.deNovoIndex,expected.deNovoIndex,1e-12,'de novo probability');
  for(const [id,p] of Object.entries(expected.probs)) {
    const q=actual.probs[map[id]];
    assert.ok(q && q.every(v=>v>=0 && v<=1+1e-12), 'valid probabilities');
    q.forEach((v,i)=>close(assert,v,p[i],1e-12,'state '+id+':'+i));
    close(assert,q.reduce((a,b)=>a+b,0),1,1e-12,'normalization');
  }
}
test('renumbering including zero changes traversal order but not exact risks, likelihoods, phi or F', () => {
  for (const [people,index,mode,genotype,likelihood] of [
    [tree,3,'AD','het',{6:[.95,.1,.1,.1],7:[.25,.8,.8,.8],9:[.01,.99,.99,.99]}],
    [complex,8,'AR','biallelic',{4:[.4,.5,.5,.9],9:[.95,.95,.95,.1],10:[.5,.3,.3,.9]}],
    [tree,6,'XLR','het',{4:[.99,.1,.1,.1],7:[.3,.6,.6,.6]}]
  ]) {
    for (const exact of [true,undefined]) {
      const options={exact,likelihood,deNovo:mode==='AR'?0:.15};
      const base=computeVariantRisks(makeGraph(people),index,mode,genotype,.005,options);
      assert.equal(base.approximate.loop,false);
      for(const ids of [Object.keys(people).map((_,i)=>Object.keys(people).length-i-1),[40,7,0,25,9,12,4,88,3,1].slice(0,Object.keys(people).length)]) {
        const {map,renamed}=relabel(people,ids);
        const permL=Object.fromEntries(Object.entries(likelihood).reverse().map(([id,L])=>[map[id],L.slice()]));
        const got=computeVariantRisks(makeGraph(renamed),map[index],mode,genotype,.005,{...options,likelihood:permL});
        assert.equal(got.approximate.loop,false);
        equivalent(got,base,map);
        const k=makeInbreeding(makeGraph(people)), j=makeInbreeding(makeGraph(renamed));
        for(const a of Object.keys(people).map(Number)) {
          close(assert,j.inbreeding(map[a]),k.inbreeding(a));
          for(const b of Object.keys(people).map(Number)) close(assert,j.kinship(map[a],map[b]),k.kinship(a,b));
        }
      }
      assert.deepEqual(options.likelihood,likelihood,'no in-place mutation');
    }
  }
});

test('adding/removing evidence in different sequences restores the same joint posterior', () => {
  const tests={3:[A]};
  const x=dialog(tree,3,tests,{model:{testSensitivity:90,testSpecificity:95}});
  const identity=Object.fromEntries(Object.keys(tree).map(k=>[k,k]));
  const baseline=x.run();
  tests[6]=[A]; const one=x.run();
  tests[7]=[negative(A)]; const both=x.run();
  delete tests[6]; const other=x.run();
  tests[6]=[A]; equivalent(x.run(),both,identity);
  delete tests[7]; equivalent(x.run(),one,identity);
  delete tests[6]; equivalent(x.run(),baseline,identity);
  tests[7]=[negative(A)]; equivalent(x.run(),other,identity);
  assert.notEqual(carrier(both,6),carrier(baseline,6));
});

test('evidence-free outbred pedigree reduces to Mendelian inheritance and all states normalize',()=>{
  const p={1:P('M'),2:P('F'),3:P('M',1,2),4:P('F'),5:P('M',3,4),6:P('F'),7:P('M',5,6)};
  for(const exact of [false,true]) {
    const r=computeVariantRisks(makeGraph(p),1,'AD','het',.005,{exact});
    for(const [id,v] of [[3,.5],[5,.25],[7,.125]]) close(assert,carrier(r,id),v);
    close(assert,r.evidenceLikelihood,1);
    for(const q of Object.values(r.probs)) close(assert,q.reduce((a,b)=>a+b,0),1);
  }
});

test('single familial autosomal allele inherited via both parents remains two physical copies',()=>{
  // Two half-risk siblings have a child, then that child has a child with
  // an unrelated noncarrier. Each of the sibling-to-child gametes has a
  // 1/4 chance of A, independently. Therefore P(AA)=1/16 and the next
  // generation has P(A)=1/4, not (7/16)/2.
  const p={1:P('M'),2:P('F'),3:P('M',1,2),4:P('F',1,2),5:P('F',3,4),6:P('M'),7:P('F',6,5)};
  for(const mode of ['AD','AR'])for(const exact of [true,undefined]){
    const r=computeVariantRisks(makeGraph(p),1,mode,'het',.005,{exact});
    close(assert,r.probs[5][3],1/16);
    close(assert,carrier(r,7),1/4);
    assert.equal(r.approximate.loop,false);
  }
});

test('single familial X-linked allele in a homozygous daughter transmits to every offspring',()=>{
  // Carrier founder mother: son has A with P=1/2, daughter passes A with
  // P=1/4. Their daughter gets both copies with P=1/8, and her own son
  // has P(A)=(1/2+1/4)/2=3/8.
  const p={1:P('F'),2:P('M'),3:P('M',2,1),4:P('F',2,1),5:P('F',3,4),6:P('M'),7:P('M',6,5)};
  for(const mode of ['XLR','XLD'])for(const exact of [true,undefined]){
    const r=computeVariantRisks(makeGraph(p),1,mode,'het',.005,{exact});
    close(assert,r.probs[5][3],1/8);
    close(assert,carrier(r,7),3/8);
    assert.equal(r.approximate.loop,false);
  }
});

test('heterozygous non-founder index excludes homozygous configurations before evidence normalization',()=>{
  const p={1:P('M'),2:P('F'),3:P('M',1,2),4:P('F',1,2),5:P('F',3,4),6:P('M'),7:P('F',6,5)};
  const founders={1:[0,1,1,0],2:[1,0,0,0],6:[1,0,0,0]};
  for(const exact of [true,undefined]) {
    const r=computeVariantRisks(makeGraph(p),5,'AD','het',.005,{exact,likelihood:founders});
    // Each independent founder-derived gamete is A with probability 1/4.
    // P(one A)=3/8; P(parent 3 carries and index has one A)=1/4.
    close(assert,carrier(r,3),2/3);
    close(assert,carrier(r,4),2/3);
    close(assert,r.probs[5][3],0);
    close(assert,carrier(r,7),.5);
    const noData=computeVariantRisks(makeGraph(p),5,'AD','het',.005,{exact});
    close(assert,noData.evidenceLikelihood,1);
  }
});

test('congenital evidence applies at birth and without age, including an explicit birth point', () => {
  for (const [age, curve, pen] of [[null, '', .8], [0, '', .8], [0, '0:30 50:80', .3], [null, '0:80', .8]]) {
    for (const affected of [true,false]) {
      const {d,model} = dialog(childPed,1,{}, {realPhenotypes:true, ages:{3:age}, affected:{3:affected},
        model:{usePhenotypes:true, useTests:false, unrecordedUnaffected:true, curve,
          onsetFrom:0, onsetTo:0, penetrance:80, phenocopy:10}});
      const pos = pen + (1-pen)*.1;
      close(assert,d._buildEvidence(model)[3][1],affected ? pos : 1-pos);
    }
  }
});

test('peeling and exact enumeration distinguish tiny joint evidence from impossible evidence', () => {
  const g = makeGraph(tree);
  const evaluate = (exact, likelihood) => computeVariantRisks(g,1,'AD','het',.005,{exact,likelihood});
  const base = {6:[.2,.8,.8,.8],7:[.6,.4,.4,.4],9:[.7,.3,.3,.3]};
  const expected = evaluate(true,base);
  const tiny = Object.fromEntries(Object.entries(base).map(([id,L])=>[id,L.map(x=>x*1e-200)]));
  for (const exact of [false,true]) {
    const r = evaluate(exact,tiny);
    assert.equal(r.approximate.exact,exact);
    assert.equal(r.warning,'');
    close(assert,r.logEvidenceLikelihood,Math.log(expected.evidenceLikelihood)+3*Math.log(1e-200));
    for (const [id,p] of Object.entries(expected.probs)) {
      p.forEach((v,s)=>close(assert,r.probs[id][s],v));
    }
    // A noncarrier cannot transmit the familial allele to their child.
    const impossible = evaluate(exact,{3:[1,0,0,0],6:[0,1,1,1]});
    assert.ok(impossible.warning);
    assert.equal(impossible.evidenceLikelihood,0);
    assert.equal(impossible.logEvidenceLikelihood,-Infinity);
    assert.deepEqual(impossible.probs,{});
  }
});

test('monozygotic twin evidence is combined without losing small positive factors', () => {
  const twin = {twinGroup:1,monozygotic:true};
  const g = makeGraph({...childPed,3:P('F',1,2,twin),4:P('F',1,2,twin)});
  const L = [1e-200,2e-200,2e-200,2e-200];
  for (const exact of [true,false]) {
    const r = computeVariantRisks(g,1,'AD','het',.005,{exact,likelihood:{3:L,4:L}});
    assert.equal(r.warning,'');
    close(assert,carrier(r,3),.8);
    assert.deepEqual(r.probs[3],r.probs[4]);
  }
});

test('mode ranking normalizes tiny but compatible evidence', () => {
  const {d} = dialog(childPed,1,{}, {affected:{1:true,2:true,3:true},
    specs:[{condition:null,pen:0,femalePen:0,phenocopy:1e-200,ageFraction:()=>1}]});
  d._getModel = () => ({usePhenotypes:true});
  const {ranking,informative} = d._rankModes();
  assert.equal(informative,true);
  assert.ok(ranking.every(r=>!r.incompatible));
  close(assert,ranking.reduce((sum,r)=>sum+r.p,0),1);
});

test('multiple rare conditions in one person do not eliminate every mode', () => {
  const spec = {condition:null,pen:0,femalePen:0,phenocopy:1e-200,ageFraction:()=>1};
  const {d} = dialog(childPed,1,{}, {affected:{1:true,3:true}, specs:[spec,spec]});
  d._getModel = () => ({usePhenotypes:true});
  assert.ok(d._rankModes().informative);
});

test('ascertainment cannot explain disease before onset with zero phenocopy', () => {
  const {d} = dialog(childPed,1,{}, {affected:{1:true,3:true},
    specs:[{condition:null,pen:1,femalePen:1,phenocopy:0,ageFraction:age=>age === 0 ? 0 : 1}], ages:{1:0,3:40}});
  d._getModel = () => ({usePhenotypes:true});
  const fit = d._rankModes();
  assert.ok(fit.ranking.every(r=>r.incompatible));
  assert.ok(fit.warning);
});

test('X-linked homozygotes are not assigned heterozygote penetrance in a consanguinity loop', () => {
  const people={1:P('F'),2:P('M'),3:P('M',2,1),4:P('F',2,1),5:P('F',3,4),6:P('M'),7:P('M',6,5)};
  for (const exact of [true,undefined]) {
    const {run}=dialog(people,1,{}, {mode:'XLR',affected:{5:true},model:{usePhenotypes:true}});
    const r=run({exact});
    assert.equal(r.warning,'');
    close(assert,r.evidenceLikelihood,1/8);
    close(assert,r.probs[5][3],1);
    close(assert,carrier(r,7),1);
  }
});
