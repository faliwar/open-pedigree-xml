/**
 * Returns a raphael element representing a Pi-Chart-like slice of the icon representing the given gender
 *
 * @param canvas Raphael paper object
 * @param {Number} xPosition
 * @param {Number} yPosition
 * @param {Number} radius Radius of the associated shape
 * @param {String} gender Can be "M", "F" or "U"
 * @param {Number} startAngle Has to be equal or greater than 0
 * @param {Number} endAngle
 * @param {String} color CSS color
 * @return {Raphael.el}
 */
function sector(canvas, xPosition, yPosition, radius, gender, startAngle, endAngle, color) {
  var sectorPath,
    gen = gender,
    cx = xPosition,
    cy = yPosition,
    r = radius,
    paper = canvas,
    rad = Math.PI / 180,
    shapeAttributes = {fill: color, 'stroke-width':.0 };

  //returns coordinates of the point on the circle (with radius = _radius) at angle alpha
  var circleCoordinate = function(alpha) {
    var x = cx + r * Math.cos(-alpha * rad),
      y = cy + r * Math.sin(-alpha * rad);
    return [x,y];
  };

  if (gen === 'F') {
    if(endAngle-startAngle == 360) {
      return paper.circle(cx, cy, r).attr(shapeAttributes);
    }
    var x1 = circleCoordinate(startAngle)[0],
      x2 = circleCoordinate(endAngle)[0],
      y1 = circleCoordinate(startAngle)[1],
      y2 = circleCoordinate(endAngle)[1];

    return paper.path(['M', cx, cy, 'L', x1, y1, 'A', r, r, 0, +(endAngle - startAngle > 180), 0, x2, y2, 'z']).attr(shapeAttributes);
  } else if(gen === 'M') {
    //returns the side of the square on which the coordinate exists. Sides are numbered 0-3 counter-clockwise,
    //starting with the right side
    function sideAtAngle(angle) {
      return (((angle + 45)/90).floor()) % 4;
    }

    //returns the tangent value of the parameter degrees
    function tanOfDegrees(degrees) {
      var radians = degrees * Math.PI/180;
      return Math.tan(radians);
    }

    //returns the coordinate of point at angle alpha on the square
    function getCoord(alpha) {
      var side = sideAtAngle(alpha);
      var result = {};
      var xFactor = (side % 2);
      var yFactor = (1 - side % 2);
      var sideFactor = side % 3 ? -1 : 1;

      result.angle = (alpha - side * 90 - ((side == 0 && alpha > 45) ? 360 : 0)) * (side < 2 ? -1 : 1);
      // Find the distance from the middle of the line
      var d = r * tanOfDegrees(result.angle);
      // Compute the coordinates
      result.x = cx + xFactor * d + yFactor * sideFactor * r;
      result.y = cy + yFactor * d + xFactor * sideFactor * r;
      return result;
    }

    //returns the coordinate of the next corner (going counter-clockwise, and starting with side given in the
    //parameter
    function getNextCorner(side) {
      var factorA = (side % 3) ? -1: 1,
        factorB = (side < 2) ? -1: 1,
        result = {};
      result.x = cx + factorA * r;
      result.y = cy + factorB * r;
      return result;
    }

    var startSide = sideAtAngle(startAngle),
      endSide = sideAtAngle(endAngle);
    if(endSide == 0 && endAngle > startAngle) {
      endSide = (startAngle >= 315) ? 0 : 4;
    }
    var numSides = endSide - startSide;

    var startCoord = getCoord(startAngle),
      endCoord = getCoord(endAngle),
      sectorPathData = ['M', endCoord.x, endCoord.y, 'L', cx, cy, 'L', startCoord.x, startCoord.y],
      currentSide = startSide;

    while(numSides > 0) {
      sectorPathData.push('L', getNextCorner(currentSide).x + ' ' + getNextCorner(currentSide).y);
      currentSide = (++currentSide) % 4;
      numSides--;
    }
    sectorPathData.push('L',endCoord.x, endCoord.y, 'z');
    return paper.path(sectorPathData).attr(shapeAttributes);
  } else {
    var shape = sector(paper, cx, cy, r* (Math.sqrt(3)/2), 'M', startAngle, endAngle, color);
    shape.transform(['...r-45,', cx , cy]).attr(shapeAttributes);
    return shape;
  }
}

