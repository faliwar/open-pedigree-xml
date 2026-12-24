# Independent Elston-Stewart likelihood and genotype-probability oracle.
# Accept raw synthetic pedigrees/observations, never OPX likelihood vectors.
suppressPackageStartupMessages(library(clipp))
suppressPackageStartupMessages(library(jsonlite))
suppressPackageStartupMessages(library(ribd))
fixtures <- fromJSON(paste(readLines(file("stdin"), warn=FALSE),collapse=""), simplifyVector=FALSE)
reference <- function(f) {
  p <- f$people
  ids <- as.integer(names(p))
  father <- vapply(p,function(x) if(is.null(x$f)) NA_integer_ else as.integer(x$f),integer(1))
  mother <- vapply(p,function(x) if(is.null(x$m)) NA_integer_ else as.integer(x$m),integer(1))
  sex <- vapply(p,function(x) if(x$sex=="M") 1L else 2L,integer(1))
  fam <- data.frame(indiv=ids,father=father,mother=mother)
  compound <- f$mode=="AR"
  freq <- if(compound) c(.98,.01,.01) else c(.99,.01)
  genotypes <- names(geno_freq_monogenic(freq,annotate=TRUE))
  # Allele 1 = wild type; 2 and (in compound models) 3 are the familial variants.
  alleles <- strsplit(genotypes,"/",fixed=TRUE)
  dosage <- vapply(alleles,function(x) sum(x!="1"),integer(1))
  gf <- geno_freq_monogenic(freq)
  trans <- trans_monogenic(length(freq))
  base <- matrix(1,nrow(fam),length(gf))
  for (id in names(f$founders)) base[match(as.integer(id),ids),] <- as.numeric(genotypes==f$founders[[id]])
  base[match(f$index,ids),] <- as.numeric(genotypes==if(compound) "2/3" else "1/2")
  obs <- base
  for (id in names(f$observations)) {
    o <- f$observations[[id]]
    i <- match(as.integer(id),ids)
    # Independent cumulative probability of disease by observed age under
    # age-specific penetrance and an explicitly constant background risk.
    cum <- max(0,min(1,(o$age-f$from)/(f$to-f$from)))*f$pen
    relevant <- if(compound) dosage==2 else dosage>0
    pa <- 1-(1-cum*relevant)*(1-f$eps)
    obs[i,] <- obs[i,] * if(o$affected) pa else 1-pa
    if (!is.null(o$test)) {
      has <- vapply(alleles,function(x) as.character(o$test$allele) %in% x,logical(1))
      pr <- ifelse(has,f$sensitivity,1-f$specificity)
      obs[i,] <- obs[i,] * if(o$test$positive) pr else 1-pr
    }
  }
  logBase <- pedigree_loglikelihood(fam,gf,trans,base)
  logObs <- pedigree_loglikelihood(fam,gf,trans,obs)
  stopifnot(is.finite(logBase),is.finite(logObs),logObs <= logBase + 1e-10)
  probs <- t(vapply(ids,function(id) {
    pr <- genotype_probabilities(id,fam,gf,trans,obs)
    stopifnot(all(is.finite(pr)),abs(sum(pr)-1)<1e-10)
    vapply(0:2,function(d) sum(pr[dosage==d]),numeric(1))
  },numeric(3)))
  pedigree <- pedtools::ped(id=ids,fid=ifelse(is.na(father),0,father),mid=ifelse(is.na(mother),0,mother),sex=sex)
  phi <- ribd::kinship(pedigree)
  ph2 <- as.matrix(kinship2::kinship(id=ids,dadid=ifelse(is.na(father),0,father),momid=ifelse(is.na(mother),0,mother),sex=sex))
  ph2 <- ph2[as.character(ids),as.character(ids)]
  stopifnot(max(abs(phi-ph2))<1e-12)
  list(name=f$name,likelihood=exp(logObs-logBase),logLikelihood=logObs-logBase,dosage=unname(probs),phi=unname(phi),F=unname(2*diag(phi)-1))
}
out <- lapply(fixtures, reference)
cat(toJSON(list(clippVersion=as.character(packageVersion("clipp")),RVersion=as.character(getRversion()),families=out),auto_unbox=TRUE,digits=16))
