import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lookupVariant,
  mapClinVarToClassification,
  reviewStatusToStars,
  formatAlleleFrequency,
  parseClinVarSummary,
  mergeMyVariantData,
  buildExternalLinks,
  spdiToVcf38,
  clearVariantLookupCache
} from '../src/script/model/variantLookup.js';

test('mapClinVarToClassification maps standard ClinVar descriptions to OPX codes', () => {
  assert.equal(mapClinVarToClassification('Pathogenic'), 'P');
  assert.equal(mapClinVarToClassification('Pathogenic/Likely pathogenic'), 'P');
  assert.equal(mapClinVarToClassification('Likely pathogenic'), 'LP');
  assert.equal(mapClinVarToClassification('Uncertain significance'), 'VUS');
  assert.equal(mapClinVarToClassification('Conflicting classifications of pathogenicity'), 'VUS');
  assert.equal(mapClinVarToClassification('Likely benign'), 'LB');
  assert.equal(mapClinVarToClassification('Benign/Likely benign'), 'B');
  assert.equal(mapClinVarToClassification('Benign'), 'B');
  assert.equal(mapClinVarToClassification(''), '');
});

test('reviewStatusToStars maps ClinVar review status to 0-4 gold stars', () => {
  assert.equal(reviewStatusToStars('practice guideline'), 4);
  assert.equal(reviewStatusToStars('reviewed by expert panel'), 3);
  assert.equal(reviewStatusToStars('criteria provided, multiple submitters, no conflicts'), 2);
  assert.equal(reviewStatusToStars('criteria provided, single submitter'), 1);
  assert.equal(reviewStatusToStars('criteria provided, conflicting classifications'), 1);
  assert.equal(reviewStatusToStars('no assertion criteria provided'), 0);
});

test('formatAlleleFrequency formats common and rare allele frequencies cleanly', () => {
  assert.equal(formatAlleleFrequency(0), '0');
  assert.equal(formatAlleleFrequency(0.000015), '1.50e-5');
  assert.equal(formatAlleleFrequency(0.00123), '0.00123 (0.12%)');
  assert.equal(formatAlleleFrequency(0.025), '0.0250 (2.50%)');
  assert.equal(formatAlleleFrequency(null), '');
});

test('parseClinVarSummary extracts VCV classification, stars, coordinates, rsID, and conditions', () => {
  const sample = {
    uid: '17661',
    accession: 'VCV000017661',
    title: 'NM_007294.4(BRCA1):c.68_69del (p.Glu23fs)',
    genes: [{ symbol: 'BRCA1' }],
    molecular_consequence_list: ['frameshift variant'],
    germline_classification: {
      description: 'Pathogenic',
      review_status: 'reviewed by expert panel',
      last_evaluated: '2024-03-10',
      trait_set: [
        { trait_name: 'not provided' },
        { trait_name: 'Hereditary breast and ovarian cancer syndrome' },
        { trait_name: 'Breast-ovarian cancer, familial, susceptibility to, 1' }
      ]
    },
    variation_set: [{
      variation_loc: [
        { assembly_name: 'GRCh38', chr: '17', start: '43124027', stop: '43124028' },
        { assembly_name: 'GRCh37', chr: '17', start: '41276044', stop: '41276045' }
      ],
      variation_xrefs: [
        { db_source: 'dbSNP', db_id: '80357914' }
      ]
    }]
  };

  const rec = parseClinVarSummary(sample, 'BRCA1');
  assert.equal(rec.variationId, '17661');
  assert.equal(rec.accession, 'VCV000017661');
  assert.equal(rec.gene, 'BRCA1');
  assert.equal(rec.transcript, 'NM_007294.4');
  assert.equal(rec.hgvsC, 'c.68_69del');
  assert.equal(rec.hgvsP, 'p.Glu23fs');
  assert.equal(rec.classificationCode, 'P');
  assert.equal(rec.stars, 3);
  assert.equal(rec.rsid, 'rs80357914');
  assert.equal(rec.grch38.label, 'chr17:43124027');
  assert.deepEqual(rec.conditions, [
    'Hereditary breast and ovarian cancer syndrome',
    'Breast-ovarian cancer, familial, susceptibility to, 1'
  ]);
});

