import { hpoId } from 'pedigree/model/conditionIds';
import { translate } from 'pedigree/i18n';

// Only a coded phenotype gets a link. The URL contains the public ontology
// identifier, never the person's name or any text from the pedigree.
export function createHpoLink(value, label) {
  var id = hpoId(value);
  if (!id) return null;

  var link = document.createElement('a');
  var title = translate('Open HPO term') + ': ' + id;
  link.className = 'hpo-term-link';
  link.href = 'https://monarchinitiative.org/' + encodeURIComponent(id);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.title = title;
  link.textContent = label || id;
  return link;
}
