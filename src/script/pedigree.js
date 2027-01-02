import LabelOptionsSelector from 'pedigree/view/labelOptionsSelector';
import Controller from 'pedigree/controller';
import { t as ui, translate, alertLocalized, confirmLocalized, fileMessage } from 'pedigree/i18n';
import SaveLoadEngine from 'pedigree/saveLoadEngine';
import View from 'pedigree/view';
import DynamicPositionedGraph from 'pedigree/model/dynamicGraph';
import Workspace from 'pedigree/view/workspace';
import DisorderLegend from 'pedigree/view/disorderLegend';
import HPOLegend from 'pedigree/view/hpoLegend';
import GeneLegend from 'pedigree/view/geneLegend';
import ExportSelector from 'pedigree/view/exportSelector';
import ImportSelector from 'pedigree/view/importSelector';
import NodeMenu from 'pedigree/view/nodeMenu';
import NodetypeSelectionBubble from 'pedigree/view/nodetypeSelectionBubble';
import TemplateSelector from 'pedigree/view/templateSelector';
import DriveFileSelector from 'pedigree/view/driveFileSelector';
import SharedChildrenDialog from 'pedigree/view/sharedChildrenDialog';
import ActionStack from 'pedigree/undoRedo';
import VersionUpdater from 'pedigree/versionUpdater';
import PedigreeEditorParameters from 'pedigree/pedigreeEditorParameters';
import DefaultFhirTerminologyHelper from 'pedigree/DefaultFhirTerminologyHelper';
import PedigreeOverlay from 'pedigree/view/pedigreeOverlay';
import CascadeTestingDialog from 'pedigree/view/cascadeTestingDialog';
import { showPhenotypeChecklist } from 'pedigree/view/phenotypeChecklistDialog';
import AbstractHoverbox from 'pedigree/view/abstractHoverbox';
import SearchPanel from 'pedigree/view/searchPanel';
import ModificationHistory from 'pedigree/view/modificationHistory';
import KeyboardShortcuts from 'pedigree/view/keyboardShortcuts';
import ClinicalDetailsDialog from 'pedigree/view/clinicalDetailsDialog';
import { PedigreeInfo } from 'pedigree/model/pedigreeInfo';
import PedigreeHeader from 'pedigree/view/pedigreeHeader';
import AnnotationLayer from 'pedigree/view/annotationLayer';
import DraftStore from 'pedigree/view/draftStore';
import FamilySummaryDialog from 'pedigree/view/familySummaryDialog';
import SplitMergeDialog from 'pedigree/view/splitMergeDialog';
import StartScreen from 'pedigree/view/startScreen';
import DriveBackend from 'pedigree/DriveBackend';
import { extractPedigreeXmlFromPdf } from 'pedigree/model/pdfEmbed';

import '../style/editor.css';

/**
 * The main class of the Pedigree Editor, responsible for initializing all the basic elements of the app.
 * Contains wrapper methods for the most commonly used functions.
 * This class should be initialized only once.
 *
 * @class PedigreeEditor
 * @constructor
 */

