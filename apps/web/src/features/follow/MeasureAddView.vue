<script setup lang="ts">
import { useQueryClient } from '@tanstack/vue-query';
import { computed, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useAction } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import BaseTextarea from '@/shared/ui/BaseTextarea.vue';
import LinkButton from '@/shared/ui/LinkButton.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import SegmentedControl from '@/shared/ui/SegmentedControl.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import {
  MEASURE_KINDS,
  measuresApi,
  type MeasureContext,
  type MeasureInput,
  type MeasureKind,
} from './follow-api';
import { parseGlucose, parseScaled, type GlucoseUnit } from './scaled';
import { useGlucoseUnit } from './use-glucose-unit';

const { t } = useI18n();
const route = useRoute();
const client = useQueryClient();
const save = useAction();
const unit = useGlucoseUnit();

const kind = computed<MeasureKind>(() => {
  const raw = String(route.params['kind'] ?? '');
  return (MEASURE_KINDS as string[]).includes(raw) ? (raw as MeasureKind) : 'GLUCOSE';
});
const form = reactive({ v1: '', v2: '', text: '' });
const context = ref<MeasureContext>('FASTING');
const error = ref('');
const saved = ref(false);
/** Même identifiant tant que la saisie est la même : un renvoi (réseau instable) ne crée pas de doublon. */
const clientEventId = ref(crypto.randomUUID());

const example: Record<MeasureKind, string> = {
  GLUCOSE: '105',
  BLOOD_PRESSURE: '120',
  WEIGHT: '70,5',
  PULSE: '72',
  TEMPERATURE: '36,8',
  SYMPTOM: '',
};

function build(): MeasureInput | null {
  const base = { clientEventId: clientEventId.value, kind: kind.value };
  if (kind.value === 'SYMPTOM') {
    const text = form.text.trim();
    return text && text.length <= 200 ? { ...base, symptomText: text } : null;
  }
  if (kind.value === 'GLUCOSE') {
    const value = parseGlucose(form.v1, unit.value);
    return value === null ? null : { ...base, value1: value, context: context.value };
  }
  if (kind.value === 'BLOOD_PRESSURE') {
    const high = parseScaled(form.v1, 0);
    const low = parseScaled(form.v2, 0);
    return high === null || low === null ? null : { ...base, value1: high, value2: low };
  }
  const decimals = kind.value === 'WEIGHT' || kind.value === 'TEMPERATURE' ? 1 : 0;
  const value = parseScaled(form.v1, decimals);
  return value === null ? null : { ...base, value1: value };
}

async function submit(): Promise<void> {
  saved.value = false;
  error.value =
    kind.value === 'SYMPTOM'
      ? t('follow.measures.form.symptomEmpty')
      : t('follow.measures.form.invalidNumber', { example: example[kind.value] });
  const input = build();
  if (!input) return;
  error.value = '';
  const result = await save.run(() => measuresApi.create(input));
  if (result) {
    saved.value = true;
    await client.invalidateQueries({ queryKey: ['measures'] });
  }
}

function another(): void {
  form.v1 = '';
  form.v2 = '';
  form.text = '';
  saved.value = false;
  clientEventId.value = crypto.randomUUID();
}

const units: Array<{ value: GlucoseUnit; label: string }> = [
  { value: 'MG_DL', label: t('follow.measures.form.mgdl') },
  { value: 'G_L', label: t('follow.measures.form.gl') },
];
const contexts: Array<{ value: MeasureContext; label: string }> = [
  { value: 'FASTING', label: t('follow.measures.form.fasting') },
  { value: 'AFTER_MEAL', label: t('follow.measures.form.afterMeal') },
];
</script>

<template>
  <PatientShell>
    <PageLayout
      :title="t('follow.measures.form.title', { kind: t(`follow.measures.kind.${kind}`) })"
    >
      <template v-if="saved">
        <StatusBanner variant="success" :title="t('follow.measures.form.saved')" />
        <div class="flex flex-col gap-3">
          <BaseButton size="large" block @click="another">{{
            t('follow.measures.form.another')
          }}</BaseButton>
          <LinkButton to="/mesures" size="large" block>{{ t('follow.measures.title') }}</LinkButton>
        </div>
      </template>
      <form v-else class="flex flex-col gap-4" novalidate @submit.prevent="submit">
        <template v-if="kind === 'GLUCOSE'">
          <SegmentedControl
            v-model="unit"
            :legend="t('follow.measures.form.glucoseUnit')"
            :options="units"
          />
          <SegmentedControl
            v-model="context"
            :legend="t('follow.measures.form.context')"
            :options="contexts"
          />
          <BaseInput
            v-model="form.v1"
            :label="`${t('follow.measures.form.glucose')} (${unit === 'G_L' ? t('follow.measures.form.gl') : t('follow.measures.form.mgdl')})`"
            inputmode="numeric"
            :hint="unit === 'G_L' ? '1,05' : '105'"
            :error="error || undefined"
            required
          />
        </template>
        <template v-else-if="kind === 'BLOOD_PRESSURE'">
          <BaseInput
            v-model="form.v1"
            :label="t('follow.measures.form.systolic')"
            inputmode="numeric"
            :error="error || undefined"
            required
          />
          <BaseInput
            v-model="form.v2"
            :label="t('follow.measures.form.diastolic')"
            inputmode="numeric"
            required
          />
        </template>
        <BaseInput
          v-else-if="kind === 'WEIGHT'"
          v-model="form.v1"
          :label="t('follow.measures.form.weight')"
          :hint="t('follow.measures.form.weightHint')"
          inputmode="numeric"
          :error="error || undefined"
          required
        />
        <BaseInput
          v-else-if="kind === 'PULSE'"
          v-model="form.v1"
          :label="t('follow.measures.form.pulse')"
          inputmode="numeric"
          :error="error || undefined"
          required
        />
        <BaseInput
          v-else-if="kind === 'TEMPERATURE'"
          v-model="form.v1"
          :label="t('follow.measures.form.temperature')"
          :hint="t('follow.measures.form.temperatureHint')"
          inputmode="numeric"
          :error="error || undefined"
          required
        />
        <BaseTextarea
          v-else
          v-model="form.text"
          :label="t('follow.measures.form.symptom')"
          :hint="t('follow.measures.form.symptomHint')"
          :maxlength="200"
          :error="error || undefined"
          required
        />
        <StatusBanner v-if="save.error.value" variant="error" :title="t('common.errorPrefix')">
          {{ save.error.value }}
        </StatusBanner>
        <BaseButton type="submit" size="large" block :loading="save.pending.value">
          {{ t('follow.measures.form.save') }}
        </BaseButton>
      </form>
    </PageLayout>
  </PatientShell>
</template>
