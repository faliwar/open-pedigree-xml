import PDFDocument, { registerStdFonts } from 'pdfkit';
import { registerPdfStandardFonts } from './pdfFonts';
import SVGtoPDF from 'vendor/pdfkit/svg-to-pdfkit';
import { toBlob } from 'pdfkit/output';
import GA4GHFHIRConverter from 'pedigree/GA4GHFHIRConverter';
import InvitaeConverter from 'pedigree/InvitaeConverter';
import { computeStandardNumbering } from 'pedigree/model/nomenclature';
import PedigreeEditorParameters from 'pedigree/pedigreeEditorParameters';
import { formatInfoDate } from 'pedigree/model/pedigreeInfo';
import { getLanguage, t as ui, alertLocalized, presetLabels } from 'pedigree/i18n';
import { PEDIGREE_FILE_NAME, toBase64Utf8 } from 'pedigree/model/pdfEmbed';
import { collectUsedPedigreeSymbols, measureSymbolLegend, drawSymbolLegend } from 'pedigree/model/pdfSymbolLegend';

var PedigreeExport = function () {
};

PedigreeExport.prototype = {
};

//===============================================================================================

/*
 *  PED format:
 *  (from http://pngu.mgh.harvard.edu/~purcell/plink/data.shtml#ped)
 *   Family ID
 *   Individual ID
 *   Paternal ID
 *   Maternal ID
 *   Sex (1=male; 2=female; other=unknown)
 *   Phenotype
 *
 *   Phenotype, by default, should be coded as:
 *      -9 missing
 *       0 missing
 *       1 unaffected
 *       2 affected
 */
PedigreeExport.exportAsPED = function (pedigree, idGenerationPreference) {
  var output = '';

  var familyID = 'OPENPED';

  var idToPedId = PedigreeExport.createNewIDs(pedigree, idGenerationPreference);

  for (var i = 0; i <= pedigree.GG.getMaxRealVertexId(); i++) {
    if (!pedigree.GG.isPerson(i)) {
      continue;
    }

    output += familyID + ' ' + idToPedId[i] + ' ';

    // mother & father
    var parents = pedigree.GG.getParents(i);
    if (parents.length > 0) {
      var father = parents[0];
      var mother = parents.length > 1 ? parents[1] : null;

      if (parents.length > 1 &&
        (pedigree.GG.properties[parents[0]]['gender'] == 'F' ||
          pedigree.GG.properties[parents[1]]['gender'] == 'M')) {
        father = parents[1];
        mother = parents[0];
      } else if (parents.length == 1) {
        // single-parent: assign based on gender
        if (pedigree.GG.properties[parents[0]]['gender'] == 'F') {
          mother = parents[0];
          father = null;
        } else {
          father = parents[0];
          mother = null;
        }
      }
      output += (father !== null ? idToPedId[father] : '0') + ' ' + (mother !== null ? idToPedId[mother] : '0') + ' ';
    } else {
      output += '0 0 ';
    }

    var sex = 3;
    if (pedigree.GG.properties[i]['gender'] == 'M') {
      sex = 1;
    } else if (pedigree.GG.properties[i]['gender'] == 'F') {
      sex = 2;
    }
    output += (sex + ' ');

    var status = -9; //missing
    if (pedigree.GG.properties[i].hasOwnProperty('carrierStatus')) {
      if (pedigree.GG.properties[i]['carrierStatus'] == 'affected' ||
        pedigree.GG.properties[i]['carrierStatus'] == 'carrier' ||
        pedigree.GG.properties[i]['carrierStatus'] == 'presymptomatic') {
        status = 2;
      } else {
        status = 1;
      }
    }
    output += status + '\n';
  }

  return output;
};

/* ===============================================================================================
 *
 * Creates and returns a JSON in the "GA4GH FHIR JSON" format
 *
 * ===============================================================================================
 */

PedigreeExport.exportAsGA4GH = function (pedigree, privacySetting = "all", fhirPatientReference = null,
  pedigreeImage = null) {
  return GA4GHFHIRConverter.exportAsFHIR(pedigree, privacySetting, fhirPatientReference, pedigreeImage);
};

PedigreeExport.exportAsInvitae = function (pedigree, privacySetting = 'all', options) {
  return InvitaeConverter.exportAsInvitaeXML(pedigree, privacySetting, options);
};

// ===============================================================================================

// Removes canvas annotations drawn by PedigreeOverlay (see view/pedigreeOverlay.js)
function removeOverlay(dom, kind) {
  var nodes = dom.querySelectorAll('[data-opx-overlay="' + kind + '"]');
  for (var i = 0; i < nodes.length; i++) {
    nodes[i].parentNode && nodes[i].parentNode.removeChild(nodes[i]);
  }
}

/**
 * Computes a tight, transform-aware bounding box of only visible, exportable pedigree elements
 * and captures clean SVG markup.
 * Temporarily detaches screen-only overlays, editing handles, invisible elements, and hidden branches
 * so that native SVG bounding box computation evaluates the true transformed bounds of visible nodes.
 */
/**
 * Returns the transformed bounding box of an SVG element in the coordinate space of svgElement.
 * Fully resolves Raphael matrix/translation transforms, ensuring true on-canvas coordinates.
 */
function getTransformedBBox(el, svgElement) {
  try {
    var b = el.getBBox();
    if (!b || (b.width === 0 && b.height === 0)) return null;

    if (svgElement && typeof svgElement.getScreenCTM === 'function' && typeof el.getScreenCTM === 'function') {
      var sCTM = svgElement.getScreenCTM();
      var eCTM = el.getScreenCTM();
      if (sCTM && eCTM) {
        var m = sCTM.inverse().multiply(eCTM);
        var p1x = m.a * b.x + m.c * b.y + m.e;
        var p1y = m.b * b.x + m.d * b.y + m.f;
        var p2x = m.a * (b.x + b.width) + m.c * b.y + m.e;
        var p2y = m.b * (b.x + b.width) + m.d * b.y + m.f;
        var p3x = m.a * (b.x + b.width) + m.c * (b.y + b.height) + m.e;
        var p3y = m.b * (b.x + b.width) + m.d * (b.y + b.height) + m.f;
        var p4x = m.a * b.x + m.c * (b.y + b.height) + m.e;
        var p4y = m.b * b.x + m.d * (b.y + b.height) + m.f;
        var minX = Math.min(p1x, p2x, p3x, p4x);
        var minY = Math.min(p1y, p2y, p3y, p4y);
        var maxX = Math.max(p1x, p2x, p3x, p4x);
        var maxY = Math.max(p1y, p2y, p3y, p4y);
        return {
          x: minX,
          y: minY,
          maxX: maxX,
          maxY: maxY,
          width: maxX - minX,
          height: maxY - minY
        };
      }
    }

    if (el.transform && el.transform.baseVal && el.transform.baseVal.numberOfItems > 0) {
      try {
        var consolidated = el.transform.baseVal.consolidate();
        if (consolidated && consolidated.matrix) {
          var mat = consolidated.matrix;
          var x1 = mat.a * b.x + mat.c * b.y + mat.e;
          var y1 = mat.b * b.x + mat.d * b.y + mat.f;
          var x2 = mat.a * (b.x + b.width) + mat.c * (b.y + b.height) + mat.e;
          var y2 = mat.b * (b.x + b.width) + mat.d * (b.y + b.height) + mat.f;
          return {
            x: Math.min(x1, x2),
            y: Math.min(y1, y2),
            maxX: Math.max(x1, x2),
            maxY: Math.max(y1, y2),
            width: Math.abs(x2 - x1),
            height: Math.abs(y2 - y1)
          };
        }
      } catch (e) {}
    }

    return {
      x: b.x,
      y: b.y,
      maxX: b.x + b.width,
      maxY: b.y + b.height,
      width: b.width,
      height: b.height
    };
  } catch (e) {
    return null;
  }
}

/**
 * Computes a tight, transform-aware bounding box of only visible, exportable pedigree elements.
 * Correctly excludes hidden branches (collapsed individuals), screen-only overlays, and editing handles.
 */
