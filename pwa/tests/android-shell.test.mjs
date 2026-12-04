import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../../android/src/app/museloom/MainActivity.java', import.meta.url), 'utf8');

test('Android WebView exposes a native external-link bridge', () => {
  assert.match(source, /@JavascriptInterface\s+public void openExternal\(String url\)/);
  assert.match(source, /Intent\.ACTION_VIEW/);
});

test('Android WebView delegates HTTP and HTTPS links to the system browser', () => {
  assert.match(source, /shouldOverrideUrlLoading\(WebView view, WebResourceRequest request\)/);
  assert.match(source, /shouldOverrideUrlLoading\(WebView view, String url\)/);
  assert.match(source, /"http"\.equals\(uri\.getScheme\(\)\)/);
  assert.match(source, /"https"\.equals\(uri\.getScheme\(\)\)/);
});
