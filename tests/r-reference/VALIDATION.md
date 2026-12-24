# Reproducible numerical validation: 2026-12-24

## Environment and results

Executed R 4.6.2 with pedtools 2.12.1, pedprobr 1.2.0, ribd 1.7.2,
kinship2 1.9.6.2 and clipp 2.0.0; Node.js 24.24.0. Reference packages are
installed exclusively for development and CI, not shipped in OPX.

| Validation | Comparisons | Maximum absolute discrepancy |
| --- | ---: | ---: |
| Original published-case and independent R reference suite, including new X-linked consanguinity regressions | 191 | 4.441 × 10⁻¹⁶ |
| Extended 48 synthetic pedigree structures (24 consanguineous), including exact/default and unflagged fast calculations | 12,418 | 7.105 × 10⁻¹⁵ |
| Extended suite, probability and coefficient comparisons only | (subset) | 5.551 × 10⁻¹⁵ |
| Extended suite, conditional log-likelihood comparisons only | (subset) | 7.105 × 10⁻¹⁵ |

Total: 12,609 numerical comparisons met the predefined absolute tolerance
of 10⁻¹⁰. All 48 extended fixtures had an exact default result (i.e., no
approximation flag); the default selected exact enumeration as necessary.
This is numerical agreement under the tested assumptions, not a clinical
validation study. The counts include multiple related measurements from
one pedigree and forced/default algorithm runs. In addition, all **211**
automated Node tests passed with zero failures.

## Explicitly forced approximation

For the separate fast-only path (`exact:false`), the results were flagged
approximate in 7 of the 48 synthetic pedigrees (311 comparisons). Largest
absolute posterior probability discrepancy was 0.477187142289106
(47.72 percentage points), and largest conditional likelihood discrepancy
was 0.003067705632358378. These are observed discrepancies for deliberately
forced approximation, not an error bound for general pedigrees. They are
excluded from the exact/unflagged agreement counts above. No exact result
was claimed for them. The normal automatic solver resolved all 48 fixtures
without an approximation flag. Larger/deeper pedigrees may exceed its
enumeration or search budgets; the user-facing approximation warning and
exported report explicitly recommend independent verification before
clinical use. This is an important limitation for peer review.

## Scope

- 48 distinct ordered synthetic pedigree structures generated with deterministic
  seed 1330665522; no patient data. Half contain consanguineous unions. Reproduce
  structures and all raw comparisons with `OPX_REFERENCE_REPORT` as documented
  in the README.
- Conditioned familial variants, known founder genotypes, founder and non-founder AD index individuals, diploid autosomal
  AD / compound AR models and selected X-linked scenarios; incidental
  population alleles, genetic heterogeneity, uncertain phasing, full disease
  incidence models, and all possible pedigrees are not established by this run.
- Constant phenocopy risk and assumed assay performance are modeling inputs,
  not clinical estimates validated by these experiments.
- Relative inheritance-mode ranking remains an exploratory score, not a
  calibrated probability or diagnosis. Absolute root selection is not an
  exposed feature; invariance of traversal through identifier permutations
  and evidence changes was tested.

## Application smoke test

Production bundle compiled and typechecked. On local Chromium, a synthetic
pedigree was imported through the application's PED importer. In the cascade
dialog, a negative result for a different MYBPC3 variant left the relative's
risk at 50%; switching to the familial variant and editing targeted-test
sensitivity to 90% (specificity 100%) through the actual input changed the
result to 9.0909%. The dialog also opened at 390 × 844 viewport; no page errors
were reported. This is a limited UI smoke test, not a comprehensive browser
or clinical validation.
