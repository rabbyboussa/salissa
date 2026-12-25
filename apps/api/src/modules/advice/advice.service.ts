import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { domainError } from '../../common/http-errors';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';
import type {
  CreateAdviceDto,
  EditorListQuery,
  ListAdviceQuery,
  TransitionDto,
  UpdateAdviceDto,
} from './dto/advice.dto';
import {
  canTransition,
  missingFor,
  publishBlockedBySample,
  slugify,
  type AdviceCategoryName,
  type AdviceStatusName,
} from './domain/workflow';

type Row = Prisma.AdviceArticleGetPayload<object>;

/** Ce que lit le patient : le contenu et sa provenance (qui a relu, d'où ça vient, quand). */
export interface AdviceView {
  id: string;
  slug: string;
  title: string;
  conditionLabel: string;
  category: AdviceCategoryName;
  summary: string;
  paragraphs: string[];
  /** Fiche d'exemple : à afficher comme « contenu d'exemple non validé ». */
  isSample: boolean;
  reviewerName: string | null;
  reviewerTitle: string | null;
  source: string | null;
  sourceUrl: string | null;
  reviewedOn: string | null;
}

export interface EditorAdviceView extends AdviceView {
  status: AdviceStatusName;
  publishedAt: string | null;
  updatedAt: string;
}

function toView(row: Row): AdviceView {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    conditionLabel: row.conditionLabel,
    category: row.category,
    summary: row.summary,
    paragraphs: row.paragraphs,
    isSample: row.isSample,
    reviewerName: row.reviewerName,
    reviewerTitle: row.reviewerTitle,
    source: row.source,
    sourceUrl: row.sourceUrl,
    reviewedOn: row.reviewedOn ? row.reviewedOn.toISOString().slice(0, 10) : null,
  };
}

