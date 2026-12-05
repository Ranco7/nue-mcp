import assert from 'node:assert/strict';
import {test} from 'node:test';
import {recognizeFxUrl, parseFxPayload, renderTweet} from '../lib/fxtwitter.mjs';

test('recognizes equivalent FxTwitter URL forms', () => {
  for (const url of [
    'https://api.fxtwitter.com/example/status/1234567890123456789',
    'https://api.fxtwitter.com/2/status/1234567890123456789',
  ]) {
    assert.equal(recognizeFxUrl(url)?.tweetId, '1234567890123456789');
  }
});

test('extracts a synthetic post without contacting an upstream', () => {
  const parsed = parseFxPayload(JSON.stringify({code: 200, status: {
    id: '1234567890123456789',
    url: 'https://x.com/example/status/1234567890123456789',
    text: 'An example post for the test suite.',
    author: {name: 'Example', screen_name: 'example'},
  }}));
  assert.match(renderTweet(parsed), /An example post for the test suite/);
});
