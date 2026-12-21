/** Small shared model contracts. These are not validators for imported files
 * and do not describe every optional property of the legacy graph. */

export type PersonId = number;
export type RelationshipId = number;
export type PedigreeGender = 'M' | 'F' | 'U';
export type MondoId = `MONDO:${string}`;
export type HpoId = `HP:${string}`;
export type DiagnosisKey = string; // Includes coded diagnoses and legacy free text.
export type CarrierStatus = '' | 'affected' | 'carrier' | 'presymptomatic';

export interface DiagnosisDetails {
  type: string;
  onset: string;
  atdiag: string;
  note: string;
  fields: ReadonlyArray<{ name: string; value: string }>;
  /** External catalogue code; not necessarily a MONDO or OMIM identifier. */
  code?: string;
  shortTitle?: string;
  status?: string;
  ontologyLabel?: string;
  omim?: string;
}

export interface VariantFields {
  gene: string;
  transcript: string;
  variant: string;
  protein: string;
}

export interface GenotypeFields {
  /** A zygosity code or a modality-specific observation, e.g. copy number. */
  zygosity: string;
}

export type IndexGenotype = 'het' | 'biallelic';
export type GenotypeProbabilities = readonly [
  neither: number, firstOnly: number, secondOnly: number, twoCopies: number
];

export interface GeneticTest extends VariantFields, GenotypeFields {
  testType: '' | 'targeted' | 'cytogenetics';
  classification: string;
  method: string;
  lab: string;
  date: string;
  comment: string;
  invitaeName?: string;
  invitaeValue?: string;
}

export interface PersonProperties {
  gender: PedigreeGender;
  fName?: string;
  lName?: string;
  externalID?: string;
  probandFlag?: boolean;
  carrierStatus?: CarrierStatus;
  disorders?: readonly DiagnosisKey[];
  disorderDetails?: Readonly<Record<DiagnosisKey, DiagnosisDetails>>;
  geneticTests?: readonly GeneticTest[];
  hpoTerms?: readonly string[]; // Free-text phenotypes are supported too.
  hpoAbsent?: readonly string[];
  hpoLabels?: Readonly<Partial<Record<HpoId, string>>>;
}

export interface RelationshipProperties {
  consangr?: 'A' | 'Y' | 'N';
  relationDegree?: string;
  broken?: boolean;
}
