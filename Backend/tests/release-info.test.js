'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { releaseInfo } = require('../domain/releaseInfo');

test('health release metadata identifies the deployed commit without exposing environment values', () => {
  const pkg = { version: '1.9.0' };
  assert.deepEqual(releaseInfo({ RENDER_GIT_COMMIT: '8fa459b1234567890abcdef1234567890abcdef1', SECRET: 'do-not-return' }, pkg), {
    service: 'delicrunch-backend',
    version: '1.9.0',
    release: '8fa459b1234567890abcdef1234567890abcdef1',
  });
  assert.equal(releaseInfo({}, pkg).release, 'unknown');
  assert.equal(releaseInfo({ RENDER_GIT_COMMIT: 'secret-value' }, pkg).release, 'unknown');
});
