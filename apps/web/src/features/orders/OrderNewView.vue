<script setup lang="ts">
import { useMutation, useQuery } from '@tanstack/vue-query';
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import BaseTextarea from '@/shared/ui/BaseTextarea.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { ordersApi } from './orders-api';

const { t } = useI18n();
const router = useRouter();
const errorMessage = useErrorMessage();
const search = ref('');
const term = ref('');
const note = ref('');
let timer: ReturnType<typeof setTimeout> | undefined;
watch(search, (value) => {
  clearTimeout(timer);
  timer = setTimeout(() => (term.value = value.trim()), 300);
});

const pharmacies = useQuery({
  queryKey: ['pharmacies', term],
  queryFn: ({ signal }) => ordersApi.pharmacies(term.value, signal),
  retry: 1,
});

const create = useMutation({
  mutationFn: (pharmacyId: string) =>
    ordersApi.create({ pharmacyId, ...(note.value.trim() ? { note: note.value.trim() } : {}) }),
  onSuccess: (order) => router.push(`/commandes/${order.id}`),
});
</script>

<template>
  <PatientShell>
    <PageLayout wide :title="t('orders.patient.pickTitle')" :lead="t('orders.patient.pickLead')">
      <div class="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:items-start">
        <div class="flex flex-col gap-4 rounded-card border-2 border-line bg-surface p-4">
          <BaseInput v-model="search" type="search" :label="t('orders.patient.search')" />
          <BaseTextarea
            v-model="note"
            :label="t('orders.patient.noteLabel')"
            :hint="t('orders.patient.noteHint')"
            :maxlength="500"
          />
        </div>

        <div class="flex flex-col gap-4">
          <StatusBanner
            v-if="create.isError.value"
            variant="error"
            :title="errorMessage(create.error.value)"
          />
          <StateView
            v-if="pharmacies.isPending.value"
            kind="loading"
            :title="t('common.loading')"
          />
          <StateView
            v-else-if="pharmacies.isError.value"
            kind="error"
            :title="errorMessage(pharmacies.error.value)"
          >
            <template #action
              ><BaseButton @click="pharmacies.refetch()">{{
                t('common.retry')
              }}</BaseButton></template
            >
          </StateView>
          <StateView
            v-else-if="(pharmacies.data.value?.items ?? []).length === 0"
            kind="empty"
            :title="t('orders.patient.noPharmacy')"
          >
            {{ t('orders.patient.noPharmacyBody') }}
          </StateView>
          <ul v-else class="flex flex-col gap-4" data-testid="pharmacies">
            <li
              v-for="pharmacy in pharmacies.data.value?.items"
              :key="pharmacy.id"
              class="flex flex-col gap-2 rounded-card border-2 border-line bg-surface p-4"
              data-testid="pharmacy-card"
            >
              <p class="text-xl font-bold">{{ pharmacy.name }}</p>
              <p>
                {{ pharmacy.district }}, {{ pharmacy.city
                }}<template v-if="pharmacy.landmark"> · {{ pharmacy.landmark }}</template>
              </p>
              <p class="font-bold">
                <span v-if="pharmacy.onDuty">{{ t('orders.patient.onDuty') }} · </span>
                {{ pharmacy.openNow ? t('orders.patient.openNow') : t('orders.patient.closedNow') }}
              </p>
              <BaseButton
                :loading="create.isPending.value"
                :aria-label="`${t('orders.patient.choose')} : ${pharmacy.name}`"
                @click="create.mutate(pharmacy.id)"
              >
                {{ t('orders.patient.choose') }}
              </BaseButton>
            </li>
          </ul>
        </div>
      </div>
    </PageLayout>
  </PatientShell>
</template>
