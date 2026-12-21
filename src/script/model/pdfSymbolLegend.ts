/**
 * Dynamic (contextual) pedigree symbol legend for PDF export.
 * Inspects a pedigree graph and returns only the symbols actually present among visible
 * individuals and relationships, then measures and draws crisp vector mini-symbols in PDFKit.
 */

import type { PersonId } from 'pedigree/model/types';

var SYMBOL_CATALOG = [
  { id: 'male',             label: 'Male' },
  { id: 'female',           label: 'Female' },
  { id: 'unknown_sex',      label: 'Sex unknown' },
  { id: 'affected',         label: 'Affected' },
  { id: 'carrier',          label: 'Carrier' },
  { id: 'presymptomatic',   label: 'Pre-symptomatic' },
  { id: 'deceased',         label: 'Deceased' },
  { id: 'proband',          label: 'Proband' },
  { id: 'consultand',       label: 'Consultand' },
  { id: 'pregnancy',        label: 'Pregnancy' },
  { id: 'miscarriage',      label: 'Miscarriage' },
  { id: 'termination',      label: 'Termination of pregnancy' },
  { id: 'stillbirth',       label: 'Stillbirth (SB)' },
  { id: 'multiple_persons', label: 'Multiple individuals' },
  { id: 'evaluated',        label: 'Documented evaluation' },
  { id: 'consanguinity',    label: 'Consanguinity' },
  { id: 'separated',        label: 'Separated / divorced' },
  { id: 'lost_contact',     label: 'Lost contact' },
  { id: 'mz_twins',         label: 'Monozygotic twins' },
  { id: 'dz_twins',         label: 'Dizygotic twins' },
  { id: 'unknown_twins',    label: 'Twins (unknown zygosity)' },
  { id: 'adopted_in',       label: 'Adopted in' },
  { id: 'adopted_out',      label: 'Placed for adoption' },
  { id: 'childless',        label: 'No children by choice' },
  { id: 'infertile',        label: 'Infertility' },
  { id: 'donor',            label: 'Gamete donor (D)' },
  { id: 'surrogate',        label: 'Gestational carrier (S)' },
  { id: 'unknown_fhx',      label: 'Unknown family history' },
  { id: 'sex_at_birth',     label: 'Sex assigned at birth' }
] as const;

export type PdfSymbolId = typeof SYMBOL_CATALOG[number]['id'];

export interface PdfSymbol {
  id: PdfSymbolId;
  label: string;
  codeSample?: string;
  codesText?: string;
}

// Keep the PDF exporter independent from the graph implementation and PDFKit internals.
interface LegendNodeProperties {
  isVirtualParent?: boolean;
  isVirtualDummyChild?: boolean;
  isPlaceholder?: boolean;
  probandFlag?: boolean;
  proband?: boolean;
  lifeStatus?: string;
  gender?: string;
  disorders?: readonly string[];
  carrierStatus?: string;
  consultand?: boolean;
  evaluated?: boolean;
  numPersons?: string | number;
  isAdopted?: boolean;
  adoptedOut?: boolean;
  twinGroup?: string | number | null;
  monozygotic?: boolean;
  zygosityUnknown?: boolean;
  childlessStatus?: string;
  lostContact?: boolean;
  artRole?: string;
  historyUnknown?: boolean;
  sexAtBirth?: string;
  artLink?: boolean;
  consangr?: string;
  broken?: boolean;
}

interface LegendGraph {
  getMaxRealVertexId(): number;
  isPerson(id: PersonId): boolean;
  isRelationship(id: number): boolean;
  properties: Readonly<Partial<Record<number, LegendNodeProperties>>>;
  getInEdges?(id: number): readonly number[];
  getParents?(id: number): readonly PersonId[];
  upTheChainUntilNonVirtual?(id: number): PersonId;
}

interface LegendPedigree {
  GG: LegendGraph;
  hidden?: Readonly<Partial<Record<number, unknown>>>;
  consangr?: Readonly<Partial<Record<number, unknown>>>;
}

