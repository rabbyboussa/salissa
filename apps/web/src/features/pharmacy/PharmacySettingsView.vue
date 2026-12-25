<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { Pharmacy } from '@/features/orders/orders-api';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCard from '@/shared/ui/BaseCard.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { pharmacyApi } from './pharmacy-api';
import PharmacistShell from './PharmacistShell.vue';

const { t } = useI18n();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const action = useAction();
const saved = ref('');

const pharmacy = useQuery({
  queryKey: ['pharmacy', 'mine'],
  queryFn: ({ signal }) => pharmacyApi.mine(signal),
  retry: 1,
});

const form = reactive({
  name: '',
  city: '',
  district: '',
  landmark: '',
  phone: '',
  validity: '48',
});
const hours = reactive<Record<number, { opens: string; closes: string }>>({});
const duty = reactive({ from: '', to: '' });

const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const toMinutes = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

watch(
  () => pharmacy.data.value,
  (value) => {
    if (!value) return;
    Object.assign(form, {
      name: value.name,
      city: value.city,
      district: value.district,
      landmark: value.landmark ?? '',
      phone: value.phone,
      validity: String(value.quoteValidityHours),
    });
    for (let d = 1; d <= 7; d += 1) {
      const day = value.hours.find((h) => h.weekday === d);
      hours[d] = {
        opens: day ? toTime(day.opensMin) : '',
        closes: day ? toTime(day.closesMin) : '',
      };
    }
  },
  { immediate: true },
);

function store(next: Pharmacy): void {
  client.setQueryData(['pharmacy', 'mine'], next);
}
async function run(fn: () => Promise<Pharmacy>, ok: string): Promise<void> {
  saved.value = '';
  const result = await action.run(fn);
  if (result) {
    store(result);
    saved.value = ok;
  }
}
const saveInfo = () =>
  run(
    () =>
      pharmacyApi.settings({
        name: form.name.trim(),
        city: form.city.trim(),
        district: form.district.trim(),
        landmark: form.landmark.trim(),
        phone: form.phone.trim(),
        quoteValidityHours: Number(form.validity),
      }),
    t('orders.pharmacist.saved'),
  );
const saveHours = () =>
  run(
    () =>
      pharmacyApi.setHours(
        [1, 2, 3, 4, 5, 6, 7]
          .filter((d) => hours[d]?.opens && hours[d]?.closes)
          .map((d) => ({
            weekday: d,
            opensMin: toMinutes(hours[d]!.opens),
            closesMin: toMinutes(hours[d]!.closes),
          })),
      ),
    t('orders.pharmacist.saved'),
  );
async function addDuty(): Promise<void> {
  if (!duty.from || !duty.to) return;
  await run(() => pharmacyApi.addDuty(duty.from, duty.to), t('orders.pharmacist.saved'));
  duty.from = duty.to = '';
}
const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
</script>

