import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DAILY_REPORTS_API_MAX_LIMIT,
  fetchAllDailyReports,
} from '../../src/api/fetch-all-daily-reports.js';
import { DailyReport, DailyReportsQuery } from '../../src/api/types/get-daily-reports.js';
import { FetchClient } from '../../src/lib/http-client.js';
import { createMockFetchClient } from '../helpers/mock-factories.js';

vi.mock('../../src/api/get-daily-reports.js', () => ({
  getDailyReports: vi.fn(),
}));

vi.mock('../../src/lib/logger.js', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { getDailyReports } from '../../src/api/get-daily-reports.js';

const createReports = (date: string, count: number): DailyReport[] =>
  Array.from({ length: count }, (_, i) => ({
    daily_report_no: `${date}-${i}`,
    driver_id: `D${i}`,
    driver_name: `Driver ${i}`,
    department: '',
    business_office: '',
    date,
    distance: 10,
    duration: 60,
    vehicles: '',
    start_address: '',
    started_at: 0,
    end_address: '',
    ended_at: 0,
  }));

/** Mocks getDailyReports to return `counts[date]` reports for each day */
const mockReportsPerDay = (counts: Record<string, number>) => {
  vi.mocked(getDailyReports).mockImplementation(async (_client, params: DailyReportsQuery) => ({
    items: createReports(params.date_from!, counts[params.date_from!] ?? 0),
  }));
};

describe('fetchAllDailyReports', () => {
  let client: FetchClient;

  beforeEach(() => {
    vi.clearAllMocks();
    client = createMockFetchClient();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('requests each day with the API max limit and returns all reports in date order', async () => {
    mockReportsPerDay({ '2026-11-01': 300, '2026-11-02': 400, '2026-11-03': 100 });

    const result = await fetchAllDailyReports(client, {
      driver_name: 'Taro',
      date_from: '2026-11-01',
      date_to: '2026-11-03',
    });

    expect(getDailyReports).toHaveBeenCalledTimes(3);
    for (const date of ['2026-11-01', '2026-11-02', '2026-11-03']) {
      expect(getDailyReports).toHaveBeenCalledWith(client, {
        driver_name: 'Taro',
        date_from: date,
        date_to: date,
        limit: DAILY_REPORTS_API_MAX_LIMIT,
      });
    }
    expect(result.items).toHaveLength(800);
    expect(result.items[0].date).toBe('2026-11-01');
    expect(result.items[799].date).toBe('2026-11-03');
    expect(result.truncated).toBe(false);
    expect(result.truncatedDates).toEqual([]);
  });

  it('handles ranges across month and year boundaries', async () => {
    mockReportsPerDay({});

    await fetchAllDailyReports(client, { date_from: '2026-12-31', date_to: '2027-01-01' });

    const dates = vi.mocked(getDailyReports).mock.calls.map(([, params]) => params.date_from);
    expect(dates).toEqual(['2026-12-31', '2027-01-01']);
  });

  it('marks a day as truncated when it reaches the API limit', async () => {
    mockReportsPerDay({ '2026-11-01': 10, '2026-11-02': DAILY_REPORTS_API_MAX_LIMIT });

    const result = await fetchAllDailyReports(client, {
      date_from: '2026-11-01',
      date_to: '2026-11-02',
    });

    expect(result.items).toHaveLength(10 + DAILY_REPORTS_API_MAX_LIMIT);
    expect(result.truncated).toBe(true);
    expect(result.truncatedDates).toEqual(['2026-11-02']);
  });

  it('marks failed days as truncated and keeps the other days', async () => {
    vi.mocked(getDailyReports).mockImplementation(async (_client, params) => {
      if (params.date_from === '2026-11-02') {
        throw new Error('API Error');
      }
      return { items: createReports(params.date_from!, 5) };
    });

    const result = await fetchAllDailyReports(client, {
      date_from: '2026-11-01',
      date_to: '2026-11-03',
    });

    expect(result.items).toHaveLength(10);
    expect(result.truncated).toBe(true);
    expect(result.truncatedDates).toEqual(['2026-11-02']);
  });

  it('throws the first error when every day fails', async () => {
    vi.mocked(getDailyReports).mockRejectedValue(new Error('API Error'));

    await expect(
      fetchAllDailyReports(client, { date_from: '2026-11-01', date_to: '2026-11-02' }),
    ).rejects.toThrow('API Error');
  });

  it('returns the days fetched before the deadline and marks the rest as truncated', async () => {
    vi.useFakeTimers();
    vi.mocked(getDailyReports).mockImplementation((_client, params) => {
      if (params.date_from === '2026-11-01') {
        return Promise.resolve({ items: createReports('2026-11-01', 3) });
      }
      return new Promise(() => {}); // never resolves
    });

    const promise = fetchAllDailyReports(
      client,
      { date_from: '2026-11-01', date_to: '2026-11-04' },
      { concurrency: 2, deadlineMs: 1000 },
    );
    await vi.advanceTimersByTimeAsync(1000);
    const result = await promise;

    expect(result.items).toHaveLength(3);
    expect(result.truncated).toBe(true);
    expect(result.truncatedDates).toEqual(['2026-11-02', '2026-11-03', '2026-11-04']);
    // No new request is started after the deadline
    await vi.advanceTimersByTimeAsync(1000);
    expect(getDailyReports).toHaveBeenCalledTimes(3);
  });

  it('throws when nothing is fetched before the deadline', async () => {
    vi.useFakeTimers();
    vi.mocked(getDailyReports).mockImplementation(() => new Promise(() => {}));

    const promise = fetchAllDailyReports(
      client,
      { date_from: '2026-11-01', date_to: '2026-11-02' },
      { deadlineMs: 1000 },
    );
    const assertion = expect(promise).rejects.toThrow('Timed out while fetching daily reports');
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it('does not exceed the concurrency limit', async () => {
    let running = 0;
    let maxRunning = 0;
    vi.mocked(getDailyReports).mockImplementation(async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 1));
      running--;
      return { items: [] };
    });

    await fetchAllDailyReports(
      client,
      { date_from: '2026-11-01', date_to: '2026-11-30' },
      { concurrency: 3 },
    );

    expect(getDailyReports).toHaveBeenCalledTimes(30);
    expect(maxRunning).toBe(3);
  });

  it('makes a single request when the date range is not specified', async () => {
    vi.mocked(getDailyReports).mockResolvedValue({ items: createReports('2026-11-01', 2) });

    const result = await fetchAllDailyReports(client, { date_from: '2026-11-01' });

    expect(getDailyReports).toHaveBeenCalledTimes(1);
    expect(getDailyReports).toHaveBeenCalledWith(client, {
      date_from: '2026-11-01',
      limit: DAILY_REPORTS_API_MAX_LIMIT,
    });
    expect(result.items).toHaveLength(2);
    expect(result.truncated).toBe(false);
  });

  it('marks a single request as truncated when it reaches the API limit', async () => {
    vi.mocked(getDailyReports).mockResolvedValue({
      items: createReports('2026-11-01', DAILY_REPORTS_API_MAX_LIMIT),
    });

    const result = await fetchAllDailyReports(client, {});

    expect(result.truncated).toBe(true);
    expect(result.truncatedDates).toEqual([]);
  });

  it('returns no reports without calling the API when dateFrom is after dateTo', async () => {
    const result = await fetchAllDailyReports(client, {
      date_from: '2026-11-02',
      date_to: '2026-11-01',
    });

    expect(getDailyReports).not.toHaveBeenCalled();
    expect(result).toEqual({ items: [], truncated: false, truncatedDates: [] });
  });

  it.each(['2026/11/01', '2026-02-30', 'invalid'])('rejects invalid date %s', async (date) => {
    await expect(
      fetchAllDailyReports(client, { date_from: date, date_to: '2026-11-01' }),
    ).rejects.toThrow('Invalid date');
    expect(getDailyReports).not.toHaveBeenCalled();
  });
});
