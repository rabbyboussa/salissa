<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import BaseRadioGroup from '@/shared/ui/BaseRadioGroup.vue';
import BaseTextarea from '@/shared/ui/BaseTextarea.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import EditorShell from './EditorShell.vue';
import { adviceApi, type AdviceCategory, type AdviceStatus, type EditorAdvice } from './follow-api';

const { t } = useI18n();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const save = useAction();
const move = useAction();

const filter = ref<AdviceStatus | ''>('');
const list = useQuery({
  queryKey: computed(() => ['advice', 'editor', filter.value]),
  queryFn: ({ signal }) => adviceApi.editorList(filter.value || undefined, signal),
  retry: 1,
});

const statuses: AdviceStatus[] = ['DRAFT', 'IN_REVIEW', 'VALIDATED', 'PUBLISHED', 'ARCHIVED'];
const categories: AdviceCategory[] = ['FOOD', 'ACTIVITY', 'CARE', 'WARNING_SIGNS'];
const categoryOptions = computed(() =>
  categories.map((value) => ({ value, label: t(`follow.advice.category.${value}`) })),
);

/** `null` = nouvelle fiche ; sinon la fiche ouverte. */
const current = ref<EditorAdvice | null>(null);
const creating = ref(false);
const form = reactive({
  title: '',
  conditionLabel: '',
  category: 'FOOD' as AdviceCategory,
  summary: '',
  text: '',
  reviewerName: '',
  reviewerTitle: '',
  source: '',
  sourceUrl: '',
  reviewedOn: '',
});
const notice = ref('');

function open(article: EditorAdvice | null): void {
  current.value = article;
  creating.value = article === null;
  notice.value = '';
  form.title = article?.title ?? '';
  form.conditionLabel = article?.conditionLabel ?? '';
  form.category = article?.category ?? 'FOOD';
  form.summary = article?.summary ?? '';
  form.text = (article?.paragraphs ?? []).join('\n\n');
  form.reviewerName = article?.reviewerName ?? '';
  form.reviewerTitle = article?.reviewerTitle ?? '';
  form.source = article?.source ?? '';
  form.sourceUrl = article?.sourceUrl ?? '';
  form.reviewedOn = article?.reviewedOn ?? '';
}
watch(filter, () => open(null));

const paragraphs = () =>
  form.text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
const editable = computed(() => creating.value || current.value?.status === 'DRAFT');

async function saveDraft(): Promise<void> {
  notice.value = '';
  const body = {
    title: form.title,
    conditionLabel: form.conditionLabel,
    category: form.category,
    summary: form.summary,
    paragraphs: paragraphs(),
  };
  const result = await save.run(() =>
    creating.value ? adviceApi.create(body) : adviceApi.update(current.value!.id, body),
  );
  if (result) {
    notice.value = t('follow.editor.saved');
    await client.invalidateQueries({ queryKey: ['advice'] });
    open(result);
  }
}

async function go(to: AdviceStatus): Promise<void> {
  if (!current.value) return;
  notice.value = '';
  const result = await move.run(() =>
    adviceApi.transition(current.value!.id, {
      to,
      ...(to === 'VALIDATED'
        ? {
            reviewerName: form.reviewerName,
            reviewerTitle: form.reviewerTitle,
            source: form.source,
            ...(form.sourceUrl ? { sourceUrl: form.sourceUrl } : {}),
            reviewedOn: form.reviewedOn,
          }
        : {}),
    }),
  );
  if (result) {
    notice.value = t('follow.editor.transitioned');
    await client.invalidateQueries({ queryKey: ['advice'] });
    open(result);
  }
}

const actions = computed<Array<{ to: AdviceStatus; label: string }>>(() => {
  switch (current.value?.status) {
    case 'DRAFT':
      return [{ to: 'IN_REVIEW', label: t('follow.editor.toReview') }];
    case 'IN_REVIEW':
      return [
        { to: 'VALIDATED', label: t('follow.editor.validate') },
        { to: 'DRAFT', label: t('follow.editor.toDraft') },
      ];
    case 'VALIDATED':
      return [
        { to: 'PUBLISHED', label: t('follow.editor.publish') },
        { to: 'DRAFT', label: t('follow.editor.toDraft') },
      ];
    case 'PUBLISHED':
      return [{ to: 'ARCHIVED', label: t('follow.editor.archive') }];
    case 'ARCHIVED':
      return [{ to: 'DRAFT', label: t('follow.editor.toDraft') }];
    default:
      return [];
  }
});
</script>

