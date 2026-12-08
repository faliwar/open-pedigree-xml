const licenseBanner = '/*! For license information please see pedigree.min.js.LICENSE.txt */';

function appsScriptHtml(bundle) {
  // Keep raw JavaScript and long lines out of the Apps Script HTML template.
  const chunks = bundle.toString('base64').match(/.{1,4096}/g);

  return `<script>
${licenseBanner}
(function () {
  var parts = [
${chunks.map((chunk) => '    ' + JSON.stringify(chunk)).join(',\n')}
  ];
  var binary = atob(parts.join(''));
  var bytes = new Uint8Array(binary.length);
  for (var i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  var script = document.createElement('script');
  var loader = document.currentScript;
  if (loader && loader.nonce) {
    script.nonce = loader.nonce;
  }
  script.text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  document.head.appendChild(script);
}());
</script>
`;
}

module.exports = appsScriptHtml;