test('mergeMyVariantData enriches ClinVar record with gnomAD AF and in-silico scores', () => {
  const base = {
    source: 'ClinVar',
    variationId: '17661',
    gene: 'BRCA1',
    hgvsC: 'c.68_69del',
    hgvsP: 'p.Glu23fs',
    classificationRaw: 'Pathogenic',
    classificationCode: 'P',
    reviewStatus: 'reviewed by expert panel',
    stars: 3,
    grch38: { chr: '17', start: '43124027', stop: '43124029', label: 'chr17:43124027' },
    conditions: ['Hereditary breast and ovarian cancer syndrome']
  };
  const hit = {
    chrom: '17',
    vcf: { position: '43124027', ref: 'ACT', alt: 'A' },
    dbsnp: { rsid: 'rs80357914' },
    gnomad_exome: { af: { af: 0.00018 } },
    cadd: { phred: 34.0 },
    dbnsfp: {
      revel: { score: [0.89, 0.91] },
      alphamissense: { am_pathogenicity: 0.96, am_class: 'likely_pathogenic' }
    }
  };
  const merged = mergeMyVariantData(base, hit, 'BRCA1');
  assert.equal(merged.gnomadAf, 0.00018);
  assert.equal(merged.caddPhred, 34.0);
  assert.equal(merged.revelScore, 0.91);
  assert.equal(merged.alphaMissenseScore, 0.96);
  assert.equal(merged.vcf.pos, '43124027');
  assert.equal(merged.vcf.assembly, 'GRCh38');

  const links = buildExternalLinks(merged, { gene: 'BRCA1', variant: 'c.68_69del' });
  assert.equal(links.clinvar, 'https://www.ncbi.nlm.nih.gov/clinvar/variation/17661/');
  assert.equal(links.gnomad, 'https://gnomad.broadinstitute.org/variant/17-43124027-ACT-A?dataset=gnomad_r4');
  assert.equal(links.franklin, 'https://franklin.genoox.com/clinical-db/variant/snp/chr17-43124027-ACT-A-hg38');
  assert.equal(links.varsome, undefined);
  assert.equal(links.ucsc, 'https://genome.ucsc.edu/cgi-bin/hgTracks?db=hg38&position=chr17%3A43124002-43124054' +
    '&highlight=hg38.chr17%3A43124027-43124029%23FFCC00');
  assert.equal(buildExternalLinks(null, { gene: 'brca2', variant: 'c.5946del' }).ucsc,
    'https://genome.ucsc.edu/cgi-bin/hgTracks?db=hg38&position=BRCA2');

  // spdiToVcf38 converts 0-based GRCh38 SPDI to 1-based VCF
  assert.deepEqual(spdiToVcf38('NC_000017.11:43094463:G:A'), {
    chr: '17', pos: '43094464', ref: 'G', alt: 'A', assembly: 'GRCh38'
  });
  assert.equal(spdiToVcf38('NC_000017.11:43124026:AG:'), null);

  // Pure GRCh37 VCF uses gnomad_r2_1, hg19 Franklin, and hg19 UCSC
  const hg19Links = buildExternalLinks({
    vcf: { chr: '17', pos: '41276044', ref: 'ACT', alt: 'A', assembly: 'GRCh37' }
  }, { gene: 'BRCA1' });
  assert.equal(hg19Links.gnomad, 'https://gnomad.broadinstitute.org/variant/17-41276044-ACT-A?dataset=gnomad_r2_1');
  assert.equal(hg19Links.franklin, 'https://franklin.genoox.com/clinical-db/variant/snp/chr17-41276044-ACT-A-hg19');
  assert.match(hg19Links.ucsc, /db=hg19/);

  // without coordinates: the gene page
  const plain = buildExternalLinks(null, { gene: 'brca2', variant: 'c.5946del' });
  assert.equal(plain.franklin, 'https://franklin.genoox.com/clinical-db/gene/BRCA2');

  // Regression: partial MyVariant hit without revel/cadd/gnomad must keep null (never undefined)
  const sparse = mergeMyVariantData(null, { dbnsfp: {}, clinvar: { variant_id: 99 } }, 'BRCA1');
  assert.equal(sparse.revelScore, null);
  assert.equal(sparse.caddPhred, null);
  assert.equal(sparse.alphaMissenseScore, null);
  assert.equal(sparse.gnomadAf, null);
});