function computeVisibleBBox(svgElement) {
  var graph = (typeof editor !== 'undefined' && editor && editor.getGraph) ? editor.getGraph() : null;
  var hasGraph = graph && typeof graph.getMaxNodeId === 'function';

  var graphMinX = Infinity, graphMinY = Infinity, graphMaxX = -Infinity, graphMaxY = -Infinity;
  var hasVisibleNodes = false;
  var radius = (typeof PedigreeEditorParameters !== 'undefined' && PedigreeEditorParameters.attributes && PedigreeEditorParameters.attributes.radius) || 40;

  if (hasGraph) {
    for (var id = 0; id <= graph.getMaxNodeId(); id++) {
      if (!graph.isValidID(id)) continue;
      if (graph.isHiddenBranch && graph.isHiddenBranch(id)) continue;
      var node = editor.getNode(id);
      if (!node || !node.getX || (node.isVirtual && node.isVirtual())) continue;

      var nx = node.getX();
      var ny = node.getY();
      var rad = radius * 1.35; // covers 1.25 * radius deceased slashes
      graphMinX = Math.min(graphMinX, nx - rad);
      graphMaxX = Math.max(graphMaxX, nx + rad);
      graphMinY = Math.min(graphMinY, ny - rad);
      graphMaxY = Math.max(graphMaxY, ny + rad);

      if (node.getGraphics && node.getGraphics()) {
        var g = node.getGraphics();
        if (typeof g.getBottomY === 'function') {
          graphMaxY = Math.max(graphMaxY, g.getBottomY() + 40);
        }
        if (g._labelsBox) {
          try {
            var lbX = g._labelsBox.attr('x');
            var lbW = g._labelsBox.attr('width');
            if (isFinite(lbX) && isFinite(lbW) && lbW > 0) {
              graphMinX = Math.min(graphMinX, lbX - 10);
              graphMaxX = Math.max(graphMaxX, lbX + lbW + 10);
            }
          } catch (e) {}
        }
      }
      hasVisibleNodes = true;
    }
  }

  var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  var foundAny = false;

  if (svgElement && typeof svgElement.querySelectorAll === 'function') {
    var all = svgElement.querySelectorAll('path, rect, circle, ellipse, text, polygon, polyline, image');
    var margin = 90;
    var allowedMinX = hasVisibleNodes ? (graphMinX - margin) : -Infinity;
    var allowedMaxX = hasVisibleNodes ? (graphMaxX + margin) : Infinity;
    var allowedMinY = hasVisibleNodes ? (graphMinY - margin) : -Infinity;
    var allowedMaxY = hasVisibleNodes ? (graphMaxY + margin) : Infinity;

    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.classList && el.classList.contains('panning-background')) continue;
      if (el.getAttribute('data-opx-export') === 'omit') continue;
      var ov = el.getAttribute('data-opx-overlay');
      if (ov === 'cascade' || ov === 'search' || ov === 'collapsed-badge') continue;

      var s = el.style;
      if (s) {
        if (s.display === 'none' || s.visibility === 'hidden') continue;
        if (s.opacity === '0' || (s.fillOpacity === '0' && s.strokeOpacity === '0')) continue;
      }
      if (el.getAttribute('display') === 'none' || el.getAttribute('visibility') === 'hidden') continue;
      if (el.getAttribute('opacity') === '0') continue;
      if (el.getAttribute('fill-opacity') === '0' && (el.getAttribute('stroke-opacity') === '0' || el.getAttribute('stroke') === 'none')) continue;
      if (el.getAttribute('fill') === 'none' && (el.getAttribute('stroke') === 'none' || !el.getAttribute('stroke')) && !el.textContent) continue;
      if (el.classList && (el.classList.contains('hover-box') || el.classList.contains('delete'))) continue;

      var tb = getTransformedBBox(el, svgElement);
      if (tb && (tb.width > 0 || tb.height > 0)) {
        if (hasVisibleNodes) {
          if (tb.maxX < allowedMinX || tb.x > allowedMaxX ||
              tb.maxY < allowedMinY || tb.y > allowedMaxY) {
            continue;
          }
        }
        minX = Math.min(minX, tb.x);
        minY = Math.min(minY, tb.y);
        maxX = Math.max(maxX, tb.maxX);
        maxY = Math.max(maxY, tb.maxY);
        foundAny = true;
      }
    }
  }

  var pad = 36;
  if (foundAny && isFinite(minX) && isFinite(maxX) && maxX > minX && maxY > minY) {
    return {
      x: Math.floor(minX - pad),
      y: Math.floor(minY - pad),
      width: Math.ceil(maxX - minX + pad * 2),
      height: Math.ceil(maxY - minY + pad * 2)
    };
  }

  if (hasVisibleNodes && isFinite(graphMinX) && graphMaxX > graphMinX) {
    return {
      x: Math.floor(graphMinX - pad),
      y: Math.floor(graphMinY - pad),
      width: Math.ceil(graphMaxX - graphMinX + pad * 2),
      height: Math.ceil(graphMaxY - graphMinY + pad * 2)
    };
  }

  try {
    return svgElement.getBBox();
  } catch (e) {
    return { x: 0, y: 0, width: svgElement.clientWidth || 1200, height: svgElement.clientHeight || 900 };
  }
}


