import DriveBackend from 'pedigree/DriveBackend';
import PedigreeExport from 'pedigree/model/export';
import { extractPedigreeXmlFromPdf } from 'pedigree/model/pdfEmbed';
import { t as ui, fileMessage, importError, presetLabels } from 'pedigree/i18n';

// Only translate complete OPX diagnostics. Google may include file names or IDs.
const driveError = presetLabels('driveError');

/**
 * DriveFileSelector manages Google Drive file selection, loading, saving,
 * and local GIS + Google Picker configuration.
 *
 * It supports two backends seamlessly:
 * - Google Apps Script (`google.script.run`): keeps the folder file-list modal.
 * - Browser Picker mode (GIS + Google Picker + Drive REST API v3): lets the
 *   user pick files from My Drive or Shared Drives, overwrite the opened file
 *   with PATCH multipart (`drive.file`), or save as a new file in an optional
 *   destination folder.
 *
 * @class DriveFileSelector
 */

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toXmlFileName(name) {
  var trimmed = String(name || '').trim();
  if (!trimmed) {
    return 'pedigree-' + new Date().toISOString().slice(0, 10) + '.xml';
  }
  return /\.xml$/i.test(trimmed) ? trimmed : (trimmed + '.xml');
}

function baseNameAsXml(name) {
  var raw = String(name || 'pedigree').trim();
  var withoutExt = raw.replace(/\.(pdf|json|xml)$/i, '');
  return (withoutExt || 'pedigree') + '.xml';
}

