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
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { Principal } from '../auth/auth.types';
import { CurrentPrincipal, Roles } from '../auth/decorators';
import {
  AcceptQuoteDto,
  CreateOrderDto,
  DeclineQuoteDto,
  ListOrdersQuery,
  RefuseOrderDto,
  SendQuoteDto,
  UpdateOrderDto,
} from './dto/orders.dto';
import { OrdersService } from './orders.service';
import { PharmacistOrdersService } from './pharmacist-orders.service';

@ApiTags('commandes')
@Controller({ version: '1' })
export class OrdersController {
  constructor(
    @Inject(OrdersService) private readonly orders: OrdersService,
    @Inject(PharmacistOrdersService) private readonly pharmacist: PharmacistOrdersService,
  ) {}

  // ── Patient ───────────────────────────────────────────────────────────────

  @Roles('PATIENT')
  @Post('orders')
  create(@CurrentPrincipal() principal: Principal, @Body() dto: CreateOrderDto) {
    return this.orders.create(principal.userId, dto);
  }

  @Roles('PATIENT')
  @Get('orders')
  list(@CurrentPrincipal() principal: Principal, @Query() query: ListOrdersQuery) {
    return this.orders.list(principal.userId, query);
  }

  @Roles('PATIENT')
  @Get('orders/:id')
  get(@CurrentPrincipal() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(principal.userId, id);
  }

  @Roles('PATIENT')
  @Patch('orders/:id')
  update(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrderDto,
  ) {
    return this.orders.update(principal.userId, id, dto);
  }

  /** Corps = l'image elle-même (JPEG, PNG ou WebP). */
  @Roles('PATIENT')
  @Post('orders/:id/images')
  addImage(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    return this.orders.addImage(principal.userId, id, req.body as Buffer);
  }

  @Roles('PATIENT')
  @Delete('orders/:id/images/:imageId')
  removeImage(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ) {
    return this.orders.removeImage(principal.userId, id, imageId);
  }

  @Roles('PATIENT')
  @Get('orders/:id/images/:imageId')
  imageUrl(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ) {
    return this.orders.imageUrl(principal.userId, id, imageId);
  }

  @Roles('PATIENT')
  @Post('orders/:id/submit')
  @HttpCode(HttpStatus.OK)
  submit(@CurrentPrincipal() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.submit(principal.userId, id);
  }

  @Roles('PATIENT')
  @Post('orders/:id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@CurrentPrincipal() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.cancel(principal.userId, id);
  }

  @Roles('PATIENT')
  @Post('orders/:id/renew')
  renew(@CurrentPrincipal() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.renew(principal.userId, id);
  }

  @Roles('PATIENT')
  @Post('orders/:id/quote/accept')
  @HttpCode(HttpStatus.OK)
  accept(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AcceptQuoteDto,
  ) {
    return this.orders.acceptQuote(principal.userId, id, dto);
  }

  @Roles('PATIENT')
  @Post('orders/:id/quote/decline')
  @HttpCode(HttpStatus.OK)
  decline(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeclineQuoteDto,
  ) {
    return this.orders.declineQuote(principal.userId, id, dto);
  }

  // ── Pharmacien ────────────────────────────────────────────────────────────

  @Roles('PHARMACIST')
  @Get('pharmacy/orders')
  queue(@CurrentPrincipal() principal: Principal, @Query() query: ListOrdersQuery) {
    return this.pharmacist.queue(principal.userId, query);
  }

  @Roles('PHARMACIST')
  @Get('pharmacy/orders/:id')
  pharmacistGet(@CurrentPrincipal() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.pharmacist.get(principal.userId, id);
  }

  @Roles('PHARMACIST')
  @Post('pharmacy/orders/:id/start-review')
  @HttpCode(HttpStatus.OK)
  startReview(@CurrentPrincipal() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.pharmacist.startReview(principal.userId, id);
  }

  @Roles('PHARMACIST')
  @Get('pharmacy/orders/:id/images/:imageId')
  pharmacistImage(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ) {
    return this.pharmacist.imageUrl(principal.userId, id, imageId);
  }

  @Roles('PHARMACIST')
  @Post('pharmacy/orders/:id/quote')
  @HttpCode(HttpStatus.OK)
  sendQuote(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendQuoteDto,
  ) {
    return this.pharmacist.sendQuote(principal.userId, id, dto);
  }

  @Roles('PHARMACIST')
  @Post('pharmacy/orders/:id/refuse')
  @HttpCode(HttpStatus.OK)
  refuse(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RefuseOrderDto,
  ) {
    return this.pharmacist.refuse(principal.userId, id, dto);
  }
}