<template>
  <EditorShell>
    <PageLayout wide :title="t('follow.editor.title')" :lead="t('follow.editor.lead')">
      <div class="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:items-start">
        <section class="flex flex-col gap-3" aria-labelledby="list-title">
          <h2 id="list-title" class="sr-only">{{ t('follow.editor.title') }}</h2>
          <BaseButton icon="plus" size="large" @click="open(null)">{{
            t('follow.editor.add')
          }}</BaseButton>
          <div class="flex flex-wrap gap-2" role="group" :aria-label="t('follow.editor.filterAll')">
            <button
              type="button"
              class="min-h-12 rounded-control border-2 px-4 font-bold"
              :class="
                filter === ''
                  ? 'border-primary bg-primary text-on-primary'
                  : 'border-primary bg-surface text-primary'
              "
              :aria-pressed="filter === ''"
              @click="filter = ''"
            >
              {{ t('follow.editor.filterAll') }}
            </button>
            <button
              v-for="s in statuses"
              :key="s"
              type="button"
              class="min-h-12 rounded-control border-2 px-4 font-bold"
              :class="
                filter === s
                  ? 'border-primary bg-primary text-on-primary'
                  : 'border-primary bg-surface text-primary'
              "
              :aria-pressed="filter === s"
              @click="filter = s"
            >
              {{ t(`follow.editor.status.${s}`) }}
            </button>
          </div>
          <StateView v-if="list.isPending.value" kind="loading" :title="t('common.loading')" />
          <StateView
            v-else-if="list.isError.value"
            kind="error"
            :title="errorMessage(list.error.value)"
          />
          <p v-else-if="list.data.value!.items.length === 0" class="text-muted">
            {{ t('follow.editor.none') }}
          </p>
          <ul v-else class="flex flex-col gap-2">
            <li v-for="item in list.data.value!.items" :key="item.id">
              <button
                type="button"
                class="flex w-full flex-col gap-1 rounded-card border-2 bg-surface p-4 text-left"
                :class="current?.id === item.id ? 'border-primary' : 'border-line'"
                data-testid="editor-row"
                @click="open(item)"
              >
                <span class="text-lg font-bold">{{ item.title }}</span>
                <span class="text-muted">
                  {{ item.conditionLabel }} · {{ t(`follow.editor.status.${item.status}`) }}
                  <template v-if="item.isSample"> · {{ t('follow.advice.sample') }}</template>
                </span>
              </button>
            </li>
          </ul>
        </section>

        <section
          v-if="creating || current"
          class="flex flex-col gap-4 rounded-card border-2 border-line bg-surface p-4"
          aria-labelledby="form-title"
        >
          <h2 id="form-title" class="text-2xl font-bold">
            {{ creating ? t('follow.editor.newTitle') : t('follow.editor.editTitle') }}
            <span v-if="current" class="text-lg font-normal text-muted"
              >· {{ t(`follow.editor.status.${current.status}`) }}</span
            >
          </h2>
          <StatusBanner
            v-if="current?.isSample"
            variant="warning"
            :title="t('follow.advice.sample')"
          >
            {{ t('follow.editor.sampleNote') }}
          </StatusBanner>
          <StatusBanner v-if="!editable" variant="info" :title="t('follow.editor.locked')" />
          <form class="flex flex-col gap-4" novalidate @submit.prevent="saveDraft">
            <BaseInput
              v-model="form.title"
              :label="t('follow.editor.fieldTitle')"
              :disabled="!editable"
              required
            />
            <BaseInput
              v-model="form.conditionLabel"
              :label="t('follow.editor.condition')"
              :disabled="!editable"
              required
            />
            <BaseRadioGroup
              v-model="form.category"
              :legend="t('follow.editor.category')"
              :options="categoryOptions"
            />
            <BaseTextarea
              v-model="form.summary"
              :label="t('follow.editor.summary')"
              :rows="2"
              :maxlength="300"
              :disabled="!editable"
              required
            />
            <BaseTextarea
              v-model="form.text"
              :label="t('follow.editor.paragraphs')"
              :hint="t('follow.editor.paragraphsHint')"
              :rows="10"
              :disabled="!editable"
              required
            />
            <BaseButton v-if="editable" type="submit" :loading="save.pending.value">{{
              t('follow.editor.save')
            }}</BaseButton>
          </form>

          <template v-if="current">
            <hr class="border-line" />
            <div
              v-if="
                current.status === 'IN_REVIEW' ||
                current.status === 'VALIDATED' ||
                current.status === 'PUBLISHED'
              "
              class="grid gap-4 md:grid-cols-2"
            >
              <BaseInput
                v-model="form.reviewerName"
                :label="t('follow.editor.reviewerName')"
                :disabled="current.status !== 'IN_REVIEW'"
              />
              <BaseInput
                v-model="form.reviewerTitle"
                :label="t('follow.editor.reviewerTitle')"
                :disabled="current.status !== 'IN_REVIEW'"
              />
              <BaseInput
                v-model="form.source"
                :label="t('follow.editor.source')"
                :disabled="current.status !== 'IN_REVIEW'"
              />
              <BaseInput
                v-model="form.sourceUrl"
                :label="t('follow.editor.sourceUrl')"
                :disabled="current.status !== 'IN_REVIEW'"
              />
              <BaseInput
                v-model="form.reviewedOn"
                type="date"
                :label="t('follow.editor.reviewedOn')"
                :disabled="current.status !== 'IN_REVIEW'"
              />
            </div>
            <div class="flex flex-wrap gap-3">
              <BaseButton
                v-for="a in actions"
                :key="a.to"
                :variant="a.to === 'DRAFT' ? 'secondary' : 'primary'"
                :loading="move.pending.value"
                @click="go(a.to)"
              >
                {{ a.label }}
              </BaseButton>
            </div>
          </template>
          <StatusBanner
            v-if="save.error.value || move.error.value"
            variant="error"
            :title="t('common.errorPrefix')"
          >
            {{ save.error.value || move.error.value }}
          </StatusBanner>
          <StatusBanner v-if="notice" variant="success" :title="notice" />
        </section>
      </div>
    </PageLayout>
  </EditorShell>
</template>