PedigreeExport.exportAsSVG = function (pedigree, privacySetting = 'all') {
  var restoredPrivacyLabels = false;
  if (privacySetting !== 'all' && typeof editor !== 'undefined' && editor && editor.getView && editor.getView() && editor.getView().updateAllLabels) {
    PedigreeEditorParameters.attributes._hidePersonalInExport = true;
    PedigreeEditorParameters.attributes._hideCommentsInExport = (privacySetting === 'minimal');
    editor.getView().updateAllLabels();
    restoredPrivacyLabels = true;
  }
  try {
    var image = $('canvas');
    var background = image.getElementsByClassName('panning-background')[0];
    var backgroundPosition = background ? background.nextSibling : null;
    var backgroundParent = background ? background.parentNode : null;
    if (backgroundParent && background) {
      backgroundParent.removeChild(background);
    }

    var svgElement = image.down();
    var bbox = computeVisibleBBox(svgElement);
    var bWidth = (bbox && bbox.width > 0) ? bbox.width : (svgElement.clientWidth || 1200);
    var bHeight = (bbox && bbox.height > 0) ? bbox.height : (svgElement.clientHeight || 900);
    var bX = (bbox && typeof bbox.x === 'number') ? bbox.x : 0;
    var bY = (bbox && typeof bbox.y === 'number') ? bbox.y : 0;

    var pedigreeImage = image.innerHTML
      .replace(/&nbsp;/g, '&#160;')
      .replace(/xmlns:xlink=".*?"/, '')
      .replace(/width=".*?"/, '')
      .replace(/height=".*?"/, '');

    if (/viewBox=".*?"/.test(pedigreeImage)) {
      pedigreeImage = pedigreeImage.replace(/viewBox=".*?"/, 'viewBox="' + bX + ' ' + bY + ' ' + bWidth + ' ' + bHeight + '" width="' + bWidth + '" height="' + bHeight + '" xmlns:xlink="http://www.w3.org/1999/xlink"');
    } else {
      pedigreeImage = pedigreeImage.replace(/<svg\b/i, '<svg viewBox="' + bX + ' ' + bY + ' ' + bWidth + ' ' + bHeight + '" width="' + bWidth + '" height="' + bHeight + '" xmlns:xlink="http://www.w3.org/1999/xlink"');
    }

    var context = window.location.href.replace(/&/g, '&amp;');
    pedigreeImage = pedigreeImage.split(context).join('');

    if (backgroundParent && background) {
      backgroundParent.insertBefore(background, backgroundPosition);
    }

    const parser = new DOMParser();
    let dom = parser.parseFromString(pedigreeImage, 'image/svg+xml');
    if (dom.getElementsByTagName('parsererror').length > 0) {
      console.warn('SVG XML parsing issue:', dom.getElementsByTagName('parsererror')[0].textContent);
      var htmlDoc = parser.parseFromString(pedigreeImage, 'text/html');
      var svgEl = htmlDoc.querySelector('svg');
      if (svgEl) {
        dom = parser.parseFromString(new XMLSerializer().serializeToString(svgEl), 'image/svg+xml');
      }
    }

    function removeHiddenNodes(domNode) {
      let toRemove = [];
      for (let childNode of domNode.childNodes) {
        let isHidden = false;
        if (childNode.style) {
          if ('none' === childNode.style.display || 'hidden' === childNode.style.visibility) isHidden = true;
          if ('0' == childNode.style.opacity && '0' == childNode.style.fillOpacity) isHidden = true;
        }
        if (childNode.getAttribute) {
          if (childNode.getAttribute('display') === 'none' || childNode.getAttribute('visibility') === 'hidden') isHidden = true;
          if (childNode.getAttribute('opacity') === '0') isHidden = true;
        }
        if (isHidden) {
          toRemove.push(childNode);
        } else {
          removeHiddenNodes(childNode);
        }
      }
      for (let childNode of toRemove) {
        domNode.removeChild(childNode);
      }
    }
    function removeText(dom, fontSize) {
      let toRemove = [];
      for (let textNode of dom.getElementsByTagName('text')) {
        if (textNode.style.fontSize === fontSize) {
          toRemove.push(textNode);
        }
      }
      for (let childNode of toRemove) {
        childNode.parentNode.removeChild(childNode);
      }
    }

    removeHiddenNodes(dom.getRootNode());
    // Cascade testing rings are a working aid on screen only; never export them
    removeOverlay(dom, 'cascade');
    removeOverlay(dom, 'search');
    removeOverlay(dom, 'collapsed-badge');
    // editing handles (relationship junction dots) are not part of the drawing
    var omitted = dom.querySelectorAll('[data-opx-export="omit"]');
    for (var o = 0; o < omitted.length; o++) {
      omitted[o].parentNode.removeChild(omitted[o]);
    }
    // Ensure the SVG root element viewBox reflects the tight visible bounds
    if (dom.documentElement) {
      dom.documentElement.setAttribute('viewBox', bX + ' ' + bY + ' ' + bWidth + ' ' + bHeight);
      dom.documentElement.setAttribute('width', String(bWidth));
      dom.documentElement.setAttribute('height', String(bHeight));
    }
    // people dimmed by a search highlight are exported as usual
    var dimmed = dom.querySelectorAll('[data-opx-dim]');
    for (var d = 0; d < dimmed.length; d++) {
      dimmed[d].removeAttribute('data-opx-dim');
    }
    // label backdrops match the #F0F0F0 canvas on screen; switch to white for exports
    var labelBgs = dom.querySelectorAll('[data-opx-label-bg]');
    for (var lb = 0; lb < labelBgs.length; lb++) {
      labelBgs[lb].setAttribute('fill', '#FFFFFF');
      if (labelBgs[lb].style && labelBgs[lb].style.fill) {
        labelBgs[lb].style.fill = '#FFFFFF';
      }
    }
    if (privacySetting !== 'all') {
      removeText(dom, '20px');
      var personalFields = dom.querySelectorAll('[data-opx-field="name"], [data-opx-field="age"], [data-opx-field="externalID"]');
      for (var pf = 0; pf < personalFields.length; pf++) {
        personalFields[pf].parentNode && personalFields[pf].parentNode.removeChild(personalFields[pf]);
      }
    }
    if (privacySetting === 'minimal') {
      removeText(dom, '19px');
      var commentFields = dom.querySelectorAll('[data-opx-field="comments"]');
      for (var cf = 0; cf < commentFields.length; cf++) {
        commentFields[cf].parentNode && commentFields[cf].parentNode.removeChild(commentFields[cf]);
      }
    }

    const serializer = new XMLSerializer();
    return serializer.serializeToString(dom);
  } finally {
    if (restoredPrivacyLabels) {
      delete PedigreeEditorParameters.attributes._hidePersonalInExport;
      delete PedigreeEditorParameters.attributes._hideCommentsInExport;
      editor.getView().updateAllLabels();
    }
  }
};



/*
 * Processes the SVG for PDFKit rendering:
 * 1. Replaces Unicode category indicators with PDF-safe single-byte WinAnsi glyphs.
 * 2. If showNumbers is true, clusters real individuals by vertical level into generations (I, II, III...)
 *    and numbers individuals (1, 2, 3...) sequentially from left to right within each generation.
 */
PedigreeExport._processPdfSvg = function (svgString, showNumbers) {
  if (!svgString) return svgString;

  var parser = new DOMParser();
  var dom = parser.parseFromString(svgString, 'image/svg+xml');
  if (dom.getElementsByTagName('parsererror').length > 0) {
    console.warn('SVG parse error in _processPdfSvg');
    return svgString;
  }

  var svgEl = dom.documentElement;

  // 1. Map Unicode category indicators to PDF-safe single-byte WinAnsi glyphs
  var textNodes = dom.querySelectorAll('text, tspan');
  for (var i = 0; i < textNodes.length; i++) {
    var node = textNodes[i];
    if (node.childNodes && node.childNodes.length > 0) {
      for (var c = 0; c < node.childNodes.length; c++) {
        var child = node.childNodes[c];
        if (child.nodeType === 3 /* TEXT_NODE */ && child.nodeValue) {
          child.nodeValue = child.nodeValue
            .replace(/\uD83D\uDDCE\uFE0E|\uD83D\uDDCE/g, '\u00B6 ') // comment -> pilcrow
            .replace(/\u2B22/g, '\u2022')                          // diagnosis -> bullet
            .replace(/\u25C8/g, '\u00A4')                          // phenotype -> currency / diamond
            .replace(/\u29D3/g, '\u2021');                         // gene -> double dagger
        }
      }
    }
  }

  // 2. Generation & Individual Numbering
  if (showNumbers && typeof editor !== 'undefined' && editor && editor.getGraph && editor.getNode) {
    try {
      // the PDF draws its own numbers in the margin: drop the on-canvas ones to avoid duplicates
      removeOverlay(dom, 'numbering');

      var radius = (PedigreeEditorParameters.attributes && PedigreeEditorParameters.attributes.radius) || 40;
      // same numbering as the canvas and the cascade list
      var tiers = computeStandardNumbering(editor).tiers.map(function (tier) {
        return { avgY: tier.y, roman: tier.roman, persons: tier.persons };
      });

      if (tiers.length > 0) {

        // Get viewBox
        var vbAttr = svgEl.getAttribute('viewBox') || '';
        var vbParts = vbAttr.split(/\s+/).map(parseFloat);
        var padLeft = 75;
        var padTop = 35;
        var minX = vbParts.length === 4 ? vbParts[0] : 0;
        var minY = vbParts.length === 4 ? vbParts[1] : 0;
        var vbWidth = vbParts.length === 4 ? vbParts[2] : 1200;
        var vbHeight = vbParts.length === 4 ? vbParts[3] : 900;

        // Expand viewBox
        svgEl.setAttribute('viewBox', (minX - padLeft) + ' ' + (minY - padTop) + ' ' + (vbWidth + padLeft) + ' ' + (vbHeight + padTop));
        svgEl.setAttribute('width', String(vbWidth + padLeft));
        svgEl.setAttribute('height', String(vbHeight + padTop));

        var ns = 'http://www.w3.org/2000/svg';

        // Add generation Roman numerals (I, II, III...) on the left margin
        for (var g = 0; g < tiers.length; g++) {
          var tier = tiers[g];
          var romanStr = tier.roman;
          if (romanStr) {
            var genText = dom.createElementNS(ns, 'text');
            genText.setAttribute('x', String(minX - (padLeft / 2)));
            genText.setAttribute('y', String(tier.avgY + 10));
            genText.setAttribute('text-anchor', 'middle');
            genText.setAttribute('font-size', '30');
            genText.setAttribute('font-family', 'Arial, Helvetica, sans-serif');
            genText.setAttribute('font-weight', 'bold');
            genText.setAttribute('fill', '#000000');
            genText.textContent = romanStr;
            svgEl.appendChild(genText);
          }

          // Number individuals 1, 2, 3... from left to right within generation
          tier.persons.sort(function (a, b) { return a.x - b.x; });
          for (var indIdx = 0; indIdx < tier.persons.length; indIdx++) {
            var ind = tier.persons[indIdx];
            var numText = dom.createElementNS(ns, 'text');
            // Position above and to the left of the individual symbol
            numText.setAttribute('x', String(ind.x - radius - 2));
            numText.setAttribute('y', String(ind.y - radius - 5));
            numText.setAttribute('text-anchor', 'end');
            numText.setAttribute('font-size', '20');
            numText.setAttribute('font-family', 'Arial, Helvetica, sans-serif');
            numText.setAttribute('font-weight', 'bold');
            numText.setAttribute('fill', '#000000');
            numText.textContent = String(indIdx + 1);
            svgEl.appendChild(numText);
          }
        }
      }
    } catch (e) {
      console.warn('Error computing generation/individual numbering for PDF:', e);
    }
  }

  return new XMLSerializer().serializeToString(dom);
};

