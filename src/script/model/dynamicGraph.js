import { arrayContains, arrayIndexOf, clone2DArray, cloneObject, removeFirstOccurrenceByValue, toObjectWithTrue, Timer } from 'pedigree/model/helpers';
import BaseGraph from 'pedigree/model/baseGraph';
import PositionedGraph from 'pedigree/model/positionedGraph';
import PedigreeImport from 'pedigree/model/import';
import Ordering from 'pedigree/model/ordering';
import { Queue } from 'pedigree/model/queues';
import { XCoord } from 'pedigree/model/xcoordclass';

// DynamicPositionedGraph adds support for online modifications and provides a convenient API for UI implementations

var DynamicPositionedGraph = function( drawGraph ) {
  this.DG = drawGraph;
  this._focusMode = (drawGraph && drawGraph.getFocusMode) ? drawGraph.getFocusMode() : null;

  this._heuristics = new Heuristics( drawGraph );  // heuristics & helper methods separated into a separate class

  this._heuristics.improvePositioning();

  this._onlyProbandGraph = [ { name :'proband' } ];
};

DynamicPositionedGraph.makeEmpty = function (layoutRelativePersonWidth, layoutRelativeOtherWidth) {
  var baseG       = new BaseGraph(layoutRelativePersonWidth, layoutRelativeOtherWidth);
  var positionedG = new PositionedGraph(baseG);
  return new DynamicPositionedGraph(positionedG);
};

