import { FetchClient } from '../lib/http-client.js';
import { logger } from '../lib/logger.js';
import { getDailyReports } from './get-daily-reports.js';
import { DailyReport, DailyReportsQuery } from './types/get-daily-reports.js';

/** Maximum `limit` accepted by GET /api/daily_reports (the API has no pagination) */
export const DAILY_REPORTS_API_MAX_LIMIT = 500;

/** Number of per-day requests running at the same time */
export const DEFAULT_CONCURRENCY = 5;

/**
 * Time budget for fetching all days.
 * Kept below the 30-second MCP tool timeout of Cariot Copilot.
 */
export const DEFAULT_DEADLINE_MS = 25_000;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export type FetchAllDailyReportsQuery = Omit<DailyReportsQuery, 'limit'>;

export interface FetchAllDailyReportsOptions {
  concurrency?: number;
  deadlineMs?: number;
}

export interface FetchAllDailyReportsResult {
  items: DailyReport[];
  /** True when some daily reports in the range may be missing */
  truncated: boolean;
  /** Dates that hit the API limit, failed, or were not fetched before the deadline */
  truncatedDates: string[];
}

type DayResult =
  | { status: 'fulfilled'; items: DailyReport[] }
  | { status: 'rejected'; error: unknown };

/**
 * Fetches all daily reports in the range by splitting it into one request per day.
 *
 * GET /api/daily_reports returns at most 500 items without pagination,
 * so a single request cannot cover a long range with many drivers.
 * When dateFrom or dateTo is missing, the range cannot be split and a single request is made.
 */
export async function fetchAllDailyReports(
  client: FetchClient,
  query: FetchAllDailyReportsQuery,
  options: FetchAllDailyReportsOptions = {},
): Promise<FetchAllDailyReportsResult> {
  const { date_from: dateFrom, date_to: dateTo } = query;

  if (!dateFrom || !dateTo) {
    const response = await getDailyReports(client, {
      ...query,
      limit: DAILY_REPORTS_API_MAX_LIMIT,
    });
    const items = response.items || [];
    return {
      items,
      truncated: items.length >= DAILY_REPORTS_API_MAX_LIMIT,
      truncatedDates: [],
    };
  }

  const dates = listDates(dateFrom, dateTo);
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);
  const deadlineMs = options.deadlineMs ?? DEFAULT_DEADLINE_MS;

  const results: (DayResult | undefined)[] = new Array(dates.length);
  let nextIndex = 0;
  let expired = false;

  const worker = async (): Promise<void> => {
    while (!expired && nextIndex < dates.length) {
      const index = nextIndex++;
      const date = dates[index];
      try {
        const response = await getDailyReports(client, {
          ...query,
          date_from: date,
          date_to: date,
          limit: DAILY_REPORTS_API_MAX_LIMIT,
        });
        results[index] = { status: 'fulfilled', items: response.items || [] };
      } catch (error) {
        results[index] = { status: 'rejected', error };
      }
    }
  };

  let timeoutId: ReturnType<typeof globalThis.setTimeout> | undefined;
  const deadline = new Promise<void>((resolve) => {
    timeoutId = globalThis.setTimeout(resolve, deadlineMs);
  });
  const workers = Array.from({ length: Math.min(concurrency, dates.length) }, () => worker());

  try {
    await Promise.race([Promise.all(workers), deadline]);
  } finally {
    // Stop starting new requests. Requests still running are ignored.
    expired = true;
    globalThis.clearTimeout(timeoutId);
  }

  return summarize(dates, results);
}

const summarize = (
  dates: string[],
  results: (DayResult | undefined)[],
): FetchAllDailyReportsResult => {
  const items: DailyReport[] = [];
  const truncatedDates: string[] = [];
  let fulfilledCount = 0;
  let firstError: unknown;

  dates.forEach((date, index) => {
    const result = results[index];
    if (result?.status === 'fulfilled') {
      fulfilledCount++;
      items.push(...result.items);
      if (result.items.length >= DAILY_REPORTS_API_MAX_LIMIT) {
        truncatedDates.push(date);
      }
      return;
    }
    if (result?.status === 'rejected' && firstError === undefined) {
      firstError = result.error;
    }
    truncatedDates.push(date);
  });

  if (dates.length > 0 && fulfilledCount === 0) {
    // Nothing could be fetched; report as an error rather than an empty result
    throw firstError ?? new Error('Timed out while fetching daily reports');
  }

  if (truncatedDates.length > 0) {
    logger.warn('Daily reports may be incomplete', { truncatedDates });
  }

  return { items, truncated: truncatedDates.length > 0, truncatedDates };
};

/** Lists dates from dateFrom to dateTo (inclusive) as yyyy-MM-dd */
const listDates = (dateFrom: string, dateTo: string): string[] => {
  const from = parseDate(dateFrom);
  const to = parseDate(dateTo);
  const dates: string[] = [];
  for (let time = from; time <= to; time += ONE_DAY_MS) {
    dates.push(new Date(time).toISOString().slice(0, 10));
  }
  return dates;
};

const parseDate = (value: string): number => {
  const time = Date.parse(`${value}T00:00:00Z`);
  // Round-trip check rejects dates that roll over, such as 2026-02-30
  if (
    !DATE_PATTERN.test(value) ||
    Number.isNaN(time) ||
    new Date(time).toISOString().slice(0, 10) !== value
  ) {
    throw new Error(`Invalid date (expected yyyy-MM-dd): ${value}`);
  }
  return time;
};
