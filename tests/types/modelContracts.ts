import { hpoId, mondoId } from 'pedigree/model/conditionIds';
import type { MondoId } from 'pedigree/model/types';
import { parseGeneticText } from 'pedigree/model/geneticTextParser';
import { curveLifetime, parsePenetranceCurve } from 'pedigree/model/penetrance';
import { sexAtBirthFor } from 'pedigree/model/twinSex';

// Compile-only assertions. Do not execute this file.
const acceptMondo = (_id: MondoId | null): void => {};
acceptMondo(mondoId('MONDO:0005277'));
// @ts-expect-error A phenotype code cannot be used as a MONDO diagnosis ID.
acceptMondo(hpoId('HP:0002076'));
// @ts-expect-error The parser returns a typed genetic test with a defined set of modalities.
parseGeneticText('BRCA1 c.68_69del')[0].testType = 'unknown-modality';

const curve = parsePenetranceCurve('40:10');
if (curve) curveLifetime(curve);
// @ts-expect-error An unparsed curve may be null.
curveLifetime(curve);
// @ts-expect-error A birthday string is not a pedigree sex code.
sexAtBirthFor('2000-01-01');
