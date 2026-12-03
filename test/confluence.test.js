// ShipCheck — Confluence mapping tests. Run: node --test test/confluence.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseConfluencePageId,
  collectPageIdsFromLinks,
  pageUrlById,
  mapConfluencePage,
} from '../src/confluence.js';

test('parseConfluencePageId handles modern URL shapes', () => {
  assert.equal(
    parseConfluencePageId('https://huangjun9081.atlassian.net/wiki/spaces/ENG/pages/123456789/Release+plan'),
    '123456789',
  );
  assert.equal(
    parseConfluencePageId('https://huangjun9081.atlassian.net/wiki/pages/987654321'),
    '987654321',
  );
  assert.equal(
    parseConfluencePageId('https://huangjun9081.atlassian.net/wiki/pages/viewpage.action?pageId=555'),
    '555',
  );
});

test('parseConfluencePageId rejects non-page URLs', () => {
  assert.equal(parseConfluencePageId('https://huangjun9081.atlassian.net/wiki/display/ENG/Old+page'), null);
  assert.equal(parseConfluencePageId('https://example.com/some/page'), null);
  assert.equal(parseConfluencePageId(''), null);
  assert.equal(parseConfluencePageId(null), null);
});

test('collectPageIdsFromLinks dedupes and skips junk', () => {
  const links = [
    { object: { url: 'https://x.atlassian.net/wiki/spaces/ENG/pages/111/Plan' } },
    { object: { url: 'https://x.atlassian.net/wiki/spaces/ENG/pages/111/Plan' } }, // dup
    { object: { url: 'https://x.atlassian.net/wiki/pages/222' } },
    { object: { url: 'https://github.com/org/repo' } }, // not Confluence
    { object: {} },
    {},
  ];
  assert.deepEqual(collectPageIdsFromLinks(links).sort(), ['111', '222']);
});

test('pageUrlById keeps the first URL per id', () => {
  const links = [
    { object: { url: 'https://x.atlassian.net/wiki/spaces/ENG/pages/111/Plan' } },
    { object: { url: 'https://x.atlassian.net/wiki/pages/111' } },
  ];
  assert.deepEqual(pageUrlById(links), {
    '111': 'https://x.atlassian.net/wiki/spaces/ENG/pages/111/Plan',
  });
});

test('mapConfluencePage reads lastModified from version.createdAt', () => {
  const p = mapConfluencePage(
    { id: 111, title: 'Release plan', version: { createdAt: '2026-08-01T00:00:00.000Z', number: 3 } },
    'https://x.atlassian.net/wiki/spaces/ENG/pages/111/Plan',
  );
  assert.equal(p.id, '111');
  assert.equal(p.title, 'Release plan');
  assert.equal(p.lastModified, '2026-08-01T00:00:00.000Z');
  assert.equal(p.url, 'https://x.atlassian.net/wiki/spaces/ENG/pages/111/Plan');
});

test('mapConfluencePage without a URL has no url field', () => {
  const p = mapConfluencePage({ id: 222, title: 'Notes', version: { createdAt: '2026-11-20T00:00:00.000Z' } });
  assert.equal('url' in p, false);
});
