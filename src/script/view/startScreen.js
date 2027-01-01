import { t } from 'pedigree/i18n';
import { showPhenotypeChecklist } from 'pedigree/view/phenotypeChecklistDialog';

/* global __APP_VERSION__ */
// "1.4" from package.json "1.4.0": What's new is shown once per minor version, not for bug-fix releases
var APP_VERSION = String(typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '').split('.').slice(0, 2).join('.');
var WELCOME_KEY = 'openpedigree_welcome_v1';
var VERSION_KEY = 'openpedigree_seen_version';

var store = {
  get: function(k) {
    try { return localStorage.getItem(k); } catch (e) { return null; }
  },
  set: function(k, v) {
    try { localStorage.setItem(k, v); } catch (e) {}
  }
};

// What's new in this version: [title, description, action]. Update it for each minor release.
function newsItems() {
  return [
    [t('news.mondo'), t('news.mondoDescription'), null],
    [t('checklist.title'), t('news.checklistDescription'), function() { showPhenotypeChecklist(editor); }],
    [t('news.recessive'), t('news.recessiveDescription'), null],
    [t('news.cascade'), t('news.cascadeDescription'), null],
    [t('news.offline'), t('news.offlineDescription'), null],
    [t('news.exports'), t('news.exportsDescription'), function() { editor.getExportSelector && editor.getExportSelector().show(); }]
  ];
}

var editedAt = function(savedAt) {
  // new Date().getTime(), not Date.now(): a vendor script replaces Date.now
  var then = new Date(savedAt).getTime();
  if (!isFinite(then)) return '';
  var min = Math.max(0, Math.round((new Date().getTime() - then) / 60000));
  if (min < 1) return t('draft.justEdited');
  if (min < 60) return t('draft.minutes', { count: min });
  var h = Math.round(min / 60);
  if (h < 24) return t('draft.hours', { count: h });
  var d = Math.round(h / 24);
  return t('draft.days', { count: d });
};

/**
 * What the user sees when the editor opens:
 *  - a saved draft exists: offer to restore it;
 *  - first visit: a welcome card with the ways to start (template, import, AI from clinical notes);
 *  - returning user after an update: a small "What's new" card (once per version).
 *
 * @class StartScreen
 */
