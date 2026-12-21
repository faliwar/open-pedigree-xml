import { cloneObject, Timer } from 'pedigree/model/helpers';
import PedigreeEditorParameters from 'pedigree/pedigreeEditorParameters';
import { translate } from 'pedigree/i18n';
import { sexOf, sexOfProperties, canShareSex, sharedSex, sexAtBirthFor } from 'pedigree/model/twinSex';

/**
 * ...
 *
 * @class Controller
 * @constructor
 */

var Controller = Class.create({
  initialize: function() {
    document.observe('pedigree:graph:clear',               this.handleClearGraph);
    document.observe('pedigree:undo',                      this.handleUndo);
    document.observe('pedigree:redo',                      this.handleRedo);
    document.observe('pedigree:node:remove',               this.handleRemove);
    document.observe('pedigree:node:setproperty',          this.handleSetProperty);
    document.observe('pedigree:node:modify',               this.handleModification);
    document.observe('pedigree:person:drag:newparent',     this.handlePersonDragToNewParent);
    document.observe('pedigree:person:drag:newpartner',    this.handlePersonDragToNewPartner);
    document.observe('pedigree:person:drag:newsibling',    this.handlePersonDragToNewSibling);
    document.observe('pedigree:person:newparent',          this.handlePersonNewParents);
    document.observe('pedigree:person:newsibling',         this.handlePersonNewSibling);
    document.observe('pedigree:person:newpartnerandchild', this.handlePersonNewPartnerAndChild);
    document.observe('pedigree:person:newchildonly',        this.handlePersonNewChildOnly);
    document.observe('pedigree:partnership:newchild',      this.handleRelationshipNewChild);
    document.observe('pedigree:sibling:reorder',           this.handleSiblingReorder);
    document.observe('pedigree:graph:relayout',            this.handleRelayout);
    document.observe('pedigree:person:newartparent',       this.handlePersonNewArtParent);
    document.observe('pedigree:person:drag:newartparent',  this.handlePersonDragToArtParent);
    document.observe('pedigree:person:removeartlink',      this.handlePersonRemoveArtLink);
  },

  /**
   * Adds a gamete donor or a surrogate with a line of descent to the person (assisted
   * reproduction, Bennett et al. 2008 fig. 3 / 2022 fig. 5). The new person is placed beside one of
   * the parents, held there by a hidden link, so that no relationship line is drawn.
   * memo: { personID, kind: 'sperm' | 'egg' | 'surrogate' }
   */
  handlePersonNewArtParent: function(event) {
    var graph = editor.getGraph();
    var childID = event.memo.personID;
    if (!graph.isPerson(childID)) {
      return;
    }
    var parents = graph.DG.GG.getParents(childID).filter(function(p) { return !graph.isVirtualParent(p); });
    if (parents.length === 0) {
      alert(translate('Add the parents first: the donor or surrogate is drawn beside them.'));
      return;
    }
    // beside the woman who carries the pregnancy when there is one, as in the standard figures
    var anchor = parents.filter(function(p) { return graph.getGender(p) == 'F'; })[0];
    if (anchor === undefined) {
      anchor = parents[0];
    }
    var kind = event.memo.kind;
    var changeSet = graph.addNewRelationship(anchor, {}, false, 1, []);
    var linkID = changeSet['new'][0];
    var donorID = changeSet['new'][1];
    var key = Controller._nextArtKey();
    graph.setProperties(linkID, { 'artLink': true });
    graph.setProperties(donorID, {
      'gender': kind == 'sperm' ? 'M' : 'F',
      'artRole': kind == 'surrogate' ? 'surrogate' : 'donor',
      'artKey': key
    });
    editor.getView().applyChanges(changeSet, true);
    Controller._addArtLink(childID, key);

    // now that the line of descent exists, the donor / surrogate can be placed near the child
    // (see _placeDonorsNearChildren in the layout heuristics)
    graph._heuristics.improvePositioning(graph.DG.ranks.slice(0), graph.DG.rankY.slice(0));
    editor.getView().applyChanges({ 'moved': graph._getAllNodes() }, false);

    if (!event.memo.noUndoRedo) {
      editor.getActionStack().addState( event );
    }
  },

  /**
   * Draws a donor / surrogate line of descent from an existing person (e.g. a sister who carried
   * the pregnancy) to the person. memo: { personID, donorID }
   */
  handlePersonDragToArtParent: function(event) {
    var graph = editor.getGraph();
    var childID = event.memo.personID;
    var donorID = event.memo.donorID;
    if (childID == donorID || !graph.isPerson(childID) || !graph.isPerson(donorID)) {
      return;
    }
    var donor = editor.getView().getNode(donorID);
    if (!donor.getArtRole()) {
      donor.setArtRole('donor');
    }
    if (donor.getArtKey() === null) {
      donor.setArtKey(Controller._nextArtKey());
    }
    graph.setProperties(donorID, donor.getProperties());
    Controller._addArtLink(childID, donor.getArtKey());

    if (!event.memo.noUndoRedo) {
      editor.getActionStack().addState( event );
    }
  },

  /**
   * Deletes the donor / surrogate line of descent with this key going to the person (the donor
   * or surrogate is kept). memo: { personID, key }
   */
  handlePersonRemoveArtLink: function(event) {
    var graph = editor.getGraph();
    var childID = event.memo.personID;
    var key = parseInt(event.memo.key, 10);
    if (!graph.isPerson(childID)) {
      return;
    }
    var child = editor.getView().getNode(childID);
    var links = child.getArtLinks();
    if (links.indexOf(key) < 0) {
      return;
    }
    child.setArtLinks(links.filter(function(k) { return k !== key; }));
    graph.setProperties(childID, child.getProperties());

    if (!event.memo.noUndoRedo) {
      event.memo._opxDesc = translate('Deleted a donor / surrogate line of descent');
      editor.getActionStack().addState( event );
    }
  },

  handleRelayout: function(event) {
    editor.relayout();
  },

  handleUndo: function(event) {
    editor.getActionStack().undo();
  },

  handleRedo: function(event) {
    editor.getActionStack().redo();
  },

  handleClearGraph: function(event) {
    var changeSet = editor.getGraph().clearAll();
    editor.getView().applyChanges(changeSet, true);

    editor.getWorkspace().centerAroundNode(0, true);
    editor.getWorkspace().revealCanvas();

    if (!event.memo.noUndoRedo) {
      editor.getActionStack().addState( event );
    }
  },

  handleRemove: function(event) {
    var nodeID = event.memo.nodeID;

    // get the list of affected nodes
    var disconnectedList = editor.getGraph().getDisconnectedSetIfNodeRemoved(nodeID);

    var removeSelected = function() {
      try {
        var changeSet = editor.getGraph().removeNodes(disconnectedList);

        editor.getView().applyChanges(changeSet, true);

        var changeSet = editor.getGraph().improvePosition();
        editor.getView().applyChanges(changeSet, true);

        if (!event.memo.noUndoRedo) {
          editor.getActionStack().addState( event );
        }
      } catch(err) {
      }
    };

    // Check if any collateral real people will be removed (real people other than the deleted node itself)
    var collateralRealPeople = 0;
    for (var i = 0; i < disconnectedList.length; i++) {
      var nid = disconnectedList[i];
      if (nid != nodeID && editor.getGraph().isPerson(nid) && !editor.getGraph().isVirtualParent(nid) && !editor.getGraph().isVirtualDummyChild(nid)) {
        collateralRealPeople++;
      }
    }

    // if there are no collateral real people or this removal is done as part of an undo/redo action
    // => just remove without asking any questions or highlighting any nodes
    if (collateralRealPeople === 0 || event.memo.hasOwnProperty('noUndoRedo')) {
      removeSelected();
      return;
    }

    // otherwise remove current highlighting and highlight all nodes which will be removed
    editor.getView().unmarkAll();
    for (var i = 0; i < disconnectedList.length; i++) {
      var nextHighlight = disconnectedList[i];
      var node = editor.getView().getNode(nextHighlight);
      if (node && (!node.isVirtual || !node.isVirtual())) {
        node.getGraphics().markPermanently();
      }
    }

    var unhighlightSelected = function() {
      for (var i = 0; i < disconnectedList.length; i++) {
        var nextHighlight = disconnectedList[i];
        var node = editor.getView().getNode(nextHighlight);
        if (node && (!node.isVirtual || !node.isVirtual())) {
          node.getGraphics().unmark();
        }
      }
    };

    // ...and display a OK/Cancel dialogue, calling "removeSelected()" on OK and "unhighlightSelected" on Cancel
    if (window.confirm('All highlighted nodes will be removed. Do you want to proceed?')) {
      removeSelected();
    } else {
      unhighlightSelected();
    }
  },

  handleSetProperty: function(event) {
    var nodeID     = event.memo.nodeID;
    var properties = event.memo.properties;
    var undoEvent  = {'eventName': event.eventName, 'memo': {'nodeID': nodeID, 'properties': cloneObject(event.memo.properties)}};

    var node    = editor.getView().getNode(nodeID);
    var changed = false;
    // Capture both sides before either setter can remove a term from the opposite list.
    var hpoBefore = properties.hasOwnProperty('setHPO') && properties.hasOwnProperty('setHPOAbsent')
      ? { setHPO: node.getHPO().slice(0), setHPOAbsent: node.getHPOAbsent() } : null;

    var twinUpdate = undefined;
    var reconcileTwinSex = false;
    var needUpdateAncestors = false;
    var needRelayout = false;
    var branchOnlyRelayout = false;
    var needUpdateRelationship = false;
    var needUpdateAllRelationships = false;

    var changedValue = false;

    for (var propertySetFunction in properties) {
      if (properties.hasOwnProperty(propertySetFunction)) {
        var propValue = properties[propertySetFunction];

        if (!Controller._validatePropertyValue( nodeID, propertySetFunction, propValue)) {
          continue;
        }

        // prepare undo event
        var propertyGetFunction =  propertySetFunction.replace('set','get');
        var oldValue = node[propertyGetFunction]();
        if (oldValue == propValue) {
          continue;
        }

        if (Object.prototype.toString.call(oldValue) === '[object Array]') {
          oldValue = oldValue.slice(0);
        }

        undoEvent.memo.properties[propertySetFunction] = oldValue;

        // a phenotype is either present or absent: setting one list can change the other, so
        // undo restores both
        if (propertySetFunction == 'setHPOAbsent' && !properties.hasOwnProperty('setHPO')) {
          undoEvent.memo.properties['setHPO'] = node.getHPO().slice(0);
        }
        if (propertySetFunction == 'setHPO' && node.getHPOAbsent && !properties.hasOwnProperty('setHPOAbsent')) {
          undoEvent.memo.properties['setHPOAbsent'] = node.getHPOAbsent();
        }

        // monozygotic and "zygosity unknown" exclude each other: undo restores both
        if (propertySetFunction == 'setMonozygotic' && node.getZygosityUnknown) {
          undoEvent.memo.properties['setZygosityUnknown'] = node.getZygosityUnknown();
        }
        if (propertySetFunction == 'setZygosityUnknown') {
          undoEvent.memo.properties['setMonozygotic'] = node.getMonozygotic();
        }

        if (propertySetFunction == 'setProband') {
          // undoing a proband change means making the previous proband the proband again
          undoEvent.memo.nodeID = editor.getGraph().getProbandId();
          undoEvent.memo.properties = {'setProband': true};
        }

        if (propertySetFunction == 'setDeathDate' || propertySetFunction == 'setBirthDate') {
          // some browsers may not treat the date string as provided by the date widget the same way,
          // so convert to the least common denominator which seems to be the toDateString()
          if (propValue != '') {
            try {
              var parsedDate = new Date(propValue);
              propValue = parsedDate.toDateString();
            } catch (err) {
              // in case date did not parse: set date exactly as provided
            }
          }
        }

        // sometimes UNDO includes more then the property itself: e.g. changing life status
        // from "dead" to "alive" also clears the death date. Need to add it to the "undo" event
        if (propertySetFunction == 'setLifeStatus') {
          undoEvent.memo.properties['setDeathDate']    = node.getDeathDate();
          undoEvent.memo.properties['setGestationAge'] = node.getGestationAge();
          undoEvent.memo.properties['setBirthDate']    = node.getBirthDate();
          undoEvent.memo.properties['setAdoptionStatus'] = node.getAdoptionStatus ? node.getAdoptionStatus() : (node.getAdopted() ? 'in' : '');
        }
        if (propertySetFunction == 'setDeathDate') {
          undoEvent.memo.properties['setLifeStatus'] = node.getLifeStatus();
        }
        if (propertySetFunction == 'setBirthDate') {
          undoEvent.memo.properties['setAgeInput'] = node.getAgeInput();
        }
        if (propertySetFunction == 'setAgeInput') {
          undoEvent.memo.properties['setBirthDate'] = node.getBirthDate();
        }
        if (propertySetFunction == 'setDisorders') {
          undoEvent.memo.properties['setCarrierStatus'] = node.getCarrierStatus();
        }
        if (propertySetFunction == 'setCarrierStatus') {
          undoEvent.memo.properties['setDisorders'] = node.getDisorders().slice(0);
        }

        var field = propertySetFunction.replace(/^set/, '').toLowerCase();
        node[propertySetFunction](propValue);
        document.fire(`pedigree:person:set:${field}`, {
          'node': node,
          'value': propValue,
        });

        if (propertySetFunction == 'setDisorders') {
          var newDisorders = node[propertyGetFunction]();
          if (JSON.stringify(oldValue) == JSON.stringify(newDisorders)) {
            continue;
          }
        }

        changedValue = true;

        // Monozygotic twins share the sex, not necessarily the gender identity the symbol shows
        // (Bennett et al. 2022): a new symbol for one twin is not copied to the others. When it no
        // longer matches the twins' sex and no sex at birth is recorded, that sex is recorded for
        // this person (e.g. a circle with AMAB), so the twins keep the same sex.
        if (propertySetFunction == 'setGender' && node.getMonozygotic() && node.getSexAtBirth && !node.getSexAtBirth()) {
          var coTwinSex = sharedSex(Controller._coTwins(nodeID).map(function(t) {
            return sexOfProperties(editor.getGraph().getProperties(t));
          }));
          // includes a diamond (non-binary): it is then drawn with the twins' sex at birth under it
          if (coTwinSex && sexOf(node.getGender(), '') !== coTwinSex) {
            undoEvent.memo.properties['setSexAtBirth'] = '';
            node.setSexAtBirth(sexAtBirthFor(coTwinSex));
          }
        }
        if (propertySetFunction == 'setSexAtBirth' && node.getMonozygotic()) {
          reconcileTwinSex = true;
        }

        if (propertySetFunction == 'setAdoptionStatus') {
          // adopted in: dashed line of descent; adopted out: solid line
          needUpdateRelationship = true;
        }

        if (propertySetFunction == 'setAdopted' || propertySetFunction == 'setAdoptionStatus') {
          needUpdateAncestors = true;
          if (!twinUpdate) {
            twinUpdate = {};
          }
          twinUpdate[propertySetFunction] = propValue;
        }

        if (propertySetFunction == 'setMonozygotic' || propertySetFunction == 'setZygosityUnknown') {
          // the two are exclusive: setting one may clear the other, on every twin of the group
          twinUpdate = twinUpdate || {};
          twinUpdate['setMonozygotic'] = node.getMonozygotic();
          twinUpdate['setZygosityUnknown'] = node.getZygosityUnknown();
          needUpdateRelationship = true;
        }

        if (propertySetFunction == 'setConsultand' || propertySetFunction == 'setProband') {
          // hidden branches are worked out from the consultand
          needRelayout = Controller._anyCollapsed();
        }

        if (propertySetFunction == 'setConsanguinity' || propertySetFunction == 'setBrokenStatus') {
          // this updates the relationship lines, as well as any lines
          // crossed by the relationship llines to maintain correct crossing graphics
          needUpdateRelationship = true;
        }

        if (propertySetFunction == 'setCollapsed') {
          // Hiding or showing a branch changes how much room it takes.
          needRelayout = true;
          branchOnlyRelayout = Object.keys(properties).length === 1;
        }

        if (propertySetFunction == 'setLostContact' || propertySetFunction == 'setProband') {
          // it is hard to say which of the incoming/outgoing lines needs to be redraws/updated,
          // so it is easier to just redraw all
          needUpdateAllRelationships = true;
        }
      }
    }

    // some properties should be the same for all the twins. If one of those
    // was changed, need to update all the twins
    // a new sex at birth for a monozygotic twin applies to the whole twin group
    if (reconcileTwinSex) {
      Controller._shareTwinSex(nodeID);
    }

    if (twinUpdate) {
      var allTwins = editor.getGraph().getAllTwinsSortedByOrder(nodeID);
      for (var propertySetFunction in twinUpdate) {
        if (twinUpdate.hasOwnProperty(propertySetFunction)) {
          var propValue = twinUpdate[propertySetFunction];

          for (var i = 0; i < allTwins.length; i++) {
            var twin = allTwins[i];
            if (twin == nodeID) {
              continue;
            }
            var twinNode = editor.getView().getNode(twin);
            twinNode[propertySetFunction](propValue);
            var twinProperties = twinNode.getProperties();
            editor.getGraph().setProperties( twin, twinProperties );
          }
        }
      }
    }

    var allProperties = node.getProperties();
    editor.getGraph().setProperties( nodeID, allProperties );

    if (needRelayout) {
      var relayoutChanges = editor.getGraph().relayout();
      if (relayoutChanges && relayoutChanges.moved) {
        editor.getView().applyChanges(relayoutChanges, false, branchOnlyRelayout);
        editor.getWorkspace().adjustSizeToScreen();
      }
    }

    if (needUpdateAncestors) {
      var changeSet = editor.getGraph().updateAncestors();
      editor.getView().applyChanges(changeSet, true);
    }

    if (needUpdateAllRelationships) {
      var rels = editor.getGraph().getAllRelatedRelationships(nodeID);
      if (properties && properties.hasOwnProperty('setProband')) {
        for (var rId = 0; rId <= editor.getGraph().getMaxNodeId(); rId++) {
          if (editor.getGraph().isRelationship(rId) && rels.indexOf(rId) === -1) {
            rels.push(rId);
          }
        }
      }
      var changeSet = {'moved': rels};
      editor.getView().applyChanges(changeSet, true);
    }

    if (needUpdateRelationship) {
      var relID = editor.getGraph().isRelationship(nodeID) ? nodeID : editor.getGraph().getParentRelationship(nodeID);
      if (relID !== null && relID !== undefined) {
        var changeSet = {'moved': [relID]};
        editor.getView().applyChanges(changeSet, true);
      }
    }

    editor.getNodeMenu().update();  // for example, user selected a wrong gender in the nodeMenu, which
    // gets reverted back - need to select the correct one in the nodeMenu as well

    if (!event.memo.noUndoRedo && changedValue) {
      if (hpoBefore) Object.assign(undoEvent.memo.properties, hpoBefore);
      editor.getActionStack().addState( event, undoEvent );
    }
  },

  handleModification: function(event) {
    try {
      var nodeID        = event.memo.nodeID;
      var modifications = event.memo.modifications;

      var node = editor.getView().getNode(nodeID);

      //var allProperties = node.getProperties();

      for (var modificationType in modifications) {
        if (modifications.hasOwnProperty(modificationType)) {
          var modValue = modifications[modificationType];

          if (modificationType == 'addTwin') {
            var numNewTwins = modValue - 1; // current node is one of the twins, so need to create one less
            for (var i = 0; i < numNewTwins; i++ ) {
              var twinProperty = { 'gender': node.getGender() };
              var changeSet = editor.getGraph().addTwin( nodeID, twinProperty );
              editor.getView().applyChanges(changeSet, true);
            }
            node.assignProperties(editor.getGraph().getProperties(nodeID));
          }

          if (modificationType == 'setTwinOf') {
            if (!Controller._setTwinOf(nodeID, modValue)) {
              editor.getNodeMenu().update();
              return;  // nothing changed: no undo step
            }
          }

          if (modificationType == 'makePlaceholder') {
          // TODO
          }
        }
      }

      if (!event.memo.noUndoRedo) {
        editor.getActionStack().addState( event );
      }

    } catch(err) {
    }
  },

  handlePersonDragToNewParent: function(event) {

    var personID = event.memo.personID;
    var parentID = event.memo.parentID;
    if (!editor.getGraph().isPerson(personID) || !editor.getGraph().isValidID(parentID)) {
      return;
    }

    if (editor.getGraph().isChildless(parentID)) {
      editor.getController().handleSetProperty( { 'memo': { 'nodeID': personID, 'properties': { 'setAdopted': true }, 'noUndoRedo': true } } );
    }

    try {
      var changeSet = editor.getGraph().assignParent(parentID, personID);
      editor.getView().applyChanges(changeSet, true);

      if (changeSet && Array.isArray(changeSet.moved) && changeSet.moved.indexOf(personID) != -1) {
        editor.getWorkspace().centerAroundNode(personID, true);
      }

      if (!event.memo.noUndoRedo) {
        editor.getActionStack().addState( event );
      }

    } catch(err) {
      console.error('handlePersonDragToNewParent error:', err);
    }
  },

  handlePersonNewParents: function(event) {

    var personID = (event.memo.personID !== undefined) ? event.memo.personID : event.memo.nodeID;
    if (!editor.getGraph().isPerson(personID)) {
      return;
    }

    var changeSet = editor.getGraph().addNewParents(personID);
    editor.getView().applyChanges(changeSet, true);

    if (!event.memo.noUndoRedo) {
      editor.getActionStack().addState( event );
    }

    return changeSet['new'][0]; // new relationship
  },

  handlePersonNewSibling: function(event) {

    // { "personID": id, "childParams": data.params.parameters, "preferLeft": false };
    var personID    = event.memo.personID;
    var childParams = event.memo.childParams ? cloneObject(event.memo.childParams) : {};
    var numTwins    = event.memo.twins ? event.memo.twins : 1;
    var numPersons  = event.memo.groupSize ? event.memo.groupSize : 0;

    var parentRelationship = editor.getGraph().getParentRelationship(personID);

    if (parentRelationship === null) {
      if (numPersons > 0) {
        childParams['numPersons'] = numPersons;
      }
      var changeSet = editor.getGraph().addNewParentlessSibling(personID, childParams, numTwins);
      editor.getView().applyChanges(changeSet, true);

      if (!event.memo.noUndoRedo) {
        editor.getActionStack().addState( event );
      }
      return;
    }

    if (event.memo.twins) {
      var nextEvent = { 'nodeID': personID, 'modifications': { 'addTwin': event.memo.twins }, 'noUndoRedo': true };
      editor.getController().handleModification( { 'memo': nextEvent } );
    } else {
      var nextEvent = { 'partnershipID': parentRelationship, 'childParams': childParams, 'noUndoRedo': true };
      if (event.memo.groupSize) {
        nextEvent['groupSize'] = event.memo.groupSize;
      }

      editor.getController().handleRelationshipNewChild( { 'memo': nextEvent } );
    }

    if (!event.memo.noUndoRedo) {
      editor.getActionStack().addState( event );
    }
  },

  handlePersonDragToNewSibling: function(event) {

    var sibling1 = event.memo.sibling1ID;
    var sibling2 = event.memo.sibling2ID;

    var parentRelationship = editor.getGraph().getParentRelationship(sibling1);
    if (parentRelationship == null) {
      parentRelationship = editor.getGraph().getParentRelationship(sibling2);
    }

    if (parentRelationship === null) {
      var changeSet = editor.getGraph().assignParentlessSiblings(sibling1, sibling2);
      editor.getView().applyChanges(changeSet, true);

      if (!event.memo.noUndoRedo) {
        editor.getActionStack().addState( event );
      }
      return;
    }

    if (editor.getGraph().getParentRelationship(sibling2) != parentRelationship) {
      // assign sibling 2 to this relationship: covers the case when none have parents or sibling1 has parents
      editor.getController().handlePersonDragToNewParent( { 'memo': { 'personID': sibling2, 'parentID': parentRelationship, 'noUndoRedo': true } } );
    } else {
      // assign sibling 1 to this relationship
      editor.getController().handlePersonDragToNewParent( { 'memo': { 'personID': sibling1, 'parentID': parentRelationship, 'noUndoRedo': true } } );
    }

    if (!event.memo.noUndoRedo) {
      editor.getActionStack().addState( event );
    }
  },

  handlePersonNewPartnerAndChild: function(event) {
    var timer = new Timer();

    try {

      var personID    = event.memo.personID;
      if (!editor.getGraph().isPerson(personID)) {
        return;
      }

      var singleChildren = editor.getGraph().getSingleParentChildren(personID);
      if (!event.memo.noUndoRedo && event.memo.sharedChildren === undefined) {
        if (singleChildren.length > 1) {
          editor.getSharedChildrenDialog().show({
            parentID: personID,
            childrenIDs: singleChildren,
            onConfirm: function(selectedChildren) {
              var newMemo = cloneObject(event.memo);
              newMemo.sharedChildren = selectedChildren;
              editor.getController().handlePersonNewPartnerAndChild({ memo: newMemo });
            },
            onCancel: function() {
              // User canceled
            }
          });
          return;
        } else if (singleChildren.length === 1) {
          event.memo.sharedChildren = singleChildren.slice(0);
        } else {
          event.memo.sharedChildren = [];
        }
      }

      var preferLeft  = event.memo.preferLeft;
      var childParams = event.memo.childParams ? cloneObject(event.memo.childParams) : {};
      var numTwins    = event.memo.twins ? event.memo.twins : 1;
      var numPersons  = event.memo.groupSize ? event.memo.groupSize : 0;

      if (editor.getGraph().isChildless(personID)) {
        childParams['isAdopted'] = true;
      }

      if (numPersons > 0) {
        childParams['numPersons'] = numPersons;
      }

      var sharedChildren = event.memo.sharedChildren || [];
      var changeSet = editor.getGraph().addNewRelationship(personID, childParams, preferLeft, numTwins, sharedChildren);
      editor.getView().applyChanges(changeSet, true);

      if (!event.memo.noUndoRedo) {
        editor.getActionStack().addState( event );
      }

    } catch(err) {
    }

    timer.printSinceLast('=== Total new partner+child runtime: ');
  },

  handlePersonNewChildOnly: function(event) {
    var timer = new Timer();

    try {
      var personID    = event.memo.personID;
      if (!editor.getGraph().isPerson(personID)) {
        return;
      }
      var childParams = event.memo.childParams ? cloneObject(event.memo.childParams) : {};
      var numTwins    = event.memo.twins ? event.memo.twins : 1;
      var numPersons  = event.memo.groupSize ? event.memo.groupSize : 0;

      // a person who already has children with no partner drawn gets the new child in that same
      // sibship; a second single-parent family would draw two separate lines of descent (and the
      // layout raises one of them above the person)
      var GG = editor.getGraph().DG.GG;
      var singleParentRel = (GG.getAllRelationships(personID) || []).filter(function(rel) {
        return GG.getParents(rel).length === 1;
      })[0];
      if (singleParentRel !== undefined) {
        var childEvent = { 'partnershipID': singleParentRel, 'childParams': event.memo.childParams ? cloneObject(event.memo.childParams) : {}, 'noUndoRedo': true };
        if (event.memo.twins) childEvent['twins'] = event.memo.twins;
        if (event.memo.groupSize) childEvent['groupSize'] = event.memo.groupSize;
        editor.getController().handleRelationshipNewChild({ 'memo': childEvent });
        if (!event.memo.noUndoRedo) {
          editor.getActionStack().addState( event );
        }
        return;
      }

      if (numPersons > 0) {
        childParams['numPersons'] = numPersons;
      }

      var changeSet = editor.getGraph().addNewChildWithoutPartner(personID, childParams, numTwins);
      editor.getView().applyChanges(changeSet, true);

      if (!event.memo.noUndoRedo) {
        editor.getActionStack().addState( event );
      }

    } catch(err) {
    }

    timer.printSinceLast('=== Total new child without partner runtime: ');
  },

  handlePersonDragToNewPartner: function(event) {

    var personID  = event.memo.personID;
    var partnerID = event.memo.partnerID;
    if (!editor.getGraph().isPerson(personID) || !editor.getGraph().isPerson(partnerID)) {
      return;
    }

    var p1Children = editor.getGraph().getSingleParentChildren(personID);
    var p2Children = editor.getGraph().getSingleParentChildren(partnerID);

    if (!event.memo.noUndoRedo && event.memo.sharedChildren === undefined) {
      if (p1Children.length > 1) {
        editor.getSharedChildrenDialog().show({
          parentID: personID,
          childrenIDs: p1Children,
          onConfirm: function(selectedChildren) {
            var newMemo = cloneObject(event.memo);
            newMemo.sharedChildren = selectedChildren;
            editor.getController().handlePersonDragToNewPartner({ memo: newMemo });
          },
          onCancel: function() {
            // User canceled
          }
        });
        return;
      } else if (p2Children.length > 1) {
        editor.getSharedChildrenDialog().show({
          parentID: partnerID,
          childrenIDs: p2Children,
          onConfirm: function(selectedChildren) {
            var newMemo = cloneObject(event.memo);
            newMemo.sharedChildren = selectedChildren;
            editor.getController().handlePersonDragToNewPartner({ memo: newMemo });
          },
          onCancel: function() {
            // User canceled
          }
        });
        return;
      } else if (p1Children.length === 1) {
        event.memo.sharedChildren = p1Children.slice(0);
      } else if (p2Children.length === 1) {
        event.memo.sharedChildren = p2Children.slice(0);
      } else {
        event.memo.sharedChildren = [];
      }
    }

    var childProperties = {};
    if (editor.getGraph().isChildless(personID) || editor.getGraph().isChildless(partnerID)) {
      childProperties = { 'isAdopted': true };
    }

    // when partnering up a node with unknown gender with a node of known gender
    // change the unknown gender to the opposite of known
    var node1 = editor.getView().getNode(personID);
    var node2 = editor.getView().getNode(partnerID);

    if (node1.getGender() == 'U' && node2.getGender() != 'U') {
      var gender1 = editor.getGraph().getOppositeGender(partnerID);
      node1.setGender(gender1);
      editor.getGraph().setProperties( personID, node1.getProperties() );
    } else if (node1.getGender() != 'U' && node2.getGender() == 'U') {
      var gender2 = editor.getGraph().getOppositeGender(personID);
      node2.setGender(gender2);
      editor.getGraph().setProperties( partnerID, node2.getProperties() );
    }

    // TODO: propagate change of gender down the partnership chain

    var sharedChildren = event.memo.sharedChildren || [];
    var changeSet = editor.getGraph().assignPartner(personID, partnerID, childProperties, sharedChildren);
    editor.getView().applyChanges(changeSet, true);

    // Linking two people who were drawn apart leaves a long relationship line across everyone
    // between them: arrange the pedigree again so that the couple sits together
    if (Controller._peopleBetween(personID, partnerID) > 0) {
      var relayoutChanges = editor.getGraph().relayout();
      if (relayoutChanges && relayoutChanges.moved) {
        editor.getView().applyChanges(relayoutChanges, false);
        editor.getWorkspace().adjustSizeToScreen();
      }
    }

    if (!event.memo.noUndoRedo) {
      editor.getActionStack().addState( event );
    }
  },

  handleRelationshipNewChild: function(event) {

    var partnershipID = event.memo.partnershipID;
    if (!editor.getGraph().isRelationship(partnershipID)) {
      return;
    }

    var numTwins = event.memo.twins ? event.memo.twins : 1;

    var childParams = cloneObject(event.memo.childParams);
    if (editor.getGraph().isChildless(partnershipID)) {
      childParams['isAdopted'] = true;
    }

    var numPersons = event.memo.groupSize ? event.memo.groupSize : 0;
    if (numPersons > 0) {
      childParams['numPersons'] = numPersons;
    }

    var changeSet = editor.getGraph().addNewChild(partnershipID, childParams, numTwins);
    editor.getView().applyChanges(changeSet, true);

    if (!event.memo.noUndoRedo) {
      editor.getActionStack().addState( event );
    }
  },

  handleSiblingReorder: function(event) {
    var personID  = event.memo.personID;
    var siblingID = event.memo.siblingID;

    if (!editor.getGraph().isPerson(personID) || !editor.getGraph().isPerson(siblingID)) {
      return;
    }

    try {
      var changeSet = editor.getGraph().reorderSiblings(personID, siblingID);
      editor.getView().applyChanges(changeSet, true);

      if (!event.memo.noUndoRedo) {
        editor.getActionStack().addState( event );
      }
    } catch(err) {
    }
  }
});

