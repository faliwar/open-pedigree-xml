# OPX — Open Pedigree X

*A browser-based pedigree editor for clinical genetics.*

<p align="center">
  <img src="./assets/opx-logo.png" width="500px" alt="OPX (Open Pedigree X) logo"/>
</p>

<p align="center">
  <a href="https://fabianoposwar.com/pedigree/" target="_blank" rel="noopener noreferrer">
    <img src="https://img.shields.io/badge/Live%20Demo-fabianoposwar.com-0052cc?logo=googlechrome&logoColor=white" alt="Live Demo">
  </a>
  <a href="https://opensource.org/licenses/LGPL-2.1" target="_blank" rel="noopener noreferrer">
    <img src="https://img.shields.io/badge/License-LGPL_v2.1-blue.svg" alt="License: LGPL-2.1">
  </a>
  <a href="https://doi.org/10.5281/zenodo.23935520"><img src="https://zenodo.org/badge/DOI/10.5281/zenodo.23935520.svg" alt="DOI"></a>
  <a href="https://github.com/sponsors/faliwar" target="_blank" rel="noopener noreferrer">
    <img src="https://img.shields.io/badge/Sponsor-GitHub%20Sponsors-ea4aaa?logo=githubsponsors&logoColor=white" alt="Sponsor on GitHub">
  </a>
</p>

