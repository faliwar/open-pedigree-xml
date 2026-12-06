import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseIscnSexChromosomes,
  checkChromosomalSexDiscordance,
  formatSexDiscordanceWarning,
  parseIscn,
  lookupIscn,
  clearIscnLookupCache
} from '../src/script/model/iscnLookup.js';

test('checkChromosomalSexDiscordance validates karyotype & array sex against cisgender, AMAB, AFAB, and UAAB individuals', () => {
  // 1) Cisgender male (gender M, no sexAtBirth)
  assert.equal(checkChromosomalSexDiscordance('46,XY', 'M', ''), null);
  assert.equal(checkChromosomalSexDiscordance('47,XXY', 'M', ''), null);
  assert.equal(checkChromosomalSexDiscordance('47,XYY', 'M', ''), null);
  assert.equal(checkChromosomalSexDiscordance('46,X,idic(Y)(q11.22)', 'M', ''), null);
  assert.equal(checkChromosomalSexDiscordance('arr[GRCh38] (1-22)x2,(X,Y)x1', 'M', ''), null);

  const maleWithXX = checkChromosomalSexDiscordance('46,XX', 'M', '');
  assert.ok(maleWithXX && maleWithXX.discordant);
  assert.equal(maleWithXX.chromosomalSex, 'F');
  assert.equal(maleWithXX.bioSex, 'M');
  assert.match(formatSexDiscordanceWarning(maleWithXX), /no Y chromosome.*male/i);

  assert.ok(checkChromosomalSexDiscordance('45,X', 'M', '')?.discordant);
  assert.ok(checkChromosomalSexDiscordance('arr(1-22,X)x2', 'M', '')?.discordant);

  // 2) Cisgender female (gender F, no sexAtBirth)
  assert.equal(checkChromosomalSexDiscordance('46,XX', 'F', ''), null);
  assert.equal(checkChromosomalSexDiscordance('45,X', 'F', ''), null);
  assert.equal(checkChromosomalSexDiscordance('47,XXX', 'F', ''), null);
  assert.equal(checkChromosomalSexDiscordance('46,X,i(X)(q10)', 'F', ''), null);
  assert.equal(checkChromosomalSexDiscordance('arr(X)x2', 'F', ''), null);

  const femaleWithXY = checkChromosomalSexDiscordance('46,XY', 'F', '');
  assert.ok(femaleWithXY && femaleWithXY.discordant);
  assert.equal(femaleWithXY.chromosomalSex, 'M');
  assert.equal(femaleWithXY.bioSex, 'F');
  assert.match(formatSexDiscordanceWarning(femaleWithXY), /with Y chromosome.*female/i);

  // Mosaic 45,X/46,XY in a female alerts for Y-chromosome presence (gonadoblastoma / DSD risk)
  assert.ok(checkChromosomalSexDiscordance('mos 45,X[15]/46,XY[15]', 'F', '')?.discordant);
  assert.equal(checkChromosomalSexDiscordance('mos 45,X[15]/46,XY[15]', 'M', ''), null);

  // 3) AMAB (e.g. trans woman: gender = 'F' circle, sexAtBirth = 'AMAB' -> biological sex 'M')
  assert.equal(checkChromosomalSexDiscordance('46,XY', 'F', 'AMAB'), null, '46,XY matches AMAB biological sex');
  assert.equal(checkChromosomalSexDiscordance('47,XXY', 'F', 'AMAB'), null);
  const amabWithXX = checkChromosomalSexDiscordance('46,XX', 'F', 'AMAB');
  assert.ok(amabWithXX && amabWithXX.discordant, '46,XX conflicts with AMAB biological sex');
  assert.match(formatSexDiscordanceWarning(amabWithXX), /AMAB/);

  // 4) AFAB (e.g. trans man: gender = 'M' square, sexAtBirth = 'AFAB' -> biological sex 'F')
  assert.equal(checkChromosomalSexDiscordance('46,XX', 'M', 'AFAB'), null, '46,XX matches AFAB biological sex');
  assert.equal(checkChromosomalSexDiscordance('45,X', 'M', 'AFAB'), null);
  const afabWithXY = checkChromosomalSexDiscordance('46,XY', 'M', 'AFAB');
  assert.ok(afabWithXY && afabWithXY.discordant, '46,XY conflicts with AFAB biological sex');
  assert.match(formatSexDiscordanceWarning(afabWithXY), /AFAB/);

  // 5) Unknown gender / UAAB or autosomal-only microarray: no false warning
  assert.equal(checkChromosomalSexDiscordance('46,XY', 'U', ''), null);
  assert.equal(checkChromosomalSexDiscordance('46,XX', 'M', 'UAAB'), null);
  assert.equal(checkChromosomalSexDiscordance('arr[GRCh38] 22q11.21(18912231_21465672)x1', 'M', ''), null);
  assert.equal(parseIscnSexChromosomes('arr[GRCh38] Xp22.31(6455152_8135644)x1'), null);

  // 6) Mixed XX/XY chimera
  const chim = checkChromosomalSexDiscordance('chi 46,XX[10]/46,XY[20]', 'M', '');
  assert.ok(chim && chim.discordant && chim.kind === 'chimera');
});