/** The other members of this person's twin group */
Controller._coTwins = function(nodeID) {
  return editor.getGraph().getAllTwinsSortedByOrder(nodeID).filter(function(t) { return t != nodeID; });
};

/**
 * Gives the other monozygotic twins the sex of this person: a twin whose symbol already shows
 * that sex needs no annotation; the others get the sex at birth written under the symbol.
 */
Controller._shareTwinSex = function(nodeID) {
  var node = editor.getView().getNode(nodeID);
  var sex = sexOf(node.getGender(), node.getSexAtBirth());
  var unassigned = node.getSexAtBirth() === 'UAAB';
  Controller._coTwins(nodeID).forEach(function(t) {
    var twinNode = editor.getView().getNode(t);
    if (!twinNode || !twinNode.setSexAtBirth || !twinNode.getMonozygotic()) return;
    var twinSex = sexOf(twinNode.getGender(), twinNode.getSexAtBirth());
    if (twinSex === sex && (twinNode.getSexAtBirth() === 'UAAB') === unassigned) return;
    var symbolSex = sexOf(twinNode.getGender(), '');
    twinNode.setSexAtBirth(unassigned ? 'UAAB' : (symbolSex === sex ? '' : sexAtBirthFor(sex)));
    editor.getGraph().setProperties(t, twinNode.getProperties());
  });
};