var StartScreen = Class.create({

  initialize: function(draftStore) {
    this._drafts = draftStore;
    this.dialog = null;
    this._news = null;
  },

  /** Called once the startup pedigree is on screen */
  start: function() {
    if (editor.isReadOnlyMode()) return;
    var draft = this._drafts && this._drafts.get();
    var firstVisit = !store.get(WELCOME_KEY);
    if (draft) {
      this._showRestore(draft);
    } else if (firstVisit) {
      this._showWelcome();
    } else {
      this.maybeShowNews();
    }
  },

  _close: function() {
    if (this.dialog) {
      var d = this.dialog;
      this.dialog = null;
      try { d.close(); } catch (e) {}
      if (d.dialog && d.dialog.parentNode) d.dialog.remove();
    }
  },

  // closes the card (once) and continues the startup, then runs the chosen action
  _finish: function(action) {
    var wasOpen = !!this.dialog;
    this._close();
    if (wasOpen) this._afterStart();
    if (action) action();
  },

  _open: function(content, title) {
    var _this = this;
    this._close();
    // no X button: it closes the popup without telling us; Esc and the card's buttons do
    this.dialog = new PhenoTips.widgets.ModalPopup(content, {
      close: { method: function() { _this._finish(); }, keys: ['Esc'] }
    }, {
      extraClassName: 'start-modal-box',
      title: title,
      displayCloseButton: false,
      removeOnClose: true
    });
    this.dialog.show();
    this.dialog.dialog.setAttribute('data-no-translate', '1');
  },

  // after the first card closes: remember the welcome, then maybe show what's new
  _afterStart: function() {
    var wasFirst = !store.get(WELCOME_KEY);
    store.set(WELCOME_KEY, '1');
    if (wasFirst) {
      // new users get the whole app; no need to list what changed
      store.set(VERSION_KEY, APP_VERSION);
    } else {
      this.maybeShowNews();
    }
  },

  _button: function(label, cls, handler) {
    var b = new Element('button', { 'type': 'button', 'class': 'start-btn ' + (cls || '') }).update(label);
    b.observe('click', handler);
    return b;
  },

  _showRestore: function(draft) {
    var _this = this;
    var content = new Element('div', { 'class': 'start-content' });
    var card = new Element('div', { 'class': 'start-draft' });
    card.insert(new Element('span', { 'class': 'fa fa-file-medical start-draft-icon', 'aria-hidden': 'true' }));
    var text = new Element('div');
    text.insert(new Element('div', { 'class': 'start-draft-title' }).update((draft.label || t('draft.untitled')).escapeHTML()));
    var meta = [];
    if (draft.people) meta.push(t('draft.people', { count: draft.people }));
    var edited = editedAt(draft.savedAt);
    if (edited) meta.push(edited);
    text.insert(new Element('div', { 'class': 'start-draft-meta' }).update(meta.join(' · ').escapeHTML()));
    card.insert(text);
    content.insert(new Element('p', { 'class': 'start-lead' }).update(t('draft.saved')));
    content.insert(card);

    var buttons = new Element('div', { 'class': 'start-buttons' });
    buttons.insert(this._button(t('draft.new'), '', function() {
      _this._drafts.discard();
      _this._finish();
    }));
    buttons.insert(this._button(t('draft.restore'), 'is-primary', function() {
      _this._finish(function() { _this._drafts.restore(draft); });
    }));
    content.insert(buttons);
    this._open(content, t('draft.title'));
    buttons.down('.is-primary').focus();
  },

  _showWelcome: function() {
    var _this = this;
    var content = new Element('div', { 'class': 'start-content' });
    content.insert(new Element('p', { 'class': 'start-lead' }).update(t('welcome.description')));

    var options = new Element('div', { 'class': 'start-options' });
    var option = function(icon, title, text, handler) {
      var b = new Element('button', { 'type': 'button', 'class': 'start-option' });
      b.insert(new Element('span', { 'class': 'fa fa-' + icon + ' start-option-icon', 'aria-hidden': 'true' }));
      b.insert(new Element('span', { 'class': 'start-option-title' }).update(title));
      b.insert(new Element('span', { 'class': 'start-option-text' }).update(text));
      b.observe('click', function() {
        _this._finish(handler);
      });
      options.insert(b);
    };
    option('copy', t('welcome.template'), t('welcome.templateDescription'), function() { editor.getTemplateSelector().show(); });
    option('file-import', t('welcome.import'), t('welcome.importDescription'), function() { editor.getImportSelector().show(); });
    option('robot', t('welcome.notes'), t('welcome.notesDescription'), function() { editor.getImportSelector().show(); });
    content.insert(options);

    var footer = new Element('div', { 'class': 'start-buttons' });
    footer.insert(new Element('span', { 'class': 'start-hint' }).update(t('welcome.tip')));
    footer.insert(this._button(t('welcome.blank'), 'is-primary', function() {
      _this._finish();
    }));
    content.insert(footer);
    this._open(content, t('welcome.title'));
  },

  // -------------------------------------------------------------------------------------------
  // What's new

  maybeShowNews: function() {
    if (store.get(VERSION_KEY) === APP_VERSION) return;
    this.showNews();
  },

  /** Small card in the corner of the chart; does not block editing */
  showNews: function() {
    var _this = this;
    this.hideNews();
    store.set(VERSION_KEY, APP_VERSION);
    var card = new Element('section', { 'class': 'news-card', 'data-no-translate': '1', 'role': 'dialog', 'aria-label': t('news.title') });
    var head = new Element('div', { 'class': 'news-head' });
    head.insert(new Element('span', { 'class': 'news-badge' }).update(APP_VERSION));
    head.insert(new Element('h2', { 'class': 'news-title' }).update(t('news.title')));
    var close = new Element('button', { 'type': 'button', 'class': 'search-icon-btn', 'aria-label': t('common.close'), 'title': t('common.close') }).update('&times;');
    close.observe('click', function() { _this.hideNews(); });
    head.insert(close);
    card.insert(head);
    var list = new Element('ul', { 'class': 'news-list' });
    newsItems().forEach(function(n) {
      var li = new Element('li');
      var title = new Element(n[2] ? 'button' : 'span', n[2] ? { 'type': 'button', 'class': 'news-link' } : { 'class': 'news-item-title' })
        .update(n[0]);
      if (n[2]) {
        title.observe('click', function() {
          _this.hideNews();
          n[2]();
        });
      }
      li.insert(title);
      li.insert(new Element('span', { 'class': 'news-text' }).update(n[1]));
      list.insert(li);
    });
    card.insert(list);
    card.observe('keydown', function(e) {
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.stop();
        _this.hideNews();
      }
    });
    $('work-area').insert(card);
    this._news = card;
  },

  hideNews: function() {
    if (this._news) {
      this._news.remove();
      this._news = null;
    }
  }
});

export default StartScreen;
