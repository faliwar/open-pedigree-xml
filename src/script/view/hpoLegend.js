import HPOTerm from 'pedigree/hpoTerm';
import Legend from 'pedigree/view/legend';
import PedigreeEditorParameters from 'pedigree/pedigreeEditorParameters';
import { isCancer } from 'pedigree/model/clinicalData';

/**
 * Class responsible for keeping track of HPO terms and their properties, and for
 * caching disorders data as loaded from the OMIM database.
 * This information is graphically displayed in a 'Legend' box
 *
 * @class HPOLegend
 * @constructor
 */
var HPOLegend = Class.create( Legend, {

  initialize: function($super) {
    $super('Phenotypes');
    // phenotypes have no colour on the chart: the list is left out of exported legends
    this._legendBox.writeAttribute('data-opx-export', 'omit');

    this._termCache = {};
    this._groupCancers = !!PedigreeEditorParameters.attributes.groupCancersInLegend;
  },

  _getPrefix: function(id) {
    return 'phenotype';
  },

  _nodeHasObject: function(node, id) {
    return !!(node && node.getHPO && node.getHPO().indexOf(id) !== -1);
  },

  _getDisorderLegend: function() {
    return (typeof editor !== 'undefined' && editor && editor.getDisorderLegend) ? editor.getDisorderLegend() : null;
  },

  _canMoveCancersToSharedBox: function() {
    if (!this._groupCancers) return false;
    var dl = this._getDisorderLegend();
    return !!(dl && dl.isEnabled && dl.isEnabled() && dl.getCancerList && dl.getCancerList());
  },

  _isCancerTerm: function(id) {
    var term = this._termCache && this._termCache[id];
    var name = (term && term.getName && term.getName() !== 'loading...') ? term.getName() : HPOTerm.desanitizeID(id);
    return isCancer(name);
  },

  _hasVisibleNode: function(id) {
    var nodes = this._affectedNodes[id];
    if (!nodes || !nodes.length) return false;
    for (var i = 0; i < nodes.length; i++) {
      if (this._isNodeVisibleOnChart(nodes[i])) return true;
    }
    return false;
  },

  hasVisibleCancerTerms: function() {
    if (!this._canMoveCancersToSharedBox()) return false;
    for (var id in this._affectedNodes) {
      if (!this._affectedNodes.hasOwnProperty(id)) continue;
      if (this._isCancerTerm(id) && this._hasVisibleNode(id)) return true;
    }
    return false;
  },

  _hasVisibleNonCancerTerm: function() {
    for (var id in this._affectedNodes) {
      if (!this._affectedNodes.hasOwnProperty(id)) continue;
      if (!this._isCancerTerm(id) && this._hasVisibleNode(id)) return true;
    }
    return false;
  },

  _getListElementForObjectWithID: function($super, id) {
    var el = $super(id);
    if (el) return el;
    var dl = this._getDisorderLegend();
    var cancerList = (dl && dl.getCancerList) ? dl.getCancerList() : null;
    if (!cancerList || !cancerList.childElements) return null;
    var targetId = this._getPrefix() + '-' + id;
    var children = cancerList.childElements();
    for (var i = 0; i < children.length; i++) {
      if (children[i].id === targetId) return children[i];
    }
    return null;
  },

  _placeItem: function(id) {
    var item = this._getListElementForObjectWithID(id);
    var dl = this._getDisorderLegend();
    var targetList = (this._canMoveCancersToSharedBox() && this._isCancerTerm(id))
      ? dl.getCancerList()
      : this._list;
    if (!item || !targetList || item.parentNode === targetList) {
      return false;
    }
    if (item.parentNode) {
      if (typeof item.parentNode.removeChild === 'function') {
        item.parentNode.removeChild(item);
      } else if (typeof item.remove === 'function') {
        item.remove();
      }
    }
    targetList.insert(item);
    return true;
  },

  setGroupCancers: function(enabled) {
    this._groupCancers = !!enabled;
    this.syncCancerGrouping();
  },

  syncCancerGrouping: function() {
    var _this = this;
    Object.keys(this._affectedNodes).forEach(function(id) {
      _this._placeItem(id);
    });
    this._applyVisibility();
  },

  _applyVisibility: function() {
    if (!this.isEnabled()) {
      this._legendBox.hide();
      return;
    }
    var moving = this._canMoveCancersToSharedBox();
    var showBox = moving ? this._hasVisibleNonCancerTerm() : this._hasVisibleCases();
    if (showBox) {
      this._legendBox.show();
    } else {
      this._legendBox.hide();
    }
    if (moving) {
      var dl = this._getDisorderLegend();
      dl && dl.updateCancerBoxVisibility && dl.updateCancerBoxVisibility();
    }
  },

  /**
     * Returns the HPOTerm object with the given ID. If object is not in cache yet
     * returns a newly created one which may have the term name & other attributes not loaded yet
     *
     * @method getTerm
     * @return {Object}
     */
  getTerm: function(hpoID) {
    hpoID = HPOTerm.sanitizeID(hpoID);
    if (!this._termCache.hasOwnProperty(hpoID)) {
      var whenNameIsLoaded = function() {
        this._updateTermName(hpoID);
      };
      this._termCache[hpoID] = new HPOTerm(hpoID, null, whenNameIsLoaded.bind(this));
    }
    return this._termCache[hpoID];
  },

  /**
     * Retrieve the color associated with the given object
     *
     * @method getObjectColor
     * @param {String|Number} id ID of the object
     * @return {String} CSS color value for that disorder
     */
  getObjectColor: function(id) {
    return '#CCCCCC';
  },

  /**
     * Registers an occurrence of a phenotype.
     *
     * @method addCase
     * @param {Number|String} id ID for this term taken from the HPO database
     * @param {String} name The description of the phenotype
     * @param {Number} nodeID ID of the Person who has this phenotype
     */
  addCase: function($super, id, name, nodeID) {
    if (!this._termCache.hasOwnProperty(id)) {
      this._termCache[id] = new HPOTerm(id, name);
    }

    $super(id, name, nodeID);
    if (this._canMoveCancersToSharedBox() && this._placeItem(id)) {
      this._applyVisibility();
    }
  },

  /**
     * Updates the displayed phenotype name for the given phenotype
     *
     * @method _updateTermName
     * @param {Number} id The identifier of the phenotype to update
     * @private
     */
  _updateTermName: function(id) {
    //console.log("updating phenotype display for " + id + ", name = " + this.getTerm(id).getName());
    var item = this._getListElementForObjectWithID(id);
    var name = item && item.down('.disorder-name');
    if (name) {
      name.update(this.getTerm(id).getName());
    }
    if (this._canMoveCancersToSharedBox() && this._placeItem(id)) {
      this._applyVisibility();
    }
    if (window.editor && editor.getView && editor.getView().updateAllLabels) { editor.getView().updateAllLabels(); }
  }
});

export default HPOLegend;
