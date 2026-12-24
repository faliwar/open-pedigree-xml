# Independent pedigree reference tests (R)

This is a development/CI check, not an application dependency or a clinical certification.
Install R >= 4.2, then run:

    Rscript tests/r-reference/install.R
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

Mode ranking compares phenotypes only; molecular evidence is applied to the selected mode, because its variant scope and phase are not comparable across modes.

The R packages run only in validation; neither R nor its packages are included in the application bundle.
