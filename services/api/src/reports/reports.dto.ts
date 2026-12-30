import { IsEnum, IsOptional } from 'class-validator';
import type { ReportFormat } from './reports.service';

export class GenerateReportDto {
  @IsEnum(['json', 'csv'])
  format!: ReportFormat;
}

export class LatestReportQueryDto {
  @IsOptional()
  @IsEnum(['json', 'csv'])
  format: ReportFormat = 'json';
}