test('lookupVariant combines ClinVar E-utilities and MyVariant.info and falls back cleanly', async () => {
  clearVariantLookupCache();

  const mockFetch = async (url) => {
    if (url.includes('esearch.fcgi')) {
      return { ok: true, json: async () => ({ esearchresult: { idlist: ['17661'] } }) };
    }
    if (url.includes('esummary.fcgi')) {
      return {
        ok: true,
        json: async () => ({
          result: {
            '17661': {
              uid: '17661',
              accession: 'VCV000017661',
              title: 'NM_007294.4(BRCA1):c.68_69del (p.Glu23fs)',
              genes: [{ symbol: 'BRCA1' }],
              germline_classification: {
                description: 'Pathogenic',
                review_status: 'reviewed by expert panel',
                last_evaluated: '2024-03-10'
              }
            }
          }
        })
      };
    }
    if (url.includes('myvariant.info')) {
      return {
        ok: true,
        json: async () => ({
          hits: [{
            chrom: '17',
            vcf: { position: '43124027', ref: 'ACT', alt: 'A' },
            gnomad_exome: { af: { af: 0.0002 } },
            cadd: { phred: 33.0 }
          }]
        })
      };
    }
    throw new Error('Unexpected URL: ' + url);
  };

  const res = await lookupVariant({ gene: 'BRCA1', variant: 'c.68_69del' }, mockFetch);
  assert.equal(res.found, true);
  assert.equal(res.record.classificationCode, 'P');
  assert.equal(res.record.stars, 3);
  assert.equal(res.record.gnomadAf, 0.0002);
  assert.equal(res.record.caddPhred, 33.0);

  // Fallback to MyVariant.info if ClinVar E-utilities fails
  const fallbackFetch = async (url) => {
    if (url.includes('eutils.ncbi.nlm.nih.gov')) {
      throw new Error('ClinVar timeout');
    }
    return {
      ok: true,
      json: async () => ({
        hits: [{
          clinvar: {
            variant_id: 12345,
            gene: { symbol: 'TP53' },
            hgvs: { coding: 'NM_000546.6:c.524G>A', protein: 'NP_000537.3:p.Arg175His' },
            rcv: {
              accession: 'RCV000012345',
              clinical_significance: 'Pathogenic',
              review_status: 'reviewed by expert panel'
            }
          },
          dbnsfp: { revel: { score: 0.95 } }
        }]
      })
    };
  };

  const res2 = await lookupVariant({ gene: 'TP53', variant: 'c.524G>A' }, fallbackFetch);
  assert.equal(res2.found, true);
  assert.equal(res2.record.variationId, '12345');
  assert.equal(res2.record.classificationCode, 'P');
  assert.equal(res2.record.revelScore, 0.95);
});

test('lookupVariant falls back to modern HGVS without trailing del/dup bases (e.g. GLA c.32delG -> c.32del)', async () => {
  clearVariantLookupCache();
  const seenTerms = [];
  const mockFetch = async (url) => {
    if (url.includes('esearch.fcgi')) {
      const term = new URL(url).searchParams.get('term');
      seenTerms.push(term);
      if (term.includes('"c.32delG"')) {
        return { ok: true, json: async () => ({ esearchresult: { idlist: [] } }) };
      }
      if (term.includes('"c.32del"')) {
        return { ok: true, json: async () => ({ esearchresult: { idlist: ['2138675'] } }) };
      }
      return { ok: true, json: async () => ({ esearchresult: { idlist: [] } }) };
    }
    if (url.includes('esummary.fcgi')) {
      return {
        ok: true,
        json: async () => ({
          result: {
            '2138675': {
              uid: '2138675',
              accession: 'VCV002138675',
              title: 'NM_000169.3(GLA):c.32del (p.Gly11fs)',
              genes: [{ symbol: 'GLA' }],
              germline_classification: {
                description: 'Pathogenic',
                review_status: 'criteria provided, single submitter'
              }
            }
          }
        })
      };
    }
    return { ok: true, json: async () => ({ hits: [] }) };
  };

  const res = await lookupVariant({ gene: 'GLA', variant: 'c.32delG' }, mockFetch);
  assert.equal(res.found, true);
  assert.equal(res.record.variationId, '2138675');
  assert.equal(res.record.hgvsC, 'c.32del');
  assert.equal(res.record.classificationCode, 'P');
  assert.equal(seenTerms.length, 2);
});

