// Browser caching for the built web app: hashed files are kept, the app shell and service worker are always checked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webCacheControl } from './app.ts';

test('hashed assets are cached for a year, the app shell and service worker never go stale', () => {
  const year = 'public, max-age=31536000, immutable';
  assert.equal(webCacheControl('/app/web/dist/assets/index-CrHdnnvs.js'), year);
  assert.equal(webCacheControl('/app/web/dist/assets/index-CrHdnnvs.js.br'), year);
  assert.equal(webCacheControl('C:\\den\\web\\dist\\assets\\Settings-D0IQ3oA0.js.gz'), year, 'Windows paths too');
  for (const f of ['/app/web/dist/index.html', '/app/web/dist/sw.js', '/app/web/dist/sw.js.br', '/app/web/dist/manifest.webmanifest']) {
    assert.equal(webCacheControl(f), 'no-cache', f);
  }
  assert.equal(webCacheControl('/app/web/dist/icon-192.png'), 'public, max-age=86400');
});
