import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/**
 * Returns the package version from package.json.
 * Resolved relative to both src/lib and dist/lib, so it works in tests and in the built package.
 */
export function getPackageVersion(): string {
  const pkg = require('../../package.json') as { version: string };
  return pkg.version;
}
