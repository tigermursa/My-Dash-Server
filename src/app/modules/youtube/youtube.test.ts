import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeCategoryName, parseYouTubeUrl } from './youtube.util';

/**
 * Strict YouTube URL parsing: only official hosts/paths with a canonical
 * 11-char video id are accepted; canonical URL + thumbnail are derived
 * from the verified id.
 */

const ID = 'dQw4w9WgXcQ';

test('accepts watch, short, shorts, live and embed URLs', () => {
  const urls = [
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=42s`,
    `http://m.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=abc`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/live/${ID}?feature=share`,
    `https://www.youtube.com/embed/${ID}`,
    `youtu.be/${ID}`,
  ];
  for (const url of urls) {
    const parsed = parseYouTubeUrl(url);
    assert.equal(parsed?.videoId, ID, url);
    assert.equal(parsed?.url, `https://www.youtube.com/watch?v=${ID}`);
    assert.equal(
      parsed?.thumbnailUrl,
      `https://i.ytimg.com/vi/${ID}/maxresdefault.jpg`,
    );
  }
});

test('normalizeCategoryName trims, collapses whitespace and lowercases', () => {
  assert.equal(normalizeCategoryName('  Web   Development '), 'web development');
  assert.equal(normalizeCategoryName('LEARNING'), 'learning');
  assert.equal(normalizeCategoryName('Artificial Intelligence (AI)'), 'artificial intelligence (ai)');
  assert.equal(normalizeCategoryName('Islamic\tLearning\n'), 'islamic learning');
});

test('rejects non-YouTube hosts and lookalikes', () => {
  const urls = [
    `https://vimeo.com/${ID}`,
    `https://youtube.com.evil.example/watch?v=${ID}`,
    `https://notyoutube.com/watch?v=${ID}`,
    `https://evil-youtube.com/watch?v=${ID}`,
  ];
  for (const url of urls) {
    assert.equal(parseYouTubeUrl(url), null, url);
  }
});

test('rejects malformed ids and non-video pages', () => {
  const urls = [
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQextra',
    'https://www.youtube.com/watch',
    'https://www.youtube.com/feed/subscriptions',
    'https://youtu.be/',
    'https://youtu.be/dQw4w9WgXc!',
    'not a url',
    '',
    '   ',
  ];
  for (const url of urls) {
    assert.equal(parseYouTubeUrl(url), null, url);
  }
});

test('rejects non-strings, credentials and odd protocols', () => {
  assert.equal(parseYouTubeUrl(undefined), null);
  assert.equal(parseYouTubeUrl(42), null);
  assert.equal(parseYouTubeUrl({ url: `https://youtu.be/${ID}` }), null);
  assert.equal(
    parseYouTubeUrl(`https://user:pass@www.youtube.com/watch?v=${ID}`),
    null,
  );
  assert.equal(parseYouTubeUrl(`javascript://youtu.be/${ID}`), null);
  assert.equal(
    parseYouTubeUrl(`https://www.youtube.com:8443/watch?v=${ID}`),
    null,
  );
});
