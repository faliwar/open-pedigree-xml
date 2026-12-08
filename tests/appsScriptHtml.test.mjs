import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import appsScriptHtml from '../scripts/apps-script-html.cjs';

test('Apps Script include embeds the complete UTF-8 bundle without template delimiters', () => {
  const bundle = '/* <?xml version="1.0"?> </script> ação */\n' + ' '.repeat(8192);
  const html = appsScriptHtml(Buffer.from(bundle));
  assert.match(html, /^[\x00-\x7F]+$/);
  assert.ok(!html.includes('<?'));
  assert.equal(html.match(/<\/script>/g).length, 1);
  assert.ok(html.split('\n').every((line) => line.length < 4200));

  const script = {};
  let appended;
  const bootstrap = html.slice('<script>\n'.length, -'</script>\n'.length);
  runInNewContext(bootstrap, {
    atob,
    TextDecoder,
    document: {
      currentScript: { nonce: 'test-nonce' },
      createElement(tag) {
        assert.equal(tag, 'script');
        return script;
      },
      head: { appendChild(element) { appended = element; } },
    },
  });
  assert.equal(appended, script);
  assert.equal(script.text, bundle);
  assert.equal(script.nonce, 'test-nonce');
  assert.equal(script.src, undefined);
});
