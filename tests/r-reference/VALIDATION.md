# OPX 1.10.1 numerical validation (2026-12-28)

## Environment and results

Executed R 4.5.0 with pedtools 2.12.1, pedprobr 1.2.0, ribd 1.7.2,
kinship2 1.9.6.2 and clipp 2.0.0. Node.js 24.22.3 ran the OPX calculations. The reference packages
are used only for development and CI.

| Validation | Comparisons | Maximum absolute discrepancy |
| --- | ---: | ---: |
| Published cases and independent R references, including X-linked transmission and affected homozygote likelihood | 193 | 1.776 × 10⁻¹⁵ |
| Extended 48 synthetic pedigree structures (24 consanguineous), including exact/default and unflagged fast calculations | 12,418 | 1.554 × 10⁻¹⁴ |
| Extended suite, probability and coefficient comparisons only | 12,281 | 1.554 × 10⁻¹⁴ |
| Extended suite, conditional log-likelihood comparisons only | 137 | 1.421 × 10⁻¹⁴ |

All **12,611 comparisons** met the predefined absolute tolerance of 10⁻¹⁰.
The last two rows partition the 12,418 extended comparisons. Multiple
measurements and algorithm runs come from each pedigree. The default solver
resolved all 48 extended pedigrees without an approximation flag, switching to
exact enumeration as necessary. All **235 automated Node tests** passed.
These results establish numerical agreement under the tested assumptions.
Clinical calibration of risk estimates and diagnostic accuracy of the
inheritance ranking remain untested.

## Explicitly forced approximation

For the separate fast-only path (`exact:false`), the results were flagged
approximate in 7 of the 48 synthetic pedigrees (311 comparisons). Largest
absolute posterior probability discrepancy was 0.477187142289106
(47.72 percentage points), and largest conditional likelihood discrepancy
was 0.003067705632358378. These observed discrepancies under forced
approximation cannot bound error in other pedigrees. They are
excluded from the exact/unflagged agreement counts above. No exact result
was claimed for them. The normal automatic solver resolved all 48 fixtures
without an approximation flag. Larger/deeper pedigrees may exceed its
enumeration or search budgets. The dialog and CSV flag approximate
compatibility scores independently of approximations in the selected risk
model and recommend independent verification before clinical use.

## Scope

- 48 distinct ordered synthetic pedigree structures generated with deterministic
  seed 1330665522; no patient data. Half contain consanguineous unions. Reproduce
  structures and all raw comparisons with `OPX_REFERENCE_REPORT` as documented
  in the README.
- Conditioned familial variants, known founder genotypes, founder and non-founder AD index individuals, diploid autosomal
  AD / compound AR models and selected X-linked scenarios; incidental
  population alleles, genetic heterogeneity, uncertain phasing, full disease
  incidence models, and all possible pedigrees are not established by this run.
- The X-linked test compares the probability of an affected daughter under
  full recessive penetrance, zero heterozygote penetrance and zero phenocopy
  risk with the independent probability of two copies (1/8). Whether
  homozygous females and hemizygous males have equal penetrance for a given
  disorder requires separate clinical assessment.
- Constant phenocopy risk and assay performance are assumed inputs.
- The inheritance ranking is exploratory. Tests vary identifier order and
  evidence while keeping the index fixed. OPX does not expose a separate
  choice of peeling root.

## Application smoke test

Production bundle compiled and typechecked. On local Chromium, a synthetic
pedigree was imported through the application's PED importer. In the cascade
dialog, a negative result for a different MYBPC3 variant left the relative's
risk at 50%. Switching to the familial variant and editing targeted-test
sensitivity to 90% (specificity 100%) through the actual input changed the
result to 9.0909%. The dialog opened at a 390 × 844 viewport without page
errors. Further checks covered the GBA1 preset after manual selection and
individual percentages on the pedigree for XLD and AR examples.
