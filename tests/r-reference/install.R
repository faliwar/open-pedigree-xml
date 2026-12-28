# Pin the reference library versions used for the numerical cross-check.
options(repos=c(CRAN="https://cloud.r-project.org"))
if (!requireNamespace("remotes",quietly=TRUE)) install.packages("remotes")
if (!requireNamespace("jsonlite",quietly=TRUE)) install.packages("jsonlite")
versions <- c(kinship2="1.9.6.2",pedmut="0.9.1",pedtools="2.12.1",pedprobr="1.2.0",ribd="1.7.2",clipp="2.0.0")
for (p in names(versions)) {
  if (!requireNamespace(p,quietly=TRUE) || as.character(packageVersion(p)) != versions[[p]])
    remotes::install_version(p, version=versions[[p]], dependencies=NA, upgrade="never")
}