test('lookupVariant resolves full Franklin, UCSC, and gnomAD links via Ensembl VEP when variant is not in ClinVar', async () => {
  clearVariantLookupCache();

  // 1) Novel deletion absent from ClinVar and MyVariant -> Ensembl VEP resolves GRCh38 VCF + MANE transcript
  const novelIndelFetch = async (url) => {
    if (url.includes('esearch.fcgi')) {
      return { ok: true, json: async () => ({ esearchresult: { idlist: [] } }) };
    }
    if (url.includes('myvariant.info')) {
      return { ok: true, json: async () => ({ hits: [] }) };
    }
    if (url.includes('rest.ensembl.org/vep/human/hgvs/')) {
      assert.ok(decodeURIComponent(url).includes('GLA:c.50_53del'), 'queries Ensembl VEP with GLA:c.50_53del');
      return {
        ok: true,
        json: async () => ([{
          vcf_string: 'X-101407850-GAAGC-G',
          seq_region_name: 'X',
          start: 101407851,
          end: 101407854,
          transcript_consequences: [{
            gene_symbol: 'GLA',
            mane_select: 'NM_000169.3',
            hgvsc: 'ENST00000218516.4:c.50_53del',
            hgvsp: 'ENSP00000218516.4:p.Arg17ProfsTer103',
            consequence_terms: ['frameshift_variant']
          }]
        }])
      };
    }
    throw new Error('Unexpected URL: ' + url);
  };

  const novel = await lookupVariant({
    gene: 'GLA',
    variant: 'c.50_53del',
    protein: 'p.(Arg17Profs*103)'
  }, novelIndelFetch);

  assert.equal(novel.found, true);
  assert.equal(novel.record.variationId, '');
  assert.equal(novel.record.transcript, 'NM_000169.3');
  assert.equal(novel.record.hgvsC, 'c.50_53del');
  assert.equal(novel.record.hgvsP, 'p.Arg17ProfsTer103');
  assert.equal(novel.links.franklin, 'https://franklin.genoox.com/clinical-db/variant/snp/chrX-101407850-GAAGC-G-hg38');
  assert.equal(novel.links.gnomad, 'https://gnomad.broadinstitute.org/variant/X-101407850-GAAGC-G?dataset=gnomad_r4');
  assert.equal(
    novel.links.ucsc,
    'https://genome.ucsc.edu/cgi-bin/hgTracks?db=hg38&position=chrX%3A101407825-101407879' +
      '&highlight=hg38.chrX%3A101407850-101407854%23FFCC00'
  );

  // 2) Non-ClinVar missense with p.(Cys61Gly) -> strips parentheses for VEP and enriches scores from MyVariant hg38
  const seenVepUrls = [];
  const missenseFetch = async (url) => {
    if (url.includes('esearch.fcgi')) {
      return { ok: true, json: async () => ({ esearchresult: { idlist: [] } }) };
    }
    if (url.includes('rest.ensembl.org/vep/human/hgvs/')) {
      seenVepUrls.push(decodeURIComponent(url));
      return {
        ok: true,
        json: async () => ([{
          vcf_string: '17-43106487-A-C',
          seq_region_name: '17',
          start: 43106487,
          end: 43106487,
          transcript_consequences: [{
            gene_symbol: 'BRCA1',
            mane_select: 'NM_007294.4',
            hgvsc: 'ENST00000357654.9:c.181T>G',
            hgvsp: 'ENSP00000350283.3:p.Cys61Gly',
            consequence_terms: ['missense_variant']
          }]
        }])
      };
    }
    if (url.includes('myvariant.info/v1/variant/')) {
      assert.ok(decodeURIComponent(url).includes('chr17:g.43106487A>C'), 'queries MyVariant hg38 by exact g. coordinate');
      return {
        ok: true,
        json: async () => ({
          chrom: '17',
          hg38: { start: 43106487, end: 43106487 },
          vcf: { position: '43106487', ref: 'A', alt: 'C' },
          gnomad_exome: { af: { af: 0.0000319 } },
          dbnsfp: {
            revel: { score: [0.948] },
            alphamissense: { score: [0.99], am_class: ['P'] }
          }
        })
      };
    }
    return { ok: true, json: async () => ({ hits: [] }) };
  };

  const missense = await lookupVariant({
    gene: 'BRCA1',
    variant: '',
    protein: 'p.(Cys61Gly)'
  }, missenseFetch);

  assert.equal(missense.found, true);
  assert.ok(seenVepUrls[0].includes('BRCA1:p.Cys61Gly'), 'strips p.(...) parentheses before querying Ensembl VEP');
  assert.equal(missense.record.revelScore, 0.948);
  assert.equal(missense.record.alphaMissenseScore, 0.99);
  assert.equal(missense.links.franklin, 'https://franklin.genoox.com/clinical-db/variant/snp/chr17-43106487-A-C-hg38');
  assert.equal(missense.links.gnomad, 'https://gnomad.broadinstitute.org/variant/17-43106487-A-C?dataset=gnomad_r4');
  assert.match(missense.links.ucsc, /position=chr17%3A43106462-43106512/);
});