interface LegendOptions {
  colorByDisorder?: boolean;
  isHidden?(id: number): boolean;
}

type Translator = (text: string) => string;

interface PdfMeasurement {
  save(): this;
  restore(): this;
  font(name: string): this;
  fontSize(size: number): this;
  widthOfString(text: string): number;
}

type Point = [x: number, y: number];
interface PdfDrawing extends PdfMeasurement {
  rect(x: number, y: number, width: number, height: number): this;
  roundedRect(x: number, y: number, width: number, height: number, radius: number): this;
  circle(x: number, y: number, radius: number): this;
  polygon(...points: Point[]): this;
  lineWidth(width: number): this;
  stroke(color?: string): this;
  strokeColor(color: string): this;
  fill(color: string): this;
  fillColor(color: string): this;
  fillAndStroke(fill: string, stroke: string): this;
  moveTo(x: number, y: number): this;
  lineTo(x: number, y: number): this;
  clip(): this;
  dash(length: number, options: { space: number }): this;
  undash(): this;
  text(text: string, x: number, y: number, options: {
    width?: number; align?: 'center'; lineBreak?: boolean;
  }): this;
}

interface LegendCell {
  id: PdfSymbolId;
  codeSample?: string;
  text: string;
  x: number;
  iconWidth: number;
  iconTextGap: number;
  width: number;
}
interface MeasuredLegend {
  height: number;
  rows: LegendCell[][];
  titleText: string;
  padX: number;
  padY: number;
  rowHeight: number;
  rowGap: number;
}
type LegendLayout = MeasuredLegend | { height: 0; rows: []; titleText: '' };

function hasLegendRows(layout: LegendLayout | null | undefined): layout is MeasuredLegend {
  return !!(layout && layout.rows && layout.rows.length);
}

/**
 * Collects the ordered list of pedigree symbols actually used in `pedigree` (excluding hidden
 * branches and internal virtual placeholder nodes).
 *
 * @param {Object} pedigree PositionedGraph (`DG`), containing `GG` and optional `consangr`
 * @param {Object} [options] `{ colorByDisorder: Boolean, isHidden: Function(id) -> Boolean }`
 * @return {Array<Object>} `[{ id, label, codeSample? }]`
 */
