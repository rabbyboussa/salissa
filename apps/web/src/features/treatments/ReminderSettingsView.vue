<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { onMounted, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCheckbox from '@/shared/ui/BaseCheckbox.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { settingsApi } from './treatments-api';
import { usePush } from './use-push';

const { t } = useI18n();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const save = useAction();
const pushAction = useAction();
const push = usePush();

const settings = useQuery({
  queryKey: ['settings', 'reminders'],
  queryFn: ({ signal }) => settingsApi.get(signal),
  retry: 1,
});
const form = reactive({
  second: '15',
  sms: '30',
  missed: '60',
  helpEscalation: '10',
  missedEscalation: '20',
  showName: false,
});
const fieldError = ref('');
const saved = ref(false);

watch(
  () => settings.data.value,
  (value) => {
    if (!value) return;
    form.second = String(value.secondReminderAfterMin);
    form.sms = String(value.smsAfterMin);
    form.missed = String(value.missedAfterMin);
    form.helpEscalation = String(value.helpEscalationAfterMin);
    form.missedEscalation = String(value.missedEscalationAfterMin);
    form.showName = value.showNameInNotifications;
  },
  { immediate: true },
);
onMounted(() => void push.refresh());

const isIos = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);

async function submit(): Promise<void> {
  saved.value = false;
  fieldError.value = '';
  const [second, sms, missed, helpEscalation, missedEscalation] = [
    form.second,
    form.sms,
    form.missed,
    form.helpEscalation,
    form.missedEscalation,
  ].map((v) => Number(v.trim()));
  if (
    ![second, sms, missed, helpEscalation, missedEscalation].every(
      (n) => Number.isInteger(n) && (n as number) > 0,
    )
  ) {
    fieldError.value = t('validation.careIntervalDays');
    return;
  }
  const result = await save.run(() =>
    settingsApi.update({
      secondReminderAfterMin: second as number,
      smsAfterMin: sms as number,
      missedAfterMin: missed as number,
      helpEscalationAfterMin: helpEscalation as number,
      missedEscalationAfterMin: missedEscalation as number,
      showNameInNotifications: form.showName,
    }),
  );
  if (result) {
    saved.value = true;
    await client.invalidateQueries({ queryKey: ['settings'] });
  }
}
</script>

<template>
  <PatientShell>
    <PageLayout :title="t('care.settings.title')" :lead="t('care.settings.lead')">
      <StateView v-if="settings.isPending.value" kind="loading" :title="t('common.loading')" />
      <StateView
        v-else-if="settings.isError.value"
        kind="error"
        :title="errorMessage(settings.error.value)"
      >
        <template #action
          ><BaseButton @click="settings.refetch()">{{ t('common.retry') }}</BaseButton></template
        >
      </StateView>
      <template v-else>
        <section
          class="flex flex-col gap-3 rounded-card border-2 border-line bg-surface p-4"
          aria-labelledby="push-title"
        >
          <h2 id="push-title" class="text-xl font-bold">{{ t('care.settings.push.title') }}</h2>
          <p>{{ t('care.settings.push.body') }}</p>
          <p v-if="push.state.value === 'on'" class="font-bold text-success">
            {{ t('care.settings.push.on') }}
          </p>
          <p v-else-if="push.state.value === 'denied'" class="font-bold" role="alert">
            {{ t('care.settings.push.denied') }}
          </p>
          <p v-else-if="push.state.value === 'unsupported'" class="font-bold">
            {{ t('care.settings.push.unsupported') }}
          </p>
          <p v-else-if="push.state.value === 'unavailable'" class="font-bold">
            {{ t('care.settings.push.unavailable') }}
          </p>
          <BaseButton
            v-if="push.state.value === 'off'"
            :loading="pushAction.pending.value"
            @click="pushAction.run(() => push.enable())"
          >
            {{ t('care.settings.push.enable') }}
          </BaseButton>
          <BaseButton
            v-else-if="push.state.value === 'on'"
            variant="secondary"
            :loading="pushAction.pending.value"
            @click="pushAction.run(() => push.disable())"
          >
            {{ t('care.settings.push.disable') }}
          </BaseButton>
          <StatusBanner
            v-if="pushAction.error.value"
            variant="error"
            :title="t('common.errorPrefix')"
            >{{ pushAction.error.value }}</StatusBanner
          >
          <div v-if="isIos" class="rounded-control border-2 border-primary bg-info-bg p-3">
            <p class="font-bold">{{ t('care.settings.push.iosTitle') }}</p>
            <p>{{ t('care.settings.push.iosBody') }}</p>
          </div>
        </section>

        <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
          <BaseInput
            v-model="form.second"
            :label="t('care.settings.second')"
            inputmode="numeric"
            :error="fieldError || undefined"
            required
          />
          <BaseInput
            v-model="form.sms"
            :label="t('care.settings.sms')"
            inputmode="numeric"
            required
          />
          <BaseInput
            v-model="form.missed"
            :label="t('care.settings.missed')"
            inputmode="numeric"
            required
          />
          <BaseInput
            v-model="form.helpEscalation"
            :label="t('care.settings.helpEscalation')"
            inputmode="numeric"
            required
          />
          <BaseInput
            v-model="form.missedEscalation"
            :label="t('care.settings.missedEscalation')"
            inputmode="numeric"
            required
          />
          <BaseCheckbox
            v-model="form.showName"
            :label="t('care.settings.showName')"
            :description="t('care.settings.showNameHint')"
          />
          <StatusBanner v-if="save.error.value" variant="error" :title="t('common.errorPrefix')">{{
            save.error.value
          }}</StatusBanner>
          <StatusBanner v-if="saved" variant="success" :title="t('care.settings.saved')" />
          <BaseButton type="submit" size="large" block :loading="save.pending.value">{{
            t('care.settings.save')
          }}</BaseButton>
        </form>
        <p class="text-muted">{{ t('care.settings.limits') }}</p>
      </template>
    </PageLayout>
  </PatientShell>
</template>