/** True when at least one branch is hidden */
Controller._anyCollapsed = function() {
  var GG = editor.getGraph().DG.GG;
  for (var i = 0; i <= GG.getMaxRealVertexId(); i++) {
    if (GG.isPerson(i) && (GG.properties[i] || {}).collapsed) {
      return true;
    }
  }
  return false;
};

/**
 * Shows every hidden branch at once ("Show all hidden branches" in the Tools menu), and exits
 * Focus Mode if active. One step in the undo history when collapsed branches were expanded.
 */
Controller.expandAll = function() {
  var graph = editor.getGraph();
  var collapsedChanged = false;
  var focusCleared = graph.clearFocusMode ? graph.clearFocusMode() : false;
  for (var id = 0; id <= graph.getMaxNodeId(); id++) {
    var node = graph.isPerson(id) ? editor.getView().getNode(id) : null;
    if (node && node.getCollapsed && node.getCollapsed()) {
      node.setCollapsed(false);
      graph.setProperties(id, node.getProperties());
      collapsedChanged = true;
    }
  }
  if (!collapsedChanged && !focusCleared) {
    return false;
  }
  var relayoutChanges = graph.relayout();
  if (relayoutChanges && relayoutChanges.moved) {
    editor.getView().applyChanges(relayoutChanges, false);
    editor.getWorkspace().adjustSizeToScreen();
  }
  if (editor.getOverlay && editor.getOverlay() && editor.getOverlay().updateFocusLegend) {
    editor.getOverlay().updateFocusLegend();
  }
  if (collapsedChanged) {
    editor.getActionStack().addState(null, null, editor.getSaveLoadEngine().serialize());
  }
  return true;
};