// ===============================================================================================
// Black-and-white export: each colour of the legend (conditions, genes) becomes a black fill
// pattern, so several conditions in one symbol stay distinguishable when printed without colour.
// The patterns are drawn as plain lines and dots already cut to the shape of each symbol (no PDF
// tiling patterns or masks, which several PDF viewers draw as solid black).

var BW_PATTERNS = ['solid', 'diagonal', 'dots', 'horizontal', 'crosshatch', 'vertical', 'antidiagonal', 'grid', 'diagdots', 'grey'];
var BW_GREY = '#8C8C8C';

var bwKind = function (i) {
  return BW_PATTERNS[i % BW_PATTERNS.length];
};

/**
 * Lines and dots of pattern i inside a polygon.
 * @param {Array} poly [[x, y], ...] closed polygon
 * @param {Number} s spacing between lines / dots
 * @return {Object} { segments: [[x1, y1, x2, y2], ...], dots: [[x, y], ...] }
 */
PedigreeExport._bwGeometry = function (i, poly, s) {
  var kind = bwKind(i);
  var out = { segments: [], dots: [] };
  var hatch = function (angleDeg, offset) {
    var a = angleDeg * Math.PI / 180;
    var dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
    var proj = poly.map(function (p) { return p[0] * nx + p[1] * ny; });
    var lo = Math.min.apply(null, proj), hi = Math.max.apply(null, proj);
    for (var k = Math.ceil((lo - offset) / s); k * s + offset <= hi; k++) {
      var c = k * s + offset, hits = [];
      for (var e = 0; e < poly.length; e++) {
        var p = poly[e], q = poly[(e + 1) % poly.length];
        var dp = proj[e] - c, dq = proj[(e + 1) % poly.length] - c;
        if ((dp < 0 && dq >= 0) || (dp >= 0 && dq < 0)) {
          var t = dp / (dp - dq);
          var x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t;
          hits.push({ x: x, y: y, along: x * dx + y * dy });
        }
      }
      hits.sort(function (u, v) { return u.along - v.along; });
      for (var h = 0; h + 1 < hits.length; h += 2) {
        out.segments.push([hits[h].x, hits[h].y, hits[h + 1].x, hits[h + 1].y]);
      }
    }
  };
  var inside = function (x, y) {
    var c = false;
    for (var e = 0, f = poly.length - 1; e < poly.length; f = e++) {
      var p = poly[e], q = poly[f];
      if ((p[1] > y) !== (q[1] > y) && x < (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]) + p[0]) c = !c;
    }
    return c;
  };
  var dotGrid = function (step) {
    var xs = poly.map(function (p) { return p[0]; }), ys = poly.map(function (p) { return p[1]; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    for (var row = 0, y = Math.floor(y0 / step) * step; y <= y1; y += step, row++) {
      for (var x = Math.floor(x0 / step) * step + ((row % 2) ? step / 2 : 0); x <= x1; x += step) {
        if (inside(x, y)) out.dots.push([x, y]);
      }
    }
  };
  switch (kind) {
    case 'diagonal': hatch(-45, 0); break;
    case 'antidiagonal': hatch(45, 0); break;
    case 'crosshatch': hatch(-45, 0); hatch(45, 0); break;
    case 'horizontal': hatch(0, s / 2); break;
    case 'vertical': hatch(90, s / 2); break;
    case 'grid': hatch(0, s / 2); hatch(90, s / 2); break;
    case 'dots': dotGrid(s); break;
    case 'diagdots': hatch(-45, 0); dotGrid(s * 1.4); break;
    default: break;
  }
  return out;
};

/** "#abc", "#AABBCC", "rgb(1, 2, 3)" -> "#AABBCC"; anything else (none, url(...)) -> '' */
var toHex = function (value) {
  var v = String(value || '').trim();
  var m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v);
  if (m) return ('#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3]).toUpperCase();
  m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) return ('#' + m[1]).toUpperCase();
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(v);
  if (m) {
    return '#' + [m[1], m[2], m[3]].map(function (n) { return parseInt(n, 10).toString(16).padStart(2, '0'); }).join('').toUpperCase();
  }
  return '';
};

/** Grey of the same lightness (keeps black and white as they are) */
var toGrey = function (hex) {
  var r = parseInt(hex.substr(1, 2), 16), g = parseInt(hex.substr(3, 2), 16), b = parseInt(hex.substr(5, 2), 16);
  var l = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  if (l > 235) l = 255;
  var c = l.toString(16).padStart(2, '0').toUpperCase();
  return '#' + c + c + c;
};

/**
 * Outline of a filled shape as a polygon in the coordinates of the root <svg>.
 * The element must be rendered (in the document) so its geometry and transforms are known.
 */
var shapePolygon = function (el, rootSvg) {
  var local = [];
  var tag = el.tagName.toLowerCase();
  if (tag === 'circle' || tag === 'ellipse') {
    var cx = parseFloat(el.getAttribute('cx')) || 0, cy = parseFloat(el.getAttribute('cy')) || 0;
    var rx = parseFloat(el.getAttribute(tag === 'circle' ? 'r' : 'rx')) || 0;
    var ry = parseFloat(el.getAttribute(tag === 'circle' ? 'r' : 'ry')) || 0;
    for (var k = 0; k < 72; k++) {
      var a = 2 * Math.PI * k / 72;
      local.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
    }
  } else if (tag === 'rect') {
    var x = parseFloat(el.getAttribute('x')) || 0, y = parseFloat(el.getAttribute('y')) || 0;
    var w = parseFloat(el.getAttribute('width')) || 0, h = parseFloat(el.getAttribute('height')) || 0;
    local = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  } else if (el.getTotalLength) {
    var len = el.getTotalLength();
    if (!(len > 0)) return null;
    var n = Math.max(24, Math.min(160, Math.round(len / 3)));
    for (var i = 0; i < n; i++) {
      var pt = el.getPointAtLength(len * i / n);
      local.push([pt.x, pt.y]);
    }
  } else {
    return null;
  }
  var m = rootSvg.getScreenCTM().inverse().multiply(el.getScreenCTM());
  return local.map(function (p) {
    return [m.a * p[0] + m.c * p[1] + m.e, m.b * p[0] + m.d * p[1] + m.f];
  });
};

/**
 * Converts the pedigree SVG to black and white.
 * @param {String} svgString
 * @param {Array} colours legend colours in legend order; colour i is drawn with pattern i
 */
