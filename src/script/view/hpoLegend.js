import { t as ui } from 'pedigree/i18n';
import HPOTerm from 'pedigree/hpoTerm';
import Legend from 'pedigree/view/legend';
import { createHpoLink } from 'pedigree/view/ontologyLink';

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
    $super(ui('legend.phenotypes'));
    // phenotypes have no colour on the chart: the list is left out of exported legends
    this._legendBox.writeAttribute('data-opx-export', 'omit');

    this.resetTerms();
  },

  resetTerms: function() {
    this._termCache = {};
  },

  _getPrefix: function(id) {
    return 'phenotype';
  },

  _nodeHasObject: function(node, id) {
    return !!(node && node.getHPO && node.getHPO().indexOf(id) !== -1);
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
      var cache = this._termCache;
      var whenNameIsLoaded = function() {
        if (cache === this._termCache) this._updateTermName(hpoID);
      };
      this._termCache[hpoID] = new HPOTerm(hpoID, null, whenNameIsLoaded.bind(this));
    }
    return this._termCache[hpoID];
  },

  /** Cache the public label supplied with an annotation, without another lookup. */
  rememberTerm: function(id, label) {
    id = HPOTerm.sanitizeID(id);
    if (!this._termCache.hasOwnProperty(id)) {
      this._termCache[id] = new HPOTerm(id, label);
    } else if (this._termCache[id].getName() === 'loading...') {
      this._termCache[id]._name = label;
      this._updateTermName(id);
    }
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
  },

  _generateElement: function($super, id, name) {
    var item = $super(id, '');
    var label = item.down('.disorder-name');
    if (!label) return item;
    var link = createHpoLink(id, name);
    if (link) {
      link.classList.add('disorder-name');
      item.replaceChild(link, label);
    } else {
      label.textContent = name;
    }
    return item;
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
      name.textContent = this.getTerm(id).getName();
    }
    if (window.editor && editor.getView && editor.getView().updateAllLabels) { editor.getView().updateAllLabels(); }
  }
});

export default HPOLegend;
