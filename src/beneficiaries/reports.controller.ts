import { Controller, Get, Query, Req, Res, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';

import { AuthGuard } from 'src/auth/guards/auth.guard';
import { NatsService } from 'src/common';
import { Records } from 'src/records/records.interceptor';

function escapeCsvValue(value: unknown): string {
  if (value === null || value === undefined) return '';

  const text = String(value);

  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return '';

  const headers = Object.keys(rows[0]);

  return [
    headers.map(escapeCsvValue).join(','),
    ...rows.map((row) => headers.map((header) => escapeCsvValue(row[header])).join(',')),
  ].join('\n');
}

@ApiBearerAuth('msp')
@ApiTags('beneficiaries')
@UseGuards(AuthGuard)
@UseInterceptors(Records)
@Controller('beneficiaries/reports')
export class ReportsController {
  constructor(private readonly nats: NatsService) {}

  @Get('registerFingerprints')
  @ApiOperation({ summary: 'Generar lista de huellas digitales' })
  @ApiQuery({
    name: 'dateFrom',
    required: true,
    example: '2026-07-01',
  })
  @ApiQuery({
    name: 'dateTo',
    required: true,
    example: '2026-07-13',
  })
  @ApiQuery({
    name: 'allRecords',
    required: false,
    example: true,
  })
  async registerFingerprints(
    @Query('dateFrom') dateFrom: string,
    @Query('dateTo') dateTo: string,
    @Query('allRecords') allRecords: string,
    @Req() req: Request & { user?: { username?: string; name?: string } },
    @Res() res: Response,
  ) {
    const filters = {
      dateFrom,
      dateTo,
      allRecords: allRecords ?? 'false',
      user: req.user?.username,
    };

    const { error, message, data } = await this.nats.firstValue(
      'beneficiary.report.registerFingerprints',
      filters,
    );

    if (error) {
      return res.status(500).json({ message });
    }

    const nameFile = 'reporte-de-huellas-digitales-registradas';
    const csv = toCsv(data?.reportData ?? []);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nameFile}.csv"`,
    );

    return res.send(csv);
  }
}
