<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { TODAY_KEY } from '@/features/intakes/use-today';
import { useAction } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCheckbox from '@/shared/ui/BaseCheckbox.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import BaseRadioGroup from '@/shared/ui/BaseRadioGroup.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import StepProgress from '@/shared/ui/StepProgress.vue';
import { treatmentsApi } from './treatments-api';
import {
  buildInput,
  draftFromTreatment,
  emptyDraft,
  stepsFor,
  validateStep,
  type StepId,
  type WizardDraft,
} from './wizard-model';

const { t, tm } = useI18n();
const route = useRoute();
const router = useRouter();
const client = useQueryClient();
const action = useAction();

const editId = computed(() => (typeof route.params['id'] === 'string' ? route.params['id'] : null));
const todayLocal = new Date().toLocaleDateString('en-CA');
const draft = reactive<WizardDraft>(emptyDraft(todayLocal));
const errors = ref<Record<string, string>>({});
const index = ref(0);
const photo = ref<File | null>(null);
const photoError = ref('');

const existing = useQuery({
  queryKey: computed(() => ['treatments', 'one', editId.value]),
  queryFn: ({ signal }) => treatmentsApi.get(editId.value as string, signal),
  enabled: computed(() => editId.value !== null),
  retry: 0,
});
watch(
  () => existing.data.value,
  (value) => {
    if (value) Object.assign(draft, draftFromTreatment(value));
  },
  { immediate: true },
);

const steps = computed<StepId[]>(() => stepsFor(draft.kind));
const step = computed<StepId>(
  () => steps.value[Math.min(index.value, steps.value.length - 1)] as StepId,
);
const isLast = computed(() => index.value >= steps.value.length - 1);

const err = (field: string): string | undefined => {
  const key = errors.value[field];
  return key ? t(`validation.${key}`) : undefined;
};

function next(): void {
  errors.value = validateStep(step.value, draft);
  if (Object.keys(errors.value).length === 0) index.value += 1;
}
function back(): void {
  errors.value = {};
  if (index.value > 0) index.value -= 1;
  else void router.push({ name: 'treatments' });
}

const kindOptions = computed(() =>
  (['DAILY', 'WEEKDAYS', 'EVERY_X_DAYS', 'EVERY_X_HOURS', 'AS_NEEDED'] as const).map((value) => ({
    value,
    label: t(`care.wizard.kind.${value}`),
  })),
);
const mealOptions = computed(() =>
  (['NONE', 'BEFORE', 'DURING', 'AFTER'] as const).map((value) => ({
    value,
    label: t(`care.meal.${value}`),
  })),
);
const weekdayNames = computed(() => tm('care.wizard.weekdayNames') as unknown as string[]);

function toggleDay(day: number, on: boolean): void {
  draft.weekdays = on
    ? [...new Set([...draft.weekdays, day])]
    : draft.weekdays.filter((d) => d !== day);
}

function pickPhoto(event: Event): void {
  const file = (event.target as HTMLInputElement).files?.[0] ?? null;
  photoError.value = '';
  if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    photo.value = null;
    photoError.value = t('care.treatments.photo.errorType');
    return;
  }
  photo.value = file;
}

async function save(): Promise<void> {
  const saved = await action.run(async () => {
    const input = buildInput(draft);
    const result = editId.value
      ? await treatmentsApi.update(editId.value, {
          ...input,
          endsOn: draft.endsOn === '' ? null : draft.endsOn,
          instructions: draft.instructions.trim() === '' ? null : draft.instructions.trim(),
        })
      : await treatmentsApi.create(input);
    if (photo.value) await treatmentsApi.setPhoto(result.id, photo.value);
    return result;
  });
  if (!saved) return;
  await Promise.all([
    client.invalidateQueries({ queryKey: ['treatments'] }),
    client.invalidateQueries({ queryKey: TODAY_KEY }),
  ]);
  await router.push({ name: 'treatments' });
}

const scheduleSummary = computed(() => {
  const times = draft.times.slice().sort().join(', ').replaceAll(':', ' h ');
  const days = draft.weekdays.map((d) => weekdayNames.value[d - 1] ?? '').join(', ');
  return t(`care.treatments.schedule.${draft.kind}`, {
    times,
    days,
    n: draft.kind === 'EVERY_X_HOURS' ? draft.intervalHours : draft.intervalDays,
  });
});
</script>

