import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getPackageVersion } from '../../src/lib/version.js';

describe('getPackageVersion', () => {
  it('returns the version in package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf-8'));

    expect(getPackageVersion()).toBe(pkg.version);
  });
});
