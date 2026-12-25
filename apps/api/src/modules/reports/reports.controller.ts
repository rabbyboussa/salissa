import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Principal } from '../auth/auth.types';
import { CurrentPrincipal, Roles } from '../auth/decorators';
import { CreateReportDto, ListReportsQuery } from './dto/reports.dto';
import { ReportsService } from './reports.service';

@ApiTags('rapports')
@Roles('PATIENT')
@Controller({ path: 'reports', version: '1' })
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly reports: ReportsService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  create(@CurrentPrincipal() principal: Principal, @Body() dto: CreateReportDto) {
    return this.reports.request(principal.userId, dto.from, dto.to);
  }

  @Get()
  list(@CurrentPrincipal() principal: Principal, @Query() query: ListReportsQuery) {
    return this.reports.list(principal.userId, query);
  }

  @Get(':id')
  get(@CurrentPrincipal() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.reports.get(principal.userId, id);
  }

  @Get(':id/download')
  download(@CurrentPrincipal() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.reports.downloadUrl(principal.userId, id);
  }
}
