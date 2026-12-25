<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import { formatMoment, formatXaf } from '@/features/orders/orders-api';
import { ApiError } from '@/shared/api/http';
import { useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import SegmentedControl from '@/shared/ui/SegmentedControl.vue';
import StateView from '@/shared/ui/StateView.vue';
import { pharmacyApi, type QueueScope } from './pharmacy-api';
import PharmacistShell from './PharmacistShell.vue';

const { t } = useI18n();
const errorMessage = useErrorMessage();
const scope = ref<QueueScope>('todo');
const scopes = [
  { value: 'todo' as const, label: t('orders.pharmacist.todo') },
  { value: 'waiting' as const, label: t('orders.pharmacist.waiting') },
  { value: 'done' as const, label: t('orders.pharmacist.done') },
];

const queue = useQuery({
  queryKey: ['pharmacy', 'orders', scope],
  queryFn: ({ signal }) => pharmacyApi.queue(scope.value, signal),
  refetchInterval: 20_000,
  retry: 0,
});
const notApproved = () =>
  queue.error.value instanceof ApiError && queue.error.value.code === 'pharmacy_not_approved';
</script>

<template>
  <PharmacistShell>
    <PageLayout wide :title="t('orders.pharmacist.queue')">
      <SegmentedControl v-model="scope" :legend="t('orders.pharmacist.queue')" :options="scopes" />

      <StateView v-if="queue.isPending.value" kind="loading" :title="t('common.loading')" />
      <StateView
        v-else-if="queue.isError.value && notApproved()"
        kind="empty"
        :title="t('orders.pharmacist.notApprovedTitle')"
      >
        {{ t('orders.pharmacist.notApprovedBody') }}
      </StateView>
      <StateView
        v-else-if="queue.isError.value"
        kind="error"
        :title="errorMessage(queue.error.value)"
      >
        <template #action
          ><BaseButton @click="queue.refetch()">{{ t('common.retry') }}</BaseButton></template
        >
      </StateView>
      <StateView
        v-else-if="(queue.data.value?.items ?? []).length === 0"
        kind="empty"
        :title="t('orders.pharmacist.empty')"
      >
        {{ t('orders.pharmacist.emptyBody') }}
      </StateView>
      <ul v-else class="grid gap-4 lg:grid-cols-2" data-testid="queue">
        <li v-for="item in queue.data.value?.items" :key="item.id">
          <RouterLink
            :to="`/pharmacie/commandes/${item.id}`"
            class="flex min-h-20 flex-col gap-1 rounded-card border-2 border-line bg-surface p-4"
            data-testid="queue-item"
          >
            <span class="text-xl font-bold"
              >{{ item.reference }} · {{ item.patientFirstName }}</span
            >
            <span class="text-lg font-bold text-primary">{{
              t(`orders.status.${item.status}`)
            }}</span>
            <span>{{
              t('orders.pharmacist.photos', { count: item.imageCount }, item.imageCount)
            }}</span>
            <span v-if="item.totalXaf !== null" class="font-bold">{{
              formatXaf(item.totalXaf)
            }}</span>
            <span v-if="item.submittedAt" class="text-muted">{{
              t('orders.pharmacist.sentAt', { date: formatMoment(item.submittedAt) })
            }}</span>
          </RouterLink>
        </li>
      </ul>
    </PageLayout>
  </PharmacistShell>
</template>