test('lookupIscn recognizes aneuploidies, balanced rearrangements, heteromorphisms, and imprinted ROH offline', async () => {
  const down = await lookupIscn({ variant: '47,XY,+21' });
  assert.equal(down.found, true);
  assert.equal(down.record.suggestedClassification, 'P');
  assert.equal(down.record.title, 'Trisomy 21 (Down syndrome)');
  assert.ok(down.links.some((l) => l.label === 'OMIM' && l.url.includes('190685')));

  const turner = await lookupIscn({ variant: '45,X' });
  assert.equal(turner.record.suggestedClassification, 'P');
  assert.match(turner.record.title, /Turner/);

  const rob = await lookupIscn({ variant: '45,XX,rob(13;14)(q10;q10)' });
  assert.equal(rob.record.suggestedClassification, 'BAL');
  assert.match(rob.record.clinicalNote, /uniparental disomy/i);

  const inv9 = await lookupIscn({ variant: '46,XX,inv(9)(p12q13)' });
  assert.equal(inv9.record.suggestedClassification, 'B');

  const normal = await lookupIscn({ variant: '46,XX' });
  assert.equal(normal.record.suggestedClassification, 'NEG');

  // Imprinted chromosome 15 ROH
  const roh15 = await lookupIscn({ variant: 'arr[GRCh38] 15q11.2q13.1(23600000_28500000)x2 hmz' }, async () => ({
    ok: true,
    json: async () => ({ cytoBand: [] })
  }));
  assert.equal(roh15.found, true);
  assert.equal(roh15.record.sizeLabel, '4.90 Mb');
  assert.match(roh15.record.clinicalNote, /Prader-Willi \/ Angelman/);
});

test('lookupIscn queries UCSC ClinGen dosage tracks and Ensembl genes for microarray and cytoband ISCN CNVs', async () => {
  clearIscnLookupCache();

  // 1) Microarray ISCN with coordinates: 22q11.21 deletion
  const mockFetch22 = async (url) => {
    if (url.includes('track=cytoBand')) {
      return { ok: true, json: async () => ({ cytoBand: [{ name: 'q11.21', chromStart: 17400000, chromEnd: 21700000 }] }) };
    }
    if (url.includes('track=clinGenHaplo')) {
      return {
        ok: true,
        json: async () => ({
          clinGenHaplo: [
            {
              name: 'ISCA-37446',
              geneSymbol: 'ISCA-37446',
              geneId: '22q11.2 recurrent (DGS) region (includes TBX1)',
              chromStart: 18924717,
              chromEnd: 21111383,
              haploScore: '3',
              haploDescription: 'Sufficient evidence for dosage pathogenicity',
              url: 'https://search.clinicalgenome.org/kb/gene-dosage/region/ISCA-37446'
            },
            {
              name: 'TBX1',
              geneSymbol: 'TBX1',
              chromStart: 19756702,
              chromEnd: 19783593,
              haploScore: '1',
              haploDescription: 'Little evidence'
            },
            {
              name: 'PRODH',
              geneSymbol: 'PRODH',
              chromStart: 18912780,
              chromEnd: 18936553,
              haploScore: '30',
              haploDescription: 'Autosomal recessive'
            }
          ]
        })
      };
    }
    if (url.includes('rest.ensembl.org/overlap/region/human/')) {
      return {
        ok: true,
        json: async () => ([
          { biotype: 'protein_coding', external_name: 'TBX1' },
          { biotype: 'protein_coding', external_name: 'COMT' },
          { biotype: 'lncRNA', external_name: 'LINC00896' }
        ])
      };
    }
    throw new Error('Unexpected URL: ' + url);
  };

  const res22 = await lookupIscn({ variant: 'arr[GRCh38] 22q11.21(18912231_21465672)x1' }, mockFetch22);
  assert.equal(res22.found, true);
  assert.equal(res22.record.suggestedClassification, 'P');
  assert.equal(res22.record.sizeLabel, '2.55 Mb');
  assert.equal(res22.record.recurrentRegions[0].id, 'ISCA-37446');
  assert.equal(res22.record.recurrentRegions[0].overlapPct, 100);
  assert.equal(res22.record.codingGeneCount, 2);
  assert.deepEqual(res22.record.codingGenesSample, ['TBX1', 'COMT']);
  assert.ok(res22.links.some((l) => l.label === 'Franklin' && l.url.includes('chr22-18912231-21465672-DEL-hg38')));

  // 2) Tiny 5 kb deletion inside a 2.2 Mb ISCA region (<50% overlap, no HI=3 gene) must NOT auto-suggest Pathogenic
  const tiny = await lookupIscn({ variant: 'arr[GRCh38] 22q11.21(19000000_19005000)x1' }, mockFetch22);
  assert.equal(tiny.record.suggestedClassification, '');
  assert.ok(tiny.record.recurrentRegions[0].overlapPct < 5);

  // 3) Structural karyotype deletion without bp coords: 46,XX,del(5)(p15.2) resolves coords via UCSC cytoBand
  assert.equal(parseIscn('46,XX,del(5)(p15.2)').startBand, 'p15.2');
  const mockFetch5p = async (url) => {
    if (url.includes('track=cytoBand')) {
      return { ok: true, json: async () => ({ cytoBand: [{ name: 'p15.2', chromStart: 9900000, chromEnd: 15000000 }] }) };
    }
    if (url.includes('track=clinGenHaplo')) {
      return {
        ok: true,
        json: async () => ({
          clinGenHaplo: [{
            name: 'TRIO',
            geneSymbol: 'TRIO',
            chromStart: 14143829,
            chromEnd: 14532135,
            haploScore: '3',
            haploDescription: 'Sufficient evidence'
          }]
        })
      };
    }
    return { ok: true, json: async () => ([]) };
  };

  const res5p = await lookupIscn({ variant: '46,XX,del(5)(p15.2)' }, mockFetch5p);
  assert.equal(res5p.found, true);
  assert.equal(res5p.record.suggestedClassification, 'P');
  assert.equal(res5p.record.dosageGenes[0].symbol, 'TRIO');
});
