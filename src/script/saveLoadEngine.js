import { t as ui, alertLocalized, presetLabels } from 'pedigree/i18n';
import TemplateSelector from 'pedigree/view/templateSelector';
import PedigreeTemplates from 'pedigree/view/templates';
import { infoFromInvitaeXML, cascadeStateFromInvitaeXML } from 'pedigree/model/pedigreeInfo';
import InvitaeConverter from 'pedigree/InvitaeConverter';
import en from './locales/ui/en.json' with { type: 'json' };

const knownImportError = presetLabels('importError');

// Preserve the parser's original input line, identifier or XML diagnostics verbatim.
function importError(detail) {
  for (const [key, prefix] of Object.entries(en.importPrefix)) {
    if (detail.startsWith(prefix)) return ui('importPrefix.' + key) + detail.slice(prefix.length);
  }
  return knownImportError(detail);
}

/**
 * SaveLoadEngine is responsible for automatic and manual save and load operations.
 *
 * @class SaveLoadEngine
 * @constructor
 */

function unescapeRestData (data) {
  // http://stackoverflow.com/questions/4480757/how-do-i-unescape-html-entities-in-js-change-lt-to
  var tempNode = document.createElement('div');
  tempNode.innerHTML = data.replace(/&amp;/, '&');
  return tempNode.innerText || tempNode.text || tempNode.textContent;
}

function getSelectorFromXML(responseXML, selectorName, attributeName, attributeValue) {
  if (responseXML.querySelector) {
    // modern browsers
    return responseXML.querySelector(selectorName + '[' + attributeName + '=\'' + attributeValue + '\']');
  } else {
    // IE7 && IE8 && some other older browsers
    // http://www.w3schools.com/XPath/xpath_syntax.asp
    // http://msdn.microsoft.com/en-us/library/ms757846%28v=vs.85%29.aspx
    var query = '//' + selectorName + '[@' + attributeName + '=\'' + attributeValue + '\']';
    try {
      return responseXML.selectSingleNode(query);
    } catch (e) {
      // Firefox v3.0-
      alert('your browser is unsupported');
      window.stop && window.stop();
      throw 'Unsupported browser';
    }
  }
}

function getSubSelectorTextFromXML(responseXML, selectorName, attributeName, attributeValue, subselectorName) {
  var selector = getSelectorFromXML(responseXML, selectorName, attributeName, attributeValue);

  var value = selector.innerText || selector.text || selector.textContent;

  if (!value)     // fix IE behavior where (undefined || "" || undefined) == undefined
  {
    value = '';
  }

  return value;
}

/**
 * Escapes a string for use in a regular expression.  Taken from MDN:
 * 
 * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_Expressions#escaping
 * 
 * @param {String} string 
 * @returns 
 */
function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // $& means the whole matched string
}

/**
 * Uses native browser functionalty to encode HTML entities within a string.
 * 
 * @param {String} string 
 * @returns 
 */
function encodeHTMLEntities(string) {
  let el = document.createElement('div');
  el.textContent = string;
  return el.innerHTML;
}

/**
 * Converts a URI into a value which can be used in a regular expression
 * 
 * @param {String} uri 
 * @returns 
 */
function uriAsRegex(uri) {
  return escapeRegExp(
    encodeHTMLEntities(uri)
  );
}

/**
 * Process the Canvas element to return SVG data.
 * 
 * @param {DOMElement} element 
 */
function canvasToSvg(element) {
  var bbox = element.down().getBBox();

  return element.innerHTML
    .replace(/xmlns:xlink=".*?"/, '')
    .replace(/width=".*?"/, '')
    .replace(/height=".*?"/, '')
    .replace(/viewBox=".*?"/, 'viewBox="' + bbox.x + ' ' + bbox.y + ' ' + bbox.width + ' ' + bbox.height + '" width="' + bbox.width + '" height="' + bbox.height + '" xmlns:xlink="http://www.w3.org/1999/xlink"')
    .replaceAll(new RegExp(uriAsRegex(window.location.href), 'g'), '');
}

