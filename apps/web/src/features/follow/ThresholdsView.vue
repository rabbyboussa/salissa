<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import SegmentedControl from '@/shared/ui/SegmentedControl.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { measuresApi, type MeasureKind, type Threshold, type ThresholdScope } from './follow-api';
import { editText, parseKindValue } from './measure-format';
import type { GlucoseUnit } from './scaled';
import { useGlucoseUnit } from './use-glucose-unit';

const { t } = useI18n();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const save = useAction();
const unit = useGlucoseUnit();

const list = useQuery({
  queryKey: ['measures', 'thresholds'],
  queryFn: ({ signal }) => measuresApi.thresholds(signal),
  retry: 1,
});

interface Row {
  key: string;
  kind: MeasureKind;
  scope: ThresholdScope;
  title: string;
}
const rows: Row[] = [
  {
    key: 'g-fasting',
    kind: 'GLUCOSE',
    scope: 'FASTING',
    title: t('follow.measures.thresholds.glucoseFasting'),
  },
  {
    key: 'g-after',
    kind: 'GLUCOSE',
    scope: 'AFTER_MEAL',
    title: t('follow.measures.thresholds.glucoseAfter'),
  },
  {
    key: 'bp',
    kind: 'BLOOD_PRESSURE',
    scope: 'ANY',
    title: t('follow.measures.kind.BLOOD_PRESSURE'),
  },
  { key: 'w', kind: 'WEIGHT', scope: 'ANY', title: t('follow.measures.kind.WEIGHT') },
  { key: 'p', kind: 'PULSE', scope: 'ANY', title: t('follow.measures.kind.PULSE') },
  { key: 't', kind: 'TEMPERATURE', scope: 'ANY', title: t('follow.measures.kind.TEMPERATURE') },
];

interface FormState {
  min1: string;
  max1: string;
  min2: string;
  max2: string;
  note: string;
}
const forms = reactive<Record<string, FormState>>(
  Object.fromEntries(
    rows.map((r) => [r.key, { min1: '', max1: '', min2: '', max2: '', note: '' }]),
  ),
);
const errors = reactive<Record<string, string>>({});
const savedKey = ref('');

function existing(row: Row): Threshold | undefined {
  return list.data.value?.items.find((th) => th.kind === row.kind && th.scope === row.scope);
}
function fill(glucoseUnit: GlucoseUnit): void {
  for (const row of rows) {
    const th = existing(row);
    forms[row.key] = {
      min1: editText(row.kind, th?.min1 ?? null, glucoseUnit),
      max1: editText(row.kind, th?.max1 ?? null, glucoseUnit),
      min2: editText(row.kind, th?.min2 ?? null, glucoseUnit),
      max2: editText(row.kind, th?.max2 ?? null, glucoseUnit),
      note: th?.note ?? '',
    };
  }
}
watch([() => list.data.value, unit], () => fill(unit.value), { immediate: true });

function unitLabel(row: Row): string {
  if (row.kind === 'GLUCOSE')
    return unit.value === 'G_L' ? t('follow.measures.form.gl') : t('follow.measures.form.mgdl');
  return t(`follow.measures.thresholds.unit.${row.kind}`);
}

async function submit(row: Row): Promise<void> {
  savedKey.value = '';
  errors[row.key] = '';
  const f = forms[row.key]!;
  const parse = (text: string): number | null | undefined => {
    if (text.trim() === '') return null;
    return parseKindValue(row.kind, text, unit.value) ?? undefined;
  };
  const values = {
    min1: parse(f.min1),
    max1: parse(f.max1),
    min2: parse(f.min2),
    max2: parse(f.max2),
  };
  if (Object.values(values).some((v) => v === undefined)) {
    errors[row.key] = t('follow.measures.form.invalidNumber', { example: '70' });
    return;
  }
  const v = values as Record<keyof typeof values, number | null>;
  if (v.min1 === null && v.max1 === null && v.min2 === null && v.max2 === null) {
    errors[row.key] = t('follow.measures.thresholds.atLeastOne');
    return;
  }
  if (
    (v.min1 !== null && v.max1 !== null && v.min1 > v.max1) ||
    (v.min2 !== null && v.max2 !== null && v.min2 > v.max2)
  ) {
    errors[row.key] = t('follow.measures.thresholds.order');
    return;
  }
  const done = await save.run(() =>
    measuresApi.setThreshold({
      kind: row.kind,
      scope: row.scope,
      ...v,
      note: f.note.trim() || null,
    }),
  );
  if (done) {
    savedKey.value = row.key;
    await client.invalidateQueries({ queryKey: ['measures'] });
  }
}