function collectUsedPedigreeSymbols(pedigree: LegendPedigree | null | undefined, options?: LegendOptions | null): PdfSymbol[] {
  options = options || {};
  const GG = pedigree && pedigree.GG;
  if (!pedigree || !GG || typeof GG.getMaxRealVertexId !== 'function') return [];

  var isHidden = typeof options.isHidden === 'function'
    ? options.isHidden
    : function (id: number) { return !!(pedigree.hidden && pedigree.hidden[id]); };

  var isRealVisiblePerson = function (id: PersonId) {
    if (!GG.isPerson(id) || isHidden(id)) return false;
    var p = GG.properties[id] || {};
    return !p.isVirtualParent && !p.isVirtualDummyChild && !p.isPlaceholder;
  };

  var maxId = GG.getMaxRealVertexId();

  // Determine which person is the proband (explicit flag wins, otherwise node 0 unless cleared)
  var probandId = null;
  for (var v = 0; v <= maxId; v++) {
    if (!GG.isPerson(v)) continue;
    var vp = GG.properties[v] || {};
    if (vp.probandFlag === true || vp.proband === true) {
      probandId = v;
      break;
    }
  }
  if (probandId === null && GG.isPerson(0) && (GG.properties[0] || {}).probandFlag !== false) {
    probandId = 0;
  }

  var used: Partial<Record<PdfSymbolId, true>> = {};
  var sabCodes: string[] = [];
  var twinCounts: Record<string, number> = {};

  // First count visible co-twins per (parentHub, twinGroup) so single visible twins don't trigger twin symbols
  for (var tId = 0; tId <= maxId; tId++) {
    if (!isRealVisiblePerson(tId)) continue;
    var tp = GG.properties[tId] || {};
    if (tp.twinGroup === undefined || tp.twinGroup === null) continue;
    var hubEdges = GG.getInEdges ? GG.getInEdges(tId) : [];
    var hubKey = (hubEdges.length ? hubEdges[0] : 'p') + ':' + tp.twinGroup;
    twinCounts[hubKey] = (twinCounts[hubKey] || 0) + 1;
  }

  // Scan visible real persons
  for (var id = 0; id <= maxId; id++) {
    if (!isRealVisiblePerson(id)) continue;
    var p = GG.properties[id] || {};
    var life = p.lifeStatus || 'alive';
    var isTriangle = (life === 'miscarriage' || life === 'aborted');

    if (!isTriangle) {
      if (p.gender === 'M') used.male = true;
      else if (p.gender === 'F') used.female = true;
      else used.unknown_sex = true;
    }

    var colorByDisorder = options.colorByDisorder !== false;
    var hasDisorders = Array.isArray(p.disorders) && p.disorders.length > 0;
    if (p.carrierStatus === 'affected' || (!p.carrierStatus && hasDisorders && colorByDisorder)) {
      used.affected = true;
    } else if (p.carrierStatus === 'carrier') {
      used.carrier = true;
    } else if (p.carrierStatus === 'presymptomatic') {
      used.presymptomatic = true;
    }

    if (life === 'deceased') used.deceased = true;
    else if (life === 'unborn') used.pregnancy = true;
    else if (life === 'miscarriage') used.miscarriage = true;
    else if (life === 'aborted') used.termination = true;
    else if (life === 'stillborn') used.stillbirth = true;

    if (id === probandId) used.proband = true;
    else if (p.consultand) used.consultand = true;

    if (p.evaluated) used.evaluated = true;
    if (p.numPersons && Number(p.numPersons) > 1) used.multiple_persons = true;

    if (p.isAdopted) used.adopted_in = true;
    else if (p.adoptedOut) used.adopted_out = true;

    if (p.twinGroup !== undefined && p.twinGroup !== null) {
      var inE = GG.getInEdges ? GG.getInEdges(id) : [];
      var tKey = (inE.length ? inE[0] : 'p') + ':' + p.twinGroup;
      if (twinCounts[tKey] >= 2) {
        if (p.monozygotic) used.mz_twins = true;
        else if (p.zygosityUnknown) used.unknown_twins = true;
        else used.dz_twins = true;
      }
    }

    if (p.childlessStatus === 'childless') used.childless = true;
    else if (p.childlessStatus === 'infertile') used.infertile = true;

    if (p.lostContact) used.lost_contact = true;
    if (p.artRole === 'donor') used.donor = true;
    else if (p.artRole === 'surrogate') used.surrogate = true;

    if (p.historyUnknown) used.unknown_fhx = true;
    if (p.sexAtBirth) {
      used.sex_at_birth = true;
      var code = String(p.sexAtBirth).toUpperCase();
      if (sabCodes.indexOf(code) === -1) sabCodes.push(code);
    }
  }

  // Scan visible partnerships with both partners visible
  for (var r = 0; r <= maxId; r++) {
    if (!GG.isRelationship(r) || isHidden(r)) continue;
    var rp = GG.properties[r] || {};
    if (rp.artLink) continue;

    var rawPartners = GG.getParents ? GG.getParents(r) : (GG.getInEdges ? GG.getInEdges(r) : []);
    var visPartners = rawPartners.map(function (u) {
      return GG.upTheChainUntilNonVirtual ? GG.upTheChainUntilNonVirtual(u) : u;
    }).filter(isRealVisiblePerson);

    if (visPartners.length < 2) continue;

    var isConsang = (rp.consangr === 'Y') ||
      (rp.consangr !== 'N' && !!(pedigree.consangr && pedigree.consangr[r]));
    if (isConsang) used.consanguinity = true;
    if (rp.broken) used.separated = true;
    if (rp.childlessStatus === 'childless') used.childless = true;
    else if (rp.childlessStatus === 'infertile') used.infertile = true;
  }

  var result: PdfSymbol[] = [];
  for (var i = 0; i < SYMBOL_CATALOG.length; i++) {
    var entry = SYMBOL_CATALOG[i];
    if (!used[entry.id]) continue;
    var item: PdfSymbol = { id: entry.id, label: entry.label };
    if (entry.id === 'sex_at_birth' && sabCodes.length) {
      item.codeSample = sabCodes[0];
      item.codesText = sabCodes.join('/');
    }
    result.push(item);
  }
  return result;
}

