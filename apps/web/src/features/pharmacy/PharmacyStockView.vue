<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatXaf } from '@/features/orders/orders-api';
import { useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCard from '@/shared/ui/BaseCard.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { pharmacyApi, type StockItem } from './pharmacy-api';
import PharmacistShell from './PharmacistShell.vue';

const { t } = useI18n();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const saved = ref(false);

const stock = useQuery({
  queryKey: ['pharmacy', 'stock'],
  queryFn: ({ signal }) => pharmacyApi.stock(signal),
  retry: 1,
});

const form = reactive({ name: '', price: '', quantity: '' });
const formError = ref('');
const integer = (text: string): number | null =>
  /^\d{1,9}$/.test(text.trim()) ? Number(text) : null;

const done = async (): Promise<void> => {
  saved.value = true;
  await client.invalidateQueries({ queryKey: ['pharmacy', 'stock'] });
};
const add = useMutation({
  mutationFn: () =>
    pharmacyApi.addStock({
      name: form.name.trim(),
      unitPriceXaf: integer(form.price) ?? 0,
      quantity: integer(form.quantity) ?? 0,
    }),
  onMutate: () => (saved.value = false),
  onSuccess: async () => {
    form.name = form.price = form.quantity = '';
    await done();
  },
});
function submitAdd(): void {
  formError.value = '';
  if (
    form.name.trim().length < 2 ||
    integer(form.price) === null ||
    integer(form.quantity) === null
  ) {
    formError.value = t('orders.pharmacist.invalidNumber');
    return;
  }
  add.mutate();
}

// Une ligne à la fois : entrée, correction, prix, masquer.
const delta = reactive<Record<string, string>>({});
const price = reactive<Record<string, string>>({});
const mutate = useMutation({
  mutationFn: (job: () => Promise<StockItem>) => job(),
  onMutate: () => (saved.value = false),
  onSuccess: done,
});
function adjust(item: StockItem, kind: 'RESTOCK' | 'ADJUSTMENT'): void {
  const raw = (delta[item.id] ?? '').trim();
  const value = /^-?\d{1,7}$/.test(raw) ? Number(raw) : 0;
  if (value === 0) {
    formError.value = t('orders.pharmacist.invalidNumber');
    return;
  }
  formError.value = '';
  mutate.mutate(() =>
    pharmacyApi.adjustStock(item.id, kind, kind === 'RESTOCK' ? Math.abs(value) : value),
  );
  delta[item.id] = '';
}
function changePrice(item: StockItem): void {
  const value = integer(price[item.id] ?? '');
  if (value === null) {
    formError.value = t('orders.pharmacist.invalidNumber');
    return;
  }
  formError.value = '';
  mutate.mutate(() => pharmacyApi.updateStock(item.id, { unitPriceXaf: value }));
}
const toggle = (item: StockItem) =>
  mutate.mutate(() => pharmacyApi.updateStock(item.id, { active: !item.active }));
</script>

<template>
  <PharmacistShell>
    <PageLayout
      wide
      :title="t('orders.pharmacist.stockTitle')"
      :lead="t('orders.pharmacist.stockLead')"
    >
      <StatusBanner v-if="saved" variant="success" :title="t('orders.pharmacist.stockSaved')" />
      <StatusBanner v-if="formError" variant="error" :title="formError" />
      <StatusBanner
        v-if="add.isError.value"
        variant="error"
        :title="errorMessage(add.error.value)"
      />
      <StatusBanner
        v-if="mutate.isError.value"
        variant="error"
        :title="errorMessage(mutate.error.value)"
      />

      <div class="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:items-start">
        <BaseCard as="section" :title="t('orders.pharmacist.stockAdd')">
          <form class="flex flex-col gap-4" novalidate @submit.prevent="submitAdd">
            <BaseInput v-model="form.name" :label="t('orders.pharmacist.stockName')" required />
            <BaseInput
              v-model="form.price"
              :label="t('orders.pharmacist.stockPrice')"
              inputmode="numeric"
              required
            />
            <BaseInput
              v-model="form.quantity"
              :label="t('orders.pharmacist.stockQty')"
              inputmode="numeric"
              required
            />
            <BaseButton type="submit" icon="plus" :loading="add.isPending.value">
              {{ t('orders.pharmacist.stockSave') }}
            </BaseButton>
          </form>
        </BaseCard>

        <div>
          <StateView v-if="stock.isPending.value" kind="loading" :title="t('common.loading')" />
          <StateView
            v-else-if="stock.isError.value"
            kind="error"
            :title="errorMessage(stock.error.value)"
          >
            <template #action
              ><BaseButton @click="stock.refetch()">{{ t('common.retry') }}</BaseButton></template
            >
          </StateView>
          <StateView
            v-else-if="(stock.data.value?.items ?? []).length === 0"
            kind="empty"
            :title="t('orders.pharmacist.stockNone')"
          >
            {{ t('orders.pharmacist.stockNoneBody') }}
          </StateView>
          <ul v-else class="flex flex-col gap-4" data-testid="stock">
            <li
              v-for="item in stock.data.value?.items"
              :key="item.id"
              class="flex flex-col gap-3 rounded-card border-2 border-line bg-surface p-4"
              data-testid="stock-item"
            >
              <p class="text-xl font-bold">
                {{ item.name }}
                <span v-if="!item.active" class="text-base font-normal text-muted">
                  · {{ t('orders.pharmacist.stockInactive') }}</span
                >
              </p>
              <p>
                {{ formatXaf(item.unitPriceXaf) }} ·
                {{ t('orders.pharmacist.stockOnHand', { n: item.onHand }) }} ·
                {{ t('orders.pharmacist.stockReserved', { n: item.reserved }) }} ·
                <strong>{{ t('orders.pharmacist.stockAvailable', { n: item.available }) }}</strong>
              </p>
              <div class="flex flex-col gap-2 sm:flex-row sm:items-end">
                <BaseInput
                  v-model="delta[item.id]"
                  :label="t('orders.pharmacist.stockDelta')"
                  inputmode="numeric"
                />
                <BaseButton variant="secondary" @click="adjust(item, 'RESTOCK')">{{
                  t('orders.pharmacist.stockEnter')
                }}</BaseButton>
                <BaseButton variant="secondary" @click="adjust(item, 'ADJUSTMENT')">{{
                  t('orders.pharmacist.stockCorrect')
                }}</BaseButton>
              </div>
              <div class="flex flex-col gap-2 sm:flex-row sm:items-end">
                <BaseInput
                  v-model="price[item.id]"
                  :label="t('orders.pharmacist.stockPrice')"
                  inputmode="numeric"
                />
                <BaseButton variant="secondary" @click="changePrice(item)">{{
                  t('orders.pharmacist.stockPriceSave')
                }}</BaseButton>
                <BaseButton variant="ghost" @click="toggle(item)">{{
                  item.active ? t('orders.pharmacist.stockHide') : t('orders.pharmacist.stockShow')
                }}</BaseButton>
              </div>
            </li>
          </ul>
        </div>
      </div>
    </PageLayout>
  </PharmacistShell>
</template>