/**
 * Focuses the pedigree chart on `personId` up to `maxDegree` relationship steps, hiding everyone
 * outside that neighborhood even when consanguinity loops are present.
 */
Controller.setFocusMode = function(personId, maxDegree) {
  var graph = editor.getGraph();
  personId = parseInt(personId, 10);
  var current = graph.getFocusMode ? graph.getFocusMode() : null;
  var deg = Math.max(1, parseInt(maxDegree, 10) || (current ? current.maxDegree : 2));
  if (current && current.personId === personId && current.maxDegree === deg) {
    return false;
  }
  if (!graph.setFocusMode || !graph.setFocusMode(personId, deg)) {
    return false;
  }
  var relayoutChanges = graph.relayout();
  if (relayoutChanges && relayoutChanges.moved) {
    editor.getView().applyChanges(relayoutChanges, false);
    editor.getWorkspace().adjustSizeToScreen();
  }
  if (editor.getOverlay && editor.getOverlay() && editor.getOverlay().updateFocusLegend) {
    editor.getOverlay().updateFocusLegend();
    editor.getOverlay().redraw();
  }
  return true;
};

/**
 * Exits Focus Mode and restores the full pedigree layout.
 */
Controller.clearFocusMode = function() {
  var graph = editor.getGraph();
  if (!graph.clearFocusMode || !graph.clearFocusMode()) {
    return false;
  }
  var relayoutChanges = graph.relayout();
  if (relayoutChanges && relayoutChanges.moved) {
    editor.getView().applyChanges(relayoutChanges, false);
    editor.getWorkspace().adjustSizeToScreen();
  }
  if (editor.getOverlay && editor.getOverlay() && editor.getOverlay().updateFocusLegend) {
    editor.getOverlay().updateFocusLegend();
    editor.getOverlay().redraw();
  }
  return true;
};

