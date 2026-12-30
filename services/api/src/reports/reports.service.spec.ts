import { ConfigService } from '@nestjs/config';
import { ReportsService } from './reports.service';
import { WorkerUnavailableError } from '../shared/errors/domain-errors';

describe('ReportsService', () => {
  const config = {
    getOrThrow: jest.fn().mockReturnValue('http://worker:8000'),
  } as unknown as ConfigService;

  let service: ReportsService;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    service = new ReportsService(config);
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('posts the requested format to the worker and returns the envelope', async () => {
    const envelope = { reportId: 'r1', format: 'json', metrics: { totalTasks: 0 } };
    fetchMock.mockResolvedValue({ ok: true, json: async () => envelope });

    const result = await service.generate('json');

    expect(result).toEqual(envelope);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://worker:8000/reports');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
    expect(init.body).toBe(JSON.stringify({ format: 'json' }));
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('reads the latest summary with the requested format query string', async () => {
    const envelope = { reportId: 'r2', format: 'csv' };
    fetchMock.mockResolvedValue({ ok: true, json: async () => envelope });

    const result = await service.latest('csv');

    expect(result).toEqual(envelope);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://worker:8000/reports/summary?format=csv');
    expect(init.method).toBe('GET');
  });

  it('maps a non-2xx worker response to WORKER_UNAVAILABLE', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });

    await expect(service.generate('json')).rejects.toBeInstanceOf(WorkerUnavailableError);
  });

  it('maps a network failure to WORKER_UNAVAILABLE', async () => {
    fetchMock.mockRejectedValue(new Error('connect ECONNREFUSED'));

    await expect(service.latest('json')).rejects.toBeInstanceOf(WorkerUnavailableError);
  });
});
