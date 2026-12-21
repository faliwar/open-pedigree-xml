import Raphael from 'pedigree/raphael';
import { arrayContains, Timer } from 'pedigree/model/helpers';
import Partnership from 'pedigree/view/partnership';
import Person from 'pedigree/view/person';
import PersonGroup from 'pedigree/view/personGroup';
import LineSet from 'pedigree/view/lineSet';
import PedigreeEditorParameters from 'pedigree/pedigreeEditorParameters';
import { drawCornerCurve, drawLevelChangeCurve } from 'pedigree/view/graphicHelpers';
import AbstractHoverbox from 'pedigree/view/abstractHoverbox';

// JSON with object keys in a fixed order, to compare two sets of properties
var stableStringify = function (value) {
  return JSON.stringify(value, function (key, v) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      var sorted = {};
      Object.keys(v).sort().forEach(function (k) { sorted[k] = v[k]; });
      return sorted;
    }
    return v;
  });
};

/**
 * View is responsible for graphical representation of th epedigree as well as user interaction
 *
 * @class View
 * @constructor
 */

var View = Class.create({

  countLineCrossings: function () {
    return this._lineSet.countCrossings();
  },

  initialize: function () {

    this.preGenerateGraphics();

    this._nodeMap = {};    // {nodeID} : {AbstractNode}

    this.hoverModeZones = editor.getPaper().set();

    this._currentMarkedNew = [];
    this._currentGrownNodes = [];
    this._currentHoveredNode = null;
    this._currentDraggable = null;

    this._lineSet = new LineSet();   // used to track intersecting lines
  },

  /**
     * Pre-generates paths and pre-computes bounding boxes for shapes which are commonly used in the graph.
     * Raphael is slow and re-computing each path/box for every node is noticeably slow
     *
     * @method preGenerateGraphics
     */
  preGenerateGraphics: function () {
    //
    // computing scaled icons:
    //   var iconScale = 0.6;
    //   var path = "...";
    //

    // 1) menu button
    // nonScaledPath = "M2.021,9.748L2.021,9.748V9.746V9.748zM2.022,9.746l5.771,5.773l-5.772,5.771l2.122,2.123l7.894-7.895L4.143,7.623L2.022,9.746zM12.248,23.269h14.419V20.27H12.248V23.269zM16.583,17.019h10.084V14.02H16.583V17.019zM12.248,7.769v3.001h14.419V7.769H12.248z";
    this.__menuButton_svgPath = 'M1.213,5.849C1.213,5.849,1.213,5.849,1.213,5.849C1.213,5.849,1.213,5.848,1.213,5.848C1.213,5.848,1.213,5.849,1.213,5.849C1.213,5.849,1.213,5.849,1.213,5.849M1.213,5.848C1.213,5.848,4.676,9.3114,4.676,9.3114C4.676,9.3114,1.2126,12.774,1.2126,12.774C1.2126,12.774,2.486,14.048,2.486,14.048C2.486,14.048,7.222,9.311,7.222,9.311C7.222,9.311,2.486,4.574,2.486,4.574C2.486,4.574,1.213,5.848,1.213,5.8476C1.2131999999999998,5.8476,1.2131999999999998,5.8476,1.2131999999999998,5.8476M7.348799999999999,13.9614C7.348799999999999,13.9614,16.0002,13.9614,16.0002,13.9614C16.0002,13.9614,16.0002,12.161999999999999,16.0002,12.161999999999999C16.0002,12.161999999999999,7.348799999999999,12.161999999999999,7.348799999999999,12.161999999999999C7.348799999999999,12.161999999999999,7.348799999999999,13.9614,7.348799999999999,13.9614C7.348799999999999,13.9614,7.348799999999999,13.9614,7.348799999999999,13.9614M9.949799999999998,10.2114C9.949799999999998,10.2114,16.0002,10.2114,16.0002,10.2114C16.0002,10.2114,16.0002,8.411999999999999,16.0002,8.411999999999999C16.0002,8.411999999999999,9.949799999999998,8.411999999999999,9.949799999999998,8.411999999999999C9.949799999999998,8.411999999999999,9.949799999999998,10.2114,9.949799999999998,10.2114C9.949799999999998,10.2114,9.949799999999998,10.2114,9.949799999999998,10.2114M7.348799999999999,4.6613999999999995C7.348799999999999,4.6613999999999995,7.348799999999999,6.462,7.348799999999999,6.462C7.348799999999999,6.462,16.0002,6.462,16.0002,6.462C16.0002,6.462,16.0002,4.661,16.0,4.6614C16.0,4.6614,7.349,4.6614,7.349,4.6614C7.349,4.6614,7.349,4.6614,7.349,4.6614';
    this.__menuButton_BBox = Raphael.pathBBox(this.__menuButton_svgPath);

    // 2) delete button
    // nonScaledPath = var path = "M24.778,21.419 19.276,15.917 24.777,10.415 21.949,7.585 16.447,13.087 10.945,7.585 8.117,10.415 13.618,15.917 8.116,21.419 10.946,24.248 16.447,18.746 21.948,24.248z";
    this.__deleteButton_svgPath = 'M14.867,12.851C14.867,12.851,11.566,9.55,11.566,9.55C11.566,9.55,14.866,6.249,14.866,6.249C14.866,6.249,13.169,4.551,13.169,4.551C13.169,4.551,9.868,7.852,9.868,7.852C9.868,7.852,6.567,4.551,6.567,4.551C6.567,4.551,4.87,6.249,4.87,6.249C4.87,6.249,8.171,9.55,8.171,9.55C8.171,9.55,4.87,12.851,4.870,12.851C4.870,12.851,6.568,14.549,6.568,14.549C6.568,14.549,9.868,11.248,9.868,11.248C9.868,11.248,13.169,14.549,13.169,14.549C13.169,14.549,14.867,12.851,14.867,12.851';
    this.__deleteButton_BBox = Raphael.pathBBox(this.__deleteButton_svgPath);

    // 3) twins button
    //this.__twinsButton_svgPath = "M0,15L8,0L16,15";
    //this.__twinsButton_BBox    = Raphael.pathBBox(this.__twinsButton_svgPath);

    // 4) proband arrow
    //this.__arrow_svgPath = "M7.589,20.935l-6.87,6.869l2.476,2.476l6.869-6.869l1.858,1.857l2.258-8.428l-8.428,2.258L7.589,20.935z";
    this.__arrow_svgPath = 'M8.348,23.029C8.348,23.029,0.791,30.584,0.791,30.584C0.791,30.584,3.515,33.308,3.515,33.308C3.515,33.308,11.07,25.752,11.0704,25.752C11.07,25.752,13.114,27.795,13.114,27.795C13.114,27.795,15.598,18.524,15.598,18.524C15.598,18.524,6.327,21.008,6.327,21.008C6.327,21.008,8.348,23.029,8.348,23.0285C8.348,23.029,8.348,23.029,8.348,23.029';
    this.__probandArrowPath = Raphael.transformPath(this.__arrow_svgPath, ['s', 1.1, 1.1, 0, 0]);
  },

  /**
     * Returns a map of node IDs to nodes
     *
     * @method getNodeMap
     * @return {Object}
     *
     {
        {nodeID} : {AbstractNode}
     }
     */
  getNodeMap: function () {
    return this._nodeMap;
  },

  /**
     * Checks if a node with the given node ID exists in view
     *
     * @method hasNode
     * @param {nodeId} id of the node to be checked
     * @return {Boolean}
     */
  hasNode: function (nodeId) {
    return Boolean(this._nodeMap && this._nodeMap.hasOwnProperty(nodeId) && this._nodeMap[nodeId]);
  },

  /**
     * Returns a node with the given node ID, or null if not found
     *
     * @method getNode
     * @param {nodeId} id of the node to be returned
     * @return {AbstractNode|null}
     *
     */
  getNode: function (nodeId) {
    if (!this._nodeMap || !this._nodeMap.hasOwnProperty(nodeId)) {
      return null;
    }
    return this._nodeMap[nodeId] || null;
  },

  getMaxNodeID: function () {
    var max = 0;
    for (var node in this._nodeMap) {
      if (this._nodeMap.hasOwnProperty(node)) {
        if (parseInt(node) > max) {
          max = node;
        }
      }
    }
    return max;
  },

  /**
     * Returns the person node containing x and y coordinates, or null if outside all person nodes
     *
     * @method getPersonNodeNear
     * @return {Object} or null
     */
  getPersonNodeNear: function (x, y) {
    for (var nodeID in this._nodeMap) {
      if (this._nodeMap.hasOwnProperty(nodeID)) {
        var node = this.getNode(nodeID);
        if (node && (node.getType() == 'Person' || node.getType() == 'PersonGroup') && node.getGraphics().containsXY(x, y)) {
          return node;
        }
      }
    }
    return null;
  },

  /**
     * Returns the node that is currently selected
     *
     * @method getCurrentHoveredNode
     * @return {AbstractNode}
     */
  getCurrentHoveredNode: function () {
    return this._currentHoveredNode;
  },

  /**
     * Returns the currently dragged element
     *
     * @method getCurrentDraggable
     * @return Either a handle from a hoverbox, or a PlaceHolder
     */
  getCurrentDraggable: function () {
    return this._currentDraggable;
  },

  /**
     * Returns the Object that is currently being dragged
     *
     * @method setCurrentDraggable
     * @param draggable A handle or a PlaceHolder
     */
  setCurrentDraggable: function (draggable) {
    this._currentDraggable = draggable;
  },

  /**
     * Removes given node from node index (Does not delete the node visuals).
     *
     * @method removeFromNodeMap
     * @param {nodeId} id of the node to be removed
     */
  removeFromNodeMap: function (nodeID) {
    delete this.getNodeMap()[nodeID];
  },

  /**
     * Creates a new set of raphael objects representing a curve from (xFrom, yFrom) trough (...,yTop) to (xTo, yTo).
     * The bend from (xTo,yTo) to vertical level yTop will happen "lastBend" pixels from xTo.
     * In case the flat part intersects any existing known lines a special crossing is drawn and added to the set.
     *
     * @method drawCurvedLineWithCrossings
     */
  drawCurvedLineWithCrossings: function (id, xFrom, yFrom, yTop, xTo, yTo, lastBend, attr, twoLines, secondLineBelow) {

    if (yFrom == yTop && yFrom == yTo) {
      return this.drawLineWithCrossings(id, xFrom, yFrom, xTo, yTo, attr, twoLines, secondLineBelow);
    }

    var cornerRadius = PedigreeEditorParameters.attributes.curvedLinesCornerRadius * 0.8;
    var goesRight = (xFrom > xTo);
    if (isFinite(lastBend)) {
      var xFinalBend = goesRight ? xTo + lastBend : xTo - lastBend;
      var xFinalBendVert = goesRight ? xTo + lastBend + cornerRadius : xTo - lastBend - cornerRadius;
      var xBeforeFinalBend = goesRight ? xTo + lastBend + cornerRadius * 2 : xTo - lastBend - cornerRadius * 2;
    } else {
      var xBeforeFinalBend = xTo;
    }
    var xFromAndBit = goesRight ? xFrom - cornerRadius / 2 : xFrom + cornerRadius / 2;
    var xFromAfterCorner = goesRight ? xFromAndBit - cornerRadius : xFromAndBit + cornerRadius;
    var xFromAfter2Corners = goesRight ? xFromAndBit - 2 * cornerRadius : xFromAndBit + 2 * cornerRadius;


    if (yFrom <= yTop) {
      this.drawLineWithCrossings(id, xFrom, yFrom, xBeforeFinalBend, yFrom, attr, twoLines, !goesRight, true);
    } else {
      this.drawLineWithCrossings(id, xFrom, yFrom, xFromAndBit, yFrom, attr, twoLines, !goesRight, true);

      if (Math.abs(yFrom - yTop) >= cornerRadius * 2) {
        if (goesRight) {
          drawCornerCurve(xFromAndBit, yFrom, xFromAfterCorner, yFrom - cornerRadius, true, attr, twoLines, -2.5, 2.5, 2.5, -2.5);
        } else {
          drawCornerCurve(xFromAndBit, yFrom, xFromAfterCorner, yFrom - cornerRadius, true, attr, twoLines, 2.5, 2.5, -2.5, -2.5);
        }
        this.drawLineWithCrossings(id, xFromAfterCorner, yFrom - cornerRadius, xFromAfterCorner, yTop + cornerRadius, attr, twoLines, goesRight);
        if (goesRight) {
          drawCornerCurve(xFromAfterCorner, yTop + cornerRadius, xFromAfter2Corners, yTop, false, attr, twoLines, -2.5, 2.5, 2.5, -2.5);
        } else {
          drawCornerCurve(xFromAfterCorner, yTop + cornerRadius, xFromAfter2Corners, yTop, false, attr, twoLines, 2.5, 2.5, -2.5, -2.5);
        }
      } else {
        // draw one continuous curve
        if (goesRight) {
          drawLevelChangeCurve(xFromAndBit, yFrom, xFromAfter2Corners, yTop, attr, twoLines, -2.5, 2.5, 2.5, -2.5);
        } else {
          drawLevelChangeCurve(xFromAndBit, yFrom, xFromAfter2Corners, yTop, attr, twoLines, 2.5, 2.5, -2.5, -2.5);
        }
      }
      this.drawLineWithCrossings(id, xFromAfter2Corners, yTop, xBeforeFinalBend, yTop, attr, twoLines, !goesRight, true);
    }

    if (xBeforeFinalBend != xTo) {
      // curve down to yTo level
      if (Math.abs(yTo - yTop) >= cornerRadius * 2) {
        // draw corner
        if (goesRight) {
          drawCornerCurve(xBeforeFinalBend, yTop, xFinalBendVert, yTop + cornerRadius, true, attr, twoLines, 2.5, 2.5, -2.5, -2.5);
        } else {
          drawCornerCurve(xBeforeFinalBend, yTop, xFinalBendVert, yTop + cornerRadius, true, attr, twoLines, 2.5, -2.5, -2.5, 2.5);
        }
        this.drawLineWithCrossings(id, xFinalBendVert, yTop + cornerRadius, xFinalBendVert, yTo - cornerRadius, attr, twoLines, !goesRight);
        if (goesRight) {
          drawCornerCurve(xFinalBendVert, yTo - cornerRadius, xFinalBend, yTo, false, attr, twoLines, 2.5, 2.5, -2.5, -2.5);
        } else {
          drawCornerCurve(xFinalBendVert, yTo - cornerRadius, xFinalBend, yTo, false, attr, twoLines, 2.5, -2.5, -2.5, 2.5);
        }
      } else {
        // draw one continuous curve
        if (goesRight) {
          drawLevelChangeCurve(xBeforeFinalBend, yTop, xFinalBend, yTo, attr, twoLines, 2.5, 2.5, -2.5, -2.5);
        } else {
          drawLevelChangeCurve(xBeforeFinalBend, yTop, xFinalBend, yTo, attr, twoLines, 2.5, -2.5, -2.5, 2.5);
        }
      }
      this.drawLineWithCrossings(id, xFinalBend, yTo, xTo, yTo, attr, twoLines, !goesRight);
    }
  },

  /**
     * Creates a new set of raphael objects representing a line segment from (x1,y1) to (x2,y2).
     * In case this line segment intersects any existing known segments a special crossing is drawn and added to the set.
     *
     * @method drawLineWithCrossings
     */
  drawLineWithCrossings: function (owner, x1, y1, x2, y2, attr, twoLines, secondLineBelow, bothEndsGoDown) {

    // make sure line goes from the left to the right (and if vertical from the top to the bottom):
    // this simplifies drawing the line piece by piece from intersection to intersection
    if (x1 > x2 || ((x1 == x2) && (y1 > y2))) {
      var tx = x1;
      var ty = y1;
      x1 = x2;
      y1 = y2;
      x2 = tx;
      y2 = ty;
    }

    var isHorizontal = (y1 == y2);
    var isVertical = (x1 == x2);

    var intersections = this._lineSet.addLine(owner, x1, y1, x2, y2);

    // sort intersections by distance form the start
    var compareDistanceToStart = function (p1, p2) {
      var dist1 = (x1 - p1.x) * (x1 - p1.x) + (y1 - p1.y) * (y1 - p1.y);
      var dist2 = (x1 - p2.x) * (x1 - p2.x) + (y1 - p2.y) * (y1 - p2.y);
      return dist1 - dist2;
    };
    intersections.sort(compareDistanceToStart);

    for (var lineNum = 0; lineNum < (twoLines ? 2 : 1); lineNum++) {

      // TODO: this is a bit hairy, just a quick hack to make two nice parallel curves
      //       for consang. relationships: simple raphael.transform() does not work well
      //       because then the curves around crossings wont be exactly above the crossing
      if (twoLines) {
        if (!bothEndsGoDown) {
          x1 += (-2.5 + lineNum * 7.5);
          x2 += (-2.5 + lineNum * 7.5);
        } else {
          x1 -= 2.5;
          x2 += 2.5;
        }

        if (secondLineBelow) {
          y1 += (2.5 - lineNum * 7.5);
          y2 += (2.5 - lineNum * 7.5);
        } else {
          y1 += (-2.5 + lineNum * 7.5);
          y2 += (-2.5 + lineNum * 7.5);
        }
      }

      var raphaelPath = 'M ' + x1 + ' ' + y1;
      for (var i = 0; i < intersections.length; i++) {
        var intersectPoint = intersections[i];

        var distance = function (p1, p2) {
          return (p1.x - p2.x) * (p1.x - p2.x) + (p1.y - p2.y) * (p1.y - p2.y);
        };

        var noCrossSymbolProximity = isHorizontal ? 20 * 20 : 9 * 9;

        if (distance(intersectPoint, { 'x': x1, 'y': y1 }) < noCrossSymbolProximity) {
          continue;
        }
        if (distance(intersectPoint, { 'x': x2, 'y': y2 }) < noCrossSymbolProximity) {
          continue;
        }

        if (isHorizontal) {
          if (twoLines) {
            if (secondLineBelow) {
              intersectPoint.y += (2.5 - lineNum * 7.5);
            } else {
              intersectPoint.y += (-2.5 + lineNum * 7.5);
            }
          }
          // a curve above the crossing
          raphaelPath += ' L ' + (intersectPoint.x - 10) + ' ' + intersectPoint.y;
          raphaelPath += ' C ' + (intersectPoint.x - 7) + ' ' + (intersectPoint.y + 1) +
            ' ' + (intersectPoint.x - 7) + ' ' + (intersectPoint.y - 7) +
            ' ' + (intersectPoint.x) + ' ' + (intersectPoint.y - 7);
          raphaelPath += ' C ' + (intersectPoint.x + 7) + ' ' + (intersectPoint.y - 7) +
            ' ' + (intersectPoint.x + 7) + ' ' + (intersectPoint.y + 1) +
            ' ' + (intersectPoint.x + 10) + ' ' + (intersectPoint.y);
        } else if (isVertical) {
          if (twoLines) {
            intersectPoint.x += (-2.5 + lineNum * 7.5);
          }
          // a curve on the right around crossing
          raphaelPath += ' L ' + intersectPoint.x + ' ' + (intersectPoint.y - 10);
          raphaelPath += ' C ' + (intersectPoint.x - 1) + ' ' + (intersectPoint.y - 7) +
            ' ' + (intersectPoint.x + 7) + ' ' + (intersectPoint.y - 7) +
            ' ' + (intersectPoint.x + 7) + ' ' + (intersectPoint.y);
          raphaelPath += ' C ' + (intersectPoint.x + 7) + ' ' + (intersectPoint.y + 7) +
            ' ' + (intersectPoint.x - 1) + ' ' + (intersectPoint.y + 7) +
            ' ' + (intersectPoint.x) + ' ' + (intersectPoint.y + 10);
        }
        // else: some diagonal line: presumably there should be none, if there are some
        //       everything will be ok except there will be no special intersection graphic drawn
      }
      raphaelPath += ' L ' + x2 + ' ' + y2;
      editor.getPaper().path(raphaelPath).attr(attr).toBack();
    }
  },

  /**
     * Creates a new node in the graph and returns it. The node type is obtained from
     * editor.getGraph() and may be on of Person, Partnership or ... TODO. The position
     * of the node is also obtained form editor.getGraph()
     *
     * @method addPerson
     * @param {Number} [id] The id of the node
     * @return {Person}
     */
  addNode: function (id) {
    var positionedGraph = editor.getGraph();

    if (!positionedGraph.isValidID(id)) {
      throw 'addNode(): Invalid id';
    }

    if (this.getNodeMap()[id]) {
      this.getNodeMap()[id].remove();
    }

    var node;
    var properties = positionedGraph.getProperties(id);

    var graphPos = positionedGraph.getPosition(id);
    var position = editor.convertGraphCoordToCanvasCoord(graphPos.x, graphPos.y);

    if (positionedGraph.isRelationship(id)) {
      node = new Partnership(position.x, position.y, id, properties);
    } else if (positionedGraph.isPersonGroup(id)) {
      node = new PersonGroup(position.x, position.y, id, properties);
    } else if (positionedGraph.isPerson(id)) {
      node = new Person(position.x, position.y, id, properties);
    } else {
      throw 'addNode(): unsupported node type';
    }

    this.getNodeMap()[id] = node;
    // what the node was drawn from, see _keepUnchangedPersons(); forgotten when the node is edited
    node._drawnFrom = stableStringify(properties);
    node._drawnProps = properties;
    // whether the node was drawn as part of a hidden branch, see _syncBranchVisibility()
    node._drawnHidden = positionedGraph.isHiddenBranch(id);

    return node;
  },

  /**
   * Draws again the nodes whose visibility changed because a branch was hidden or shown
   * (collapse / expand, undo and redo of those, or an edit that connects a hidden branch to the
   * rest of the pedigree by another path), and then every line.
   */
  _syncBranchVisibility: function () {
    var graph = editor.getGraph();
    var persons = [];
    var relationships = [];
    for (var nodeID in this._nodeMap) {
      if (!this._nodeMap.hasOwnProperty(nodeID)) {
        continue;
      }
      var id = parseInt(nodeID, 10);
      if (!graph.isValidID(id) || !!this._nodeMap[nodeID]._drawnHidden == graph.isHiddenBranch(id)) {
        continue;
      }
      (graph.isRelationship(id) ? relationships : persons).push(id);
    }
    if (persons.length == 0 && relationships.length == 0) {
      return false;
    }
    var i;
    for (i = 0; i < persons.length; i++) {
      this.addNode(persons[i]);
    }
    for (i = 0; i < relationships.length; i++) {
      this._lineSet.removeAllLinesAffectedByOwnerMovement(relationships[i]);
      this.addNode(relationships[i]);
    }
    // lines cross each other: with some of them gone or back, all are drawn again
    var allRelationships = [];
    for (var otherID in this._nodeMap) {
      if (this._nodeMap.hasOwnProperty(otherID) && graph.isValidID(otherID) && graph.isRelationship(otherID)) {
        allRelationships.push(parseInt(otherID, 10));
      }
    }
    this.applyChanges({ 'moved': allRelationships }, false);
    return true;
  },

  /** The node's data changed: its drawing no longer matches the data it was created from */
  noteNodeEdited: function (id) {
    var node = this.getNodeMap()[id];
    if (node) {
      node._drawnFrom = null;
    }
  },

  moveNode: function (id, animate) {
    var positionedGraph = editor.getGraph();
    var graphPos = positionedGraph.getPosition(id);
    var position = editor.convertGraphCoordToCanvasCoord(graphPos.x, graphPos.y);
    var node = this.getNode(id);
    if (node) {
      node.setPos(position.x, position.y, animate);
    }
  },

  changeNodeIds: function (changedIdsSet) {
    var newNodeMap = {};

    // change all IDs at once so that have both new and old references at the same time
    for (var oldID in this._nodeMap) {
      var node = this.getNode(oldID);
      if (!node) {
        continue;
      }
      var numOldID = parseInt(oldID, 10);

      var newID = changedIdsSet.hasOwnProperty(oldID) ? changedIdsSet[oldID] :
        (changedIdsSet.hasOwnProperty(numOldID) ? changedIdsSet[numOldID] : numOldID);
      node.setID(parseInt(newID, 10));

      newNodeMap[newID] = node;
    }

    this._nodeMap = newNodeMap;

    this._lineSet.replaceIDs(changedIdsSet);
    if (typeof editor !== 'undefined' && editor) {
      ['getDisorderLegend', 'getGeneLegend', 'getHPOLegend'].forEach(function (getter) {
        var legend = editor[getter] && editor[getter]();
        if (legend && legend.replaceIDs) {
          legend.replaceIDs(changedIdsSet);
        }
      });
    }
  },

  /**
     * Enters hover-mode state, which is when a handle or a PlaceHolder is being dragged around the screen
     *
     * @method enterHoverMode
     * @param sourceNode The node whose handle is being dragged, or the placeholder that is being dragged
     * @param hoverTypes Should be 'parent', 'child' or 'partner'. Only nodes which can be in the correponding
     *                   relationship with sourceNode will be highlighted
     * dragged on top of them.
     */
  enterHoverMode: function (sourceNode, hoverType) {

    //var timer = new Timer();

    var me = this;
    var validTargets = this.getValidDragTargets(sourceNode.getID(), hoverType);

    validTargets.each(function (nodeID) {
      me._currentGrownNodes.push(nodeID);

      var node = me.getNode(nodeID);
      if (node && node.getGraphics()) {
        node.getGraphics().grow();

        var hoverBox = node.getGraphics().getHoverBox();
        var hoverMask = hoverBox && typeof hoverBox.getHoverZoneMask === 'function' && hoverBox.getHoverZoneMask();
        if (hoverMask && typeof hoverMask.clone === 'function') {
          var clonedMask = hoverMask.clone();
          if (clonedMask && typeof clonedMask.toFront === 'function') {
            var hoverModeZone = clonedMask.toFront();
            if (typeof hoverModeZone.hover === 'function') {
              hoverModeZone.hover(
                function () {
                  me._currentHoveredNode = nodeID;
                  if (node.getGraphics() && node.getGraphics().getHoverBox()) {
                    node.getGraphics().getHoverBox().setHighlighted(true);
                  }
                },
                function () {
                  me._currentHoveredNode = null;
                  if (node.getGraphics() && node.getGraphics().getHoverBox()) {
                    node.getGraphics().getHoverBox().setHighlighted(false);
                  }
                });
            }
            me.hoverModeZones.push(hoverModeZone);
          }
        }
      }
    });

    //timer.printSinceLast("=== Enter hover mode - highlight: ");
  },

  /**
     * Exits hover-mode state, which is when a handle or a PlaceHolder is being dragged around the screen
     *
     * @method exitHoverMode
     */
  exitHoverMode: function () {
    this._currentHoveredNode = null;

    this.hoverModeZones.remove();

    var me = this;
    this._currentGrownNodes.each(function (nodeID) {
      var node = me.getNode(nodeID);
      if (node && node.getGraphics()) {
        node.getGraphics().shrink();
        if (node.getGraphics().getHoverBox()) {
          node.getGraphics().getHoverBox().setHighlighted(false);
        }
      }
    });

    this._currentGrownNodes = [];
  },

  unmarkAll: function () {
    for (var i = 0; i < this._currentMarkedNew.length; i++) {
      var node = this.getNode(this._currentMarkedNew[i]);
      if (node && node.getGraphics()) {
        node.getGraphics().unmark();
      }
    }
    this._currentMarkedNew = [];
  },

  getValidDragTargets: function (sourceNodeID, hoverType) {
    var result = [];
    switch (hoverType) {
      case 'sibling':
        result = editor.getGraph().getPossibleSiblingsOf(sourceNodeID);
        break;
      case 'child':
        // all person nodes which are not ancestors of sourse node and which do not already have parents
        result = editor.getGraph().getPossibleChildrenOf(sourceNodeID);
        break;
      case 'parent':
        result = editor.getGraph().getPossibleParentsOf(sourceNodeID);
        break;
      case 'partnerR':
      case 'partnerL':
        // all person nodes of the other gender or unknown gender (who ar enot already partners)
        result = editor.getGraph().getPossiblePartnersOf(sourceNodeID);
        break;
      case 'art':
        // donor / surrogate line: any other person who is not already linked to this one
        var graph = editor.getGraph();
        var source = this.getNode(sourceNodeID);
        var linkedKeys = source.getArtLinks ? source.getArtLinks() : [];
        for (var id = 0; id <= graph.getMaxNodeId(); id++) {
          if (id == sourceNodeID || !graph.isPerson(id) || graph.isPlaceholder(id)) continue;
          var candidate = this.getNode(id);
          if (!candidate || !candidate.getArtKey || (candidate.isVirtual && candidate.isVirtual()) || candidate.isFetus()) continue;
          if (candidate.getArtKey() !== null && linkedKeys.indexOf(candidate.getArtKey()) !== -1) continue;
          result.push(id);
        }
        break;
      case 'PlaceHolder':
        // all nodes which can be this placehodler: e.g. all that can be child of it's parents &&
        // partners of it's partners
        throw 'TODO';
      default:
        throw 'Incorrect hoverType';
    }
    return result;
  },

  // Redraws the colour sectors of every person/group (e.g. after turning colouring by disorder/gene on/off)
  updateAllNodeColors: function () {
    for (var id in this._nodeMap) {
      if (this._nodeMap.hasOwnProperty(id)) {
        var node = this._nodeMap[id];
        if (node && node.getType && (node.getType() == 'Person' || node.getType() == 'PersonGroup') && node.getGraphics() && node.getGraphics().updateDisorderShapes) {
          node.getGraphics().updateDisorderShapes();
        }
      }
    }
  },

  updateAllLabels: function () {
    for (var id in this._nodeMap) {
      if (this._nodeMap.hasOwnProperty(id)) {
        var node = this._nodeMap[id];
        if (node && node.getType && (node.getType() == 'Person' || node.getType() == 'PersonGroup') && node.getGraphics()) {
          var g = node.getGraphics();
          if (g.updateNameLabel) g.updateNameLabel();
          if (g.updateAgeLabel) g.updateAgeLabel();
          if (g.updateExternalIDLabel) g.updateExternalIDLabel();
          if (g.updateDisordersLabel) g.updateDisordersLabel();
          if (g.updateHPOLabel) g.updateHPOLabel();
          if (g.updateGenesLabel) g.updateGenesLabel();
          if (g.updateTestsLabel) g.updateTestsLabel();
          if (g.updateAncestryLabel) g.updateAncestryLabel();
          if (g.updateCommentsLabel) g.updateCommentsLabel();
          if (g.drawLabels) g.drawLabels();
        }
      }
    }
    if (typeof editor !== 'undefined' && editor && editor.getOverlay && editor.getOverlay()) {
      editor.getOverlay().scheduleRedraw();
    }
  },

  /**
   * Checks, shortly after labels change, whether the text under any generation reaches its children's
   * line (or the next generation) and, if so, moves the lower generations down; also gives back the
   * space when the text gets shorter.
   */
  scheduleLabelSpacing: function () {
    if (this._labelSpacingBusy) return;
    var _this = this;
    clearTimeout(this._labelSpacingTimer);
    this._labelSpacingTimer = setTimeout(function () {
      _this.adjustSpacingForLabels();
    }, 150);
  },

  adjustSpacingForLabels: function () {
    if (typeof editor === 'undefined' || !editor.getGraph) return;
    var graph = editor.getGraph();
    var DG = graph && graph.DG;
    if (!DG || !DG.rankY || !DG.ranks) return;
    var GG = DG.GG;
    var yscale = PedigreeEditorParameters.attributes.layoutScale.yscale;
    var MARGIN = 24; // canvas px kept free between the text and the line below it

    var need = {};
    for (var id in this._nodeMap) {
      if (!this._nodeMap.hasOwnProperty(id)) continue;
      var v = parseInt(id, 10);
      if (!(v <= GG.getMaxRealVertexId()) || !GG.isPerson(v)) continue;
      if (graph.isHiddenBranch && graph.isHiddenBranch(v)) continue;
      var g = this._nodeMap[id].getGraphics && this._nodeMap[id].getGraphics();
      var bottom = g && g._labelsBottom;
      if (!(bottom > 0)) continue;
      var r = DG.ranks[v];
      // space the layout gives without extra: person centre -> children's line
      var levels = (DG.vertLevel && DG.vertLevel.rankVerticalLevels) ? DG.vertLevel.rankVerticalLevels[r] : 1;
      var base = DG.yDistanceNodeToChildhub + DG.yExtraPerHorizontalLine * (Math.max(levels || 1, 1) - 1);
      // children's lines may be drawn a level or more above the rank's base line
      var minLevel = 1;
      (DG.order.order[r + 1] || []).forEach(function (h) {
        if (GG.isChildhub(h) && DG.vertLevel.childEdgeLevel && typeof DG.vertLevel.childEdgeLevel[h] === 'number') {
          minLevel = Math.min(minLevel, DG.vertLevel.childEdgeLevel[h]);
        }
      });
      base += (minLevel - 1) * DG.yExtraPerHorizontalLine;
      var extra = Math.max(0, Math.ceil((bottom + MARGIN) / yscale - base));
      if (extra > (need[r] || 0)) need[r] = extra;
    }

    var current = DG.labelExtra || {};
    var same = true;
    Object.keys(need).concat(Object.keys(current)).forEach(function (k) {
      if ((need[k] || 0) !== (current[k] || 0)) same = false;
    });
    if (same) return;

    this._labelSpacingBusy = true;
    try {
      var positionsBefore = DG.positions.slice(0);
      var ranksBefore = DG.ranks.slice(0);
      var vertLevelsBefore = DG.vertLevel.copy();
      var rankYBefore = DG.rankY.slice(0);
      DG.labelExtra = need;
      DG.rankY = DG.computeRankY(ranksBefore, rankYBefore);
      var moved = graph._findMovedNodes(GG.getMaxRealVertexId(), positionsBefore, ranksBefore, vertLevelsBefore, rankYBefore);
      if (moved.length) {
        this.applyChanges({ 'moved': moved }, false);
      }
    } catch (e) {
      console.warn('Label spacing not adjusted:', e);
    } finally {
      var _this = this;
      // labels redrawn by the move above must not start another round
      setTimeout(function () { _this._labelSpacingBusy = false; }, 0);
    }
  },

  /**
   * Moves from "removed" + "new" to "moved" the people whose drawing can be kept: same id, same
   * kind of node and exactly the same properties in the graph as in what is drawn. Relationships
   * are always drawn again, as their lines depend on everyone around them.
   */
  _keepUnchangedPersons: function (changeSet) {
    if (this._redrawEverything || changeSet.removed.length == 0 || changeSet['new'].length == 0 || changeSet.removedInternally.length > 0) {
      return;
    }
    var graph = editor.getGraph();
    var isNew = {};
    for (var i = 0; i < changeSet['new'].length; i++) {
      isNew[changeSet['new'][i]] = true;
    }
    var kept = {};
    var anyKept = false;
    for (var j = 0; j < changeSet.removed.length; j++) {
      var id = changeSet.removed[j];
      var node = this.getNodeMap()[id];
      if (!isNew[id] || !node || !graph.isValidID(id) || !graph.isPerson(id) || (node instanceof Partnership)) {
        continue;
      }
      try {
        if (graph.isPersonGroup(id) != (node instanceof PersonGroup)) {
          continue;
        }
        // the same as the data the node was drawn from (kept until the node is edited), or as
        // the data the node itself reports
        var props = graph.getProperties(id);
        // Even unchanged codes can have a different legend in the new document.
        if (changeSet.replacePedigree && (props.hpoTerms || props.hpoAbsent)) continue;
        var wanted = stableStringify(props);
        // the snapshot is trusted only if the object it was taken from was not changed in place
        var snapshotValid = node._drawnFrom && stableStringify(node._drawnProps) === node._drawnFrom;
        if (!(snapshotValid && wanted === node._drawnFrom) && wanted !== stableStringify(node.getProperties())) {
          continue;
        }
        node._drawnFrom = wanted;
        node._drawnProps = graph.getProperties(id);
      } catch (e) {
        continue;
      }
      kept[id] = true;
      anyKept = true;
    }
    if (!anyKept) {
      return;
    }
    var notKept = function (nodeID) { return !kept[nodeID]; };
    changeSet.removed = changeSet.removed.filter(notKept);
    changeSet['new'] = changeSet['new'].filter(notKept);
    for (var keptID in kept) {
      if (kept.hasOwnProperty(keptID)) {
        keptID = parseInt(keptID, 10);
        if (!arrayContains(changeSet.moved, keptID)) {
          changeSet.moved.push(keptID);
        }
      }
    }
  },

  // Closes the person / group / relationship menu if it shows this node (about to be removed)
  _closeMenusOf: function (node) {
    if (typeof editor === 'undefined' || !editor) {
      return;
    }
    ['getNodeMenu', 'getNodeGroupMenu', 'getPartnershipMenu'].forEach(function (getter) {
      var menu = editor[getter] && editor[getter]();
      if (menu && menu.targetNode === node && menu.isVisible && menu.isVisible()) {
        try {
          menu.hide();
        } catch (e) {}
      }
    });
  },

  applyChanges: function (changeSet, markNew, branchOnlyRelayout) {
    // applies change set of the form {"new": {list of nodes}, "moved": {list of nodes} }

    var timer = new Timer();
    var timer2 = new Timer();

    try {

      this.unmarkAll();
      AbstractHoverbox.unpinAll && AbstractHoverbox.unpinAll(true);

      if (!changeSet) {
        return;
      }

      // Ensure arrays are always valid arrays (even if changeSet has { removed: undefined })
      if (!Array.isArray(changeSet['moved'])) {
        changeSet['moved'] = [];
      }
      if (!Array.isArray(changeSet['removed'])) {
        changeSet['removed'] = [];
      }
      if (!Array.isArray(changeSet['removedInternally'])) {
        changeSet['removedInternally'] = [];
      }
      if (!Array.isArray(changeSet['new'])) {
        changeSet['new'] = [];
      }

      // A full reload (undo, redo, loading a saved state) lists every node as both removed and
      // new. A person who is still there with the same data keeps their drawing and is only
      // moved: drawing a person again (measuring their text) is by far the slowest step.
      this._keepUnchangedPersons(changeSet);

      // 0. remove all removed
      //
      // 1. move all person nodes
      // 2. create all new person nodes
      //
      // 3. move all existing relationships - as all lines are attached to relationships we want to draw
      //                                      them after all person nodes are already in correct position
      // 4. create new relationships

      if (changeSet.removed.length > 0 || changeSet.removedInternally.length > 0) {
        var affectedByLineRemoval = {};

        for (var i = 0; i < changeSet.removed.length; i++) {
          var nextRemoved = changeSet.removed[i];

          if (this.getNodeMap()[nextRemoved]) {
            this._closeMenusOf(this.getNodeMap()[nextRemoved]);
            this.getNodeMap()[nextRemoved].remove();
            this.removeFromNodeMap(nextRemoved);
          }

          var affected = this._lineSet.removeAllLinesAffectedByOwnerMovement(nextRemoved) || [];

          for (var j = 0; j < affected.length; j++) {
            if (!arrayContains(changeSet.removed, affected[j])) { // ignore nodes which are removed anyway
              affectedByLineRemoval[affected[j]] = true;
            }
          }
        }

        // for each removed node all nodes with higher ids get their IDs shifted down by 1
        var idChanged = false;
        var changedIDs = {};
        var maxCurrentNodeId = this.getMaxNodeID();
        for (var i = 0; i < changeSet.removedInternally.length; i++) {
          var nextRemoved = changeSet.removedInternally[i];
          for (var u = nextRemoved + 1; u <= maxCurrentNodeId; u++) {
            idChanged = true;
            if (!changedIDs.hasOwnProperty(u)) {
              changedIDs[u] = u - 1;
            } else {
              changedIDs[u]--;
            }
          }
        }

        // change all IDs at once so that have both new and old references at the same time
        if (idChanged) {
          this.changeNodeIds(changedIDs);
        }
        // cascade testing refers to people by id (index person, relatives chosen by hand)
        if (changeSet.removedInternally.length > 0 && typeof editor !== 'undefined' && editor && editor.getCascadeTestingDialog) {
          editor.getCascadeTestingDialog().onNodeIdsChanged(changeSet.removedInternally, changedIDs);
        }

        for (var node in affectedByLineRemoval) {
          if (affectedByLineRemoval.hasOwnProperty(node)) {
            var newID = changedIDs.hasOwnProperty(node) ? changedIDs[node] : parseInt(node, 10);
            if (!arrayContains(changeSet.moved, newID)) {
              changeSet.moved.push(newID);
            }
          }
        }
      }

      timer.printSinceLast('=== Removal runtime: ');

      if (changeSet.replacePedigree && editor.getHPOLegend) {
        editor.getHPOLegend().resetTerms();
      }

      var movedPersons = [];
      var movedRelationships = [];
      var newPersons = [];
      var newRelationships = [];
      var animate = {};

      if (changeSet.moved.length > 0) {
        // remove all lines so that we start drawing anew
        for (var i = 0; i < changeSet.moved.length; i++) {
          var nextMoved = changeSet.moved[i];
          if (editor.getGraph().isValidID(nextMoved) && editor.getGraph().isRelationship(nextMoved)) {
            var affected = this._lineSet.removeAllLinesAffectedByOwnerMovement(nextMoved) || [];
            for (var j = 0; j < affected.length; j++) {
              var node = affected[j];
              if (!arrayContains(changeSet.moved, node)) {
                changeSet.moved.push(node);
              }
            }
          }
        }

        // move actual nodes
        for (var i = 0; i < changeSet.moved.length; i++) {
          var nextMoved = changeSet.moved[i];
          if (!editor.getGraph().isValidID(nextMoved)) {
            continue;
          }
          if (editor.getGraph().isRelationship(nextMoved)) {
            movedRelationships.push(nextMoved);
          } else {
            movedPersons.push(nextMoved);
          }
        }
      }

      if (changeSet['new'].length > 0) {
        for (var i = 0; i < changeSet['new'].length; i++) {
          var nextNew = changeSet['new'][i];
          if (!editor.getGraph().isValidID(nextNew)) {
            continue;
          }
          if (editor.getGraph().isRelationship(nextNew)) {
            newRelationships.push(nextNew);
          } else {
            newPersons.push(nextNew);
          }
        }
      }

      if (markNew && newPersons.length > 0 && editor.getGraph().isFocusMode && editor.getGraph().isFocusMode()) {
        var focus = editor.getGraph().getFocusMode();
        var maxNeeded = focus.maxDegree;
        for (var fp = 0; fp < newPersons.length; fp++) {
          var npId = newPersons[fp];
          if (editor.getGraph().DG && editor.getGraph().DG._isRealPerson(npId)) {
            var d = editor.getGraph().getPersonStepDistance(focus.personId, npId);
            if (d !== null && d > maxNeeded) {
              maxNeeded = d;
            }
          }
        }
        if (maxNeeded > focus.maxDegree) {
          editor.getGraph().setFocusMode(focus.personId, maxNeeded);
        }
      }

      timer.printSinceLast('=== Bookkeeping/sorting runtime: ');

      for (var i = 0; i < movedPersons.length; i++) {
        this.moveNode(movedPersons[i], animate.hasOwnProperty(movedPersons[i]));
      }

      timer.printSinceLast('=== Move persons runtime: ');

      for (var i = 0; i < newPersons.length; i++) {
        var newPerson = this.addNode(newPersons[i]);
        if (markNew) {
          if (!newPerson.isVirtual || !newPerson.isVirtual()) {
            newPerson.getGraphics().markPermanently();
            this._currentMarkedNew.push(newPersons[i]);
          }
        }
      }

      timer.printSinceLast('=== New persons runtime: ');

      // A branch-only relayout keeps the same nodes and relationships. After
      // moving people, sync their visibility before drawing lines: that sync
      // already redraws every relationship when any node changes visibility.
      var checkedBranchVisibility = branchOnlyRelayout && !changeSet.new.length &&
        !changeSet.removed.length && !changeSet.removedInternally.length;
      var redrewRelationships = checkedBranchVisibility && this._syncBranchVisibility();
      if (!redrewRelationships) {
        for (var i = 0; i < movedRelationships.length; i++) {
          this.moveNode(movedRelationships[i]);
        }
      }

      timer.printSinceLast('=== Move rels runtime: ');

      for (var i = 0; i < newRelationships.length; i++) {
        this.addNode(newRelationships[i]);
      }

      timer.printSinceLast('=== New rels runtime: ');

      if (Array.isArray(changeSet.highlight)) {
        for (var i = 0; i < changeSet.highlight.length; i++) {
          var nextHighlight = changeSet.highlight[i];
          var nodeToHighlight = this.getNode(nextHighlight);
          if (nodeToHighlight && (!nodeToHighlight.isVirtual || !nodeToHighlight.isVirtual())) {
            nodeToHighlight.getGraphics().markPermanently();
            this._currentMarkedNew.push(nextHighlight);
          }
        }
      }

      // re-evaluate which buttons & handles are appropriate for the nodes (e.g. twin button appears/disappears)
      for (var nodeID in this._nodeMap) {
        if (this._nodeMap.hasOwnProperty(nodeID)) {
          var viewNode = this.getNode(nodeID);
          if (viewNode && editor.getGraph().isValidID(nodeID) && editor.getGraph().isPerson(nodeID)) {
            var hb = viewNode.getGraphics() && viewNode.getGraphics().getHoverBox();
            if (hb && !hb.isMenuToggled()) {
              hb.removeButtons();
              hb.removeHandles();
              hb.animateHideHoverZone(true);
            }
          }
        }
      }

      // Other edits still sync visibility after applying their changes.
      if (!checkedBranchVisibility) {
        this._syncBranchVisibility();
      }
      this._syncLegends();

      timer.printSinceLast('=== highlight & update handles runtime: ');
      timer2.printSinceLast('=== Total apply changes runtime: ');

    } catch (err) {
      console.error('applyChanges error:', err);
    } finally {
      // a new layout (re-layout, undo, twins...) starts without the extra room for tall text under
      // people: measure it again, as labels that did not change are not redrawn
      this.scheduleLabelSpacing();
      // keep chart annotations (standard numbering, cascade highlight) in sync with the new layout
      if (typeof editor !== 'undefined' && editor && editor.getOverlay && editor.getOverlay()) {
        editor.getOverlay().onGraphChanged(changeSet);
        editor.getSearchPanel && editor.getSearchPanel() && editor.getSearchPanel().onGraphChanged(changeSet);
        editor.getAnnotationLayer && editor.getAnnotationLayer() && editor.getAnnotationLayer().bringToFront();
      }
    }
  },

  _syncLegends: function () {
    if (typeof editor === 'undefined' || !editor) {
      return;
    }
    ['getDisorderLegend', 'getGeneLegend', 'getHPOLegend'].forEach(function (getter) {
      var legend = editor[getter] && editor[getter]();
      if (legend && legend.syncWithView) {
        legend.syncWithView();
      }
    });
  }
});
export default View;