PedigreeExport._applyBlackAndWhite = function (svgString, colours) {
  var indexOf = {};
  (colours || []).forEach(function (c, i) {
    var hex = toHex(c);
    if (hex && !indexOf.hasOwnProperty(hex)) indexOf[hex] = i;
  });

  // render the SVG off-screen so shapes and transforms can be measured
  var holder = document.createElement('div');
  holder.style.cssText = 'position:absolute;left:-20000px;top:0;width:0;height:0;overflow:hidden;';
  holder.innerHTML = svgString;
  document.body.appendChild(holder);
  var svgEl = holder.querySelector('svg');
  if (!svgEl) {
    holder.remove();
    return svgString;
  }
  var ns = 'http://www.w3.org/2000/svg';
  var hatchLayer = document.createElementNS(ns, 'g');

  try {
    var all = Array.prototype.slice.call(svgEl.getElementsByTagName('*'));
    all.forEach(function (el) {
      ['fill', 'stroke'].forEach(function (attr) {
        var hex = toHex(el.getAttribute(attr));
        var styleHex = el.style ? toHex(el.style.getPropertyValue(attr)) : '';
        if (!hex && !styleHex) return;
        var source = styleHex || hex;
        var replacement = toGrey(source);
        if (attr === 'fill' && indexOf.hasOwnProperty(source)) {
          var i = indexOf[source], kind = bwKind(i);
          if (kind === 'solid') {
            replacement = '#000000';
          } else if (kind === 'grey') {
            replacement = BW_GREY;
          } else {
            replacement = '#FFFFFF';
            var poly = shapePolygon(el, svgEl);
            if (poly && poly.length > 2) {
              var geo = PedigreeExport._bwGeometry(i, poly, 7);
              geo.segments.forEach(function (sg) {
                var line = document.createElementNS(ns, 'line');
                line.setAttribute('x1', sg[0].toFixed(2)); line.setAttribute('y1', sg[1].toFixed(2));
                line.setAttribute('x2', sg[2].toFixed(2)); line.setAttribute('y2', sg[3].toFixed(2));
                line.setAttribute('stroke', '#000000'); line.setAttribute('stroke-width', '1.3');
                line.setAttribute('stroke-linecap', 'butt');
                hatchLayer.appendChild(line);
              });
              geo.dots.forEach(function (d) {
                var dot = document.createElementNS(ns, 'circle');
                dot.setAttribute('cx', d[0].toFixed(2)); dot.setAttribute('cy', d[1].toFixed(2));
                dot.setAttribute('r', '1.5'); dot.setAttribute('fill', '#000000');
                hatchLayer.appendChild(dot);
              });
            }
          }
        }
        if (hex) el.setAttribute(attr, replacement);
        if (styleHex) el.style.setProperty(attr, replacement);
      });
    });
    svgEl.appendChild(hatchLayer);
    return new XMLSerializer().serializeToString(svgEl);
  } catch (e) {
    console.warn('Black-and-white conversion failed:', e);
    return svgString;
  } finally {
    holder.remove();
  }
};

/** Legend swatch of pattern i, drawn directly with PDFKit (rectangle clip only) */
PedigreeExport._bwDrawSwatch = function (doc, i, x, y, size) {
  var kind = bwKind(i);
  doc.save();
  if (kind === 'solid' || kind === 'grey') {
    doc.rect(x, y, size, size).fill(kind === 'solid' ? '#000000' : BW_GREY);
  } else {
    doc.rect(x, y, size, size).fill('#FFFFFF');
    doc.rect(x, y, size, size).clip();
    var geo = PedigreeExport._bwGeometry(i, [[x, y], [x + size, y], [x + size, y + size], [x, y + size]], 2.6);
    geo.segments.forEach(function (sg) {
      doc.moveTo(sg[0], sg[1]).lineTo(sg[2], sg[3]);
    });
    if (geo.segments.length) doc.lineWidth(0.6).stroke('#000000');
    geo.dots.forEach(function (d) { doc.circle(d[0], d[1], 0.55).fill('#000000'); });
  }
  doc.restore();
  doc.save();
  doc.rect(x, y, size, size).lineWidth(0.6).stroke('#000000');
  doc.restore();
};

/**
 * The legends shown on screen (conditions, genes, phenotypes...), as
 * [{ heading, items: [{ colour, name, cases }] }], in screen order.
 */
PedigreeExport._readLegend = function () {
  let legend = [];
  let container = document.getElementById('legend-container');
  let rgbRegex = /^rgb\(([0-9]+),\s*([0-9]+),\s*([0-9]+)\)$/;

  if (container) {
    for (let c of container.childNodes) {
      if (c.tagName !== 'DIV') continue;
      if (c.style && c.style.display === 'none') continue;
      if (c.getAttribute('data-opx-export') === 'omit') continue; // e.g. phenotypes: no colour on the chart

      let isGenes = c.getAttribute('data-legend-kind') === 'genes' ||
        (c.classList && c.classList.contains('gene-legend-box'));
      let h2Array = c.getElementsByTagName('H2');
      let legendSection = {
        heading: '',
        italic: isGenes,
        items: []
      };

      if (h2Array && h2Array.length > 0 && h2Array[0].textContent) {
        legendSection.heading = h2Array[0].textContent.trim();
      }

      for (let li of c.getElementsByTagName('li')) {
        if (li.style && li.style.display === 'none') continue;
        let colour = '#CCCCCC';
        let colourArray = li.getElementsByClassName('disorder-color');
        if (colourArray && colourArray.length > 0 && colourArray[0].style) {
          let bg = colourArray[0].style.backgroundColor || '';
          if (bg.startsWith('#')) {
            colour = bg;
          } else if (bg.startsWith('rgb(')) {
            let colourSplit = rgbRegex.exec(bg);
            if (colourSplit != null) {
              colour = '#' + parseInt(colourSplit[1]).toString(16).padStart(2, '0') +
                parseInt(colourSplit[2]).toString(16).padStart(2, '0') +
                parseInt(colourSplit[3]).toString(16).padStart(2, '0');
            }
          }
        }

        let name = '';
        let nameArray = li.getElementsByClassName('disorder-name');
        if (nameArray && nameArray.length > 0 && nameArray[0].textContent) {
          name = nameArray[0].textContent.trim();
        }

        let cases = '';
        let casesArray = li.getElementsByClassName('disorder-cases');
        if (casesArray && casesArray.length > 0 && casesArray[0].textContent) {
          cases = casesArray[0].textContent.replace(/\u00A0/g, ' ').trim();
        }

        legendSection.items.push({ colour: colour || '#CCCCCC', name: name, cases: cases });
      }

      if (legendSection.items.length > 0 || legendSection.heading) {
        legend.push(legendSection);
      }
    }
  }
  return legend;
};

/** Legend colours in order: colour i is drawn with black-and-white pattern i */
var legendColoursOf = function (legend) {
  var colours = [];
  legend.forEach(function (cat) { cat.items.forEach(function (item) { colours.push(item.colour); }); });
  return colours;
};

/** Pattern index of each legend item (a colour used twice keeps its first pattern, as in the drawing) */
var legendPatternIndex = function (colours) {
  var first = {};
  return colours.map(function (c, i) {
    var hex = toHex(c);
    if (!first.hasOwnProperty(hex)) first[hex] = i;
    return first[hex];
  });
};

/**
 * Draws the legend inside the SVG, next to the pedigree (left or right, aligned to the top or
 * the bottom), and enlarges the drawing area to fit it.
 * @param {String} svgString
 * @param {Array} legend as returned by _readLegend()
 * @param {String} position 'TopRight' | 'BottomRight' | 'TopLeft' | 'BottomLeft'
 * @param {Boolean} blackAndWhite swatches drawn with the black-and-white patterns
 */