/**
 * Measures the wrapped row layout of the symbol legend box for a given PDF width.
 */
function measureSymbolLegend(
  doc: PdfMeasurement, items: readonly PdfSymbol[] | null | undefined, contentWidth: number, translateFn?: Translator
): LegendLayout {
  var tr = typeof translateFn === 'function' ? translateFn : function (s: string) { return s; };
  if (!items || !items.length) return { height: 0, rows: [], titleText: '' };

  var padX = 8;
  var padY = 5;
  var rowHeight = 13;
  var rowGap = 3;
  var iconWidth = 15;
  var iconTextGap = 3.5;
  var itemGap = 11;
  var innerWidth = Math.max(contentWidth - padX * 2, 120);

  var titleText = tr('Symbols') + ':';
  doc.save();
  doc.font('Helvetica-Bold').fontSize(7.5);
  var titleWidth = doc.widthOfString(titleText) + 9;

  doc.font('Helvetica').fontSize(7.5);
  var rows: LegendCell[][] = [];
  var currentRow: LegendCell[] = [];
  var cursorX = titleWidth;

  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    var displayLabel = tr(it.label);
    if (it.id === 'sex_at_birth' && it.codesText) {
      displayLabel += ' (' + it.codesText + ')';
    }
    var textW = doc.widthOfString(displayLabel);
    var totalW = iconWidth + iconTextGap + textW;

    if (currentRow.length > 0 && cursorX + totalW > innerWidth) {
      rows.push(currentRow);
      currentRow = [];
      cursorX = 0;
    }
    currentRow.push({
      id: it.id,
      codeSample: it.codeSample,
      text: displayLabel,
      x: cursorX,
      iconWidth: iconWidth,
      iconTextGap: iconTextGap,
      width: totalW
    });
    cursorX += totalW + itemGap;
  }
  if (currentRow.length > 0) {
    rows.push(currentRow);
  }
  doc.restore();

  var height = padY * 2 + rows.length * rowHeight + (rows.length - 1) * rowGap;
  return {
    height: height,
    rows: rows,
    titleText: titleText,
    padX: padX,
    padY: padY,
    rowHeight: rowHeight,
    rowGap: rowGap
  };
}

