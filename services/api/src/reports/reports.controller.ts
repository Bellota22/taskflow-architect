import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { GenerateReportDto, LatestReportQueryDto } from './reports.dto';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post()
  @HttpCode(200)
  generate(@Body() body: GenerateReportDto) {
    return this.reports.generate(body.format);
  }

  @Get('latest')
  latest(@Query() query: LatestReportQueryDto) {
    return this.reports.latest(query.format);
  }
}