/** An unused key for a donor / surrogate (see Person.getArtKey) */
Controller._nextArtKey = function() {
  var GG = editor.getGraph().DG.GG;
  var max = 0;
  for (var i = 0; i <= GG.getMaxRealVertexId(); i++) {
    var key = GG.properties[i] ? GG.properties[i].artKey : undefined;
    if (typeof key === 'number' && key > max) {
      max = key;
    }
  }
  return max + 1;
};

/** Adds the line of descent from the donor / surrogate with this key to the child */
Controller._addArtLink = function(childID, key) {
  var child = editor.getView().getNode(childID);
  child.setArtLinks(child.getArtLinks().concat([key]));
  editor.getGraph().setProperties(childID, child.getProperties());
};

/**
 * Number of people drawn between two people of the same generation (0 when they are neighbours
 * or in different generations).
 */
Controller._peopleBetween = function(id1, id2) {
  var DG = editor.getGraph().DG;
  if (DG.ranks[id1] !== DG.ranks[id2]) {
    return 0;
  }
  var order = DG.order.order[DG.ranks[id1]];
  var from = Math.min(DG.order.vOrder[id1], DG.order.vOrder[id2]);
  var to = Math.max(DG.order.vOrder[id1], DG.order.vOrder[id2]);
  var count = 0;
  for (var i = from + 1; i < to; i++) {
    var props = DG.GG.isPerson(order[i]) ? (DG.GG.properties[order[i]] || {}) : null;
    if (props && !props.isVirtualParent && !props.isVirtualDummyChild && !props.isPlaceholder) {
      count++;
    }
  }
  return count;
};

