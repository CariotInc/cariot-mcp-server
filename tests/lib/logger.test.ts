import { MockInstance, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../../src/lib/logger.js';

describe('logger', () => {
  let writeSpy: MockInstance<typeof process.stderr.write>;
  const originalLevel = process.env.CARIOT_LOG_LEVEL;

  beforeEach(() => {
    writeSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    writeSpy.mockRestore();
    if (originalLevel === undefined) {
      delete process.env.CARIOT_LOG_LEVEL;
    } else {
      process.env.CARIOT_LOG_LEVEL = originalLevel;
    }
  });

  const logAllLevels = (): string[] => {
    logger.debug('debug message');
    logger.info('info message');
    logger.warn('warn message');
    logger.error('error message');
    return writeSpy.mock.calls.map(([line]) => String(line));
  };

  it('outputs debug logs when CARIOT_LOG_LEVEL is debug', () => {
    process.env.CARIOT_LOG_LEVEL = 'debug';

    const lines = logAllLevels();

    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain('[debug] debug message');
  });

  it('defaults to info when CARIOT_LOG_LEVEL is not set', () => {
    delete process.env.CARIOT_LOG_LEVEL;

    const lines = logAllLevels();

    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('[info] info message');
  });

  it('falls back to info when CARIOT_LOG_LEVEL is invalid', () => {
    process.env.CARIOT_LOG_LEVEL = 'verbose';

    expect(logAllLevels()).toHaveLength(3);
  });

  it('outputs only errors when CARIOT_LOG_LEVEL is error', () => {
    process.env.CARIOT_LOG_LEVEL = 'ERROR';

    const lines = logAllLevels();

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('[error] error message');
  });
});