PedigreeExport._addSvgLegend = function (svgString, legend, position, blackAndWhite) {
  if (!legend || !legend.length) return svgString;
  var dom = new DOMParser().parseFromString(svgString, 'image/svg+xml');
  if (dom.getElementsByTagName('parsererror').length) return svgString;
  var svgEl = dom.documentElement;
  var ns = 'http://www.w3.org/2000/svg';
  var vb = (svgEl.getAttribute('viewBox') || '').split(/[\s,]+/).map(parseFloat);
  if (vb.length !== 4 || vb.some(isNaN)) vb = [0, 0, parseFloat(svgEl.getAttribute('width')) || 1200, parseFloat(svgEl.getAttribute('height')) || 900];

  // sizes in drawing units (a person symbol is about 80 wide)
  var FONT = 'Arial, Helvetica, sans-serif';
  // same text size as the person labels (20)
  var HEAD = 24, TEXT = 20, SWATCH = 20, ROW = 31, GAP = 12, PAD = 40;
  var measure = document.createElement('canvas').getContext('2d');
  var width = function (text, size, bold, italic) {
    measure.font = (italic ? 'italic ' : '') + (bold ? 'bold ' : '') + size + 'px Arial';
    return measure.measureText(text).width;
  };
  var label = function (item) { return (item.name || '') + (item.cases ? ' (' + item.cases + ')' : ''); };
  var itemWidth = function (item, italicName) {
    if (!italicName) return width(label(item), TEXT, false, false);
    return width(item.name || '', TEXT, false, true) + (item.cases ? width(' (' + item.cases + ')', TEXT, false, false) : 0);
  };

  var legendW = 0, legendH = 0;
  legend.forEach(function (cat, c) {
    if (cat.heading) {
      legendW = Math.max(legendW, width(cat.heading, HEAD, true, false));
      legendH += ROW + 4;
    }
    cat.items.forEach(function (item) {
      legendW = Math.max(legendW, SWATCH + 10 + itemWidth(item, !!cat.italic));
      legendH += ROW;
    });
    if (c < legend.length - 1) legendH += GAP;
  });

  var right = position !== 'TopLeft' && position !== 'BottomLeft';
  var bottom = position === 'BottomLeft' || position === 'BottomRight';
  var lx = right ? vb[0] + vb[2] + PAD : vb[0] - PAD - legendW;
  var ly = bottom ? vb[1] + vb[3] - legendH : vb[1];

  var colours = legendColoursOf(legend);
  var patternOf = legendPatternIndex(colours);
  var group = dom.createElementNS(ns, 'g');
  group.setAttribute('data-opx-legend', '1');
  var y = ly, k = 0;
  var add = function (tag, attrs, text) {
    var el = dom.createElementNS(ns, tag);
    Object.keys(attrs).forEach(function (a) { el.setAttribute(a, attrs[a]); });
    if (text !== undefined) el.textContent = text;
    group.appendChild(el);
    return el;
  };
  legend.forEach(function (cat, c) {
    if (cat.heading) {
      add('text', { x: lx, y: (y + HEAD).toFixed(1), 'font-family': FONT, 'font-size': HEAD, 'font-weight': 'bold', fill: blackAndWhite ? '#000000' : '#1F2937' }, cat.heading);
      y += ROW + 4;
    }
    cat.items.forEach(function (item) {
      var sx = lx, sy = y + (ROW - SWATCH) / 2 - 2;
      if (blackAndWhite) {
        var i = patternOf[k], kind = bwKind(i);
        add('rect', { x: sx, y: sy.toFixed(1), width: SWATCH, height: SWATCH, fill: kind === 'solid' ? '#000000' : (kind === 'grey' ? BW_GREY : '#FFFFFF') });
        if (kind !== 'solid' && kind !== 'grey') {
          var geo = PedigreeExport._bwGeometry(i, [[sx, sy], [sx + SWATCH, sy], [sx + SWATCH, sy + SWATCH], [sx, sy + SWATCH]], 4.5);
          geo.segments.forEach(function (sg) {
            add('line', { x1: sg[0].toFixed(2), y1: sg[1].toFixed(2), x2: sg[2].toFixed(2), y2: sg[3].toFixed(2), stroke: '#000000', 'stroke-width': 1.1 });
          });
          geo.dots.forEach(function (d) {
            add('circle', { cx: d[0].toFixed(2), cy: d[1].toFixed(2), r: 1.2, fill: '#000000' });
          });
        }
        add('rect', { x: sx, y: sy.toFixed(1), width: SWATCH, height: SWATCH, fill: 'none', stroke: '#000000', 'stroke-width': 1.2 });
      } else {
        add('rect', { x: sx, y: sy.toFixed(1), width: SWATCH, height: SWATCH, rx: 3, fill: toHex(item.colour) || '#CCCCCC', stroke: 'rgba(0,0,0,0.25)', 'stroke-width': 1 });
      }
      var textAttrs = { x: sx + SWATCH + 10, y: (y + ROW / 2 + TEXT * 0.35).toFixed(1), 'font-family': FONT, 'font-size': TEXT, fill: blackAndWhite ? '#000000' : '#374151' };
      if (cat.italic) {
        var textEl = add('text', textAttrs);
        var geneSpan = dom.createElementNS(ns, 'tspan');
        geneSpan.setAttribute('font-style', 'italic');
        geneSpan.textContent = item.name || '';
        textEl.appendChild(geneSpan);
        if (item.cases) {
          textEl.appendChild(dom.createTextNode(' (' + item.cases + ')'));
        }
      } else {
        add('text', textAttrs, label(item));
      }
      y += ROW;
      k++;
    });
    if (c < legend.length - 1) y += GAP;
  });
  svgEl.appendChild(group);

  // enlarge the drawing area to the pedigree plus the legend, with a small margin
  var minX = Math.min(vb[0], lx) - 10, minY = Math.min(vb[1], ly) - 10;
  var maxX = Math.max(vb[0] + vb[2], lx + legendW) + 10, maxY = Math.max(vb[1] + vb[3], ly + legendH) + 10;
  svgEl.setAttribute('viewBox', [minX, minY, maxX - minX, maxY - minY].map(function (n) { return n.toFixed(1); }).join(' '));
  svgEl.setAttribute('width', (maxX - minX).toFixed(1));
  svgEl.setAttribute('height', (maxY - minY).toFixed(1));
  return new XMLSerializer().serializeToString(dom);
};

/**
 * SVG file for download: the drawing, optionally in black and white and with the legend.
 * @param {Object} options { includeLegend, legendPos, blackAndWhite }
 */
PedigreeExport.exportAsSVGFile = function (pedigree, privacySetting = 'all', options = {}) {
  var svg = PedigreeExport.exportAsSVG(pedigree, privacySetting);
  var legend = PedigreeExport._readLegend();
  if (options.blackAndWhite) {
    svg = PedigreeExport._applyBlackAndWhite(svg, legendColoursOf(legend));
  }
  if (options.includeLegend) {
    svg = PedigreeExport._addSvgLegend(svg, legend, options.legendPos || 'TopRight', !!options.blackAndWhite);
  }
  return svg;
};

// ===============================================================================================
// PNG export: the SVG export drawn on a canvas at print resolution, with the DPI written in the
// file (pHYs chunk) so word processors and print layouts place it at the right physical size.

var CRC_TABLE = null;
var crc32 = function (bytes) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      CRC_TABLE[n] = c >>> 0;
    }
  }
  var crc = 0xFFFFFFFF;
  for (var i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
};

/** PNG bytes with a pHYs chunk (pixels per metre) inserted right after IHDR */
var withDpi = function (bytes, dpi) {
  var ppm = Math.round(dpi / 0.0254);
  var chunk = new Uint8Array(4 + 4 + 9 + 4);
  var view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  view.setUint32(8, ppm);
  view.setUint32(12, ppm);
  chunk[16] = 1; // unit: metre
  view.setUint32(17, crc32(chunk.subarray(4, 17)));
  var ihdrEnd = 8 + 4 + 4 + 13 + 4; // signature + IHDR (length, type, data, crc)
  var out = new Uint8Array(bytes.length + chunk.length);
  out.set(bytes.subarray(0, ihdrEnd), 0);
  out.set(chunk, ihdrEnd);
  out.set(bytes.subarray(ihdrEnd), ihdrEnd + chunk.length);
  return out;
};

/**
 * PNG image of the pedigree.
 * @param {Object} options
 *   dpi            print resolution (default 300); drawing units are CSS pixels at 96 per inch
 *   transparent    no white background (default true)
 *   includeLegend, legendPos, blackAndWhite   as for the SVG file
 *   maxDimension   largest width or height in pixels (browsers cannot draw huge canvases);
 *                  a bigger pedigree is drawn smaller but keeps the DPI, so it prints smaller
 * @return {Promise<Object>} { blob, width, height, dpi, reduced }
 */
PedigreeExport.exportAsPNG = function (pedigree, privacySetting = 'all', options = {}) {
  var dpi = options.dpi || 300;
  var svg = PedigreeExport.exportAsSVGFile(pedigree, privacySetting, options);
  var root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  var w = parseFloat(root.getAttribute('width')) || 1200;
  var h = parseFloat(root.getAttribute('height')) || 900;
  var scale = dpi / 96;
  var maxDim = options.maxDimension || 16000;
  var maxArea = 120e6;
  var reduced = false;
  if (w * scale > maxDim || h * scale > maxDim) {
    scale = Math.min(maxDim / w, maxDim / h);
    reduced = true;
  }
  if (w * h * scale * scale > maxArea) {
    scale = Math.sqrt(maxArea / (w * h));
    reduced = true;
  }
  var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));

  return new Promise(function (resolve, reject) {
    var url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    var img = new Image();
    img.onload = function () {
      try {
        var canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        var ctx = canvas.getContext('2d');
        if (options.transparent === false) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, cw, ch);
        }
        ctx.drawImage(img, 0, 0, cw, ch);
        URL.revokeObjectURL(url);
        canvas.toBlob(function (blob) {
          if (!blob) return reject(new Error(ui('exportDialog.tooLarge')));
          blob.arrayBuffer().then(function (buf) {
            var bytes = withDpi(new Uint8Array(buf), dpi);
            resolve({ blob: new Blob([bytes], { type: 'image/png' }), width: cw, height: ch, dpi: dpi, reduced: reduced });
          }, reject);
        }, 'image/png');
      } catch (e) {
        URL.revokeObjectURL(url);
        reject(e);
      }
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      reject(new Error(ui('exportDialog.conversionFailed')));
    };
    img.src = url;
  });
};