var PedigreeEditor = Class.create({
  initialize: function (options) {
    options = options || {};

    // Only the embedding application can opt in to a return destination.
    var returnUrl = null;
    if (typeof options.returnUrl === 'string' && options.returnUrl.trim()) {
      try {
        const url = new URL(options.returnUrl, window.location.href);
        if (url.protocol === 'https:' || url.protocol === 'http:') returnUrl = url.href;
      } catch {
        // Leave Close out of the menu for an invalid destination.
      }
    }

    // URL to load patient data from and save data to
    var patientDataUrl = options.patientDataUrl || '';
    var backend = options.backend || {};
    var enableAutosave = options.autosave || false;

    if (backend.save === undefined || typeof backend.save !== 'function') {
      console.error('No "save" function provided for backend');
    }
    if (backend.load === undefined || typeof backend.save !== 'function') {
      console.error('No "load" function provided for backend');
    }

    // debugging functionality
    this.DEBUG_MODE = Boolean(options.DEBUG_MODE);

    window.editor = this;

    // initialize main data structure which holds the graph structure
    this._graphModel = DynamicPositionedGraph.makeEmpty(PedigreeEditorParameters.attributes.layoutRelativePersonWidth, PedigreeEditorParameters.attributes.layoutRelativeOtherWidth);

    //initialize the elements of the app
    this._workspace = new Workspace(!!returnUrl);
    this._nodeMenu = this.generateNodeMenu();
    this._nodeGroupMenu = this.generateNodeGroupMenu();
    this._partnershipMenu = this.generatePartnershipMenu();
    this._nodetypeSelectionBubble = new NodetypeSelectionBubble(false);
    this._siblingSelectionBubble = new NodetypeSelectionBubble(true);
    this._disorderLegend = new DisorderLegend();
    this._geneLegend = new GeneLegend();
    this._hpoLegend = new HPOLegend();
    this._fhirTerminologyHelper = options.fhirTerminologyHelper || new DefaultFhirTerminologyHelper();

    this._overlay = new PedigreeOverlay();
    // title/family/author/date/notes and chart notes; created before the first load reads them
    this._pedigreeInfo = new PedigreeInfo();
    this._pedigreeHeader = new PedigreeHeader();
    this._annotationLayer = new AnnotationLayer();
    this._view = new View();

    this._actionStack = new ActionStack();
    // created before the Controller and the first load, so every change gets described
    this._history = new ModificationHistory();
    this._cascadeTestingDialog = new CascadeTestingDialog();
    this._searchPanel = new SearchPanel();
    this._familySummaryDialog = new FamilySummaryDialog();
    this._splitMergeDialog = new SplitMergeDialog();
    this._clinicalDetailsDialog = new ClinicalDetailsDialog();
    this._templateSelector = new TemplateSelector();
    this._labelOptionsSelector = new LabelOptionsSelector();
    this._importSelector = new ImportSelector();
    this._exportSelector = new ExportSelector();
    this._driveFileSelector = new DriveFileSelector();
    this._sharedChildrenDialog = new SharedChildrenDialog();
    this._versionUpdater = new VersionUpdater();
    this._saveLoadEngine = new SaveLoadEngine(backend);

    // standalone use (no server, no Google Apps Script): keep a draft in this browser
    var standalone = !patientDataUrl && typeof backend.load !== 'function' && !DriveBackend.isAppScriptEnvironment();
    this._draftStore = new DraftStore(standalone);
    this._startScreen = new StartScreen(this._draftStore);

    // load proband data and load the graph after proband data is available
    this._saveLoadEngine.load(patientDataUrl, this._saveLoadEngine);

    this._controller = new Controller();
    this._keyboardShortcuts = this.isReadOnlyMode() ? null : new KeyboardShortcuts();

    // welcome / restore the draft / what's new, once the startup pedigree is on screen
    var hasDriveState = !DriveBackend.isAppScriptEnvironment() &&
      Boolean(DriveBackend.parseDriveStateParam(typeof window !== 'undefined' && window.location ? window.location.search : ''));
    if (standalone && !hasDriveState) {
      var startScreen = this._startScreen;
      setTimeout(function () { startScreen.start(); }, 300);
    }


    //attach actions to buttons on the top bar
    var undoButton = $('action-undo');
    undoButton && undoButton.on('click', function (event) {
      document.fire('pedigree:undo');
    });
    var redoButton = $('action-redo');
    redoButton && redoButton.on('click', function (event) {
      document.fire('pedigree:redo');
    });
    var relayoutButton = $('action-relayout');
    relayoutButton && relayoutButton.on('click', function (event) {
      document.fire('pedigree:graph:relayout');
    });

    var focusModeButton = $('action-focus-mode');
    focusModeButton && focusModeButton.on('click', function (event) {
      var graph = editor.getGraph();
      if (graph.isFocusMode && graph.isFocusMode()) {
        Controller.clearFocusMode();
      } else {
        var root = (graph.DG && graph.DG.getBranchRoot) ? graph.DG.getBranchRoot() : graph.getProbandId();
        Controller.setFocusMode(root, 2);
      }
    });

    var expandAllButton = $('action-expand-all');
    expandAllButton && expandAllButton.on('click', function (event) {
      if (!Controller.expandAll()) {
        alert(translate('No branch is hidden.'));
      }
    });

    var labelsButton = $('action-labels');
    labelsButton && labelsButton.on('click', function (event) {
      editor.getLabelOptionsSelector().show();
    });

    var historyButton = $('action-history');
    historyButton && historyButton.on('click', function (event) {
      editor.getHistory().show();
    });

    var shortcutsButton = $('action-shortcuts');
    shortcutsButton && shortcutsButton.on('click', function (event) {
      editor.getKeyboardShortcuts() && editor.getKeyboardShortcuts().show();
    });

    var cascadeButton = $('action-cascade');
    cascadeButton && cascadeButton.on('click', function (event) {
      editor.getCascadeTestingDialog().show();
    });

    var hpoChecklistButton = $('action-hpo-checklist');
    hpoChecklistButton && hpoChecklistButton.on('click', function (event) {
      // Touch selection stays pinned while the mobile menu overlays the chart.
      var fromTouchMenu = event.pointerType === 'touch' || hpoChecklistButton.up('#editor-menu.mobile-open');
      var hoverbox = fromTouchMenu && AbstractHoverbox.pinnedHoverbox;
      var person = hoverbox && hoverbox.isPinned() && hoverbox.getNode();
      var id = person && person.getType() === 'Person' ? person.getID() : undefined;
      showPhenotypeChecklist(editor, id !== undefined && editor.getNode(id) === person ? id : undefined);
    });

    var infoButton = $('action-pedigree-info');
    infoButton && infoButton.on('click', function (event) {
      editor.getPedigreeHeader().show();
    });

    // the pedigree as a 300 DPI PNG with its legend, ready to paste into a report
    var copyImageButton = $('action-copy-image');
    copyImageButton && copyImageButton.on('click', function (event) {
      ExportSelector.exportPNG('all', { dpi: 300, transparent: true, includeLegend: true, legendPos: 'TopRight', blackAndWhite: false }, true);
    });

    var summaryButton = $('action-family-summary');
    summaryButton && summaryButton.on('click', function (event) {
      editor.getFamilySummaryDialog().show();
    });

    var splitMergeButton = $('action-split-merge');
    splitMergeButton && splitMergeButton.on('click', function (event) {
      editor.getSplitMergeDialog().show();
    });

    var newsButton = $('action-whats-new');
    newsButton && newsButton.on('click', function (event) {
      editor.getStartScreen().showNews();
    });

    var noteButton = $('action-add-note');
    noteButton && noteButton.on('click', function (event) {
      editor.getAnnotationLayer().addNote();
    });

    var searchButton = $('action-search');
    searchButton && searchButton.on('click', function (event) {
      editor.getSearchPanel().toggle();
    });

    var clearButton = $('action-clear');
    clearButton && clearButton.on('click', function (event) {
      if (editor.getDriveFileSelector) editor.getDriveFileSelector().clearCurrentFile();
      document.fire('pedigree:graph:clear');
    });

    var saveButton = $('action-save');
    saveButton && saveButton.on('click', function (event) {
      editor.getView().unmarkAll();
      if (patientDataUrl) {
        editor.getSaveLoadEngine().save(patientDataUrl);
      }
    });

    var templatesButton = $('action-templates');
    templatesButton && templatesButton.on('click', function (event) {
      editor.getTemplateSelector().show();
    });
    var importButton = $('action-import');
    importButton && importButton.on('click', function (event) {
      editor.getImportSelector().show();
    });
    var exportButton = $('action-export');
    exportButton && exportButton.on('click', function (event) {
      editor.getExportSelector().show();
    });

    var openDriveButton = $('action-open-drive');
    openDriveButton && openDriveButton.on('click', function (event) {
      editor.getDriveFileSelector().show();
    });
    var saveDriveButton = $('action-save-drive');
    saveDriveButton && saveDriveButton.on('click', function (event) {
      editor.getDriveFileSelector().saveCurrentPedigree();
    });
    var renameDriveButton = $('action-rename-drive');
    renameDriveButton && renameDriveButton.on('click', function (event) {
      editor.getDriveFileSelector().renameCurrentPedigree();
    });
    var saveAsDriveButton = $('action-save-as-drive');
    saveAsDriveButton && saveAsDriveButton.on('click', function (event) {
      editor.getDriveFileSelector().saveAsNewPedigree();
    });
    var driveConfigButton = $('action-drive-config');
    driveConfigButton && driveConfigButton.on('click', function (event) {
      editor.getDriveFileSelector().showConfigDialog();
    });

    var closeButton = $('action-close');
    var closing = false;
    closeButton && closeButton.on('click', async function () {
      if (closing || !returnUrl) return;
      closing = true;
      try {
        if (await editor.getSaveLoadEngine().canClose(patientDataUrl, enableAutosave)) {
          window.location.assign(returnUrl);
        } else {
          alert(translate('Could not confirm that the latest changes were saved. Please try again before closing.'));
        }
      } finally {
        closing = false;
      }
    });

    var unsupportedBrowserButton = $('action-readonlymessage');
    unsupportedBrowserButton && unsupportedBrowserButton.on('click', function (event) {
      alert('Your browser does not support all the features required for ' +
        'Pedigree Editor, so pedigree is displayed in read-only mode (and may have quirks).\n\n' +
        'Supported browsers include Firefox v3.5+, Internet Explorer v9+, ' +
        'Chrome, Safari v4+, Opera v10.5+ and most mobile browsers.');
    });

    const autosave = this.autosave(patientDataUrl, enableAutosave);
    document.observe('pedigree:graph:clear', autosave);
    document.observe('pedigree:undo', autosave);
    document.observe('pedigree:redo', autosave);
    document.observe('pedigree:node:remove', autosave);
    document.observe('pedigree:node:setproperty', autosave);
    document.observe('pedigree:node:modify', autosave);
    document.observe('pedigree:person:drag:newparent', autosave);
    document.observe('pedigree:person:drag:newpartner', autosave);
    document.observe('pedigree:person:drag:newsibling', autosave);
    document.observe('pedigree:person:newparent', autosave);
    document.observe('pedigree:person:newsibling', autosave);
    document.observe('pedigree:person:newpartnerandchild', autosave);
    document.observe('pedigree:partnership:newchild', autosave);
    document.observe('pedigree:sibling:reorder', autosave);
    document.observe('pedigree:graph:relayout', autosave);
    document.observe('pedigree:history:restored', autosave);

    // --- Drag-and-drop file import ---
    this._initDragAndDropImport();

  },

  autosave: function (patientDataUrl, isLocalAutosaveEnabled) {
    return () => {
      if (isLocalAutosaveEnabled && patientDataUrl) {
        editor.getSaveLoadEngine().save(patientDataUrl);
      }
    };
  },

  /**
   * Initializes drag-and-drop file import on the work area.
   * Accepts .xml, .json, .ped, .gedcom, .ged, .boadicea, and .txt files.
   * Automatically detects the import format based on file extension and content.
   *
   * @method _initDragAndDropImport
   * @private
   */
  _initDragAndDropImport: function () {
    if (this.isReadOnlyMode() || !window.FileReader || !window.FileList) {
      return;
    }

    var _this = this;
    var workArea = $('work-area');
    if (!workArea) {
      return;
    }

    // Create the visual drop zone overlay
    var dropOverlay = new Element('div', { 'id': 'drop-overlay', 'data-no-translate': '1' });
    dropOverlay.setStyle({
      position: 'fixed',
      top: '0',
      left: '0',
      width: '100%',
      height: '100%',
      backgroundColor: 'rgba(59, 130, 246, 0.15)',
      border: '3px dashed rgba(59, 130, 246, 0.6)',
      zIndex: '99999',
      display: 'none',
      alignItems: 'center',
      justifyContent: 'center',
      pointerEvents: 'none',
      backdropFilter: 'blur(2px)'
    });
    var dropLabel = new Element('div');
    dropLabel.setStyle({
      padding: '24px 48px',
      backgroundColor: 'rgba(255, 255, 255, 0.95)',
      borderRadius: '12px',
      boxShadow: '0 4px 24px rgba(0, 0, 0, 0.15)',
      fontSize: '18px',
      fontWeight: '600',
      color: '#1e40af',
      textAlign: 'center',
      lineHeight: '1.5'
    });
    dropLabel.update('📂 ' + ui('importDialog.drop').escapeHTML() + '<br><span style="font-size: 13px; font-weight: 400; color: #6b7280;">.xml · .json · .ped · .gedcom · .boadicea · .txt · .pdf</span>');
    dropOverlay.insert(dropLabel);
    document.body.appendChild(dropOverlay);

    var dragCounter = 0;

    // Show overlay when dragging files over the window
    workArea.addEventListener('dragenter', function (e) {
      e.preventDefault();
      e.stopPropagation();
      dragCounter++;
      if (dragCounter === 1) {
        dropOverlay.setStyle({ display: 'flex' });
      }
    });

    workArea.addEventListener('dragover', function (e) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'copy';
    });

    workArea.addEventListener('dragleave', function (e) {
      e.preventDefault();
      e.stopPropagation();
      dragCounter--;
      if (dragCounter <= 0) {
        dragCounter = 0;
        dropOverlay.setStyle({ display: 'none' });
      }
    });

    workArea.addEventListener('drop', function (e) {
      e.preventDefault();
      e.stopPropagation();
      dragCounter = 0;
      dropOverlay.setStyle({ display: 'none' });

      var files = e.dataTransfer.files;
      if (!files || files.length === 0) {
        return;
      }

      var file = files[0]; // Only process the first file
      var fileName = file.name.toLowerCase();
      var ext = fileName.substring(fileName.lastIndexOf('.'));

      // Check for compatible file extensions
      var compatibleExtensions = ['.xml', '.json', '.ped', '.gedcom', '.ged', '.boadicea', '.txt', '.pdf'];
      if (compatibleExtensions.indexOf(ext) === -1) {
        alertLocalized(ui('importDialog.unsupported') + ext + ui('importDialog.compatible') + compatibleExtensions.join(', '));
        return;
      }

      // Confirm before replacing current pedigree
      if (!confirmLocalized(fileMessage('importDialog.replace', file.name))) {
        return;
      }

      var fr = new FileReader();
      var handleContent = function (content) {
        if (!content || !content.trim()) {
          alertLocalized(ui('importDialog.emptyFile'));
          return;
        }

        try {
          // First, try to detect if this is a native JSON format (saved pedigree)
          if (ext === '.json') {
            try {
              var parsed = JSON.parse(content);
              // Native format has specific structure — try loading directly
              if (parsed && (parsed.GG || (Array.isArray(parsed) && parsed.length > 0 && parsed[0].id !== undefined))) {
                editor.getDriveFileSelector().clearCurrentFile();
                editor.getSaveLoadEngine().createGraphFromSerializedData(content, false, true);
                console.log('[DRAG-DROP] Imported as native JSON format');
                return;
              }
            } catch (jsonErr) {
              // Not valid JSON or not native format, fall through to import
            }
          }

          // Detect import type from extension and content
          var importType = _this._detectImportType(ext, content);
          var importOptions = {
            'markEvaluated': false,
            'externalIdMark': true,
            'acceptUnknownPhenotypes': true
          };

          console.log('[DRAG-DROP] Importing file "' + file.name + '" as type: ' + importType);
          editor.getDriveFileSelector().clearCurrentFile();
          editor.getSaveLoadEngine().createGraphFromImportData(
            content, importType, importOptions,
            false /* add to undo stack */, true /* center around 0 */
          );
        } catch (err) {
          console.error('[DRAG-DROP] Error importing file:', err);
          alertLocalized(fileMessage('importDialog.fileError', file.name) + err);
        }
      };

      fr.onerror = function () {
        alertLocalized(fileMessage('importDialog.readError', file.name));
      };

      if (ext === '.pdf') {
        // PDFs are read as bytes: the pedigree XML is an embedded file (possibly compressed)
        fr.onload = function (event) {
          extractPedigreeXmlFromPdf(event.target.result).then(function (xml) {
            if (!xml) {
              alertLocalized(ui('importDialog.pdfNoData'));
              return;
            }
            ext = '.xml';
            handleContent(xml);
          });
        };
        fr.readAsArrayBuffer(file);
      } else {
        fr.onload = function (event) { handleContent(event.target.result); };
        fr.readAsText(file, 'UTF-8');
      }
    });
  },

  /**
   * Detects the pedigree import type based on file extension and content.
   *
   * @method _detectImportType
   * @param {String} ext  File extension (lowercase, with dot)
   * @param {String} content  File content string
   * @return {String} Import type identifier: 'invitae', 'GA4GH', 'ped', 'gedcom', or 'BOADICEA'
   * @private
   */
  _detectImportType: function (ext, content) {
    // Extension-based detection
    if (ext === '.xml') {
      return 'invitae';
    }
    if (ext === '.json') {
      return 'GA4GH';
    }
    if (ext === '.ped') {
      return 'ped';
    }
    if (ext === '.gedcom' || ext === '.ged') {
      return 'gedcom';
    }
    if (ext === '.boadicea') {
      return 'BOADICEA';
    }

    // For .txt or unknown, try to sniff the content
    var trimmed = content.trim();
    if (trimmed.charAt(0) === '<' || trimmed.indexOf('<tree') !== -1 || trimmed.indexOf('<?xml') !== -1) {
      return 'invitae';
    }
    if (trimmed.charAt(0) === '{' || trimmed.charAt(0) === '[') {
      return 'GA4GH';
    }
    if (trimmed.indexOf('0 HEAD') !== -1 || trimmed.indexOf('0 @') !== -1) {
      return 'gedcom';
    }
    if (trimmed.indexOf('BOADICEA') !== -1) {
      return 'BOADICEA';
    }

    // Default to PED for plain text
    return 'ped';
  },


  /**
     * Returns whether a graph node with the corresponding nodeID exists in the view
     * @method hasNode
     * @param {Number} nodeID The id of the desired node
     * @return {Boolean}
     */
  hasNode: function (nodeID) {
    return this.getView() ? this.getView().hasNode(nodeID) : false;
  },

  /**
     * Returns the graph node with the corresponding nodeID
     * @method getNode
     * @param {Number} nodeID The id of the desired node
     * @return {AbstractNode|null} the node whose id is nodeID, or null if not found
     */
  getNode: function (nodeID) {
    return this.getView() ? this.getView().getNode(nodeID) : null;
  },

  /**
     * @method getView
     * @return {View} (responsible for managing graphical representations of nodes and interactive elements)
     */
  getView: function () {
    return this._view;
  },

  /**
     * @method getVersionUpdater
     * @return {VersionUpdater}
     */
  getVersionUpdater: function () {
    return this._versionUpdater;
  },

  /**
     * @method getGraph
     * @return {DynamicPositionedGraph} (data model: responsible for managing nodes and their positions)
     */
  getGraph: function () {
    return this._graphModel;
  },

  /**
     * @method getController
     * @return {Controller} (responsible for managing user input and corresponding data changes)
     */
  getController: function () {
    return this._controller;
  },

  /**
     * @method getActionStack
     * @return {ActionStack} (responsible for undoing and redoing actions)
     */
  getActionStack: function () {
    return this._actionStack;
  },

  /**
     * @method getNodetypeSelectionBubble
     * @return {NodetypeSelectionBubble} (floating window with initialization options for new nodes)
     */
  getNodetypeSelectionBubble: function () {
    return this._nodetypeSelectionBubble;
  },

  /**
     * @method getSiblingSelectionBubble
     * @return {NodetypeSelectionBubble} (floating window with initialization options for new sibling nodes)
     */
  getSiblingSelectionBubble: function () {
    return this._siblingSelectionBubble;
  },

  /**
     * @method getWorkspace
     * @return {Workspace}
     */
  getWorkspace: function () {
    return this._workspace;
  },

  /**
     * @method getDisorderLegend
     * @return {Legend} Responsible for managing and displaying the disorder legend
     */
  getDisorderLegend: function () {
    return this._disorderLegend;
  },

  /**
     * @method getHPOLegend
     * @return {Legend} Responsible for managing and displaying the phenotype/HPO legend
     */
  getHPOLegend: function () {
    return this._hpoLegend;
  },

  /**
     * @method getGeneLegend
     * @return {Legend} Responsible for managing and displaying the candidate genes legend
     */
  getGeneLegend: function () {
    return this._geneLegend;
  },

  getFhirTerminologyHelper: function () {
    return this._fhirTerminologyHelper;
  },

  /**
     * @method getPaper
     * @return {Workspace.paper} Raphael paper element
     */
  getPaper: function () {
    return this.getWorkspace().getPaper();
  },

  /**
     * @method isReadOnlyMode
     * @return {Boolean} True iff pedigree drawn should be read only with no handles
     *                   (read-only mode is used for IE8 as well as for template display and
     *                   print and export versions).
     */
  isReadOnlyMode: function () {
    if (this.isUnsupportedBrowser()) {
      return true;
    }
    return false;
  },

  isUnsupportedBrowser: function () {
    // http://voormedia.com/blog/2012/10/displaying-and-detecting-support-for-svg-images
    if (!document.implementation.hasFeature('http://www.w3.org/TR/SVG11/feature#BasicStructure', '1.1')) {
      // implies unpredictable behavior when using handles & interactive elements,
      // and most likely extremely slow on any CPU
      return true;
    }
    // http://kangax.github.io/es5-compat-table/
    if (!window.JSON) {
      // no built-in JSON parser - can't proceed in any way; note that this also implies
      // no support for some other functions such as parsing XML.
      //
      // TODO: include free third-party JSON parser and replace XML with JSON when loading data;
      //       (e.g. https://github.com/douglascrockford/JSON-js)
      //
      //       => at that point all browsers which suport SVG but are treated as unsupported
      //          should theoreticaly start working (FF 3.0, Safari 3 & Opera 9/10 - need to test).
      //          IE7 does not support SVG and JSON and is completely out of the running;
      alert('Your browser is not supported and is unable to load and display any pedigrees.\n\n' +
        'Suported browsers include Internet Explorer version 9 and higher, Safari version 4 and higher, ' +
        'Firefox version 3.6 and higher, Opera version 10.5 and higher, any version of Chrome and most ' +
        'other modern browsers (including mobile). IE8 is able to display pedigrees in read-only mode.');
      window.stop && window.stop();
      return true;
    }
    return false;
  },

  /**
     * @method getSaveLoadEngine
     * @return {SaveLoadEngine} Engine responsible for saving and loading operations
     */
  getSaveLoadEngine: function () {
    return this._saveLoadEngine;
  },

  /**
     * @method getTemplateSelector
     * @return {TemplateSelector}
     */
  getTemplateSelector: function () {
    return this._templateSelector;
  },

  getLabelOptionsSelector: function () {
    return this._labelOptionsSelector;
  },

  /**
   * @method getOverlay
   * @return {PedigreeOverlay} chart annotations (standard numbering, cascade highlight)
   */
  getOverlay: function () {
    return this._overlay;
  },

  /**
   * @method getHistory
   * @return {ModificationHistory}
   */
  getHistory: function () {
    return this._history;
  },

  /**
   * @method getCascadeTestingDialog
   * @return {CascadeTestingDialog}
   */
  getCascadeTestingDialog: function () {
    return this._cascadeTestingDialog;
  },

  /**
   * @method getSearchPanel
   * @return {SearchPanel} "Find people" panel
   */
  getSearchPanel: function () {
    return this._searchPanel;
  },

  /**
   * @method getPedigreeInfo
   * @return {PedigreeInfo} title, family, author, date, notes and chart notes of the pedigree
   */
  getPedigreeInfo: function () {
    return this._pedigreeInfo;
  },

  getPedigreeHeader: function () {
    return this._pedigreeHeader;
  },

  getAnnotationLayer: function () {
    return this._annotationLayer;
  },

  getFamilySummaryDialog: function () {
    return this._familySummaryDialog;
  },

  getSplitMergeDialog: function () {
    return this._splitMergeDialog;
  },

  getStartScreen: function () {
    return this._startScreen;
  },

  getDraftStore: function () {
    return this._draftStore;
  },

  /**
   * @method getKeyboardShortcuts
   * @return {KeyboardShortcuts|null}
   */
  getKeyboardShortcuts: function () {
    return this._keyboardShortcuts;
  },

  /**
   * @method getClinicalDetailsDialog
   * @return {ClinicalDetailsDialog} editor of genetic tests and diagnosis details
   */
  getClinicalDetailsDialog: function () {
    return this._clinicalDetailsDialog;
  },

  /**
     * @method getImportSelector
     * @return {ImportSelector}
     */
  getImportSelector: function () {
    return this._importSelector;
  },

  /**
     * @method getExportSelector
     * @return {ExportSelector}
     */
  getExportSelector: function () {
    return this._exportSelector;
  },

  /**
     * @method getDriveFileSelector
     * @return {DriveFileSelector}
     */
  getDriveFileSelector: function () {
    return this._driveFileSelector;
  },

  /**
   * @method getSharedChildrenDialog
   * @return {SharedChildrenDialog}
   */
  getSharedChildrenDialog: function () {
    return this._sharedChildrenDialog;
  },

  /**
   * Re-computes the entire graph layout and updates the view.
   *
   * @method relayout
   */
  relayout: function () {
    var graph = this.getGraph();
    var view = this.getView();
    var previous = graph.DG;
    var previousScore = view.countLineCrossings();
    var changeSet = graph.relayout();
    if (changeSet && changeSet.moved) {
      var baseline = graph.DG;
      view.applyChanges(changeSet, false);
      var bestScore = view.countLineCrossings();
      var bestLayout = baseline;
      if (previousScore < bestScore) {
        bestScore = previousScore;
        bestLayout = previous;
      }
      var couple = bestScore > 0 ? graph.findWidestSimpleCouple() : null;
      if (couple) {
        couple.parents.forEach(function(anchor) {
          var candidate;
          try {
            candidate = graph.createCompactCoupleLayout(baseline, couple, anchor);
          } catch (e) {
            return;
          }
          graph.usePositionedLayout(candidate);
          view.applyChanges(changeSet, false);
          var score = view.countLineCrossings();
          if (score < bestScore) {
            bestScore = score;
            bestLayout = candidate;
          }
        });
      }
      if (graph.DG !== bestLayout) {
        graph.usePositionedLayout(bestLayout);
        view.applyChanges(changeSet, false);
      }
      this.getWorkspace().adjustSizeToScreen();
      if (bestLayout !== previous) {
        this.getActionStack().addState(null, null, this.getSaveLoadEngine().serialize());
      }
    }
  },

  /**
     * Returns true if any of the node menus are visible
     * (since some UI interactions should be disabled while menu is active - e.g. mouse wheel zoom)
     *
     * @method isAnyMenuVisible
     */
  isAnyMenuVisible: function () {
    if ($('editor-menu') && $('editor-menu').hasClassName('mobile-open')) {
      return true;
    }
    if ((this.getNodeMenu() && this.getNodeMenu().isVisible()) ||
      (this.getNodeGroupMenu() && this.getNodeGroupMenu().isVisible()) ||
      (this.getPartnershipMenu() && this.getPartnershipMenu().isVisible())) {
      return true;
    }
    return false;
  },

  /**
     * Creates the context menu for Person nodes
     *
     * @method generateNodeMenu
     * @return {NodeMenu}
     */
  generateNodeMenu: function () {
    if (this.isReadOnlyMode()) {
      return null;
    }
    var _this = this;
    return new NodeMenu([
      {
        'name': 'identifier',
        'label': '',
        'type': 'hidden',
        'tab': 'Personal'
      },
      {
        'name': 'gender',
        'label': ui('person.sex'),
        'type': 'radio',
        'tab': 'Personal',
        'columns': 3,
        'values': [
          { 'actual': 'M', 'displayed': ui('person.male') },
          { 'actual': 'F', 'displayed': ui('person.female') },
          { 'actual': 'U', 'displayed': ui('person.unknown') }
        ],
        'default': 'U',
        'function': 'setGender'
      },
      {
        'name': 'sex_at_birth',
        'label': ui('person.sexAtBirth'),
        'type': 'select',
        'tab': 'Personal',
        'values': [
          { 'actual': '', 'displayed': ui('person.notStated') },
          { 'actual': 'AMAB', 'displayed': ui('person.assignedMale') },
          { 'actual': 'AFAB', 'displayed': ui('person.assignedFemale') },
          { 'actual': 'UAAB', 'displayed': ui('person.unassigned') }
        ],
        'default': '',
        'function': 'setSexAtBirth'
      },
      {
        'name': 'name',
        'label': ui('person.name'),
        'type': 'text',
        'tab': 'Personal',
        'function': 'setName'
      },
      {
        'name': 'external_id',
        'label': ui('person.identifier'),
        'type': 'text',
        'tab': 'Personal',
        'function': 'setExternalID'
      },
      {
        'name': 'carrier',
        'label': ui('person.carrierStatus'),
        'type': 'radio',
        'tab': 'Clinical',
        'values': [
          { 'actual': '', 'displayed': ui('person.unaffected') },
          { 'actual': 'carrier', 'displayed': ui('person.carrier') },
          { 'actual': 'affected', 'displayed': ui('person.affected') },
          { 'actual': 'presymptomatic', 'displayed': ui('person.presymptomatic') }
        ],
        'default': '',
        'function': 'setCarrierStatus'
      },
      {
        'name': 'evaluated',
        'label': ui('person.evaluation'),
        'type': 'select',
        'values': [
          { 'actual': '', 'displayed': ui('common.none') },
          { 'actual': '*', 'displayed': ui('person.documented') },
          { 'actual': '+', 'displayed': ui('person.positive') },
          { 'actual': '-', 'displayed': ui('person.negative') }
        ],
        'tab': 'Clinical',
        'function': 'setEvaluated'
      },
      {
        'name': 'disorders',
        'label': ui('person.disorders'),
        'type': 'disease-picker',
        'tab': 'Clinical',
        'function': 'setDisorders'
      },
      // The old free "Genes" (candidate genes) field was replaced by structured genetic test
      // results (clinical_details below); candidate genes from older files are still loaded,
      // saved, coloured and shown there, and can be converted into test results.
      {
        'name': 'hpo_positive',
        'label': ui('person.phenotypes'),
        'type': 'hpo-picker',
        'tab': 'Clinical',
        'function': 'setHPO'
      },
      {
        // phenotypes looked for and not found ("no seizures"), as HPO terms or free text
        'name': 'hpo_negative',
        'label': ui('person.absentPhenotypes'),
        'type': 'hpo-picker',
        'placeholder': ui('person.addAbsent'),
        'tab': 'Clinical',
        'function': 'setHPOAbsent'
      },
      {
        'name': 'clinical_details',
        'label': ui('clinical.title'),
        'type': 'clinical-summary',
        'tab': 'Clinical',
        'function': 'setGeneticTests'
      },
      {
        'name': 'date_of_birth',
        'label': ui('person.birthDate'),
        'type': 'date-picker',
        'tab': 'Personal',
        'format': 'dd/MM/yyyy',
        'function': 'setBirthDate'
      },
      {
        'name': 'date_of_death',
        'label': ui('person.deathDate'),
        'type': 'date-picker',
        'tab': 'Personal',
        'format': 'dd/MM/yyyy',
        'function': 'setDeathDate'
      },
      {
        'name': 'age_input',
        'label': ui('person.age'),
        'type': 'text',
        'tab': 'Personal',
        'tip': ui('person.ageExample'),
        'function': 'setAgeInput'
      },
      {
        'name': 'age_at_death',
        'label': ui('person.ageAtDeath'),
        'type': 'text',
        'tab': 'Personal',
        'tip': ui('person.deathAgeExample'),
        'function': 'setAgeAtDeath'
      },
      {
        'name': 'state',
        'label': ui('person.lifeStatus'),
        'type': 'radio',
        'tab': 'Personal',
        'columns': 3,
        'values': [
          { 'actual': 'alive', 'displayed': ui('person.alive') },
          { 'actual': 'stillborn', 'displayed': ui('person.stillborn') },
          { 'actual': 'deceased', 'displayed': ui('person.deceased') },
          { 'actual': 'miscarriage', 'displayed': ui('person.miscarriage') },
          { 'actual': 'unborn', 'displayed': ui('person.unborn') },
          { 'actual': 'aborted', 'displayed': ui('person.aborted') }
        ],
        'default': 'alive',
        'function': 'setLifeStatus'
      },
      {
        'name': 'gestation_age',
        'label': ui('person.gestationAge'),
        'type': 'select',
        'tab': 'Personal',
        'range': { 'start': 0, 'end': 50, 'format': count => ui('person.weeks', { count }) },
        'nullValue': true,
        'function': 'setGestationAge'
      },
      {
        'label': ui('person.reproduction'),
        'name': 'childlessSelect',
        'values': [{ 'actual': 'none', displayed: ui('common.none') }, { 'actual': 'childless', displayed: ui('person.childless') }, { 'actual': 'infertile', displayed: ui('person.infertile') }],
        'default': 'none',
        'type': 'select',
        'tab': 'Personal',
        'function': 'setChildlessStatus'
      },
      {
        'name': 'adoption',
        'label': ui('person.adoption'),
        'type': 'select',
        'tab': 'Personal',
        'values': [
          { 'actual': '', 'displayed': ui('person.notAdopted') },
          { 'actual': 'in', 'displayed': ui('person.adoptedIn') },
          { 'actual': 'out', 'displayed': ui('person.adoptedOut') }
        ],
        'default': '',
        'function': 'setAdoptionStatus'
      },
      {
        'name': 'childless_reason',
        'label': ui('person.reason'),
        'type': 'text',
        'tab': 'Personal',
        'tip': ui('person.reasonExample'),
        'function': 'setChildlessReason'
      },
      {
        'name': 'ancestry',
        'label': ui('person.ancestry'),
        'type': 'ancestry-picker',
        'tab': 'Personal',
        'function': 'setAncestry'
      },
      {
        'name': 'art_role',
        'label': ui('person.assistedReproduction'),
        'type': 'select',
        'tab': 'Personal',
        'values': [
          { 'actual': '', 'displayed': ui('common.none') },
          { 'actual': 'donor', 'displayed': ui('person.donor') },
          { 'actual': 'surrogate', 'displayed': ui('person.surrogate') }
        ],
        'default': '',
        'function': 'setArtRole'
      },
      {
        'name': 'monozygotic',
        'label': ui('person.identicalTwin'),
        'type': 'checkbox',
        'tab': 'Personal',
        'function': 'setMonozygotic'
      },
      {
        'name': 'zygosity_unknown',
        'label': ui('person.unknownZygosity'),
        'type': 'checkbox',
        'tab': 'Personal',
        'function': 'setZygosityUnknown'
      },
      {
        'name': 'nocontact',
        'label': ui('person.lostContact'),
        'type': 'checkbox',
        'tab': 'Personal',
        'function': 'setLostContact'
      },
      {
        'name': 'history_unknown',
        'label': ui('person.unknownHistory'),
        'type': 'checkbox',
        'tab': 'Personal',
        'function': 'setHistoryUnknown'
      },
      {
        'name': 'collapsed',
        'label': ui('person.collapse'),
        'type': 'checkbox',
        'tab': 'Personal',
        'function': 'setCollapsed'
      },
      {
        'name': 'proband',
        'label': ui('person.proband'),
        'type': 'checkbox',
        'tab': 'Personal',
        'function': 'setProband'
      },
      {
        'name': 'consultand',
        'label': ui('person.consultand'),
        'type': 'checkbox',
        'tab': 'Personal',
        'function': 'setConsultand'
      },
      {
        'name': 'placeholder',
        'label': ui('person.placeholder'),
        'type': 'checkbox',
        'tab': 'Personal',
        'function': 'makePlaceholder'
      },
      {
        'name': 'comments',
        'label': ui('person.comments'),
        'type': 'textarea',
        'tab': 'Clinical',
        'rows': 2,
        'function': 'setComments'
      }
    ], ['Personal', 'Clinical'], 'person-menu');
  },

  /**
     * @method getNodeMenu
     * @return {NodeMenu} Context menu for nodes
     */
  getNodeMenu: function () {
    return this._nodeMenu;
  },

  /**
     * Creates the context menu for PersonGroup nodes
     *
     * @method generateNodeGroupMenu
     * @return {NodeMenu}
     */
  generateNodeGroupMenu: function () {
    if (this.isReadOnlyMode()) {
      return null;
    }
    var _this = this;
    return new NodeMenu([
      {
        'name': 'identifier',
        'label': '',
        'type': 'hidden'
      },
      {
        'name': 'gender',
        'label': ui('person.gender'),
        'type': 'radio',
        'columns': 3,
        'values': [
          { 'actual': 'M', 'displayed': ui('person.male') },
          { 'actual': 'F', 'displayed': ui('person.female') },
          { 'actual': 'U', 'displayed': ui('person.unknown') }
        ],
        'default': 'U',
        'function': 'setGender'
      },
      {
        'name': 'numInGroup',
        'label': ui('group.size'),
        'type': 'select',
        'values': [{ 'actual': 1, displayed: 'N' }, { 'actual': 2, displayed: '2' }, { 'actual': 3, displayed: '3' },
        { 'actual': 4, displayed: '4' }, { 'actual': 5, displayed: '5' }, { 'actual': 6, displayed: '6' },
        { 'actual': 7, displayed: '7' }, { 'actual': 8, displayed: '8' }, { 'actual': 9, displayed: '9' }],
        'function': 'setNumPersons'
      },
      {
        'name': 'external_ids',
        'label': ui('group.identifiers'),
        'type': 'text',
        'function': 'setExternalID'
      },
      {
        'name': 'disorders',
        'label': ui('group.disorders') + '<br>' + ui('group.shared'),
        'type': 'disease-picker',
        'function': 'setDisorders'
      },
      {
        'name': 'comments',
        'label': ui('person.comments'),
        'type': 'textarea',
        'rows': 2,
        'function': 'setComments'
      },
      {
        'name': 'state',
        'label': ui('group.lifeStatus'),
        'type': 'radio',
        'values': [
          { 'actual': 'alive', 'displayed': ui('person.alive') },
          { 'actual': 'aborted', 'displayed': ui('person.aborted') },
          { 'actual': 'deceased', 'displayed': ui('person.deceased') },
          { 'actual': 'miscarriage', 'displayed': ui('person.miscarriage') }
        ],
        'default': 'alive',
        'function': 'setLifeStatus'
      },
      {
        'name': 'evaluatedGrp',
        'label': ui('person.evaluation'),
        'type': 'select',
        'values': [
          { 'actual': '', 'displayed': ui('common.none') },
          { 'actual': '*', 'displayed': ui('person.documented') },
          { 'actual': '+', 'displayed': ui('person.positive') },
          { 'actual': '-', 'displayed': ui('person.negative') }
        ],
        'function': 'setEvaluated'
      },
      {
        'name': 'adopted',
        'label': ui('person.adopted'),
        'type': 'checkbox',
        'function': 'setAdopted'
      }
    ], []);
  },

  /**
     * @method getNodeGroupMenu
     * @return {NodeMenu} Context menu for nodes
     */
  getNodeGroupMenu: function () {
    return this._nodeGroupMenu;
  },

  /**
     * Creates the context menu for Partnership nodes
     *
     * @method generatePartnershipMenu
     * @return {NodeMenu}
     */
  generatePartnershipMenu: function () {
    if (this.isReadOnlyMode()) {
      return null;
    }
    var _this = this;
    return new NodeMenu([
      {
        'label': ui('person.reproduction'),
        'name': 'childlessSelect',
        'values': [{ 'actual': 'none', displayed: ui('common.none') }, { 'actual': 'childless', displayed: ui('person.childless') }, { 'actual': 'infertile', displayed: ui('person.infertile') }],
        'default': 'none',
        'type': 'select',
        'function': 'setChildlessStatus'
      },
      {
        'name': 'childless_reason',
        'label': ui('person.reason'),
        'type': 'text',
        'tip': ui('person.reasonExample'),
        'function': 'setChildlessReason'
      },
      {
        'name': 'consangr',
        'label': ui('relationship.consanguinity'),
        'type': 'radio',
        'values': [
          { 'actual': 'A', 'displayed': ui('relationship.automatic') },
          { 'actual': 'Y', 'displayed': ui('common.yes') },
          { 'actual': 'N', 'displayed': ui('common.no') }
        ],
        'default': 'A',
        'function': 'setConsanguinity'
      },
      {
        'name': 'relation_degree',
        'label': ui('relationship.degree'),
        'type': 'text',
        'tip': ui('relationship.example'),
        'function': 'setRelationDegree'
      },
      {
        'name': 'inbreeding',
        'label': ui('relationship.inbreeding'),
        'type': 'info-text'
      },
      {
        'name': 'broken',
        'label': ui('relationship.separated'),
        'type': 'checkbox',
        'function': 'setBrokenStatus'
      }
    ], [], 'relationship-menu');
  },

  /**
     * @method getPartnershipMenu
     * @return {NodeMenu} The context menu for Partnership nodes
     */
  getPartnershipMenu: function () {
    return this._partnershipMenu;
  },

  /**
     * @method convertGraphCoordToCanvasCoord
     * @return [x,y] coordinates on the canvas
     */
  convertGraphCoordToCanvasCoord: function (x, y) {
    var scale = PedigreeEditorParameters.attributes.layoutScale;
    return {
      x: x * scale.xscale,
      y: y * scale.yscale
    };
  }
});

export default PedigreeEditor;
