import { describe, expect, it, vi } from 'vitest';
import { getDailyReport } from '../../src/api/get-daily-report.js';
import { createMockFetchClient, createMockFetchResponse } from '../helpers/mock-factories.js';

describe('getDailyReport', () => {
  it('requests the report path without repeating the number in the query', async () => {
    const client = createMockFetchClient();
    vi.mocked(client.get).mockResolvedValue(createMockFetchResponse({ rides: [] }));

    await getDailyReport(client, { daily_report_no: 'DR123' });

    expect(client.get).toHaveBeenCalledTimes(1);
    const [url, config] = vi.mocked(client.get).mock.calls[0];
    expect(url).toMatch(/\/daily_reports\/report_no\/DR123$/);
    expect(config?.params).toBeUndefined();
  });

  it('encodes the number so it cannot change the request path', async () => {
    const client = createMockFetchClient();
    vi.mocked(client.get).mockResolvedValue(createMockFetchResponse({ rides: [] }));

    await getDailyReport(client, { daily_report_no: '../../drivers?limit=50#' });

    const [url] = vi.mocked(client.get).mock.calls[0];
    expect(url).toMatch(/\/daily_reports\/report_no\/\.\.%2F\.\.%2Fdrivers%3Flimit%3D50%23$/);
  });
});