/**
 * Copies the pedigree to the clipboard as a PNG image. Must be called from a click (the
 * browser requires a user action); the image is produced while the clipboard waits for it.
 * @return {Promise}
 */
PedigreeExport.copyAsPNG = function (pedigree, privacySetting = 'all', options = {}) {
  if (!(navigator.clipboard && navigator.clipboard.write && typeof window.ClipboardItem === 'function')) {
    return Promise.reject(new Error(ui('exportDialog.copyUnsupported')));
  }
  var png = PedigreeExport.exportAsPNG(pedigree, privacySetting, options);
  var item = new window.ClipboardItem({ 'image/png': png.then(function (r) { return r.blob; }) });
  return navigator.clipboard.write([item]).then(function () { return png; });
};

registerPdfStandardFonts(registerStdFonts);
const pdfSymbolLabel = presetLabels('pdfSymbol');

PedigreeExport.exportAsPDF = function (pedigree, privacySetting = 'all', pageSize = 'A4', layout = 'landscape', legendPos = 'TopRight', embedXML = false, showNumbers = false, includeHeader = true, blackAndWhite = false, includeSymbolLegend = false, fileName = 'OPX.pdf') {
  var pedigreeImage = PedigreeExport.exportAsSVG(pedigree, privacySetting);
  pedigreeImage = PedigreeExport._processPdfSvg(pedigreeImage, showNumbers);

  let legend = PedigreeExport._readLegend();
  let itemCount = legend.reduce(function (n, cat) { return n + cat.items.length; }, 0);

  // black and white: colour i of the legend -> fill pattern i, other colours -> grey
  let legendColours = legendColoursOf(legend);
  if (blackAndWhite) {
    pedigreeImage = PedigreeExport._applyBlackAndWhite(pedigreeImage, legendColours);
  }

  // pedigree data (at the chosen privacy level), attached as a standard embedded file below
  let embeddedXml = (embedXML && typeof PedigreeExport.exportAsInvitae === 'function')
    ? PedigreeExport.exportAsInvitae(pedigree, privacySetting) : null;

  let compress = false;
  // Margins 0 prevents PDFKit from adding accidental extra pages when elements are near margins
  let doc = new PDFDocument({ compress: compress, size: pageSize, layout: layout, margins: { top: 0, bottom: 0, left: 0, right: 0 } });

  // The current PDFKit browser build emits Uint8Array chunks. Use its
  // supported collector instead of the legacy Buffer-only blob stream.
  toBlob(doc).then(function (blob) {
    if (embeddedXml !== null) {
      // legacy copy as a trailing comment, read by earlier versions of the editor
      let finalBlob = new Blob([blob, '\n% PedigreeXML: ', toBase64Utf8(embeddedXml)], { type: 'application/pdf' });
      saveAs(finalBlob, fileName);
    } else {
      saveAs(blob, fileName);
    }
  }).catch(function (err) {
    console.error('Could not create the PDF:', err);
    alertLocalized(ui('exportDialog.pdfFailed'));
  });

  let headingCount = legend.length;

  // calculate max width for legend text
  let maxWidth = 0;
  doc.save();
  for (let cat of legend) {
    doc.font('Helvetica').fontSize(14);
    const hw = cat.heading ? doc.widthOfString(cat.heading) : 0;
    if (hw > maxWidth) maxWidth = hw;
    for (let item of cat.items) {
      let w = 0;
      if (cat.italic) {
        doc.font('Helvetica-Oblique').fontSize(10);
        w = doc.widthOfString(item.name || '');
        if (item.cases) {
          doc.font('Helvetica').fontSize(10);
          w += doc.widthOfString(' (' + item.cases + ')');
        }
      } else {
        doc.font('Helvetica').fontSize(10);
        const textStr = (item.name || '') + (item.cases ? ' (' + item.cases + ')' : '');
        w = doc.widthOfString(textStr);
      }
      if (w > maxWidth) maxWidth = w;
    }
  }
  doc.restore();

  // Header (title; family · date · author) and footer notes from the pedigree information
  let info = (includeHeader && typeof editor !== 'undefined' && editor && editor.getPedigreeInfo) ? editor.getPedigreeInfo().get() : null;
  if (info && privacySetting !== 'all') {
    info.family = ''; // names are left out of this export
  }
  let headerTitle = info ? info.title : '';
  let headerSub = '';
  if (info) {
    let parts = [];
    if (info.family) parts.push(ui('pdf.family') + ': ' + info.family);
    if (info.date) parts.push(ui('pdf.date') + ': ' + formatInfoDate(info.date, getLanguage()));
    if (info.author) parts.push(ui('pdf.author') + ': ' + info.author);
    headerSub = parts.join('    ');
  }
  let footerNotes = info ? info.notes : '';

  // Page layout (points). Everything stays inside the margins; the footer band at the bottom
  // (notes, separator line, edit notice and date) is never covered by the pedigree.
  //   margin | header | legend (top) | pedigree | gap | legend (bottom) | notes | line | footer text | margin
  let W = doc.page.width;
  let H = doc.page.height;
  let pageMargin = 28;            // ~1 cm
  let contentWidth = W - pageMargin * 2;
  let gap = 12;                   // space between the pedigree and what is around it
  let footerTextSize = 7;
  let footerTextY = H - pageMargin - footerTextSize;
  let footerLineY = footerTextY - 6;

  let headerHeight = 0;
  if (headerTitle || headerSub) {
    headerHeight = (headerTitle ? 19 : 0) + (headerSub ? 13 : 0);
  }
  let notesHeight = 0;
  if (footerNotes) {
    doc.save();
    doc.font('Helvetica').fontSize(8);
    notesHeight = Math.min(doc.heightOfString(footerNotes, { width: contentWidth }), 48);
    doc.restore();
  }
  let notesY = footerLineY - 6 - notesHeight;

  let symbolLegendLayout = null;
  let symbolLegendHeight = 0;
  if (includeSymbolLegend) {
    let symbolItems = collectUsedPedigreeSymbols(pedigree, {
      colorByDisorder: PedigreeEditorParameters.attributes.colorByDisorder !== false,
      isHidden: function (id) {
        return !!(typeof editor !== 'undefined' && editor && editor.getGraph &&
          editor.getGraph().isHiddenBranch && editor.getGraph().isHiddenBranch(id));
      }
    });
    if (symbolItems.length > 0) {
      symbolLegendLayout = measureSymbolLegend(doc, symbolItems, contentWidth, pdfSymbolLabel);
      symbolLegendHeight = symbolLegendLayout.height;
    }
  }
  let symbolLegendY = (footerNotes ? (notesY - 6) : (footerLineY - 6)) - symbolLegendHeight;

  let topReserved = pageMargin + (headerHeight ? headerHeight + gap : 0);
  let bottomReserved = (H - footerLineY) + (notesHeight ? notesHeight + 6 : 0) +
    (symbolLegendHeight ? symbolLegendHeight + 6 : 0) + gap;

  let lineOffset = 14;
  let catOffset = 2;
  let legendHeight = legend.length ? (lineOffset * (headingCount + itemCount)) + (headingCount * catOffset) : 0;
  let legendAtTop = (legendPos !== 'BottomLeft' && legendPos !== 'BottomRight');
  let xOffset = (legendPos === 'TopLeft' || legendPos === 'BottomLeft') ? pageMargin : W - pageMargin - ((blackAndWhite ? 13 : 10) + maxWidth);
  let yOffset = legendAtTop ? topReserved : H - bottomReserved - legendHeight;
  let legendBand = legendHeight ? legendHeight + gap : 0;
  let pedigreeXOffset = pageMargin;
  let pedigreeYOffset = legendAtTop ? topReserved + legendBand : topReserved;
  let pedigreeWidth = contentWidth;
  let pedigreeHeight = Math.max(H - topReserved - bottomReserved - legendBand, 60);

  // 1. Draw Pedigree SVG first
  let options = {
    warningCallback: (str) => console.warn('SVGtoPDF warning:', str),
    useCSS: false,
    assumePt: false,
    preserveAspectRatio: 'xMidYMid meet',
    height: pedigreeHeight,
    width: pedigreeWidth
  };

  try {
    SVGtoPDF(doc, pedigreeImage, pedigreeXOffset, pedigreeYOffset, options);
  } catch (err) {
    console.error('Error drawing SVG into PDF:', err);
  }

  // 2. Draw Legend
  let swatchIndex = 0;
  for (let cat of legend) {
    doc.save();
    doc.font('Helvetica').fontSize(14);
    if (cat.heading) {
      doc.text(cat.heading, xOffset, yOffset, { lineBreak: false });
      yOffset += lineOffset;
    }
    for (let item of cat.items) {
      doc.save();
      if (blackAndWhite) {
        PedigreeExport._bwDrawSwatch(doc, swatchIndex, xOffset - 0.5, yOffset - 0.5, 9);
      } else {
        doc.rect(xOffset, yOffset, 8, 8).fill(item.colour || '#CCCCCC', 1);
      }
      doc.restore();
      swatchIndex++;
      const itemTextX = xOffset + (blackAndWhite ? 13 : 10);
      if (cat.italic) {
        const geneStr = item.name || '';
        doc.font('Helvetica-Oblique').fontSize(10);
        doc.text(geneStr, itemTextX, yOffset, { lineBreak: false });
        if (item.cases) {
          const geneW = doc.widthOfString(geneStr);
          doc.font('Helvetica').fontSize(10);
          doc.text(' (' + item.cases + ')', itemTextX + geneW, yOffset, { lineBreak: false });
        }
      } else {
        doc.font('Helvetica').fontSize(10);
        const textStr = (item.name || '') + (item.cases ? ' (' + item.cases + ')' : '');
        doc.text(textStr, itemTextX, yOffset, { lineBreak: false });
      }
      yOffset += lineOffset;
    }
    yOffset += catOffset;
    doc.restore();
  }

  // 3. Header
  if (headerTitle || headerSub) {
    let y = pageMargin;
    doc.save();
    if (headerTitle) {
      doc.font('Helvetica-Bold').fontSize(15).fillColor('#111111');
      doc.text(headerTitle, pageMargin, y, { width: contentWidth, align: 'center', lineBreak: false, ellipsis: true });
      y += 19;
    }
    if (headerSub) {
      doc.font('Helvetica').fontSize(9).fillColor('#444444');
      doc.text(headerSub, pageMargin, y, { width: contentWidth, align: 'center', lineBreak: false, ellipsis: true });
    }
    doc.restore();
  }

  // 4. Contextual symbol legend (when enabled) + footer notes, separator line, edit notice & timestamp
  if (symbolLegendLayout) {
    drawSymbolLegend(doc, symbolLegendLayout, pageMargin, symbolLegendY, contentWidth, { blackAndWhite: blackAndWhite });
  }
  if (footerNotes) {
    doc.save();
    doc.font('Helvetica').fontSize(8).fillColor('#333333');
    doc.text(footerNotes, pageMargin, notesY, { width: contentWidth, height: notesHeight + 2, ellipsis: true });
    doc.restore();
  }
  doc.save();
  doc.moveTo(pageMargin, footerLineY).lineTo(W - pageMargin, footerLineY).lineWidth(0.5).strokeColor('#BBBBBB').stroke();
  doc.restore();
  {
    let now = new Date();
    let pad = (n) => String(n).padStart(2, '0');
    let stamp = ui('pdf.updated') + now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) +
      ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes());
    doc.save();
    doc.font('Helvetica').fontSize(footerTextSize).fillColor('#666666');
    if (embedXML) {
      doc.text(ui('pdf.edit'), pageMargin, footerTextY, { width: contentWidth, align: 'left', lineBreak: false });
    }
    doc.text(stamp, pageMargin, footerTextY, { width: contentWidth, align: 'right', lineBreak: false });
    doc.restore();
  }

  if (embeddedXml !== null && typeof doc.file === 'function') {
    try {
      doc.file('data:application/xml;base64,' + toBase64Utf8(embeddedXml), {
        name: PEDIGREE_FILE_NAME,
        type: 'application/xml',
        description: 'OPX pedigree data (re-open the PDF in OPX to edit)',
        creationDate: new Date(),
        modifiedDate: new Date()
      });
    } catch (e) {
      console.warn('Could not attach the pedigree XML to the PDF:', e);
    }
  }

  doc.end();
  return doc;
};


