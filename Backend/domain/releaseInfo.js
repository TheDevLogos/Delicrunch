'use strict';

function releaseInfo(environment = process.env, pkg = require('../package.json')) {
  const commit = environment.RENDER_GIT_COMMIT
    || environment.GIT_COMMIT
    || environment.RELEASE_SHA
    || environment.COMMIT_SHA
    || '';
  const release = /^[a-f0-9]{7,40}$/i.test(commit) ? commit : 'unknown';
  return {
    service: 'delicrunch-backend',
    version: pkg.version,
    release,
  };
}

module.exports = { releaseInfo };