<template>
  <PharmacistShell>
    <PageLayout
      wide
      :title="t('orders.pharmacist.settingsTitle')"
      :lead="t('orders.pharmacist.settingsLead')"
    >
      <StateView v-if="pharmacy.isPending.value" kind="loading" :title="t('common.loading')" />
      <StateView
        v-else-if="pharmacy.isError.value"
        kind="error"
        :title="errorMessage(pharmacy.error.value)"
      >
        <template #action
          ><BaseButton @click="pharmacy.refetch()">{{ t('common.retry') }}</BaseButton></template
        >
      </StateView>
      <template v-else-if="pharmacy.data.value">
        <StatusBanner
          :variant="pharmacy.data.value.status === 'APPROVED' ? 'success' : 'warning'"
          :title="t(`orders.pharmacist.status.${pharmacy.data.value.status}`)"
        />
        <StatusBanner v-if="action.error.value" variant="error" :title="t('common.errorPrefix')">{{
          action.error.value
        }}</StatusBanner>
        <StatusBanner v-if="saved" variant="success" :title="saved" />

        <div class="grid gap-8 lg:grid-cols-2 lg:items-start">
          <BaseCard as="section" :title="t('orders.pharmacist.settingsTitle')">
            <form class="flex flex-col gap-4" novalidate @submit.prevent="saveInfo">
              <BaseInput v-model="form.name" :label="t('orders.pharmacist.name')" required />
              <BaseInput v-model="form.city" :label="t('orders.pharmacist.city')" required />
              <BaseInput
                v-model="form.district"
                :label="t('orders.pharmacist.district')"
                required
              />
              <BaseInput v-model="form.landmark" :label="t('orders.pharmacist.landmark')" />
              <BaseInput
                v-model="form.phone"
                :label="t('orders.pharmacist.phone')"
                type="tel"
                required
              />
              <BaseInput
                v-model="form.validity"
                :label="t('orders.pharmacist.validityLabel')"
                inputmode="numeric"
              />
              <BaseButton type="submit" :loading="action.pending.value">{{
                t('orders.pharmacist.save')
              }}</BaseButton>
            </form>
          </BaseCard>

          <div class="flex flex-col gap-8">
            <BaseCard as="section" :title="t('orders.pharmacist.hoursTitle')">
              <p>{{ t('orders.pharmacist.hoursLead') }}</p>
              <form class="mt-4 flex flex-col gap-4" novalidate @submit.prevent="saveHours">
                <fieldset
                  v-for="d in 7"
                  :key="d"
                  class="flex min-w-0 flex-col gap-2 rounded-control border-2 border-line p-3"
                >
                  <legend class="px-1 font-bold">{{ t(`orders.weekday.${d}`) }}</legend>
                  <div class="grid grid-cols-2 gap-3">
                    <BaseInput
                      v-model="hours[d]!.opens"
                      type="time"
                      :label="t('orders.pharmacist.opens')"
                    />
                    <BaseInput
                      v-model="hours[d]!.closes"
                      type="time"
                      :label="t('orders.pharmacist.closes')"
                    />
                  </div>
                </fieldset>
                <BaseButton type="submit" :loading="action.pending.value">{{
                  t('orders.pharmacist.save')
                }}</BaseButton>
              </form>
            </BaseCard>

            <BaseCard as="section" :title="t('orders.pharmacist.dutyTitle')">
              <p v-if="pharmacy.data.value.duties.length === 0" class="text-muted">
                {{ t('orders.pharmacist.dutyNone') }}
              </p>
              <ul v-else class="flex flex-col gap-2">
                <li
                  v-for="d in pharmacy.data.value.duties"
                  :key="d.id"
                  class="flex flex-wrap items-center justify-between gap-2"
                >
                  <span class="font-bold">{{
                    t('orders.pharmacist.dutyRange', { from: day(d.fromDate), to: day(d.toDate) })
                  }}</span>
                  <BaseButton
                    variant="secondary"
                    icon="trash"
                    :aria-label="
                      t('orders.pharmacist.dutyRemove', {
                        from: day(d.fromDate),
                        to: day(d.toDate),
                      })
                    "
                    @click="run(() => pharmacyApi.removeDuty(d.id), t('orders.pharmacist.saved'))"
                  >
                    {{ t('orders.pharmacist.dutyRemoveShort') }}
                  </BaseButton>
                </li>
              </ul>
              <form class="mt-4 flex flex-col gap-3" novalidate @submit.prevent="addDuty">
                <BaseInput
                  v-model="duty.from"
                  type="date"
                  :label="t('orders.pharmacist.dutyFrom')"
                />
                <BaseInput v-model="duty.to" type="date" :label="t('orders.pharmacist.dutyTo')" />
                <BaseButton type="submit" icon="plus" :disabled="!duty.from || !duty.to">{{
                  t('orders.pharmacist.dutyAdd')
                }}</BaseButton>
              </form>
            </BaseCard>
          </div>
        </div>
      </template>
    </PageLayout>
  </PharmacistShell>
</template>