function _drawSingleSymbolIcon(doc: PdfDrawing, item: LegendCell, x: number, cy: number, iconWidth: number, blackAndWhite: boolean): void {
  var cx = x + iconWidth / 2;
  var r = 4.0;
  var stroke = '#1E293B';

  doc.save();
  switch (item.id) {
    case 'male':
      doc.rect(cx - r, cy - r, r * 2, r * 2).lineWidth(0.9).stroke(stroke);
      break;

    case 'female':
      doc.circle(cx, cy, r).lineWidth(0.9).stroke(stroke);
      break;

    case 'unknown_sex': {
      var dr = r * 1.15;
      doc.polygon([cx, cy - dr], [cx + dr, cy], [cx, cy + dr], [cx - dr, cy]).lineWidth(0.9).stroke(stroke);
      break;
    }

    case 'affected':
      if (blackAndWhite) {
        doc.save();
        doc.rect(cx - r, cy - r, r * 2, r * 2).clip();
        doc.lineWidth(0.7).strokeColor(stroke);
        for (var d = -r * 2; d <= r * 4; d += 2.5) {
          doc.moveTo(cx - r + d, cy + r).lineTo(cx - r + d + r * 2, cy - r);
        }
        doc.stroke();
        doc.restore();
        doc.rect(cx - r, cy - r, r * 2, r * 2).lineWidth(0.9).stroke(stroke);
      } else {
        doc.rect(cx - r, cy - r, r * 2, r * 2).lineWidth(0.9).fillAndStroke('#475569', stroke);
      }
      break;

    case 'carrier':
      doc.circle(cx, cy, r).lineWidth(0.9).stroke(stroke);
      doc.circle(cx, cy, 1.5).fill(stroke);
      break;

    case 'presymptomatic':
      doc.rect(cx - r, cy - r, r * 2, r * 2).lineWidth(0.9).stroke(stroke);
      doc.rect(cx - 1.0, cy - r, 2.0, r * 2).fill(stroke);
      break;

    case 'deceased': {
      var cr = r * 0.9;
      var sl = r * 1.28;
      doc.circle(cx, cy, cr).lineWidth(0.9).stroke(stroke);
      doc.moveTo(cx - sl, cy + sl).lineTo(cx + sl, cy - sl).lineWidth(0.9).stroke(stroke);
      break;
    }

    case 'proband': {
      var px = cx + 2.2, py = cy - 0.7, pr = 3.3;
      doc.rect(px - pr, py - pr, pr * 2, pr * 2).lineWidth(1.0).stroke(stroke);
      doc.moveTo(cx - 4.0, cy + 4.1).lineTo(cx - 1.4, cy + 1.5).lineWidth(0.85).stroke(stroke);
      doc.polygon([cx - 1.1, cy + 1.2], [cx - 3.2, cy + 1.6], [cx - 1.5, cy + 3.3]).fill(stroke);
      doc.font('Helvetica-Bold').fontSize(4.6).fillColor(stroke)
        .text('P', cx - 7.1, cy + 1.3, { lineBreak: false });
      break;
    }

    case 'consultand': {
      var qx = cx + 1.6, qy = cy - 0.7, qr = 3.3;
      doc.rect(qx - qr, qy - qr, qr * 2, qr * 2).lineWidth(0.9).stroke(stroke);
      doc.moveTo(cx - 4.6, cy + 4.1).lineTo(cx - 2.0, cy + 1.5).lineWidth(0.85).stroke(stroke);
      doc.polygon([cx - 1.7, cy + 1.2], [cx - 3.8, cy + 1.6], [cx - 2.1, cy + 3.3]).fill(stroke);
      break;
    }

    case 'pregnancy':
      doc.circle(cx, cy, r).lineWidth(0.9).stroke(stroke);
      doc.font('Helvetica-Bold').fontSize(5.3).fillColor(stroke)
        .text('P', cx - 1.8, cy - 2.0, { lineBreak: false });
      break;

    case 'miscarriage':
      doc.polygon([cx, cy - r], [cx + r * 1.12, cy + r * 0.85], [cx - r * 1.12, cy + r * 0.85])
        .lineWidth(0.9).stroke(stroke);
      break;

    case 'termination':
      doc.polygon([cx, cy - r], [cx + r * 1.12, cy + r * 0.85], [cx - r * 1.12, cy + r * 0.85])
        .lineWidth(0.9).stroke(stroke);
      doc.moveTo(cx - r * 1.18, cy + r * 1.1).lineTo(cx + r * 1.18, cy - r * 1.1).lineWidth(0.85).stroke(stroke);
      break;

    case 'stillbirth':
      doc.circle(cx, cy - 1.6, 2.9).lineWidth(0.85).stroke(stroke);
      doc.font('Helvetica-Bold').fontSize(4.2).fillColor(stroke)
        .text('SB', cx - 3.0, cy + 1.8, { lineBreak: false });
      break;

    case 'multiple_persons':
      doc.rect(cx - r, cy - r, r * 2, r * 2).lineWidth(0.9).stroke(stroke);
      doc.font('Helvetica-Bold').fontSize(5.4).fillColor(stroke)
        .text('n', cx - 1.6, cy - 2.1, { lineBreak: false });
      break;

    case 'evaluated':
      doc.circle(cx - 1.2, cy - 0.3, 3.4).lineWidth(0.85).stroke(stroke);
      doc.font('Helvetica-Bold').fontSize(6.8).fillColor(stroke)
        .text('*', cx + 2.6, cy + 0.1, { lineBreak: false });
      break;

    case 'consanguinity':
      doc.moveTo(cx - 6.0, cy - 1.2).lineTo(cx + 6.0, cy - 1.2)
        .moveTo(cx - 6.0, cy + 1.2).lineTo(cx + 6.0, cy + 1.2)
        .lineWidth(0.9).stroke(stroke);
      break;

    case 'separated':
      doc.moveTo(cx - 6.0, cy).lineTo(cx + 6.0, cy).lineWidth(0.9).stroke(stroke);
      doc.moveTo(cx - 2.2, cy + 3.2).lineTo(cx + 0.2, cy - 3.2)
        .moveTo(cx + 0.3, cy + 3.2).lineTo(cx + 2.7, cy - 3.2)
        .lineWidth(0.8).stroke(stroke);
      break;

    case 'lost_contact':
      doc.save();
      doc.dash(1.5, { space: 1.4 });
      doc.moveTo(cx - 6.0, cy).lineTo(cx + 6.0, cy).lineWidth(0.9).stroke(stroke);
      doc.undash();
      doc.restore();
      doc.moveTo(cx - 1.2, cy + 3.0).lineTo(cx + 1.2, cy - 3.0).lineWidth(0.8).stroke(stroke);
      break;

    case 'mz_twins':
      doc.moveTo(cx, cy - r).lineTo(cx - 4.8, cy + r)
        .moveTo(cx, cy - r).lineTo(cx + 4.8, cy + r)
        .moveTo(cx - 2.5, cy + 0.2).lineTo(cx + 2.5, cy + 0.2)
        .lineWidth(0.85).stroke(stroke);
      break;

    case 'dz_twins':
      doc.moveTo(cx, cy - r).lineTo(cx - 4.8, cy + r)
        .moveTo(cx, cy - r).lineTo(cx + 4.8, cy + r)
        .lineWidth(0.85).stroke(stroke);
      break;

    case 'unknown_twins':
      doc.moveTo(cx, cy - r).lineTo(cx - 5.0, cy + r)
        .moveTo(cx, cy - r).lineTo(cx + 5.0, cy + r)
        .lineWidth(0.85).stroke(stroke);
      doc.font('Helvetica-Bold').fontSize(4.6).fillColor(stroke)
        .text('?', cx - 1.4, cy - 0.2, { lineBreak: false });
      break;

    case 'adopted_in':
    case 'adopted_out': {
      var br = 2.6, bx = 5.0, by = 4.3;
      doc.circle(cx, cy + 0.5, br).lineWidth(0.8).stroke(stroke);
      doc.moveTo(cx - bx + 1.7, cy - by + 0.5).lineTo(cx - bx, cy - by + 0.5)
        .lineTo(cx - bx, cy + by).lineTo(cx - bx + 1.7, cy + by).lineWidth(0.8).stroke(stroke);
      doc.moveTo(cx + bx - 1.7, cy - by + 0.5).lineTo(cx + bx, cy - by + 0.5)
        .lineTo(cx + bx, cy + by).lineTo(cx + bx - 1.7, cy + by).lineWidth(0.8).stroke(stroke);
      if (item.id === 'adopted_in') {
        doc.save();
        doc.dash(1.0, { space: 0.9 });
        doc.moveTo(cx, cy - 5.2).lineTo(cx, cy - 2.1).lineWidth(0.75).stroke(stroke);
        doc.undash();
        doc.restore();
      } else {
        doc.moveTo(cx, cy - 5.2).lineTo(cx, cy - 2.1).lineWidth(0.75).stroke(stroke);
      }
      break;
    }

    case 'childless':
      doc.moveTo(cx, cy - 4.0).lineTo(cx, cy + 2.6)
        .moveTo(cx - 4.0, cy + 2.6).lineTo(cx + 4.0, cy + 2.6)
        .lineWidth(0.9).stroke(stroke);
      break;

    case 'infertile':
      doc.moveTo(cx, cy - 4.2).lineTo(cx, cy + 1.6)
        .moveTo(cx - 4.0, cy + 1.6).lineTo(cx + 4.0, cy + 1.6)
        .moveTo(cx - 4.0, cy + 3.8).lineTo(cx + 4.0, cy + 3.8)
        .lineWidth(0.9).stroke(stroke);
      break;

    case 'donor':
      doc.circle(cx, cy, r).lineWidth(0.9).stroke(stroke);
      doc.font('Helvetica-Bold').fontSize(5.3).fillColor(stroke)
        .text('D', cx - 1.9, cy - 2.0, { lineBreak: false });
      break;

    case 'surrogate':
      doc.circle(cx, cy, r).lineWidth(0.9).stroke(stroke);
      doc.font('Helvetica-Bold').fontSize(5.3).fillColor(stroke)
        .text('S', cx - 1.8, cy - 2.0, { lineBreak: false });
      break;

    case 'unknown_fhx':
      doc.font('Helvetica-Bold').fontSize(5.0).fillColor(stroke)
        .text('?', cx - 1.5, cy - 5.6, { lineBreak: false });
      doc.rect(cx - 2.6, cy - 0.5, 5.2, 5.2).lineWidth(0.8).stroke(stroke);
      break;

    case 'sex_at_birth':
      doc.circle(cx, cy - 1.8, 2.5).lineWidth(0.8).stroke(stroke);
      doc.font('Helvetica-Bold').fontSize(3.7).fillColor(stroke)
        .text(item.codeSample || 'AFAB', cx - 6.0, cy + 1.8, { width: 12.0, align: 'center', lineBreak: false });
      break;
  }
  doc.restore();
}

