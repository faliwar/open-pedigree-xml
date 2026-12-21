import { translate } from 'pedigree/i18n';
import { mondoId } from 'pedigree/model/conditionIds';
import { fetchMondoSuggestions, rankMondoSuggestions } from 'pedigree/model/mondoSuggestions';

// The legend uses the diagnosis picker's OLS queries and ranking. Here only a
// single, unused MONDO code can be selected. Linking still requires confirmation.
export function addMondoSearch(picker, { name, isUsed, link, close }) {
  function element(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  const heading = element('div', 'condition-mondo-heading');
  const label = element('label', 'condition-color-title', translate('Link to MONDO'));
  const reuse = element('button', 'condition-mondo-reuse', translate('Search current name'));
  reuse.type = 'button';
  reuse.title = translate('Search for this diagnosis in EMBL-EBI OLS');
  heading.append(label, reuse);
  const input = element('input', 'condition-name-input');
  input.id = label.htmlFor = 'condition-mondo-code';
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.placeholder = translate('Name, synonym or code');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  const list = element('div', 'condition-mondo-results');
  list.setAttribute('data-no-translate', '');
  list.id = 'condition-mondo-results';
  list.setAttribute('role', 'listbox');
  label.id = 'condition-mondo-label';
  list.setAttribute('aria-labelledby', label.id);
  input.setAttribute('aria-controls', list.id);
  const status = element('div', 'condition-mondo-status');
  status.setAttribute('role', 'status');
  const button = element('button', 'condition-rename', translate('Link MONDO'));
  button.type = 'button';
  const row = element('div', 'condition-name-row condition-mondo-row');
  row.append(input, button);
  const note = element('div', 'condition-label-note',
    translate('Search terms go to EMBL-EBI OLS. The code applies to everyone with this diagnosis.'));
  picker.append(heading, row, list, status, note);

  let timer, request, selected, results, active;
  function cancel() {
    clearTimeout(timer);
    timer = null;
    if (request) request.abort();
    request = null;
  }
  function hide() {
    cancel();
    results = [];
    active = -1;
    list.replaceChildren();
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }
  function message(text, error = false) {
    status.textContent = text;
    status.classList.toggle('condition-field-error', error);
    input.setAttribute('aria-invalid', String(error));
    const overflow = picker.getBoundingClientRect().bottom - window.innerHeight + 8;
    if (overflow > 0) picker.style.top = Math.max(8, picker.getBoundingClientRect().top - overflow) + 'px';
  }
  function select(item) {
    hide();
    selected = item;
    input.value = item.value;
    button.disabled = false;
    input.focus();
    message(item.id);
  }
  function show(items) {
    results = items;
    items.forEach((item, index) => {
      const option = element('div', 'condition-mondo-option', item.value);
      option.id = list.id + '-' + index;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.append(element('small', '', item.id));
      option.addEventListener('mousedown', event => event.preventDefault());
      option.addEventListener('click', () => select(item));
      list.append(option);
    });
    list.hidden = !items.length;
    input.setAttribute('aria-expanded', String(!!items.length));
    message(items.length ? '' : translate('No available MONDO matches.'));
  }
  async function search(query) {
    const controller = new AbortController();
    request = controller;
    try {
      const remote = await fetchMondoSuggestions(query, async url => {
        const res = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (!res.ok) throw new Error('OLS search failed');
        return res.json();
      });
      if (request !== controller) return;
      show(rankMondoSuggestions([], remote.filter(item => !isUsed(item.id)), query, 5));
    } catch (error) {
      if (request === controller) message(translate('MONDO search unavailable. Try again or paste a code.'), true);
    } finally {
      if (request === controller) request = null;
    }
  }
  function update() {
    hide();
    selected = null;
    const query = input.value.trim();
    const code = mondoId(query);
    button.disabled = !code;
    if (code || query.length < 2) {
      message('');
      return;
    }
    message(translate('Searching MONDO…'));
    timer = setTimeout(() => {
      timer = null;
      search(query);
    }, 65);
  }
  function submit() {
    const code = selected ? selected.id : mondoId(input.value);
    if (!code) return;
    const error = link(code, selected && selected.value);
    if (error) message(translate(error), true);
  }
  input.addEventListener('input', update);
  reuse.addEventListener('click', () => {
    input.value = name;
    input.focus();
    input.select();
    update();
  });
  button.addEventListener('click', submit);
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      if (results.length || request || timer) { hide(); message(''); }
      else close();
    } else if (event.key === 'Enter') {
      if (active >= 0) select(results[active]);
      else if (!button.disabled) submit();
      else if (results.length) select(results[0]);
    } else if (results.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      if (active >= 0) list.children[active].setAttribute('aria-selected', 'false');
      const down = event.key === 'ArrowDown';
      active = active < 0 ? (down ? 0 : results.length - 1) :
        (active + (down ? 1 : -1) + results.length) % results.length;
      const option = list.children[active];
      option.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView({ block: 'nearest' });
    } else return;
    event.preventDefault();
    event.stopPropagation();
  });
  update();
  return cancel;
}
