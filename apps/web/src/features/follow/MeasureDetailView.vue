<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import AppIcon from '@/shared/ui/AppIcon.vue';
import BaseButton from '@/shared/ui/BaseButton.vue';
import ConfirmDialog from '@/shared/ui/ConfirmDialog.vue';
import LinkButton from '@/shared/ui/LinkButton.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import SegmentedControl from '@/shared/ui/SegmentedControl.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import MeasureChart from './MeasureChart.vue';
import { MEASURE_KINDS, measuresApi, type Measure, type MeasureKind } from './follow-api';
import { formatMeasure, formatSingle, formatWhen } from './measure-format';
import { useGlucoseUnit } from './use-glucose-unit';
import { usePatientTimezone } from './use-timezone';

const { t } = useI18n();
const route = useRoute();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const removal = useAction();
const unit = useGlucoseUnit();
const timezone = usePatientTimezone();

const kind = computed<MeasureKind>(() => {
  const raw = String(route.params['kind'] ?? '');
  return (MEASURE_KINDS as string[]).includes(raw) ? (raw as MeasureKind) : 'GLUCOSE';
});
const days = ref(30);
const periods = [7, 30, 90].map((n) => ({
  value: n,
  label: t('follow.measures.detail.days', { n }),
}));

const series = useQuery({
  queryKey: computed(() => ['measures', 'series', kind.value, days.value]),
  queryFn: ({ signal }) => measuresApi.series(kind.value, days.value, signal),
  retry: 1,
});

// Historique : première page, puis « Voir plus » par curseur.
const history = ref<Measure[]>([]);
const cursor = ref<string | null>(null);
const loadingMore = ref(false);
const historyError = ref('');
async function loadHistory(reset: boolean): Promise<void> {
  loadingMore.value = true;
  historyError.value = '';
  try {
    const page = await measuresApi.list(
      kind.value,
      reset ? undefined : (cursor.value ?? undefined),
    );
    history.value = reset ? page.items : [...history.value, ...page.items];
    cursor.value = page.nextCursor;
  } catch (error) {
    historyError.value = errorMessage(error);
  } finally {
    loadingMore.value = false;
  }
}
watch(kind, () => void loadHistory(true), { immediate: true });

const summaryText = computed(() => {
  const s = series.data.value?.summary;
  if (!s || s.count === 0 || s.min1 === null || s.max1 === null) {
    return t('follow.measures.detail.summaryNone');
  }
  return t('follow.measures.detail.summary', {
    count: s.count,
    days: days.value,
    min: formatSingle(kind.value, s.min1, unit.value),
    max: formatSingle(kind.value, s.max1, unit.value),
  });
});

const toRemove = ref<Measure | null>(null);
const dialogOpen = computed({
  get: () => toRemove.value !== null,
  set: (open: boolean) => {
    if (!open) toRemove.value = null;
  },
});
async function confirmRemove(): Promise<void> {
  const target = toRemove.value;
  if (!target) return;
  const done = await removal.run(async () => {
    await measuresApi.remove(target.id);
    return true;
  });
  toRemove.value = null;
  if (done) {
    await client.invalidateQueries({ queryKey: ['measures'] });
    await loadHistory(true);
  }
}
</script>

<template>
  <PatientShell>
    <PageLayout wide :title="t(`follow.measures.kind.${kind}`)">
      <div class="flex flex-wrap gap-3">
        <LinkButton :to="`/mesures/ajouter/${kind}`" variant="primary">
          <AppIcon name="plus" /> {{ t('follow.measures.add') }}
        </LinkButton>
        <LinkButton to="/mesures/valeurs-du-medecin">{{
          t('follow.measures.thresholdsLink')
        }}</LinkButton>
      </div>

      <div class="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
        <div v-if="kind !== 'SYMPTOM'" class="flex flex-col gap-6">
          <SegmentedControl
            v-model="days"
            :legend="t('follow.measures.detail.period')"
            :options="periods"
          />
          <StateView v-if="series.isPending.value" kind="loading" :title="t('common.loading')" />
          <StateView
            v-else-if="series.isError.value"
            kind="error"
            :title="errorMessage(series.error.value)"
          >
            <template #action
              ><BaseButton @click="series.refetch()">{{ t('common.retry') }}</BaseButton></template
            >
          </StateView>
          <template v-else>
            <p class="text-lg font-bold" data-testid="measure-summary">{{ summaryText }}</p>
            <MeasureChart
              v-if="(series.data.value?.points.length ?? 0) > 0"
              :kind="kind"
              :points="series.data.value!.points"
              :thresholds="series.data.value!.thresholds"
              :label="`${t('follow.measures.detail.chartLabel')} : ${summaryText}`"
            />
          </template>
        </div>

        <section
          aria-labelledby="history-title"
          class="flex flex-col gap-3"
          :class="kind === 'SYMPTOM' ? 'lg:col-span-2' : ''"
        >
          <h2 id="history-title" class="text-xl font-bold">
            {{
              kind === 'SYMPTOM'
                ? t('follow.measures.detail.symptomsTitle')
                : t('follow.measures.detail.history')
            }}
          </h2>
          <StatusBanner v-if="historyError" variant="error" :title="t('common.errorPrefix')">{{
            historyError
          }}</StatusBanner>
          <StatusBanner v-if="removal.error.value" variant="error" :title="t('common.errorPrefix')">
            {{ removal.error.value }}
          </StatusBanner>
          <StateView
            v-if="!loadingMore && history.length === 0 && !historyError"
            kind="empty"
            :title="t('follow.measures.none')"
          />
          <ul class="flex flex-col gap-3">
            <li
              v-for="item in history"
              :key="item.id"
              class="flex flex-wrap items-center justify-between gap-3 rounded-card border-2 border-line bg-surface p-4"
              data-testid="measure-row"
            >
              <div class="min-w-0">
                <p class="text-xl font-bold break-words">{{ formatMeasure(item, unit) }}</p>
                <p class="text-muted">
                  {{ formatWhen(item.measuredAt, timezone) }}
                  <template v-if="item.context">
                    ·
                    {{
                      t(
                        `follow.measures.form.${item.context === 'FASTING' ? 'fasting' : 'afterMeal'}`,
                      )
                    }}</template
                  >
                </p>
                <p v-if="item.outOfRange" class="mt-1 font-bold">
                  <AppIcon name="info" /> {{ t(`follow.measures.outOfRange.${item.outOfRange}`) }}
                </p>
              </div>
              <BaseButton variant="ghost" icon="trash" @click="toRemove = item">
                {{ t('follow.measures.detail.remove') }}
              </BaseButton>
            </li>
          </ul>
          <BaseButton
            v-if="cursor"
            variant="secondary"
            :loading="loadingMore"
            @click="loadHistory(false)"
          >
            {{ t('follow.measures.detail.loadMore') }}
          </BaseButton>
        </section>
      </div>

      <ConfirmDialog
        v-model:open="dialogOpen"
        :title="t('follow.measures.detail.removeTitle')"
        :description="t('follow.measures.detail.removeBody')"
        :confirm-label="t('follow.measures.detail.removeConfirm')"
        :cancel-label="t('follow.measures.detail.cancel')"
        danger
        @confirm="confirmRemove"
      />
    </PageLayout>
  </PatientShell>
</template>