function toEditorView(row: Row): EditorAdviceView {
  return {
    ...toView(row),
    status: row.status,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class AdviceService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // ── Lecture (patients, proches) : fiches publiées seulement ───────────────

  /** En production, un contenu d'exemple n'est jamais servi, même s'il a été publié par erreur. */
  private publishedWhere(): Prisma.AdviceArticleWhereInput {
    return { status: 'PUBLISHED', ...(this.config.isProduction ? { isSample: false } : {}) };
  }

  async list(query: ListAdviceQuery): Promise<{ items: AdviceView[]; nextCursor: string | null }> {
    const limit = Math.min(query.limit ?? 30, 50);
    const rows = await this.prisma.adviceArticle.findMany({
      where: {
        ...this.publishedWhere(),
        ...(query.condition ? { conditionLabel: query.condition } : {}),
        ...(query.category ? { category: query.category } : {}),
      },
      orderBy: [{ conditionLabel: 'asc' }, { title: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, limit);
    return {
      items: page.map(toView),
      nextCursor: rows.length > limit ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async conditions(): Promise<string[]> {
    const rows = await this.prisma.adviceArticle.findMany({
      where: this.publishedWhere(),
      distinct: ['conditionLabel'],
      select: { conditionLabel: true },
      orderBy: { conditionLabel: 'asc' },
    });
    return rows.map((row) => row.conditionLabel);
  }

  async bySlug(slug: string): Promise<AdviceView> {
    const row = await this.prisma.adviceArticle.findFirst({
      where: { slug, ...this.publishedWhere() },
    });
    if (!row) throw this.notFound();
    return toView(row);
  }

  // ── Éditeur santé ─────────────────────────────────────────────────────────

  async editorList(query: EditorListQuery) {
    const limit = Math.min(query.limit ?? 50, 100);
    const rows = await this.prisma.adviceArticle.findMany({
      where: query.status ? { status: query.status } : {},
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, limit);
    return {
      items: page.map(toEditorView),
      nextCursor: rows.length > limit ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async editorGet(id: string): Promise<EditorAdviceView> {
    return toEditorView(await this.require(id));
  }

  async create(authorId: string, dto: CreateAdviceDto): Promise<EditorAdviceView> {
    const base = slugify(dto.title);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const slug = attempt === 0 ? base : `${base}-${attempt + 1}`;
      try {
        const row = await this.prisma.adviceArticle.create({
          data: {
            slug,
            title: dto.title.trim(),
            conditionLabel: dto.conditionLabel.trim(),
            category: dto.category,
            summary: dto.summary.trim(),
            paragraphs: dto.paragraphs.map((p) => p.trim()).filter((p) => p !== ''),
            createdBy: authorId,
          },
        });
        return toEditorView(row);
      } catch (error) {
        if ((error as { code?: string }).code !== 'P2002') throw error;
      }
    }
    throw domainError(
      HttpStatus.CONFLICT,
      'slug_taken',
      'Ce titre existe déjà. Choisissez-en un autre.',
    );
  }

  /** Le contenu ne change qu'en brouillon : une fiche relue ou publiée ne bouge plus sans repasser par le circuit. */
  async update(id: string, dto: UpdateAdviceDto): Promise<EditorAdviceView> {
    const current = await this.require(id);
    if (current.status !== 'DRAFT') {
      throw domainError(
        HttpStatus.CONFLICT,
        'advice_locked',
        'Seul un brouillon peut être modifié. Renvoyez la fiche en brouillon d’abord.',
      );
    }
    const row = await this.prisma.adviceArticle.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.conditionLabel !== undefined ? { conditionLabel: dto.conditionLabel.trim() } : {}),
        ...(dto.category ? { category: dto.category } : {}),
        ...(dto.summary !== undefined ? { summary: dto.summary.trim() } : {}),
        ...(dto.paragraphs
          ? { paragraphs: dto.paragraphs.map((p) => p.trim()).filter((p) => p !== '') }
          : {}),
      },
    });
    return toEditorView(row);
  }

  async transition(id: string, dto: TransitionDto, now = new Date()): Promise<EditorAdviceView> {
    const current = await this.require(id);
    if (!canTransition(current.status, dto.to)) {
      throw domainError(
        HttpStatus.CONFLICT,
        'advice_transition_invalid',
        'Cette étape n’est pas possible depuis l’état actuel de la fiche.',
      );
    }
    if (dto.to === 'PUBLISHED' && publishBlockedBySample(current, this.config.isProduction)) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'advice_sample_not_publishable',
        'Un contenu d’exemple ne peut pas être publié en production.',
      );
    }
    const reviewedOn = dto.reviewedOn ? new Date(dto.reviewedOn) : current.reviewedOn;
    if (reviewedOn && reviewedOn.getTime() > now.getTime()) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'reviewed_on_future',
        'La date de révision ne peut pas être dans le futur.',
      );
    }
    const merged = {
      ...current,
      reviewerName: dto.reviewerName?.trim() || current.reviewerName,
      reviewerTitle: dto.reviewerTitle?.trim() || current.reviewerTitle,
      source: dto.source?.trim() || current.source,
      reviewedOn,
    };
    const missing = missingFor(dto.to, merged);
    if (missing.length > 0) {
      throw domainError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'advice_incomplete',
        `Il manque : ${missing.join(', ')}.`,
      );
    }
    const row = await this.prisma.adviceArticle.update({
      where: { id },
      data: {
        status: dto.to,
        reviewerName: merged.reviewerName,
        reviewerTitle: merged.reviewerTitle,
        source: merged.source,
        sourceUrl: dto.sourceUrl ?? current.sourceUrl,
        reviewedOn: merged.reviewedOn,
        publishedAt: dto.to === 'PUBLISHED' ? now : dto.to === 'DRAFT' ? null : current.publishedAt,
      },
    });
    return toEditorView(row);
  }

  // ── Interne ───────────────────────────────────────────────────────────────

  private notFound() {
    return domainError(HttpStatus.NOT_FOUND, 'not_found', 'Fiche introuvable.');
  }

  private async require(id: string): Promise<Row> {
    const row = await this.prisma.adviceArticle.findUnique({ where: { id } });
    if (!row) throw this.notFound();
    return row;
  }
}
