import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Principal } from '../auth/auth.types';
import { CurrentPrincipal, Roles } from '../auth/decorators';
import {
  AddMemberDto,
  AdjustStockDto,
  CreatePharmacyDto,
  CreateStockItemDto,
  DirectoryQuery,
  DutyDto,
  ExcludedActiveDto,
  ExcludedDto,
  PharmacySettingsDto,
  SetHoursDto,
  SetStatusDto,
  UpdateStockItemDto,
} from './dto/pharmacies.dto';
import { ExcludedMedicationsService } from './excluded.service';
import { PharmaciesService } from './pharmacies.service';
import { StockService } from './stock.service';

@ApiTags('pharmacies')
@Controller({ version: '1' })
export class PharmaciesController {
  constructor(
    @Inject(PharmaciesService) private readonly pharmacies: PharmaciesService,
    @Inject(StockService) private readonly stock: StockService,
    @Inject(ExcludedMedicationsService) private readonly excluded: ExcludedMedicationsService,
  ) {}

  // ── Patient : annuaire ────────────────────────────────────────────────────

  @Roles('PATIENT')
  @Get('pharmacies')
  directory(@Query() query: DirectoryQuery) {
    return this.pharmacies.directory(query.q);
  }

  @Roles('PATIENT')
  @Get('pharmacies/:id')
  one(@Param('id', ParseUUIDPipe) id: string) {
    return this.pharmacies.approvedOrThrow(id);
  }

  // ── Pharmacien : sa pharmacie ────────────────────────────────────────────

  @Roles('PHARMACIST')
  @Get('pharmacy')
  mine(@CurrentPrincipal() principal: Principal) {
    return this.pharmacies.mine(principal.userId);
  }

  @Roles('PHARMACIST')
  @Patch('pharmacy')
  settings(@CurrentPrincipal() principal: Principal, @Body() dto: PharmacySettingsDto) {
    return this.pharmacies.updateSettings(principal.userId, dto);
  }

  @Roles('PHARMACIST')
  @Put('pharmacy/hours')
  hours(@CurrentPrincipal() principal: Principal, @Body() dto: SetHoursDto) {
    return this.pharmacies.setHours(principal.userId, dto.hours);
  }

  @Roles('PHARMACIST')
  @Post('pharmacy/duties')
  addDuty(@CurrentPrincipal() principal: Principal, @Body() dto: DutyDto) {
    return this.pharmacies.addDuty(principal.userId, dto);
  }

  @Roles('PHARMACIST')
  @Delete('pharmacy/duties/:id')
  removeDuty(@CurrentPrincipal() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.pharmacies.removeDuty(principal.userId, id);
  }

  @Roles('PHARMACIST')
  @Get('pharmacy/stock')
  stockList(@CurrentPrincipal() principal: Principal) {
    return this.stock.list(principal.userId);
  }

  @Roles('PHARMACIST')
  @Post('pharmacy/stock')
  stockCreate(@CurrentPrincipal() principal: Principal, @Body() dto: CreateStockItemDto) {
    return this.stock.create(principal.userId, dto);
  }

  @Roles('PHARMACIST')
  @Patch('pharmacy/stock/:id')
  stockUpdate(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStockItemDto,
  ) {
    return this.stock.update(principal.userId, id, dto);
  }

  @Roles('PHARMACIST')
  @Post('pharmacy/stock/:id/adjust')
  @HttpCode(HttpStatus.OK)
  stockAdjust(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdjustStockDto,
  ) {
    return this.stock.adjust(principal.userId, id, dto);
  }

  // ── Administrateur ────────────────────────────────────────────────────────

  @Roles('ADMIN')
  @Get('admin/pharmacies')
  adminList() {
    return this.pharmacies.adminList();
  }

  @Roles('ADMIN')
  @Post('admin/pharmacies')
  adminCreate(@Body() dto: CreatePharmacyDto) {
    return this.pharmacies.adminCreate(dto);
  }

  @Roles('ADMIN')
  @Put('admin/pharmacies/:id/status')
  adminStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetStatusDto) {
    return this.pharmacies.adminSetStatus(id, dto.status);
  }

  @Roles('ADMIN')
  @Post('admin/pharmacies/:id/members')
  @HttpCode(HttpStatus.NO_CONTENT)
  adminAddMember(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AddMemberDto) {
    return this.pharmacies.adminAddMember(id, dto.phone);
  }

  @Roles('ADMIN')
  @Get('admin/excluded-medications')
  excludedList() {
    return this.excluded.list();
  }

  @Roles('ADMIN')
  @Post('admin/excluded-medications')
  excludedAdd(@Body() dto: ExcludedDto) {
    return this.excluded.add(dto.name);
  }

  @Roles('ADMIN')
  @Put('admin/excluded-medications/:id')
  excludedActive(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ExcludedActiveDto) {
    return this.excluded.setActive(id, dto.active);
  }
}
