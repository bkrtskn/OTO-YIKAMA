import { Controller, Get, Query } from '@nestjs/common';
import { ReportsService } from './reports.service';

// GEÇİCİ: Faz 2'de reports.finance / reports.operations yetkileriyle korunacak.
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('summary')
  summary(@Query() query: unknown) {
    return this.reports.summary(query);
  }

  @Get('vehicle-movements')
  movements(@Query() query: unknown) {
    return this.reports.movements(query);
  }
}