var DriveFileSelector = Class.create({

  initialize: function () {
    this._file = null;
    this._suggestedSaveName = null;
    this._defaultFolder = null;
    // Only the latest open or Save As request may bind a file to this pedigree.
    // Dismissing the dialog, changing the graph or switching files invalidates it.
    this._fileRequest = null;
    this._dialog = null;
    this._fileListContainer = null;
    var _this = this;
    // The history event covers edits such as notes and title changes, too.
    // Undo/redo emit it just before applying the change. Read the graph afterwards.
    document.observe('pedigree:changed', function () {
      if (_this._fileRequest && _this._dialog) _this.hide();
      _this._fileRequest = null;
      var file = _this._file;
      if (!file || file.scheduled) return;
      file.scheduled = true;
      Promise.resolve().then(function () {
        file.scheduled = false;
        if (_this._file !== file) return;
        // Undoing the import itself can bring back a different family's graph.
        if (file.start) {
          var stack = editor.getActionStack();
          if (stack.getStates().indexOf(file.start) > stack.getCurrentIndex()) {
            _this.clearCurrentFile();
            alert(ui('drive.autosaveDisconnected'));
            return;
          }
        }
        _this.saveCurrentPedigree(true);
      });
    });
    window.addEventListener('beforeunload', function (event) {
      if (!_this._hasUnsavedChanges()) return;
      event.preventDefault();
      event.returnValue = '';
    });
  },

  _hasUnsavedChanges: function () {
    var file = this._file;
    return (this._fileRequest && this._fileRequest.creating) ||
      (file && (file.scheduled || file.saving || file.failed));
  },

  _syncDriveIndicator: function () {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    var btn = document.getElementById('action-drive-menu');
    if (!btn) return;
    var hasFile = Boolean(this._file && this._file.id);
    if (btn.classList) {
      if (hasFile) btn.classList.add('drive-connected');
      else btn.classList.remove('drive-connected');
    }
    btn.setAttribute('data-no-translate', '1');
    btn.setAttribute('title', hasFile ? ('Google Drive: ' + this._file.name) : 'Google Drive');
  },

  _canLeaveCurrentFile: function () {
    if (this._file && (this._file.scheduled || this._file.saving)) {
      alert(ui('drive.waitForSave'));
      return false;
    }
    if (this._file && this._file.failed &&
        !confirm(ui('drive.leaveUnsaved'))) {
      return false;
    }
    return true;
  },

  _exportValidatedXml: function () {
    var xml = PedigreeExport.exportAsInvitae(editor.getGraph().DG, 'all');
    var doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror') || doc.documentElement.nodeName !== 'tree' ||
        !doc.documentElement.querySelector(':scope > indi')) {
      throw new Error('Invalid pedigree XML');
    }
    return xml;
  },

  getCurrentFileId: function () {
    return this._file && this._file.id;
  },

  getCurrentFileName: function () {
    return this._file && this._file.name;
  },

  setCurrentFile: function (fileId, fileName) {
    this._fileRequest = null;
    this._suggestedSaveName = null;
    this._file = { id: fileId, name: fileName };
    this._syncDriveIndicator();
  },

  clearCurrentFile: function () {
    this._fileRequest = null;
    this._file = null;
    this._syncDriveIndicator();
  },

  // ─────────────────────────────────────────────────────────────────────────
  //  OPEN DIALOG / PICKER ROUTING
  // ─────────────────────────────────────────────────────────────────────────

  _handleUnconfiguredDrive: function () {
    if (DriveBackend.shouldShowConfigUi()) {
      this.showConfigDialog();
    } else {
      alert(ui('drive.disabled'));
    }
  },

  // Only Apps Script provides the server-side XML list.
  show: function () {
    if (DriveBackend.isAppScriptEnvironment()) {
      this._showLegacyListDialog();
      return;
    }

    if (!DriveBackend.isPickerConfigured()) {
      var _this = this;
      DriveBackend.ensurePickerConfigured().then(function (ok) {
        if (!ok) {
          _this._handleUnconfiguredDrive();
          return;
        }
        _this.openFromPicker();
      });
      return;
    }

    this.openFromPicker();
  },

  /**
   * Launches Google Picker to choose an XML (or JSON/PDF) pedigree file from
   * My Drive or Shared Drives.
   */
  openFromPicker: function () {
    if (!this._canLeaveCurrentFile()) return;
    var _this = this;
    if (!DriveBackend.isPickerConfigured()) {
      DriveBackend.ensurePickerConfigured().then(function (ok) {
        if (!ok) {
          _this._handleUnconfiguredDrive();
          return;
        }
        _this.openFromPicker();
      });
      return;
    }
    DriveBackend.pickXmlFile({
      title: ui('drive.pickFile'),
      labels: {
        myDrive: ui('drive.myDrive'),
        sharedWithMe: ui('drive.sharedWithMe'),
        sharedDrives: ui('drive.sharedDrives')
      }
    }).then(function (picked) {
      if (!picked || !picked.id) return;
      var lowerName = String(picked.name || '').toLowerCase();
      var mime = String(picked.mimeType || '').toLowerCase();
      var isPdf = lowerName.endsWith('.pdf') || mime === 'application/pdf';
      var isJson = lowerName.endsWith('.json') || mime === 'application/json';

      if (isPdf) {
        _this._openPdfFromDrive(picked.id, picked.name);
      } else if (isJson) {
        _this._openJsonFromDrive(picked.id, picked.name);
      } else {
        _this.openFile(picked.id, picked.name);
      }
    }).catch(function (err) {
      if (err && err.code === 'AUTH_CANCELLED') return;
      alert(ui('drive.pickerError') + driveError((err && err.message) || String(err)));
    });
  },

  _openPdfFromDrive: function (fileId, fileName) {
    var _this = this;
    var request = {};
    this._fileRequest = request;
    DriveBackend.loadFile(fileId, function (buffer) {
      if (_this._fileRequest !== request) return;
      extractPedigreeXmlFromPdf(buffer).then(function (xml) {
        if (_this._fileRequest !== request) return;
        if (!xml || !xml.trim()) {
          alert(ui('importDialog.pdfNoData'));
          return;
        }
        _this.clearCurrentFile();
        try {
          var imported = editor.getSaveLoadEngine().createGraphFromImportData(
            xml, 'invitae', { markEvaluated: false, externalIdMark: true, acceptUnknownPhenotypes: true },
            false, true
          );
          if (imported) {
            _this._suggestedSaveName = baseNameAsXml(fileName);
            alert(ui('drive.pdfImported'));
          }
        } catch (err) {
          alert(ui('drive.importError') + importError(String(err)));
        }
      }).catch(function (err) {
        alert(ui('drive.importError') + importError(String(err)));
      });
    }, function (errMsg) {
      if (_this._fileRequest !== request) return;
      alert(ui('drive.loadError') + driveError(errMsg));
    }, { asArrayBuffer: true, interactive: true });
  },

  _openJsonFromDrive: function (fileId, fileName) {
    var _this = this;
    var request = {};
    this._fileRequest = request;
    DriveBackend.loadFile(fileId, function (content) {
      if (_this._fileRequest !== request) return;
      _this._fileRequest = null;
      try {
        var parsed = JSON.parse(content);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          alert(ui('drive.invalidJson'));
          return;
        }
        var engine = editor.getSaveLoadEngine();
        var imported;
        var previousFile = _this._file;
        var backup = parsed.GG ? engine.serialize() : null;
        _this.clearCurrentFile();
        if (parsed.GG) {
          imported = engine.createGraphFromSerializedData(content, false, true, backup);
          // Keep the old autosave target only after verifying an exact rollback.
          if (!imported && previousFile && engine.serialize() === backup) {
            _this._file = previousFile;
            _this._syncDriveIndicator();
          }
        } else {
          imported = engine.createGraphFromImportData(
            content, 'GA4GH', { markEvaluated: false, externalIdMark: true, acceptUnknownPhenotypes: true },
            false, true
          );
        }
        if (imported) {
          _this._suggestedSaveName = baseNameAsXml(fileName);
          alert(ui('drive.jsonImported'));
        }
      } catch (err) {
        alert(ui('drive.invalidJson'));
      }
    }, function (errMsg) {
      if (_this._fileRequest !== request) return;
      alert(ui('drive.loadError') + driveError(errMsg));
    }, { interactive: true });
  },

  /**
   * Shows the Apps Script file-picker modal. Fetches the list of XML files
   * from Drive and renders them as a selectable list.
   * @private
   */
  _showLegacyListDialog: function () {
    var _this = this;

    // Build the modal content
    var mainDiv = new Element('div', { 'data-no-translate': '1', 'class': 'drive-file-selector' });

    // Header / description
    var header = new Element('div', { 'class': 'drive-selector-header' })
      .update(ui('drive.selectXml'));
    mainDiv.insert(header);

    // Loading indicator
    var loadingDiv = new Element('div', { 'class': 'drive-selector-loading' })
      .update('<span class="fa fa-spinner fa-spin"></span> ' + escapeHtml(ui('drive.loadingFiles')));
    mainDiv.insert(loadingDiv);

    // File list container (initially hidden)
    this._fileListContainer = new Element('div', {
      'class': 'drive-file-list',
      'style': 'display:none'
    });
    mainDiv.insert(this._fileListContainer);

    // Error container (initially hidden)
    var errorDiv = new Element('div', {
      'class': 'drive-selector-error',
      'style': 'display:none'
    });
    mainDiv.insert(errorDiv);

    // Buttons
    var buttons = new Element('div', { 'class': 'buttons import-block-bottom' });
    buttons.insert(new Element('input', {
      type: 'button', name: 'cancel', value: ui('common.cancel'), 'class': 'button secondary'
    }).wrap('span', { 'class': 'buttonwrapper' }));
    mainDiv.insert(buttons);

    var cancelButton = buttons.down('input[name="cancel"]');
    var onCancel = function (event) {
      if (event) {
        try { event.stop(); } catch (err) {}
      }
      _this.hide();
    };
    cancelButton.observe('click', onCancel);
    cancelButton.observe('touchend', onCancel);

    // Create and show the dialog
    var closeShortcut = ['Esc'];
    this._dialog = new PhenoTips.widgets.ModalPopup(mainDiv, {
      close: { method: this.hide.bind(this), keys: closeShortcut }
    }, {
      extraClassName: 'pedigree-import-chooser pedigree-drive-chooser',
      title: ui('drive.openXmlTitle'),
      displayCloseButton: true,
      removeOnClose: true
    });

    this._dialog.show();

    // Fetch the file list
    DriveBackend.listXmlFiles(
      function (files) {
        loadingDiv.hide();
        _this._renderFileList(files, errorDiv);
      },
      function (errMsg) {
        loadingDiv.hide();
        errorDiv.update('<span class="fa fa-exclamation-triangle"></span> ' + escapeHtml(driveError(errMsg)));
        errorDiv.show();
      }
    );
  },

  /**
   * Hides/closes the current Drive dialog.
   */
  hide: function () {
    this._fileRequest = null;
    if (this._dialog) {
      var d = this._dialog;
      this._dialog = null;
      d.closeDialog();
      if (d.dialog && d.dialog.parentNode) {
        d.dialog.remove();
      }
    }
  },

  // ─────────────────────────────────────────────────────────────────────────
  //  GOOGLE DRIVE UI INTEGRATION (?state=...)
  // ─────────────────────────────────────────────────────────────────────────

  _stripDriveStateFromUrl: function () {
    try {
      if (typeof window === 'undefined' || !window.location || !window.history || typeof window.history.replaceState !== 'function') {
        return;
      }
      var params = new URLSearchParams(window.location.search || '');
      if (!params.has('state')) return;
      params.delete('state');
      var qs = params.toString();
      var nextUrl = window.location.pathname + (qs ? '?' + qs : '') + (window.location.hash || '');
      window.history.replaceState({}, document.title, nextUrl);
    } catch (e) {
      // Ignore history API errors.
    }
  },

  /**
   * Handles launches from Google Drive's "Open with" or "New -> OPX" menu.
   * Shows a one-click confirmation modal before opening GIS OAuth if there is
   * no active token yet so browsers do not block the sign-in popup.
   *
   * @param {{ action: 'open'|'create', fileId?: string, folderId?: string, userId?: string }} state
   */
  handleDriveStateLaunch: function (state) {
    if (!state || typeof state !== 'object') return;
    if (state.action === 'create') {
      if (state.folderId) {
        this._defaultFolder = {
          id: state.folderId,
          name: ui('drive.launchFolder')
        };
      }
      this._stripDriveStateFromUrl();
      return;
    }

    if (state.action === 'open' && state.fileId) {
      var _this = this;
      var open = function () {
        if (DriveBackend.hasAccessTokenFor(state.userId)) {
          _this._openDriveFileById(state.fileId, null, state.userId);
        } else {
          _this._showDriveStateOpenDialog(state.fileId, state.userId);
        }
      };
      if (DriveBackend.isPickerConfigured()) {
        open();
        return;
      }
      var request = {};
      this._fileRequest = request;
      DriveBackend.ensurePickerConfigured().then(function (ok) {
        if (_this._fileRequest !== request) return;
        _this._fileRequest = null;
        if (ok) open();
        else _this._handleUnconfiguredDrive();
      });
    }
  },

  _showDriveStateOpenDialog: function (fileId, userId) {
    this.hide();
    var _this = this;
    var mainDiv = new Element('div', { 'data-no-translate': '1', 'class': 'drive-file-selector drive-config-form' });
    mainDiv.insert(new Element('div', { 'class': 'drive-config-privacy' }).update(
      escapeHtml(ui('drive.launchMessage'))
    ));
    var statusDiv = new Element('div', {
      'class': 'drive-config-status',
      style: 'display:none'
    });
    mainDiv.insert(statusDiv);

    var buttons = new Element('div', { 'class': 'buttons import-block-bottom' });
    var openBtn = new Element('input', {
      type: 'button',
      name: 'continue-drive',
      value: ui('drive.continue'),
      'class': 'button'
    });
    var cancelBtn = new Element('input', {
      type: 'button',
      name: 'cancel',
      value: ui('common.cancel'),
      'class': 'button secondary'
    });
    buttons.insert(openBtn.wrap('span', { 'class': 'buttonwrapper' }));
    buttons.insert(cancelBtn.wrap('span', { 'class': 'buttonwrapper' }));
    mainDiv.insert(buttons);

    openBtn.observe('click', function (ev) {
      if (ev) { try { ev.stop(); } catch (e) {} }
      openBtn.disabled = true;
      statusDiv.update('<span class="fa fa-spinner fa-spin"></span> ' + escapeHtml(ui('drive.loadingFile')));
      statusDiv.show();
      _this._openDriveFileById(fileId, function () {
        openBtn.disabled = false;
        statusDiv.hide();
      }, userId);
    });

    cancelBtn.observe('click', function (ev) {
      if (ev) { try { ev.stop(); } catch (e) {} }
      _this._stripDriveStateFromUrl();
      _this.hide();
    });

    this._dialog = new PhenoTips.widgets.ModalPopup(mainDiv, {
      close: {
        method: function () {
          _this._stripDriveStateFromUrl();
          _this.hide();
        },
        keys: ['Esc']
      }
    }, {
      extraClassName: 'pedigree-import-chooser pedigree-drive-chooser',
      title: ui('drive.openFile'),
      displayCloseButton: true,
      removeOnClose: true
    });
    this._dialog.show();
  },

  _openDriveFileById: function (fileId, onError, userId) {
    var _this = this;
    var request = {};
    this._fileRequest = request;
    DriveBackend.getFileMetadata(fileId, function (meta) {
      if (_this._fileRequest !== request) return;
      _this._stripDriveStateFromUrl();
      _this.hide();
      var lowerName = String(meta.name || '').toLowerCase();
      var mime = String(meta.mimeType || '').toLowerCase();
      var isPdf = lowerName.endsWith('.pdf') || mime === 'application/pdf';
      var isJson = lowerName.endsWith('.json') || mime === 'application/json';
      if (isPdf) {
        _this._openPdfFromDrive(meta.id, meta.name);
      } else if (isJson) {
        _this._openJsonFromDrive(meta.id, meta.name);
      } else {
        _this.openFile(meta.id, meta.name);
      }
    }, function (errMsg, errCode) {
      if (_this._fileRequest !== request) return;
      _this._fileRequest = null;
      if (errCode !== 'AUTH_CANCELLED') {
        alert(ui('drive.loadError') + (driveError(errMsg) || ui('drive.unknownError')));
      }
      if (onError) onError(errMsg, errCode);
    }, { interactive: true, loginHint: userId });
  },

  // ─────────────────────────────────────────────────────────────────────────
  //  SAVE AS NEW DIALOG (WITH OPTIONAL FOLDER PICKER)
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Opens a modal to save the current pedigree as a new XML file in Drive,
   * optionally choosing a destination folder via Google Picker (including
   * Shared Drives).
   */
  saveAsNewPedigree: function () {
    if (DriveBackend.isAppScriptEnvironment()) {
      var defaultName = this._suggestedSaveName || ('pedigree-' + new Date().toISOString().slice(0, 10) + '.xml');
      var name = prompt(ui('drive.newFilePrompt'), defaultName);
      if (!name || !name.trim()) return;
      this._createNewAndAttach(toXmlFileName(name), '');
      return;
    }

    if (!DriveBackend.isPickerConfigured()) {
      var _self = this;
      var request = {};
      this._fileRequest = request;
      DriveBackend.ensurePickerConfigured().then(function (ok) {
        if (_self._fileRequest !== request) return;
        _self._fileRequest = null;
        if (!ok) {
          _self._handleUnconfiguredDrive();
          return;
        }
        _self.saveAsNewPedigree();
      });
      return;
    }

    if (this._file && (this._file.scheduled || this._file.saving)) {
      alert(ui('drive.waitForSave'));
      return;
    }

    this.hide();
    var _this = this;
    var selectedFolder = this._defaultFolder || null;

    var suggested = this._suggestedSaveName ||
      (this._file && this._file.name ? baseNameAsXml(this._file.name) : ('pedigree-' + new Date().toISOString().slice(0, 10) + '.xml'));

    var mainDiv = new Element('div', { 'data-no-translate': '1', 'class': 'drive-file-selector drive-save-as-form' });

    // File name input
    var nameField = new Element('div', { 'class': 'drive-config-field' });
    nameField.insert(new Element('label', { 'for': 'drive-save-as-name' }).update(ui('common.fileName')));
    var nameInput = new Element('input', {
      id: 'drive-save-as-name',
      type: 'text',
      value: suggested,
      'class': 'drive-config-input',
      'data-no-translate': 'true'
    });
    nameField.insert(nameInput);
    mainDiv.insert(nameField);

    // Optional destination folder picker
    var folderField = new Element('div', { 'class': 'drive-config-field' });
    folderField.insert(new Element('label').update(ui('drive.destination')));
    var folderRow = new Element('div', { 'class': 'drive-folder-picker-row' });
    var folderLabel = new Element('span', {
      'class': 'drive-folder-label',
      'data-no-translate': 'true'
    }).update(ui('drive.root'));

    var chooseFolderBtn = new Element('button', {
      type: 'button',
      'class': 'button secondary drive-folder-btn'
    }).update('<span class="fa fa-folder"></span> ' + escapeHtml(ui('drive.chooseFolder')));

    var clearFolderBtn = new Element('button', {
      type: 'button',
      'class': 'button secondary drive-folder-clear-btn',
      style: 'display:none'
    }).update(ui('drive.clearFolder'));

    var syncFolderUi = function () {
      if (selectedFolder) {
        folderLabel.update('<span class="fa fa-folder"></span> ' + escapeHtml(selectedFolder.name));
        clearFolderBtn.show();
      } else {
        folderLabel.update(ui('drive.root'));
        clearFolderBtn.hide();
      }
    };

    chooseFolderBtn.observe('click', function (ev) {
      if (ev) { try { ev.stop(); } catch (e) {} }
      DriveBackend.pickFolder({
        title: ui('drive.pickFolder'),
        labels: {
          myDrive: ui('drive.myDrive'),
          sharedWithMe: ui('drive.sharedWithMe'),
          sharedDrives: ui('drive.sharedDrives')
        }
      }).then(function (folder) {
        if (!folder) return;
        selectedFolder = folder;
        syncFolderUi();
      }).catch(function (err) {
        if (err && err.code === 'AUTH_CANCELLED') return;
        alert(ui('drive.pickerError') + driveError((err && err.message) || String(err)));
      });
    });

    clearFolderBtn.observe('click', function (ev) {
      if (ev) { try { ev.stop(); } catch (e) {} }
      selectedFolder = null;
      syncFolderUi();
    });

    folderRow.insert(folderLabel).insert(chooseFolderBtn).insert(clearFolderBtn);
    syncFolderUi();
    folderField.insert(folderRow);
    mainDiv.insert(folderField);

    var statusDiv = new Element('div', {
      'class': 'drive-config-status',
      style: 'display:none'
    });
    mainDiv.insert(statusDiv);

    // Bottom buttons
    var buttons = new Element('div', { 'class': 'buttons import-block-bottom' });
    var saveBtn = new Element('input', {
      type: 'button',
      name: 'save-new',
      value: ui('drive.saveToDrive'),
      'class': 'button'
    });
    var cancelBtn = new Element('input', {
      type: 'button',
      name: 'cancel',
      value: ui('common.cancel'),
      'class': 'button secondary'
    });
    buttons.insert(saveBtn.wrap('span', { 'class': 'buttonwrapper' }));
    buttons.insert(cancelBtn.wrap('span', { 'class': 'buttonwrapper' }));
    mainDiv.insert(buttons);

    saveBtn.observe('click', function (ev) {
      if (ev) { try { ev.stop(); } catch (e) {} }
      var rawName = nameInput.value ? nameInput.value.trim() : '';
      if (!rawName) {
        alert(ui('drive.missingName'));
        return;
      }
      var finalName = toXmlFileName(rawName);
      var folderId = selectedFolder ? selectedFolder.id : '';
      saveBtn.disabled = true;
      statusDiv.update('<span class="fa fa-spinner fa-spin"></span> ' + escapeHtml(ui('drive.saving')));
      statusDiv.show();
      _this._createNewAndAttach(finalName, folderId, function () {
        _this.hide();
      }, function () {
        saveBtn.disabled = false;
        statusDiv.hide();
      });
    });

    cancelBtn.observe('click', function (ev) {
      if (ev) { try { ev.stop(); } catch (e) {} }
      _this.hide();
    });

    this._dialog = new PhenoTips.widgets.ModalPopup(mainDiv, {
      close: { method: this.hide.bind(this), keys: ['Esc'] }
    }, {
      extraClassName: 'pedigree-import-chooser pedigree-drive-chooser',
      title: ui('drive.saveAs'),
      displayCloseButton: true,
      removeOnClose: true
    });
    this._dialog.show();
    try { nameInput.focus(); nameInput.select(); } catch (e) {}
  },

  _createNewAndAttach: function (fileName, folderId, onDone, onError) {
    var _this = this;
    var xml;
    try {
      xml = this._exportValidatedXml();
    } catch (err) {
      alert(ui('drive.saveUnconfirmed'));
      if (onError) onError(err);
      return;
    }

    var request = { creating: true };
    this._fileRequest = request;
    DriveBackend.createFile(fileName, xml, function (info) {
      if (_this._fileRequest !== request) return;
      _this._fileRequest = null;
      if (!info || !info.id) {
        alert(ui('drive.saveUnconfirmed'));
        if (onError) onError();
        return;
      }
      _this.setCurrentFile(info.id, info.name || fileName);
      var stack = editor.getActionStack();
      _this._file.start = stack.getStates()[stack.getCurrentIndex()];
      document.fire('pedigree:exported');
      window.alert(fileMessage('drive.saved', _this._file.name));
      if (onDone) onDone(info);
    }, function (errMsg, errCode) {
      if (_this._fileRequest !== request) return;
      _this._fileRequest = null;
      if (errCode === 'AUTH_CANCELLED') {
        if (onError) onError();
        return;
      }
      if (errCode === 'AUTH_EXPIRED') {
        alert(ui('drive.sessionExpired'));
      } else {
        alert(ui('drive.saveError') + (driveError(errMsg) || ui('drive.unknownError')));
      }
      if (onError) onError();
    }, {
      folderId: folderId || undefined,
      interactive: true
    });
  },

  // ─────────────────────────────────────────────────────────────────────────
  //  LOCAL CONFIGURATION DIALOG (GIS + PICKER)
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Opens a modal allowing the user to configure Client ID, API Key, and
   * optional App ID locally in browser localStorage.
   */
  showConfigDialog: function () {
    this.hide();
    var _this = this;
    var cfg = DriveBackend.getPickerConfig();

    var mainDiv = new Element('div', { 'data-no-translate': '1', 'class': 'drive-file-selector drive-config-form' });

    // Privacy notice
    var privacyDiv = new Element('div', { 'class': 'drive-config-privacy' }).update(
      '<span class="fa fa-check-circle"></span> ' +
      escapeHtml(ui('drive.settingsPrivacy'))
    );
    mainDiv.insert(privacyDiv);

    // Status banner
    var statusBanner = new Element('div', { 'class': 'drive-config-status' });
    mainDiv.insert(statusBanner);

    // Client ID
    var clientIdField = new Element('div', { 'class': 'drive-config-field' });
    clientIdField.insert(new Element('label', { 'for': 'drive-config-client-id' }).update(ui('drive.clientId')));
    var clientIdInput = new Element('input', {
      id: 'drive-config-client-id',
      type: 'text',
      value: cfg.clientId,
      placeholder: '123456789012-xxxx.apps.googleusercontent.com',
      'class': 'drive-config-input',
      autocomplete: 'off',
      spellcheck: 'false',
      'data-no-translate': 'true'
    });
    clientIdField.insert(clientIdInput);
    mainDiv.insert(clientIdField);

    // API Key
    var apiKeyField = new Element('div', { 'class': 'drive-config-field' });
    apiKeyField.insert(new Element('label', { 'for': 'drive-config-api-key' }).update(ui('drive.apiKey')));
    var apiKeyInput = new Element('input', {
      id: 'drive-config-api-key',
      type: 'text',
      value: cfg.apiKey,
      placeholder: 'AIza...',
      'class': 'drive-config-input',
      autocomplete: 'off',
      spellcheck: 'false',
      'data-no-translate': 'true'
    });
    apiKeyField.insert(apiKeyInput);
    mainDiv.insert(apiKeyField);

    // Optional App ID
    var appIdField = new Element('div', { 'class': 'drive-config-field' });
    appIdField.insert(new Element('label', { 'for': 'drive-config-app-id' }).update(ui('drive.appId')));
    var appIdInput = new Element('input', {
      id: 'drive-config-app-id',
      type: 'text',
      value: cfg.appId,
      placeholder: ui('drive.autoAppId'),
      'class': 'drive-config-input',
      autocomplete: 'off',
      spellcheck: 'false',
      'data-no-translate': 'true'
    });
    appIdField.insert(appIdInput);
    mainDiv.insert(appIdField);

    // Feedback message
    var feedbackDiv = new Element('div', {
      'class': 'drive-config-feedback',
      style: 'display:none'
    });
    mainDiv.insert(feedbackDiv);

    // Quick actions row (visible when configured)
    var quickSection = new Element('div', { 'class': 'drive-config-quick-actions' });
    quickSection.insert(new Element('div', { 'class': 'drive-config-quick-title' }).update(ui('drive.quickActions')));
    var quickRow = new Element('div', { 'class': 'drive-config-quick-buttons' });

    var openBtn = new Element('button', { type: 'button', 'class': 'button' })
      .update('<span class="fa fa-folder-open"></span> ' + escapeHtml(ui('drive.openPicker')));
    var saveCurrentBtn = new Element('button', { type: 'button', 'class': 'button secondary' })
      .update('<span class="fa fa-save"></span> ' + escapeHtml(ui('drive.saveCurrent')));
    var saveAsBtn = new Element('button', { type: 'button', 'class': 'button secondary' })
      .update('<span class="fa fa-copy"></span> ' + escapeHtml(ui('drive.saveAs')));
    var signOutBtn = new Element('button', { type: 'button', 'class': 'button secondary' })
      .update('<span class="fa fa-sign-out-alt"></span> ' + escapeHtml(ui('drive.signOut')));

    quickRow.insert(openBtn).insert(saveCurrentBtn).insert(saveAsBtn).insert(signOutBtn);
    quickSection.insert(quickRow);
    mainDiv.insert(quickSection);

    var showFeedback = function (msg) {
      feedbackDiv.update(escapeHtml(msg));
      feedbackDiv.show();
    };

    var refreshStatus = function () {
      var configured = DriveBackend.isPickerConfigured();
      var connected = DriveBackend.hasValidAccessToken();
      var activeFile = _this._file && _this._file.id ? _this._file.name : '';

      var lines = [];
      lines.push('<strong>' + escapeHtml(ui('drive.status')) + '</strong> ' +
        escapeHtml(configured ? ui('drive.configured') : ui('drive.notConfigured')));
      lines.push('<strong>' + escapeHtml(ui('drive.session')) + '</strong> ' +
        escapeHtml(connected ? ui('drive.signedIn') : ui('drive.notSignedIn')));
      lines.push('<strong>' + escapeHtml(ui('drive.activeFile')) + '</strong> ' +
        escapeHtml(activeFile || ui('drive.noActiveFile')));
      statusBanner.update(lines.join(' &nbsp;|&nbsp; '));

      if (configured) quickSection.show();
      else quickSection.hide();

      saveCurrentBtn.disabled = !activeFile;
      signOutBtn.disabled = !connected;
    };

    openBtn.observe('click', function (ev) {
      if (ev) { try { ev.stop(); } catch (e) {} }
      _this.hide();
      _this.openFromPicker();
    });
    saveCurrentBtn.observe('click', function (ev) {
      if (ev) { try { ev.stop(); } catch (e) {} }
      _this.hide();
      _this.saveCurrentPedigree(false);
    });
    saveAsBtn.observe('click', function (ev) {
      if (ev) { try { ev.stop(); } catch (e) {} }
      _this.saveAsNewPedigree();
    });
    signOutBtn.observe('click', function (ev) {
      if (ev) { try { ev.stop(); } catch (e) {} }
      DriveBackend.clearAccessToken(true);
      refreshStatus();
      showFeedback(ui('drive.signedOut'));
    });

    // Bottom buttons
    var buttons = new Element('div', { 'class': 'buttons import-block-bottom' });
    var saveSettingsBtn = new Element('input', {
      type: 'button',
      name: 'save-config',
      value: ui('drive.saveSettings'),
      'class': 'button'
    });
    var clearBtn = new Element('input', {
      type: 'button',
      name: 'clear-config',
      value: ui('drive.clearCredentials'),
      'class': 'button secondary'
    });
    var closeBtn = new Element('input', {
      type: 'button',
      name: 'close',
      value: ui('common.close'),
      'class': 'button secondary'
    });
    buttons.insert(saveSettingsBtn.wrap('span', { 'class': 'buttonwrapper' }));
    buttons.insert(clearBtn.wrap('span', { 'class': 'buttonwrapper' }));
    buttons.insert(closeBtn.wrap('span', { 'class': 'buttonwrapper' }));
    mainDiv.insert(buttons);

    saveSettingsBtn.observe('click', function (ev) {
      if (ev) { try { ev.stop(); } catch (e) {} }
      var clientId = clientIdInput.value ? clientIdInput.value.trim() : '';
      var apiKey = apiKeyInput.value ? apiKeyInput.value.trim() : '';
      var appId = appIdInput.value ? appIdInput.value.trim() : '';
      if (!clientId || !apiKey) {
        showFeedback(ui('drive.missingCredentials'));
        return;
      }
      DriveBackend.setPickerConfig({ clientId: clientId, apiKey: apiKey, appId: appId });
      document.fire('pedigree:drive:config');
      refreshStatus();
      showFeedback(ui('drive.settingsSaved'));
    });

    clearBtn.observe('click', function (ev) {
      if (ev) { try { ev.stop(); } catch (e) {} }
      DriveBackend.clearPickerConfig();
      document.fire('pedigree:drive:config');
      clientIdInput.value = '';
      apiKeyInput.value = '';
      appIdInput.value = '';
      refreshStatus();
      showFeedback(ui('drive.credentialsCleared'));
    });

    closeBtn.observe('click', function (ev) {
      if (ev) { try { ev.stop(); } catch (e) {} }
      _this.hide();
    });

    refreshStatus();

    this._dialog = new PhenoTips.widgets.ModalPopup(mainDiv, {
      close: { method: this.hide.bind(this), keys: ['Esc'] }
    }, {
      extraClassName: 'pedigree-import-chooser pedigree-drive-chooser',
      title: ui('drive.settingsTitle'),
      displayCloseButton: true,
      removeOnClose: true
    });
    this._dialog.show();
  },

  // ─────────────────────────────────────────────────────────────────────────
  //  RENDER FILE LIST (Apps Script mode)
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Renders the list of files in the file list container.
   * @private
   */
  _renderFileList: function (files, errorDiv) {
    var _this = this;
    var container = this._fileListContainer;
    container.update(''); // clear

    if (!files || files.length === 0) {
      errorDiv.update('<span class="fa fa-info-circle"></span> ' + escapeHtml(ui('drive.emptyFolder')));
      errorDiv.show();
      return;
    }

    container.show();

    // Create a table
    var table = new Element('table', { 'class': 'drive-file-table' });
    var thead = new Element('thead');
    var headerRow = new Element('tr');
    headerRow.insert(new Element('th').update(ui('drive.file')));
    headerRow.insert(new Element('th').update(ui('drive.lastModified')));
    headerRow.insert(new Element('th').update(''));
    thead.insert(headerRow);
    table.insert(thead);

    var tbody = new Element('tbody');
    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      var row = _this._createFileRow(file);
      tbody.insert(row);
    }
    table.insert(tbody);
    container.insert(table);
  },

  /**
   * Creates a single row in the file list table.
   * @private
   */
  _createFileRow: function (file) {
    var _this = this;
    var row = new Element('tr', { 'class': 'drive-file-row' });

    // File name
    var nameCell = new Element('td', { 'class': 'drive-file-name', 'data-no-translate': '1' });
    nameCell.insert(new Element('span', { 'class': 'fa fa-file-code drive-file-icon' }));
    nameCell.appendChild(document.createTextNode(' ' + file.name));
    row.insert(nameCell);

    // Last updated
    var dateCell = new Element('td', { 'class': 'drive-file-date' });
    if (file.lastUpdated) {
      try {
        var date = new Date(file.lastUpdated);
        dateCell.update(date.toLocaleDateString() + ' ' + date.toLocaleTimeString());
      } catch (e) {
        dateCell.update(file.lastUpdated);
      }
    }
    row.insert(dateCell);

    // Open button
    var actionCell = new Element('td', { 'class': 'drive-file-action' });
    var openBtn = new Element('input', {
      type: 'button',
      value: ui('drive.openButton'),
      'class': 'button drive-open-btn',
      'data-file-id': file.id,
      'data-file-name': file.name
    });
    var onOpen = function (ev) {
      if (ev) {
        try { ev.stop(); } catch (err) {}
      }
      _this.openFile(file.id, file.name);
    };
    openBtn.observe('click', onOpen);
    openBtn.observe('touchend', onOpen);
    actionCell.insert(openBtn);
    row.insert(actionCell);

    // Make entire row clickable
    var onRowClick = function (event) {
      // Don't trigger if clicking the button itself
      if (event.target.tagName !== 'INPUT') {
        if (event && event.type === 'touchend') {
          try { event.stop(); } catch (err) {}
        }
        _this.openFile(file.id, file.name);
      }
    };
    row.observe('click', onRowClick);
    row.observe('touchend', onRowClick);

    return row;
  },

  // ─────────────────────────────────────────────────────────────────────────
  //  FILE SELECTION HANDLER
  // ─────────────────────────────────────────────────────────────────────────

  // Both the file picker and direct Drive URLs must wait for a successful
  // import before allowing any write to the selected file.
  openFile: function (fileId, fileName) {
    if (!this._canLeaveCurrentFile()) return;
    var _this = this;
    var request = {};
    this._fileRequest = request;
    if (this._fileListContainer) {
      this._fileListContainer.update(
        '<div class="drive-selector-loading"><span class="fa fa-spinner fa-spin"></span> ' + escapeHtml(ui('drive.loading')) + ' ' + escapeHtml(fileName) + '...</div>'
      );
    }

    DriveBackend.loadFile(fileId, function (xmlContent) {
      if (_this._fileRequest !== request) return;
      _this.hide();
      if (typeof xmlContent !== 'string' || !xmlContent.trim()) {
        alert(ui('drive.emptyXml'));
        return;
      }
      _this.clearCurrentFile();
      try {
        var imported = editor.getSaveLoadEngine().createGraphFromImportData(
          xmlContent, 'invitae', { markEvaluated: false, externalIdMark: true, acceptUnknownPhenotypes: true },
          false, true
        );
        if (!imported) return;
        _this.setCurrentFile(fileId, fileName);
        var stack = editor.getActionStack();
        _this._file.start = stack.getStates()[stack.getCurrentIndex()];
      } catch (err) {
        _this.clearCurrentFile();
        alert(ui('drive.importError') + importError(String(err)));
      }
    }, function (errMsg) {
      if (_this._fileRequest !== request) return;
      _this.hide();
      alert(ui('drive.loadError') + driveError(errMsg));
    }, { interactive: true });
  },

  // ─────────────────────────────────────────────────────────────────────────
  //  SAVE / RENAME CURRENT PEDIGREE
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Renames the currently loaded pedigree on Google Drive.
   */
  renameCurrentPedigree: function () {
    if (!DriveBackend.isAppScriptEnvironment() && !DriveBackend.isPickerConfigured()) {
      var _self = this;
      DriveBackend.ensurePickerConfigured().then(function (ok) {
        if (!ok) {
          _self._handleUnconfiguredDrive();
          return;
        }
        _self.renameCurrentPedigree();
      });
      return;
    }
    var file = this._file;
    if (!file || !file.id) {
      alert(ui('drive.noFileToRename'));
      return;
    }
    var newName = prompt(ui('drive.renamePrompt'), file.name);
    if (!newName || newName.trim() === '' || newName.trim() === file.name) {
      return;
    }
    var _this = this;
    DriveBackend.renameFile(
      file.id,
      newName.trim(),
      function () {
        if (_this._file !== file) return;
        file.name = newName.trim();
        _this._syncDriveIndicator();
        window.alert(fileMessage('drive.renamed', file.name));
      },
      function (errMsg, errCode) {
        if (errCode === 'AUTH_CANCELLED') return;
        alert(ui('drive.renameError') + driveError(errMsg));
      },
      { interactive: true }
    );
  },

  /**
   * Saves the current pedigree as Invitae XML, overwriting the file that
   * was loaded from Drive. If no file was loaded:
   * - in Picker mode (manual save): opens the Save-as-new modal with optional folder picker.
   * - otherwise: prompts for a file name and creates a new file.
   */
  saveCurrentPedigree: function (silent = false) {
    var file = this._file;
    if (!file) {
      if (silent) return;
      // The browser Save As flow loads runtime credentials and honors the launch folder.
      if (!DriveBackend.isAppScriptEnvironment()) {
        this.saveAsNewPedigree();
        return;
      }
      var name = prompt(ui('drive.noFilePrompt'),
        'pedigree-' + new Date().toISOString().slice(0, 10) + '.xml');
      if (!name || !name.trim()) return;
      this.setCurrentFile(null, name.trim());
      file = this._file;
    } else if (!silent && file.id && !window.confirm(fileMessage('drive.overwrite', file.name))) {
      return;
    }

    this._fileRequest = null;
    var xml;
    try {
      xml = this._exportValidatedXml();
    } catch (err) {
      file.pending = null;
      this._saveFailed(file, silent);
      return;
    }

    // Apps Script / network calls can finish out of order. Only send one snapshot
    // at a time and keep the latest edit, bound to its original Drive file.
    var snapshot = { xml: xml, silent: silent && (!file.pending || file.pending.silent) };
    if (file.saving) {
      file.pending = snapshot;
    } else {
      this._write(file, snapshot);
    }
  },

  _saveFailed: function (file, silent, errMsg, errCode) {
    if (!file.failed || !silent) {
      if (errCode === 'AUTH_EXPIRED') {
        alert(ui('drive.sessionExpired'));
      } else {
        alert(ui('drive.saveUnconfirmed'));
      }
    }
    file.failed = true;
  },

  _write: function (file, snapshot) {
    var _this = this;
    file.saving = true;
    file.failed = false;
    var finish = function (ok, errMsg, errCode) {
      file.saving = false;
      var pending = file.pending;
      file.pending = null;
      if (pending && file.id) {
        pending.silent = pending.silent && snapshot.silent;
        _this._write(file, pending);
      } else if (!ok) {
        _this._saveFailed(file, snapshot.silent, errMsg, errCode);
      } else if (_this._file === file && !file.failed) {
        document.fire('pedigree:exported');
        if (!snapshot.silent) window.alert(fileMessage('drive.saved', file.name));
      }
    };
    var fail = function (errMsg, errCode) { finish(false, errMsg, errCode); };
    var requestOptions = { interactive: !snapshot.silent };
    try {
      if (!file.id) {
        if (file.folderId) requestOptions.folderId = file.folderId;
        DriveBackend.createFile(file.name, snapshot.xml, function (info) {
          if (!info || !info.id) return fail();
          file.id = info.id;
          file.name = info.name || file.name;
          _this._syncDriveIndicator();
          finish(true);
        }, fail, requestOptions);
      } else {
        DriveBackend.saveFile(file.id, file.name, snapshot.xml, function () { finish(true); }, fail, requestOptions);
      }
    } catch (err) {
      fail(err && err.message, err && err.code);
    }
  }
});

export default DriveFileSelector;