/**
 * Creates a 3D looking orb
 *
 * @method generateOrb
 * @param canvas Raphael paper
 * @param {Number} x X coordinate for the orb
 * @param {Number} y Y coordinate for the orb
 * @param {Number} r Radius of the orb
 * @return {Raphael.st}
 */
function generateOrb (canvas, x, y, r) {
  return canvas.set(
    canvas.ellipse(x, y, r, r),
    canvas.ellipse(x, y, r - r / 5, r - r / 20).attr({stroke: 'none', fill: 'r(.5,.1)#ccc-#ccc', opacity: 0})
  );
}

/**
 * Draws a quarter-circle-like curve connecting xFrom,Yfrom and xTo,yTo
 * with the given attributes and bend (upwars or downwards)
 *
 * Iff "doubleCurve" is true, cones the curve and shifts one curve by (shiftx1, shifty1) and the other by (shiftx2, shifty2)
 */
function drawCornerCurve (xFrom, yFrom, xTo, yTo, bendDown, attr, doubleCurve, shiftx1, shifty1, shiftx2, shifty2 ) {
  var xDistance = xTo - xFrom;
  var yDistance = yFrom - yTo;

  var dist1x = xDistance/2;
  var dist2x = xDistance/10;
  var dist1y = yDistance/2;
  var dist2y = yDistance/10;

  var curve;

  if (bendDown) {
    var raphaelPath =  'M ' + (xFrom)          + ' ' + (yFrom) +
                          ' C ' + (xFrom + dist1x) + ' ' + (yFrom + dist2y) +
                            ' ' + (xTo   + dist2x) + ' ' + (yTo   + dist1y) +
                            ' ' + (xTo)            + ' ' + (yTo);
    curve = editor.getPaper().path(raphaelPath).attr(attr).toBack();
  } else {
    var raphaelPath =   'M ' + (xFrom)          + ' ' + (yFrom) +
                           ' C ' + (xFrom - dist2x) + ' ' + (yFrom - dist1y) +
                             ' ' + (xTo   - dist1x) + ' ' + (yTo   - dist2y) +
                             ' ' + (xTo)            + ' ' + (yTo);
    curve = editor.getPaper().path(raphaelPath).attr(attr).toBack();
  }

  if (doubleCurve) {
    var curve2 = curve.clone().toBack();
    curve .transform('t ' + shiftx1  + ',' + shifty1 + '...');
    curve2.transform('t ' + shiftx2 + ',' + shifty2 + '...');
  }
}

function drawLevelChangeCurve (xFrom, yFrom, xTo, yTo, attr, doubleCurve, shiftx1, shifty1, shiftx2, shifty2 ) {
  var xDistance = xTo - xFrom;
  var dist1x    = xDistance/2;

  var raphaelPath = ' M ' + (xFrom)           + ' ' + yFrom;
  raphaelPath    += ' C ' + (xFrom + dist1x)  + ' ' + (yFrom) +
                        ' ' + (xTo   - dist1x)  + ' ' + (yTo) +
                        ' ' + (xTo)             + ' ' + (yTo);

  var curve = editor.getPaper().path(raphaelPath).attr(attr).toBack();
  if (doubleCurve) {
    var curve2 = curve.clone().toBack();
    curve .transform('t ' + shiftx1  + ',' + shifty1 + '...');
    curve2.transform('t ' + shiftx2 + ',' + shifty2 + '...');
  }
}

/**
 * Computes the intersection point between a horizontal line @ y == crossY and a line from x1,y1 to x2,y2
 */
function findXInterceptGivenLineAndY(crossY, x1, y1, x2, y2) {
  // y = ax + b
  if (x1 == x2) {
    return x1;
  }
  var a = (y1 - y2)/(x1 - x2);
  var b = y1 - a*x1;
  var interceptX = (crossY - b)/a;
  return interceptX;
}

function getElementHalfHeight(t) {
  return Math.floor(t.getBBox().height/2);
}

