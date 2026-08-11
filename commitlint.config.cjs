'use strict';

/** @type {import('@commitlint/types').UserConfig} */
module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // Types permitted in this repo
    'type-enum': [
      2,
      'always',
      [
        'feat', // new feature
        'fix', // bug fix
        'refactor', // code change that is neither fix nor feature
        'perf', // performance improvement
        'test', // adding or updating tests
        'docs', // documentation only
        'chore', // build process, tooling, dependencies
        'ci', // CI/CD configuration
        'revert', // revert a previous commit
      ],
    ],
    'subject-case': [2, 'always', 'lower-case'],
    'header-max-length': [2, 'always', 100],
  },
};