test('lookupVariant resolves novel non-ClinVar SNVs fast via MyVariant hg38 with in-silico scores (no Ensembl VEP)', async () => {
  clearVariantLookupCache();
  const seen = [];
  const fetchMock = async (url) => {
    seen.push(url);
    if (url.includes('esearch.fcgi')) {
      return { ok: true, json: async () => ({ esearchresult: { idlist: [] } }) };
    }
    if (url.includes('rest.ensembl.org')) {
      throw new Error('Ensembl VEP must not be called when MyVariant hg38 resolves the variant');
    }
    if (url.includes('myvariant.info/v1/query') && url.includes('assembly=hg38')) {
      const q = decodeURIComponent(new URL(url).searchParams.get('q'));
      assert.ok(q.includes('dbnsfp.hgvsc:"c.53T>A"'), 'uses exact quoted dbNSFP HGVS');
      return {
        ok: true,
        json: async () => ({
          hits: [
            {
              // spurious hit from the wildcard ClinVar clause (c.5053T>A): must be ignored
              chrom: 'X',
              vcf: { position: '101400000', ref: 'T', alt: 'A' },
              clinvar: { variant_id: 1, gene: { symbol: 'GLA' }, hgvs: { coding: ['NM_000169.3:c.5053T>A'] } }
            },
            {
              chrom: 'X',
              hg38: { start: 101407851, end: 101407851 },
              vcf: { position: '101407851', ref: 'A', alt: 'T' },
              dbnsfp: {
                genename: ['GLA', 'GLA'],
                hgvsc: 'c.53T>A',
                hgvsp: ['p.Phe18Tyr', 'p.F18Y'],
                cadd: { phred: 11.8 },
                revel: { score: 0.36 },
                alphamissense: { score: [0.1212, 0.1768], pred: ['B', 'B'] },
                sift: { pred: 'T' },
                polyphen2: { hdiv: { pred: 'B' } }
              },
              snpeff: {
                ann: [
                  { genename: 'GLA', feature_id: 'NM_000169.2', hgvs_c: 'c.53T>A', hgvs_p: 'p.Phe18Tyr', effect: 'missense_variant' },
                  { genename: 'RPL36A-HNRNPH2', feature_id: 'NM_001199973.1', effect: 'upstream_gene_variant' }
                ]
              }
            }
          ]
        })
      };
    }
    return { ok: true, json: async () => ({ hits: [] }) };
  };

  const res = await lookupVariant({ gene: 'GLA', variant: 'c.53T>A' }, fetchMock);
  assert.equal(res.found, true);
  assert.equal(res.record.variationId, '');
  assert.equal(res.record.caddPhred, 11.8);
  assert.equal(res.record.revelScore, 0.36);
  assert.equal(res.record.alphaMissenseScore, 0.1768);
  assert.equal(res.record.alphaMissenseClass, 'likely_benign');
  assert.equal(res.record.siftPred, 'Tolerated');
  assert.equal(res.record.polyphenPred, 'Benign');
  assert.equal(res.record.transcript, 'NM_000169.2');
  assert.equal(res.record.hgvsP, 'p.Phe18Tyr');
  assert.equal(res.record.consequence, 'missense variant');
  assert.equal(res.links.franklin, 'https://franklin.genoox.com/clinical-db/variant/snp/chrX-101407851-A-T-hg38');
  assert.equal(res.links.gnomad, 'https://gnomad.broadinstitute.org/variant/X-101407851-A-T?dataset=gnomad_r4');
  assert.match(res.links.ucsc, /db=hg38&position=chrX%3A101407826-101407876/);
  assert.ok(!seen.some((u) => u.includes('rest.ensembl.org')));
});

test('lookupVariant picks the RefSeq isoform matching c. and p. among multiple MyVariant hits', async () => {
  clearVariantLookupCache();
  const fetchMock = async (url) => {
    if (url.includes('esearch.fcgi')) {
      return { ok: true, json: async () => ({ esearchresult: { idlist: [] } }) };
    }
    if (url.includes('myvariant.info/v1/query') && url.includes('assembly=hg38')) {
      return {
        ok: true,
        json: async () => ({
          hits: [
            {
              chrom: '17',
              vcf: { position: '43000001', ref: 'C', alt: 'A' },
              dbnsfp: { genename: 'BRCA1', hgvsc: 'c.181T>G', hgvsp: 'p.Ser61Arg', revel: { score: 0.1 } },
              snpeff: { ann: [{ genename: 'BRCA1', feature_id: 'ENST00000999999', hgvs_c: 'c.181T>G', hgvs_p: 'p.Ser61Arg' }] }
            },
            {
              chrom: '17',
              vcf: { position: '43106487', ref: 'A', alt: 'C' },
              dbnsfp: { genename: 'BRCA1', hgvsc: 'c.181T>G', hgvsp: 'p.Cys61Gly', revel: { score: 0.948 } },
              snpeff: { ann: [{ genename: 'BRCA1', feature_id: 'NM_007294.4', hgvs_c: 'c.181T>G', hgvs_p: 'p.Cys61Gly' }] }
            }
          ]
        })
      };
    }
    return { ok: true, json: async () => ({ hits: [] }) };
  };
  const res = await lookupVariant({ gene: 'BRCA1', variant: 'c.181T>G', protein: 'p.(Cys61Gly)' }, fetchMock);
  assert.equal(res.record.vcf.pos, '43106487');
  assert.equal(res.record.vcf.assembly, 'GRCh38');
  assert.equal(res.record.revelScore, 0.948);
  assert.equal(res.record.transcript, 'NM_007294.4');
});