var SaveLoadEngine = Class.create( {
  _defaultSaveFunction: function(args) {
    if (!args.patientDataUrl) return args.onFailure();

    new Ajax.Request(args.patientDataUrl, {
      method: 'POST',
      onComplete: function(response) {
        // Prototype also treats HTTP status 0 as success, even after a network failure.
        if (response.status >= 200 && response.status < 300) args.onSuccess();
        else args.onFailure();
      },
      onException: args.onFailure,
      parameters: {'property#data': args.jsonData, 'property#image': args.svgData }
    });
  },

  _defaultLoadFunction: function(args) {
    var _this = this;
    var didLoadData = false;

    new Ajax.Request(args.patientDataUrl, {
      method: 'GET',
      onCreate: function() {
        document.fire('pedigree:load:start');
      },
      onSuccess: function(response) {
        //console.log("Data from LOAD: " + JSON.stringify(response));
        //console.log("[Data from LOAD]");
        if (response && response.responseXML) {
          var rawdata  = getSubSelectorTextFromXML(response.responseXML, 'property', 'name', 'data', 'value');
          var jsonData = unescapeRestData(rawdata);
          if (jsonData.trim()) {
            console.log('[LOAD] recived JSON: ' + JSON.stringify(jsonData));

            args.onSuccess(jsonData);

            jsonData = editor.getVersionUpdater().updateToCurrentVersion(jsonData);

            didLoadData = true;
          }
        }
      },
      onComplete: function() {
        if (!didLoadData) {
          if (args.onFailure) {
            args.onFailure();
          } else {
            new TemplateSelector(true);
          }
        }
      }
    });
  },

  initialize: function(options) {
    this._saveFunction = options.save || this._defaultSaveFunction;
    this._loadFunction = options.load || this._defaultLoadFunction;
    this._customBackend = (this._saveFunction.toString() !== this._defaultSaveFunction.toString())
      && (this._loadFunction.toString() !== this._defaultLoadFunction.toString());
    this._pendingSave = null;
  },

  /**
     * Saves the state of the graph
     *
     * @return Serialization data for the entire graph
     */
  serialize: function() {
    return editor.getGraph().toJSON();
  },

  createGraphFromSerializedData: function(JSONString, noUndo, centerAround0, backup) {
    console.log('---- load: parsing data ----', JSONString);
    document.fire('pedigree:load:start');

    if (!noUndo && editor.getGraph() && editor.getGraph().clearFocusMode) {
      editor.getGraph().clearFocusMode();
    }

    try {
      var changeSet = editor.getGraph().fromJSON(JSONString);
    } catch(err) {
      console.log('ERROR loading the graph: ', err);
      alertLocalized(ui('importDialog.graphError'));
      // Loading external JSON can fail after changing part of the graph.
      if (backup) this.createGraphFromSerializedData(backup, true);
      else document.fire('pedigree:graph:clear');
      document.fire('pedigree:load:finish');
      return false;
    }

    this._applyLoadedGraph(changeSet);

    // a different pedigree (template, file, draft): drop cascade choices made for the previous one
    // (undo and redo pass noUndo and keep them)
    if (!noUndo && editor.getCascadeTestingDialog) {
      editor.getCascadeTestingDialog().loadPedigreeState(null);
    }

    if (centerAround0) {
      // appear centred with a short fade, rather than sliding in from the side
      editor.getWorkspace().centerAroundNode(0, true);
      editor.getWorkspace().revealCanvas();
    }

    if (!noUndo) {
      editor.getActionStack().addState(null, null, JSONString);
    }

    document.fire('pedigree:load:finish');
    return true;
  },

  _applyLoadedGraph: function(changeSet) {
    // Reset document-specific labels only after a successful load, including undo/redo.
    changeSet.replacePedigree = true;
    if (editor.getView().applyChanges(changeSet, false)) {
      editor.getWorkspace().adjustSizeToScreen();
    }
  },

  createGraphFromImportData: function(importString, importType, importOptions, noUndo, centerAround0) {
    console.log('---- import: parsing data ----');
    document.fire('pedigree:load:start');

    if (!noUndo && editor.getGraph() && editor.getGraph().clearFocusMode) {
      editor.getGraph().clearFocusMode();
    }

    try {
      var changeSet = editor.getGraph().fromImport(importString, importType, importOptions);
      if (changeSet == null) {
        throw 'unable to create a pedigree from imported data';
      }
      // title, family, author, date, notes and annotations come only with Invitae/Progeny XML
      if (editor.getPedigreeInfo) {
        editor.getPedigreeInfo().load(importType === 'invitae' ? infoFromInvitaeXML(importString) : null);
      }
    } catch(err) {
      alertLocalized(ui('importDialog.error') + importError(String(err)));
      document.fire('pedigree:load:finish');
      return false;
    }

    if (!noUndo) {
      var JSONString = editor.getGraph().toJSON();
    }

    this._applyLoadedGraph(changeSet);

    // cascade testing settings and choices saved with the pedigree (Invitae/Progeny XML only)
    if (editor.getCascadeTestingDialog) {
      var cascadeState = importType === 'invitae' ? cascadeStateFromInvitaeXML(importString) : null;
      editor.getCascadeTestingDialog().loadPedigreeState(cascadeState, InvitaeConverter.lastImportIdMap || null);
    }

    if (centerAround0) {
      editor.getWorkspace().centerAroundNode(0, true);
      editor.getWorkspace().revealCanvas();
    }

    if (!noUndo) {
      editor.getActionStack().addState(null, null, JSONString);
    }

    document.fire('pedigree:load:finish');
    return true;
  },

  /**
   * Replaces the pedigree with the result of splitting or merging (an undoable step).
   * Title, header and chart notes are kept.
   *
   * @return {Boolean} true when the new pedigree was loaded
   */
  createGraphFromSplitMerge: function(serializedGG) {
    var backup = editor.getGraph().toJSON();
    document.fire('pedigree:load:start');
    if (editor.getGraph() && editor.getGraph().clearFocusMode) {
      editor.getGraph().clearFocusMode();
    }
    try {
      var changeSet = editor.getGraph().fromCollapsedSerialization(serializedGG);
    } catch(err) {
      console.log('ERROR splitting/merging the pedigree: ', err);
      document.fire('pedigree:load:finish');
      // the graph may be half-built: go back to the pedigree as it was
      this.createGraphFromSerializedData(backup, true);
      throw err;
    }

    var JSONString = editor.getGraph().toJSON();

    this._applyLoadedGraph(changeSet);

    // node ids changed: cascade choices made for the previous pedigree no longer apply
    if (editor.getCascadeTestingDialog) {
      editor.getCascadeTestingDialog().loadPedigreeState(null);
    }

    editor.getWorkspace().centerAroundNode(editor.getGraph().getProbandId(), true);
    editor.getActionStack().addState(null, null, JSONString);
    document.fire('pedigree:load:finish');
    return true;
  },

  // Serialize writes and coalesce autosave events received during a request.
  save: function(patientDataUrl) {
    if (this._pendingSave) {
      this._saveAgain = true;
    } else {
      this._pendingSave = this._saveLatest(patientDataUrl)
        .catch(() => null)
        .finally(() => { this._pendingSave = null; });
    }
    return this._pendingSave;
  },

  _saveLatest: async function(patientDataUrl) {
    let jsonData = this.serialize();
    while (true) {
      this._saveAgain = false;
      const saved = await this._writeSnapshot(patientDataUrl, jsonData);
      const latest = this._saveAgain ? this.serialize() : jsonData;
      if (latest === jsonData) return saved ? jsonData : null;
      jsonData = latest;
    }
  },

  _writeSnapshot: function(patientDataUrl, jsonData) {
    const image = $('canvas');
    const background = image.getElementsByClassName('panning-background')[0];
    const backgroundPosition = background.nextSibling;
    const backgroundParent = background.parentNode;
    backgroundParent.removeChild(background);
    let svgData;
    try {
      svgData = canvasToSvg(image);
    } finally {
      backgroundParent.insertBefore(background, backgroundPosition);
    }

    return new Promise(resolve => {
      const onSuccess = () => resolve(true);
      const onFailure = () => resolve(false);
      const result = this._saveFunction({
        patientDataUrl, jsonData, svgData, onSuccess, onFailure,
        // Legacy backends can signal completion without confirming success.
        setSaveInProgress: active => { if (!active) onFailure(); }
      });
      if (result && typeof result.then === 'function') {
        result.then(value => resolve(value === true), onFailure);
      }
    });
  },

  canClose: async function(patientDataUrl, autosave) {
    if (!autosave && !this._pendingSave) return true;
    const saved = await (this._pendingSave || this.save(patientDataUrl));
    try {
      return saved !== null && saved === this.serialize();
    } catch {
      return false;
    }
  },

  _displayData: function(jsonData) {
    // update the json to the current version, then load it in the current interface 
    this.createGraphFromSerializedData(
      editor.getVersionUpdater().updateToCurrentVersion(jsonData)
    );
  },

  load: function(patientDataUrl) {
    console.log('initiating load process');

    var fallbackToTrio = () => {
      var trioTemplateData = JSON.stringify(PedigreeTemplates[1].data);
      this.createGraphFromSerializedData(trioTemplateData, false, true);
    };

    if (patientDataUrl || this._customBackend) {
      this._loadFunction({
        patientDataUrl: patientDataUrl,
        onSuccess: this._displayData.bind(this),
        onFailure: fallbackToTrio
      });
    } else {
      fallbackToTrio();
    }
  }
});

export default SaveLoadEngine;
