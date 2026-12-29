import DriveBackend from 'pedigree/DriveBackend';
import PedigreeExport from 'pedigree/model/export';

/**
 * DriveFileSelector provides a modal dialog for browsing and selecting
 * XML pedigree files from a configured Google Drive folder.
 *
 * It also manages the "currently loaded file" state so that the Save
 * button can overwrite the correct file.
 *
 * @class DriveFileSelector
 */

var DriveFileSelector = Class.create({

  initialize: function () {
    this._file = null;
    this._loadRequest = null;
    this._dialog = null;
    this._fileListContainer = null;
    var _this = this;
    // The history event covers edits such as notes and title changes, too.
    // Undo/redo emit it just before applying the change. Read the graph afterwards.
    document.observe('pedigree:changed', function () {
      _this._loadRequest = null;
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
            alert('You returned to a different pedigree. Drive autosave has been disconnected.');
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
    return file && (file.scheduled || file.saving || file.failed);
  },

  getCurrentFileId: function () {
    return this._file && this._file.id;
  },

  getCurrentFileName: function () {
    return this._file && this._file.name;
  },

  setCurrentFile: function (fileId, fileName) {
    this._loadRequest = null;
    this._file = { id: fileId, name: fileName };
  },

  clearCurrentFile: function () {
    this._loadRequest = null;
    this._file = null;
  },

  // ─────────────────────────────────────────────────────────────────────────
  //  OPEN DIALOG
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Shows the file-picker modal. Fetches the list of XML files from Drive
   * and renders them as a selectable list.
   */
  show: function () {
    var _this = this;

    // Build the modal content
    var mainDiv = new Element('div', { 'class': 'drive-file-selector' });

    // Header / description
    var header = new Element('div', { 'class': 'drive-selector-header' })
      .update('Select an XML file from Google Drive:');
    mainDiv.insert(header);

    // Loading indicator
    var loadingDiv = new Element('div', { 'class': 'drive-selector-loading' })
      .update('<span class="fa fa-spinner fa-spin"></span> Loading files...');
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
      type: 'button', name: 'cancel', value: 'Cancel', 'class': 'button secondary'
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
      title: 'Open XML from Drive',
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
        errorDiv.update('<span class="fa fa-exclamation-triangle"></span> ' + errMsg);
        errorDiv.show();
      }
    );
  },

  /**
   * Hides/closes the file-picker dialog.
   */
  hide: function () {
    this._loadRequest = null;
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
  //  RENDER FILE LIST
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
      errorDiv.update('<span class="fa fa-info-circle"></span> No XML files found in the configured folder.');
      errorDiv.show();
      return;
    }

    container.show();

    // Create a table
    var table = new Element('table', { 'class': 'drive-file-table' });
    var thead = new Element('thead');
    var headerRow = new Element('tr');
    headerRow.insert(new Element('th').update('File'));
    headerRow.insert(new Element('th').update('Last modified'));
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
    var nameCell = new Element('td', { 'class': 'drive-file-name' });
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
      value: 'Open',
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
    if (this._file && (this._file.scheduled || this._file.saving)) {
      alert('Wait for Drive to finish saving before opening another file.');
      return;
    }
    if (this._file && this._file.failed &&
        !confirm('Drive could not confirm the last save. Open another file and risk losing changes?')) return;
    var _this = this;
    var request = {};
    this._loadRequest = request;
    if (this._fileListContainer) {
      this._fileListContainer.update(
        '<div class="drive-selector-loading"><span class="fa fa-spinner fa-spin"></span> Loading ' + fileName.escapeHTML() + '...</div>'
      );
    }

    DriveBackend.loadFile(fileId, function (xmlContent) {
      if (_this._loadRequest !== request) return;
      _this.hide();
      if (typeof xmlContent !== 'string' || !xmlContent.trim()) {
        alert('Drive returned no XML. Check the file version history in Google Drive. The file was not opened.');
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
        alert('Error importing XML file: ' + err);
      }
    }, function (errMsg) {
      if (_this._loadRequest !== request) return;
      _this.hide();
      alert('Error loading file from Drive: ' + errMsg);
    });
  },

  // ─────────────────────────────────────────────────────────────────────────
  //  SAVE CURRENT PEDIGREE
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Renames the currently loaded pedigree on Google Drive.
   */
  renameCurrentPedigree: function () {
    var file = this._file;
    if (!file || !file.id) {
      alert('No file currently loaded from Drive to rename.');
      return;
    }
    var newName = prompt('Enter new file name:', file.name);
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
        alert('File renamed successfully to "' + newName.trim() + '"!');
      },
      function (errMsg) {
        alert('Error renaming file: ' + errMsg);
      }
    );
  },

  /**
   * Saves the current pedigree as Invitae XML, overwriting the file that
   * was loaded from Drive. If no file was loaded, prompts for a file name
   * and creates a new file.
   */
  saveCurrentPedigree: function (silent = false) {
    var file = this._file;
    if (!file) {
      if (silent) return;
      var name = prompt('No file loaded from Drive.\nEnter a name for the new file:',
        'pedigree-' + new Date().toISOString().slice(0, 10) + '.xml');
      if (!name || !name.trim()) return;
      this.setCurrentFile(null, name.trim());
      file = this._file;
    } else if (!silent && file.id && !confirm('Overwrite file "' + file.name + '" on Google Drive?')) {
      return;
    }

    this._loadRequest = null;
    var xml;
    try {
      xml = PedigreeExport.exportAsInvitae(editor.getGraph().DG, 'all');
      var doc = new DOMParser().parseFromString(xml, 'application/xml');
      if (doc.querySelector('parsererror') || doc.documentElement.nodeName !== 'tree' ||
          !doc.documentElement.querySelector(':scope > indi')) {
        throw new Error('Invalid pedigree XML');
      }
    } catch (err) {
      file.pending = null;
      this._saveFailed(file, silent);
      return;
    }

    // Apps Script calls can finish out of order. Only send one snapshot at a
    // time and keep the latest edit, bound to its original Drive file.
    var snapshot = { xml: xml, silent: silent && (!file.pending || file.pending.silent) };
    if (file.saving) {
      file.pending = snapshot;
    } else {
      this._write(file, snapshot);
    }
  },

  _saveFailed: function (file, silent) {
    if (!file.failed || !silent) {
      alert('Drive could not confirm the save. Keep this tab open, export a separate XML copy and retry saving.');
    }
    file.failed = true;
  },

  _write: function (file, snapshot) {
    var _this = this;
    file.saving = true;
    file.failed = false;
    var finish = function (ok) {
      file.saving = false;
      var pending = file.pending;
      file.pending = null;
      if (pending && file.id) {
        pending.silent = pending.silent && snapshot.silent;
        _this._write(file, pending);
      } else if (!ok) {
        _this._saveFailed(file, snapshot.silent);
      } else if (_this._file === file && !file.failed) {
        document.fire('pedigree:exported');
        if (!snapshot.silent) alert('File "' + file.name + '" saved successfully!');
      }
    };
    var fail = function () { finish(false); };
    try {
      if (!file.id) {
        DriveBackend.createFile(file.name, snapshot.xml, function (info) {
          if (!info || !info.id) return fail();
          file.id = info.id;
          file.name = info.name || file.name;
          finish(true);
        }, fail);
      } else {
        DriveBackend.saveFile(file.id, file.name, snapshot.xml, function () { finish(true); }, fail);
      }
    } catch (err) {
      fail();
    }
  }
});

export default DriveFileSelector;
