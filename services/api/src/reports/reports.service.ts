import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WorkerUnavailableError } from '../shared/errors/domain-errors';

export type ReportFormat = 'json' | 'csv';

@Injectable()
export class ReportsService {
  constructor(private readonly config: ConfigService) {}

  generate(format: ReportFormat): Promise<unknown> {
    return this.request('/reports', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ format }),
    });
  }

  latest(format: ReportFormat): Promise<unknown> {
    return this.request(`/reports/summary?format=${encodeURIComponent(format)}`, { method: 'GET' });
  }

  private async request(path: string, init: RequestInit): Promise<unknown> {
    try {
      const baseUrl = this.config.getOrThrow<string>('WORKER_URL');
      const response = await fetch(`${baseUrl}${path}`, {
        ...init,
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) throw new WorkerUnavailableError();
      return await response.json();
    } catch (error) {
      if (error instanceof WorkerUnavailableError) throw error;
      throw new WorkerUnavailableError();
    }
  }
}
