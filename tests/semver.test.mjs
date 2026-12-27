import assert from 'node:assert/strict';
import test from 'node:test';
import { compareSemver, isValidSemver, parseSemver } from '../src/domain/semver.mjs';

test('parses valid SemVer 2.0.0 strings and rejects invalid formats', () => {
  assert.equal(isValidSemver('1.1.0'), true);
  assert.equal(isValidSemver('0.1.0-alpha.1'), true);
  assert.equal(isValidSemver('2.0.0-rc.1+build.42'), true);

  assert.equal(isValidSemver('v1.0.0'), false);
  assert.equal(isValidSemver('01.0.0'), false);
  assert.equal(isValidSemver('1.0'), false);
  assert.equal(parseSemver(123), null);
});

test('compares release and prerelease versions according to SemVer 2.0.0 precedence', () => {
  assert.ok(compareSemver('1.1.0', '1.0.4') > 0);
  assert.ok(compareSemver('1.0.0', '1.0.0-alpha.1') > 0);
  assert.ok(compareSemver('1.0.0-alpha.2', '1.0.0-alpha.1') > 0);
  assert.ok(compareSemver('1.0.0-beta.1', '1.0.0-alpha.9') > 0);
  assert.ok(compareSemver('1.0.0-alpha.10', '1.0.0-alpha.2') > 0);
  assert.equal(compareSemver('1.0.0+build.1', '1.0.0+build.2'), 0);
});
