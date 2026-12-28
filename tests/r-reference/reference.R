# Independent reference calculations with published CRAN implementations.
# The OPX tracks index-derived familial alleles, not all population variants.
# Known founder genotypes below exclude incidental variants so the models agree.
# pedprobr supplies the *joint* genotype distribution; clinical assay/phenotype
# likelihoods are explicitly applied to that distribution, not borrowed from OPX.
suppressPackageStartupMessages(library(pedprobr))
suppressPackageStartupMessages(library(ribd))
suppressPackageStartupMessages(library(jsonlite))
stopifnot(packageVersion("pedprobr") >= "1.2.0")
out <- list()
has <- function(g, allele="A") grepl(paste0("(^|/)",allele,"(/|$)"), g)
weighted <- function(tab, event, weight=rep(1,nrow(tab))) {
  mass <- tab$prob * weight
  stopifnot(sum(mass)>0)
  sum(mass * event)/sum(mass)
}
negative <- function(has, sens, spec) ifelse(has, 1-sens, spec)
dist <- function(p, ids) oneMarkerDistribution(p, ids=ids, output="table", verbose=FALSE)

# AD: a known heterozygous father and noncarrier mother. A test of another
# gene/allele is no evidence for A. Targeted assay examples with exact and
# imperfect performance. Specificity means P(negative | no A).
ad <- nuclearPed(1) |> addMarker(geno=c("A/W","W/W",NA),afreq=c(W=.99,A=.01))
tab <- dist(ad,3)
a <- has(tab[["3"]])
out$AD_unrelated <- weighted(tab,a)
out$AD_other_variant <- weighted(tab,a)
out$AD_target_positive <- weighted(tab,a,as.numeric(a))
out$AD_target_negative <- weighted(tab,a,negative(a,1,1))
out$AD_imperfect_negative <- weighted(tab,a,negative(a,.90,.95))

# CF: two carrier parents, affected index, healthy sibling. Ogino & Wilson 2004
# Fig. 2A: historical 90% sensitivity and 100% specificity, not clinical defaults.
ar <- nuclearPed(2) |> addMarker(geno=c("A/W","A/W","A/A",NA),afreq=c(W=.99,A=.01))
tab <- dist(ar,4); a <- has(tab[["4"]]); healthy <- tab[["4"]]!="A/A"
out$CF_prior <- weighted(tab,a,healthy)
out$CF_screen <- weighted(tab,a,healthy*negative(a,.90,1))

# Three-allele locus: distinct parental variants A and B, index A/B. A-only
# negative in sibling excludes A, not B. The second scenario includes descendants.
ab <- nuclearPed(2) |> addMarker(geno=c("A/W","B/W","A/B",NA),afreq=c(W=.98,A=.01,B=.01))
tab <- dist(ab,4); a <- has(tab[["4"]]); b <- has(tab[["4"]],"B")
out$compound_partial <- weighted(tab,a|b,!a & tab[["4"]]!="A/B")
out$compound_biallelic <- weighted(tab,tab[["4"]]=="A/B",!a)
out$compound_both_negative <- weighted(tab,a|b,!a & !b)
ab2 <- ped(id=1:6,fid=c(0,0,1,1,0,4),mid=c(0,0,2,2,0,5),sex=c(1,2,2,1,2,2)) |>
  addMarker(geno=c("A/W","B/W","A/B",NA,"W/W",NA),afreq=c(W=.98,A=.01,B=.01))
tab <- dist(ab2,c(4,6))
a4 <- has(tab[["4"]]); b4 <- has(tab[["4"]],"B"); b6 <- has(tab[["6"]],"B")
out$compound_joint_parent <- weighted(tab,a4|b4,!a4 & b6)
out$compound_joint_child <- weighted(tab,has(tab[["6"]])|b6,!a4 & b6)

# X-linked: obligate carrier mother, affected index son, daughter with three
# unaffected sons. Ogino & Wilson 2004 Fig. 1, full penetrance/no de novo.
x <- ped(id=1:8,fid=c(0,0,1,1,0,5,5,5),mid=c(0,0,2,2,0,4,4,4),sex=c(1,2,1,2,1,1,1,1)) |>
  addMarker(geno=c("W","A/W","A",NA,"W","W","W","W"),afreq=c(W=.99,A=.01),chrom="X")
tab <- dist(x,4)
out$XLR_Kennedy <- weighted(tab,has(tab[["4"]]))

# A heterozygous X-linked founder's son and daughter have a daughter,
# who may receive the same variant through both parents. Compare physical
# genotype dosage and further transmission in an independent X-linked model.
xloop <- ped(id=1:7,fid=c(0,0,2,2,3,0,6),mid=c(0,0,1,1,4,0,5),sex=c(2,1,1,2,2,1,1)) |>
  addMarker(geno=c("A/W","W",NA,NA,NA,"W",NA),afreq=c(W=.99,A=.01),chrom="X")
tab <- dist(xloop,5)
out$X_homozygote <- weighted(tab,tab[["5"]]=="A/A")
tab <- dist(xloop,7)
out$X_grandson <- weighted(tab,has(tab[["7"]]))

# Overlapping consanguinity: two independent R package implementations for
# every pairwise coefficient and individual's F (not merely first cousins).
id <- 1:10
father <- c(0,0,1,1,3,3,5,5,5,9)
mother <- c(0,0,2,2,4,4,4,6,6,7)
sex <- c(1,2,1,2,1,2,2,2,1,1)
p <- ped(id=id,fid=father,mid=mother,sex=sex)
phi <- ribd::kinship(p)
F <- ribd::inbreeding(p)
phi2 <- as.matrix(kinship2::kinship(id=id,dadid=father,momid=mother,sex=sex))
phi2 <- phi2[as.character(id),as.character(id)]
stopifnot(max(abs(phi-phi2)) < 1e-12, max(abs(F - (2*diag(phi2)-1))) < 1e-12)
# With the same ten-person loop, two distinct familial alleles originate in
# the two known heterozygous founders. Compare all dosage bins for all people.
complex <- addMarker(p, geno=c("A/W","B/W",rep(NA,5),"A/B",NA,NA),afreq=c(W=.98,A=.01,B=.01))
out$complexCompound <- unname(t(sapply(id, function(i) {
  if (i == 1 || i == 2) return(c(0,1,0))
  if (i == 8) return(c(0,0,1))
  tab <- dist(complex,i)
  count <- as.integer(has(tab[[as.character(i)]])) + as.integer(has(tab[[as.character(i)]],"B"))
  count[tab[[as.character(i)]] %in% c("A/A","B/B")] <- 2L
  sapply(0:2,function(k) sum(tab$prob[count==k]))
})))
out$phi <- unname(phi)
out$F <- unname(F)
out$versions <- as.list(sapply(c("pedtools","pedprobr","ribd","kinship2"),function(s) as.character(packageVersion(s))))
cat(toJSON(out,auto_unbox=TRUE,digits=16))