OPX (Open Pedigree X) is an enhanced fork of [Open Pedigree by PhenoTips](https://github.com/phenotips/open-pedigree) built on [Prototype](https://prototypejs.org) and [Raphaël](https://dmitrybaranovskiy.github.io/raphael/). It optimizes genomic pedigree drawing for modern clinical workflows with mobile/touch support, advanced genetic modeling, cloud storage, and bi-directional Invitae/Progeny XML compatibility.

<img width="960" alt="OPX demo" src="./assets/demo-1.4.gif">

---

## Key Features & Enhancements

### 🧬 Clinical Modeling & Genetics
- **Structured Genetic Tests (`G`) & Live Variant Card**: Per-person records with HGNC lookup (MyGene.info), HGVS variants (`c.`/`p.`), zygosity, ACMG tier, and pedigree-level line labels (e.g., `BRCA1 c.68_69del P`). Click any variant for a live **ClinVar + MyVariant.info** card (ACMG classification, gold stars, gnomAD allele frequency, REVEL, CADD, AlphaMissense) with direct links to **ClinVar, gnomAD, Franklin, and UCSC Genome Browser**. Paste lab report text to auto-extract results or copy a familial variant from any relative in one click.
- **Present & Absent Phenotypes (HPO)**: Record both positive and explicitly excluded (`no ...` / `sem ...`) HPO features, preserved across Invitae/Progeny XML, PhenoTips JSON, GA4GH FHIR, search filters, and the family summary.
- **Detailed Diagnosis & Oncology**: Annotate basis, age of onset, and diagnosis age (`dx 51y`). Includes tailored cancer fields (laterality, ER/PR/HER2, grade, stage).
- **Cascade Testing & Disease Catalog**: Bayesian risk modeling for blood relatives up to the 3rd degree with a built-in disease/gene preset catalog (auto-filling penetrance, inheritance mode, and de novo rate) and an **ACMG v4 / Hardy–Weinberg** prevalence-to-carrier-frequency calculator. Accounts for inheritance patterns (AD, AR, X-linked Haldane equilibrium, mitochondrial), age-dependent penetrance, existing test results, and consanguinity. Exportable to CSV.
- **High-Resolution PNG & Copy as Image**: Export the pedigree as PNG at 150/300/600 DPI (DPI written in the file, so it prints at the right size), with optional legend, black-and-white patterns and transparent background; *Tools → Copy as image* puts a 300 DPI PNG with legend on the clipboard, ready to paste into a report or e-mail.
- **Mode of Inheritance Fit**: The cascade dialog ranks AD, AR, XLR, XLD, mitochondrial and Y-linked by how well each explains the recorded affected/unaffected relatives, the index's sex and phenotype, and test results (likelihood under each mode's penetrance, de novo and onset settings, weighted beforehand by each mode's approximate share of Mendelian conditions, with autosomal recessive raised when the index's parents are consanguineous), and suggests switching when another mode fits clearly better.
- **Wright's Inbreeding Coefficient (F)**: For consanguineous couples whose common ancestors are drawn, F of their children is shown above the couple's line (e.g., `F = 1/16` for first cousins) and in the couple's menu with the coefficient of relationship; the index person's F appears in cascade testing (and its CSV) and in the family history summary. Computed recursively, so inbred common ancestors are accounted for.
- **Family History Summary (`Y`)**: Writes the family history for the medical record in English or Portuguese, one line per relative in clinical order (parents and ancestry, father, mother, siblings with their children, the proband's children, maternal and paternal grandparents and uncles/aunts), with ages or ages at death, conditions with age at diagnosis, test results and comments; relatives with nothing recorded are grouped (e.g., *"- 3 tios e 1 tia (lado paterno), sem condições registradas."*).
- **CanRisk / BOADICEA v4 Export**: Generates compliant CanRisk files mapped with breast pathology, multi-gene panels, Ashkenazi ancestry flags, and generation IDs (`I-1`, `II-1`).
- **Ancestry Tracking**: Multi-ancestry tracking (gnomAD groups + founder populations) with per-node chart display.
- **Bennett et al. (2008 / 2022) Pedigree Nomenclature**: Assisted reproduction (`D` gamete donors and `S` surrogates) with an interactive linking handle and biological vs. gestational kinship modeling; sex assigned at birth (`AMAB`, `AFAB`, `UAAB`) distinct from gender; consultand designation (`C`) separate from proband (`P`); unknown twin zygosity (`?`); childless/infertility reason; consanguineous degree label; and unknown family history (`?`).

### 🎨 Charting, Navigation & Usability
- **Branch Collapsing**: Collapse distant or secondary family branches to focus on core relatives, with branch count badges (`+N`) and one-click expand all (`action-expand-all`).
- **Search & Filters (`/` or `Ctrl+F`)**: Filter people by diagnosis, gene results, age, ancestry, or degree of relationship with real-time visual canvas rings.
- **Robust Graph Layout**: Full rendering support for complex family setups (consanguinity, childless couples, parentless siblings/individuals), manual twin linking, and compact single-parent and donor placement. Reassignable probands.
- **High-Performance Canvas**: Cached text metrics and smart node preservation make large pedigrees (100+ individuals) up to 5× faster during editing, undo, and redo.
- **Fast Keyboard Editing**: Single-key additions (`P` parents, `S` sibling, `C` child, `R` partner, `M`/`F`/`U` sex, `D` deceased, `N` notes).
- **Mobile & Touch**: Smooth pinch-to-zoom, pan, responsive header menus, and touch-calibrated hoverboxes.
- **Session Safety & History**: In-browser draft autosave prevents tab-close losses. View session undo/redo timelines in plain language via *Edit → History*.

### 💾 Interoperability & Cloud
- **Invitae / Progeny XML**: Full round-trip fidelity preserving `<condition_tests>`, `<surgical_removals>`, `<gail_properties>`, custom condition colors (`#RRGGBB`), cascade testing state, and pedigree notes.
- **Standard Imports/Exports**: Import from PED, LINKAGE, GEDCOM, BOADICEA, and GA4GH Pedigree (FHIR). Export vector PDFs and high-res PNGs with transform-aware visible bounding boxes (no blank whitespace on collapsed charts or node clipping) and embedded round-trip XML.
- **Google Workspace Ready**: Native integration with Google Apps Script and Google Drive for cloud-based file management, auto-saving, and sidebar embedding.

---

## Getting Started

### Local Development

Use Node.js 22.15 or later (Node.js 24 LTS recommended) with npm. The development server binds to loopback by default.

```bash
git clone https://github.com/faliwar/open-pedigree-xml.git
cd open-pedigree-xml
npm ci
npm start
```
Open [http://localhost:9000/](http://localhost:9000/) in your browser.

### Local Production Build

The repository includes the compiled bundle. To regenerate it after changing the source:

```bash
npm ci --include=dev
npm run build
```

`npm ci` replaces existing dependencies with the versions in `package-lock.json`, including Webpack 5. Run it again when the lockfile changes or the build reports a different Webpack version. The build updates `pedigree.min.js`, its license file, the asset files, and `version.json` in the repository root.

### Google Apps Script Deployment

1. Follow the local production build steps above to generate `dist/pedigree-js.html`.
2. In your Apps Script editor, configure `index.html`:

```html
<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8">
    <base target="_top">
    <title>OPX · Pedigree editor</title>
    <?!= include('prototype-js'); ?>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/scriptaculous/1.9.0/effects.js"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/scriptaculous/1.9.0/dragdrop.js"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/scriptaculous/1.9.0/slider.js"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/Blob.js/1.1.464287437/Blob.min.js"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/FileSaver.js/2.0.5/FileSaver.min.js"></script>
    <?!= include('xwiki-js'); ?>
    <?!= include('widgets-js'); ?>
    <?!= include('datetime-js'); ?>
    <?!= include('pedigree-js'); ?>
  </head>
  <body id='body'></body>
</html>
```

3. Wrap these dependencies in `<script>` tags inside separate HTML files:
   - `prototype-js.html` &larr; `public/vendor/prototype-1.7.3.js` (the patched copy from this repository)
   - `xwiki-js.html` &larr; `public/vendor/xwiki/xwiki-min.js`
   - `widgets-js.html` &larr; `public/vendor/phenotips/Widgets.js`
   - `datetime-js.html` &larr; `public/vendor/phenotips/DateTimePicker.js`

   Copy `dist/pedigree-js.html` in full into the Apps Script file `pedigree-js.html`. Repeat this copy after each local build you want to deploy.

4. Add `Code.gs`:

```javascript
const FOLDER_ID = 'YOUR_FOLDER_ID_HERE';

function doGet() {
  return HtmlService.createTemplateFromFile('index')
      .evaluate()
      .setTitle('OPX · Pedigree editor')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function listXmlFiles() {
  var files = DriveApp.getFolderById(FOLDER_ID).getFiles();
  var result = [];
  while (files.hasNext()) {
    var f = files.next();
    if (f.getName().toLowerCase().endsWith('.xml')) {
      result.push({ id: f.getId(), name: f.getName(), lastUpdated: f.getLastUpdated().toISOString() });
    }
  }
  return result.sort((a, b) => new Date(b.lastUpdated) - new Date(a.lastUpdated));
}

function loadXmlFile(id) { return DriveApp.getFileById(id).getBlob().getDataAsString(); }
function saveXmlFile(id, content) { DriveApp.getFileById(id).setContent(content); }
function createXmlFile(name, content) {
  var file = DriveApp.getFolderById(FOLDER_ID).createFile(name, content, 'application/xml');
  return { id: file.getId(), name: file.getName() };
}
```

5. Deploy as a Web App.

---

## Supporting OPX

OPX is free and open-source software.

If you find OPX useful in your clinical practice, research, or teaching, consider supporting its continued development through [GitHub Sponsors](https://github.com/sponsors/faliwar).

Financial support is entirely optional. Contributions through code, bug reports, translations, documentation, and scientific citations are equally welcome.

## Contributing & Support

Contributions are welcome! Fork the repository and open a pull request.

For bug reports or feature suggestions, open an issue on GitHub. OPX is maintained independently and is not endorsed by PhenoTips; the original Open Pedigree is at [phenotips/open-pedigree](https://github.com/phenotips/open-pedigree).

## License

- Copyright (c) 2019-2022 Gene42 Inc. o/a PhenoTips
- Copyright (c) 2026 Fabiano Poswar

Licensed under the [LGPL-2.1](https://opensource.org/licenses/LGPL-2.1).