<template>
  <PatientShell>
    <StateView
      v-if="editId && existing.isPending.value"
      kind="loading"
      :title="t('common.loading')"
    />
    <StateView
      v-else-if="editId && existing.isError.value"
      kind="error"
      :title="t('errors.not_found')"
    >
      <template #action>
        <BaseButton @click="router.push({ name: 'treatments' })">{{
          t('care.wizard.back')
        }}</BaseButton>
      </template>
    </StateView>
    <PageLayout
      v-else
      :key="step"
      :title="step === 'summary' ? t('care.wizard.summaryTitle') : t(stepTitleKey(step))"
      :lead="step === 'summary' ? t('care.wizard.summaryHint') : undefined"
    >
      <StepProgress
        :current="index + 1"
        :total="steps.length"
        :label="t('care.wizard.stepOf', { n: index + 1, total: steps.length })"
      />

      <form class="flex flex-col gap-5" novalidate @submit.prevent="isLast ? save() : next()">
        <template v-if="step === 'name'">
          <BaseInput
            v-model="draft.name"
            :label="t('care.wizard.name.label')"
            :hint="t('care.wizard.name.hint')"
            :error="err('name')"
            required
            autocomplete="off"
          />
        </template>

        <template v-else-if="step === 'dose'">
          <BaseInput
            v-model="draft.form"
            :label="t('care.wizard.dose.form')"
            :error="err('form')"
            required
            autocomplete="off"
          />
          <BaseInput
            v-model="draft.dosageText"
            :label="t('care.wizard.dose.dosage')"
            :hint="t('care.wizard.dose.hint')"
            :error="err('dosageText')"
            required
            autocomplete="off"
          />
          <BaseInput
            v-model="draft.quantity"
            :label="t('care.wizard.dose.quantity')"
            :error="err('quantity')"
            inputmode="numeric"
            required
            autocomplete="off"
          />
        </template>

        <template v-else-if="step === 'kind'">
          <BaseRadioGroup
            v-model="draft.kind"
            :legend="t('care.wizard.kind.title')"
            :options="kindOptions"
          />
        </template>

        <template v-else-if="step === 'times'">
          <p class="text-muted">{{ t('care.wizard.times.hint') }}</p>
          <fieldset v-if="draft.kind === 'WEEKDAYS'" class="flex flex-col gap-3">
            <legend class="mb-2 text-lg font-bold">{{ t('care.wizard.times.days') }}</legend>
            <BaseCheckbox
              v-for="(name, i) in weekdayNames"
              :key="name"
              :label="name"
              :model-value="draft.weekdays.includes(i + 1)"
              @update:model-value="toggleDay(i + 1, $event === true)"
            />
            <p v-if="err('weekdays')" class="font-bold text-danger" role="alert">
              {{ err('weekdays') }}
            </p>
          </fieldset>
          <BaseInput
            v-if="draft.kind === 'EVERY_X_DAYS'"
            v-model="draft.intervalDays"
            :label="t('care.wizard.times.everyDays')"
            :error="err('intervalDays')"
            inputmode="numeric"
            required
          />
          <BaseInput
            v-if="draft.kind === 'EVERY_X_HOURS'"
            v-model="draft.intervalHours"
            :label="t('care.wizard.times.everyHours')"
            :error="err('intervalHours')"
            inputmode="numeric"
            required
          />
          <div v-for="(_, i) in draft.times" :key="i" class="flex flex-wrap items-end gap-3">
            <label class="flex flex-col gap-2 text-lg font-bold">
              {{ t('care.wizard.times.label', { n: i + 1 }) }}
              <input
                v-model="draft.times[i]"
                type="time"
                class="min-h-12 rounded-control border-2 border-line bg-surface px-3 text-xl"
              />
            </label>
            <BaseButton
              v-if="draft.times.length > 1"
              variant="secondary"
              @click="draft.times.splice(i, 1)"
            >
              {{ t('care.wizard.times.remove') }}
            </BaseButton>
          </div>
          <p v-if="err('times')" class="font-bold text-danger" role="alert">{{ err('times') }}</p>
          <BaseButton
            v-if="draft.kind !== 'EVERY_X_HOURS' && draft.times.length < 24"
            variant="secondary"
            @click="draft.times.push('12:00')"
          >
            {{ t('care.wizard.times.add') }}
          </BaseButton>
        </template>

        <template v-else-if="step === 'meal'">
          <p class="text-muted">{{ t('care.wizard.meal.hint') }}</p>
          <BaseRadioGroup
            v-model="draft.meal"
            :legend="t('care.wizard.meal.title')"
            :options="mealOptions"
          />
        </template>

        <template v-else-if="step === 'dates'">
          <label class="flex flex-col gap-2 text-lg font-bold">
            {{ t('care.wizard.dates.start') }}
            <input
              v-model="draft.startsOn"
              type="date"
              class="min-h-12 rounded-control border-2 border-line bg-surface px-3 text-xl"
            />
          </label>
          <p v-if="err('startsOn')" class="font-bold text-danger" role="alert">
            {{ err('startsOn') }}
          </p>
          <label class="flex flex-col gap-2 text-lg font-bold">
            {{ t('care.wizard.dates.end') }}
            <input
              v-model="draft.endsOn"
              type="date"
              class="min-h-12 rounded-control border-2 border-line bg-surface px-3 text-xl"
            />
          </label>
          <p v-if="err('endsOn')" class="font-bold text-danger" role="alert">{{ err('endsOn') }}</p>
        </template>

        <template v-else-if="step === 'stock'">
          <BaseInput
            v-model="draft.stock"
            :label="t('care.wizard.stock.label')"
            :hint="t('care.wizard.stock.hint')"
            :error="err('stock')"
            inputmode="numeric"
            :optional-label="t('common.optional')"
          />
        </template>

        <template v-else-if="step === 'instructions'">
          <BaseInput
            v-model="draft.instructions"
            :label="t('care.wizard.instructions.label')"
            :hint="t('care.wizard.instructions.hint')"
            :error="err('instructions')"
            :optional-label="t('common.optional')"
          />
        </template>

        <template v-else>
          <dl class="flex flex-col gap-3 rounded-card border-2 border-line bg-surface p-4 text-lg">
            <div>
              <dt class="font-bold">{{ draft.name }}</dt>
              <dd>{{ draft.dosageText }} · {{ draft.form }} · {{ draft.quantity }}</dd>
            </div>
            <div>
              <dd>{{ scheduleSummary }}</dd>
            </div>
            <div>
              <dd>{{ t(`care.meal.${draft.meal}`) }}</dd>
            </div>
            <div v-if="draft.instructions">
              <dd>{{ draft.instructions }}</dd>
            </div>
          </dl>
          <label class="flex flex-col gap-2 text-lg font-bold">
            {{ t('care.treatments.photo.add') }}
            <span class="font-normal text-muted">{{ t('care.treatments.photo.hint') }}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              class="min-h-12 text-base"
              @change="pickPhoto"
            />
          </label>
          <p v-if="photoError" class="font-bold text-danger" role="alert">{{ photoError }}</p>
        </template>

        <StatusBanner v-if="action.error.value" variant="error" :title="t('common.errorPrefix')">
          {{ action.error.value }}
        </StatusBanner>

        <div class="flex flex-col gap-3">
          <BaseButton
            type="submit"
            size="large"
            block
            :loading="action.pending.value"
            :loading-label="t('care.wizard.saving')"
          >
            {{ isLast ? t('care.wizard.save') : t('care.wizard.next') }}
          </BaseButton>
          <BaseButton variant="ghost" block @click="back">{{ t('care.wizard.back') }}</BaseButton>
        </div>
      </form>
    </PageLayout>
  </PatientShell>
</template>

<script lang="ts">
import type { StepId as Step } from './wizard-model';

const TITLES: Record<Step, string> = {
  name: 'care.wizard.name.title',
  dose: 'care.wizard.dose.title',
  kind: 'care.wizard.kind.title',
  times: 'care.wizard.times.title',
  meal: 'care.wizard.meal.title',
  dates: 'care.wizard.dates.title',
  stock: 'care.wizard.stock.title',
  instructions: 'care.wizard.instructions.title',
  summary: 'care.wizard.summaryTitle',
};
export function stepTitleKey(step: Step): string {
  return TITLES[step];
}
</script>
