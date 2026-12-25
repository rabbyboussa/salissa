<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import LinkButton from '@/shared/ui/LinkButton.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import { formatMoment, formatXaf, ordersApi } from './orders-api';

const { t } = useI18n();
const errorMessage = useErrorMessage();
const orders = useQuery({
  queryKey: ['orders'],
  queryFn: ({ signal }) => ordersApi.list(signal),
  refetchInterval: 30_000,
  retry: 1,
});
</script>

<template>
  <PatientShell>
    <PageLayout wide :title="t('orders.patient.title')" :lead="t('orders.patient.lead')">
      <LinkButton to="/commandes/nouvelle" size="large">
        {{ t('orders.patient.new') }}
      </LinkButton>

      <StateView v-if="orders.isPending.value" kind="loading" :title="t('common.loading')" />
      <StateView
        v-else-if="orders.isError.value"
        kind="error"
        :title="errorMessage(orders.error.value)"
      >
        <template #action
          ><BaseButton @click="orders.refetch()">{{ t('common.retry') }}</BaseButton></template
        >
      </StateView>
      <StateView
        v-else-if="(orders.data.value?.items ?? []).length === 0"
        kind="empty"
        :title="t('orders.patient.none')"
      >
        {{ t('orders.patient.noneBody') }}
      </StateView>
      <ul v-else class="grid gap-4 lg:grid-cols-2" data-testid="orders">
        <li v-for="order in orders.data.value?.items" :key="order.id">
          <RouterLink
            :to="`/commandes/${order.id}`"
            class="flex min-h-20 flex-col gap-1 rounded-card border-2 border-line bg-surface p-4"
            data-testid="order-card"
          >
            <span class="text-xl font-bold">{{
              t('orders.patient.reference', { ref: order.reference })
            }}</span>
            <span class="text-lg font-bold text-primary">{{
              t(`orders.status.${order.status}`)
            }}</span>
            <span>{{
              t('orders.patient.at', {
                name: order.pharmacy.name,
                district: order.pharmacy.district,
              })
            }}</span>
            <span v-if="order.quote && order.status === 'QUOTE_SENT'" class="font-bold">{{
              t('orders.patient.total', { amount: formatXaf(order.quote.totalXaf) })
            }}</span>
            <span class="text-muted">{{ formatMoment(order.submittedAt ?? order.createdAt) }}</span>
          </RouterLink>
        </li>
      </ul>
    </PageLayout>
  </PatientShell>
</template>