/**
 * Draws the pre-measured contextual symbol legend box onto `doc` at `(x, y)`.
 */
function drawSymbolLegend(
  doc: PdfDrawing, layout: LegendLayout | null | undefined, x: number, y: number, contentWidth: number,
  options?: { blackAndWhite?: boolean } | null
): void {
  if (!hasLegendRows(layout)) return;
  options = options || {};
  var blackAndWhite = !!options.blackAndWhite;

  doc.save();
  if (blackAndWhite) {
    doc.roundedRect(x, y, contentWidth, layout.height, 3).lineWidth(0.5).strokeColor('#94A3B8').stroke();
  } else {
    doc.roundedRect(x, y, contentWidth, layout.height, 3).lineWidth(0.5).fillAndStroke('#F8FAFC', '#CBD5E1');
  }

  var baseX = x + layout.padX;
  for (var r = 0; r < layout.rows.length; r++) {
    var row = layout.rows[r];
    var rowTop = y + layout.padY + r * (layout.rowHeight + layout.rowGap);
    var cy = rowTop + layout.rowHeight / 2;
    var textY = cy - 3.1;

    if (r === 0 && layout.titleText) {
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#475569')
        .text(layout.titleText, baseX, textY, { lineBreak: false });
    }

    for (var j = 0; j < row.length; j++) {
      var cell = row[j];
      var cellX = baseX + cell.x;
      _drawSingleSymbolIcon(doc, cell, cellX, cy, cell.iconWidth, blackAndWhite);
      doc.font('Helvetica').fontSize(7.5).fillColor('#1E293B')
        .text(cell.text, cellX + cell.iconWidth + cell.iconTextGap, textY, { lineBreak: false });
    }
  }
  doc.restore();
}

export {
  SYMBOL_CATALOG,
  collectUsedPedigreeSymbols,
  measureSymbolLegend,
  drawSymbolLegend
};