DynamicPositionedGraph.prototype = {

  isValidID: function( id ) {
    if (id < 0 || id > this.DG.GG.getMaxRealVertexId()) {
      return false;
    }
    if (!this.DG.GG.isPerson(id) && !this.DG.GG.isRelationship(id)) {
      return false;
    }
    return true;
  },

  getMaxNodeId: function() {
    return this.DG.GG.getMaxRealVertexId();
  },

  isPersonGroup: function( id ) {
    return this.getProperties(id).hasOwnProperty('numPersons');
  },

  isPerson: function( id ) {
    return this.DG.GG.isPerson(id);
  },

  isRelationship: function( id ) {
    return this.DG.GG.isRelationship(id);
  },

  isPlaceholder: function( id ) {
    if (!this.isPerson(id)) {
      return false;
    }
    var props = this.getProperties(id);
    return !!(props && (props.isPlaceholder || props.isVirtualDummyChild));
  },

  isVirtualParent: function( id ) {
    if (!this.isPerson(id)) {
      return false;
    }
    var props = this.getProperties(id);
    return !!(props && props.isVirtualParent);
  },

  isVirtualDummyChild: function( id ) {
    if (!this.isPerson(id)) {
      return false;
    }
    var props = this.getProperties(id);
    return !!(props && (props.isVirtualDummyChild || props.isPlaceholder));
  },

  isParentlessRelationship: function( v ) {
    if (!this.isRelationship(v)) {
      return false;
    }
    var parents = this.DG.GG.getParents(v);
    if (parents.length === 0) return true;
    for (var i = 0; i < parents.length; i++) {
      if (!this.isVirtualParent(parents[i])) {
        return false;
      }
    }
    return true;
  },

  hasRealChildren: function( v ) {
    if (!this.isRelationship(v)) return false;
    var children = this.getRelationshipChildrenSortedByOrder(v);
    for (var i = 0; i < children.length; i++) {
      if (!this.isPlaceholder(children[i])) {
        return true;
      }
    }
    return false;
  },

  isAdopted: function( id ) {
    if (!this.isPerson(id)) {
      throw 'Assertion failed: isAdopted() is applied to a non-person';
    }
    return this.DG.GG.isAdopted(id);
  },

  getGeneration: function( id ) {
    var minRank = Math.min.apply(null, this.DG.ranks);
    return (this.DG.ranks[id] - minRank)/2 + 1;
  },

  getOrderWithinGeneration: function( id ) {
    if (!this.isPerson(id)) {
      throw 'Assertion failed: getOrderWithinGeneration() is applied to a non-person';
    }

    var order = 0;
    var rank  = this.DG.ranks[id];
    for (var i = 0; i < this.DG.order.order[rank].length; i++) {
      var next = this.DG.order.order[rank][i];
      if (this.DG.GG.isPerson(next)) {
        order++;
      }
      if (next == id) {
        break;
      }
    }
    return order;
  },

  // returns null if person has no twins
  getTwinGroupId: function( id ) {
    return this.DG.GG.getTwinGroupId(id);
  },

  // returns and array of twins, sorted by order left to right. Always contains at least "id" itself
  getAllTwinsSortedByOrder: function( id ) {
    var twins = this.DG.GG.getAllTwinsOf(id);
    var vOrder = this.DG.order.vOrder;
    var byOrder = function(a,b){
      return vOrder[a] - vOrder[b]; 
    };
    twins.sort( byOrder );
    return twins;
  },

  isChildless: function( id ) {
    if (!this.getProperties(id).hasOwnProperty('childlessStatus')) {
      return false;
    }
    var res =  (this.getProperties(id)['childlessStatus'] !== null);
    return res;
  },

  isConsangrRelationship: function( id ) {
    if (!this.isRelationship(id)) {
      throw 'Assertion failed: isConsangrRelationship() is applied to a non-relationship';
    }

    return this.DG.consangr.hasOwnProperty(id);
  },

  getProperties: function( id ) {
    return this.DG.GG.properties[id];
  },

  /** True for a node of a hidden (collapsed or out-of-focus) branch, see PositionedGraph.getHiddenNodes() */
  isHiddenBranch: function( id ) {
    return !!this.DG.getHiddenNodes()[id];
  },

  /**
   * Number of people that are (or would be) hidden by collapsing this person, using geodesic
   * (shortest-path) propagation from the branch root so consanguinity loops do not prevent
   * collapsing branches. 0 for the root and for people with nobody "behind" them.
   */
  getBranchSize: function( id ) {
    id = parseInt(id, 10);
    if (!this.DG._isRealPerson(id)) {
      return 0;
    }
    var focus = (this._focusMode && this.DG._isRealPerson(this._focusMode.personId)) ? this._focusMode : null;
    var root = focus ? focus.personId : this.DG.getBranchRoot();
    if (id === root) {
      return 0;
    }
    var props = this.DG.GG.properties[id] || {};
    if (!props.collapsed && this.isHiddenBranch(id)) {
      return 0;
    }
    var withCol = this.DG.computeHiddenNodes({ personId: id, collapsed: true });
    var withoutCol = this.DG.computeHiddenNodes({ personId: id, collapsed: false });
    return Math.max(0, withCol.hiddenPersonCount - withoutCol.hiddenPersonCount);
  },

  /**
   * Focus Mode: restricts the visible chart to people within `maxDegree` 1-step relationships
   * around `personId` (regardless of consanguinity loops).
   */
  setFocusMode: function( personId, maxDegree ) {
    personId = parseInt(personId, 10);
    if (!this.DG._isRealPerson(personId)) {
      return false;
    }
    var deg = Math.max(1, parseInt(maxDegree, 10) || 2);
    this._focusMode = { personId: personId, maxDegree: deg };
    this.DG.setFocusMode(this._focusMode);
    return true;
  },

  clearFocusMode: function() {
    if (!this._focusMode && !this.DG.getFocusMode()) {
      return false;
    }
    this._focusMode = null;
    this.DG.setFocusMode(null);
    return true;
  },

  getFocusMode: function() {
    if (!this._focusMode || !this.DG._isRealPerson(this._focusMode.personId)) {
      return null;
    }
    return { personId: this._focusMode.personId, maxDegree: this._focusMode.maxDegree };
  },

  isFocusMode: function() {
    return this.getFocusMode() !== null;
  },

  getFocusHiddenCount: function() {
    return this.DG.getFocusHiddenCount();
  },

  getPersonStepDistance: function( fromId, toId ) {
    fromId = parseInt(fromId, 10);
    toId = parseInt(toId, 10);
    var adj = this.DG._buildPersonStepAdj();
    if (!adj[fromId] || !adj[toId]) {
      return null;
    }
    var bfs = this.DG._bfsPersonDistances(adj, fromId, null);
    return bfs.dist.hasOwnProperty(toId) ? bfs.dist[toId] : null;
  },

  getRealPersonCount: function() {
    var count = 0;
    var size = this.DG.GG.getNumVertices();
    for (var v = 0; v < size; v++) {
      if (this.DG._isRealPerson(v)) {
        count++;
      }
    }
    return count;
  },

  setProperties: function( id, newSetOfProperties ) {
    var oldProps = this.DG.GG.properties[id] || {};
    if (!!oldProps.collapsed != !!(newSetOfProperties && newSetOfProperties.collapsed) ||
        !!oldProps.consultand != !!(newSetOfProperties && newSetOfProperties.consultand) ||
        !!oldProps.probandFlag != !!(newSetOfProperties && newSetOfProperties.probandFlag) ||
        JSON.stringify(oldProps.artLinks || null) !== JSON.stringify((newSetOfProperties && newSetOfProperties.artLinks) || null)) {
      this.DG.invalidateHiddenNodes();
    }
    var hadArt = !!(oldProps.artLink || oldProps.artRole);
    this.DG.GG.properties[id] = newSetOfProperties;
    // the drawn node was edited: it no longer matches the data it was first drawn from
    if (typeof editor !== 'undefined' && editor && editor.getView && editor.getView() && editor.getView().noteNodeEdited) {
      editor.getView().noteNodeEdited(id);
    }
    var hasArt = !!(newSetOfProperties && (newSetOfProperties.artLink || newSetOfProperties.artRole));
    if (hadArt !== hasArt && this._heuristics) {
      this._heuristics.improvePositioning(this.DG.ranks.slice(0), this.DG.rankY.slice(0));
    }
  },

  // returns the ID of the proband: the person flagged with 'probandFlag', or node 0 by default
  getProbandId: function() {
    var maxId = this.DG.GG.getMaxRealVertexId();
    for (var i = 0; i <= maxId; i++) {
      if (this.DG.GG.isPerson(i) && this.DG.GG.properties[i] && this.DG.GG.properties[i].probandFlag === true) {
        return i;
      }
    }
    return 0;
  },

  /**
   * Makes the saved data name exactly one proband: getProbandId() (the person marked as proband,
   * or the first person). Any other mark is removed, and the first person is marked "not the
   * proband" when someone else is. Without this, data with two marks (e.g. the first person had
   * lost its "not the proband" mark) showed two probands, and the previous one came back when the
   * file or draft was opened again.
   *
   * @return {Number} the proband's id
   */
  normalizeProband: function() {
    var GG = this.DG.GG;
    var proband = this.getProbandId();
    for (var i = 0; i <= GG.getMaxRealVertexId(); i++) {
      var props = GG.isPerson(i) ? GG.properties[i] : null;
      if (!props) {
        continue;
      }
      if (i == proband) {
        if (i == 0) {
          delete props.probandFlag;
        } else {
          props.probandFlag = true;
        }
      } else if (i == 0) {
        props.probandFlag = false;
      } else {
        delete props.probandFlag;
      }
    }
    return proband;
  },

  // returns false if this gender is incompatible with this pedigree; true otherwise
  setProbandData: function( firstName, lastName, gender ) {
    var probandId = this.getProbandId();
    var fullName = ((firstName || '') + ' ' + (lastName || '')).trim();
    this.DG.GG.properties[probandId].name = fullName;
    this.DG.GG.properties[probandId].fName = fullName || firstName;
    this.DG.GG.properties[probandId].lName = lastName;

    var setGender = gender;
    var possibleGenders = this.getPossibleGenders(probandId);
    if (!possibleGenders.hasOwnProperty(gender) || !possibleGenders[gender]) {
      setGender = 'U';
    }
    this.DG.GG.properties[probandId].gender = setGender;

    return (gender == setGender);
  },

  isSingleParentRelationship: function( v ) {
    if (!this.isRelationship(v)) {
      return false;
    }
    var parents = this.DG.GG.getParents(v);
    return (parents.length === 1 && !this.isVirtualParent(parents[0]));
  },

  getSingleParentRelationships: function( personId ) {
    if (!this.isPerson(personId)) {
      return [];
    }
    var allRels = this.DG.GG.getAllRelationships(personId);
    var singleRels = [];
    for (var i = 0; i < allRels.length; i++) {
      var rel = allRels[i];
      if (this.isSingleParentRelationship(rel)) {
        singleRels.push(rel);
      }
    }
    return singleRels;
  },

  getSingleParentChildren: function( personId ) {
    var singleRels = this.getSingleParentRelationships(personId);
    var childrenList = [];
    for (var i = 0; i < singleRels.length; i++) {
      var rel = singleRels[i];
      var chhub = this.DG.GG.getRelationshipChildhub(rel);
      if (chhub !== undefined) {
        var children = this.DG.GG.getOutEdges(chhub);
        for (var c = 0; c < children.length; c++) {
          var childId = children[c];
          if (!this.isVirtualDummyChild(childId) && !this.isPlaceholder(childId)) {
            if (childrenList.indexOf(childId) === -1) {
              childrenList.push(childId);
            }
          }
        }
      }
    }
    return childrenList;
  },

  getPosition: function( v ) {
    // returns coordinates of node v
    var x = this.DG.positions[v];

    // Force perfectly straight vertical line for single-parent families
    if (this.DG.GG.isRelationship(v)) {
      var parents = this.DG.GG.getParents(v);
      if (parents.length === 1) {
        x = this.DG.positions[parents[0]];
      }
    } else if (this.DG.GG.isChildhub(v)) {
      var rels = this.DG.GG.getInEdges(v);
      if (rels.length === 1 && this.DG.GG.isRelationship(rels[0])) {
        var parents = this.DG.GG.getParents(rels[0]);
        if (parents.length === 1) {
          x = this.DG.positions[parents[0]];
        }
      }
    }

    var rank = this.DG.ranks[v];

    var vertLevel = this.DG.GG.isChildhub(v) ? this.DG.vertLevel.childEdgeLevel[v] : 1;

    var y = this.DG.computeNodeY(rank, vertLevel);

    if (this.DG.GG.isVirtual(v)) {
      var relId    = this.DG.GG.downTheChainUntilNonVirtual(v);
      var personId = this.DG.GG.upTheChainUntilNonVirtual(v);

      var rankPerson = this.DG.ranks[personId];
      if (rank == rankPerson) {
        var level = this.DG.vertLevel.outEdgeVerticalLevel[personId][relId].verticalLevel;
        y = this.DG.computeRelLineY(rank, 0, level).relLineY;
      }

      var rankRelationship = this.DG.ranks[relId];
      if (rank == rankRelationship) {
        y = this.getPosition(relId).y;
      }
    } else
    if (this.isRelationship(v)) {
      var partners = this.DG.GG.getParents(v);
      var level1   = this.DG.vertLevel.outEdgeVerticalLevel[partners[0]].hasOwnProperty(v) ? this.DG.vertLevel.outEdgeVerticalLevel[partners[0]][v].verticalLevel : 0;
      var level2   = (partners.length > 1 && this.DG.vertLevel.outEdgeVerticalLevel[partners[1]]) ?
        (this.DG.vertLevel.outEdgeVerticalLevel[partners[1]].hasOwnProperty(v) ? this.DG.vertLevel.outEdgeVerticalLevel[partners[1]][v].verticalLevel : 0) : level1;
      var level    = Math.min(level1, level2);
      var attach1  = this.DG.vertLevel.outEdgeVerticalLevel[partners[0]].hasOwnProperty(v) ? this.DG.vertLevel.outEdgeVerticalLevel[partners[0]][v].attachlevel : 0;
      var attach2  = (partners.length > 1 && this.DG.vertLevel.outEdgeVerticalLevel[partners[1]]) ?
        (this.DG.vertLevel.outEdgeVerticalLevel[partners[1]].hasOwnProperty(v) ? this.DG.vertLevel.outEdgeVerticalLevel[partners[1]][v].attachlevel : 0) : attach1;
      var attach   = Math.min(attach1, attach2);
      y = this.DG.computeRelLineY(rank, attach, level).relLineY;
      // a single parent has no partner line: the line of descent starts at the parent itself
      // (layout levels, e.g. when the parent is a twin, would otherwise lift it above the person)
      if (partners.length === 1 && this.DG.ranks[partners[0]] == rank) {
        y = this.getPosition(partners[0]).y;
      }
    }

    return {'x': x, 'y': y};
  },

  getRelationshipChildhubPosition: function( v ) {
    if (!this.isRelationship(v)) {
      throw 'Assertion failed: getRelationshipChildhubPosition() is applied to a non-relationship';
    }

    var childhubId = this.DG.GG.getRelationshipChildhub(v);

    return this.getPosition(childhubId);
  },

  getRelationshipLineInfo: function( relationship, person ) {
    if (!this.isRelationship(relationship)) {
      throw 'Assertion failed: getRelationshipToPersonLinePosition() is applied to a non-relationship';
    }
    if (!this.isPerson(person)) {
      throw 'Assertion failed: getRelationshipToPersonLinePosition() is applied to a non-person';
    }

    var info = this.DG.vertLevel.outEdgeVerticalLevel[person].hasOwnProperty(relationship) ?
      this.DG.vertLevel.outEdgeVerticalLevel[person][relationship] :
      { attachlevel: 0, verticalLevel: 0, numAttachLevels: 1 };


    var verticalRelInfo = this.DG.computeRelLineY(this.DG.ranks[person], info.attachlevel, info.verticalLevel);

    var result = {'attachmentPort': info.attachlevel,
      'attachY':        verticalRelInfo.attachY,
      'verticalLevel':  info.verticalLevel,
      'verticalY':      verticalRelInfo.relLineY,
      'numAttachPorts': info.numAttachLevels };

    return result;
  },

  // returns all the children sorted by their order in the graph (left to right)
  getRelationshipChildrenSortedByOrder: function( v ) {
    if (!this.isRelationship(v)) {
      throw 'Assertion failed: getRelationshipChildren() is applied to a non-relationship';
    }

    var childhubId = this.DG.GG.getRelationshipChildhub(v);

    var children = this.DG.GG.getOutEdges(childhubId);

    var vOrder = this.DG.order.vOrder;
    var byOrder = function(a,b){
      return vOrder[a] - vOrder[b]; 
    };
    children.sort( byOrder );

    return children;
  },

  getAllChildren: function( v ) {
    if (!this.isPerson(v) && !this.isRelationship(v)) {
      throw 'Assertion failed: getAllChildren() is applied to a non-person non-relationship node';
    }

    var rels = this.isRelationship(v) ? [v] : this.DG.GG.getAllRelationships(v);

    var allChildren = [];
    for (var i = 0; i < rels.length; i++) {
      var chhub    = this.DG.GG.getOutEdges(rels[i])[0];
      var children = this.DG.GG.getOutEdges(chhub);

      allChildren = allChildren.concat(children);
    }
    return allChildren;
  },

  isChildOfProband: function( v ) {
    var parents = this.DG.GG.getParents(v);
    if (arrayContains(parents, this.getProbandId())) {
      return true;
    }
    return false;
  },

  isPartnershipRelatedToProband: function( v ) {
    var probandId = this.getProbandId();
    var parents = this.DG.GG.getParents(v);
    if (arrayContains(parents, probandId)) {
      return true;
    }
    if (v == this.DG.GG.getProducingRelationship(probandId)) {
      return true;
    }
    return false;
  },

  // returns true iff node v is either a sibling, a child or a parent of proband node
  isRelatedToProband: function( v ) {
    var probandRelatedRels = this.getAllRelatedRelationships(this.getProbandId());
    for (var i = 0; i < probandRelatedRels.length; i++) {
      var rel = probandRelatedRels[i];

      var parents = this.DG.GG.getParents(rel);
      if (arrayContains(parents, v)) {
        return true;
      }

      var children = this.getAllChildren(rel);
      if (arrayContains(children, v)) {
        return true;
      }
    }
    return false;
  },

  // returns all relationships of node v and its parent relationship, if any
  getAllRelatedRelationships: function( v ) {
    var allRels = this.DG.GG.getAllRelationships(v);
    var parentRel = this.DG.GG.getProducingRelationship(v);
    if (parentRel != null) {
      allRels.push(parentRel);
    }
    return allRels;
  },

  hasNonPlaceholderNonAdoptedChildren: function( v ) {
    if (this.isRelationship(v)) {
      var children = this.getRelationshipChildrenSortedByOrder(v);

      for (var i = 0; i < children.length; i++) {
        var child = children[i];
        if (!this.isPlaceholder(child) && !this.isAdopted(child)) {
          return true;
        }
      }
    } else if (this.isPerson(v)) {
      //var children = ...
      //TODO
    }

    return false;
  },

  getParentRelationship: function( v ) {
    if (!this.isPerson(v)) {
      throw 'Assertion failed: getParentRelationship() is applied to a non-person';
    }

    return this.DG.GG.getProducingRelationship(v);
  },

  hasToBeAdopted: function( v ) {
    if (!this.isPerson(v)) {
      throw 'Assertion failed: hasToBeAdopted() is applied to a non-person';
    }

    var parentRel = this.getParentRelationship(v);
    if (parentRel !== null && this.isChildless(parentRel)) {
      return true;
    }
    return false;
  },

  hasRelationships: function( v ) {
    if (!this.isPerson(v)) {
      throw 'Assertion failed: hasRelationships() is applied to a non-person';
    }

    return (this.DG.GG.v[v].length > 0); // if it had relationships it must have been alive at some point
  },

  getPossibleGenders: function( v ) {
    // any sex is allowed: partners may be of the same sex
    return {'M': true, 'F': true, 'U': true};
  },

  getPossibleChildrenOf: function( v ) {
    // all person nodes which are not ancestors of v and which do not already have parents
    var result = [];
    for (var i = 0; i <= this.DG.GG.getMaxRealVertexId(); i++) {
      if (!this.isPerson(i)) {
        continue;
      }
      if (this.DG.GG.inedges[i].length != 0) {
        continue;
      }
      if (this.DG.ancestors[v].hasOwnProperty(i)) {
        continue;
      }
      result.push(i);
    }
    return result;
  },

  getPossibleSiblingsOf: function( v ) {
    // all person nodes which are not ancestors and not descendants
    // if v has parents only nodes without parents are returned
    var hasParents = (this.getParentRelationship(v) !== null);
    var result = [];
    for (var i = 0; i <= this.DG.GG.getMaxRealVertexId(); i++) {
      if (!this.isPerson(i)) {
        continue;
      }
      if (this.DG.ancestors[v].hasOwnProperty(i)) {
        continue;
      }
      if (this.DG.ancestors[i].hasOwnProperty(v)) {
        continue;
      }
      if (hasParents && this.DG.GG.inedges[i].length != 0) {
        continue;
      }
      result.push(i);
    }
    return result;
  },

  getPossibleParentsOf: function( v ) {
    // all person nodes which are not descendants of source node
    var result = [];
    for (var i = 0; i <= this.DG.GG.getMaxRealVertexId(); i++) {
      if (!this.isRelationship(i) && !this.isPerson(i)) {
        continue;
      }
      if (this.DG.ancestors[i].hasOwnProperty(v)) {
        continue;
      }
      result.push(i);
    }
    return result;
  },

  getPossiblePartnersOf: function( v ) {
    // returns all person nodes who are not already partners (partners may be of the same sex)
    var validGendersSet = ['M','F','U'];

    var result = this._getAllPersonsOfGenders(validGendersSet);

    var partners = this.DG.GG.getAllPartners(v);
    partners.push(v);
    for (var i = 0; i < partners.length; i++) {
      removeFirstOccurrenceByValue( result, partners[i] );
    }

    return result;
  },

  getOppositeGender: function( v ) {
    if (!this.isPerson(v)) {
      throw 'Assertion failed: getOppositeGender() is applied to a non-person';
    }

    return this.DG.GG.getOppositeGender(v);
  },

  getGender: function( v ) {
    if (!this.isPerson(v)) {
      throw 'Assertion failed: getGender() is applied to a non-person';
    }

    return this.DG.GG.getGender(v);
  },

  getDisconnectedSetIfNodeRemoved: function( v ) {
    v = parseInt(v, 10);
    var removedList = {};
    removedList[v] = true;

    if (this.isPerson(v)) {
      // removing a child
      if (this.DG.GG.getInEdges(v).length != 0) {
        var chhub = this.DG.GG.getInEdges(v)[0];
        var parentRel = this.DG.GG.getInEdges(chhub)[0];
        var parents = this.DG.GG.getInEdges(parentRel);
        var realParents = [];
        for (var p = 0; p < parents.length; p++) {
          if (!this.isVirtualParent(parents[p]) && !removedList.hasOwnProperty(parents[p])) {
            realParents.push(parents[p]);
          }
        }
        var children = this.DG.GG.getOutEdges(chhub);
        var remainingRealChildren = [];
        for (var c = 0; c < children.length; c++) {
          if (!removedList.hasOwnProperty(children[c]) && !this.isVirtualDummyChild(children[c])) {
            remainingRealChildren.push(children[c]);
          }
        }

        if (realParents.length >= 2) {
          // Keep couple relationship
        } else if (realParents.length == 1 && remainingRealChildren.length > 0) {
          // Keep rel (single-parent relationship)
        } else if (realParents.length == 0 && remainingRealChildren.length > 1) {
          // Keep rel (parentless sibling hub)
        } else {
          removedList[parentRel] = true;
        }
      }

      // removing a parent: do not remove relationship if another parent exists with children,
      // or if multiple children remain (converting to parentless sibling hub)
      var allRels = this.DG.GG.getAllRelationships(v);
      for (var i = 0; i < allRels.length; i++) {
        var rel = allRels[i];
        var parents = this.DG.GG.getInEdges(rel);
        var otherRealParents = [];
        for (var p = 0; p < parents.length; p++) {
          if (parents[p] != v && !removedList.hasOwnProperty(parents[p]) && !this.isVirtualParent(parents[p])) {
            otherRealParents.push(parents[p]);
          }
        }
        var chhub = this.DG.GG.getOutEdges(rel)[0];
        var children = this.DG.GG.getOutEdges(chhub);
        var remainingRealChildren = [];
        for (var c = 0; c < children.length; c++) {
          if (!removedList.hasOwnProperty(children[c]) && !this.isVirtualDummyChild(children[c])) {
            remainingRealChildren.push(children[c]);
          }
        }

        if (otherRealParents.length > 0 && remainingRealChildren.length > 0) {
          // Keep rel (single-parent relationship)
        } else if (otherRealParents.length == 0 && remainingRealChildren.length > 1) {
          // Keep rel (parentless sibling hub)
        } else {
          removedList[rel] = true;
        }
      }
    }

    // remove all childhubs of all relationships that need to be removed
    for (var node in removedList) {
      if (removedList.hasOwnProperty(node) && this.isRelationship(node)) {
        var chhubId = this.DG.GG.getOutEdges(node)[0];
        if (chhubId !== undefined) {
          removedList[chhubId] = true;
        }
        var relParents = this.DG.GG.getInEdges(node);
        for (var p = 0; p < relParents.length; p++) {
          if (this.isVirtualParent(relParents[p])) {
            removedList[relParents[p]] = true;
          }
        }
      }
    }

    // go through all the edges in the tree starting from proband and disregarding any edges going to or from v
    var connected = {};

    var queue = new Queue();
    queue.push( 0 );

    while ( queue.size() > 0 ) {
      var next = parseInt(queue.pop());

      if (connected.hasOwnProperty(next)) {
        continue;
      }
      connected[next] = true;

      var outEdges = this.DG.GG.getOutEdges(next);
      for (var i = 0; i < outEdges.length; i++) {
        if (!removedList.hasOwnProperty(outEdges[i])) {
          queue.push(outEdges[i]);
        }
      }
      var inEdges = this.DG.GG.getInEdges(next);
      for (var i = 0; i < inEdges.length; i++) {
        if (!removedList.hasOwnProperty(inEdges[i])) {
          queue.push(inEdges[i]);
        }
      }
    }

    var affected = [];
    for (var i = 0; i < this.DG.GG.getNumVertices(); i++) {
      if (this.isPerson(i) || this.isRelationship(i)) {
        if (!connected.hasOwnProperty(i)) {
          affected.push(i);
        }
      }
    }

    return affected;
  },

  _debugPrintAll: function( headerMessage ) {
  },

  updateAncestors: function()   // sometimes have to do this after the "adopted" property change
  {
    var ancestors = this.DG.findAllAncestors();
    this.DG.ancestors = ancestors.ancestors;
    this.DG.consangr  = ancestors.consangr;

    // after consang has changes a random set or relationships may become/no longer be a consangr. relationship
    var movedNodes = [];
    for (var i = 0; i <= this.DG.GG.getMaxRealVertexId(); i++) {
      if (!this.isRelationship(i)) {
        continue;
      }
      movedNodes.push(i);
    }

    return { 'moved': movedNodes };
  },

  addNewChild: function( childhubId, properties, numTwins ) {
    this._debugPrintAll('before');
    var timer = new Timer();

    if (!this.DG.GG.isChildhub(childhubId)) {
      if (this.DG.GG.isRelationship(childhubId)) {
        childhubId = this.DG.GG.getRelationshipChildhub(childhubId);
      } else {
        throw 'Assertion failed: adding children to a non-childhub node';
      }
    }

    var positionsBefore  = this.DG.positions.slice(0);
    var ranksBefore      = this.DG.ranks.slice(0);
    var vertLevelsBefore = this.DG.vertLevel.copy();
    var rankYBefore      = this.DG.rankY.slice(0);
    var consangrBefore   = this.DG.consangr ? Object.assign({}, this.DG.consangr) : {};
    var numNodesBefore   = this.DG.GG.getMaxRealVertexId();

    if (!properties) {
      properties = {};
    }
    if (!numTwins) {
      numTwins = 1;
    }

    var currentChildren = this.DG.GG.getOutEdges(childhubId);
    var dummyChildId = null;
    for (var k = 0; k < currentChildren.length; k++) {
      if (this.isVirtualDummyChild(currentChildren[k])) {
        dummyChildId = currentChildren[k];
        break;
      }
    }

    var newNodeId;
    if (dummyChildId !== null) {
      newNodeId = dummyChildId;
      var cleanProps = cloneObject(properties);
      delete cleanProps.isVirtualDummyChild;
      delete cleanProps.isPlaceholder;
      this.DG.GG.properties[newNodeId] = cleanProps;
      if (cleanProps.numPersons > 0) {
        this.DG.GG.type[newNodeId] = BaseGraph.TYPE.PERSONGROUP;
      } else {
        this.DG.GG.type[newNodeId] = BaseGraph.TYPE.PERSON;
      }
    } else {
      var insertRank = this.DG.ranks[childhubId] + 1;
      var insertOrder = this._findBestInsertPosition( insertRank, childhubId );
      newNodeId = this._insertVertex(BaseGraph.TYPE.PERSON, properties, 1.0, childhubId, null, insertRank, insertOrder);
    }

    var newNodes = [newNodeId];
    for (var i = 0; i < numTwins - 1; i++ ) {
      var changeSet = this.addTwin( newNodeId, properties );
      newNodes.push(changeSet['new'][0]);
    }

    // validate: by now the graph should satisfy all assumptions
    this.DG.GG.validate();

    // fix common layout mistakes (e.g. relationship not right above the only child)
    // and update vertical positioning of all edges
    this._heuristics.improvePositioning(ranksBefore, rankYBefore);

    // update ancestors
    this.updateAncestors();

    timer.printSinceLast('=== AddChild runtime: ');
    this._debugPrintAll('after');

    var movedNodes = this._findMovedNodes( numNodesBefore, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore, consangrBefore );
    var relationshipId = this.DG.GG.getInEdges(childhubId)[0];
    if (!arrayContains(movedNodes,relationshipId)) {
      movedNodes.push(relationshipId);
    }
    var animateNodes = this.DG.GG.getInEdges(relationshipId);  // animate parents if they move. if not, nothing will be done with them
    return {'new': newNodes, 'moved': movedNodes, 'animate': animateNodes};
  },

  addNewParents: function( personId ) {
    this._debugPrintAll('before');
    var timer = new Timer();

    if (!this.DG.GG.isPerson(personId)) {
      throw 'Assertion failed: adding parents to a non-person node';
    }

    var parentRel = this.getParentRelationship(personId);
    var isParentlessHub = (parentRel !== null && this.isParentlessRelationship(parentRel));
    var isSingleParent = (parentRel !== null && this.isSingleParentRelationship(parentRel));

    if (this.DG.GG.getInEdges(personId).length > 0 && !isParentlessHub && !isSingleParent) {
      throw 'Assertion failed: adding parents to a person with parents';
    }

    var positionsBefore  = this.DG.positions.slice(0);
    var ranksBefore      = this.DG.ranks.slice(0);
    var vertLevelsBefore = this.DG.vertLevel.copy();
    var rankYBefore      = this.DG.rankY.slice(0);
    var consangrBefore   = this.DG.consangr ? Object.assign({}, this.DG.consangr) : {};
    var numNodesBefore   = this.DG.GG.getMaxRealVertexId();

    if (isParentlessHub) {
      var parents = this.DG.GG.getInEdges(parentRel);
      var virtualParentId = null;
      for (var p = 0; p < parents.length; p++) {
        if (this.isVirtualParent(parents[p])) {
          virtualParentId = parents[p];
          break;
        }
      }

      var insertParentsRank = this.DG.ranks[parentRel];

      var newNodes;
      if (virtualParentId !== null) {
        var pOrder = this.DG.order.vOrder[virtualParentId];
        var relOrder = this.DG.order.vOrder[parentRel];
        var newMotherOrder = (pOrder < relOrder) ? (relOrder + 1) : relOrder;
        this.DG.GG.properties[virtualParentId] = { 'gender': 'M' };
        var newMotherId = this._insertVertex(BaseGraph.TYPE.PERSON, {'gender': 'F'}, 1.0, null, parentRel, insertParentsRank, newMotherOrder);
        newNodes = [virtualParentId, newMotherId];
      } else {
        var relOrder = this.DG.order.vOrder[parentRel];
        var newParent1Id = this._insertVertex(BaseGraph.TYPE.PERSON, {'gender': 'F'}, 1.0, null, parentRel, insertParentsRank, relOrder + 1);
        var newParent2Id = this._insertVertex(BaseGraph.TYPE.PERSON, {'gender': 'M'}, 1.0, null, parentRel, insertParentsRank, relOrder);
        newNodes = [newParent1Id, newParent2Id];
      }

      this.DG.GG.validate();
      this._heuristics.improvePositioning(ranksBefore, rankYBefore);
      this.updateAncestors();

      var movedNodes = this._findMovedNodes( numNodesBefore, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore, consangrBefore );
      if (!arrayContains(movedNodes, parentRel)) {
        movedNodes.push(parentRel);
      }
      return {'new': newNodes, 'moved': movedNodes, 'highlight': newNodes};
    }

    if (isSingleParent) {
      var parents = this.DG.GG.getParents(parentRel);
      var existingParentId = parents[0];
      var partnerGender = this.DG.GG.getOppositeGender(existingParentId);
      var insertParentsRank = this.DG.ranks[parentRel];
      var relOrder = this.DG.order.vOrder[parentRel];
      var pOrder = this.DG.order.vOrder[existingParentId];
      var newParentOrder = (pOrder < relOrder) ? (relOrder + 1) : relOrder;
      var newParentId = this._insertVertex(BaseGraph.TYPE.PERSON, {'gender': partnerGender}, 1.0, null, parentRel, insertParentsRank, newParentOrder);
      var newNodes = [newParentId];

      this.DG.GG.validate();
      this._heuristics.improvePositioning(ranksBefore, rankYBefore);
      this.updateAncestors();

      var movedNodes = this._findMovedNodes( numNodesBefore, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore, consangrBefore );
      if (!arrayContains(movedNodes, parentRel)) {
        movedNodes.push(parentRel);
      }
      return {'new': newNodes, 'moved': movedNodes, 'highlight': newNodes};
    }

    // a few special cases which involve not only insertions but also existing node rearrangements:
    this._heuristics.swapBeforeParentsToBringToSideIfPossible( personId );

    var insertChildhubRank = this.DG.ranks[personId] - 1;

    // find the best order to use for this new vertex: scan all orders on the rank, check number of crossed edges
    var insertChildhubOrder = this._findBestInsertPosition( insertChildhubRank, personId );

    // insert the vertex into the base graph and update ranks, orders & positions
    var newChildhubId = this._insertVertex(BaseGraph.TYPE.CHILDHUB, {}, 1.0, null, personId, insertChildhubRank, insertChildhubOrder);

    var insertParentsRank = this.DG.ranks[newChildhubId] - 1;   // note: rank may have changed since last insertion
    //       (iff childhub was insertion above all at rank 0 - which becomes rank1)

    // find the best order to use for this new vertex: scan all orders on the rank, check number of crossed edges
    var insertParentOrder = this._findBestInsertPosition( insertParentsRank, newChildhubId );

    var newRelationshipId = this._insertVertex(BaseGraph.TYPE.RELATIONSHIP, {}, 1.0, null, newChildhubId, insertParentsRank, insertParentOrder);

    insertParentsRank = this.DG.ranks[newRelationshipId];       // note: rank may have changed since last insertion again
    //       (iff relationship was insertion above all at rank 0 - which becomes rank1)

    var newParent1Id = this._insertVertex(BaseGraph.TYPE.PERSON, {'gender': 'F'}, 1.0, null, newRelationshipId, insertParentsRank, insertParentOrder + 1);
    var newParent2Id = this._insertVertex(BaseGraph.TYPE.PERSON, {'gender': 'M'}, 1.0, null, newRelationshipId, insertParentsRank, insertParentOrder);

    // validate: by now the graph should satisfy all assumptions
    this.DG.GG.validate();

    // fix common layout mistakes (e.g. relationship not right above the only child)
    // and update vertical positioning of all edges
    this._heuristics.improvePositioning(ranksBefore, rankYBefore);

    // update ancestors
    this.updateAncestors();

    timer.printSinceLast('=== NewParents runtime: ');
    this._debugPrintAll('after');

    var animateNodes = this.DG.GG.getAllPartners(personId);
    if (animateNodes.length == 1)  // only animate node partners if there is only one - ow it may get too confusing with a lot of stuff animating around
    {
      animateNodes.push(personId);
    } else {
      animateNodes = [personId];
    }
    var movedNodes = this._findMovedNodes( numNodesBefore, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore, consangrBefore );
    var newNodes   = [newRelationshipId, newParent1Id, newParent2Id];
    return {'new': newNodes, 'moved': movedNodes, 'highlight': [personId], 'animate': animateNodes};
  },

  addNewParentlessSibling: function( personId, childProperties, numTwins ) {
    this._debugPrintAll('before');
    var timer = new Timer();

    if (!this.DG.GG.isPerson(personId)) {
      throw 'Assertion failed: adding sibling to a non-person node';
    }

    var positionsBefore  = this.DG.positions.slice(0);
    var ranksBefore      = this.DG.ranks.slice(0);
    var vertLevelsBefore = this.DG.vertLevel.copy();
    var rankYBefore      = this.DG.rankY.slice(0);
    var consangrBefore   = this.DG.consangr ? Object.assign({}, this.DG.consangr) : {};
    var numNodesBefore   = this.DG.GG.getMaxRealVertexId();

    if (!childProperties) {
      childProperties = {};
    }
    if (!numTwins) {
      numTwins = 1;
    }

    this._heuristics.swapBeforeParentsToBringToSideIfPossible( personId );

    var insertChildhubRank = this.DG.ranks[personId] - 1;
    var insertChildhubOrder = this._findBestInsertPosition( insertChildhubRank, personId );
    var newChildhubId = this._insertVertex(BaseGraph.TYPE.CHILDHUB, {}, 1.0, null, personId, insertChildhubRank, insertChildhubOrder);

    var insertParentsRank = this.DG.ranks[newChildhubId] - 1;
    var insertParentOrder = this._findBestInsertPosition( insertParentsRank, newChildhubId );
    var newRelationshipId = this._insertVertex(BaseGraph.TYPE.RELATIONSHIP, {}, 1.0, null, newChildhubId, insertParentsRank, insertParentOrder);

    insertParentsRank = this.DG.ranks[newRelationshipId];
    var virtualParentProps = { 'gender': 'U', 'comments': '', 'isVirtualParent': true };
    var virtualParentId = this._insertVertex(BaseGraph.TYPE.PERSON, virtualParentProps, 1.0, null, newRelationshipId, insertParentsRank, insertParentOrder);

    var insertSiblingRank = this.DG.ranks[personId];
    var insertSiblingOrder = this._findBestInsertPosition( insertSiblingRank, newChildhubId );
    var newSiblingId = this._insertVertex(BaseGraph.TYPE.PERSON, childProperties, 1.0, newChildhubId, null, insertSiblingRank, insertSiblingOrder);

    var newNodes = [newRelationshipId, virtualParentId, newSiblingId];
    for (var i = 0; i < numTwins - 1; i++ ) {
      var changeSet = this.addTwin( newSiblingId, childProperties );
      newNodes.push(changeSet['new'][0]);
    }

    this.DG.GG.validate();
    this._heuristics.improvePositioning(ranksBefore, rankYBefore);
    this.updateAncestors();

    timer.printSinceLast('=== NewParentlessSibling runtime: ');
    this._debugPrintAll('after');

    var movedNodes = this._findMovedNodes( numNodesBefore, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore, consangrBefore );
    return {'new': newNodes, 'moved': movedNodes, 'highlight': [newSiblingId]};
  },

  assignParentlessSiblings: function( sibling1, sibling2 ) {
    var positionsBefore  = this.DG.positions.slice(0);
    var ranksBefore      = this.DG.ranks.slice(0);
    var vertLevelsBefore = this.DG.vertLevel.copy();
    var rankYBefore      = this.DG.rankY.slice(0);
    var consangrBefore   = this.DG.consangr ? Object.assign({}, this.DG.consangr) : {};
    var numNodesBefore   = this.DG.GG.getMaxRealVertexId();

    var insertChildhubRank = this.DG.ranks[sibling1] - 1;
    var insertChildhubOrder = this._findBestInsertPosition( insertChildhubRank, sibling1 );
    var newChildhubId = this._insertVertex(BaseGraph.TYPE.CHILDHUB, {}, 1.0, null, sibling1, insertChildhubRank, insertChildhubOrder);

    this.DG.GG.addEdge(newChildhubId, sibling2, 1.0);

    var insertParentsRank = this.DG.ranks[newChildhubId] - 1;
    var insertParentOrder = this._findBestInsertPosition( insertParentsRank, newChildhubId );
    var newRelationshipId = this._insertVertex(BaseGraph.TYPE.RELATIONSHIP, {}, 1.0, null, newChildhubId, insertParentsRank, insertParentOrder);

    insertParentsRank = this.DG.ranks[newRelationshipId];
    var virtualParentProps = { 'gender': 'U', 'comments': '', 'isVirtualParent': true };
    var virtualParentId = this._insertVertex(BaseGraph.TYPE.PERSON, virtualParentProps, 1.0, null, newRelationshipId, insertParentsRank, insertParentOrder);

    this.DG.GG.validate();
    this._heuristics.improvePositioning(ranksBefore, rankYBefore);
    this.updateAncestors();

    var movedNodes = this._findMovedNodes( numNodesBefore, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore, consangrBefore );
    return {'new': [newRelationshipId, virtualParentId], 'moved': movedNodes, 'highlight': [sibling1, sibling2]};
  },

  addNewRelationship: function( personId, childProperties, preferLeft, numTwins, sharedChildren ) {
    this._debugPrintAll('before');
    var timer = new Timer();

    if (!this.DG.GG.isPerson(personId)) {
      throw 'Assertion failed: adding relationship to a non-person node';
    }

    var positionsBefore  = this.DG.positions.slice(0);
    var ranksBefore      = this.DG.ranks.slice(0);
    var vertLevelsBefore = this.DG.vertLevel.copy();
    var rankYBefore      = this.DG.rankY.slice(0);
    var consangrBefore   = this.DG.consangr;
    var numNodesBefore   = this.DG.GG.getMaxRealVertexId();

    if (!childProperties) {
      childProperties = {};
    }

    if (!numTwins) {
      numTwins = 1;
    }

    var sharedChildrenIds = (sharedChildren || []).map(function(id) {
      return parseInt(id, 10);
    });

    var singleRels = this.getSingleParentRelationships(personId);
    if (singleRels.length > 0 && sharedChildrenIds.length > 0) {
      var allSingleChildren = this.getSingleParentChildren(personId).map(function(id) {
        return parseInt(id, 10);
      });
      var unsharedChildren = [];
      for (var i = 0; i < allSingleChildren.length; i++) {
        if (sharedChildrenIds.indexOf(allSingleChildren[i]) === -1) {
          unsharedChildren.push(allSingleChildren[i]);
        }
      }

      var newNodes = [];
      var insertRank = this.DG.ranks[personId];

      if (unsharedChildren.length > 0) {
        var insertSingleRelOrder = this._findBestSingleParentPosition( personId, preferLeft );
        var newSingleRel = this._insertVertex(BaseGraph.TYPE.RELATIONSHIP, {}, 1.0, personId, null, insertRank, insertSingleRelOrder);
        var insertSingleChhubRank = insertRank + 1;
        var insertSingleChhubOrder = this._findBestInsertPosition( insertSingleChhubRank, newSingleRel );
        var newSingleChhub = this._insertVertex(BaseGraph.TYPE.CHILDHUB, {}, 1.0, newSingleRel, null, insertSingleChhubRank, insertSingleChhubOrder);
        newNodes.push(newSingleRel);

        for (var u = 0; u < unsharedChildren.length; u++) {
          var uId = unsharedChildren[u];
          var curChhub = this.DG.GG.getInEdges(uId)[0];
          if (curChhub !== undefined && curChhub !== newSingleChhub) {
            this.DG.GG.removeEdge(curChhub, uId);
            this.DG.GG.addEdge(newSingleChhub, uId, 1.0);
          }
        }
      }

      var singleRel = singleRels[0];
      var oldChhub = this.DG.GG.getRelationshipChildhub(singleRel);
      var partnerProperties = { 'gender': this.DG.GG.getOppositeGender(personId) };
      var relRank = this.DG.ranks[singleRel];
      var relOrder = this.DG.order.vOrder[singleRel];
      var pOrder = this.DG.order.vOrder[personId];
      var newParentOrder = (pOrder < relOrder) ? (relOrder + 1) : relOrder;
      var newPartnerId = this._insertVertex(BaseGraph.TYPE.PERSON, partnerProperties, 1.0, null, singleRel, relRank, newParentOrder);
      newNodes.push(newPartnerId);

      for (var i = 0; i < sharedChildrenIds.length; i++) {
        var cId = sharedChildrenIds[i];
        var parentChhub = this.DG.GG.getInEdges(cId)[0];
        if (parentChhub !== undefined && parentChhub !== oldChhub) {
          this.DG.GG.removeEdge(parentChhub, cId);
          this.DG.GG.addEdge(oldChhub, cId, 1.0);
        }
      }

      for (var r = 1; r < singleRels.length; r++) {
        var extraRel = singleRels[r];
        var extraChhub = this.DG.GG.getRelationshipChildhub(extraRel);
        if (extraChhub !== undefined && this.DG.GG.getOutEdges(extraChhub).length === 0) {
          var insertChildRank = this.DG.ranks[extraChhub] + 1;
          var insertChildOrder = this._findBestInsertPosition( insertChildRank, extraChhub );
          var dummyProps = { 'gender': 'U', 'comments': '', 'isVirtualDummyChild': true, 'isPlaceholder': true };
          this._insertVertex(BaseGraph.TYPE.PERSON, dummyProps, 1.0, extraChhub, null, insertChildRank, insertChildOrder);
        }
      }

      this.DG.GG.validate();
      this._heuristics.improvePositioning(ranksBefore, rankYBefore);
      this.updateAncestors();

      timer.printSinceLast('=== NewRelationship (single-parent shared) runtime: ');
      this._debugPrintAll('after');

      var movedNodes = this._findMovedNodes( numNodesBefore, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore, consangrBefore );
      if (!arrayContains(movedNodes, singleRel)) {
        movedNodes.push(singleRel);
      }
      return {'new': newNodes, 'moved': movedNodes, 'highlight': [newPartnerId]};
    }

    var partnerProperties = { 'gender': this.DG.GG.getOppositeGender(personId) };

    var insertRank  = this.DG.ranks[personId];

    // a few special cases which involve not only insertions but also existing node rearrangements:
    this._heuristics.swapPartnerToBringToSideIfPossible( personId );
    this._heuristics.swapTwinsToBringToSideIfPossible( personId );

    var personOrder = this.DG.order.vOrder[personId];

    // find the best order to use for this new vertex: scan all orders on the rank, check number of crossed edges
    var insertOrder = this._findBestInsertPosition( insertRank, personId, preferLeft );


    var newRelationshipId = this._insertVertex(BaseGraph.TYPE.RELATIONSHIP, {}, 1.0, personId, null, insertRank, insertOrder);


    var insertPersonOrder = (insertOrder > personOrder) ? insertOrder + 1 : insertOrder;

    var newPersonId = this._insertVertex(BaseGraph.TYPE.PERSON, partnerProperties, 1.0, null, newRelationshipId, insertRank, insertPersonOrder);

    var insertChildhubRank  = insertRank + 1;
    var insertChildhubOrder = this._findBestInsertPosition( insertChildhubRank, newRelationshipId );
    var newChildhubId       = this._insertVertex(BaseGraph.TYPE.CHILDHUB, {}, 1.0, newRelationshipId, null, insertChildhubRank, insertChildhubOrder);

    var insertChildRank  = insertChildhubRank + 1;
    var insertChildOrder = this._findBestInsertPosition( insertChildRank, newChildhubId );
    var dummyChildProperties = { 'gender': 'U', 'comments': '', 'isVirtualDummyChild': true, 'isPlaceholder': true };
    var newChildId       = this._insertVertex(BaseGraph.TYPE.PERSON, dummyChildProperties, 1.0, newChildhubId, null, insertChildRank, insertChildOrder);

    var newNodes = [newRelationshipId, newPersonId, newChildId];

    // validate: by now the graph should satisfy all assumptions
    this.DG.GG.validate();

    // fix common layout mistakes (e.g. relationship not right above the only child)
    // and update vertical positioning of all edges
    this._heuristics.improvePositioning(ranksBefore, rankYBefore);

    // update ancestors
    this.updateAncestors();

    timer.printSinceLast('=== NewRelationship runtime: ');
    this._debugPrintAll('after');

    var movedNodes = this._findMovedNodes( numNodesBefore, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore, consangrBefore );
    return {'new': newNodes, 'moved': movedNodes, 'highlight': [newPersonId]};
  },

  addNewChildWithoutPartner: function( personId, childProperties, numTwins ) {
    this._debugPrintAll('before');
    var timer = new Timer();

    if (!this.DG.GG.isPerson(personId)) {
      throw 'Assertion failed: adding child without partner to a non-person node';
    }

    var positionsBefore  = this.DG.positions.slice(0);
    var ranksBefore      = this.DG.ranks.slice(0);
    var vertLevelsBefore = this.DG.vertLevel.copy();
    var rankYBefore      = this.DG.rankY.slice(0);
    var consangrBefore   = this.DG.consangr;
    var numNodesBefore   = this.DG.GG.getMaxRealVertexId();

    if (!childProperties) {
      childProperties = {};
    }
    if (!numTwins) {
      numTwins = 1;
    }

    if (this.isChildless(personId)) {
      childProperties['isAdopted'] = true;
    }

    var insertRank  = this.DG.ranks[personId];
    var personOrder = this.DG.order.vOrder[personId];

    // find the best order to use for this new vertex
    var insertOrder = this._findBestSingleParentPosition( personId );

    // create the relationship node connected only to this single parent
    var newRelationshipId = this._insertVertex(BaseGraph.TYPE.RELATIONSHIP, {}, 1.0, personId, null, insertRank, insertOrder);

    // create the childhub
    var insertChildhubRank  = this.DG.ranks[newRelationshipId] + 1;
    var insertChildhubOrder = this._findBestInsertPosition( insertChildhubRank, newRelationshipId );
    var newChildhubId       = this._insertVertex(BaseGraph.TYPE.CHILDHUB, {}, 1.0, newRelationshipId, null, insertChildhubRank, insertChildhubOrder);

    // create the child
    var insertChildRank  = insertChildhubRank + 1;
    var insertChildOrder = this._findBestInsertPosition( insertChildRank, newChildhubId );
    var newChildId       = this._insertVertex(BaseGraph.TYPE.PERSON, childProperties, 1.0, newChildhubId, null, insertChildRank, insertChildOrder);

    var newNodes = [newRelationshipId, newChildId];
    for (var i = 0; i < numTwins - 1; i++ ) {
      var changeSet = this.addTwin( newChildId, childProperties );
      newNodes.push(changeSet['new'][0]);
    }

    // validate: by now the graph should satisfy all assumptions
    this.DG.GG.validate();

    // fix common layout mistakes and update vertical positioning of all edges
    this._heuristics.improvePositioning(ranksBefore, rankYBefore);

    // update ancestors
    this.updateAncestors();

    timer.printSinceLast('=== NewChildWithoutPartner runtime: ');
    this._debugPrintAll('after');

    var movedNodes = this._findMovedNodes( numNodesBefore, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore, consangrBefore );
    return {'new': newNodes, 'moved': movedNodes, 'highlight': [personId]};
  },

  assignParent: function( parentId, childId ) {
    var newList = [];
    if (this.isRelationship(parentId)) {
      var childHubId = this.DG.GG.getRelationshipChildhub(parentId);
      var weight = 1;
      this.DG.GG.addEdge(childHubId, childId, weight);
    } else {
      var rankChild  = this.DG.ranks[childId];
      var partnerProperties = { 'gender': this.DG.GG.getOppositeGender(parentId) };

      var insertChildhubRank = Math.max(0, rankChild - 1);
      var newChildhubId      = this._insertVertex(BaseGraph.TYPE.CHILDHUB, {}, 1.0, null, childId, insertChildhubRank, 0);
      var insertParentsRank  = Math.max(0, this.DG.ranks[newChildhubId] - 1);
      var newRelationshipId  = this._insertVertex(BaseGraph.TYPE.RELATIONSHIP, {}, 1.0, null, newChildhubId, insertParentsRank, 0);
      var newParentId        = this._insertVertex(BaseGraph.TYPE.PERSON, partnerProperties, 1.0, null, newRelationshipId, insertParentsRank, 0);
      this.DG.GG.addEdge(parentId, newRelationshipId, 1);

      newList = [newRelationshipId, newParentId];
    }

    // Recompute global layout (equivalent to clicking the re-layout button)
    var baseGraph = this.DG.GG.makeGWithCollapsedMultiRankEdges();
    this._recreateUsingBaseGraph(baseGraph);

    var allNodes = this._getAllNodes();
    var movedNodes = allNodes.filter(function(id) {
      return !arrayContains(newList, id);
    });

    var highlight = newList.slice(0);
    highlight.push(childId);
    if (!this.isRelationship(parentId)) {
      highlight.push(parentId);
    }

    return {
      'new': newList,
      'moved': movedNodes,
      'highlight': highlight,
      'animate': [childId]
    };
  },

  assignPartner: function( person1, person2, childProperties, sharedChildren ) {
    var positionsBefore  = this.DG.positions.slice(0);
    var ranksBefore      = this.DG.ranks.slice(0);
    var vertLevelsBefore = this.DG.vertLevel.copy();
    var rankYBefore      = this.DG.rankY.slice(0);
    var consangrBefore   = this.DG.consangr;
    var numNodesBefore   = this.DG.GG.getMaxRealVertexId();

    var sharedChildrenIds = (sharedChildren || []).map(function(id) {
      return parseInt(id, 10);
    });

    var singleParent = null;
    var partner = null;
    if (sharedChildrenIds.length > 0) {
      var p1SingleChildren = this.getSingleParentChildren(person1).map(function(id) { return parseInt(id, 10); });
      var p2SingleChildren = this.getSingleParentChildren(person2).map(function(id) { return parseInt(id, 10); });
      var hasMatch = function(list, targets) {
        for (var idx = 0; idx < targets.length; idx++) {
          if (list.indexOf(targets[idx]) !== -1) {
            return true;
          }
        }
        return false;
      };

      if (p1SingleChildren.length > 0 && hasMatch(p1SingleChildren, sharedChildrenIds)) {
        singleParent = person1;
        partner = person2;
      } else if (p2SingleChildren.length > 0 && hasMatch(p2SingleChildren, sharedChildrenIds)) {
        singleParent = person2;
        partner = person1;
      }
    }

    if (singleParent !== null) {
      var singleRels = this.getSingleParentRelationships(singleParent);
      if (singleRels.length > 0) {
        var allSingleChildren = this.getSingleParentChildren(singleParent).map(function(id) { return parseInt(id, 10); });
        var unsharedChildren = [];
        for (var i = 0; i < allSingleChildren.length; i++) {
          if (sharedChildrenIds.indexOf(allSingleChildren[i]) === -1) {
            unsharedChildren.push(allSingleChildren[i]);
          }
        }

        var newNodes = [];
        if (unsharedChildren.length > 0) {
          var insertRank = this.DG.ranks[singleParent];
          var preferLeft = (this.DG.positions[partner] < this.DG.positions[singleParent]);
          var insertSingleRelOrder = this._findBestSingleParentPosition( singleParent, preferLeft );
          var newSingleRel = this._insertVertex(BaseGraph.TYPE.RELATIONSHIP, {}, 1.0, singleParent, null, insertRank, insertSingleRelOrder);
          var insertSingleChhubRank = insertRank + 1;
          var insertSingleChhubOrder = this._findBestInsertPosition( insertSingleChhubRank, newSingleRel );
          var newSingleChhub = this._insertVertex(BaseGraph.TYPE.CHILDHUB, {}, 1.0, newSingleRel, null, insertSingleChhubRank, insertSingleChhubOrder);
          newNodes.push(newSingleRel);

          for (var u = 0; u < unsharedChildren.length; u++) {
            var uId = unsharedChildren[u];
            var curChhub = this.DG.GG.getInEdges(uId)[0];
            if (curChhub !== undefined && curChhub !== newSingleChhub) {
              this.DG.GG.removeEdge(curChhub, uId);
              this.DG.GG.addEdge(newSingleChhub, uId, 1.0);
            }
          }
        }

        var singleRel = singleRels[0];
        var oldChhub = this.DG.GG.getRelationshipChildhub(singleRel);
        var weight = 1;

        if (this.DG.ranks[partner] == this.DG.ranks[singleRel]) {
          this.DG.GG.addEdge(partner, singleRel, weight);
        } else {
          this._addMultiRankEdge(partner, singleRel);
        }

        for (var i = 0; i < sharedChildrenIds.length; i++) {
          var cId = sharedChildrenIds[i];
          var parentChhub = this.DG.GG.getInEdges(cId)[0];
          if (parentChhub !== undefined && parentChhub !== oldChhub) {
            this.DG.GG.removeEdge(parentChhub, cId);
            this.DG.GG.addEdge(oldChhub, cId, 1.0);
          }
        }

        for (var r = 1; r < singleRels.length; r++) {
          var extraRel = singleRels[r];
          var extraChhub = this.DG.GG.getRelationshipChildhub(extraRel);
          if (extraChhub !== undefined && this.DG.GG.getOutEdges(extraChhub).length === 0) {
            var insertChildRank = this.DG.ranks[extraChhub] + 1;
            var insertChildOrder = this._findBestInsertPosition( insertChildRank, extraChhub );
            var dummyProps = { 'gender': 'U', 'comments': '', 'isVirtualDummyChild': true, 'isPlaceholder': true };
            this._insertVertex(BaseGraph.TYPE.PERSON, dummyProps, 1.0, extraChhub, null, insertChildRank, insertChildOrder);
          }
        }

        this.DG.GG.validate();
        this._heuristics.improvePositioning(ranksBefore, rankYBefore);
        this.updateAncestors();

        var movedNodes = this._findMovedNodes( numNodesBefore, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore, consangrBefore );
        if (!arrayContains(movedNodes, singleRel)) {
          movedNodes.push(singleRel);
        }
        return {'new': newNodes, 'moved': movedNodes, 'highlight': [person1, person2]};
      }
    }

    var rankP1 = this.DG.ranks[person1];
    var rankP2 = this.DG.ranks[person2];

    if (rankP1 < rankP2 ||
            (rankP1 == rankP2 && this.DG.order.vOrder[person2] < this.DG.order.vOrder[person1])
    ) {
      var tmpPerson = person2;
      person2       = person1;
      person1       = tmpPerson;

      rankP1 = rankP2;
      rankP2 = this.DG.ranks[person2];
    }

    var x_person1 = this.DG.positions[person1];
    var x_person2 = this.DG.positions[person2];

    var weight = 1;

    var preferLeft        = (x_person2 < x_person1);
    var insertRelatOrder  = (rankP1 == rankP2) ? this._findBestRelationshipPosition( person1, false, person2 ) :
      this._findBestRelationshipPosition( person1, preferLeft);
    var newRelationshipId = this._insertVertex(BaseGraph.TYPE.RELATIONSHIP, {}, weight, person1, null, rankP1, insertRelatOrder);

    var insertChildhubRank  = this.DG.ranks[newRelationshipId] + 1;
    var insertChildhubOrder = this._findBestInsertPosition( insertChildhubRank, newRelationshipId );
    var newChildhubId       = this._insertVertex(BaseGraph.TYPE.CHILDHUB, {}, 1.0, newRelationshipId, null, insertChildhubRank, insertChildhubOrder);

    var insertChildRank  = insertChildhubRank + 1;
    var insertChildOrder = this._findBestInsertPosition( insertChildRank, newChildhubId );
    var dummyChildProperties = { 'gender': 'U', 'comments': '', 'isVirtualDummyChild': true, 'isPlaceholder': true };
    var newChildId       = this._insertVertex(BaseGraph.TYPE.PERSON, dummyChildProperties, 1.0, newChildhubId, null, insertChildRank, insertChildOrder);

    if (rankP1 == rankP2) {
      this.DG.GG.addEdge(person2, newRelationshipId, weight);
    } else {
      this._addMultiRankEdge(person2, newRelationshipId);
    }

    // validate: by now the graph should satisfy all assumptions
    this.DG.GG.validate();

    // fix common layout mistakes (e.g. relationship not right above the only child)
    // and update vertical positioning of all edges
    this._heuristics.improvePositioning(ranksBefore, rankYBefore);

    // update ancestors
    this.updateAncestors();

    this._debugPrintAll('after');

    var movedNodes = this._findMovedNodes( numNodesBefore, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore, consangrBefore );
    var newNodes   = [newRelationshipId, newChildId];
    return {'new': newNodes, 'moved': movedNodes, 'highlight': [person1, person2]};
  },

  addTwin: function( personId, properties ) {
    var positionsBefore  = this.DG.positions.slice(0);
    var ranksBefore      = this.DG.ranks.slice(0);
    var vertLevelsBefore = this.DG.vertLevel.copy();
    var rankYBefore      = this.DG.rankY.slice(0);
    var numNodesBefore   = this.DG.GG.getMaxRealVertexId();

    var parentRel = this.DG.GG.getProducingRelationship(personId);

    var twinGroupId = this.DG.GG.getTwinGroupId(personId);
    if (twinGroupId === null) {
      twinGroupId = this.DG.GG.getUnusedTwinGroupId(parentRel);
      this.DG.GG.properties[personId]['twinGroup'] = twinGroupId;
    }
    properties['twinGroup'] = twinGroupId;

    var insertRank = this.DG.ranks[personId];

    // find the best order to use for this new vertex: scan all orders on the rank, check number of crossed edges
    var insertOrder = this.DG.findBestTwinInsertPosition(personId, []);

    // insert the vertex into the base graph and update ranks, orders & positions
    var childhubId = this.DG.GG.getInEdges(personId)[0];
    var newNodeId = this._insertVertex(BaseGraph.TYPE.PERSON, properties, 1.0, childhubId, null, insertRank, insertOrder);

    // validate: by now the graph should satisfy all assumptions
    this.DG.GG.validate();

    // fix common layout mistakes (e.g. relationship not right above the only child)
    this._heuristics.improvePositioning(ranksBefore, rankYBefore);

    var movedNodes = this._findMovedNodes( numNodesBefore, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore );
    if (!arrayContains(movedNodes, parentRel)) {
      movedNodes.push(parentRel);
    }
    var animateNodes = this.DG.GG.getInEdges(parentRel).slice(0);  // animate parents if they move. if not, nothing will be done with them
    animateNodes.push(personId);
    var newNodes   = [newNodeId];
    return {'new': newNodes, 'moved': movedNodes, 'animate': animateNodes};
  },

  removeNodes: function( nodeList ) {
    this._debugPrintAll('before');

    nodeList = nodeList.map(function(id) {
      return parseInt(id, 10);
    });

    var removed = nodeList.slice(0);
    removed.sort();
    var moved = [];
    var newNodes = [];

    // Check: Any relationship not in nodeList that will have < 2 children for a parentless hub
    // or 0 children for a single-parent relationship: mark it for removal
    var checkedParentRels = {};
    for (var i = 0; i < nodeList.length; i++) {
      var item = nodeList[i];
      if (this.isPerson(item) && this.DG.GG.getInEdges(item).length > 0) {
        var chHub = this.DG.GG.getInEdges(item)[0];
        var parentRel = this.DG.GG.getInEdges(chHub)[0];
        if (!checkedParentRels[parentRel] && !arrayContains(nodeList, parentRel)) {
          checkedParentRels[parentRel] = true;
          var chChildren = this.DG.GG.getOutEdges(chHub);
          var remainingRealChildren = [];
          for (var c = 0; c < chChildren.length; c++) {
            if (!arrayContains(nodeList, chChildren[c]) && !this.isVirtualDummyChild(chChildren[c])) {
              remainingRealChildren.push(chChildren[c]);
            }
          }
          if (this.isParentlessRelationship(parentRel) && remainingRealChildren.length < 2) {
            nodeList.push(parentRel);
            if (!arrayContains(removed, parentRel)) {
              removed.push(parentRel);
            }
          } else if (this.isSingleParentRelationship(parentRel) && remainingRealChildren.length === 0) {
            nodeList.push(parentRel);
            if (!arrayContains(removed, parentRel)) {
              removed.push(parentRel);
            }
          }
        }
      }
    }

    for (var i = 0; i < nodeList.length; i++) {
      if (this.isRelationship(nodeList[i])) {
        // also add its childhub
        var chHub = this.DG.GG.getOutEdges(nodeList[i])[0];
        if (chHub !== undefined && !arrayContains(nodeList, chHub)) {
          nodeList.push(chHub);
        }

        // also add its virtual parents
        var parents = this.DG.GG.getInEdges(nodeList[i]);
        for (var p = 0; p < parents.length; p++) {
          if (this.isVirtualParent(parents[p])) {
            if (!arrayContains(nodeList, parents[p])) {
              nodeList.push(parents[p]);
            }
            if (!arrayContains(removed, parents[p])) {
              removed.push(parents[p]);
            }
          }
        }

        // also add its long multi-rank edges
        var pathToParents = this.getPathToParents(nodeList[i]);
        for (var p = 0; p < pathToParents.length; p++) {
          for (var j = 0; j < pathToParents[p].length; j++) {
            if (this.DG.GG.isVirtual(pathToParents[p][j]) && !arrayContains(nodeList, pathToParents[p][j])) {
              nodeList.push(pathToParents[p][j]);
            }
          }
        }
      }
    }

    // Check 1: Any childhub whose relationship is NOT being removed, but ALL of its children ARE in nodeList?
    // Insert a virtual dummy child so the couple stays childless and valid.
    var checkedChHubs = {};
    for (var i = 0; i < nodeList.length; i++) {
      var item = nodeList[i];
      if (this.isPerson(item) && this.DG.GG.getInEdges(item).length > 0) {
        var chHub = this.DG.GG.getInEdges(item)[0];
        if (!checkedChHubs[chHub]) {
          checkedChHubs[chHub] = true;
          var rel = this.DG.GG.getInEdges(chHub)[0];
          if (!arrayContains(nodeList, rel)) {
            var chChildren = this.DG.GG.getOutEdges(chHub);
            var allChildrenBeingRemoved = true;
            for (var c = 0; c < chChildren.length; c++) {
              if (!arrayContains(nodeList, chChildren[c])) {
                allChildrenBeingRemoved = false;
                break;
              }
            }
            if (allChildrenBeingRemoved && !this.isParentlessRelationship(rel) && !this.isSingleParentRelationship(rel)) {
              var dummyProps = { 'gender': 'U', 'comments': '', 'isVirtualDummyChild': true, 'isPlaceholder': true };
              var insertRank = this.DG.ranks[chHub] + 1;
              var insertOrder = this._findBestInsertPosition(insertRank, chHub);
              var dummyChildId = this._insertVertex(BaseGraph.TYPE.PERSON, dummyProps, 1.0, chHub, null, insertRank, insertOrder);
              newNodes.push(dummyChildId);
            }
          }
        }
      }
    }

    // Check 2: Any relationship NOT in nodeList that will have 0 parents remaining?
    // Insert a virtual parent so it becomes a valid parentless sibling hub.
    var checkedRels = {};
    for (var i = 0; i < nodeList.length; i++) {
      var item = nodeList[i];
      if (this.isPerson(item)) {
        var allRels = this.DG.GG.getAllRelationships(item);
        for (var r = 0; r < allRels.length; r++) {
          var rel = allRels[r];
          if (!checkedRels[rel] && !arrayContains(nodeList, rel)) {
            checkedRels[rel] = true;
            var parents = this.DG.GG.getInEdges(rel);
            var allParentsBeingRemoved = true;
            var hasVirtualParent = false;
            for (var p = 0; p < parents.length; p++) {
              if (this.isVirtualParent(parents[p])) {
                if (!arrayContains(nodeList, parents[p])) {
                  hasVirtualParent = true;
                }
              } else if (!arrayContains(nodeList, parents[p])) {
                allParentsBeingRemoved = false;
              }
            }
            if (allParentsBeingRemoved && !hasVirtualParent) {
              var vParentProps = { 'gender': 'U', 'comments': '', 'isVirtualParent': true };
              var insertRank = this.DG.ranks[rel];
              var insertOrder = this.DG.order.vOrder[rel];
              var vParentId = this._insertVertex(BaseGraph.TYPE.PERSON, vParentProps, 1.0, null, rel, insertRank, insertOrder);
              newNodes.push(vParentId);
            }
          }
        }
      }
    }

    nodeList.sort(function(a,b){
      return a-b;
    });

    for (var i = nodeList.length-1; i >= 0; i--) {
      var v = nodeList[i];

      this.DG.GG.remove(v);
      this.DG.order.remove(v, this.DG.ranks[v]);
      this.DG.ranks.splice(v,1);
      this.DG.positions.splice(v, 1);

      if (this._focusMode) {
        if (this._focusMode.personId === v) {
          this._focusMode = null;
        } else if (this._focusMode.personId > v) {
          this._focusMode.personId--;
        }
      }

      // Adjust any IDs in newNodes that were above v
      for (var n = 0; n < newNodes.length; n++) {
        if (newNodes[n] > v) {
          newNodes[n]--;
        }
      }
    }

    this.DG.setFocusMode(this._focusMode);

    this.DG.maxRank = Math.max.apply(null, this.DG.ranks);

    this.DG.GG.validate();

    // note: do not update rankY, as we do not want to move anything (we know we don't need more Y space after a deletion)
    this.DG.vertLevel = this.DG.positionVertically();
    this.updateAncestors();

    // TODO: for now: redraw all relationships
    for (var i = 0 ; i <= this.getMaxNodeId(); i++) {
      if (this.isRelationship(i)) {
        moved.push(i);
      }
    }

    var result = {'removed': removed, 'removedInternally': nodeList, 'moved': moved};
    if (newNodes.length > 0) {
      result['new'] = newNodes;
    }
    return result;
  },

  improvePosition: function () {
    //this.DG.positions = this.DG.position(this.DG.horizontalPersonSeparationDist, this.DG.horizontalRelSeparationDist);
    //var movedNodes = this._getAllNodes();
    //return {"moved": movedNodes};
    var positionsBefore  = this.DG.positions.slice(0);
    var ranksBefore      = this.DG.ranks.slice(0);
    var vertLevelsBefore = this.DG.vertLevel.copy();
    var rankYBefore      = this.DG.rankY.slice(0);
    var numNodesBefore   = this.DG.GG.getMaxRealVertexId();

    // fix common layout mistakes (e.g. relationship not right above the only child)
    this._heuristics.improvePositioning(ranksBefore, rankYBefore);

    var movedNodes = this._findMovedNodes( numNodesBefore, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore );

    // debug overlay removed - moved to addNewParents

    return {'moved': movedNodes};
  },

  // Returns the list of siblings of the given person, sorted by left-to-right order.
  // Includes full siblings and half-siblings (children sharing at least one parent).
  // Returns empty array if the person has no parents.
  getSiblingsOf: function( personId ) {
    if (!this.isPerson(personId)) {
      throw 'Assertion failed: getSiblingsOf() is applied to a non-person';
    }

    var parentRel = this.getParentRelationship(personId);
    if (parentRel === null) {
      return [];
    }

    var parents = this.DG.GG.getParents(personId);
    if (!parents || parents.length === 0) {
      return this.getRelationshipChildrenSortedByOrder(parentRel);
    }

    var siblingSet = {};
    for (var p = 0; p < parents.length; p++) {
      var parentId = parents[p];
      var rels = this.DG.GG.getAllRelationships(parentId);
      for (var r = 0; r < rels.length; r++) {
        var relChildren = this.getRelationshipChildrenSortedByOrder(rels[r]);
        for (var c = 0; c < relChildren.length; c++) {
          var cId = relChildren[c];
          if (!this.isVirtualDummyChild(cId) && !this.isPlaceholder(cId)) {
            siblingSet[cId] = true;
          }
        }
      }
    }

    var siblings = [];
    for (var sibId in siblingSet) {
      if (siblingSet.hasOwnProperty(sibId)) {
        siblings.push(parseInt(sibId, 10));
      }
    }

    var _this = this;
    siblings.sort(function(a, b) {
      return _this.DG.order.vOrder[a] - _this.DG.order.vOrder[b];
    });

    return siblings;
  },

  // Swaps two siblings (or twin groups) in the graph ordering.
  // personId: the person being dragged
  // targetSiblingId: the sibling to swap with
  // Twin groups move as a locked unit.
  reorderSiblings: function( personId, targetSiblingId ) {
    if (!this.isPerson(personId) || !this.isPerson(targetSiblingId)) {
      throw 'Assertion failed: reorderSiblings() applied to non-person nodes';
    }

    var parentRel = this.getParentRelationship(personId);
    if (parentRel === null) {
      return { 'moved': [] };
    }

    var targetParentRel = this.getParentRelationship(targetSiblingId);
    if (targetParentRel === null) {
      return { 'moved': [] };
    }

    // Both should be on the same rank (generation)
    if (this.DG.ranks[personId] !== this.DG.ranks[targetSiblingId]) {
      return { 'moved': [] };
    }

    // Save state for detecting moved nodes
    var positionsBefore  = this.DG.positions.slice(0);
    var ranksBefore      = this.DG.ranks.slice(0);
    var vertLevelsBefore = this.DG.vertLevel.copy();
    var rankYBefore      = this.DG.rankY.slice(0);
    var numNodesBefore   = this.DG.GG.getMaxRealVertexId();

    // Collect the twin groups (or individual nodes) that need to be swapped
    var dragGroup = [personId];
    var twinGroupId = this.DG.GG.getTwinGroupId(personId);
    if (twinGroupId !== null) {
      dragGroup = this.getAllTwinsSortedByOrder(personId);
    }

    var targetGroup = [targetSiblingId];
    var targetTwinGroupId = this.DG.GG.getTwinGroupId(targetSiblingId);
    if (targetTwinGroupId !== null) {
      targetGroup = this.getAllTwinsSortedByOrder(targetSiblingId);
    }

    // Determine the ranks (should be the same for siblings)
    var rank = this.DG.ranks[personId];

    // Get the order indices for both groups
    var dragOrders = dragGroup.map(function(id) { return this.DG.order.vOrder[id]; }.bind(this));
    var targetOrders = targetGroup.map(function(id) { return this.DG.order.vOrder[id]; }.bind(this));

    var dragMinOrder = Math.min.apply(null, dragOrders);
    var dragMaxOrder = Math.max.apply(null, dragOrders);
    var targetMinOrder = Math.min.apply(null, targetOrders);
    var targetMaxOrder = Math.max.apply(null, targetOrders);

    // Determine direction: are we moving left or right?
    var movingRight = dragMinOrder < targetMinOrder;

    if (movingRight) {
      // Move drag group right: shift each node in drag group to after the target group
      // We do this by repeatedly moving the leftmost node of the drag group to after the target group's rightmost
      for (var i = 0; i < dragGroup.length; i++) {
        var currentOrder = this.DG.order.vOrder[dragGroup[i]];
        // Move node past all intervening nodes
        var targetPos = targetMaxOrder; // after moving, target positions shift
        this.DG.order.move(rank, currentOrder, targetPos - currentOrder);
      }
    } else {
      // Move drag group left: shift each node in drag group to before the target group
      // We do this by moving from rightmost to leftmost to maintain relative order
      for (var i = dragGroup.length - 1; i >= 0; i--) {
        var currentOrder = this.DG.order.vOrder[dragGroup[i]];
        var targetPos = targetMinOrder;
        this.DG.order.move(rank, currentOrder, targetPos - currentOrder);
      }
    }

    // Recalculate x-coordinates based on new ordering
    this.DG.positions = this.DG.position();

    // Fix common layout mistakes and update vertical positioning
    this._heuristics.improvePositioning(ranksBefore, rankYBefore);

    var movedNodes = this._findMovedNodes( numNodesBefore, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore );

    // Make sure the parent relationships are included in moved nodes for line redrawing
    if (!arrayContains(movedNodes, parentRel)) {
      movedNodes.push(parentRel);
    }
    if (!arrayContains(movedNodes, targetParentRel)) {
      movedNodes.push(targetParentRel);
    }

    return { 'moved': movedNodes };
  },

  // Re-computes the entire graph layout from scratch using the global Sugiyama algorithm.
  relayout: function() {
    var baseGraph = this.DG.GG.makeGWithCollapsedMultiRankEdges();
    if (!this._recreateUsingBaseGraph(baseGraph)) {
      return {};
    }
    var movedNodes = this._getAllNodes();
    return { 'moved': movedNodes };
  },

  /** Find a long union between two people on the same row who have no other partners. */
  findWidestSimpleCouple: function () {
    var dg = this.DG;
    var graph = dg.GG;
    var hidden = dg.getHiddenNodes();
    var best = null;
    var bestSpan = 0;
    for (var rel = 0; rel <= graph.getMaxRealVertexId(); rel++) {
      if (!graph.isRelationship(rel) || hidden[rel] || (graph.properties[rel] || {}).artLink) continue;
      var parents = graph.getInEdges(rel);
      if (parents.length !== 2 || !parents.every(function(p) {
        return dg._isRealPerson(p) && !hidden[p] && dg.ranks[p] === dg.ranks[rel] && graph.getOutEdges(p).length === 1 &&
          graph.getTwinGroupId(p) == null && !(graph.properties[p] || {}).artRole;
      })) continue;

      var left = Math.min(dg.order.vOrder[parents[0]], dg.order.vOrder[parents[1]]);
      var right = Math.max(dg.order.vOrder[parents[0]], dg.order.vOrder[parents[1]]);
      var row = dg.order.order[dg.ranks[rel]];
      var peopleBetween = row.slice(left + 1, right).filter(function(v) {
        return dg._isRealPerson(v) && !hidden[v];
      }).length;
      var span = Math.abs(dg.positions[parents[0]] - dg.positions[parents[1]]);
      if (peopleBetween >= 6 && span > bestSpan) {
        bestSpan = span;
        best = { relationship: rel, parents: parents.slice() };
      }
    }
    return best;
  },

  createCompactCoupleLayout: function (layout, couple, anchor) {
    var candidate = Object.assign(Object.create(PositionedGraph.prototype), layout);
    var original = layout.GG;
    // The positioning heuristics can insert virtual segments. Give the
    // candidate its own edges and width arrays so it can be discarded safely.
    candidate.GG = Object.assign(new BaseGraph(), original, {
      v: clone2DArray(original.v),
      inedges: clone2DArray(original.inedges),
      weights: original.weights.map(function(w) { return Object.assign({}, w); }),
      type: original.type.slice(),
      properties: original.properties.slice(),
      vWidth: original.vWidth.slice()
    });
    candidate.ranks = layout.ranks.slice();
    candidate.order = layout.order.copy();
    var rel = couple.relationship;
    var rank = layout.ranks[rel];
    var other = couple.parents[0] === anchor ? couple.parents[1] : couple.parents[0];
    var otherOnLeft = layout.order.vOrder[other] < layout.order.vOrder[anchor];
    var row = layout.order.order[rank].filter(function(v) { return v !== rel && v !== other; });
    row.splice(row.indexOf(anchor), 1, otherOnLeft ? other : anchor, rel, otherOnLeft ? anchor : other);
    candidate.order.order[rank] = row;
    row.forEach(function(v, i) { candidate.order.vOrder[v] = i; });
    candidate.positions = candidate.position();
    new Heuristics(candidate).improvePositioning();
    return candidate;
  },

  usePositionedLayout: function (layout) {
    this.DG = layout;
    this._heuristics = new Heuristics(layout);
  },

  clearAll: function() {
    var removedNodes = this._getAllNodes(1);  // all nodes from 1 and up

    var emptyGraph = (this.DG.GG.getNumVertices() == 0);

    var node0properties = emptyGraph ? {} : cloneObject(this.getProperties(0));
    delete node0properties.probandFlag;  // clearing resets the proband back to node 0

    this._focusMode = null;

    // it is easier to create abrand new graph transferirng node 0 propertie sthna to remove on-by-one
    // each time updating ranks, orders, etc

    var baseGraph = PedigreeImport.initFromPhenotipsInternal(this._onlyProbandGraph);

    this._recreateUsingBaseGraph(baseGraph);

    this.setProperties(0, node0properties);

    if (emptyGraph) {
      return {'new': [0], 'makevisible': [0]};
    }

    return {'removed': removedNodes, 'moved': [0], 'makevisible': [0]};
  },

  redrawAll: function (animateList, newList, ranksBefore) {
    var ranksBefore = ranksBefore ? ranksBefore : this.DG.ranks.slice(0);  // sometimes we want to use ranksbefore as they were before some stuff was added to the graph before a redraw

    this._debugPrintAll('before');

    var baseGraph = this.DG.GG.makeGWithCollapsedMultiRankEdges();

    // collect current node ranks so that the new layout can be made more similar to the current one
    var oldRanks = clone2DArray(this.DG.order.order);
    for (var i = oldRanks.length - 1; i >=0; i--) {
      oldRanks[i] = oldRanks[i].filter(this.DG.GG.isPerson.bind(this.DG.GG));
      if (oldRanks[i].length == 0) {
        oldRanks.splice(i, 1);
      }
    }

    if (!this._recreateUsingBaseGraph(baseGraph, oldRanks)) {
      return {};
    }  // no changes

    var movedNodes = this._getAllNodes();

    var probandReRankSize = (ranksBefore[0] - this.DG.ranks[0]);
    var reRankedDiffFrom0 = [];
    var reRanked          = [];
    for (var i = 0; i <= this.DG.GG.getMaxRealVertexId(); i++) {
      if (this.DG.GG.isPerson(i)) {
        if (this.DG.ranks[i] != ranksBefore[i]) {
          reRanked.push(i);
        }
      }
      if ((ranksBefore[i] - this.DG.ranks[i]) != probandReRankSize) {
        reRankedDiffFrom0.push(i);
      }
    }
    if (reRankedDiffFrom0.length < reRanked.length) {
      reRanked = reRankedDiffFrom0;
    }

    if (!animateList) {
      animateList = [];
    }

    if (!newList) {
      newList = [];
    } else {
      // nodes which are force-marked as new can't be in the "moved" list
      for (var i = 0; i < newList.length; i++) {
        removeFirstOccurrenceByValue(movedNodes, newList[i]);
      }
    }

    this._debugPrintAll('after');

    return {'new': newList, 'moved': movedNodes, 'highlight': reRanked, 'animate': animateList};
  },

  // remove empty-values optional properties, e.g. "fName: ''" or "disorders: []"
  stripUnusedProperties: function() {
    for (var i = 0; i <= this.DG.GG.getMaxRealVertexId(); i++) {
      if (this.isPerson(i)) {
        this.deleteEmptyProperty(i, 'name');
        this.deleteEmptyProperty(i, 'fName');
        this.deleteEmptyProperty(i, 'lName');
        this.deleteEmptyProperty(i, 'gestationAge');
        this.deleteEmptyProperty(i, 'carrierStatus');
        this.deleteEmptyProperty(i, 'comments');
        this.deleteEmptyProperty(i, 'disorders');
      }
    }
  },

  deleteEmptyProperty: function(nodeID, propName) {
    if (this.DG.GG.properties[nodeID].hasOwnProperty(propName)) {
      if (Object.prototype.toString.call(this.DG.GG.properties[nodeID][propName]) === '[object Array]' &&
                this.DG.GG.properties[nodeID][propName].length == 0) {
        delete this.DG.GG.properties[nodeID][propName];
      } else if (this.DG.GG.properties[nodeID][propName] == '') {
        delete this.DG.GG.properties[nodeID][propName];
      }
    }
  },

  toJSON: function () {
    this.stripUnusedProperties();
    this.normalizeProband();

    //var timer = new Timer();
    var output = {};

    // note: when saving positioned graph, need to save the version of the graph which has virtual edge pieces
    output['GG'] = this.DG.GG.serialize();

    output['ranks']     = this.DG.ranks;
    output['order']     = this.DG.order.serialize();
    output['positions'] = this.DG.positions;

    // pedigree title, family, author, date, notes and chart annotations (only when there are any)
    if (typeof editor !== 'undefined' && editor && editor.getPedigreeInfo && editor.getPedigreeInfo()) {
      var info = editor.getPedigreeInfo().toJSONObject();
      if (info) {
        output['document'] = info;
      }
    }

    // note: everything else can be recomputed based on the information above

    //timer.printSinceLast("=== to JSON: ");

    return JSON.stringify(output);
  },

  fromJSON: function (serializedAsJSON) {
    var removedNodes = this._getAllNodes();

    var serializedData = JSON.parse(serializedAsJSON);


    this.DG.GG = PedigreeImport.initFromPhenotipsInternal(serializedData['GG']);

    this.DG.ranks = serializedData['ranks'];

    this.DG.maxRank = Math.max.apply(null, this.DG.ranks);

    this.DG.order.deserialize(serializedData['order']);

    this.DG.positions = serializedData['positions'];
    this.normalizeProband();
    if (this._focusMode && !this.DG._isRealPerson(this._focusMode.personId)) {
      this._focusMode = null;
    }
    this.DG.setFocusMode(this._focusMode);

    this._updateauxiliaryStructures();

    this.screenRankShift = 0;

    if (typeof editor !== 'undefined' && editor && editor.getPedigreeInfo && editor.getPedigreeInfo()) {
      editor.getPedigreeInfo().load(serializedData['document'] || null);
    }

    var newNodes = this._getAllNodes();

    return {'new': newNodes, 'removed': removedNodes};
  },

  fromImport: function (importString, importType, importOptions) {
    var removedNodes = this._getAllNodes();

    //this._debugPrintAll("before");

    if (importType == 'ped') {
      var baseGraph = PedigreeImport.initFromPED(importString, importOptions.acceptUnknownPhenotypes, importOptions.markEvaluated, importOptions.externalIdMark);
      if (!this._recreateUsingBaseGraph(baseGraph)) {
        return null;
      }  // no changes
    } else if (importType == 'BOADICEA') {
      var baseGraph = PedigreeImport.initFromBOADICEA(importString, importOptions.externalIdMark);
      if (!this._recreateUsingBaseGraph(baseGraph)) {
        return null;
      }  // no changes
    } else if (importType == 'gedcom') {
      var baseGraph = PedigreeImport.initFromGEDCOM(importString, importOptions.markEvaluated, importOptions.externalIdMark);
      if (!this._recreateUsingBaseGraph(baseGraph)) {
        return null;
      }  // no changes
    } else if (importType == 'GA4GH') {
      var baseGraph = PedigreeImport.initFromGA4GH(importString);
      if (!this._recreateUsingBaseGraph(baseGraph)) {
        return null;
      }  // no changes
    } else if (importType == 'invitae') {
      var baseGraph = PedigreeImport.initFromInvitae(importString);
      if (!this._recreateUsingBaseGraph(baseGraph)) {
        return null;
      }  // no changes
    }

    //this._debugPrintAll("after");

    this.normalizeProband();

    var newNodes = this._getAllNodes();

    return {'new': newNodes, 'removed': removedNodes};
  },

  /**
   * The graph without layout helpers (no virtual nodes), as used to split and merge pedigrees.
   */
  toCollapsedSerialization: function () {
    this.stripUnusedProperties();
    this.normalizeProband();
    return JSON.parse(JSON.stringify(this.DG.GG.makeGWithCollapsedMultiRankEdges().serialize()));
  },

  /**
   * Replaces the pedigree with a split or merged one (see model/pedigreeSplitMerge.js) and
   * lays it out from scratch.
   */
  fromCollapsedSerialization: function (serializedGG) {
    var removedNodes = this._getAllNodes();
    var baseGraph = PedigreeImport.initFromPhenotipsInternal(serializedGG);
    if (!this._recreateUsingBaseGraph(baseGraph)) {
      throw 'unable to lay out the pedigree';
    }
    this.normalizeProband();
    this.DG.invalidateHiddenNodes && this.DG.invalidateHiddenNodes();
    return {'new': this._getAllNodes(), 'removed': removedNodes};
  },

  getPathToParents: function(v) {
    // returns an array with two elements: path to parent1 (excluding v) and path to parent2 (excluding v):
    // [ [virtual_node_11, ..., virtual_node_1n, parent1], [virtual_node_21, ..., virtual_node_2n, parent21] ]
    return this.DG.GG.getPathToParents(v);
  },

  //=============================================================

  // suggestedRanks: when provided, attempt to use the suggested rank for all nodes,
  //                 in order to keep the new layout as close as possible to the previous layout
  _recreateUsingBaseGraph: function (baseGraph, suggestedRanks) {
    if (baseGraph && this._focusMode) {
      baseGraph._focusMode = { personId: this._focusMode.personId, maxDegree: this._focusMode.maxDegree };
    }
    try {
      var newDG = new PositionedGraph( baseGraph,
        this.DG.horizontalPersonSeparationDist,
        this.DG.horizontalRelSeparationDist,
        this.DG.maxInitOrderingBuckets,
        this.DG.maxOrderingIterations,
        this.DG.maxXcoordIterations,
        false,
        suggestedRanks );
    } catch (e) {
      return false;
    }

    this.DG          = newDG;
    if (this._focusMode && !this.DG._isRealPerson(this._focusMode.personId)) {
      this._focusMode = null;
    }
    this.DG.setFocusMode(this._focusMode);
    this._heuristics = new Heuristics( this.DG );

    //this._debugPrintAll("before improvement");
    this._heuristics.improvePositioning();
    //this._debugPrintAll("after improvement");

    return true;
  },

  _insertVertex: function (type, properties, edgeWeights, inedge, outedge, insertRank, insertOrder) {
    // all nodes are connected to some other node, so either inedge or outedge should be given
    if (inedge === null && outedge === null) {
      throw 'Assertion failed: each node should be connected to at least one other node';
    }
    if (inedge !== null && outedge !== null) {
      throw 'Assertion failed: not clear which edge crossing to optimize, can only insert one edge';
    }

    var inedges  = (inedge  !== null) ? [inedge]  : [];
    var outedges = (outedge !== null) ? [outedge] : [];

    var newNodeId = this.DG.GG.insertVertex(type, properties, edgeWeights, inedges, outedges);

    // note: the graph may be inconsistent at this point, e.g. there may be childhubs with
    // no relationships or relationships without any people attached

    if (insertRank == 0) {
      for (var i = 0; i < this.DG.ranks.length; i++) {
        this.DG.ranks[i]++;
      }
      this.DG.maxRank++;

      this.DG.order.insertRank(1);

      insertRank = 1;
    } else if (insertRank > this.DG.maxRank) {
      this.DG.maxRank = insertRank;
      this.DG.order.insertRank(insertRank);
    }

    this.DG.ranks.splice(newNodeId, 0, insertRank);

    this.DG.order.insertAndShiftAllIdsAboveVByOne(newNodeId, insertRank, insertOrder);

    // update positions
    this.DG.positions.splice( newNodeId, 0, -Infinity );  // temporary position: will move to the correct location and shift other nodes below

    var nodeToKeepEdgeStraightTo = (inedge != null) ? inedge : outedge;
    if (properties && (properties.isVirtualParent || properties.isVirtualDummyChild)) {
      this.DG.positions[newNodeId] = this.DG.positions[nodeToKeepEdgeStraightTo];
    } else {
      this._heuristics.moveToCorrectPositionAndMoveOtherNodesAsNecessary( newNodeId, nodeToKeepEdgeStraightTo );
    }

    return newNodeId;
  },

  _updateauxiliaryStructures: function(ranksBefore, rankYBefore) {
    var timer = new Timer();

    // update vertical levels
    this.DG.vertLevel = this.DG.positionVertically();
    this.DG.rankY     = this.DG.computeRankY(ranksBefore, rankYBefore);

    // update ancestors
    this.updateAncestors();

    timer.printSinceLast('=== Vertical spacing + ancestors runtime: ');
  },

  _getAllNodes: function (minID, maxID) {
    var nodes = [];
    var minID = minID ? minID : 0;
    var maxID = maxID ? Math.min( maxID, this.DG.GG.getMaxRealVertexId()) : this.DG.GG.getMaxRealVertexId();
    for (var i = minID; i <= maxID; i++) {
      if ( this.DG.GG.type[i] == BaseGraph.TYPE.PERSON || this.DG.GG.type[i] == BaseGraph.TYPE.RELATIONSHIP ) {
        nodes.push(i);
      }
    }
    return nodes;
  },

  _findMovedNodes: function (maxOldID, positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore, consangrBefore) {

    // TODO: some heuristics cause this behaviour. Easy to fix by normalization, but better look into root cause later
    // normalize positions: if the leftmost coordinate is now greater than it was before
    // make the old leftmost node keep it's coordinate
    var oldMin = Math.min.apply( Math, positionsBefore );
    var newMin = Math.min.apply( Math, this.DG.positions );
    if (newMin > oldMin) {
      var oldMinNodeID = arrayIndexOf(positionsBefore, oldMin);
      var newMinValue  = (oldMinNodeID >= 0 && oldMinNodeID < this.DG.positions.length) ? this.DG.positions[oldMinNodeID] : newMin;
      var shiftAmount  = newMinValue - oldMin;

      for (var i = 0; i < this.DG.positions.length; i++) {
        this.DG.positions[i] -= shiftAmount;
      }
    }


    var result = {};
    for (var i = 0; i <= maxOldID; i++) {
      // this node was moved
      if (this.DG.GG.type[i] == BaseGraph.TYPE.RELATIONSHIP || this.DG.GG.type[i] == BaseGraph.TYPE.PERSON) {
        var rank = this.DG.ranks[i];
        //if (rank != ranksBefore[i]) {
        //    this._addNodeAndAssociatedRelationships(i, result, maxOldID);
        //    continue;
        //}
        if (rankYBefore && this.DG.rankY[rank] != rankYBefore[ranksBefore[i]]) {
          this._addNodeAndAssociatedRelationships(i, result, maxOldID);
          continue;
        }
        if (this.DG.positions[i] != positionsBefore[i]) {
          this._addNodeAndAssociatedRelationships(i, result, maxOldID);
          continue;
        }
        // or it is a relationship with a long edge - redraw just in case since long edges may have complicated curves around other nodes
        if (this.DG.GG.type[i] == BaseGraph.TYPE.RELATIONSHIP) {
          if (consangrBefore && (consangrBefore.hasOwnProperty(i) !== this.DG.consangr.hasOwnProperty(i))) {
            result[i] = true;
            continue;
          }
          var inEdges = this.DG.GG.getInEdges(i);
          if (inEdges[0] > this.DG.GG.maxRealVertexId || (inEdges.length > 1 && inEdges[1] > this.DG.GG.maxRealVertexId)) {
            result[i] = true;
            continue;
          }
          // check vertical positioning changes
          var parents = this.DG.GG.getParents(i);
          if (vertLevelsBefore.outEdgeVerticalLevel[parents[0]] !== undefined &&    // vertical levels may be outdated if multiple nodes were created in one batch
                        (parents.length < 2 || vertLevelsBefore.outEdgeVerticalLevel[parents[1]] !== undefined)) {
            if (vertLevelsBefore.outEdgeVerticalLevel[parents[0]][i].verticalLevel !=  this.DG.vertLevel.outEdgeVerticalLevel[parents[0]][i].verticalLevel ||
                            (parents.length > 1 && vertLevelsBefore.outEdgeVerticalLevel[parents[1]][i].verticalLevel !=  this.DG.vertLevel.outEdgeVerticalLevel[parents[1]][i].verticalLevel)) {
              result[i] = true;
              continue;
            }
          }

          var childHub = this.DG.GG.getRelationshipChildhub(i);
          if (vertLevelsBefore.childEdgeLevel[childHub] !== undefined && vertLevelsBefore.childEdgeLevel[childHub] != this.DG.vertLevel.childEdgeLevel[childHub]) {
            result[i] = true;
            continue;
          }
        }
      }
    }

    var resultArray = [];
    for (var node in result) {
      if (result.hasOwnProperty(node)) {
        resultArray.push(parseInt(node));
      }
    }

    return resultArray;
  },

  _addNodeAndAssociatedRelationships: function ( node, addToSet, maxOldID ) {
    addToSet[node] = true;
    if (this.DG.GG.type[node] != BaseGraph.TYPE.PERSON) {
      return;
    }

    var inEdges = this.DG.GG.getInEdges(node);
    if (inEdges.length > 0) {
      var parentChildhub     = inEdges[0];
      var parentRelationship = this.DG.GG.getInEdges(parentChildhub)[0];
      if (parentRelationship <= maxOldID) {
        addToSet[parentRelationship] = true;
      }
    }

    var outEdges = this.DG.GG.getOutEdges(node);
    for (var i = 0; i < outEdges.length; i++) {
      if (outEdges[i] <= maxOldID) {
        addToSet[ outEdges[i] ] = true;
      }
    }
  },

  //=============================================================

  _addMultiRankEdge: function ( personId, relationshipId, _weight ) {
    var weight = _weight ? _weight : 1.0;

    var rankPerson       = this.DG.ranks[personId];
    var rankRelationship = this.DG.ranks[relationshipId];

    if (rankPerson > rankRelationship - 2) {
      throw 'Assertion failed: attempt to make a multi-rank edge between non-multirank ranks';
    }

    var otherpartner   = this.DG.GG.getInEdges(relationshipId)[0];

    var order_person   = this.DG.order.vOrder[personId];
    var order_rel      = this.DG.order.vOrder[relationshipId];

    var x_person       = this.DG.positions[otherpartner];
    var x_relationship = this.DG.positions[relationshipId];

    var prevPieceOrder = (x_person < x_relationship) ? (order_rel+1) : order_rel;
    var prevPieceId    = this._insertVertex(BaseGraph.TYPE.VIRTUALEDGE, {}, weight, null, relationshipId, rankRelationship, prevPieceOrder);

    // TODO: an algorithm which optimizes the entire edge placement globally (not one piece at a time)

    var rankNext = rankRelationship;
    while (--rankNext > rankPerson) {

      var prevNodeX = this.DG.positions[prevPieceId];
      var orderToMakeEdgeStraight = this.DG.order.order[rankNext].length;
      for (var o = 0; o < this.DG.order.order[rankNext].length; o++) {
        if (this.DG.positions[this.DG.order.order[rankNext][o]] >= prevNodeX) {
          orderToMakeEdgeStraight = o;
          break;
        }
      }


      prevPieceId = this._insertVertex(BaseGraph.TYPE.VIRTUALEDGE, {}, weight, null, prevPieceId, rankNext, orderToMakeEdgeStraight);
    }

    //connect last piece with personId
    this.DG.GG.addEdge(personId, prevPieceId, weight);
  },


  //=============================================================

  _findBestInsertPosition: function ( rank, edgeToV, preferLeft, _fromOrder, _toOrder ) {
    // note: does not assert that the graph satisfies all the assumptions in BaseGraph.validate()

    if (rank == 0 || rank > this.DG.maxRank) {
      return 0;
    }

    // find the order on rank 'rank' to insert a new vertex so that the edge connecting this new vertex
    // and vertex 'edgeToV' crosses the smallest number of edges.
    var edgeToRank      = this.DG.ranks[ edgeToV ];
    var edgeToOrder     = this.DG.order.vOrder[edgeToV];

    if (edgeToRank == rank) {
      if (this.isPerson(edgeToV)) {
        return this._findBestRelationshipPosition( edgeToV, preferLeft );
      } else if (this.isRelationship(edgeToV)) {
        return edgeToOrder;
      }
    }

    var bestInsertOrder  = 0;
    var bestCrossings    = Infinity;
    var bestDistance     = Infinity;

    var crossingChildhubEdgesPenalty = false;
    if (this.DG.GG.type[edgeToV] == BaseGraph.TYPE.CHILDHUB) {
      crossingChildhubEdgesPenalty = true;
    }

    var desiredOrder = 0;

    var edgeToX = this.DG.positions[edgeToV];
    for (var o = 0; o < this.DG.order.order[rank].length; o++) {
      var uAtPos = this.DG.order.order[rank][o];
      var uX     = this.DG.positions[uAtPos];
      if (uX < edgeToX) {
        desiredOrder = o+1;
      } else {
        break;
      }
    }

    // when inserting children below childhubs: next to other children
    if (this.DG.GG.type[edgeToV] == BaseGraph.TYPE.CHILDHUB && rank > edgeToRank && this.DG.GG.getOutEdges(edgeToV).length > 0) {
      desiredOrder = this._findRightmostChildPosition(edgeToV) + 1;
    }

    var fromOrder = _fromOrder ? Math.max(_fromOrder,0) : 0;
    var toOrder   = _toOrder   ? Math.min(_toOrder,this.DG.order.order[rank].length) : this.DG.order.order[rank].length;
    for (var o = fromOrder; o <= toOrder; o++) {

      // make sure not inserting inbetween some twins
      if (o > 0 && o < this.DG.order.order[rank].length) {
        // skip virtual edges which may appear between twins
        var leftNodePos = o-1;
        while (leftNodePos > 0 && this.DG.GG.isVirtual(this.DG.order.order[rank][leftNodePos])) {
          leftNodePos--;
        }
        var rightNodePos = o;
        while (rightNodePos < this.DG.order.order[rank].length-1 && this.DG.GG.isVirtual(this.DG.order.order[rank][rightNodePos])) {
          rightNodePos--;
        }
        var nodeToTheLeft  = this.DG.order.order[rank][leftNodePos];
        var nodeToTheRight = this.DG.order.order[rank][rightNodePos];

        if (this.isPerson(nodeToTheLeft) && this.isPerson(nodeToTheRight)) {
          var rel1 = this.DG.GG.getProducingRelationship(nodeToTheLeft);
          var rel2 = this.DG.GG.getProducingRelationship(nodeToTheRight);
          if (rel1 == rel2) {
            var twinGroupId1 = this.DG.GG.getTwinGroupId(nodeToTheLeft);
            var twinGroupId2 = this.DG.GG.getTwinGroupId(nodeToTheRight);
            if (twinGroupId1 !== null && twinGroupId1 == twinGroupId2) {
              continue;
            }
          }
        }
      }

      var numCrossings = this._edgeCrossingsByFutureEdge( rank, o - 0.5, edgeToRank, edgeToOrder, crossingChildhubEdgesPenalty, edgeToV );


      if ( numCrossings < bestCrossings ||                           // less crossings
                 (numCrossings == bestCrossings && Math.abs(o - desiredOrder) <= bestDistance )   // closer to desired position
      ) {
        bestInsertOrder = o;
        bestCrossings   = numCrossings;
        bestDistance    = Math.abs(o - desiredOrder);
      }
    }

    return bestInsertOrder;
  },

  _findRightmostChildPosition: function ( vertex ) {
    var childrenInfo = this._heuristics.analizeChildren(vertex);
    return childrenInfo.rightMostChildOrder;
  },

  _edgeCrossingsByFutureEdge: function ( newVRank, newVOrder, existingURank, existingUOrder, crossingChildhubEdgesPenalty, existingU ) {
    // Note: newVOrder is expected to be a number between two existing orders, or higher than all, or lower than all

    // counts how many existing edges a new edge from given rank&order to given rank&order would cross
    // if order is an integer, it is assumed it goes form an existing vertex
    // if order is inbetween two integers, it is assumed it is the position used for a new-to-be-inserted vertex

    // for simplicity (to know if we need to check outEdges or inEdges) get the edge in the correct direction
    // (i.e. from lower ranks to higher ranks)
    var rankFrom  = Math.min( newVRank, existingURank );
    var rankTo    = Math.max( newVRank, existingURank );
    var orderFrom = (newVRank < existingURank) ? newVOrder : existingUOrder;
    var orderTo   = (newVRank < existingURank) ? existingUOrder : newVOrder;

    // for better penalty computation handle the special case of adding a new child to an existing childhub
    var vSibglingInfo = undefined;
    if (this.DG.GG.isChildhub(existingU) && (newVRank > existingURank) &&
            this.DG.GG.getOutEdges(existingU).length > 0) {
      vSibglingInfo = this._heuristics.analizeChildren(existingU);

      if (vSibglingInfo.numWithTwoPartners < vSibglingInfo.orderedChildren.length) {
        // need to insert new node next to a sibling
        var okPosition = false;
        if (newVOrder > 0) {                                         // check left neighbour
          var leftNeighbour = this.DG.order.order[newVRank][ Math.floor(newVOrder)];
          var neighbourInEdges = this.DG.GG.getInEdges(leftNeighbour);
          if (neighbourInEdges.length == 1 && neighbourInEdges[0] == existingU) {
            okPosition = true;  // left neighbour is a sibling
          }
        }
        if (newVOrder < this.DG.order.order[newVRank].length - 1) {  // check right neighbour
          var rightNeighbour = this.DG.order.order[newVRank][ Math.ceil(newVOrder)];
          var neighbourInEdges = this.DG.GG.getInEdges(rightNeighbour);
          if (neighbourInEdges.length == 1 && neighbourInEdges[0] == existingU) {
            okPosition = true;  // right neighbour is a sibling
          }
        }
        if (!okPosition) {
          return Infinity;
        }
      }
    }

    var crossings = 0;

    if (rankFrom == rankTo) {
      return 0;
    }

    // For multi-rank edges, crossing occurs if either
    // 1) there is an edge going from rank[v]-ranked vertex with a smaller order
    //     than v to a rank[targetV]-ranked vertex with a larger order than targetV
    // 2) there is an edge going from rank[v]-ranked vertex with a larger order
    //     than v to a rank[targetV]-ranked vertex with a smaller order than targetV

    var verticesAtRankTo = this.DG.order.order[ rankTo ];

    for (var ord = 0; ord < verticesAtRankTo.length; ord++) {
      if ( ord == orderTo ) {
        continue;
      }

      var vertex = verticesAtRankTo[ord];

      var inEdges = this.DG.GG.getInEdges(vertex);
      var len     = inEdges.length;

      for (var j = 0; j < len; j++) {
        var target = inEdges[j];

        var penalty = 1;
        if (crossingChildhubEdgesPenalty && this.DG.GG.isChildhub(target)) {
          // don't want to insert a node inbetween siblings
          penalty = 100000;
          // ...unless siblings of the inserted node are already inbetween those siblings:
          if (vSibglingInfo) {
            var targetChildren = this._heuristics.analizeChildren(target);

            if (targetChildren.leftMostChildOrder < vSibglingInfo.rightMostChildOrder &&
                            targetChildren.rightMostChildOrder > vSibglingInfo.leftMostChildOrder) {
              penalty = 1;
            }
          }
        }

        var orderTarget = this.DG.order.vOrder[target];
        var rankTarget  = this.DG.ranks[target];

        if (rankTarget == rankTo) {
          if ( ord < orderTo && orderTarget > orderTo ||
                         ord > orderTo && orderTarget < orderTo ) {
            crossings += 2;
          }
        } else {
          if (ord < orderTo && orderTarget > orderFrom ||
                        ord > orderTo && orderTarget < orderFrom ) {
            crossings += penalty;
          }
        }
      }
    }

    // try not to insert between a node and it's relationship
    // (for that only need check edges on the insertion rank)
    var verticesAtNewRank = this.DG.order.order[ newVRank ];
    for (var ord = 0; ord < verticesAtNewRank.length; ord++) {
      if ( ord == newVOrder ) {
        continue;
      }

      var vertex = verticesAtNewRank[ord];

      var outEdges = this.DG.GG.getOutEdges(vertex);
      var len      = outEdges.length;

      for (var j = 0; j < len; j++) {
        var target = outEdges[j];

        var orderTarget = this.DG.order.vOrder[target];
        var rankTarget  = this.DG.ranks[target];

        if (rankTarget == newVRank) {
          if ( newVOrder < ord && newVOrder > orderTarget ||
                         newVOrder > ord && newVOrder < orderTarget ) {
            crossings += 0.1;
          }
        }
      }
    }


    return crossings;
  },

  _findBestSingleParentPosition: function ( v, preferLeft ) {
    var vOrder = this.DG.order.vOrder[v];
    var isTwin = (this.DG.GG.getTwinGroupId(v) != null);
    if (isTwin) {
      return this._findBestRelationshipPosition(v, preferLeft);
    }
    var partnerInfo = this.DG._findLeftAndRightPartners(v);
    var isSingleRel = function(rel) {
      return this.DG.GG.isRelationship(rel) && this.DG.GG.getInEdges(rel).length == 1;
    }.bind(this);
    var numLeftOf  = partnerInfo.leftPartners.filter(function(r) { return !isSingleRel(r); }).length;
    var numRightOf = partnerInfo.rightPartners.filter(function(r) { return !isSingleRel(r); }).length;
    if (numLeftOf == 0 && (preferLeft || numRightOf > 0)) {
      return vOrder;
    }
    return vOrder + 1;
  },

  _findBestRelationshipPosition: function ( v, preferLeft, u ) {
    // Handles two different cases:
    // 1) both partners are given ("v" and "u"). Then need to insert between v and u
    // 2) only one partner is given ("v"). Then given the choice prefer the left side if "preferleft" is true

    var rank   = this.DG.ranks[v];
    var orderR = this.DG.order.order[rank];
    var isTwin = (this.DG.GG.getTwinGroupId(v) != null);
    var vOrder = this.DG.order.vOrder[v];

    var isSingleRel = function(rel) {
      return this.DG.GG.isRelationship(rel) && this.DG.GG.getInEdges(rel).length == 1;
    }.bind(this);

    var penaltyBelow    = [];
    var penaltySameRank = [];
    for (var o = 0; o <= orderR.length; o++) {
      penaltyBelow[o]    = 0;
      penaltySameRank[o] = 0;
    }

    // for each order on "rank" compute heuristic penalty for inserting a node before that order
    // based on the structure of nodes below
    for (var o = 0; o < orderR.length; o++) {
      var node = orderR[o];
      if (!this.isRelationship(node)) {
        continue;
      }
      var childrenInfo = this._heuristics.analizeChildren(node);

      // TODO: do a complete analysis without any heuristics
      if (childrenInfo.leftMostHasLParner)  {
        penaltyBelow[o]   += 1; penaltyBelow[o-1] += 0.25; 
      }   // 0.25 is just a heuristic estimation of how busy the level below is.
      if (childrenInfo.rightMostHasRParner) {
        penaltyBelow[o+1] += 1; penaltyBelow[o+2] += 0.25; 
      }
    }

    // for each order on "rank" compute heuristic penalty for inserting a node before that order
    // based on the edges on that rank
    for (var o = 0; o < orderR.length; o++) {
      var node = orderR[o];
      if (!this.isRelationship(node)) {
        continue;
      }

      var relOrder = this.DG.order.vOrder[node];

      var parents = this.DG.GG.getInEdges(node);

      for (var p = 0; p < parents.length; p++) {
        var parent = parents[p];
        if (parent != v && this.DG.ranks[parent] == rank && parent != u) {
          var parentOrder = this.DG.order.vOrder[parent];

          var from = (parentOrder > relOrder) ? relOrder + 1 : parentOrder + 1;
          var to   = (parentOrder > relOrder) ? parentOrder : relOrder;
          for (var j = from; j <= to; j++) {
            penaltySameRank[j] = Infinity;
          }
        }
      }
    }

    // add penalties for crossing child-to-parent lines, and forbid inserting inbetween twin nodes
    for (var o = 0; o < orderR.length; o++) {
      if (o == vOrder) {
        continue;
      }

      var node = orderR[o];
      if (!this.isPerson(node)) {
        continue;
      }
      var allTwins = this.getAllTwinsSortedByOrder(node);

      // forbid inserting inbetween twins
      if (allTwins.length > 1) {
        var leftMostTwinOrder  = this.DG.order.vOrder[ allTwins[0] ];
        var rightMostTwinOrder = this.DG.order.vOrder[ allTwins[allTwins.length-1] ];
        for (var j = leftMostTwinOrder+1; j <= rightMostTwinOrder; j++) {
          penaltySameRank[j] = Infinity;
        }
        o = rightMostTwinOrder; // skip thorugh all other twins in this group
      }

      // penalty for crossing peron-to-parent line
      if (this.DG.GG.getProducingRelationship(node) != null) {
        if (o < vOrder) {
          for (var j = 0; j <= o; j++) {
            penaltySameRank[j]++;
          }
        } else {
          for (var j = o+1; j <= orderR.length; j++) {
            penaltySameRank[j]++;
          }
        }
      }
    }


    if (u === undefined) {
      // Single-parent relationships of v are drawn directly on v (at v's x-coordinate).
      // Keep v and its adjacent single-parent relationships together as a contiguous bundle
      // [leftEdge .. rightEdge - 1], so new 2-parent relationships are inserted outside the bundle.
      var leftEdge = vOrder;
      while (leftEdge > 0 && isSingleRel(orderR[leftEdge - 1]) && this.DG.GG.getInEdges(orderR[leftEdge - 1])[0] == v) {
        leftEdge--;
      }
      var rightEdge = vOrder + 1;
      while (rightEdge < orderR.length && isSingleRel(orderR[rightEdge]) && this.DG.GG.getInEdges(orderR[rightEdge])[0] == v) {
        rightEdge++;
      }

      if (preferLeft && leftEdge == 0) {
        return 0;
      }

      var partnerInfo = this.DG._findLeftAndRightPartners(v);
      var numLeftOf   = partnerInfo.leftPartners.filter(function(r) { return !isSingleRel(r); }).length;
      var numRightOf  = partnerInfo.rightPartners.filter(function(r) { return !isSingleRel(r); }).length;

      // Note: given everything else being equal, prefer the right side - to move fewer nodes


      if (!isTwin && numLeftOf  == 0 && (preferLeft || numRightOf > 0) ) {
        return leftEdge;
      }
      if (!isTwin && numRightOf == 0 )                                   {
        return rightEdge;
      }

      var bestPosition = rightEdge;
      var bestPenalty  = Infinity;
      for (var o = 0; o <= orderR.length; o++) {
        if (o > leftEdge && o < rightEdge) {
          continue;
        }
        var penalty = penaltyBelow[o] + penaltySameRank[o];
        if (o <= leftEdge) {
          penalty += numLeftOf + (leftEdge - o);      // o == leftEdge  => insert immediately to the left of bundle, distance penalty = 0
          if (preferLeft) {
            penalty -= 0.5;
          }   // preferLeft => given equal penalty prefer left (0.5 is less than penalty diff due to other factors)
          else {
            penalty += 0.5;
          }   //
        } else {
          penalty += numRightOf + (o - rightEdge);    // o == rightEdge => insert immediately to the right of bundle, distance penalty = 0
        }

        if (penalty < bestPenalty) {
          bestPenalty  = penalty;
          bestPosition = o;
        }
      }
      return bestPosition;
    }

    // for simplicity, lets make sure v is to the left of u
    if (this.DG.order.vOrder[v] > this.DG.order.vOrder[u]) {
      var tmp = u;
      u       = v;
      v       = tmp;
    }

    var orderV = this.DG.order.vOrder[v];
    var orderU = this.DG.order.vOrder[u];

    var rightEdgeV = orderV + 1;
    while (rightEdgeV < orderU && isSingleRel(orderR[rightEdgeV]) && this.DG.GG.getInEdges(orderR[rightEdgeV])[0] == v) {
      rightEdgeV++;
    }
    var leftEdgeU = orderU;
    while (leftEdgeU > rightEdgeV && isSingleRel(orderR[leftEdgeU - 1]) && this.DG.GG.getInEdges(orderR[leftEdgeU - 1])[0] == u) {
      leftEdgeU--;
    }

    var partnerInfoV   = this.DG._findLeftAndRightPartners(v);
    var rightPartnersV = partnerInfoV.rightPartners.filter(function(r) { return !isSingleRel(r); });
    var numRightOf     = rightPartnersV.length;
    var partnerInfoU   = this.DG._findLeftAndRightPartners(u);
    var leftPartnersU  = partnerInfoU.leftPartners.filter(function(r) { return !isSingleRel(r); });
    var numLeftOf      = leftPartnersU.length;

    if (numRightOf == 0 && numLeftOf > 0)  {
      return rightEdgeV;
    }
    if (numRightOf > 0  && numLeftOf == 0) {
      return leftEdgeU;
    }

    var bestPosition = rightEdgeV;
    var bestPenalty  = Infinity;
    for (var o = rightEdgeV; o <= leftEdgeU; o++) {
      var penalty = penaltyBelow[o] + penaltySameRank[o];

      for (var p = 0; p < rightPartnersV.length; p++) {
        var partner = rightPartnersV[p];
        if (o <= this.DG.order.vOrder[partner]) {
          penalty++;
        }
      }
      for (var p = 0; p < leftPartnersU.length; p++) {
        var partner = leftPartnersU[p];
        if (o > this.DG.order.vOrder[partner]) {
          penalty++;
        }
      }


      if (penalty <= bestPenalty) {
        bestPenalty  = penalty;
        bestPosition = o;
      }
    }
    return bestPosition;
  },

  //=============================================================

  _getAllPersonsOfGenders: function (validGendersSet) {
    // all person nodes whose gender matches one of genders in the validGendersSet array

    // validate input genders
    for (var i = 0; i < validGendersSet.length; i++) {
      validGendersSet[i] = validGendersSet[i].toLowerCase();
      if (validGendersSet[i] != 'u' && validGendersSet[i] != 'm' && validGendersSet[i] != 'f') {
        throw 'Invalid gender: ' + validGendersSet[i];
      }
    }

    var result = [];

    for (var i = 0; i <= this.DG.GG.getMaxRealVertexId(); i++) {
      if (!this.isPerson(i)) {
        continue;
      }
      var gender = this.getProperties(i)['gender'].toLowerCase();
      if (arrayContains(validGendersSet, gender)) {
        result.push(i);
      }
    }

    return result;
  }
};