async function remove(row: Row): Promise<void> {
  savedKey.value = '';
  const done = await save.run(async () => {
    await measuresApi.removeThreshold(row.kind, row.scope);
    return true;
  });
  if (done) await client.invalidateQueries({ queryKey: ['measures'] });
}
</script>

<template>
  <PatientShell>
    <PageLayout
      wide
      :title="t('follow.measures.thresholds.title')"
      :lead="t('follow.measures.thresholds.lead')"
    >
      <StateView v-if="list.isPending.value" kind="loading" :title="t('common.loading')" />
      <StateView
        v-else-if="list.isError.value"
        kind="error"
        :title="errorMessage(list.error.value)"
      >
        <template #action
          ><BaseButton @click="list.refetch()">{{ t('common.retry') }}</BaseButton></template
        >
      </StateView>
      <template v-else>
        <SegmentedControl
          v-model="unit"
          :legend="t('follow.measures.form.glucoseUnit')"
          :options="[
            { value: 'MG_DL', label: t('follow.measures.form.mgdl') },
            { value: 'G_L', label: t('follow.measures.form.gl') },
          ]"
        />
        <StatusBanner v-if="save.error.value" variant="error" :title="t('common.errorPrefix')">{{
          save.error.value
        }}</StatusBanner>
        <div class="grid gap-4 lg:grid-cols-2 lg:items-start">
          <form
            v-for="row in rows"
            :key="row.key"
            class="flex flex-col gap-3 rounded-card border-2 border-line bg-surface p-4"
            :data-testid="`threshold-${row.key}`"
            novalidate
            @submit.prevent="submit(row)"
          >
            <h2 class="text-xl font-bold">
              {{ row.title }} <span class="font-normal text-muted">({{ unitLabel(row) }})</span>
            </h2>
            <template v-if="row.kind === 'BLOOD_PRESSURE'">
              <BaseInput
                v-model="forms[row.key]!.min1"
                :label="t('follow.measures.thresholds.systolicMin')"
                inputmode="numeric"
                :error="errors[row.key] || undefined"
              />
              <BaseInput
                v-model="forms[row.key]!.max1"
                :label="t('follow.measures.thresholds.systolicMax')"
                inputmode="numeric"
              />
              <BaseInput
                v-model="forms[row.key]!.min2"
                :label="t('follow.measures.thresholds.diastolicMin')"
                inputmode="numeric"
              />
              <BaseInput
                v-model="forms[row.key]!.max2"
                :label="t('follow.measures.thresholds.diastolicMax')"
                inputmode="numeric"
              />
            </template>
            <template v-else>
              <BaseInput
                v-model="forms[row.key]!.min1"
                :label="t('follow.measures.thresholds.min')"
                inputmode="numeric"
                :error="errors[row.key] || undefined"
              />
              <BaseInput
                v-model="forms[row.key]!.max1"
                :label="t('follow.measures.thresholds.max')"
                inputmode="numeric"
              />
            </template>
            <BaseInput
              v-model="forms[row.key]!.note"
              :label="t('follow.measures.thresholds.note')"
              :hint="t('follow.measures.thresholds.noteHint')"
            />
            <StatusBanner
              v-if="savedKey === row.key"
              variant="success"
              :title="t('follow.measures.thresholds.saved')"
            />
            <div class="flex flex-wrap gap-3">
              <BaseButton type="submit" :loading="save.pending.value">{{
                t('follow.measures.thresholds.save')
              }}</BaseButton>
              <BaseButton
                v-if="existing(row)"
                variant="secondary"
                :disabled="save.pending.value"
                @click="remove(row)"
              >
                {{ t('follow.measures.thresholds.remove') }}
              </BaseButton>
            </div>
          </form>
        </div>
      </template>
    </PageLayout>
  </PatientShell>
</template>
