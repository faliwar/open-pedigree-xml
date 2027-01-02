# OPX — Open Pedigree X

*A browser-based pedigree editor for clinical genetics.*

<p align="center">
  <img src="./assets/opx-logo.png" width="500px" alt="OPX (Open Pedigree X) logo"/>
</p>

<p align="center">
  <a href="https://openpedigreex.org" target="_blank" rel="noopener noreferrer">
    <img src="https://img.shields.io/badge/Live%20Demo-openpedigreex.org-0052cc?logo=googlechrome&logoColor=white" alt="Live Demo">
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
- **Link a diagnosis to MONDO**: Click an uncoded diagnosis in the legend. Choose **Search current name** or type a name or synonym, select a result, then click **Link MONDO**. The search sends the query to EMBL-EBI OLS. You can also paste a code directly. The link applies to everyone with that diagnosis and keeps the original chart label. Undo reverses the link in one step.
- **Structured Molecular, Targeted & Cytogenetic Tests (`G`)**: Per-person records supporting sequencing panels/exomes/genomes, targeted variants, **karyotype, chromosomal microarray, CNV, STR repeat expansions, Southern blot, and mtDNA heteroplasmy**, with italicized HGNC symbols, same-gene variant grouping (`var1 / var2`), optional 1-letter protein notation (`W402X`), compact STR labels (*`ATXN3`*` 60/35`), and summarized negative tests. Click any variant for a live **ClinVar + MyVariant.info + Ensembl VEP** card (ACMG classification, gold stars, gnomAD AF, REVEL, CADD, AlphaMissense, and direct links to **ClinVar, gnomAD, Franklin, and UCSC**), or query **ISCN cytogenetic regions** across **ClinGen, UCSC, and Ensembl** with automatic chromosomal sex discordance alerts (including `AMAB`/`AFAB`).
- **Present & Absent Phenotypes (HPO)**: Record both positive and explicitly excluded (`no ...` / `sem ...`) HPO features, preserved across Invitae/Progeny XML, PhenoTips JSON, GA4GH FHIR, search filters, and the family summary.
- **HPO Checklist by Diagnosis (experimental)**: Under Tools → HPO checklist, select any person and a coded MONDO diagnosis already in the pedigree. The checklist requests direct disease-to-phenotype annotations from the Monarch Initiative using only the public MONDO code. Explicitly mark findings present, assessed and absent, or not assessed. Applying the checklist changes only the selected person’s HPO findings, not their diagnoses. It does not score or confirm a diagnosis.
- **Detailed Diagnosis & Oncology Highlighting**: Annotate basis, age of onset, and diagnosis age (`dx 51y`) with tailored cancer fields (laterality, ER/PR/HER2, grade, stage). Filter chart colors and legends between **All diagnoses**, **Cancers only**, or **Hide** while keeping diagnoses readable beneath symbols, or separate cancers into a dedicated **Cancers** legend box.
- **Cascade Testing & Disease Catalog**: Bayesian risk modeling for blood relatives up to the 3rd degree with a built-in disease/gene preset catalog (auto-filling penetrance, inheritance mode, and de novo rate) and an **ACMG v4 / Hardy–Weinberg** prevalence-to-carrier-frequency calculator. Accounts for inheritance patterns (AD, AR, X-linked Haldane equilibrium, mitochondrial), age-dependent penetrance, existing test results, and consanguinity. Exportable to CSV.
- **High-Resolution PNG & Copy as Image**: Export the pedigree as PNG at 150/300/600 DPI (DPI written in the file, so it prints at the right size), with optional legend, black-and-white patterns and transparent background by default; *Tools → Copy as image* puts a 300 DPI PNG with legend on the clipboard, ready to paste into a report or e-mail.
- **Mode of Inheritance Fit** — The cascade dialog compares AD, AR, XLR, XLD and mitochondrial inheritance using the same clinical observations and equal weights across modes. Percentages express relative compatibility. They depend on the parameter grid and do not estimate diagnostic probabilities. Y-linked inheritance remains available manually. [Scoring assumptions and validation](tests/r-reference/README.md#inheritance-mode-compatibility)
- **Wright's Inbreeding Coefficient (F)**: For consanguineous couples whose common ancestors are drawn, F of their children is shown above the couple's line (e.g., `F = 1/16` for first cousins) and in the couple's menu with the coefficient of relationship; the index person's F appears in cascade testing (and its CSV) and in the family history summary. Computed recursively, so inbred common ancestors are accounted for.
- **Family History Summary (`Y`)**: Writes the family history for the medical record in English or Portuguese, one line per relative in clinical order (parents and ancestry, father, mother, siblings with their children, the proband's children, maternal and paternal grandparents and uncles/aunts), with ages or ages at death, conditions with age at diagnosis, test results and comments; relatives with nothing recorded are grouped (e.g., *"- 3 tios e 1 tia (lado paterno), sem condições registradas."*).
- **CanRisk / BOADICEA v4 Export**: Generates compliant CanRisk files mapped with breast pathology, multi-gene panels, Ashkenazi ancestry flags, and generation IDs (`I-1`, `II-1`), accompanied by an interactive pre-export readiness checklist.
- **Ancestry Tracking & Inheritance Suggestions**: Multi-ancestry tracking (gnomAD groups + founder populations) with per-node chart display and one-click suggestions to import ancestral background from biological parents, grandparents, and earlier ancestors.
- **Bennett et al. (2008 / 2022) Pedigree Nomenclature**: Assisted reproduction (`D` gamete donors and `S` surrogates) with an interactive linking handle and biological vs. gestational kinship modeling; sex assigned at birth (`AMAB`, `AFAB`, `UAAB`) distinct from gender; consultand designation (`C`) separate from proband (`P`); unknown twin zygosity (`?`); childless/infertility reason; consanguineous degree label; and unknown family history (`?`).

### 🎨 Charting, Navigation & Usability
- **Loop-Tolerant Branch Collapsing & Focus Mode**: Collapse distant or secondary branches across consanguineous loops with branch count badges (`+N`) and one-click expand all, or enter **Focus Mode** (`1°`–`5°` relationship steps around any chosen relative).
- **Split & Merge Pedigrees**: Join two pedigrees through a shared individual or couple, or extract a branch (family of origin, descendants, or one side of a couple) via *Tools → Split or merge pedigrees*.
- **Search & Filters (`/` or `Ctrl+F`)**: Filter people by name/ID/comment, diagnosis, gene results, age, ancestry, or degree of relationship with real-time visual canvas rings.
- **Robust Graph Layout**: Reduced relationship line crossings, stable visible branch ordering, high-contrast rounded label backdrops, full rendering support for complex family setups (consanguinity, childless couples, parentless siblings/individuals), manual twin linking, and compact single-parent and donor placement. Reassignable probands.
- **High-Performance Canvas**: Cached text metrics and smart node preservation make large pedigrees (100+ individuals) up to 5× faster during editing, undo, and redo.
- **Fast Keyboard Editing**: Single-key additions (`P` parents, `S` sibling, `C` child, `R` partner, `M`/`F`/`U` sex, `D` deceased, `N` notes).
- **Mobile & Touch**: Installable offline-capable **PWA**, smooth pinch-to-zoom, pan, responsive header menus, and touch-calibrated hoverboxes.
- **Session Safety & History**: In-browser draft autosave prevents tab-close losses. View session undo/redo timelines in plain language via *Edit → History*.

### 💾 Interoperability & Cloud
- **Invitae / Progeny XML**: Full round-trip fidelity preserving `<condition_tests>`, `<surgical_removals>`, `<gail_properties>`, MONDO/OMIM codes, pre-symptomatic carrier status, custom condition colors (`#RRGGBB`), cascade testing state, and pedigree notes.
- **GA4GH Pedigree (HL7 FHIR R4) & Standard Formats**: Round-trip HL7 FHIR R4 Bundle export/import preserving MONDO/ORPHA/OMIM/HPO codes, structured genetic tests, diagnoses, parentless sibships, twins, and assisted reproduction; import from PED, LINKAGE, GEDCOM, and BOADICEA. Export vector PDFs (with optional dynamic contextual symbol legend and embedded round-trip XML) and high-res PNGs.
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

### Interface translations and clinical data

Use `?lang=pt-BR` or `?lang=en` to share a link in a specific language.
This applies only to that URL. A missing or unsupported value keeps the host
page's default (`<html lang="en">` or `<html lang="pt-BR">`).

For new interface text, add the same key to the i18next catalogues for
[English](src/script/locales/ui/en.json) and [Brazilian Portuguese](src/script/locales/ui/pt-BR.json).
Use plain text and call `t('menu.tools')` at render time, after the language is known.
Use `t('draft.people', { count: n })` with `_one` and `_other` entries for plurals.
Webpack includes these resources for offline use and Apps Script.

Keep clinical data, option values, gene symbols and variant notation separate
from translation keys. Render free text with `textContent`. Once all labels in
a component are explicit, set `data-no-translate="1"` on its container to keep
the legacy DOM observer from translating the component again.

For presets supplied by a clinical model, use the matching field helper in
[`clinicalLabels.js`](src/script/view/clinicalLabels.js). Its English catalogue
entries must match the model labels exactly. Keep the original value in the
record and translate only the displayed label. For example, `Left` is a
laterality option but can also be a literal name or a laboratory's free text.

For native dialogs, translate the message before calling `alert`, `confirm` or
`prompt`. OPX leaves the host page's dialog functions intact. Use
`fileMessage('drive.overwrite', file.name)` to insert a literal file name
after translation. Keep external error details separate from the translated
message so a file name or identifier stays unchanged.

The DOM observer still uses the
[legacy Portuguese dictionary](src/script/locales/pt-BR.json) for unmarked
content. Its fragment matcher depends on key order, punctuation and spaces.

Run `npm test` for dictionary, export and risk checks. After `npm run build`,
run `npm run test:i18n` to compare the two interfaces in headless Chrome.
Set `CHROME_BIN` to the executable path to use a local Chromium installation.
The browser tests use synthetic records and block external requests.

### Returning to a host application

The **Close** action appears on desktop and mobile only when the host passes a trusted HTTP(S) or relative `returnUrl` to `PedigreeEditor`. OPX ignores `returnUrl` in the page's query string.

With `autosave: true`, Close waits for the current pedigree to be saved before navigating. The built-in backend requires a successful HTTP response from `patientDataUrl`. A custom `backend.save(args)` must call `args.onSuccess()` or `args.onFailure()`, or return a promise that resolves to `true` on success and rejects or resolves to `false` on failure.

### Incremental TypeScript migration

JavaScript and TypeScript coexist in `src/script/model/`. The typed modules cover
ontology IDs, HPO and MONDO suggestions, diagnosis colours, twin sex rules, standard
pedigree numbering, ancestry suggestions, kinship and inbreeding, penetrance
curves, clinical data normalization and chart labels, genetic report parsing,
the built-in disease catalog and cascade presets, molecular evidence,
inheritance risk calculations, the PDF symbol legend, and embedded pedigree XML
in PDFs. `types.ts` provides shared model
contracts, not runtime validation of imported files.

Use `npm run typecheck` for strict checking and `npm test` for behaviour.
Webpack removes the type syntax during the existing build. New typed model
modules should keep their legacy inputs and outputs compatible and use small
interfaces at JavaScript boundaries rather than typing the entire editor.
The graph engine, interface and file formats are outside this migration phase.

### Optional Google Drive menu

The browser editor hides Google Drive until it finds a configuration. To enable it
for a local build, open the editor with `?drive-config=1` and choose **Google Drive →
Configure Google Drive**. Saving the settings enables the file actions in that browser.
With no settings, only the configuration action appears at that URL.

For a hosted installation, publish `drive-config.json` beside `index.html` with
`clientId` and `apiKey` strings and an optional `appId` (Google Cloud project number).
These values are public. Restrict the browser key to the intended websites and APIs
and keep client secrets out of the file. Google Apps Script uses its own XML
commands and skips this configuration.

For a standalone deployment, enable the Google Drive API and Google Picker API
in the same Google Cloud project as the web OAuth client and browser API key.
Allow the editor origin on the OAuth client and the corresponding HTTPS website
on the key. Use the project number for `appId`, or omit it to derive it from the
client ID. In **Google Auth Platform → Data Access**, declare both scopes.

- `https://www.googleapis.com/auth/drive.file` allows OPX to open and save files
  the user selects, opens or creates with OPX.
- `https://www.googleapis.com/auth/drive.install` lets Drive include OPX in its
  menus. Users can grant file access alone. Configure the Open URL and XML file
  types under **Drive API → Drive UI integration**.

While the OAuth app is in **Testing**, add each test account under **Audience**.
Public OAuth access and Marketplace listing are separate publishing steps.

On official OPX sites, manual settings are specific to each editor directory.
Old site-wide overrides are ignored. To use a custom configuration, save it again
with `?drive-config=1` on the intended path. Use **Clear credentials** there and
reload to restore the deployed settings. GitHub Pages reads `OPX_DRIVE_*` for
production and `OPX_DRIVE_DEV_*` for `/dev/`. If Picker rejects the API key in
a fresh profile, check the corresponding deployment variables, key restrictions
and enabled APIs. Avoid sharing key values, tokens or Drive links in logs.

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

function loadXmlFile(id) {
  return DriveApp.getFileById(id).getBlob().getDataAsString('UTF-8');
}

function validatePedigreeXml_(content) {
  if (typeof content !== 'string' || !content.trim()) throw new Error('Empty XML');
  var root = XmlService.parse(content).getRootElement();
  if (root.getName() !== 'tree' || !root.getChild('indi')) throw new Error('Invalid pedigree XML');
}

function saveXmlFile(id, content) {
  validatePedigreeXml_(content);
  DriveApp.getFileById(id).setContent(content);
  if (loadXmlFile(id) !== content) throw new Error('Could not verify the saved XML');
  return true;
}

function createXmlFile(name, content) {
  validatePedigreeXml_(content);
  var file = DriveApp.getFolderById(FOLDER_ID).createFile(name, content, 'application/xml');
  if (loadXmlFile(file.getId()) !== content) throw new Error('Could not verify the new XML');
  return { id: file.getId(), name: file.getName() };
}
```

5. Deploy as a Web App. For an existing deployment, update both `pedigree-js.html` and the XML functions in `Code.gs`, keep your folder ID and custom functions, and deploy a new version. Updating GitHub Pages alone does not update Apps Script.

**Drive recovery.** The Apps Script integration does not keep the standalone browser draft. If a save fails, keep the editor open and export a separate Invitae/Progeny XML copy. If a file fails to open, download the current file and earlier revisions from Google Drive's **File information → Manage versions**. Check the copies before replacing anything. Avoid editing one file in multiple tabs or devices at once. OPX orders writes within one editing session only.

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
