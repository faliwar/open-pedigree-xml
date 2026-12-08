# Vendored browser libraries

- `prototype-1.7.3.js`: Prototype 1.7.3 with the targeted Debian
  CVE-2020-27511 backport applied. See the
  [Debian security tracker](https://security-tracker.debian.org/tracker/CVE-2020-27511)
  and [Debian patch list](https://sources.debian.org/patches/prototypejs/1.7.3-2/).
  Keep the backport if replacing or regenerating this file. The copy also
  preserves native `Array.from` for modern dependencies, including PDFKit.
- PDFKit is installed from npm at the version pinned in `package-lock.json`.
  Webpack resolves its browser entry point and PDFKit collects the output
  as a Blob. The local `svg-to-pdfkit.js` adapter is unchanged.
