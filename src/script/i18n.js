import { createInstance } from 'i18next';
import en from './locales/ui/en.json' with { type: 'json' };
import ptBR from './locales/ui/pt-BR.json' with { type: 'json' };
import translations from './locales/pt-BR.json' with { type: 'json' };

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

// Keep legacy message fragments in catalogue order. Exclude self-matches such as
// "Consultand" in "Consultando(a)" so an observer pass cannot expand them forever.
const fragments = Object.keys(translations).filter(key =>
  key.length > 8 && !translations[key].includes(key)
);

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

/** Portuguese text for a key whatever the page language (for documents written in Portuguese) */
export function toPortuguese(text) {
  return Object.prototype.hasOwnProperty.call(translations, text) ? translations[text] : text;
}

// Use only for interface strings. Preserve free text in fields with preset choices.
export function translateChoice(value, choices, localize = translate) {
  return choices && choices.includes(value) ? localize(value) : value;
}

export function translate(text) {
  if (typeof text !== 'string' || !text || getLanguage() !== 'pt-BR') return text;
  if (Object.prototype.hasOwnProperty.call(translations, text)) return translations[text];
  return fragments.filter(key => text.includes(key))
    .reduce((result, key) => result.split(key).join(translations[key]), text);
}

// This legacy observer only handles UI outside explicitly localized components.
// Editable content, implicit form values and text drawn on the pedigree are data.
const protectedContent = '[data-no-translate], [translate="no"], [contenteditable], script, style, option:not([value]), svg text';

function translateNode(node) {
  if (!node) return;
  // A mutation can target any descendant, including attributes of a newly inserted element.
  const element = node.nodeType === 3 ? node.parentElement : node;
  if (element && element.closest && element.closest(protectedContent)) return;
  if (node.nodeType === 3) {
    if (!element || element.tagName === 'TEXTAREA') return;
    var translated = translate(node.nodeValue);
    if (translated !== node.nodeValue) node.nodeValue = translated;
    return;
  }
  if (node.nodeType !== 1 && node.nodeType !== 9) return;
  if (node.nodeType === 1) {
    // "value" is visible text only on buttons; on radios, checkboxes, options and text fields it
    // is data (e.g. "alive", "Left", "Positive test") and must never be translated
    var valueIsText = node.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(node.getAttribute('type') || '');
    ['title', 'aria-label', 'placeholder', 'value'].forEach(function (attribute) {
      if (attribute === 'value' && !valueIsText) {
        return;
      }
      if (node.hasAttribute(attribute)) {
        var value = node.getAttribute(attribute);
        var translatedValue = translate(value);
        if (translatedValue !== value) node.setAttribute(attribute, translatedValue);
      }
    });
  }
  Array.prototype.slice.call(node.childNodes || []).forEach(translateNode);
}

export function observeTranslations(root) {
  if (!root || getLanguage() !== 'pt-BR' || typeof MutationObserver === 'undefined') return;
  translateNode(root);
  var observer = new MutationObserver(function (records) {
    records.forEach(function (record) {
      if (record.type === 'childList') Array.prototype.slice.call(record.addedNodes).forEach(translateNode);
      else if (record.type === 'characterData') translateNode(record.target);
      else if (record.type === 'attributes') translateNode(record.target);
    });
  });
  observer.observe(root, { childList: true, characterData: true, attributes: true, subtree: true, attributeFilter: ['title', 'aria-label', 'placeholder', 'value'] });
}

// Already-localized dialogs may contain literal file names. Skip the legacy
// fragment matcher so that those names are displayed exactly as supplied.
let originalAlert, originalConfirm;

export function alertLocalized(message) {
  return (originalAlert || window.alert).call(window, message);
}

export function confirmLocalized(message) {
  return (originalConfirm || window.confirm).call(window, message);
}

export function installNativeDialogTranslations() {
  if (getLanguage() !== 'pt-BR' || originalAlert) return;
  originalAlert = window.alert;
  originalConfirm = window.confirm;
  var originalPrompt = window.prompt;
  window.alert = function (message) { return originalAlert.call(window, translate(String(message))); };
  window.confirm = function (message) { return originalConfirm.call(window, translate(String(message))); };
  window.prompt = function (message, defaultValue) { return originalPrompt.call(window, translate(String(message)), defaultValue); };
}
