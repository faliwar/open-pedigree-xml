import { createInstance } from 'i18next';
import en from './locales/ui/en.json' with { type: 'json' };
import ptBR from './locales/ui/pt-BR.json' with { type: 'json' };

// Local resources must be ready for the first render, including offline and Apps Script.
const ui = createInstance();
ui.init({
  resources: { en: { translation: en }, 'pt-BR': { translation: ptBR } },
  lng: 'en',
  fallbackLng: 'en',
  load: 'currentOnly',
  initAsync: false,
  returnEmptyString: false
});

// Only pass UI keys and numeric counts. Clinical text stays outside i18next.
export function t(key, { count } = {}) {
  const options = { lng: getLanguage() };
  if (Number.isFinite(count)) options.count = count;
  return ui.t(key, options);
}

// Models expose English labels alongside stored codes. Only match a
// complete preset within its own group. Never use a record value as an i18next key.
export function presetLabels(group, language) {
  // A report may be produced in a different language from the interface.
  const localize = language ? ui.getFixedT(language) : t;
  const keys = new Map(Object.entries(en[group]).map(([key, label]) => [label, group + '.' + key]));
  return value => keys.has(value) ? localize(keys.get(value)) : value;
}

const knownImportError = presetLabels('importError');

// Preserve the parser's original input line, identifier or XML diagnostics verbatim.
export function importError(detail) {
  for (const [key, prefix] of Object.entries(en.importPrefix)) {
    if (detail.startsWith(prefix)) return t('importPrefix.' + key) + detail.slice(prefix.length);
  }
  return knownImportError(detail);
}

// Insert file names literally after translation, including any '$' replacement patterns.
export function fileMessage(key, name) {
  return t(key).replace('{file}', () => name);
}

// At startup only, a supported URL override takes precedence over the host page.
export function getLanguage(requestedLanguage) {
  if (typeof requestedLanguage === 'string') {
    const lang = requestedLanguage.toLowerCase();
    if (lang === 'pt-br') return 'pt-BR';
    if (lang === 'en') return 'en';
  }
  var pageLanguage = document.documentElement.getAttribute('lang') || 'en';
  return pageLanguage.toLowerCase().indexOf('pt') === 0 ? 'pt-BR' : 'en';
}