// ===============================================================================================

// TODO: convert internal properties to match public names and rename this to "supportedProperties"
PedigreeExport.internalToJSONPropertyMapping = {
  'proband': 'proband',
  'name': 'name',
  'fName': 'firstName',
  'lName': 'lastName',
  'comments': 'comments',
  'twinGroup': 'twinGroup',
  'monozygotic': 'monozygotic',
  'isAdopted': 'adoptedIn',
  'adoptedOut': 'adoptedOut',
  'evaluated': 'evaluated',
  'dob': 'birthDate',
  'dod': 'deathDate',
  'gestationAge': 'gestationAge',
  'lifeStatus': 'lifeStatus',
  'disorders': 'disorders',
  'ethnicities': 'ethnicities',
  'carrierStatus': 'carrierStatus',
  'externalID': 'externalId',
  'gender': 'sex',
  'numPersons': 'numPersons',
  'hpoTerms': 'hpoTerms',
  'hpoAbsent': 'hpoAbsent',
  'candidateGenes': 'candidateGenes',
  'lostContact': 'lostContact',
  'dobApprox': 'birthDateApprox',
  'ageInput': 'ageInput',
  'childlessStatus': 'childlessStatus'
};

/*
 * Converts property name from external JSON format to internal - also helps to
 * support aliases for some terms and weed out unsupported terms.
 */
PedigreeExport.convertProperty = function (internalPropertyName, value) {

  if (!PedigreeExport.internalToJSONPropertyMapping.hasOwnProperty(internalPropertyName)) {
    return null;
  }

  var externalPropertyName = PedigreeExport.internalToJSONPropertyMapping[internalPropertyName];

  if (externalPropertyName == 'sex') {
    if (value == 'M') {
      value = 'male';
    } else if (value == 'F') {
      value = 'female';
    } else {
      value = 'unknown';
    }
  }

  return { 'propertyName': externalPropertyName, 'value': value };
};

PedigreeExport.createNewIDs = function (pedigree, idGenerationPreference, maxLength) {
  var idToNewId = {};
  var usedIDs = {};

  var nextUnusedID = 1;

  for (var i = 0; i <= pedigree.GG.getMaxRealVertexId(); i++) {
    if (!pedigree.GG.isPerson(i)) {
      continue;
    }

    var id = nextUnusedID++;
    if (idGenerationPreference == 'external' && pedigree.GG.properties[i].hasOwnProperty('externalID')) {
      nextUnusedID--;
      id = pedigree.GG.properties[i]['externalID'].replace(/\s/g, '_');
    } else if (idGenerationPreference == 'name' && (pedigree.GG.properties[i].hasOwnProperty('name') || pedigree.GG.properties[i].hasOwnProperty('fName'))) {
      nextUnusedID--;
      var nameVal = pedigree.GG.properties[i]['name'] || pedigree.GG.properties[i]['fName'];
      id = nameVal.replace(/\s/g, '_');
    }
    if (maxLength && id.length > maxLength) {
      id = id.substring(0, maxLength);
    }
    while (usedIDs.hasOwnProperty(id)) {
      if (!maxLength || id.length < maxLength) {
        id = '_' + id;
      } else {
        id = nextUnusedID++;
      }
    }

    idToNewId[i] = id;
    usedIDs[id] = true;
  }

  return idToNewId;
};

export default PedigreeExport;
