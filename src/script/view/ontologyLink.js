import { hpoId, mondoId } from 'pedigree/model/conditionIds';
import { translate } from 'pedigree/i18n';

// Only a coded phenotype gets a link. The URL contains the public ontology
// identifier, never the person's name or any text from the pedigree.
function createTermLink(id, label, message, cssClass) {
  if (!id) return null;

  var link = document.createElement('a');
  var title = translate(message) + ': ' + id;
  link.setAttribute('data-no-translate', '1');
  link.className = 'ontology-term-link ' + cssClass;
  link.href = 'https://monarchinitiative.org/' + encodeURIComponent(id);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.title = title;
  link.textContent = label || id;
  return link;
}

export function createHpoLink(value, label) {
  return createTermLink(hpoId(value), label, 'Open HPO term', 'hpo-term-link');
}

export function createMondoLink(value, label) {
  return createTermLink(mondoId(value), label, 'Open MONDO term', 'mondo-term-link');
}
