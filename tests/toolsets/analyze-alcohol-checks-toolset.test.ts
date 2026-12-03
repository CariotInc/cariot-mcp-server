import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CariotApiAuthProvider } from '../../src/lib/auth-provider.js';
import { FetchClient } from '../../src/lib/http-client.js';
import { analyzeAlcoholChecksTool } from '../../src/toolsets/analyze-alcohol-checks-toolset.js';
import { formatConfig } from '../../src/toolsets/base-toolset.js';
import { createMockAuthProvider, createMockFetchClient } from '../helpers/mock-factories.js';

vi.mock('../../src/api/get-daily-reports.js', () => ({
  getDailyReports: vi.fn(),
}));

import { getDailyReports } from '../../src/api/get-daily-reports.js';

describe('AnalyzeAlcoholChecksToolset', () => {
  let registration: {
    name: string;
    config: ReturnType<typeof formatConfig>;
    handler: ReturnType<typeof analyzeAlcoholChecksTool.handler>;
  };
  let mockAuthProvider: CariotApiAuthProvider;
  let mockClient: FetchClient;

  beforeEach(() => {
    mockAuthProvider = createMockAuthProvider();
    mockClient = createMockFetchClient();
    registration = {
      name: analyzeAlcoholChecksTool.name,
      config: formatConfig(analyzeAlcoholChecksTool.config),
      handler: analyzeAlcoholChecksTool.handler(mockAuthProvider),
    };
    vi.mocked(mockAuthProvider.getAuthedClient).mockReturnValue(mockClient);
    vi.clearAllMocks();
  });

  describe('handler', () => {
    it('should return formatted response with alcohol check analysis', async () => {
      const mockResponse = {
        items: [
          {
            daily_report_no: 'DR001',
            driver_id: 'D001',
            driver_name: 'Test Driver',
            department: 'Dept A',
            business_office: 'Office A',
            date: '2024-01-01',
            distance: 100,
            duration: 3600,
            vehicles: 'V001',
            start_address: 'Start Address',
            started_at: 1704067200,
            end_address: 'End Address',
            ended_at: 1704124800,
            alcohol_checks: {
              before_check_datetime: 1704067100,
              before_check_on_alcohol: false,
              after_check_datetime: 1704124900,
              after_check_on_alcohol: false,
            },
          },
          {
            daily_report_no: 'DR002',
            driver_id: 'D002',
            driver_name: 'Test Driver 2',
            department: 'Dept B',
            business_office: 'Office B',
            date: '2024-01-02',
            distance: 150,
            duration: 7200,
            vehicles: 'V002',
            start_address: 'Start Address 2',
            started_at: 1704153600,
            end_address: 'End Address 2',
            ended_at: 1704211200,
            alcohol_checks: {
              before_check_datetime: 1704153500,
              before_check_on_alcohol: true,
              after_check_datetime: 1704211300,
              after_check_on_alcohol: false,
            },
          },
        ],
      };

      vi.mocked(getDailyReports).mockImplementation(async (_client, params) => ({
        items: mockResponse.items.filter((item) => item.date === params.date_from),
      }));

      const result = await registration.handler({
        dateFrom: '2024-01-01',
        dateTo: '2024-01-02',
      });

      // The range is fetched one day at a time with the API max limit
      expect(getDailyReports).toHaveBeenCalledTimes(2);
      for (const date of ['2024-01-01', '2024-01-02']) {
        expect(getDailyReports).toHaveBeenCalledWith(mockClient, {
          driver_name: undefined,
          date_from: date,
          date_to: date,
          limit: 500,
        });
      }

      expect(result.content[0].type).toBe('text');
      const parsed = JSON.parse((result.content[0] as { text: string }).text);
      expect(parsed).toMatchObject({
        total_reports: 2,
        checked_reports: 2,
        check_rate: '100%',
        total_violations: 1,
        violation_rate: '50%',
        truncated: false,
        truncated_dates: [],
        issue_reports: 1,
      });
      // Only the violation report is listed
      expect(parsed.checks.map((c: { daily_report_no: string }) => c.daily_report_no)).toEqual([
        'DR002',
      ]);
    });

    it('should return analysis with complete check status', async () => {
      const mockResponse = {
        items: [
          {
            daily_report_no: 'DR001',
            driver_id: 'D001',
            driver_name: 'Test Driver',
            department: 'Dept A',
            business_office: 'Office A',
            date: '2024-01-01',
            distance: 100,
            duration: 3600,
            vehicles: 'V001',
            start_address: 'Start Address',
            started_at: 1704067200,
            end_address: 'End Address',
            ended_at: 1704124800,
            alcohol_checks: {
              before_check_datetime: 1704067100,
              before_check_on_alcohol: false,
              after_check_datetime: 1704124900,
              after_check_on_alcohol: false,
            },
          },
        ],
      };

      vi.mocked(getDailyReports).mockResolvedValue(mockResponse);

      const result = await registration.handler({});

      const text = (result.content[0] as { text: string }).text;
      const parsed = JSON.parse(text);
      expect(parsed.checked_reports).toBe(1);
      expect(parsed.total_violations).toBe(0);
      expect(parsed.check_rate).toBe('100%');
      // A checked report without violation is not listed in checks
      expect(parsed.issue_reports).toBe(0);
      expect(parsed.checks).toEqual([]);
    });

    it('should return analysis with incomplete check status', async () => {
      const mockResponse = {
        items: [
          {
            daily_report_no: 'DR001',
            driver_id: 'D001',
            driver_name: 'Test Driver',
            department: 'Dept A',
            business_office: 'Office A',
            date: '2024-01-01',
            distance: 100,
            duration: 3600,
            vehicles: 'V001',
            start_address: 'Start Address',
            started_at: 1704067200,
            end_address: 'End Address',
            ended_at: 1704124800,
            alcohol_checks: {
              before_check_datetime: 1704067100,
              before_check_on_alcohol: false,
            },
          },
        ],
      };

      vi.mocked(getDailyReports).mockResolvedValue(mockResponse);

      const result = await registration.handler({});

      const text = (result.content[0] as { text: string }).text;
      const parsed = JSON.parse(text);
      expect(parsed.checks[0].has_checked).toBe(false);
      expect(parsed.checks[0].has_driven).toBe(true);
    });

    it('should return analysis with no check status', async () => {
      const mockResponse = {
        items: [
          {
            daily_report_no: 'DR001',
            driver_id: 'D001',
            driver_name: 'Test Driver',
            department: 'Dept A',
            business_office: 'Office A',
            date: '2024-01-01',
            distance: 100,
            duration: 3600,
            vehicles: 'V001',
            start_address: 'Start Address',
            started_at: 1704067200,
            end_address: 'End Address',
            ended_at: 1704124800,
          },
        ],
      };

      vi.mocked(getDailyReports).mockResolvedValue(mockResponse);

      const result = await registration.handler({});

      const text = (result.content[0] as { text: string }).text;
      const parsed = JSON.parse(text);
      expect(parsed.checks[0].has_checked).toBe(false);
      expect(parsed.checks[0].has_driven).toBe(true);
      expect(parsed.checked_reports).toBe(0);
    });

    it('should detect violations when on_alcohol is true', async () => {
      const mockResponse = {
        items: [
          {
            daily_report_no: 'DR001',
            driver_id: 'D001',
            driver_name: 'Test Driver',
            department: 'Dept A',
            business_office: 'Office A',
            date: '2024-01-01',
            distance: 100,
            duration: 3600,
            vehicles: 'V001',
            start_address: 'Start Address',
            started_at: 1704067200,
            end_address: 'End Address',
            ended_at: 1704124800,
            alcohol_checks: {
              before_check_datetime: 1704067100,
              before_check_on_alcohol: true,
              after_check_datetime: 1704124900,
              after_check_on_alcohol: false,
            },
          },
        ],
      };

      vi.mocked(getDailyReports).mockResolvedValue(mockResponse);

      const result = await registration.handler({});

      const text = (result.content[0] as { text: string }).text;
      const parsed = JSON.parse(text);
      expect(parsed.checks[0].has_violation).toBe(true);
      expect(parsed.checks[0].has_driven).toBe(true);
      expect(parsed.total_violations).toBe(1);
    });

    it('should calculate check rate correctly for past dates', async () => {
      const mockResponse = {
        items: [
          {
            daily_report_no: 'DR001',
            driver_id: 'D001',
            driver_name: 'Test Driver',
            department: 'Dept A',
            business_office: 'Office A',
            date: '2024-01-01', // Past date
            distance: 100,
            duration: 3600,
            vehicles: 'V001',
            start_address: 'Start Address',
            started_at: 1704067200,
            end_address: 'End Address',
            ended_at: 1704124800,
            alcohol_checks: {
              before_check_datetime: 1704067100,
              before_check_on_alcohol: false,
              after_check_datetime: 1704124900,
              after_check_on_alcohol: false,
            },
          },
          {
            daily_report_no: 'DR002',
            driver_id: 'D002',
            driver_name: 'Test Driver 2',
            department: 'Dept B',
            business_office: 'Office B',
            date: '2024-01-02', // Past date
            distance: 150,
            duration: 7200,
            vehicles: 'V002',
            start_address: 'Start Address 2',
            started_at: 1704153600,
            end_address: 'End Address 2',
            ended_at: 1704211200,
            alcohol_checks: {
              before_check_datetime: 1704153500,
              before_check_on_alcohol: false,
              // Missing after check
            },
          },
        ],
      };

      vi.mocked(getDailyReports).mockResolvedValue(mockResponse);

      const result = await registration.handler({});

      const text = (result.content[0] as { text: string }).text;
      const parsed = JSON.parse(text);

      // Both reports have driving
      expect(parsed.total_reports).toBe(2);
      // Only first report has both checks
      expect(parsed.checked_reports).toBe(1);
      expect(parsed.check_rate).toBe('50%');

      // Only the not-checked report is listed
      expect(parsed.issue_reports).toBe(1);
      expect(parsed.checks).toHaveLength(1);
      expect(parsed.checks[0].daily_report_no).toBe('DR002');
      expect(parsed.checks[0].has_checked).toBe(false);
      expect(parsed.checks[0].has_driven).toBe(true);
    });

    it('should handle reports without driving activity', async () => {
      const mockResponse = {
        items: [
          {
            daily_report_no: 'DR001',
            driver_id: 'D001',
            driver_name: 'Test Driver',
            department: 'Dept A',
            business_office: 'Office A',
            date: '2024-01-01',
            distance: 0,
            duration: 0,
            vehicles: 'V001',
            start_address: 'Start Address',
            started_at: 1704067200,
            end_address: 'End Address',
            ended_at: 1704124800,
          },
        ],
      };

      vi.mocked(getDailyReports).mockResolvedValue(mockResponse);

      const result = await registration.handler({});

      const text = (result.content[0] as { text: string }).text;
      const parsed = JSON.parse(text);

      expect(parsed.total_reports).toBe(1);
      expect(parsed.check_rate).toBe('N/A');
      // A report without driving is not listed in checks
      expect(parsed.issue_reports).toBe(0);
      expect(parsed.checks).toEqual([]);
    });

    it('should mark as not checked when only after check exists for past date', async () => {
      const mockResponse = {
        items: [
          {
            daily_report_no: 'DR001',
            driver_id: 'D001',
            driver_name: 'Test Driver',
            department: 'Dept A',
            business_office: 'Office A',
            date: '2024-01-01',
            distance: 100,
            duration: 3600,
            vehicles: 'V001',
            start_address: 'Start Address',
            started_at: 1704067200,
            end_address: 'End Address',
            ended_at: 1704124800,
            alcohol_checks: {
              after_check_datetime: 1704124900,
              after_check_on_alcohol: false,
            },
          },
        ],
      };

      vi.mocked(getDailyReports).mockResolvedValue(mockResponse);

      const result = await registration.handler({});

      const text = (result.content[0] as { text: string }).text;
      const parsed = JSON.parse(text);

      expect(parsed.checks[0].has_checked).toBe(false);
      expect(parsed.checks[0].has_driven).toBe(true);
      expect(parsed.checked_reports).toBe(0);
      expect(parsed.check_rate).toBe('0%');
    });

    it('should mark as not checked when no checks exist for past date with driving', async () => {
      const mockResponse = {
        items: [
          {
            daily_report_no: 'DR001',
            driver_id: 'D001',
            driver_name: 'Test Driver',
            department: 'Dept A',
            business_office: 'Office A',
            date: '2024-01-01',
            distance: 100,
            duration: 3600,
            vehicles: 'V001',
            start_address: 'Start Address',
            started_at: 1704067200,
            end_address: 'End Address',
            ended_at: 1704124800,
          },
        ],
      };

      vi.mocked(getDailyReports).mockResolvedValue(mockResponse);

      const result = await registration.handler({});

      const text = (result.content[0] as { text: string }).text;
      const parsed = JSON.parse(text);

      expect(parsed.checks[0].has_checked).toBe(false);
      expect(parsed.checks[0].has_driven).toBe(true);
      expect(parsed.checked_reports).toBe(0);
      expect(parsed.check_rate).toBe('0%');
    });

    it('should mark as checked when before check exists for today', async () => {
      const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
      const mockResponse = {
        items: [
          {
            daily_report_no: 'DR001',
            driver_id: 'D001',
            driver_name: 'Test Driver',
            department: 'Dept A',
            business_office: 'Office A',
            date: today,
            distance: 100,
            duration: 3600,
            vehicles: 'V001',
            start_address: 'Start Address',
            started_at: Math.floor(Date.now() / 1000),
            end_address: 'End Address',
            ended_at: Math.floor(Date.now() / 1000) + 3600,
            alcohol_checks: {
              before_check_datetime: Math.floor(Date.now() / 1000) - 100,
              before_check_on_alcohol: false,
            },
          },
        ],
      };

      vi.mocked(getDailyReports).mockResolvedValue(mockResponse);

      const result = await registration.handler({});

      const text = (result.content[0] as { text: string }).text;
      const parsed = JSON.parse(text);

      expect(parsed.checked_reports).toBe(1);
      expect(parsed.check_rate).toBe('100%');
      expect(parsed.checks).toEqual([]);
    });

    it('should mark as not checked when no before check exists for today', async () => {
      const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
      const mockResponse = {
        items: [
          {
            daily_report_no: 'DR001',
            driver_id: 'D001',
            driver_name: 'Test Driver',
            department: 'Dept A',
            business_office: 'Office A',
            date: today,
            distance: 100,
            duration: 3600,
            vehicles: 'V001',
            start_address: 'Start Address',
            started_at: Math.floor(Date.now() / 1000),
            end_address: 'End Address',
            ended_at: Math.floor(Date.now() / 1000) + 3600,
          },
        ],
      };

      vi.mocked(getDailyReports).mockResolvedValue(mockResponse);

      const result = await registration.handler({});

      const text = (result.content[0] as { text: string }).text;
      const parsed = JSON.parse(text);

      expect(parsed.checks[0].has_checked).toBe(false);
      expect(parsed.checks[0].has_driven).toBe(true);
      expect(parsed.checked_reports).toBe(0);
      expect(parsed.check_rate).toBe('0%');
    });

    it('should return empty response when no reports found', async () => {
      const mockResponse = {
        items: [],
      };

      vi.mocked(getDailyReports).mockResolvedValue(mockResponse);

      const result = await registration.handler({});

      expect(result.content[0].text).toBe('API call successful but no daily reports found.');
    });

    it('should calculate violation rate based on checked reports only', async () => {
      const mockResponse = {
        items: [
          {
            daily_report_no: 'DR001',
            driver_id: 'D001',
            driver_name: 'Test Driver',
            department: 'Dept A',
            business_office: 'Office A',
            date: '2024-01-01',
            distance: 100,
            duration: 3600,
            vehicles: 'V001',
            start_address: 'Start Address',
            started_at: 1704067200,
            end_address: 'End Address',
            ended_at: 1704124800,
            alcohol_checks: {
              before_check_datetime: 1704067100,
              before_check_on_alcohol: true, // Violation
              after_check_datetime: 1704124900,
              after_check_on_alcohol: false,
            },
          },
          {
            daily_report_no: 'DR002',
            driver_id: 'D002',
            driver_name: 'Test Driver 2',
            department: 'Dept B',
            business_office: 'Office B',
            date: '2024-01-02',
            distance: 150,
            duration: 7200,
            vehicles: 'V002',
            start_address: 'Start Address 2',
            started_at: 1704153600,
            end_address: 'End Address 2',
            ended_at: 1704211200,
            alcohol_checks: {
              before_check_datetime: 1704153500,
              before_check_on_alcohol: false, // No violation
              after_check_datetime: 1704211300,
              after_check_on_alcohol: false,
            },
          },
          {
            daily_report_no: 'DR003',
            driver_id: 'D003',
            driver_name: 'Test Driver 3',
            department: 'Dept C',
            business_office: 'Office C',
            date: '2024-01-03',
            distance: 200,
            duration: 5400,
            vehicles: 'V003',
            start_address: 'Start Address 3',
            started_at: 1704240000,
            end_address: 'End Address 3',
            ended_at: 1704297600,
            // No alcohol checks - not checked
          },
        ],
      };

      vi.mocked(getDailyReports).mockResolvedValue(mockResponse);

      const result = await registration.handler({});

      const text = (result.content[0] as { text: string }).text;
      const parsed = JSON.parse(text);

      // 3 reports total, 3 driven, 2 checked, 1 violation
      expect(parsed.total_reports).toBe(3);
      expect(parsed.checked_reports).toBe(2);
      expect(parsed.total_violations).toBe(1);
      // Violation rate should be 1/2 = 50% (based on checked reports, not driven reports)
      expect(parsed.violation_rate).toBe('50%');
      // Check rate should be 2/3 = 66.67% → rounded to 67% (checked/driven)
      expect(parsed.check_rate).toBe('67%');
    });

    it('should return N/A for violation rate when no reports are checked', async () => {
      const mockResponse = {
        items: [
          {
            daily_report_no: 'DR001',
            driver_id: 'D001',
            driver_name: 'Test Driver',
            department: 'Dept A',
            business_office: 'Office A',
            date: '2024-01-01',
            distance: 100,
            duration: 3600,
            vehicles: 'V001',
            start_address: 'Start Address',
            started_at: 1704067200,
            end_address: 'End Address',
            ended_at: 1704124800,
            // No alcohol checks
          },
        ],
      };

      vi.mocked(getDailyReports).mockResolvedValue(mockResponse);

      const result = await registration.handler({});

      const text = (result.content[0] as { text: string }).text;
      const parsed = JSON.parse(text);

      expect(parsed.checked_reports).toBe(0);
      expect(parsed.total_violations).toBe(0);
      expect(parsed.violation_rate).toBe('N/A');
    });

    describe('fetching all reports in the range', () => {
      /** Creates driven reports; the first `notChecked` of them have no alcohol checks */
      const createReports = (date: string, count: number, notChecked = 0) =>
        Array.from({ length: count }, (_, i) => ({
          daily_report_no: `${date}-${i}`,
          driver_id: `D${i}`,
          driver_name: `Driver ${i}`,
          department: '',
          business_office: '',
          date,
          distance: 100,
          duration: 3600,
          vehicles: '',
          start_address: '',
          started_at: 0,
          end_address: '',
          ended_at: 0,
          alcohol_checks:
            i < notChecked
              ? undefined
              : {
                  before_check_datetime: 1,
                  before_check_on_alcohol: false,
                  after_check_datetime: 2,
                  after_check_on_alcohol: false,
                },
        }));

      const parse = (result: Awaited<ReturnType<typeof registration.handler>>) =>
        JSON.parse((result.content[0] as { text: string }).text);

      it('should aggregate all reports even when the range exceeds the API limit', async () => {
        // 3 days x 300 reports = 900 reports, more than the API limit of 500 per request
        vi.mocked(getDailyReports).mockImplementation(async (_client, params) => ({
          items: createReports(params.date_from!, 300, 30),
        }));

        const parsed = parse(
          await registration.handler({ dateFrom: '2024-01-01', dateTo: '2024-01-03' }),
        );

        expect(parsed.total_reports).toBe(900);
        expect(parsed.checked_reports).toBe(810);
        expect(parsed.check_rate).toBe('90%');
        expect(parsed.truncated).toBe(false);
        expect(parsed.truncated_dates).toEqual([]);
      });

      it('should return truncated: true when a day reaches the API limit', async () => {
        vi.mocked(getDailyReports).mockImplementation(async (_client, params) => ({
          items: createReports(params.date_from!, params.date_from === '2024-01-02' ? 500 : 10),
        }));

        const parsed = parse(
          await registration.handler({ dateFrom: '2024-01-01', dateTo: '2024-01-03' }),
        );

        expect(parsed.total_reports).toBe(520);
        expect(parsed.truncated).toBe(true);
        expect(parsed.truncated_dates).toEqual(['2024-01-02']);
      });

      it('should return truncated: true when a day fails to be fetched', async () => {
        vi.mocked(getDailyReports).mockImplementation(async (_client, params) => {
          if (params.date_from === '2024-01-01') {
            throw new Error('API Error');
          }
          return { items: createReports(params.date_from!, 10) };
        });

        const parsed = parse(
          await registration.handler({ dateFrom: '2024-01-01', dateTo: '2024-01-02' }),
        );

        expect(parsed.total_reports).toBe(10);
        expect(parsed.truncated).toBe(true);
        expect(parsed.truncated_dates).toEqual(['2024-01-01']);
      });

      it('should return the summary with truncated: true even when no reports were fetched', async () => {
        vi.mocked(getDailyReports).mockImplementation(async (_client, params) => {
          if (params.date_from === '2024-01-01') {
            throw new Error('API Error');
          }
          return { items: [] };
        });

        const parsed = parse(
          await registration.handler({ dateFrom: '2024-01-01', dateTo: '2024-01-02' }),
        );

        expect(parsed.total_reports).toBe(0);
        expect(parsed.truncated).toBe(true);
        expect(parsed.truncated_dates).toEqual(['2024-01-01']);
      });

      it('should list up to 20 issue reports by default', async () => {
        vi.mocked(getDailyReports).mockResolvedValue({
          items: createReports('2024-01-01', 50, 30),
        });

        const parsed = parse(await registration.handler({}));

        expect(parsed.total_reports).toBe(50);
        expect(parsed.issue_reports).toBe(30);
        expect(parsed.checks).toHaveLength(20);
        expect(parsed.checks.every((c: { has_checked: boolean }) => !c.has_checked)).toBe(true);
      });

      it('should use limit only for the number of listed issue reports', async () => {
        vi.mocked(getDailyReports).mockResolvedValue({
          items: createReports('2024-01-01', 50, 30),
        });

        const parsed = parse(await registration.handler({ limit: 5 }));

        expect(parsed.total_reports).toBe(50);
        expect(parsed.checked_reports).toBe(20);
        expect(parsed.issue_reports).toBe(30);
        expect(parsed.checks).toHaveLength(5);
        // limit is not passed to the API
        expect(getDailyReports).toHaveBeenCalledWith(mockClient, {
          driver_name: undefined,
          date_from: undefined,
          date_to: undefined,
          limit: 500,
        });
      });
    });

    describe('rates with reports that were not driven', () => {
      type Checks = {
        before_check_datetime?: number;
        before_check_on_alcohol?: boolean;
        after_check_datetime?: number;
        after_check_on_alcohol?: boolean;
      };
      const BOTH_CHECKS: Checks = {
        before_check_datetime: 1,
        before_check_on_alcohol: false,
        after_check_datetime: 2,
        after_check_on_alcohol: false,
      };

      const createReport = (
        no: string,
        driven: boolean,
        alcoholChecks?: Checks,
      ): Record<string, unknown> => ({
        daily_report_no: no,
        driver_id: 'D001',
        driver_name: 'Test Driver',
        department: '',
        business_office: '',
        date: '2024-01-01',
        distance: driven ? 100 : 0,
        duration: driven ? 3600 : 0,
        vehicles: '',
        start_address: '',
        started_at: 0,
        end_address: '',
        ended_at: 0,
        alcohol_checks: alcoholChecks,
      });

      const analyze = async (reports: Record<string, unknown>[]) => {
        vi.mocked(getDailyReports).mockResolvedValue({
          items: reports,
        } as unknown as Awaited<ReturnType<typeof getDailyReports>>);
        const result = await registration.handler({});
        return JSON.parse((result.content[0] as { text: string }).text);
      };

      const notDriven = (count: number) =>
        Array.from({ length: count }, (_, i) => createReport(`ND${i}`, false));

      it('should not exceed 100% when driven and not driven reports are mixed', async () => {
        const parsed = await analyze([createReport('DR1', true, BOTH_CHECKS), ...notDriven(1)]);

        expect(parsed.total_reports).toBe(2);
        expect(parsed.checked_reports).toBe(1);
        expect(parsed.check_rate).toBe('100%');
      });

      it('should show a missing check on a driven day despite not driven reports', async () => {
        const parsed = await analyze([createReport('DR1', true), ...notDriven(1)]);

        expect(parsed.checked_reports).toBe(0);
        expect(parsed.check_rate).toBe('0%');
        expect(parsed.issue_reports).toBe(1);
      });

      it('should not dilute the check rate with many not driven reports', async () => {
        const parsed = await analyze([createReport('DR1', true), ...notDriven(3)]);

        expect(parsed.checked_reports).toBe(0);
        expect(parsed.check_rate).toBe('0%');
      });

      it('should calculate the violation rate from driven reports only', async () => {
        const parsed = await analyze([
          createReport('DR1', true, { ...BOTH_CHECKS, before_check_on_alcohol: true }),
          ...notDriven(3),
        ]);

        expect(parsed.checked_reports).toBe(1);
        expect(parsed.total_violations).toBe(1);
        expect(parsed.violation_rate).toBe('100%');
      });

      it('should return N/A for both rates when no report was driven', async () => {
        const parsed = await analyze(notDriven(3));

        expect(parsed.total_reports).toBe(3);
        expect(parsed.check_rate).toBe('N/A');
        expect(parsed.violation_rate).toBe('N/A');
      });

      it('should not count alcohol detected on a not driven day in the rates', async () => {
        const parsed = await analyze([
          createReport('DR1', true, BOTH_CHECKS),
          createReport('ND1', false, { before_check_datetime: 1, before_check_on_alcohol: true }),
        ]);

        expect(parsed.total_violations).toBe(0);
        expect(parsed.violation_rate).toBe('0%');
        // It is still listed so that it can be reported separately
        expect(parsed.issue_reports).toBe(1);
        expect(parsed.checks.map((c: { daily_report_no: string }) => c.daily_report_no)).toEqual([
          'ND1',
        ]);
      });

      it('should count a violation in an incomplete driven report in total_violations only', async () => {
        const parsed = await analyze([
          createReport('DR1', true, BOTH_CHECKS),
          // Driven on a past date with only the before check, which detected alcohol
          createReport('DR2', true, { before_check_datetime: 1, before_check_on_alcohol: true }),
        ]);

        expect(parsed.checked_reports).toBe(1);
        expect(parsed.total_violations).toBe(1);
        expect(parsed.violation_rate).toBe('0%');
        expect(parsed.issue_reports).toBe(1);
      });
    });

    it('should return error response on API failure', async () => {
      const error = new Error('API Error');
      vi.mocked(getDailyReports).mockRejectedValue(error);

      const result = await registration.handler({});

      expect(result.content[0].text).toBe('Failed to retrieve data: API Error');
    });
  });

  describe('configuration', () => {
    it('should have correct tool name', () => {
      expect(registration.name).toBe('analyze_alcohol_checks');
    });

    it('should have correct title and description', () => {
      expect(registration.config.title).toBe('Analyze Alcohol Checks / アルコールチェック分析');
      expect(registration.config.description).toContain('check rate');
      expect(registration.config.description).toContain('チェック率');
    });
  });
});