var Heuristics = function( drawGraph ) {
  this.DG = drawGraph;
};

Heuristics.prototype = {

  swapPartnerToBringToSideIfPossible: function ( personId ) {
    // attempts to swap this person with it's existing partner if the swap makes the not-yet-parnered
    // side of the person on the side which favours child insertion (e.g. the side where the child closest
    // to the side has no parners)

    if (this.DG.GG.getTwinGroupId(personId) !== null) {
      return;
    }  // there is a separate heuristic for twin rearrangements

    var rank  = this.DG.ranks[personId];
    var order = this.DG.order.vOrder[personId];

    if (order == 0 || order == this.DG.order.order[rank].length - 1) {
      return;
    } // node on one of the sides: can do well without nay swaps

    var parnetships = this.DG.GG.getAllRelationships(personId);
    if (parnetships.length != 1) {
      return;
    }    // only if have exactly one parner
    var relationship = parnetships[0];
    var relOrder     = this.DG.order.vOrder[relationship];

    var partners  = this.DG.GG.getParents(relationship);
    if (partners.length < 2) {
      return;
    }  // single-parent relationship, no partner to swap
    var partnerId = (partners[0] == personId) ? partners[1] : partners[0];  // the only partner of personId
    var parnerOutEdges = this.DG.GG.getOutEdges(partnerId);
    if (parnerOutEdges.length != 1) {
      return;
    }  // only if parner also has exactly one parner (which is personId)

    if (this.DG.ranks[personId] != this.DG.ranks[partnerId]) {
      return;
    } // different ranks, heuristic does not apply

    var partnerOrder = this.DG.order.vOrder[partnerId];
    if (partnerOrder != order - 2 && partnerOrder != order + 2) {
      return;
    }  // only if next to each other

    // if both have parents do not swap so that parent edges are not crossed
    if (this.DG.GG.getInEdges(personId).length != 0 &&
            this.DG.GG.getInEdges(partnerId).length != 0 ) {
      return;
    }

    var childhubId = this.DG.GG.getOutEdges(relationship)[0]; // <=> getRelationshipChildhub(relationship)
    var children   = this.DG.GG.getOutEdges(childhubId);

    if (children.length == 0) {
      return;
    }

    // TODO: count how many edges will be crossed in each case and also swap if we save a few crossings?

    // idea:
    // if (to the left  of parner && leftmostChild  has parner to the left  && rightmostchid has no parner to the right) -> swap
    // if (to the right of parner && rightmostChild has parner to the right && leftmostchid  has no parner to the left) -> swap

    var toTheLeft = (order < partnerOrder);

    var childrenPartners = this.analizeChildren(childhubId);

    if ( (toTheLeft  && childrenPartners.leftMostHasLParner  && !childrenPartners.rightMostHasRParner) ||
             (!toTheLeft && childrenPartners.rightMostHasRParner && !childrenPartners.leftMostHasLParner) ||
             (order == 2 && childrenPartners.rightMostHasRParner) ||
             (order == this.DG.order.order[rank].length - 3 && childrenPartners.leftMostHasLParner) ) {
      this.swapPartners( personId, partnerId, relationship );  // updates orders + positions
    }
  },

  swapTwinsToBringToSideIfPossible: function( personId ) {
    var twinGroupId = this.DG.GG.getTwinGroupId(personId);
    if (twinGroupId === null) {
      return;
    }

    //TODO
  },

  analizeChildren: function (childhubId) {
    if (this.DG.GG.isRelationship(childhubId)) {
      childhubId = this.DG.GG.getOutEdges(childhubId)[0];
    }

    if (!this.DG.GG.isChildhub(childhubId)) {
      throw 'Assertion failed: applying analizeChildren() not to a childhub';
    }

    var children = this.DG.GG.getOutEdges(childhubId);

    if (children.length == 0) {
      return;
    }

    var havePartners        = {};
    var numWithPartners     = 0;
    var numWithTwoPartners  = 0;
    var leftMostChildId     = undefined;
    var leftMostChildOrder  = Infinity;
    var leftMostHasLParner  = false;
    var rightMostChildId    = undefined;
    var rightMostChildOrder = -Infinity;
    var rightMostHasRParner = false;
    for (var i = 0; i < children.length; i++) {
      var childId = children[i];
      var order   = this.DG.order.vOrder[childId];

      if (order < leftMostChildOrder) {
        leftMostChildId    = childId;
        leftMostChildOrder = order;
        leftMostHasLParner = this.hasParnerBetweenOrders(childId, 0, order-1);  // has partner to the left
      }
      if (order > rightMostChildOrder) {
        rightMostChildId    = childId;
        rightMostChildOrder = order;
        rightMostHasRParner = this.hasParnerBetweenOrders(childId, order+1, Infinity);  // has partner to the right
      }
      if (this.DG.GG.getOutEdges(childId).length > 0) {
        havePartners[childId] = true;
        numWithPartners++;
        if (this.DG.GG.getOutEdges(childId).length > 1) {
          numWithTwoPartners++;
        }
      }
    }

    var orderedChildren = this.DG.order.sortByOrder(children);

    return {'leftMostHasLParner' : leftMostHasLParner,
      'leftMostChildId'    : leftMostChildId,
      'leftMostChildOrder' : leftMostChildOrder,
      'rightMostHasRParner': rightMostHasRParner,
      'rightMostChildId'   : rightMostChildId,
      'rightMostChildOrder': rightMostChildOrder,
      'withPartnerSet'     : havePartners,
      'numWithPartners'    : numWithPartners,
      'numWithTwoPartners' : numWithTwoPartners,
      'orderedChildren'    : orderedChildren };
  },

  hasParnerBetweenOrders: function( personId, minOrder, maxOrder ) {
    var rank  = this.DG.ranks[personId];
    var order = this.DG.order.vOrder[personId];

    var outEdges = this.DG.GG.getOutEdges(personId);

    for (var i = 0; i < outEdges.length; i++ ) {
      var relationship = outEdges[i];
      var relRank      = this.DG.ranks[relationship];
      if (relRank != rank) {
        continue;
      }

      var relOrder = this.DG.order.vOrder[relationship];
      if (relOrder >= minOrder && relOrder <= maxOrder) {
        return true;
      }
    }

    return false;
  },

  swapPartners: function( partner1, partner2, relationshipId) {
    var rank = this.DG.ranks[partner1];
    if (this.DG.ranks[partner2] != rank || this.DG.ranks[relationshipId] != rank) {
      throw 'Assertion failed: swapping nodes of different ranks';
    }

    var order1   = this.DG.order.vOrder[partner1];
    var order2   = this.DG.order.vOrder[partner2];
    var orderRel = this.DG.order.vOrder[relationshipId];

    // normalize: partner1 always to the left pf partner2, relationship in the middle
    if (order1 > order2) {
      var tmpOrder = order1;
      var tmpId    = partner1;
      order1   = order2;
      partner1 = partner2;
      order2   = tmpOrder;
      partner2 = tmpId;
    }

    if ( (order1 + 1) != orderRel || (orderRel + 1) != order2 ) {
      return;
    }

    this.DG.order.exchange(rank, order1, order2);

    var widthDecrease = this.DG.GG.getVertexWidth(partner1) - this.DG.GG.getVertexWidth(partner2);

    var pos2 = this.DG.positions[partner2];
    this.DG.positions[partner2] = this.DG.positions[partner1];
    this.DG.positions[partner1] = pos2 - widthDecrease;
    this.DG.positions[relationshipId] -= widthDecrease;
  },

  moveSiblingPlusPartnerToOrder: function ( personId, partnerId, partnershipId, newOrder) {
    // transforms this
    //   [partnerSibling1 @ newOrder] ... [partnerSiblingN] [person]--[*]--[partner]
    // into
    //   [person @ newOrder]--[*]--[partner] [partnerSibling1] ... [partnerCiblingN]
    //
    // assumes 1. there are no relationship nodes between partnershipId & newOrder
    //         2. when moving left, partner is the rightmost node of the 3 given,
    //            when moving right partner is the leftmost node of the 3 given

    var rank         = this.DG.ranks[partnerId];
    var partnerOrder = this.DG.order.vOrder[partnerId];
    var personOrder  = this.DG.order.vOrder[personId];
    var relOrder     = this.DG.order.vOrder[partnershipId];

    var moveOrders = newOrder - personOrder;

    var moveDistance  = this.DG.positions[this.DG.order.order[rank][newOrder]] - this.DG.positions[personId];

    var moveRight     = (newOrder > personOrder);
    var firstSibling  = moveRight ? this.DG.order.order[rank][personOrder + 1] : this.DG.order.order[rank][personOrder - 1];
    var moveOtherDist = this.DG.positions[firstSibling] - this.DG.positions[partnerId];


    this.DG.order.move(rank, personOrder,  moveOrders);
    this.DG.order.move(rank, relOrder,     moveOrders);
    this.DG.order.move(rank, partnerOrder, moveOrders);


    this.DG.positions[personId]      += moveDistance;
    this.DG.positions[partnerId]     += moveDistance;
    this.DG.positions[partnershipId] += moveDistance;

    var minMovedOrder = moveRight ?  partnerOrder : newOrder + 3;
    var maxMovedOrder = moveRight ?  newOrder - 3 : partnerOrder;
    for (var o = minMovedOrder; o <= maxMovedOrder; o++) {
      var node = this.DG.order.order[rank][o];
      this.DG.positions[node] -= moveOtherDist;
    }
  },

  swapBeforeParentsToBringToSideIfPossible: function ( personId ) {
    // used to swap this node AND its only partner to bring the two to the side to clear
    // space above for new parents of this node

    // 1. check that we have exactly one partner and it has parents - if not nothing to move
    var parnetships = this.DG.GG.getAllRelationships(personId);
    if (parnetships.length != 1) {
      return;
    }
    var relationshipId = parnetships[0];

    var partners  = this.DG.GG.getParents(relationshipId);
    if (partners.length < 2) {
      return;
    }  // single-parent relationship, no partner to swap
    var partnerId = (partners[0] == personId) ? partners[1] : partners[0];  // the only partner of personId
    if (this.DG.GG.getInEdges(partnerId).length == 0) {
      return;
    } // partner has no parents!

    if (this.DG.ranks[personId] != this.DG.ranks[partnerId]) {
      return;
    } // different ranks, heuristic does not apply

    if (this.DG.GG.getOutEdges(partnerId).length > 1) {
      return;
    } // partner has multiple partnerships, too complicated

    var order        = this.DG.order.vOrder[personId];
    var partnerOrder = this.DG.order.vOrder[partnerId];
    if (partnerOrder != order - 2 && partnerOrder != order + 2) {
      return;
    }  // only if next to each other

    var toTheLeft = (order < partnerOrder);

    // 2. check where the partner stands among its siblings
    var partnerChildhubId   = this.DG.GG.getInEdges(partnerId)[0];
    if (!this.DG.GG.isChildhub(partnerChildhubId)) {
      return;
    }  // partner's parents are on another rank (long edge): too complicated for this heuristic
    var partnerSibglingInfo = this.analizeChildren(partnerChildhubId);

    //if (partnerSibglingInfo.orderedChildren.length == 1) return; // just one sibling, nothing to do
    if (partnerSibglingInfo.orderedChildren.length > 1) {
      // simple cases:  ...
      //                 |
      //       +---------+-----------|
      //       |                     |
      //   [sibling]--[personID]  [sibling]
      if (partnerSibglingInfo.leftMostChildId == partnerId) {
        if (!toTheLeft) {
          this.swapPartners( personId, partnerId, relationshipId );
        }
        return;
      }
      if (partnerSibglingInfo.rightMostChildId == partnerId) {
        if (toTheLeft) {
          this.swapPartners( personId, partnerId, relationshipId );
        }
        return;
      }
    }

    // ok, partner is in the middle => may need to move some nodes around to place personId in a
    //                                 position where parents can be inserted with least disturbance

    // 2. check how many partners partner's parents have. if both have more than one the case
    //    is too complicated and skip moving nodes around
    var partnerParents = this.DG.GG.getInEdges(this.DG.GG.getInEdges(partnerChildhubId)[0]);
    if (partnerParents.length == 0) {
      return;
    }
    // a single parent counts as both the left and the right one
    var otherParent = partnerParents.length > 1 ? partnerParents[1] : partnerParents[0];
    var order0 = this.DG.order.vOrder[partnerParents[0]];
    var order1 = this.DG.order.vOrder[otherParent];
    var leftParent  = (order0 > order1) ? otherParent : partnerParents[0];
    var rightParent = (order0 > order1) ? partnerParents[0] : otherParent;
    var numLeftPartners  = this.DG.GG.getOutEdges(leftParent).length;
    var numRightPartners = this.DG.GG.getOutEdges(rightParent).length;
    if (numLeftPartners > 1 && numRightPartners > 1) {
      return;
    }

    if (partnerSibglingInfo.orderedChildren.length == 1) {
      if (numLeftPartners == 1 && numRightPartners == 1) {
        // no need to move anything enywhere, we are fine as we are now
        return;
      }
      if (numLeftPartners == 1 && !toTheLeft) {
        this.swapPartners( personId, partnerId, relationshipId );
      }
      if (numRightPartners == 1 && toTheLeft) {
        this.swapPartners( personId, partnerId, relationshipId );
      }
      return; // the rest is for the case of multiple children
    }

    // 3. check how deep the tree below is.
    //    do nothing if any children have partners (too complicated for a heuristic)
    var childHubBelow = this.DG.GG.getRelationshipChildhub(relationshipId);
    var childrenInfo  = this.analizeChildren(childHubBelow);
    if (childrenInfo.numWithPartners > 0) {
      return;
    }  // too complicated for a heuristic

    // 4. ok, the tree below is not deep, partner is surrounded by siblings.
    //    check if we can move it right or left easily:
    //    move to the right iff: rightmostchild has no partners && rightParent has no partners
    //    move to the left iff: leftmostchild has no partners && leftParent has no partners
    if (numRightPartners == 1 && !partnerSibglingInfo.rightMostHasRParner) {
      for (var c = partnerSibglingInfo.orderedChildren.length - 1; c >= 0; c--) {
        var sibling = partnerSibglingInfo.orderedChildren[c];
        if (sibling == partnerId) {
          if (toTheLeft) {
            this.swapPartners( personId, partnerId, relationshipId );
          }
          this.moveSiblingPlusPartnerToOrder( personId, partnerId, relationshipId, partnerSibglingInfo.rightMostChildOrder);
          return;
        }
        if (partnerSibglingInfo.withPartnerSet.hasOwnProperty(sibling)) {
          break;
        } // does not work on this side
      }
    }
    if (numLeftPartners == 1 && !partnerSibglingInfo.leftMostHasLParner) {
      for (var c = 0; c < partnerSibglingInfo.orderedChildren.length; c++) {
        var sibling = partnerSibglingInfo.orderedChildren[c];
        if (sibling == partnerId) {
          if (!toTheLeft) {
            this.swapPartners( personId, partnerId, relationshipId );
          }
          this.moveSiblingPlusPartnerToOrder( personId, partnerId, relationshipId, partnerSibglingInfo.leftMostChildOrder);
          return;
        }
        if (partnerSibglingInfo.withPartnerSet.hasOwnProperty(sibling)) {
          break;
        } // does not work on this side
      }
    }
  },

  improvePositioning: function (ranksBefore, rankYBefore) {
    var timer = new Timer();

    // the graph was just edited: work out again which nodes belong to hidden branches
    this.DG.invalidateHiddenNodes();

    //var xcoord = new XCoord(this.DG.positions, this.DG);
    //this.DG.displayGraph(xcoord.xcoord, "pre-fix");

    //DEBUG: for testing how layout looks when multi-rank edges are not improved
    //this.DG.vertLevel = this.DG.positionVertically();
    //this.DG.rankY     = this.DG.computeRankY(ranksBefore, rankYBefore);
    //return;

    // given a finished positioned graph (asserts the graph is valid):
    //
    // 1. fix some display requirements, such as relationship lines always going to the right or left first before going down
    //
    // 2. fix some common layout imperfections, such as:
    //    A) the only relationship not right above the only child: can be fixed by
    //       a) moving the child, if possible without disturbiung other nodes
    //       b) moving relationship + one (or both, if possible) partners, if possible without disturbiung other nodes
    //    B) relationship not above one of it's children (preferably one in the middle) and not
    //       right in the midpoint between left and right child: can be fixed by
    //       a) moving relationship + both partners, if possible without disturbiung other nodes
    //    C) not nice long edge crossings (example pending) - TODO
    //    D) a relationship edge can be made shorter and bring two parts of the graph separated by the edge closer together
    //    E) after everything else try to center relationships between the partners (and move children accordingly)

    // 1) improve layout of multi-rank relationships:
    //    relationship lines should always going to the right or left first before going down
    var modified = false;
    for (var parent = 0; parent <= this.DG.GG.getMaxRealVertexId(); parent++) {
      if (!this.DG.GG.isPerson(parent)) {
        continue;
      }

      var rank  = this.DG.ranks[parent];
      var order = this.DG.order.vOrder[parent];

      var outEdges = this.DG.GG.getOutEdges(parent);

      var sameRankToTheLeft  = 0;
      var sameRankToTheRight = 0;

      var multiRankEdges = [];
      for (var i = 0; i < outEdges.length; i++) {
        var node = outEdges[i];
        if (this.DG.ranks[node] != rank) {
          multiRankEdges.push(node);
        } else {
          if (this.DG.order.vOrder[node] < order) {
            sameRankToTheLeft++;
          } else {
            sameRankToTheRight++;
          }
        }
      }
      if (multiRankEdges.length == 0) {
        continue;
      }

      // sort all by their xcoordinate if to the left of parent, and in reverse order if to the right of parent
      var _this = this;
      var byXcoord = function(v1,v2) {
        var rel1      = _this.DG.GG.downTheChainUntilNonVirtual(v1);
        var rel2      = _this.DG.GG.downTheChainUntilNonVirtual(v2);
        var position1 = _this.DG.positions[rel1];
        var position2 = _this.DG.positions[rel2];
        var parentPos = _this.DG.positions[parent];
        if (position1 >= parentPos && position2 >= parentPos) {
          return position1 < position2;
        } else {
          return position1 > position2;
        }
      };
      multiRankEdges.sort(byXcoord);


      for (var p = 0; p < multiRankEdges.length; p++) {

        var firstOnPath = multiRankEdges[p];

        var relNode = this.DG.GG.downTheChainUntilNonVirtual(firstOnPath);

        // replace the edge from parent to firstOnPath by an edge from parent to newNodeId and
        // from newNodeId to firstOnPath
        var weight = this.DG.GG.removeEdge(parent, firstOnPath);

        var newNodeId = this.DG.GG.insertVertex(BaseGraph.TYPE.VIRTUALEDGE, {}, weight, [parent], [firstOnPath]);

        this.DG.ranks.splice(newNodeId, 0, rank);

        var insertToTheRight = (this.DG.positions[relNode] < this.DG.positions[parent]) ? false : true;

        if (this.DG.positions[relNode] == this.DG.positions[parent]) {
          if (sameRankToTheRight > 0 && sameRankToTheLeft == 0 && multiRankEdges.length == 1) {
            insertToTheRight = false;  // only one long edge and only one other edge: insert on the other side regardless of anything else
          }
        }


        var parentOrder = this.DG.order.vOrder[parent]; // may have changed form what it was before due to insertions

        var newOrder = insertToTheRight ? parentOrder + 1 : parentOrder;
        if (insertToTheRight) {
          while (newOrder < this.DG.order.order[rank].length &&
                           this.DG.positions[firstOnPath] > this.DG.positions[ this.DG.order.order[rank][newOrder] ]) {
            newOrder++;
          }

          // fix common imperfection when this edge will cross a node-relationship edge. Testcase 4e covers this case.
          var toTheLeft  = this.DG.order.order[rank][newOrder-1];
          var toTheRight = this.DG.order.order[rank][newOrder];
          if (this.DG.GG.isRelationship(toTheLeft) && this.DG.GG.isPerson(toTheRight) &&
                        this.DG.GG.hasEdge(toTheRight, toTheLeft) && this.DG.GG.getOutEdges(toTheRight).length ==1 ) {
            newOrder++;
          }
          if (this.DG.GG.isRelationship(toTheRight) && this.DG.GG.isPerson(toTheLeft) &&
                        this.DG.GG.hasEdge(toTheLeft, toTheRight) && this.DG.GG.getOutEdges(toTheLeft).length ==1 ) {
            newOrder--;
          }
        } else {
          while (newOrder > 0 &&
                           this.DG.positions[firstOnPath] < this.DG.positions[ this.DG.order.order[rank][newOrder-1] ]) {
            newOrder--;
          }

          // fix common imprefetion when this edge will cross a node-relationship edge
          var toTheLeft  = this.DG.order.order[rank][newOrder-1];
          var toTheRight = this.DG.order.order[rank][newOrder];
          if (this.DG.GG.isRelationship(toTheRight) && this.DG.GG.isPerson(toTheLeft) &&
                        this.DG.GG.hasEdge(toTheLeft, toTheRight) && this.DG.GG.getOutEdges(toTheLeft).length ==1 ) {
            newOrder--;
          }
          if (this.DG.GG.isRelationship(toTheLeft) && this.DG.GG.isPerson(toTheRight) &&
                        this.DG.GG.hasEdge(toTheRight, toTheLeft) && this.DG.GG.getOutEdges(toTheRight).length ==1 ) {
            newOrder++;
          }
        }

        this.DG.order.insertAndShiftAllIdsAboveVByOne(newNodeId, rank, newOrder);

        // update positions
        this.DG.positions.splice( newNodeId, 0, -Infinity );  // temporary position: will move to the correct location and shift other nodes below
        //this.DG.positions.splice( newNodeId, 0, 100 );

        var nodeToKeepEdgeStraightTo = firstOnPath;
        this.moveToCorrectPositionAndMoveOtherNodesAsNecessary( newNodeId, nodeToKeepEdgeStraightTo );

        modified = true;
      }
    }

    this.optimizeLongEdgePlacement();

    timer.printSinceLast('=== Long edge handling runtime: ');

    //DEBUG: for testing how layout looks without any improvements
    //this.DG.vertLevel = this.DG.positionVertically();
    //this.DG.rankY     = this.DG.computeRankY(ranksBefore, rankYBefore);
    //return;

    // 2) fix some common layout imperfections
    var xcoord = new XCoord(this.DG.positions, this.DG);
    //this.DG.displayGraph(xcoord.xcoord, "after-long-edge-improvement");

    for (var v = 0; v <= this.DG.GG.getMaxRealVertexId(); v++) {
      if (!this.DG.GG.isRelationship(v)) {
        continue;
      }
      if (this.DG.GG.properties[v] && this.DG.GG.properties[v].artLink) {
        continue;
      }
      var childhub  = this.DG.GG.getRelationshipChildhub(v);
      var parents   = this.DG.GG.getInEdges(v);
      // For single-parent relationships (child without partner), align childhub
      // under the single parent instead of under the offset relationship node.
      // This prevents the "staircase" effect where each generation steps to the right.
      var targetX;
      if (parents.length == 1) {
        targetX = xcoord.xcoord[parents[0]];
        var relTargetX = (this.DG.order.vOrder[v] > this.DG.order.vOrder[parents[0]])
          ? (targetX + xcoord.halfWidth[parents[0]])
          : (targetX - xcoord.halfWidth[parents[0]]);
        if (xcoord.xcoord[v] != relTargetX) {
          xcoord.moveNodeAsCloseToXAsPossible(v, relTargetX);
        }
      } else {
        targetX = xcoord.xcoord[v];
      }
      var childhubX = xcoord.xcoord[childhub];
      if (childhubX != targetX) {
        improved  = xcoord.moveNodeAsCloseToXAsPossible(childhub, targetX);
      }
    }

    // search for gaps between children (which may happen due to deletions) and close them by moving children closer to each other
    for (var v = 0; v <= this.DG.GG.getMaxRealVertexId(); v++) {
      if (!this.DG.GG.isChildhub(v)) {
        continue;
      }
      var children = this.DG.GG.getOutEdges(v);
      if (children.length < 2) {
        continue;
      }

      var orderedChildren = this.DG.order.sortByOrder(children);

      // compress right-side children towards leftmost child, only moving childen withoout relationships
      for (var i = orderedChildren.length-1; i >= 0; i--) {
        if (i == 0 || this.DG.GG.getOutEdges(orderedChildren[i]).length > 0) {
          for (var j = i+1; j < orderedChildren.length; j++) {
            xcoord.shiftLeftOneVertex(orderedChildren[j], Infinity);
          }
          break;
        }
      }
      // compress left-side children towards rightmost child, only moving childen without relationships
      for (var i = 0; i < orderedChildren.length; i++) {
        if (i == (orderedChildren.length-1) || this.DG.GG.getOutEdges(orderedChildren[i]).length > 0) {
          for (var j = i-1; j >= 0; j--) {
            xcoord.shiftRightOneVertex(orderedChildren[j], Infinity);
          }
          break;
        }
      }
    }

    //this.DG.displayGraph(xcoord.xcoord, "after-basic-improvement");

    this._compactGraph(xcoord, 5);

    //this.DG.displayGraph(xcoord.xcoord, "after-compact1");

    var orderedRelationships = this.DG.order.getLeftToRightTopToBottomOrdering(BaseGraph.TYPE.RELATIONSHIP, this.DG.GG);

    var iter = 0;
    var improved = true;
    while (improved && iter < 20) {
      improved = false;
      iter++;

      // fix relative positioning of relationships to their children
      for (var k = 0; k < orderedRelationships.length; k++) {
        var v = orderedRelationships[k];
        if (this.DG.GG.properties[v] && this.DG.GG.properties[v].artLink) {
          continue;
        }

        var parents   = this.DG.GG.getInEdges(v);
        var childhub  = this.DG.GG.getRelationshipChildhub(v);

        var relX      = xcoord.xcoord[v];
        var childhubX = xcoord.xcoord[childhub];

        var childInfo = this.analizeChildren(childhub);

        var misalignment = 0;

        // First try easy options: moving nodes without moving any other nodes (works in most cases and is fast)

        // relationship with one child: special case for performance reasons
        if (childInfo.orderedChildren.length == 1) {
          var childId = childInfo.orderedChildren[0];
          // For single-parent relationships, target the single parent's position
          // instead of the childhub's position (which may be offset from the parent)
          var targetChildX = childhubX;
          if (parents.length == 1) {
            targetChildX = xcoord.xcoord[parents[0]];
          }
          if (xcoord.xcoord[childId] == targetChildX) {
            continue;
          }

          improved = xcoord.moveNodeAsCloseToXAsPossible(childId, targetChildX);

          if (xcoord.xcoord[childId] == targetChildX) {
            continue;
          } // done

          // ok, we can't move the child. Try to move the relationship & the parent(s)
          misalignment = xcoord.xcoord[childId] - targetChildX;
        }
        // relationships with many children: want to position in the "middle" inbetween the left and right child
        //  (for one of the two definitionsof middle: exact center betoween leftmost and rightmost, or
        //   right above the central child, e.g. 2nd of the 3)
        else {
          var positionInfo = this._computeDesiredChildhubLocation( childInfo, xcoord );

          // no need to move anything when parent line is either above the mid-point between the leftmost and rightmost child
          // or above the middle child of the three
          if (positionInfo.minPreferred <= childhubX && childhubX <= positionInfo.maxPreferred) {
            continue;
          }

          // of the two "OK" points pick the one which requires less movement
          var shiftToX = (childhubX > positionInfo.maxPreferred) ? positionInfo.maxPreferred : positionInfo.minPreferred;

          var needToShift = childhubX - shiftToX;

          if (childInfo.numWithPartners == 0) {
            // can shift children easily
            if (needToShift < 0) {  // need to shift children left
              var leftMost  = childInfo.leftMostChildId;
              var leftSlack = xcoord.getSlackOnTheLeft(leftMost);
              var haveSlack = Math.min(Math.abs(needToShift), leftSlack);
              if (haveSlack > 0) {
                for (var i = 0; i < childInfo.orderedChildren.length; i++) {
                  xcoord.xcoord[childInfo.orderedChildren[i]] -= haveSlack;
                }
                improved = true;
                needToShift += haveSlack;
              }
            } else {  // need to shift children right
              var rightMost  = childInfo.rightMostChildId;
              var rightSlack = xcoord.getSlackOnTheRight(rightMost);
              var haveSlack = Math.min(needToShift, rightSlack);
              if (haveSlack > 0) {
                for (var i = 0; i < childInfo.orderedChildren.length; i++) {
                  xcoord.xcoord[childInfo.orderedChildren[i]] += haveSlack;
                }
                improved = true;
                needToShift -= haveSlack;
              }
            }
          }
          misalignment = -needToShift;
        }

        if (misalignment == 0) {
          continue;
        }

        // OK, harder case: either move the parents or the children (with whatever nodes are connected to them, in both cases).
        // (need to make sure we do not break what has already been good, or we may be stuck in an infinite improvement loop)

        // try to either shift the entire distance (misalignment) or (if that fails) at least
        // as far as parents can go without pushing other nodes

        //var id = id ? (id+1) : 1; // DEBUG

        var leftParent  = (parents.length > 1 && xcoord.xcoord[parents[0]] < xcoord.xcoord[parents[1]]) ? parents[0] : (parents.length > 1 ? parents[1] : parents[0]);
        var rightParent = (parents.length > 1 && xcoord.xcoord[parents[0]] < xcoord.xcoord[parents[1]]) ? parents[1] : parents[0];

        var shiftList = [v, childhub];
        if (this.DG.order.vOrder[leftParent]  == this.DG.order.vOrder[v] - 1 && !this.DG.GG.isVirtual(leftParent)) {
          if (misalignment > 0 || xcoord.getSlackOnTheLeft(v) < -misalignment) {
            shiftList.unshift(leftParent);
          }
        }
        if (this.DG.order.vOrder[rightParent] == this.DG.order.vOrder[v] + 1 && !this.DG.GG.isVirtual(rightParent)) {
          if (misalignment < 0 || xcoord.getSlackOnTheRight(v) < misalignment) {
            shiftList.push(rightParent);
          }
        }
        var noUpSet = {};
        noUpSet[v] = true;
        // findAffectedSet: function(v_list, dontmove_set, noUp_set, noDown_set, forbidden_set, shiftSize, xcoord, stopAtVirtual, minimizeMovement, stopAtPersons, stopAtRels)
        var affectedInfoParentShift = this._findAffectedSet(shiftList, {}, noUpSet, toObjectWithTrue(shiftList), toObjectWithTrue(childInfo.orderedChildren),
          misalignment, xcoord, true, false, 7, 3);

        var shiftList = childInfo.orderedChildren;
        var forbiddenList = [v, childhub];
        var affectedInfoChildShift = this._findAffectedSet(shiftList, {}, toObjectWithTrue(childInfo.orderedChildren), {}, toObjectWithTrue(forbiddenList),
          -misalignment, xcoord, true, false, 7, 3);

        var parentShiftAcceptable = this._isShiftSizeAcceptable( affectedInfoParentShift, false, 7, 3);
        var childShiftAcceptable  = this._isShiftSizeAcceptable( affectedInfoChildShift,  false, 7, 3);

        if (parentShiftAcceptable || childShiftAcceptable) {

          improved = true;   // at least one of the shifts is OK

          // pick which one to use
          if ( parentShiftAcceptable &&
                         (!childShiftAcceptable || this._isShiftBetter(affectedInfoParentShift, affectedInfoChildShift)) ) {
            var nodes = affectedInfoParentShift.nodes;
            for (var i = 0; i < nodes.length; i++) {
              xcoord.xcoord[nodes[i]] += misalignment;
            }
          } else {
            var nodes = affectedInfoChildShift.nodes;
            for (var i = 0; i < nodes.length; i++) {
              xcoord.xcoord[nodes[i]] -= misalignment;
            }
          }

          //xcoord.normalize();  // DEBUG
          //this.DG.displayGraph(xcoord.xcoord, "shift-"+id);
          continue;
        }

        // ok, can't move all the way: see if we can move parents at least a little in the desired direction
        if (misalignment < 0) {
          var leftShiftingNode = (this.DG.order.vOrder[leftParent] == this.DG.order.vOrder[v] - 1) ? leftParent : v;
          var smallShift = Math.max(-xcoord.getSlackOnTheLeft(leftShiftingNode), misalignment);
          if (smallShift == 0 || smallShift == misalignment) {
            continue;
          }
        } else {
          var rightShiftingNode = (this.DG.order.vOrder[rightParent] == this.DG.order.vOrder[v] + 1) ? rightParent : v;
          var smallShift = Math.min(xcoord.getSlackOnTheLeft(rightShiftingNode), misalignment);
          if (smallShift == 0 || smallShift == misalignment) {
            continue;
          }
        }

        var shiftList = [v, childhub];
        if (this.DG.order.vOrder[leftParent]  == this.DG.order.vOrder[v] - 1 && !this.DG.GG.isVirtual(leftParent)) {
          shiftList.unshift(leftParent);
        }
        if (this.DG.order.vOrder[rightParent] == this.DG.order.vOrder[v] + 1 && !this.DG.GG.isVirtual(rightParent)) {
          shiftList.push(rightParent);
        }
        var noUpSet = {};
        noUpSet[v] = true;
        var affectedInfoParentShift = this._findAffectedSet(shiftList, {}, noUpSet, toObjectWithTrue(shiftList), toObjectWithTrue(childInfo.orderedChildren),
          smallShift, xcoord, true, false, 3, 2);

        if (this._isShiftSizeAcceptable( affectedInfoParentShift, false, 3, 2)) {
          var nodes = affectedInfoParentShift.nodes;
          for (var i = 0; i < nodes.length; i++) {
            xcoord.xcoord[nodes[i]] += smallShift;
          }

          //xcoord.normalize();  // DEBUG
          //this.DG.displayGraph(xcoord.xcoord, "shift-"+id);
          continue;
        }
        //----------------------------------------------------------------
      }
    }

    // 2D) check if there is any extra whitespace in the graph, e.g. if a subgraph can be
    //     moved closer to the rest of the graph by shortening some edges (this may be
    //     the case after some imperfect insertion heuristics move stuff too far).
    //     E.g. see Testcase 5g with/without compacting
    //this.DG.displayGraph(xcoord.xcoord, "before-compact2");

    this._compactGraph(xcoord);

    //this.DG.displayGraph(xcoord.xcoord, "after-compact2");

    // 2E) center relationships between partners. Only do it if children-to-relationship positioning does not get worse
    //     (e.g. if it was centrered then if children can be shifted to stay centered)
    var iter = 0;
    var improved = true;
    while (improved && iter < 20) {
      improved = false;
      iter++;
      for (var k = 0; k < orderedRelationships.length; k++) {
        var v = orderedRelationships[k];
        if (this.DG.GG.properties[v] && this.DG.GG.properties[v].artLink) {
          continue;
        }

        var parents        = this.DG.GG.getInEdges(v);
        var orderedParents = this.DG.order.sortByOrder(parents);

        // only applies to relationships with two partners
        if (parents.length < 2) {
          continue;
        }

        // only shift rel if partners are next to each other with only this relationship in between
        if (Math.abs(this.DG.order.vOrder[parents[0]] - this.DG.order.vOrder[parents[1]]) != 2) {
          continue;
        }

        var leftParentRightSide = xcoord.getRightEdge(orderedParents[0]);
        var rightParentLeftSide = xcoord.getLeftEdge (orderedParents[1]);

        var relX = xcoord.xcoord[v];
        var midX = Math.floor((leftParentRightSide + rightParentLeftSide)/2);

        if (relX == midX) {
          continue;
        }

        //xcoord.normalize();  // DEBUG
        //this.DG.displayGraph(xcoord.xcoord, "pre-imnprove");

        var childhub  = this.DG.GG.getRelationshipChildhub(v);

        var shiftSize = (midX - relX);
        var shiftList = [v, childhub];
        var noUpSet = {};
        noUpSet[v] = true;
        var affectedInfo = this._findAffectedSet(shiftList, {}, noUpSet, {}, {}, shiftSize, xcoord, true, false, 5, 3, this.DG.ranks[v]);

        // need to check minAffectedRank to make sure we don't move relationships with lower ranks, which are supposedly well-positioned already
        if (this._isShiftSizeAcceptable( affectedInfo, false, 5, 3) && affectedInfo.minAffectedRank > this.DG.ranks[v]) {
          var nodes = affectedInfo.nodes;
          for (var i = 0; i < nodes.length; i++) {
            xcoord.xcoord[nodes[i]] += shiftSize;
          }
          improved = true;
        }
      }
    }

    //xcoord.normalize();

    this._straightenOnlyChildren(xcoord);
    this._pullDonorsCloseToParents(xcoord);
    this._placeDonorsNearChildren(xcoord);
    this._resolveOverlaps(xcoord);

    this.DG.positions = xcoord.xcoord;

    timer.printSinceLast('=== Improvement runtime: ');

    this.DG.vertLevel = this.DG.positionVertically();
    if (!ranksBefore) {
      this._reduceLeafBranchCrossings(xcoord);
    }
    this.DG.rankY     = this.DG.computeRankY(ranksBefore, rankYBefore);

    timer.printSinceLast('=== Vertical spacing runtime: ');
  },

  /**
   * During a full layout, order terminal sibships by the visible origins of
   * their descent lines. The slots stay fixed, so upper generations and
   * people with their own relationships do not move in this pass.
   */
  _reduceLeafBranchCrossings: function (xcoord) {
    var dg = this.DG;
    var graph = dg.GG;
    var positions = xcoord.xcoord;
    var changes = [];

    for (var rank = 2; rank < dg.maxRank; rank += 2) {
      var hubs = dg.order.order[rank];
      // Long edges and twin branches have different routing rules.
      if (hubs.some(function(hub) { return graph.isVirtual(hub); })) continue;
      var origins = new Map();
      var routes = [];
      var hasSpecialRoutes = false;

      hubs.forEach(function(hub) {
        var rel = graph.getInEdges(hub)[0];
        var parents = graph.getParents(rel);
        var children = graph.getOutEdges(hub);
        // An entirely hidden descent route cannot cross a visible one.
        // Keep partially visible routes on the conservative path below.
        if (xcoord.hidden[rel] && children.every(function(child) { return xcoord.hidden[child]; })) return;
        if (xcoord.hidden[rel] || (graph.properties[rel] || {}).artLink ||
            parents.some(function(parent) { return xcoord.hidden[parent]; }) ||
            children.some(function(child) {
              return !dg._isRealPerson(child) || xcoord.hidden[child] ||
                graph.getTwinGroupId(child) != null || ((graph.properties[child] || {}).artLinks || []).length > 0;
            })) {
          hasSpecialRoutes = true;
          return;
        }
        var visibleParents = parents.filter(dg._isRealPerson, dg);
        if (!visibleParents.length) {
          hasSpecialRoutes = true;
          return;
        }
        var origin = positions[visibleParents.length === 1 ? visibleParents[0] : rel];
        routes.push({ hub: hub, origin: origin, children: children });
        if (children.every(function(child) { return graph.getOutEdges(child).length === 0; })) {
          children.forEach(function(child) { origins.set(child, origin); });
        }
      });

      if (hasSpecialRoutes || origins.size < 2) continue;
      var row = dg.order.order[rank + 1];
      var nextRow = row.slice();
      // Relationships, virtual nodes, and families that continue below this
      // row act as boundaries. Reuse slots of the same width within each run.
      for (var start = 0; start < row.length;) {
        if (!origins.has(row[start])) {
          start++;
          continue;
        }
        var end = start + 1;
        while (end < row.length && origins.has(row[end]) &&
            xcoord.halfWidth[row[end]] === xcoord.halfWidth[row[start]]) {
          end++;
        }
        var sorted = row.slice(start, end).sort(function(a, b) {
          return origins.get(a) - origins.get(b);
        });
        for (var i = 0; i < sorted.length; i++) nextRow[start + i] = sorted[i];
        start = end;
      }

      if (nextRow.every(function(child, slot) { return row[slot] === child; })) continue;
      var score = this._scoreChildRoutes(routes);
      var slots = row.map(function(child) { return positions[child]; });
      this._assignLeafRow(rank + 1, nextRow, slots);
      changes.push({ rank: rank + 1, row: row, slots: slots, routes: routes, score: score });
    }

    if (!changes.length) return;
    var previousLevels = dg.vertLevel;
    dg.vertLevel = dg.positionVertically();
    changes.forEach(function(change) {
      var score = this._scoreChildRoutes(change.routes);
      if (score.crossings > change.score.crossings ||
          (score.crossings === change.score.crossings && score.span >= change.score.span)) {
        this._assignLeafRow(change.rank, change.row, change.slots);
        // Each descent band has its own levels. Restore the rejected band's
        // levels alongside its horizontal placement.
        dg.vertLevel.rankVerticalLevels[change.rank - 1] = previousLevels.rankVerticalLevels[change.rank - 1];
        change.routes.forEach(function(route) {
          dg.vertLevel.childEdgeLevel[route.hub] = previousLevels.childEdgeLevel[route.hub];
        });
      }
    }, this);
  },

  _assignLeafRow: function (rank, row, positions) {
    this.DG.order.order[rank] = row;
    for (var i = 0; i < row.length; i++) {
      this.DG.order.vOrder[row[i]] = i;
      this.DG.positions[row[i]] = positions[i];
    }
  },

  _scoreChildRoutes: function (routes) {
    var dg = this.DG;
    var lines = routes.map(function(route) {
      var endpoints = route.children.map(function(child) { return dg.positions[child]; });
      return {
        start: route.origin,
        endpoints: endpoints,
        left: Math.min.apply(null, [route.origin].concat(endpoints)),
        right: Math.max.apply(null, [route.origin].concat(endpoints)),
        level: dg.vertLevel.childEdgeLevel[route.hub]
      };
    });
    var crossings = 0;
    var span = 0;
    lines.forEach(function(line) {
      span += line.right - line.left;
      if (line.left === line.right) return;
      var covers = function(x) { return line.left < x && x < line.right; };
      lines.forEach(function(other) {
        if (other === line) return;
        if (other.level > line.level || other.left === other.right) {
          if (covers(other.start)) crossings++;
        } else if (other.level < line.level) {
          other.endpoints.forEach(function(x) { if (covers(x)) crossings++; });
        }
      });
    });
    return { crossings: crossings, span: span };
  },

  /**
   * An only child of a single parent, with no family of its own, is put right under the parent,
   * so that its line of descent is straight instead of bent. Nothing is moved unless the spot
   * under the parent is free (see _spotIsFree).
   */
  _straightenOnlyChildren: function( xcoord ) {
    var GG = this.DG.GG;
    var isHiddenChild = function(u) {
      var props = GG.isPerson(u) ? (GG.properties[u] || {}) : null;
      return !!props && !!(props.isVirtualDummyChild || props.isPlaceholder) && GG.getOutEdges(u).length == 0;
    };

    for (var v = 0; v <= GG.getMaxRealVertexId(); v++) {
      if (!GG.isRelationship(v)) {
        continue;
      }
      var parents = GG.getParents(v);
      if (parents.length != 1 || (GG.properties[parents[0]] || {}).isVirtualParent) {
        continue;
      }
      var children = GG.getOutEdges(GG.getRelationshipChildhub(v)).filter(function(c) { return !isHiddenChild(c); });
      if (children.length != 1 || !GG.isPerson(children[0]) || GG.getOutEdges(children[0]).length > 0) {
        continue;
      }
      var child = children[0];
      var shift = xcoord.xcoord[parents[0]] - xcoord.xcoord[child];
      if (shift == 0) {
        continue;
      }

      // only when the spot under the parent is really free and the child keeps its place in the row
      if (this._spotIsFree(xcoord, child, xcoord.xcoord[child] + shift, true)) {
        xcoord.xcoord[child] += shift;
      }
    }
  },

  /**
   * Last step of the positioning: guarantees that no two nodes of a row are closer than their
   * minimum distance. The alignment steps above move groups of nodes and can, in rare
   * arrangements (single parents and donor links next to wide sibships), leave a node on top of a
   * neighbour. Going through each row from left to right, a node that is too close to the one
   * before it is pushed right just enough; a line may end up bent, but symbols never overlap.
   *
   * The invisible helper nodes that are deliberately not kept in row order (hidden branches,
   * donor-link helpers) are left alone.
   */
  _resolveOverlaps: function( xcoord ) {
    var rows = this.DG.order.order;
    for (var r = 1; r < rows.length; r++) {
      var prev = null;
      for (var i = 0; i < rows[r].length; i++) {
        var u = rows[r][i];
        if (xcoord.hidden[u] || xcoord.isArtLinkRel(u) || xcoord.isArtLinkChildhub(u) || xcoord.isArtLinkDummyChild(u)) {
          continue;
        }
        // only what is drawn as a symbol or a junction: people and relationships
        if (!this.DG.GG.isPerson(u) && !this.DG.GG.isRelationship(u)) {
          continue;
        }
        // the placeholder child of a childless couple is not drawn either: nothing to keep away from
        var props = this.DG.GG.properties[u] || {};
        if (this.DG.GG.isPerson(u) && (props.isVirtualDummyChild || props.isPlaceholder) && this.DG.GG.getOutEdges(u).length == 0) {
          continue;
        }
        if (prev !== null) {
          var minX = xcoord.xcoord[prev] + xcoord.halfWidth[prev] + xcoord.getSeparation(prev, u) + xcoord.halfWidth[u];
          if (xcoord.xcoord[u] < minX) {
            xcoord.xcoord[u] = minX;
          }
        }
        prev = u;
      }
    }
  },

  /**
   * True when node v can be put at x on its rank without touching anything that is drawn there.
   * Every node of the rank is checked by its position, not by walking the row order: the
   * invisible helper nodes of donor links and of childless couples are not kept in order, so
   * "the next node in the row is far away" does not mean the space in between is empty.
   *
   * Invisible nodes (hidden branches, placeholder children, donor-link helpers) are ignored.
   * @param {Boolean} keepOrder also require every drawn node to stay on the same side of v
   */
  _spotIsFree: function( xcoord, v, x, keepOrder ) {
    var GG = this.DG.GG;
    var vOrder = this.DG.order.vOrder;
    var row = this.DG.order.order[this.DG.ranks[v]];
    for (var i = 0; i < row.length; i++) {
      var u = row[i];
      if (u == v || xcoord.hidden[u]) {
        continue;
      }
      var props = GG.properties[u] || {};
      if (GG.isPerson(u) && (props.isVirtualDummyChild || props.isPlaceholder) && GG.getOutEdges(u).length == 0) {
        continue;
      }
      if (xcoord.isArtLinkRel(u) || xcoord.isArtLinkChildhub(u)) {
        continue;
      }
      var minGap = xcoord.halfWidth[v] + xcoord.halfWidth[u] + xcoord.getSeparation(v, u);
      if (Math.abs(xcoord.xcoord[u] - x) < minGap) {
        return false;
      }
      if (keepOrder && ((xcoord.xcoord[u] - x) > 0) != (vOrder[u] > vOrder[v])) {
        return false;
      }
    }
    return true;
  },

  /**
   * Pull rootless ART donors/surrogates (connected via an artLink relationship) as close
   * to their anchor parent as possible, and keep their hidden childhub and dummy child
   * aligned at the artLink x-coordinate so they never push or pull real nodes.
   */
  _pullDonorsCloseToParents: function( xcoord ) {
    var GG = this.DG.GG;
    // First ensure any single-parent relationship node sits flush against its single parent
    // so it cannot block an adjacent artLink / donor from pulling in.
    for (var s = 0; s <= GG.getMaxRealVertexId(); s++) {
      if (!GG.isRelationship(s) || (GG.properties[s] && GG.properties[s].artLink)) {
        continue;
      }
      var sParents = GG.getInEdges(s);
      if (sParents.length == 1 && this.DG.ranks[s] == this.DG.ranks[sParents[0]]) {
        if (this.DG.order.vOrder[s] > this.DG.order.vOrder[sParents[0]]) {
          xcoord.shiftLeftOneVertex(s, Infinity);
        } else {
          xcoord.shiftRightOneVertex(s, Infinity);
        }
      }
    }
    for (var v = 0; v <= GG.getMaxRealVertexId(); v++) {
      if (!GG.isRelationship(v) || !(GG.properties[v] && GG.properties[v].artLink)) {
        continue;
      }
      var parents = GG.getParents(v);
      if (parents.length == 2) {
        var p0Props = GG.properties[parents[0]] || {};
        var p1Props = GG.properties[parents[1]] || {};
        var donor = null;
        var anchor = null;
        if (p0Props.artRole && !p1Props.artRole && GG.getInEdges(parents[0]).length == 0 && GG.getOutEdges(parents[0]).length == 1) {
          donor = parents[0];
          anchor = parents[1];
        } else if (p1Props.artRole && !p0Props.artRole && GG.getInEdges(parents[1]).length == 0 && GG.getOutEdges(parents[1]).length == 1) {
          donor = parents[1];
          anchor = parents[0];
        }
        if (donor !== null && anchor !== null && this.DG.ranks[donor] == this.DG.ranks[anchor]) {
          if (this.DG.order.vOrder[donor] > this.DG.order.vOrder[anchor]) {
            if (this.DG.order.vOrder[v] < this.DG.order.vOrder[donor]) {
              xcoord.shiftLeftOneVertex(v, Infinity);
              xcoord.shiftLeftOneVertex(donor, Infinity);
            } else {
              xcoord.shiftLeftOneVertex(donor, Infinity);
              xcoord.shiftLeftOneVertex(v, Infinity);
            }
          } else {
            if (this.DG.order.vOrder[v] > this.DG.order.vOrder[donor]) {
              xcoord.shiftRightOneVertex(v, Infinity);
              xcoord.shiftRightOneVertex(donor, Infinity);
            } else {
              xcoord.shiftRightOneVertex(donor, Infinity);
              xcoord.shiftRightOneVertex(v, Infinity);
            }
          }
        }
      }
      // with nothing beside it in the row, the hidden link was pushed "as far as possible", which is
      // not a position: keep it at the parent it belongs to
      if (!isFinite(xcoord.xcoord[v])) {
        var linkParents = parents.filter(function(p) { return isFinite(xcoord.xcoord[p]) && !(GG.properties[p] || {}).artRole; });
        if (linkParents.length == 0) {
          linkParents = parents.filter(function(p) { return isFinite(xcoord.xcoord[p]); });
        }
        xcoord.xcoord[v] = linkParents.length > 0 ? xcoord.xcoord[linkParents[0]] : 0;
      }
      var chHub = GG.getRelationshipChildhub(v);
      if (chHub !== null && chHub !== undefined) {
        xcoord.xcoord[chHub] = xcoord.xcoord[v];
        var kids = GG.getOutEdges(chHub);
        for (var k = 0; k < kids.length; k++) {
          var kProps = GG.properties[kids[k]] || {};
          if (kProps.isVirtualDummyChild || kProps.isPlaceholder) {
            xcoord.xcoord[kids[k]] = xcoord.xcoord[v];
          }
        }
      }
    }
  },

  /**
   * A donor or surrogate is first placed beside the parent it is linked to. When the child they
   * have a line of descent to is far from that parent (a wide sibship), the line runs almost flat
   * along the sibship line and across the other children. Such a donor is moved, within its own
   * generation, to the free spot closest to above the child (one slot to the side, so that the line
   * stays a short diagonal and does not cover the child's own line).
   *
   * Any gap of the row that is not on a relationship line (between a couple) can be used; when the
   * gap nearest to the child is too narrow, room is made for the donor there, so the donor never
   * ends up far away just because the row is full.
   */
  _placeDonorsNearChildren: function( xcoord ) {
    var GG = this.DG.GG;
    var order = this.DG.order;
    var maxId = GG.getMaxRealVertexId();

    // children by the key of the donor / surrogate they point at
    var childrenByKey = {};
    for (var c = 0; c <= maxId; c++) {
      var links = GG.isPerson(c) ? (GG.properties[c] || {}).artLinks : null;
      if (!links || !links.length || xcoord.hidden[c]) {
        continue;
      }
      for (var l = 0; l < links.length; l++) {
        (childrenByKey[links[l]] = childrenByKey[links[l]] || []).push(c);
      }
    }

    for (var donor = 0; donor <= maxId; donor++) {
      var props = GG.isPerson(donor) ? (GG.properties[donor] || {}) : null;
      // only people who are in the pedigree just as a donor / surrogate: no parents, no family
      if (!props || !props.artRole || typeof props.artKey !== 'number' || xcoord.hidden[donor] ||
          GG.getInEdges(donor).length != 0 || GG.getOutEdges(donor).length != 1) {
        continue;
      }
      var link = GG.getOutEdges(donor)[0];
      if (!GG.isRelationship(link) || !(GG.properties[link] || {}).artLink) {
        continue;
      }
      var rank = this.DG.ranks[donor];
      var ranks = this.DG.ranks;
      var children = (childrenByKey[props.artKey] || []).filter(function(child) { return ranks[child] == rank + 2; });
      if (children.length == 0) {
        continue;
      }
      var childX = 0;
      for (var k = 0; k < children.length; k++) {
        childX += xcoord.xcoord[children[k]];
      }
      childX = Math.round(childX / children.length);

      var slot = 2 * xcoord.halfWidth[donor] + this.DG.horizontalPersonSeparationDist;
      // right above the child the line would cover the child's own line of descent
      var costOf = function(x) { return Math.abs(x - childX) + (Math.abs(x - childX) < slot / 2 ? 1000 : 0); };
      var currentX = xcoord.xcoord[donor];
      if (costOf(currentX) <= 2 * slot) {
        continue;  // already close: the usual place beside the parent is fine
      }

      // the side of the child that faces where the donor is now is tried first
      var side = currentX < childX ? -1 : 1;
      var preferred = [childX + side * slot, childX - side * slot];

      // what is drawn on the donor's row, from left to right by position (the row order is not
      // always spatial for the invisible helper nodes, which are left out)
      var self = this;
      var drawn = order.order[rank].filter(function(u) { return u != donor && self._isDrawnInRow(xcoord, u); });
      drawn.sort(function(a, b) { return xcoord.xcoord[a] - xcoord.xcoord[b]; });
      // relationship lines of the row (from a relationship node to each partner): a spot on one of
      // them would put the donor in the middle of a couple
      var lines = [];
      drawn.forEach(function(u) {
        if (!GG.isRelationship(u)) {
          return;
        }
        GG.getInEdges(u).forEach(function(partner) {
          if (ranks[partner] == rank) {
            lines.push([Math.min(xcoord.xcoord[u], xcoord.xcoord[partner]), Math.max(xcoord.xcoord[u], xcoord.xcoord[partner])]);
          }
        });
      });

      // every gap between two neighbours is a candidate. A gap that is too narrow is still usable:
      // everything from its right neighbour on is then moved right to make room, in all
      // generations at once, which only lengthens horizontal lines
      var best = null;
      for (var g = 0; g <= drawn.length; g++) {
        var left = drawn[g - 1];
        var right = drawn[g];
        var probe = (left === undefined) ? (right === undefined ? 0 : xcoord.xcoord[right] - 1)
          : (right === undefined ? xcoord.xcoord[left] + 1 : (xcoord.xcoord[left] + xcoord.xcoord[right]) / 2);
        var onLine = false;
        for (var n = 0; n < lines.length; n++) {
          if (probe > lines[n][0] && probe < lines[n][1]) {
            onLine = true;
            break;
          }
        }
        if (onLine) {
          continue;
        }
        var lo = (left === undefined) ? -Infinity
          : xcoord.xcoord[left] + xcoord.halfWidth[left] + xcoord.getSeparation(left, donor) + xcoord.halfWidth[donor];
        var hi = (right === undefined) ? Infinity
          : xcoord.xcoord[right] - xcoord.halfWidth[right] - xcoord.getSeparation(donor, right) - xcoord.halfWidth[donor];
        var room = (lo > hi) ? lo - hi : 0;  // how far the right side has to move
        for (var p = 0; p < preferred.length; p++) {
          var x = room > 0 ? lo : Math.round(Math.min(Math.max(preferred[p], lo), hi));
          if (x < lo || (room == 0 && x > hi)) {
            continue;  // rounding left the gap
          }
          // the child moves too when it is on the side that makes room
          var childAfter = childX + ((room > 0 && childX >= xcoord.xcoord[right]) ? room : 0);
          var dist = Math.abs(x - childAfter);
          var cost = dist + (dist < slot / 2 ? 3 * slot : 0) + (room > 0 ? slot / 2 : 0) + p;
          if (best === null || cost < best.cost) {
            best = { x: x, cost: cost, before: right, room: room };
          }
        }
      }
      if (best === null || best.cost >= costOf(currentX)) {
        continue;
      }
      if (best.room > 0) {
        var cut = xcoord.xcoord[best.before];
        for (var m = 0; m < xcoord.xcoord.length; m++) {
          if (m != donor && xcoord.xcoord[m] >= cut) {
            xcoord.xcoord[m] += best.room;
          }
        }
      }
      var newOrder = (best.before === undefined) ? order.order[rank].length : order.vOrder[best.before];
      order.moveVertexToOrder(rank, order.vOrder[donor], newOrder);
      xcoord.xcoord[donor] = best.x;
    }
  },

  /**
   * True for a person who is in the pedigree only as a donor / surrogate (no parents, no family, one
   * hidden link) and for the helper nodes of such a link.
   */
  _isDonorOrHelper: function( xcoord, u ) {
    var GG = this.DG.GG;
    if (xcoord.isArtLinkRel(u) || xcoord.isArtLinkChildhub(u) || xcoord.isArtLinkDummyChild(u)) {
      return true;
    }
    if (!GG.isPerson(u) || !(GG.properties[u] || {}).artRole) {
      return false;
    }
    var out = GG.getOutEdges(u);
    return GG.getInEdges(u).length == 0 && out.length == 1 && GG.isRelationship(out[0]) && !!(GG.properties[out[0]] || {}).artLink;
  },

  /**
   * True for what takes up room on a row of the drawing: people, relationship nodes and the lines
   * of long edges. Hidden branches, the placeholder children of childless couples and the helper
   * nodes of donor links are not drawn.
   */
  _isDrawnInRow: function( xcoord, u ) {
    var GG = this.DG.GG;
    if (xcoord.hidden[u] || xcoord.isArtLinkRel(u) || xcoord.isArtLinkChildhub(u) || xcoord.isArtLinkDummyChild(u)) {
      return false;
    }
    var props = GG.properties[u] || {};
    if (GG.isPerson(u) && (props.isVirtualDummyChild || props.isPlaceholder) && GG.getOutEdges(u).length == 0) {
      return false;
    }
    return true;
  },

  _compactGraph: function( xcoord, maxComponentSize ) {
    // tries to shorten edges that can be shortened (thus compacting the graph)
    //
    // for each node checks if it has "slack" on the left and right, and iff slack > 0 computes
    // the disconnected components resulting from removal of all edges spanning the larger-than-necessary gap.
    // if components can be moved close to each other (because all nodes on the "edge" also have slack) does so.
    //
    // stops component computation when component size is greater than `maxComponentSize` (and does not move that component)
    // (for performance reasons: there is a small pass with a small value to fix minor imperfections before a lot
    // of other heuristics are applied, and then a pass with unlimited component size if performed at the end

    if (!maxComponentSize) {
      maxComponentSize = Infinity;
    }


    var iter = 0;
    var improved = true;
    while (improved && iter < 20) {
      improved = false;
      iter++;

      // go rank-by-rank, node-by-node
      for (var rank = 1; rank < this.DG.order.order.length; rank++) {
        for (var order = 0; order < this.DG.order.order[rank].length - 1; order++) {
          var v = this.DG.order.order[rank][order];

          if (this.DG.GG.isChildhub(v)) {
            break;
          } // skip childhub level entirely

          var slack = xcoord.getSlackOnTheRight(v);
          if (slack == 0) {
            continue;
          }

          // so, v has some slack on the right
          // let see if we can shorten the distance between v and its right neighbour (by shortening
          // all edges spanning the gap between v and its right neighbour - without bumping any nodes
          // connected by all other edges into each other)

          var DG = this.DG;
          var excludeEdgesSpanningOrder = function(from, to) {
            // filter to exclude all edges spanning the gap between v and its right neighbour
            if (DG.ranks[from] == rank && DG.ranks[to] == rank) {
              var orderFrom = DG.order.vOrder[from];
              var orderTo   = DG.order.vOrder[to];
              if ((orderFrom <= order && orderTo   > order) ||
                                (orderTo   <= order && orderFrom > order) ) {
                return false;
              }
            }
            return true;
          };

          var rightNeighbour = this.DG.order.order[rank][order+1];

          // donors / surrogates and the helper nodes of their hidden link are placed by their own
          // steps (beside the parent, or near the child); a donor placed near the child is linked to
          // nothing around it, and closing the gap beside it would drag the whole pedigree after it
          if (this._isDonorOrHelper(xcoord, v) || this._isDonorOrHelper(xcoord, rightNeighbour)) {
            continue;
          }

          // either move V and nodes connected to V left, or rightNeighbour and nodes connected to it right
          // (in both cases "connected" means "connected not using edges spanning V-rightNeighbour gap")
          // If maxComponentSize is not limited, then no point to analize other component, since
          var stopSet = {};
          stopSet[rightNeighbour] = true;
          var component = this.DG.findConnectedComponent(v, excludeEdgesSpanningOrder, stopSet, maxComponentSize );
          var leftSide  = true;

          if (component.stopSetReached) {
            continue;
          } // can't shorten here: nodes are firmly connected via other edges

          if (component.size > maxComponentSize) {
            // can't move component on the left - it is too big. Check the right side
            component = this.DG.findConnectedComponent(rightNeighbour, excludeEdgesSpanningOrder, {}, maxComponentSize );
            if (component.size > maxComponentSize) {
              continue;
            }  // can't move component on the right - too big as well
            leftSide  = false;
          }

          slack = leftSide ? xcoord.findVertexSetSlacks(component.component).rightSlack // slack on the right side of left component
            : -xcoord.findVertexSetSlacks(component.component).leftSlack;

          // a component with nothing beside it (the helper nodes of a donor who was placed near the
          // child, at the end of their rows) has unlimited slack: moving it by that would turn
          // every position into NaN
          if (slack == 0 || !isFinite(slack)) {
            continue;
          }

          improved = true;

          for (var node in component.component) {
            if (component.component.hasOwnProperty(node)) {
              xcoord.xcoord[node] += slack;
            }
          }
        }
      }

      if (!isFinite(maxComponentSize)) {
        // after all other types of nodes have been moved check if childhub nodes need any movement as well
        // this is similar to relationship-to-children positioning but is done globally not locally
        for (var rank = 1; rank < this.DG.order.order.length; rank++) {
          for (var order = 0; order < this.DG.order.order[rank].length; order++) {
            var v = this.DG.order.order[rank][order];
            if (this.DG.GG.isPerson(v)) {
              break;
            }        // wrong rank
            if (this.DG.GG.isRelationship(v)) {
              break;
            }  // wrong rank
            if (!this.DG.GG.isChildhub(v)) {
              continue;
            }  // childhub rank may have long edges in addition to childhubs
            var inRels = this.DG.GG.getInEdges(v);
            if (inRels.length == 1 && this.DG.GG.properties[inRels[0]] && this.DG.GG.properties[inRels[0]].artLink) {
              continue;
            }

            var childhubX = xcoord.xcoord[v];

            var childInfo = this.analizeChildren(v);
            var childPositionInfo = this._computeDesiredChildhubLocation( childInfo, xcoord );
            if (childhubX >= childPositionInfo.leftX && childhubX <= childPositionInfo.rightX) {
              continue;
            }

            var shiftChhub = (childhubX > childPositionInfo.maxPreferred) ?
              (childPositionInfo.maxPreferred - childhubX) :
              (childPositionInfo.minPreferred - childhubX);

            // either move childhub and nodes connected to it towards the children, or children
            // and nodes connected to it towards the childhub

            var noChildEdges = function(from, to) {
              if (from == v) {
                return false;
              }
              return true;
            };
            var stopSet = toObjectWithTrue(this.DG.GG.getOutEdges(v));
            var component = this.DG.findConnectedComponent(v, noChildEdges, stopSet, Infinity );
            if (component.stopSetReached) {
              continue;
            } // can't shorten here: nodes are firmly connected via other edges

            var slack = (shiftChhub > 0) ? Math.min(shiftChhub, xcoord.findVertexSetSlacks(component.component).rightSlack) // slack on the right side of component
              : Math.max(shiftChhub, -xcoord.findVertexSetSlacks(component.component).leftSlack);
            if (slack == 0) {
              continue;
            }

            improved = true;

            for (var node in component.component) {
              if (component.component.hasOwnProperty(node)) {
                xcoord.xcoord[node] += slack;
              }
            }
          }
        }
      }
    }
  },

  _findAffectedSet: function( v_list, dontmove_set, noUp_set, noDown_set, forbidden_set, shiftSize, xcoord, stopAtVirtual, minimizeMovement, stopAtPersons, stopAtRels, stopAtRank ) {
    // Given a list of nodes (v_list) and how much we want to move them (same amount for all the nodes, shiftSize)
    // figure out how many nodes would have to be moved to accomodate the desired movement.
    //
    // dontmove_set: nodes which should not be moved unless their neighbours push them.
    //
    // noUp_set: in-edges of nodes in the set willnot be followed when propagaitng movement
    //
    // noDown_set: out-edges of nodes in the set willnot be followed when propagaitng movement
    //
    // forbidden_set: if a node in the set has to move (due to any reason, e..g pushed by a neighbour or
    //                due to movement propagation in some other way) propagation stops and
    //                `forbiddenMoved` key is set to true in the return value
    //
    // stopAtVirtual: if `true` once a virtual node is found movement propagation is stopped
    //
    // stopAtPersons, stopAtRels: movement propagation stops once more than the given number of
    //                            persons/relationships has been added to the move set
    //
    // minimizeMovement: minimal propagation is used, and all nodes on the same rank opposite to the
    //                   moveme nt direction are added to the dontmove_set

    var nodes = toObjectWithTrue(v_list);

    var initialNodes = toObjectWithTrue(v_list);

    // for each ignored node: add all nodes on the same rank which are to the left (if shifting right)
    // or to the right of (if shifting left) the node

    if (minimizeMovement) {
      for (var i = 0; i < v_list.length; i++) {
        noUp_set  [v_list[i]] = true;
        noDown_set[v_list[i]] = true;
      }
      for (var node in dontmove_set) {
        if (dontmove_set.hasOwnProperty(node)) {
          var rank  = this.DG.ranks[node];
          var order = this.DG.order.vOrder[node];

          var from  = (shiftSize > 0) ? 0     : order + 1;
          var to    = (shiftSize > 0) ? order : this.DG.order.order[rank].length;

          for (var i = from; i < to; i++) {
            var u = this.DG.order.order[rank][i];
            dontmove_set[u] = true;
            noUp_set[u]     = true;
            noDown_set[u]   = true;
          }
        }
      }
    }

    var numPersons     = 0;  // number of moved nodes (excluding nodes in the original list)
    var numRels        = 0;
    var numVirtual     = 0;
    var minRank        = Infinity;
    var forbiddenMoved = false;

    var toMove = new Queue();
    toMove.setTo(v_list);

    while(toMove.size() > 0) {
      if (stopAtPersons && numPersons > stopAtPersons) {
        break;
      }  // stop early and dont waste time if the caller already does not care
      if (stopAtRels    && numRels    > stopAtRels)    {
        break;
      }

      var nextV = toMove.pop();

      if (forbidden_set && forbidden_set.hasOwnProperty(nextV)) {
        forbiddenMoved = true;
        break;
      }

      if ( shiftSize > 0 ) {
        var slack = xcoord.getSlackOnTheRight(nextV);
        if (slack < shiftSize) {
          var rightNeighbour = this.DG.order.getRightNeighbour(nextV, this.DG.ranks[nextV]);
          if (!nodes.hasOwnProperty(rightNeighbour)) {
            nodes[rightNeighbour] = true;
            toMove.push(rightNeighbour);
          }
        }
      } else {
        var slack = xcoord.getSlackOnTheLeft(nextV);
        if (slack < -shiftSize) {
          var leftNeighbour = this.DG.order.getLeftNeighbour(nextV, this.DG.ranks[nextV]);
          if (!nodes.hasOwnProperty(leftNeighbour)) {
            nodes[leftNeighbour] = true;
            toMove.push(leftNeighbour);
          }
        }
      }

      // if we should ignore both in- and out-edges for the node - nothing else to do
      if (noUp_set.hasOwnProperty(nextV) && noDown_set.hasOwnProperty(nextV)) {
        continue;
      }

      if (this.DG.ranks[nextV] < minRank && !initialNodes.hasOwnProperty(nextV)) {
        minRank = this.DG.ranks[nextV];
        if (stopAtRank && minRank < stopAtRank) {
          break;
        }
      }

      if (this.DG.GG.isRelationship(nextV)) {
        if (!initialNodes.hasOwnProperty(nextV)) {
          numRels++;
        }

        var chhub = this.DG.GG.getOutEdges(nextV)[0];
        if (!nodes.hasOwnProperty(chhub)) {
          nodes[chhub] = true;
          toMove.push(chhub);
        }

        if (minimizeMovement || noUp_set.hasOwnProperty(nextV)) {
          continue;
        }

        var parents = this.DG.GG.getInEdges(nextV);
        for (var i = 0; i < parents.length; i++) {
          if (!dontmove_set.hasOwnProperty(parents[i]) && !nodes.hasOwnProperty(parents[i])) {
            if ( (this.DG.order.vOrder[parents[i]] == this.DG.order.vOrder[nextV] + 1 && shiftSize < 0) ||  // if shiftSize > 0 it will get pushed anyway
                             (this.DG.order.vOrder[parents[i]] == this.DG.order.vOrder[nextV] - 1 && shiftSize > 0)) {
              nodes[parents[i]] = true;
              toMove.push(parents[i]);
            }
          }
        }
      } else
      if (this.DG.GG.isChildhub(nextV)) {
        var rel = this.DG.GG.getInEdges(nextV)[0];
        if (!nodes.hasOwnProperty(rel)) {
          nodes[rel] = true;
          toMove.push(rel);
        }

        if (minimizeMovement || noDown_set.hasOwnProperty(nextV)) {
          continue;
        }

        // move children as not to break the supposedly nice layout
        var childInfo    = this.analizeChildren(nextV);
        var positionInfo = this._computeDesiredChildhubLocation( childInfo, xcoord, nodes, shiftSize );

        // no need to move anything else when parent line is either above the mid-point between the leftmost and rightmost child
        // or above the middle child of the three
        var childhubX        = xcoord.xcoord[nextV];
        var shiftedChildhubX = childhubX + shiftSize;
        if (shiftedChildhubX == positionInfo.minPreferredWithShift || shiftedChildhubX == positionInfo.maxPreferredWithShift) {
          continue;
        }

        // if we improve compared to what was before - also accept
        if (childhubX < positionInfo.minPreferredWithShift && shiftSize > 0 && shiftedChildhubX < positionInfo.minPreferredWithShift) {
          continue;
        }
        if (childhubX > positionInfo.maxPreferredWithShift && shiftSize < 0 && shiftedChildhubX > positionInfo.maxPreferredWithShift) {
          continue;
        }

        var children = this.DG.GG.getOutEdges(nextV);
        for (var j = 0; j  < children.length; j++) {
          if (!dontmove_set.hasOwnProperty(children[j]) && !nodes.hasOwnProperty(children[j])) {
            nodes[children[j]] = true;
            toMove.push(children[j]);
          }
        }
      } else
      if (this.DG.GG.isPerson(nextV)) {
        if (!initialNodes.hasOwnProperty(nextV)) {
          numPersons++;
        }

        if (!noDown_set.hasOwnProperty(nextV)) {
          var rels = this.DG.GG.getOutEdges(nextV);
          for (var j = 0; j < rels.length; j++) {
            if (!dontmove_set.hasOwnProperty(rels[j]) && !nodes.hasOwnProperty(rels[j])) {
              if ( (this.DG.order.vOrder[rels[j]] == this.DG.order.vOrder[nextV] + 1 && shiftSize < 0) ||  // if shiftSize > 0 it will get pushed anyway
                                 (this.DG.order.vOrder[rels[j]] == this.DG.order.vOrder[nextV] - 1 && shiftSize > 0)) {

                // if there is already a long edge it is ok to make it longer. if not, try to keep stuff compact
                if ((shiftSize > 0 && xcoord.getSlackOnTheLeft(nextV) == 0) ||
                                     (shiftSize < 0 && xcoord.getSlackOnTheRight(nextV) == 0)) {
                  nodes[rels[j]] = true;
                  toMove.push(rels[j]);
                }
              }
            }
          }
        }

        // move twins
        var twins = this.DG.GG.getAllTwinsOf(nextV);
        if (twins.length > 1) {
          for (var t = 0; t < twins.length; t++) {
            var twin = twins[t];
            if (dontmove_set.hasOwnProperty(twin) || nodes.hasOwnProperty(twin)) {
              continue;
            }
            toMove.push(twin);
          }
        }

        if (noUp_set.hasOwnProperty(nextV)) {
          continue;
        }

        var inEdges = this.DG.GG.getInEdges(nextV);
        if (inEdges.length > 0) {
          var chhub = inEdges[0];

          // check if we should even try to move chhub
          if (dontmove_set.hasOwnProperty(chhub) || nodes.hasOwnProperty(chhub)) {
            continue;
          }

          var childInfo    = this.analizeChildren(chhub);
          var positionInfo = this._computeDesiredChildhubLocation( childInfo, xcoord, nodes, shiftSize );
          var childhubX    = xcoord.xcoord[chhub];
          // if it will become OK - no move
          if (childhubX == positionInfo.minPreferredWithShift || childhubX == positionInfo.maxPreferredWithShift) {
            continue;
          }
          // if we improve compared to what was before - also accept
          if (childhubX < positionInfo.minPreferred && shiftSize < 0 && childhubX < positionInfo.minPreferredWithShift) {
            continue;
          }
          if (childhubX > positionInfo.maxPreferred && shiftSize > 0 && childhubX > positionInfo.maxPreferredWithShift) {
            continue;
          }

          nodes[chhub] = true;
          toMove.push(chhub);
        }
      } else
      if (this.DG.GG.isVirtual(nextV)) {
        if (!initialNodes.hasOwnProperty(nextV)) {
          numVirtual++;
        }

        if (stopAtVirtual && numVirtual > 0) {
          break;
        }

        if (!noUp_set.hasOwnProperty(nextV)) {
          var v1 = this.DG.GG.getInEdges(nextV)[0];
          if (!this.DG.GG.isPerson(v1) && !nodes.hasOwnProperty(v1) && !dontmove_set.hasOwnProperty(v1)) {
            nodes[v1] = true;
            toMove.push(v1);
          }
        }
        if (!noDown_set.hasOwnProperty(nextV)) {
          var v2 = this.DG.GG.getOutEdges(nextV)[0];
          if (!this.DG.GG.isRelationship(v2) && !nodes.hasOwnProperty(v2) && !dontmove_set.hasOwnProperty(v2)) {
            nodes[v2] = true;
            toMove.push(v2);
          }
        }
      }
    }

    var affectedNodes = [];
    for (var node in nodes) {
      if (nodes.hasOwnProperty(node)) {
        affectedNodes.push(node);
      }
    }
    return { 'nodes': affectedNodes, 'numPersons': numPersons, 'numRelationships': numRels, 'numVirtual': numVirtual,
      'minAffectedRank': minRank, 'forbiddenMoved': forbiddenMoved };
  },

  _computeDesiredChildhubLocation: function( childInfo, xcoord, nodesThatShift, shiftSize ) {
    var leftMost  = childInfo.leftMostChildId;
    var rightMost = childInfo.rightMostChildId;

    var leftX  = xcoord.xcoord[leftMost];
    var rightX = xcoord.xcoord[rightMost];
    var middle = (leftX + rightX)/2;
    var median = (childInfo.orderedChildren.length == 3) ? xcoord.xcoord[childInfo.orderedChildren[1]] : middle;
    var minIntervalX = Math.min(middle, median);
    var maxIntervalX = Math.max(middle, median);

    var result = {'leftX': leftX, 'rightX': rightX, 'middle': middle, 'median': median,
      'minPreferred': minIntervalX, 'maxPreferred': maxIntervalX };

    if (nodesThatShift) {
      var leftXShifted  = leftX  + (nodesThatShift.hasOwnProperty(leftMost)  ? shiftSize : 0);
      var rightXShifted = rightX + (nodesThatShift.hasOwnProperty(rightMost) ? shiftSize : 0);
      var middleShifted = (leftXShifted + rightXShifted)/2;
      var medianShifted = (childInfo.orderedChildren.length == 3)
        ? (xcoord.xcoord[childInfo.orderedChildren[1]] + (nodesThatShift.hasOwnProperty(childInfo.orderedChildren[1]) ? shiftSize : 0))
        : middleShifted;
      var minIntervalXShifted = Math.min(middleShifted, medianShifted);
      var maxIntervalXShifted = Math.max(middleShifted, medianShifted);

      result['minPreferredWithShift'] = minIntervalXShifted;
      result['maxPreferredWithShift'] = maxIntervalXShifted;
    }

    return result;
  },

  //=============================================================
  optimizeLongEdgePlacement: function() {
    // 1) decrease the number of crossed edges
    // TODO

    // 2) straighten long edges
    var xcoord = new XCoord(this.DG.positions, this.DG);
    //this.DG.displayGraph(xcoord.xcoord, "pre-long-improve");

    var longEdges = this.DG.find_long_edges();
    this.DG.try_straighten_long_edges(longEdges, xcoord);   // does so without moving other nodes

    var stillNotStraight = this.straighten_long_edges(longEdges, xcoord);   // attempts to straigthen more agressively

    this.DG.try_straighten_long_edges(stillNotStraight, xcoord);

    //this.DG.displayGraph(xcoord.xcoord, "past-long-improve");
    this.DG.positions = xcoord.xcoord;
  },

  // Straigthen edges more agressively that DG.try_straighten_long_edges(), willing to move
  // some nodes to make long edges look better (as when they don't, it looks more ugly than a regular non-straight edge)
  straighten_long_edges: function( longEdges, xcoord ) {
    var stillNotStraight = [];

    for (var e = 0; e < longEdges.length; e++) {
      var chain = longEdges[e];
      //this.DG.displayGraph(xcoord.xcoord, "pre-straighten-"+JSON.stringify(chain));

      //var person = this.DG.GG.getInEdges(chain[0])[0];
      do {
        var improved = false;
        var headCenter = xcoord.xcoord[chain[0]];
        // go over all nodes from head to tail looking for a bend
        for (var i = 1; i < chain.length; i++) {
          var nextV      = chain[i];
          var nextCenter = xcoord.xcoord[nextV];
          if (nextCenter != headCenter) {
            // try to shift either the head or the tail of the edge, if the amount of movement is not too big
            var head = chain.slice(0, i);
            var tail = chain.slice(i);

            var shiftHeadSize = nextCenter - headCenter;
            var dontmove      = toObjectWithTrue(tail);
            var affectedInfoHeadShift = this._findAffectedSet(head, dontmove, {}, {}, {}, shiftHeadSize, xcoord, true, true, 5, 3);

            var shiftTailSize = headCenter - nextCenter;
            var dontmove      = toObjectWithTrue(head);
            var affectedInfoTailShift = this._findAffectedSet(tail, dontmove, {}, {}, {}, shiftTailSize, xcoord, true, true, 5, 3);

            if (!this._isShiftSizeAcceptable( affectedInfoHeadShift, false, 5, 3) &&
                            !this._isShiftSizeAcceptable( affectedInfoTailShift, false, 5, 3) ) {
              stillNotStraight.push(chain);
              break;  // too much distortion and/or distorting other virtual edges
            }

            improved = true;   // at least one of the shifts is OK

            // ok, pick which one to use
            if ( this._isShiftBetter(affectedInfoTailShift, affectedInfoHeadShift) ) {
              // use tail shift
              var nodes = affectedInfoTailShift.nodes;
              for (var i = 0; i < nodes.length; i++) {
                xcoord.xcoord[nodes[i]] += shiftTailSize;
              }
            } else {
              // use head shift
              var nodes = affectedInfoHeadShift.nodes;
              for (var i = 0; i < nodes.length; i++) {
                xcoord.xcoord[nodes[i]] += shiftHeadSize;
              }
            }
            break;
          }
        }
      } while(improved);
    }

    return stillNotStraight;
  },

  _isShiftSizeAcceptable: function( shiftInfo, allowShiftVirtual, maxPersonNodes, maxRelNodes ) {
    if (shiftInfo.forbiddenMoved) {
      return false;
    }
    if (!allowShiftVirtual && shiftInfo.numVirtual > 0) {
      return false;
    }
    if (shiftInfo.numPersons > maxPersonNodes) {
      return false;
    }
    if (shiftInfo.numRelationships > maxRelNodes) {
      return false;
    }
    return true;
  },

  _isShiftBetter: function( shiftInfo1, shiftInfo2 ) {
    // the one shifting less virtual nodes is better
    if (shiftInfo2.numVirtual > shiftInfo1.numVirtual) {
      return true;
    }
    if (shiftInfo2.numVirtual < shiftInfo1.numVirtual) {
      return false;
    }

    // the one shifting fewer person nodes is better
    if (shiftInfo2.numPersons > shiftInfo1.numPersons) {
      return true;
    }
    if (shiftInfo2.numPersons < shiftInfo1.numPersons) {
      return false;
    }

    // the one shifting fewer rel nodes (and everything else being equal) is better
    if (shiftInfo2.numRelationships > shiftInfo1.numRelationships) {
      return true;
    }
    return false;
  },
  //=============================================================

  moveToCorrectPositionAndMoveOtherNodesAsNecessary: function ( newNodeId, nodeToKeepEdgeStraightTo ) {
    // Algorithm:
    //
    // Initially pick the new position for "newNodeId," which keeps the edge to node-"nodeToKeepEdgeStraightTo"
    // as straight as possible while not moving any nodes to the left of "newNodeId" in the current ordering.
    //
    // This new position may force the node next in the ordering to move further right to make space, in
    // which case that node is added to the queue and then the following heuristic is applied:
    //  while queue is not empty:
    //
    //  - pop a node form the queue and move it right just enough to have the desired spacing between the node
    //    and it's left neighbour. Check which nodes were affected because of this move:
    //    nodes to the right, parents & children. Shift those affected accordingly (see below) and add them to the queue.
    //
    //    The rules are:
    //    a) generally all shifted nodes will be shifted the same amount to keep the shape of
    //       the graph as unmodified as possible, with a few exception below
    //    b) all childhubs should stay right below their relationship nodes
    //    c) childhubs wont be shifted while they ramain between the leftmost and rightmost child
    //    d) when a part of the graph needs to be stretched prefer to strech relationship edges
    //       to the right of relationship node. Some of the heuristics below assume that this is the
    //       part that may have been stretched
    //
    // note: does not assert the graph satisfies all the assumptions in BaseGraph.validate(),
    //       in particular this can be called after a childhub was added but before it's relationship was added


    var originalDisturbRank = this.DG.ranks[newNodeId];

    var xcoord = new XCoord(this.DG.positions, this.DG);

    // If newNodeId is the second parent being added to a formerly single-parent relationship,
    // ensure the relationship node's position respects its new non-zero width and separation
    // from the existing parent before computing newNodeId's position.
    var checkRelDisturb = false;
    if (nodeToKeepEdgeStraightTo != newNodeId &&
        this.DG.GG.isRelationship(nodeToKeepEdgeStraightTo) &&
        this.DG.GG.getInEdges(nodeToKeepEdgeStraightTo).length == 2 &&
        this.DG.ranks[nodeToKeepEdgeStraightTo] == originalDisturbRank) {
      if (this.DG.order.vOrder[newNodeId] > this.DG.order.vOrder[nodeToKeepEdgeStraightTo]) {
        var relLeftMin = xcoord.getLeftMostNoDisturbPosition(nodeToKeepEdgeStraightTo);
        if (xcoord.xcoord[nodeToKeepEdgeStraightTo] < relLeftMin) {
          xcoord.xcoord[nodeToKeepEdgeStraightTo] = relLeftMin;
        }
      } else {
        checkRelDisturb = true;
      }
    }

    var leftBoundary  = xcoord.getLeftMostNoDisturbPosition(newNodeId);
    var rightBoundary = xcoord.getRightMostNoDisturbPosition(newNodeId);

    var desiredPosition = this.DG.positions[nodeToKeepEdgeStraightTo];             // insert right above or right below

    if (nodeToKeepEdgeStraightTo != newNodeId) {
      if (this.DG.ranks[nodeToKeepEdgeStraightTo] == originalDisturbRank) {     // insert on the same rank: then instead ot the left or to the right
        if (this.DG.order.vOrder[newNodeId] > this.DG.order.vOrder[nodeToKeepEdgeStraightTo]) {
          desiredPosition = xcoord.getRightEdge(nodeToKeepEdgeStraightTo) + xcoord.getSeparation(newNodeId, nodeToKeepEdgeStraightTo) + xcoord.halfWidth[newNodeId];
        } else {
          desiredPosition = xcoord.getLeftEdge(nodeToKeepEdgeStraightTo) - xcoord.getSeparation(newNodeId, nodeToKeepEdgeStraightTo) - xcoord.halfWidth[newNodeId];
          if (desiredPosition > rightBoundary) {
            desiredPosition = rightBoundary;
          }
        }
      } else if (this.DG.GG.isPerson(newNodeId) && desiredPosition > rightBoundary) {
        desiredPosition = rightBoundary;
      }
    }

    var insertPosition = ( desiredPosition < leftBoundary ) ? leftBoundary : desiredPosition;

    xcoord.xcoord[newNodeId] = insertPosition;

    var shiftAmount = 0;
    if (insertPosition > desiredPosition) {
      shiftAmount = (insertPosition - desiredPosition);
    }

    // find which nodes we need to shift to accomodate this insertion via "domino effect"

    // each entry in the queue is a pair [node, moveAmount]. Once a node is popped from the queue
    // some of the linked nodes are moved the same amount to keep the existing shape of the graph.
    // That movement may in turn trigger anothe rmovement of the original node, so the same
    // node may appear more than once in the queue at the same itme, with different corresponding
    // move amounts. In theory there should be no circular dependencies (e.g. moving A requires moving B
    // which requires moving A again), but in case there is a mistake there is a check which terminates
    // the process after some time.
    var disturbedNodes = new Queue();
    disturbedNodes.push([newNodeId, shiftAmount]);
    if (checkRelDisturb) {
      disturbedNodes.push([nodeToKeepEdgeStraightTo, 0]);
    }

    var iterOuter = 0;
    var iter      = 0;

    var doNotTouch = {};
    var ancestors  = this.DG.GG.getAllAncestors(newNodeId);
    for (var node in ancestors) {
      doNotTouch[node] = true;
      var rank  = this.DG.ranks[node];
      var order = this.DG.order.vOrder[node];
      for (var i = 0; i < order; i++) {
        var u = this.DG.order.order[rank][i];
        doNotTouch[u] = true;
      }
    }

    var totalMove = {};   // for each node: how much the node has been moved by this function

    // The movement algorithm is two-step:
    //  1) first nodes "firmly" linked to each other are moved in the inner while loop
    //  2) then some childhubs get moved depending on which of their children have been shifted -
    //     which may trigger move moves in the inner loop

    // Outer loop. Repeat at most 5 times, as more is likely a run-away algo due to some unexpected circular dependency
    while ( disturbedNodes.size() > 0 && iterOuter < 5 ) {
      iterOuter++;

      var childrenMoved = {};   // for each childhub: which children have been moved (we only move a chldhub if all its children were moved)

      var numNodes             = this.DG.ranks.length;
      var maxExpectedMovements = numNodes*5;

      // inner loop: shift all vertices except childhubs, which only shift if all their children shift
      while ( disturbedNodes.size() > 0 && iter < maxExpectedMovements) {
        iter++;  // prevent unexpected run-away due to some weird circular dependency (should not happen but TODO: check)


        var next     = disturbedNodes.pop();
        var v        = next[0];
        shiftAmount  = next[1];


        var type   = this.DG.GG.type[v];
        var vrank  = this.DG.ranks[v];
        var vorder = this.DG.order.vOrder[v];

        var position    = xcoord.xcoord[v];
        var rightMostOK = xcoord.getRightMostNoDisturbPosition(v);

        if (position > rightMostOK) {
          // the node to the right was disturbed: shift it
          var rightDisturbed = this.DG.order.order[vrank][vorder+1];

          var toMove = position - rightMostOK;

          xcoord.xcoord[rightDisturbed] += toMove;
          totalMove[rightDisturbed]      = totalMove.hasOwnProperty(rightDisturbed) ? totalMove[rightDisturbed] + toMove : toMove;
          disturbedNodes.push([rightDisturbed, toMove]);
        }

        if (v == newNodeId && type != BaseGraph.TYPE.VIRTUALEDGE) {
          continue;
        }

        //if (type == BaseGraph.TYPE.VIRTUALEDGE && rank > 2) continue; // TODO: DEBUG: remove - needed for testing of edge-straightening algo

        var inEdges  = this.DG.GG.getInEdges(v);
        var outEdges = this.DG.GG.getOutEdges(v);

        // go though out- and in- edges and propagate the movement
        //---------
        var skipInEdges = false;
        if ((type == BaseGraph.TYPE.PERSON || type == BaseGraph.TYPE.VIRTUALEDGE) && v == newNodeId) {
          skipInEdges = true;
        }
        if (type == BaseGraph.TYPE.VIRTUALEDGE) {
          var inEdgeV = inEdges[0];
          if (this.DG.ranks[inEdgeV] == vrank) {
            skipInEdges = true;
          }
        }
        // if we need to strech something -> stretch relationship edges to the right of
        if (type == BaseGraph.TYPE.RELATIONSHIP) {
          skipInEdges = true;
          // except the case when inedge comes from a vertex to the left with no other in- or out-edges (a node connected only to this reltionship)
          if (inEdges.length == 2) {
            var parent0 = inEdges[0];
            var parent1 = inEdges[1];
            var order0  = this.DG.order.vOrder[parent0];
            var order1  = this.DG.order.vOrder[parent1];
            if (order0 == vorder-1 && this.DG.GG.getOutEdges(parent0).length == 1 &&
                            this.DG.GG.getInEdges(parent0).length == 0 &&
                            !doNotTouch.hasOwnProperty(parent0) ) {
              if (!totalMove.hasOwnProperty(parent0) || totalMove[parent0] < totalMove[v]) {
                xcoord.xcoord[parent0] += shiftAmount;  // note: we can avoid adding this node to any queues as it is only connected to v
                totalMove[parent0]      = totalMove.hasOwnProperty(parent0) ? totalMove[parent0] + shiftAmount : shiftAmount;
              }
            } else if (order1 == vorder-1 && this.DG.GG.getOutEdges(parent1).length == 1 &&
                                 this.DG.GG.getInEdges(parent1).length == 0 &&
                                 !doNotTouch.hasOwnProperty(parent1)) {
              if (!totalMove.hasOwnProperty(parent1) || totalMove[parent1] < totalMove[v]) {
                xcoord.xcoord[parent1] += shiftAmount;  // note: we can avoid adding this node to any queues as it is only connected to v
                totalMove[parent1]      = totalMove.hasOwnProperty(parent1) ? totalMove[parent1] + shiftAmount : shiftAmount;
              }
            }
          }
        }

        if (!skipInEdges) {
          for (var i = 0; i < inEdges.length; i++) {
            var u     = inEdges[i];
            var typeU = this.DG.GG.type[u];

            if (doNotTouch.hasOwnProperty(u)) {
              continue;
            }
            if (totalMove.hasOwnProperty(u) && totalMove[u] >= totalMove[v]) {
              continue;
            }

            if (type == BaseGraph.TYPE.PERSON && typeU == BaseGraph.TYPE.CHILDHUB) {
              if (childrenMoved.hasOwnProperty(u)) {
                childrenMoved[u]++;
              } else {
                childrenMoved[u] = 1;
              }

              continue;
            }

            if (typeU == BaseGraph.TYPE.VIRTUALEDGE && xcoord.xcoord[u] == xcoord.xcoord[v]) {
              continue;
            }

            var shiftU = totalMove.hasOwnProperty(u) ? Math.min(shiftAmount, Math.max(totalMove[v] - totalMove[u], 0)) : shiftAmount;

            xcoord.xcoord[u] += shiftU;
            totalMove[u]      = totalMove.hasOwnProperty(u) ? totalMove[u] + shiftU : shiftU;
            disturbedNodes.push([u, shiftU]);
          }
        }
        //---------

        //---------
        if (type == BaseGraph.TYPE.CHILDHUB) {
          var rightMostChildPos = 0;
          for (var i = 0; i < outEdges.length; i++) {
            var u   = outEdges[i];
            var pos = xcoord.xcoord[u];
            if (pos > rightMostChildPos) {
              rightMostChildPos = pos;
            }
          }
          if (rightMostChildPos >= xcoord.xcoord[v]) {
            continue;
          } // do not shift children if we are not creating a "bend"
        }

        for (var i = 0; i < outEdges.length; i++) {
          var u = outEdges[i];

          var shiftU = totalMove.hasOwnProperty(u) ? Math.min(shiftAmount, Math.max(totalMove[v] - totalMove[u], 0)) : shiftAmount;

          if (doNotTouch.hasOwnProperty(u)) {
            continue;
          }
          if (totalMove.hasOwnProperty(u) && totalMove[u] >= totalMove[v]) {
            continue;
          }

          if ( this.DG.ranks[u] == vrank ) {
            continue;
          }   // vertices on the same rank will only be shifted if pushed on the right by left neighbours

          if (type == BaseGraph.TYPE.RELATIONSHIP || type == BaseGraph.TYPE.VIRTUALEDGE) {
            var diff = xcoord.xcoord[v] - xcoord.xcoord[u];
            if (diff <= 0) {
              continue;
            }
            if (diff < shiftU) {
              shiftU = diff;
            }
          }

          xcoord.xcoord[u] += shiftU;
          totalMove[u]      = totalMove.hasOwnProperty(u) ? totalMove[u] + shiftU : shiftU;
          disturbedNodes.push([u, shiftU]);
        }
        //---------
      }


      // small loop 2: shift childhubs, if necessary
      for (var chhub in childrenMoved) {
        if (childrenMoved.hasOwnProperty(chhub)) {
          chhub = parseInt(chhub);
          if (doNotTouch.hasOwnProperty(chhub)) {
            continue;
          }
          var children = this.DG.GG.getOutEdges(chhub);
          if (children.length > 0 && children.length == childrenMoved[chhub]) {
            var minShift = Infinity;
            for (var j = 0; j < children.length; j++) {
              if (totalMove[children[j]] < minShift) {
                minShift = totalMove[children[j]];
              }
            }
            if (totalMove.hasOwnProperty(chhub)) {
              if (totalMove[chhub] > minShift) {
                continue;
              }
              minShift -= totalMove[chhub];
            }
            xcoord.xcoord[chhub] += minShift;
            totalMove[chhub]      = totalMove.hasOwnProperty(chhub) ? totalMove[chhub] + minShift : minShift;
            disturbedNodes.push([chhub, minShift]);
          }
        }
      }

    } // big outer while()

    //this.DG.displayGraph(xcoord.xcoord, "after-insert-"+newNodeId);

    this.DG.positions = xcoord.xcoord;

  }
};

export default DynamicPositionedGraph;
