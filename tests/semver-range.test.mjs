import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isValidSemverRange,
  maxSatisfying,
  parseSemverRange,
  satisfiesAllRanges,
  satisfiesRange,
} from '../src/domain/semver-range.mjs';

test('validates syntax and rejects malformed SemVer ranges', () => {
  assert.equal(isValidSemverRange('>=1.0.4,<1.1'), true);
  assert.equal(isValidSemverRange('^1.2.3'), true);
  assert.equal(isValidSemverRange('~0.2.0'), true);
  assert.equal(isValidSemverRange('1.x || >=2.0.0 <3.0.0'), true);
  assert.equal(isValidSemverRange('==2.2.0'), true);
  assert.equal(isValidSemverRange('*'), true);

  assert.equal(isValidSemverRange(''), false);
  assert.equal(isValidSemverRange('   '), false);
  assert.equal(isValidSemverRange('>=invalid'), false);
  assert.equal(isValidSemverRange('!=1.x'), false);
  assert.equal(isValidSemverRange('>=1.0.0 || '), false);
  assert.throws(() => parseSemverRange('bad-version'));
});

test('evaluates exact, comparator, partial minor bounds, and inequality ranges', () => {
  assert.equal(satisfiesRange('1.0.4', '==1.0.4'), true);
  assert.equal(satisfiesRange('1.0.3', '==1.0.4'), false);
  assert.equal(satisfiesRange('1.0.4', '!=1.0.3'), true);
  assert.equal(satisfiesRange('1.0.3', '!=1.0.3'), false);

  // Critical real-world KronMCP -> Agnara constraint: ">=1.0.4,<1.1"
  assert.equal(satisfiesRange('1.0.4', '>=1.0.4,<1.1'), true);
  assert.equal(satisfiesRange('1.0.9', '>=1.0.4,<1.1'), true);
  assert.equal(satisfiesRange('1.0.3', '>=1.0.4,<1.1'), false);
  assert.equal(satisfiesRange('1.1.0', '>=1.0.4,<1.1'), false);
  assert.equal(satisfiesRange('1.1.0-alpha.1', '>=1.0.4,<1.1'), false);

  // Partial <= and > bounds
  assert.equal(satisfiesRange('1.1.9', '<=1.1'), true);
  assert.equal(satisfiesRange('1.2.0', '<=1.1'), false);
  assert.equal(satisfiesRange('1.2.0', '>1.1'), true);
  assert.equal(satisfiesRange('1.1.9', '>1.1'), false);
});

test('evaluates caret, tilde, wildcard, and OR union ranges', () => {
  assert.equal(satisfiesRange('1.9.5', '^1.2.3'), true);
  assert.equal(satisfiesRange('2.0.0', '^1.2.3'), false);
  assert.equal(satisfiesRange('0.2.9', '^0.2.3'), true);
  assert.equal(satisfiesRange('0.3.0', '^0.2.3'), false);
  assert.equal(satisfiesRange('0.0.3', '^0.0.3'), true);
  assert.equal(satisfiesRange('0.0.4', '^0.0.3'), false);

  assert.equal(satisfiesRange('1.2.9', '~1.2.3'), true);
  assert.equal(satisfiesRange('1.3.0', '~1.2.3'), false);
  assert.equal(satisfiesRange('1.4.0', '1.x'), true);
  assert.equal(satisfiesRange('2.0.0', '1.x'), false);

  assert.equal(satisfiesRange('1.0.5', '^1.0.0 || ^2.0.0'), true);
  assert.equal(satisfiesRange('2.3.0', '^1.0.0 || ^2.0.0'), true);
  assert.equal(satisfiesRange('3.0.0', '^1.0.0 || ^2.0.0'), false);
});

test('handles prereleases safely and resolves maxSatisfying with stable preference', () => {
  assert.equal(satisfiesRange('0.1.0-alpha.1', '>=0.1.0-alpha.1,<0.2.0'), true);
  assert.equal(satisfiesRange('0.1.0-alpha.1', '>=0.1.0,<0.2.0'), false);
  assert.equal(
    satisfiesRange('0.1.0-alpha.1', '>=0.0.0,<0.2.0', { includePrerelease: true }),
    true,
  );

  assert.equal(
    satisfiesAllRanges('1.0.4', ['>=1.0.0,<2.0.0', '>=1.0.4,<1.1', '!=1.0.2']),
    true,
  );
  assert.equal(
    satisfiesAllRanges('1.0.4', ['>=1.0.0,<1.0.4', '>=1.0.4,<1.1']),
    false,
  );

  const versions = ['1.0.0', '1.0.4', '1.1.0-alpha.1', '1.1.0', '2.0.0'];
  assert.equal(maxSatisfying(versions, '>=1.0.0,<2.0.0'), '1.1.0');
  assert.equal(maxSatisfying(versions, ['>=1.0.0,<2.0.0', '>=1.0.4,<1.1']), '1.0.4');
  assert.equal(maxSatisfying(['0.1.0-alpha.1'], '>=0.1.0-alpha.1,<1.0.0'), '0.1.0-alpha.1');
  assert.equal(maxSatisfying(versions, '>=3.0.0'), null);
});
