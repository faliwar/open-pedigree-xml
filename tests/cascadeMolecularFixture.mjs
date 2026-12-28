import { makeGraph, P } from './helpers.mjs';
import { computeScopedVariantRisks } from '../src/script/model/cascadeMolecularEvidence.js';
globalThis.Class ||= { create(methods) { const out = function() { this.initialize?.(); }; out.prototype = methods; return out; } };
globalThis.document ||= { documentElement: { getAttribute: () => 'en' }, observe() {}, fire() {} };
const {default: Dialog} = await import('../src/script/view/cascadeTestingDialog.js');

const rec = (gene, variant, classification = 'P', extra = {}) => ({gene, variant, classification, ...extra});
const A = rec('MYBPC3','c.100A>G');
const B = rec('CFTR','c.200C>T');
const C = rec('CFTR','c.300G>A');
const negative = t => ({...t, classification:'NEG', testType:'targeted'});
const defaultModel = {useTests:true, usePhenotypes:false, testSensitivity:100, testSpecificity:100};
const childPed = {1:P('M'),2:P('F'),3:P('F',1,2)};
const sibPed = {...childPed,4:P('M',1,2)};

function dialog(people, index, tests, options = {}) {
  const graph = makeGraph(people);
  const nodes = Object.fromEntries(Object.keys(people).map(id => [id,{
    getGeneticTests: () => tests[id] || [],
    getEvaluated: () => options.evaluated?.[id] || '',
    getCarrierStatus: () => options.carriers?.[id] || '',
    getDisorders: () => [],
    getLifeStatus: () => options.ages?.[id] != null ? 'deceased' : 'alive',
    getAgeAtDeath: () => options.ages?.[id] == null ? '' : String(options.ages[id]),
    getGender: () => people[id].sex
  }]));
  globalThis.editor = {getGraph:()=>graph, getNode:id=>nodes[id]};
  const d = new Dialog();
  d._indexId=index; d._mode=options.mode || 'AD'; d._indexGenotype=options.genotype || 'het';
  d._finding=options.finding || '';
  if (!options.realPhenotypes) d._phenotypeSpecs=()=>options.specs || [{condition:null,pen:1,femalePen:0,phenocopy:0,ageFraction:()=>1}];
  d._isAffected=(node)=>Object.entries(nodes).some(([id,n])=>n===node && !!options.affected?.[id]);
  const model={...defaultModel,...options.model};
  return {d,graph,model,run(extra={}) {
    const L=d._buildEvidence(model,null,true);
    return computeScopedVariantRisks(graph,index,d._mode,d._indexGenotype,.005,{deNovo:0,likelihood:L,likelihoodIsLog:!extra.likelihood,...extra},d._molecularScope(d._isBiallelic()));
  }};
}

export { rec, A, B, C, negative, defaultModel, childPed, sibPed, dialog };
