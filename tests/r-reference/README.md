# Independent pedigree reference tests (R)

This is a development/CI check, not an application dependency or a clinical certification.
Install R >= 4.2, then run:

    Rscript --vanilla tests/r-reference/install.R
    npm run test:r-reference

The executable R reference uses published CRAN packages [pedprobr](https://cran.r-project.org/package=pedprobr) (Elston–Stewart likelihood and conditional genotype distributions), [pedtools](https://cran.r-project.org/package=pedtools), [ribd](https://cran.r-project.org/package=ribd) and [kinship2](https://cran.r-project.org/package=kinship2). No OPX code is used by the R calculations. Genotype-specific assay/phenotype likelihoods are applied to the package's independent distribution, with explicitly stated assumptions. The JS comparison imports the actual cascade-dialog evidence builder and engine; the R script is run on every invocation, not replaced by stored numbers. A missing package or numerical discrepancy fails the check.

- Synthetic AD, recessive (including a three-allele compound heterozygote), X-linked, and complex overlapping-consanguinity pedigrees: compare posterior allele dosage, risk, and pairwise kinship and inbreeding coefficients. Both ribd and kinship2 must agree on the relatedness coefficients.
- The CF residual risk example (2/3 to 1/6 after a negative screen with 90% sensitivity and 100% specificity) and X-linked Kennedy example (1/9) reproduce [Ogino and Wilson (2004), Figs. 1–2](https://pmc.ncbi.nlm.nih.gov/articles/PMC1867463/).
- The conditioning assumptions match the OPX model of *familial* copies: the R simulations explicitly specify founder genotypes, excluding incidental pathogenic alleles. These are not models of total carrier risk for untracked population variants; calculations do not validate clinical performance for every assay, age, penetrance curve or disease.
- The reference deliberately checks both exact and automatic solving of a ten-person pedigree with overlapping consanguinity. It fails if the automatic solver marks this small case approximate.
- Versions and maximum absolute difference are printed. Tolerance is 1e-10 in probability units.

## Molecular evidence in the dialog

An unambiguous structured index record with an identical gene, transcript (including absence), and molecular HGVS is required. Generic marks, gene-matched but differently annotated variants, benign variants and unresolved results do not supply molecular evidence. When two distinct variants are recorded in the same transcript and the index is explicitly set as biallelic, the model integrates the two possible parental phases and handles A-only and B-only test results separately, including two copies of the same allele in relatives. The user must confirm the index variants are in trans when selecting biallelic. A positive assay establishes presence, not independently validated dosage.

The displayed targeted-test sensitivity and specificity are **assumed, editable** parameters (99.99% defaults, not validated clinical performance). A gene-level negative screen without a variant is ignored unless the user confirms it covers *all* selected familial variants and enters screening sensitivity and specificity. Use these settings only when all included tests of that category share the stated performance; otherwise leave screens excluded and review manually. Coverage confirmation is deliberately not persisted across pedigrees or presets. Duplicate identical results are not counted as independent tests. Conflicting or incompletely scoped results are not conclusive. Clinical records and pedigree symbols themselves remain unchanged.

## Inheritance-mode compatibility

The comparison conditions on a carrier index (biallelic for AR). For each mode
OPX averages the phenotype likelihood over the grid below, including zero
likelihoods. It divides each mean by the sum of the five means. Equal weight
per mode and equal weight per grid point **within** a mode are explicit
modeling choices. No epidemiological frequencies are assumed. The percentages
measure relative compatibility among these models and depend on the grid.
They do not estimate the probability of a diagnosis.

| Mode | Heterozygous female penetrance (%) | De novo proportion (%) |
| --- | --- | --- |
| AD | General penetrance | 2, 20, 50 |
| AR | Single-copy carriers have background risk only | 0 |
| XLR | 0, 10, 25 | 2, 15, 100/3 |
| XLD | 50, 75, 100 | 2, 15, 100/3 |
| MT | General penetrance | 0 |

General penetrance takes values of 50%, 80% and 100%. With an age curve or
multiple conditions the general grid scales the corresponding lifetime
penetrances. For multiple conditions the female grid scales the condition's
baseline penetrance. The X-linked models use their configured mutation ratio
and reproductive fitness. XLR and XLD assign the general penetrance to
hemizygous males and homozygous females. Only heterozygotes use the female
penetrance setting. Sharing a penetrance parameter across genotypes without
a wild-type X is a simplifying assumption that may fail for particular
disorders. The MT model assumes transmission from a carrier
mother to every child and omits heteroplasmy. This can favor MT in a sibship
with several affected children and unknown parental status. Y-linked
transmission remains available for manual analysis.

The active model supplies the age, phenocopy and observation settings for
all five candidates. Unrecorded diagnoses contribute no evidence unless
the existing unaffected-relative option is enabled and age or congenital
onset permits assessment. With ascertainment correction, an affected index
contributes a factor of one when genetic expression is possible at that age
and the background probability otherwise. Molecular evidence applies only
to the selected risk calculation. Relatedness affects transmissions and
allele origins through drawn ancestors. No additional AR multiplier or
assumed cousin relationship is applied.

The score tracks the index person’s familial alleles. A separate pathogenic
allele introduced by an unrelated partner in a cousin’s branch can explain
recessive disease in that branch but lies outside this model. A low AR score
therefore cannot exclude a known recessive disorder. The dialog and CSV flag
the ranking if any candidate uses an approximation. If a limited search finds
zero likelihood for every grid point of a mode, OPX withholds the comparison.

The analytic checks in [cascadeModeRanking.test.mjs](../cascadeModeRanking.test.mjs)
cover equal likelihoods and recurrence in siblings. Choosing a mode preserves
its saved parameters. A grid point does not provide a clinical parameter estimate.

The R packages run only in validation; neither R nor its packages are included in the application bundle.

## Extended validation for peer review

[clipp](https://cran.r-project.org/package=clipp) independently calculates
Elston–Stewart conditional genotype distributions and joint log-likelihoods.
Its input consists of raw synthetic family structures, ages, recorded phenotype
states and assay results. The R code builds cumulative penetrance and assay
likelihoods independently; it never receives OPX likelihood arrays. The founder
genotypes and index genotype are conditioned on in both implementations, to
exclude unrelated population variants. In particular, compare likelihood ratios
rather than unconditioned likelihoods:

    P(observations | index genotype, founder genotypes)
       = P(observations, founder genotypes | index genotype)
         / P(founder genotypes | index genotype)

The seeded suite generates 48 different ordered pedigree structures (24 AD,
24 compound AR; 12 with and 12 without consanguinity in each mode), each of 9–12
people. Half the AD cases have a founder index, half a non-founder index. It varies ages, penetrance, constant background phenocopy probability
(0.1%, 1%, 5%, 12%), and targeted assay sensitivity/specificity. Both versions
of inference (forced exact and default automatic) must agree with clipp on
normalized genotype dosage, probability of at least one familial allele, and
the conditional joint likelihood. The same pedigrees are tested against ribd
and kinship2 for phi and F. A deliberately forced fast approximation is checked
separately and must be flagged if it differs; the approximation is not asserted
to agree with exact inference.

The new unit tests also permute individual identifiers (including zero) to
change computational traversal order while holding the index fixed, permute
evidence keys, add/remove/re-add evidence on the same graph, verify probability
normalization, and check elementary Mendelian results without evidence. There
is no independently selectable peeling root in OPX, so the tests are not
claimed to exercise such an option. Renumbering is not changing the proband,
which can legitimately change conditioning.

For a known age, the evidence model now uses complementary probabilities
for observed affected and observed unaffected states:

    P(affected by t | g) = 1 - (1 - p_g(t)) (1 - epsilon)
    P(unaffected at t | g) = (1 - p_g(t)) (1 - epsilon)

Here epsilon is a user-specified, age-independent background risk, not a
calibrated age-specific incidence measure. For affected relatives with unknown
age, lifetime penetrance is used; an unrecorded condition at unknown age is not
treated as known unaffected unless the model is congenital. The model uses
recorded age (not age at diagnosis) and assumes conditional independence
between different conditions. Ascertainment adjustment in the exploratory
mode-ranking score is separate. Agreement with R does not establish clinical
calibration of the scores, parameter grid or age-dependent penetrance settings.

An additional corrected numerical error is that even in single-familial-copy
AD, AR carrier and X-linked models, consanguineous descendants can inherit
two physical copies of the same familial allele. The internal genotype states
now retain both homologs, including homozygotes, rather than collapsing their
transmission to that of a heterozygote. Regression tests include a hand-derived
autosomal example with (P(AA)=1/16) and a subsequent child's risk of 1/4
(previously 7/32), and an X-linked consanguineous example independently verified
with pedprobr. A heterozygous non-founder index is also explicitly conditioned
on exactly one physical copy, excluding homozygous configurations before
normalizing the evidence likelihood. This is validated by the non-founder AD
fixtures and an analytical 2/3 parental posterior regression.

### Recreate the supplement data

    OPX_REFERENCE_REPORT=opx-reference npm run test:r-reference

The extended suite writes a JSON report with seed, raw synthetic fixtures,
summary statistics and flagged approximation comparisons, plus a CSV with
each numerical comparison against clipp, ribd or kinship2. This output is
optional and not tracked in a normal test run. On Windows PowerShell set
`$env:OPX_REFERENCE_REPORT = 'opx-reference'` first, then run the npm command.

See [VALIDATION.md](VALIDATION.md) for the measured results of this run and
limitations. The number of numerical comparisons is **not** the number of
independent families; multiple matrix entries and algorithm runs come from
the same pedigree. The six pedigree package versions are pinned by `install.R`. The installer checks
that each package loads and retries failed installations up to three attempts.
The numerical comparisons run once, with no retries or skipped checks.