/**
 * Makes nodeID a twin of siblingID (joins siblingID's twin group), or not a twin when
 * siblingID is ''. Twins are drawn next to each other, so the chart is re-laid out.
 * Returns false when nothing changed.
 */
Controller._setTwinOf = function(nodeID, siblingID) {
  var graph = editor.getGraph();
  var GG = graph.DG.GG;
  var parentRel = graph.getParentRelationship(nodeID);
  if (parentRel === null || parentRel === undefined) {
    return false;
  }
  var target = (siblingID === '' || siblingID === null || siblingID === undefined) ? null : parseInt(siblingID, 10);
  if (target !== null && (target == nodeID || graph.getParentRelationship(target) != parentRel)) {
    return false;
  }

  var oldGroup = GG.getTwinGroupId(nodeID);
  var oldTwins = graph.getAllTwinsSortedByOrder(nodeID).filter(function(t) { return t != nodeID; });
  if (target === null && oldGroup === null) {
    return false;
  }
  if (target !== null && oldGroup !== null && GG.getTwinGroupId(target) === oldGroup) {
    return false;
  }

  // the view node holds its own copy of the properties: keep both in sync
  var setTwin = function(id, group, mz) {
    var node = editor.getView().getNode(id);
    node.setTwinGroup(group);
    node.setMonozygotic(!!mz);
    graph.setProperties(id, node.getProperties());
  };

  // leave the old group; a twin left alone is no longer a twin
  if (oldGroup !== null) {
    setTwin(nodeID, null, false);
    if (oldTwins.length === 1) {
      setTwin(oldTwins[0], null, false);
    }
  }

  if (target !== null) {
    var group = GG.getTwinGroupId(target);
    if (group === null) {
      group = GG.getUnusedTwinGroupId(parentRel);
      setTwin(target, group, false);
    }
    // monozygotic twins share the sex: keep it only if this person matches
    var groupTwins = graph.getAllTwinsSortedByOrder(target);
    var mz = !!GG.properties[target].monozygotic &&
      canShareSex([sexOfProperties(GG.properties[nodeID]), sexOfProperties(GG.properties[target])]);
    setTwin(nodeID, group, mz);
    if (!mz) {
      groupTwins.forEach(function(t) { setTwin(t, group, false); });
    }
  }

  var changeSet = graph.relayout();
  if (changeSet && changeSet.moved) {
    editor.getView().applyChanges(changeSet, false);
    editor.getWorkspace().adjustSizeToScreen();
  }
  editor.getNodeMenu().update();
  return true;
};

Controller._validatePropertyValue = function( nodeID, propertySetFunction, propValue) {
  if (propertySetFunction == 'setGender') {
    var possibleGenders = editor.getGraph().getPossibleGenders(nodeID);
    return possibleGenders[propValue];
  }
  return true;
};

export default Controller;
