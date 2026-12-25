import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Principal } from '../auth/auth.types';
import { CurrentPrincipal, Roles } from '../auth/decorators';
import { AdviceService } from './advice.service';
import {
  CreateAdviceDto,
  EditorListQuery,
  ListAdviceQuery,
  TransitionDto,
  UpdateAdviceDto,
} from './dto/advice.dto';

@ApiTags('conseils')
@Controller({ path: 'advice', version: '1' })
export class AdviceController {
  constructor(@Inject(AdviceService) private readonly advice: AdviceService) {}

  // ── Éditeur santé (déclaré avant « :slug ») ───────────────────────────────

  @Roles('HEALTH_EDITOR')
  @Get('editor/articles')
  editorList(@Query() query: EditorListQuery) {
    return this.advice.editorList(query);
  }

  @Roles('HEALTH_EDITOR')
  @Post('editor/articles')
  create(@CurrentPrincipal() principal: Principal, @Body() dto: CreateAdviceDto) {
    return this.advice.create(principal.userId, dto);
  }

  @Roles('HEALTH_EDITOR')
  @Get('editor/articles/:id')
  editorGet(@Param('id', ParseUUIDPipe) id: string) {
    return this.advice.editorGet(id);
  }

  @Roles('HEALTH_EDITOR')
  @Put('editor/articles/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAdviceDto) {
    return this.advice.update(id, dto);
  }

  @Roles('HEALTH_EDITOR')
  @Post('editor/articles/:id/transition')
  transition(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TransitionDto) {
    return this.advice.transition(id, dto);
  }

  // ── Lecture : fiches publiées ─────────────────────────────────────────────

  @Roles('PATIENT', 'CAREGIVER', 'HEALTH_EDITOR')
  @Get()
  list(@Query() query: ListAdviceQuery) {
    return this.advice.list(query);
  }

  @Roles('PATIENT', 'CAREGIVER', 'HEALTH_EDITOR')
  @Get('conditions')
  async conditions() {
    return { items: await this.advice.conditions() };
  }

  @Roles('PATIENT', 'CAREGIVER', 'HEALTH_EDITOR')
  @Get(':slug')
  bySlug(@Param('slug') slug: string) {
    return this.advice.bySlug(slug);
  }
}