test('lookupVariant fills CADD from the hg19 index for non-ClinVar synonymous SNVs', async () => {
  clearVariantLookupCache();
  const fetchMock = async (url) => {
    if (url.includes('esearch.fcgi')) {
      return { ok: true, json: async () => ({ esearchresult: { idlist: [] } }) };
    }
    if (url.includes('myvariant.info/v1/query') && url.includes('assembly=hg38')) {
      return {
        ok: true,
        json: async () => ({
          hits: [{
            chrom: 'X',
            hg38: { start: 101407850, end: 101407850 },
            vcf: { position: '101407850', ref: 'G', alt: 'A' },
            snpeff: { ann: [{ genename: 'GLA', feature_id: 'NM_000169.2', hgvs_c: 'c.54C>T', hgvs_p: 'p.Phe18Phe', effect: 'synonymous_variant' }] }
          }]
        })
      };
    }
    if (url.includes('myvariant.info/v1/query') && url.includes('fields=cadd.phred')) {
      return { ok: true, json: async () => ({ hits: [{ cadd: { phred: 8.4 } }] }) };
    }
    throw new Error('Unexpected URL: ' + url);
  };
  const res = await lookupVariant({ gene: 'GLA', variant: 'c.54C>T' }, fetchMock);
  assert.equal(res.record.caddPhred, 8.4);
  assert.equal(res.record.consequence, 'synonymous variant');
  assert.equal(res.links.franklin, 'https://franklin.genoox.com/clinical-db/variant/snp/chrX-101407850-G-A-hg38');
});

test('lookupVariant ignores ClinVar search hits that share the gene but not the queried variant/protein', async () => {
  clearVariantLookupCache();
  const fetchMock = async (url) => {
    if (url.includes('esearch.fcgi')) {
      return { ok: true, json: async () => ({ esearchresult: { idlist: ['54364'] } }) };
    }
    if (url.includes('esummary.fcgi')) {
      return {
        ok: true,
        json: async () => ({
          result: {
            '54364': {
              uid: '54364',
              accession: 'VCV000054364',
              title: 'NM_007294.4(BRCA1):c.182G>A (p.Cys61Tyr)',
              genes: [{ symbol: 'BRCA1' }],
              germline_classification: {
                description: 'Pathogenic',
                review_status: 'reviewed by expert panel'
              }
            }
          }
        })
      };
    }
    if (url.includes('myvariant.info/v1/query') && url.includes('assembly=hg38')) {
      return {
        ok: true,
        json: async () => ({
          hits: [{
            chrom: '17',
            hg38: { start: 43106486, end: 43106486 },
            vcf: { position: '43106486', ref: 'C', alt: 'G' },
            dbnsfp: {
              genename: 'BRCA1',
              hgvsc: 'c.182G>C',
              hgvsp: 'p.Cys61Ser',
              cadd: { phred: 26.1 },
              revel: { score: 0.92 },
              alphamissense: { score: 0.97, pred: 'P' },
              sift: { pred: 'D' },
              polyphen2: { hdiv: { pred: 'D' } }
            },
            snpeff: {
              ann: [{ genename: 'BRCA1', feature_id: 'NM_007294.4', hgvs_c: 'c.182G>C', hgvs_p: 'p.Cys61Ser', effect: 'missense_variant' }]
            }
          }]
        })
      };
    }
    return { ok: true, json: async () => ({ hits: [] }) };
  };

  const res = await lookupVariant({ gene: 'BRCA1', variant: 'c.182G>C', protein: 'p.(Cys61Ser)' }, fetchMock);
  assert.equal(res.found, true);
  assert.equal(res.record.variationId, '');
  assert.equal(res.record.classificationCode, '');
  assert.equal(res.record.hgvsC, 'c.182G>C');
  assert.equal(res.record.hgvsP, 'p.Cys61Ser');
  assert.equal(res.record.caddPhred, 26.1);
  assert.equal(res.record.revelScore, 0.92);
  assert.equal(res.record.siftPred, 'Damaging');
  assert.equal(res.record.polyphenPred, 'Prob. damaging');
});