/**
 * Moves a Raphael text element to (x, y); pass undefined to keep a coordinate.
 *
 * element.attr({x, y}) gives the same result, but Raphael measures the text again on every such
 * call (to centre it vertically), and measuring text is the slowest thing a browser does while a
 * pedigree is drawn. The vertical centring offset does not change when a text only moves, so the
 * attributes can be written directly.
 */
function moveTextFast(el, x, y) {
  var node = el.node;
  var attrs = el.attrs;
  if (x !== undefined && attrs.x !== x) {
    attrs.x = x;
    node.setAttribute('x', x);
    // every line after the first has its own x
    var tspans = node.getElementsByTagName('tspan');
    for (var i = 0; i < tspans.length; i++) {
      if (tspans[i].hasAttribute('x')) {
        tspans[i].setAttribute('x', x);
      }
    }
  }
  if (y !== undefined && attrs.y !== y) {
    attrs.y = y;
    node.setAttribute('y', y);
  }
  if (el._) {
    el._.dirty = 1;  // Raphael's cached bounding box no longer applies
  }
}

/**
 * Size of a Raphael text element relative to its (x, y), measured once and remembered for as
 * long as its text and font size stay the same: { top, bottom, left, right, height }.
 * The element must have no transform when it is first measured.
 */
function getTextMetrics(el) {
  var attrs = el.attrs;
  var cached = el._opxMetrics;
  if (cached && cached.text === attrs.text && cached.fontSize === attrs['font-size']) {
    return cached;
  }
  var box = el.getBBox();
  el._opxMetrics = {
    text: attrs.text,
    fontSize: attrs['font-size'],
    top: box.y - attrs.y,
    bottom: box.y2 - attrs.y,
    left: box.x - attrs.x,
    right: box.x2 - attrs.x,
    height: box.height
  };
  return el._opxMetrics;
}

//Animation helpers
window.requestAnimFrame = (function(){
  return  window.requestAnimationFrame   ||
        window.webkitRequestAnimationFrame ||
        window.mozRequestAnimationFrame    ||
        window.oRequestAnimationFrame      ||
        window.msRequestAnimationFrame     ||
        function( callback ){
          window.setTimeout(callback, 1000 / 60);
        };
})();


/**
 * Wraps the leading gene symbol of each line `<tspan>` in `<tspan font-style="italic">` while
 * leaving Raphaël's line-level `x`/`dy` attributes and any variant/ISCN suffix upright.
 */
function italicizeGeneSpansOnSvgText(svgTextNode, lineGenes) {
  if (!svgTextNode || !svgTextNode.childNodes || !Array.isArray(lineGenes)) return;
  var doc = svgTextNode.ownerDocument || (typeof document !== 'undefined' ? document : null);
  if (!doc || !doc.createElementNS) return;
  var svgNs = 'http://www.w3.org/2000/svg';

  var children = Array.prototype.slice.call(svgTextNode.childNodes);
  for (var i = 0; i < children.length && i < lineGenes.length; i++) {
    var meta = lineGenes[i];
    var lineEl = children[i];
    if (!meta || !meta.gene || !lineEl || lineEl.nodeType !== 1) continue;
    var full = lineEl.textContent || '';
    var pfx = meta.prefix || '';
    var expected = pfx + meta.gene;
    if (full.indexOf(expected) !== 0) continue;
    var rest = full.slice(expected.length);
    if (rest && rest.charAt(0) !== ' ') continue;

    while (lineEl.firstChild) {
      lineEl.removeChild(lineEl.firstChild);
    }
    if (pfx) {
      lineEl.appendChild(doc.createTextNode(pfx));
    }
    var geneSpan = doc.createElementNS(svgNs, 'tspan');
    geneSpan.setAttribute('font-style', 'italic');
    geneSpan.appendChild(doc.createTextNode(meta.gene));
    lineEl.appendChild(geneSpan);
    if (rest) {
      lineEl.appendChild(doc.createTextNode(rest));
    }
  }
}

export { sector, generateOrb, drawCornerCurve, drawLevelChangeCurve, findXInterceptGivenLineAndY, getElementHalfHeight, moveTextFast, getTextMetrics, italicizeGeneSpansOnSvgText };
