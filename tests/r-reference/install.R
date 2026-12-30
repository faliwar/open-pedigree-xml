# Pin the reference library versions used for the numerical cross-check.
options(repos = c(CRAN = "https://cloud.r-project.org"), timeout = max(300, getOption("timeout")))
versions <- c(kinship2="1.9.6.2",pedmut="0.9.1",pedtools="2.12.1",pedprobr="1.2.0",ribd="1.7.2",clipp="2.0.0")

ready <- function(pkg, version) {
  # Check the version before loading so an old namespace cannot mask an upgrade.
  if (!is.null(version)) {
    installed <- tryCatch(as.character(packageVersion(pkg)), error = function(e) NULL)
    if (!identical(installed, version)) return(FALSE)
  }
  requireNamespace(pkg, quietly = TRUE)
}

ensure_package <- function(pkg, version = NULL) {
  if (ready(pkg, version)) return(invisible(TRUE))
  if (!is.null(version)) ensure_package("remotes")
  for (attempt in 1:3) {
    message("Installing ", pkg, " (attempt ", attempt, "/3)")
    tryCatch({
      if (is.null(version)) {
        install.packages(pkg)
      } else {
        remotes::install_version(pkg, version = version, dependencies = NA, upgrade = "never")
      }
    }, error = function(e) message(conditionMessage(e)))
    # A download or compilation failure can be just a warning in R.
    if (ready(pkg, version)) return(invisible(TRUE))
    if (attempt < 3) Sys.sleep(5 * attempt)
  }
  stop("Cannot load required R package ", pkg, if (!is.null(version)) paste(" version", version),
       " after 3 installation attempts.", call. = FALSE)
}

ensure_package("jsonlite")
for (pkg in names(versions)) ensure_package(pkg, versions[[pkg]])