test('lookupVariant selects the true ClinVar VCV for a non-MANE Select transcript instead of a colliding MANE c. entry', async () => {
  clearVariantLookupCache();

  // Real clinical collision: in NF1, NM_000267.3:c.5488C>T is VCV 80405 (MANE NM_001042492.3:c.5551C>T, p.Pro1851Ser),
  // whereas MANE NM_001042492.3:c.5488C>T is VCV 208853 (p.Arg1830Cys — 63 bp away!).
  const seenTerms = [];
  const fetchVersionedNonMane = async (url) => {
    if (url.includes('esearch.fcgi')) {
      const term = new URL(url).searchParams.get('term');
      seenTerms.push(term);
      if (term.includes('"NM_000267.3:c.5488C>T"')) {
        return { ok: true, json: async () => ({ esearchresult: { idlist: ['80405'] } }) };
      }
      // Unprefixed NF1[gene] AND "c.5488C>T" returns BOTH 208853 (wrong MANE c.5488C>T) and 80405
      return { ok: true, json: async () => ({ esearchresult: { idlist: ['208853', '80405'] } }) };
    }
    if (url.includes('esummary.fcgi')) {
      return {
        ok: true,
        json: async () => ({
          result: {
            '208853': {
              uid: '208853',
              accession: 'VCV000208853',
              title: 'NM_001042492.3(NF1):c.5488C>T (p.Arg1830Cys)',
              genes: [{ symbol: 'NF1' }],
              germline_classification: { description: 'Pathogenic', review_status: 'reviewed by expert panel' },
              variation_set: [{ canonical_spdi: 'NC_000017.11:31327717:C:T', variation_loc: [{ assembly_name: 'GRCh38', chr: '17', start: '31327718', stop: '31327718' }] }]
            },
            '80405': {
              uid: '80405',
              accession: 'VCV000080405',
              title: 'NM_001042492.3(NF1):c.5551C>T (p.Pro1851Ser)',
              genes: [{ symbol: 'NF1' }],
              germline_classification: { description: 'Likely pathogenic', review_status: 'criteria provided, multiple submitters, no conflicts' },
              variation_set: [{ canonical_spdi: 'NC_000017.11:31327780:C:T', variation_loc: [{ assembly_name: 'GRCh38', chr: '17', start: '31327781', stop: '31327781' }] }]
            }
          }
        })
      };
    }
    if (url.includes('myvariant.info/v1/query')) {
      return {
        ok: true,
        json: async () => ({
          hits: [
            {
              // Wrong variant: has NM_001042492.3:c.5488C>T AND NM_000267.3:c.5425C>T in clinvar.hgvs.coding
              chrom: '17',
              hg38: { start: 31327718, end: 31327718 },
              vcf: { position: '31327718', ref: 'C', alt: 'T' },
              clinvar: { variant_id: 208853, gene: { symbol: 'NF1' }, hgvs: { coding: ['NM_001042492.3:c.5488C>T', 'NM_000267.3:c.5425C>T'] } },
              dbnsfp: { genename: 'NF1', hgvsc: 'c.5488C>T', revel: { score: 0.99 } },
              snpeff: { ann: [{ genename: 'NF1', feature_id: 'NM_001042492.3', hgvs_c: 'c.5488C>T', hgvs_p: 'p.Arg1830Cys' }] }
            },
            {
              // True variant for NM_000267.3:c.5488C>T
              chrom: '17',
              hg38: { start: 31327781, end: 31327781 },
              vcf: { position: '31327781', ref: 'C', alt: 'T' },
              clinvar: { variant_id: 80405, gene: { symbol: 'NF1' }, hgvs: { coding: ['NM_001042492.3:c.5551C>T', 'NM_000267.3:c.5488C>T'] } },
              dbnsfp: { genename: 'NF1', hgvsc: 'c.5551C>T', revel: { score: 0.84 } },
              snpeff: { ann: [{ genename: 'NF1', feature_id: 'NM_000267.3', hgvs_c: 'c.5488C>T', hgvs_p: 'p.Pro1830Ser' }] }
            }
          ]
        })
      };
    }
    throw new Error('Unexpected URL: ' + url);
  };

  const res = await lookupVariant({
    gene: 'NF1',
    transcript: 'NM_000267.3',
    variant: 'c.5488C>T'
  }, fetchVersionedNonMane);

  assert.equal(res.found, true);
  assert.ok(seenTerms[0].includes('"NM_000267.3:c.5488C>T"'), 'queries ClinVar with exact transcript:c. first');
  assert.equal(res.record.variationId, '80405');
  assert.equal(res.record.classificationCode, 'LP');
  assert.equal(res.record.hgvsC, 'c.5551C>T');
  assert.equal(res.record.hgvsP, 'p.Pro1851Ser');
  assert.equal(res.record.queriedHgvsP, 'p.Pro1830Ser');
  assert.equal(res.record.revelScore, 0.84);
  assert.equal(res.record.vcf.pos, '31327781');

  // 2) Unversioned non-MANE transcript (NM_000267) must REJECT colliding MANE VCV 208853 in ClinVar esearch
  // and resolve VCV 80405 via MyVariant transcript match + _fetchClinVarById
  clearVariantLookupCache();
  const resUnversioned = await lookupVariant({
    gene: 'NF1',
    transcript: 'NM_000267',
    variant: 'c.5488C>T'
  }, fetchVersionedNonMane);

  assert.equal(resUnversioned.found, true);
  assert.equal(resUnversioned.record.variationId, '80405', 'must not pick colliding MANE VCV 208853');
  assert.equal(resUnversioned.record.vcf.pos, '31327781');

  // 3) Novel variant on non-MANE transcript (absent from ClinVar, even when MANE has the same c. string!)
  clearVariantLookupCache();
  const fetchNovelOnNonMane = async (url) => {
    if (url.includes('esearch.fcgi')) {
      const term = new URL(url).searchParams.get('term');
      if (term.includes('"NM_000267.3:c.5488C>T"')) {
        return { ok: true, json: async () => ({ esearchresult: { idlist: [] } }) };
      }
      // Colliding MANE VCV 208853 returned on bare NF1[gene] AND "c.5488C>T" — must be rejected!
      return { ok: true, json: async () => ({ esearchresult: { idlist: ['208853'] } }) };
    }
    if (url.includes('esummary.fcgi')) {
      return {
        ok: true,
        json: async () => ({
          result: {
            '208853': {
              uid: '208853',
              accession: 'VCV000208853',
              title: 'NM_001042492.3(NF1):c.5488C>T (p.Arg1830Cys)',
              genes: [{ symbol: 'NF1' }],
              germline_classification: { description: 'Pathogenic', review_status: 'reviewed by expert panel' }
            }
          }
        })
      };
    }
    if (url.includes('myvariant.info/v1/query') && url.includes('assembly=hg38')) {
      return {
        ok: true,
        json: async () => ({
          hits: [{
            chrom: '17',
            hg38: { start: 31327781, end: 31327781 },
            vcf: { position: '31327781', ref: 'C', alt: 'T' },
            dbnsfp: { genename: 'NF1', revel: { score: 0.81 }, cadd: { phred: 27.4 } },
            snpeff: { ann: [{ genename: 'NF1', feature_id: 'NM_000267.3', hgvs_c: 'c.5488C>T', hgvs_p: 'p.Pro1830Ser' }] }
          }]
        })
      };
    }
    return { ok: true, json: async () => ({ hits: [] }) };
  };

  const novelNonMane = await lookupVariant({
    gene: 'NF1',
    transcript: 'NM_000267.3',
    variant: 'c.5488C>T'
  }, fetchNovelOnNonMane);

  assert.equal(novelNonMane.found, true);
  assert.equal(novelNonMane.record.variationId, '', 'rejects colliding MANE ClinVar entry when non-MANE variant is novel');
  assert.equal(novelNonMane.record.vcf.pos, '31327781');
  assert.equal(novelNonMane.links.clinvar, 'https://www.ncbi.nlm.nih.gov/clinvar/?term=NM_000267.3%3Ac.5488C%3ET');

  // 4) Ensembl ENST non-MANE transcript resolves via Ensembl VEP -> MANE HGVS -> exact ClinVar VCV
  clearVariantLookupCache();
  const fetchEnstNonMane = async (url) => {
    if (url.includes('rest.ensembl.org/vep/human/hgvs/')) {
      assert.ok(decodeURIComponent(url).includes('ENST00000356175.7:c.5488C>T'));
      return {
        ok: true,
        json: async () => ([{
          vcf_string: '17-31327781-C-T',
          seq_region_name: '17',
          start: 31327781,
          end: 31327781,
          transcript_consequences: [{
            gene_symbol: 'NF1',
            mane_select: 'NM_001042492.3',
            hgvsc: 'ENST00000358273.9:c.5551C>T',
            hgvsp: 'ENSP00000351015.4:p.Pro1851Ser',
            consequence_terms: ['missense_variant']
          }]
        }])
      };
    }
    if (url.includes('esearch.fcgi')) {
      const term = new URL(url).searchParams.get('term');
      assert.ok(term.includes('"NM_001042492.3:c.5551C>T"'), 'queries ClinVar using VEP-resolved MANE HGVS');
      return { ok: true, json: async () => ({ esearchresult: { idlist: ['80405'] } }) };
    }
    if (url.includes('esummary.fcgi')) {
      return {
        ok: true,
        json: async () => ({
          result: {
            '80405': {
              uid: '80405',
              accession: 'VCV000080405',
              title: 'NM_001042492.3(NF1):c.5551C>T (p.Pro1851Ser)',
              genes: [{ symbol: 'NF1' }],
              germline_classification: { description: 'Likely pathogenic', review_status: 'criteria provided, single submitter' },
              variation_set: [{ variation_loc: [{ assembly_name: 'GRCh38', chr: '17', start: '31327781', stop: '31327781' }] }]
            }
          }
        })
      };
    }
    return { ok: true, json: async () => ({ notfound: true, hits: [] }) };
  };

  const enstRes = await lookupVariant({
    gene: 'NF1',
    transcript: 'ENST00000356175.7',
    variant: 'c.5488C>T'
  }, fetchEnstNonMane);

  assert.equal(enstRes.found, true);
  assert.equal(enstRes.record.variationId, '80405');
  assert.equal(enstRes.record.classificationCode, 'LP');
  assert.equal(enstRes.record.vcf.pos, '31327781');
});
