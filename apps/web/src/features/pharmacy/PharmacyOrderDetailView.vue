<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink, useRoute } from 'vue-router';
import { formatMoment, formatXaf } from '@/features/orders/orders-api';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCard from '@/shared/ui/BaseCard.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import BaseRadioGroup from '@/shared/ui/BaseRadioGroup.vue';
import BaseTextarea from '@/shared/ui/BaseTextarea.vue';
import ConfirmDialog from '@/shared/ui/ConfirmDialog.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { pharmacyApi, type PharmacistOrder } from './pharmacy-api';
import PharmacistShell from './PharmacistShell.vue';

interface DraftLine {
  key: number;
  stockItemId: string;
  quantity: string;
  kind: 'ITEM' | 'EQUIVALENT';
  substituteFor: string;
}

const { t } = useI18n();
const route = useRoute();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const id = computed(() => String(route.params['id']));
const action = useAction();
const message = ref('');

const order = useQuery({
  queryKey: computed(() => ['pharmacy', 'order', id.value]),
  queryFn: ({ signal }) => pharmacyApi.order(id.value, signal),
  refetchInterval: 20_000,
  retry: 1,
});
const stock = useQuery({
  queryKey: ['pharmacy', 'stock'],
  queryFn: ({ signal }) => pharmacyApi.stock(signal),
  retry: 1,
});
const pharmacy = useQuery({
  queryKey: ['pharmacy', 'mine'],
  queryFn: ({ signal }) => pharmacyApi.mine(signal),
  retry: 1,
});
const data = computed(() => order.data.value);
const items = computed(() => (stock.data.value?.items ?? []).filter((i) => i.active));

function store(next: PharmacistOrder): void {
  client.setQueryData(['pharmacy', 'order', next.id], next);
  void client.invalidateQueries({ queryKey: ['pharmacy', 'orders'] });
  void client.invalidateQueries({ queryKey: ['pharmacy', 'stock'] });
}
async function run(fn: () => Promise<PharmacistOrder>, ok = ''): Promise<boolean> {
  message.value = '';
  const result = await action.run(fn);
  if (!result) return false;
  store(result);
  message.value = ok;
  return true;
}

const startReview = () => run(() => pharmacyApi.startReview(id.value));

const viewing = ref<{ n: number; url: string } | null>(null);
async function openPhoto(imageId: string, n: number): Promise<void> {
  const result = await action.run(() => pharmacyApi.imageUrl(id.value, imageId));
  if (result) viewing.value = { n, url: result.url };
}

// ── Devis ───────────────────────────────────────────────────────────────────
let counter = 0;
const blank = (): DraftLine => ({
  key: counter++,
  stockItemId: '',
  quantity: '1',
  kind: 'ITEM',
  substituteFor: '',
});
const lines = ref<DraftLine[]>([blank()]);
const quoteNote = ref('');
const kindOptions = computed(() => [
  { value: 'ITEM', label: t('orders.pharmacist.kindItem') },
  { value: 'EQUIVALENT', label: t('orders.pharmacist.kindEquivalent') },
]);
const itemOf = (line: DraftLine) => items.value.find((i) => i.id === line.stockItemId);
const quantityOf = (line: DraftLine) =>
  /^\d{1,3}$/.test(line.quantity) ? Number(line.quantity) : 0;
const lineTotal = (line: DraftLine) =>
  itemOf(line) ? quantityOf(line) * itemOf(line)!.unitPriceXaf : 0;
/** Aperçu seulement : le total qui compte est celui que calcule le serveur. */
const previewTotal = computed(() => lines.value.reduce((sum, l) => sum + lineTotal(l), 0));
const valid = computed(
  () =>
    lines.value.length > 0 &&
    lines.value.every(
      (l) =>
        l.stockItemId !== '' &&
        quantityOf(l) >= 1 &&
        (l.kind === 'ITEM' || l.substituteFor.trim().length >= 2),
    ),
);
async function sendQuote(): Promise<void> {
  const ok = await run(
    () =>
      pharmacyApi.sendQuote(
        id.value,
        lines.value.map((l) => ({
          stockItemId: l.stockItemId,
          quantity: quantityOf(l),
          kind: l.kind,
          ...(l.kind === 'EQUIVALENT' ? { substituteFor: l.substituteFor.trim() } : {}),
        })),
        quoteNote.value.trim() || undefined,
      ),
    t('orders.pharmacist.sent'),
  );
  if (ok) lines.value = [blank()];
}

// ── Refus ───────────────────────────────────────────────────────────────────
const reason = ref('');
const refuseOpen = ref(false);
const refuse = () => run(() => pharmacyApi.refuse(id.value, reason.value.trim()));
</script>

<template>
  <PharmacistShell>
    <PageLayout
      wide
      :title="data ? `${data.reference} · ${data.patientFirstName}` : t('orders.pharmacist.queue')"
    >
      <RouterLink
        to="/pharmacie/commandes"
        class="inline-flex min-h-12 items-center font-bold text-primary underline"
      >
        {{ t('orders.pharmacist.queue') }}
      </RouterLink>

      <StateView v-if="order.isPending.value" kind="loading" :title="t('common.loading')" />
      <StateView
        v-else-if="order.isError.value"
        kind="error"
        :title="errorMessage(order.error.value)"
      >
        <template #action
          ><BaseButton @click="order.refetch()">{{ t('common.retry') }}</BaseButton></template
        >
      </StateView>

      <template v-else-if="data">
        <StatusBanner v-if="action.error.value" variant="error" :title="t('common.errorPrefix')">{{
          action.error.value
        }}</StatusBanner>
        <StatusBanner v-if="message" variant="success" :title="message" />

        <div class="grid gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
          <div class="flex flex-col gap-6">
            <BaseCard as="section">
              <p class="text-2xl font-bold" data-testid="status">
                {{ t(`orders.status.${data.status}`) }}
              </p>
              <p v-if="data.patientName" class="mt-2 text-lg">
                {{ t('orders.pharmacist.patient', { name: data.patientName }) }}
              </p>
              <p v-if="data.submittedAt" class="text-muted">
                {{ t('orders.pharmacist.sentAt', { date: formatMoment(data.submittedAt) }) }}
              </p>
              <p v-if="data.status !== 'SUBMITTED'" class="mt-3">
                <strong>{{ t('orders.pharmacist.noteLabel') }} :</strong>
                {{ data.note ?? t('orders.pharmacist.noNote') }}
              </p>
            </BaseCard>

            <BaseCard v-if="data.status === 'SUBMITTED'" as="section">
              <p>{{ t('orders.pharmacist.reviewHint') }}</p>
              <BaseButton
                class="mt-4"
                size="large"
                block
                icon="file"
                :loading="action.pending.value"
                data-testid="start-review"
                @click="startReview"
              >
                {{ t('orders.pharmacist.review') }}
              </BaseButton>
            </BaseCard>

            <BaseCard
              v-if="data.status !== 'SUBMITTED' && data.images.length > 0"
              :title="t('orders.pharmacist.prescription')"
            >
              <ul class="flex flex-col gap-2">
                <li v-for="image in data.images" :key="image.id">
                  <BaseButton
                    variant="secondary"
                    icon="file"
                    @click="openPhoto(image.id, image.position + 1)"
                  >
                    {{ t('orders.pharmacist.openPhoto', { n: image.position + 1 }) }}
                  </BaseButton>
                </li>
              </ul>
              <img
                v-if="viewing"
                :src="viewing.url"
                :alt="t('orders.pharmacist.photoOpen', { n: viewing.n })"
                class="mt-4 max-h-[32rem] w-full rounded-control border-2 border-line object-contain"
              />
            </BaseCard>

            <BaseCard
              v-if="data.status === 'REFUSED'"
              as="section"
              :title="t('orders.pharmacist.refuseTitle')"
            >
              <p>{{ data.refusalReason }}</p>
            </BaseCard>

            <!-- Devis envoyé ou accepté -->
            <BaseCard
              v-if="data.quote && data.status !== 'IN_REVIEW'"
              as="section"
              :title="t('orders.pharmacist.quoteSentTitle')"
            >
              <ul class="flex flex-col gap-2" data-testid="sent-lines">
                <li v-for="line in data.quote.lines" :key="line.id">
                  <strong>{{ line.label }}</strong> — {{ line.quantity }} ×
                  {{ formatXaf(line.unitPriceXaf) }}
                  <span v-if="line.kind === 'EQUIVALENT'" class="font-bold">
                    · {{ t('orders.patient.lineEquivalent') }}</span
                  >
                </li>
              </ul>
              <p class="mt-3 text-xl font-bold">{{ formatXaf(data.quote.totalXaf) }}</p>
              <p v-if="data.status === 'QUOTE_SENT'" class="mt-2">
                {{ t('orders.pharmacist.waitingPatient') }}
              </p>
              <p v-if="data.status === 'AWAITING_PAYMENT'" class="mt-2 font-bold">
                {{
                  t('orders.pharmacist.accepted', {
                    mode:
                      data.fulfillment === 'DELIVERY'
                        ? t('orders.patient.fulfillmentDelivery')
                        : t('orders.patient.fulfillmentPickup'),
                  })
                }}
              </p>
            </BaseCard>

            <!-- Établir un devis -->
            <BaseCard
              v-if="data.status === 'IN_REVIEW'"
              as="section"
              :title="t('orders.pharmacist.quoteBuilder')"
            >
              <p>{{ t('orders.pharmacist.quoteLead') }}</p>
              <StateView
                v-if="stock.isPending.value || pharmacy.isPending.value"
                kind="loading"
                :title="t('common.loading')"
              />
              <StateView
                v-else-if="stock.isError.value"
                kind="error"
                :title="errorMessage(stock.error.value)"
              />
              <StateView
                v-else-if="items.length === 0"
                kind="empty"
                :title="t('orders.pharmacist.stockNone')"
              >
                {{ t('orders.pharmacist.stockNoneBody') }}
              </StateView>
              <form v-else class="mt-4 flex flex-col gap-5" novalidate @submit.prevent="sendQuote">
                <fieldset
                  v-for="(line, index) in lines"
                  :key="line.key"
                  class="flex min-w-0 flex-col gap-3 rounded-control border-2 border-line p-3"
                  data-testid="quote-line"
                >
                  <legend class="px-1 font-bold">{{ index + 1 }}</legend>
                  <label class="flex flex-col gap-1 text-lg font-bold">
                    {{ t('orders.pharmacist.medicine') }}
                    <select
                      v-model="line.stockItemId"
                      class="min-h-12 w-full min-w-0 rounded-control border-2 border-line bg-surface px-3 text-lg font-normal"
                    >
                      <option value="" disabled>{{ t('orders.pharmacist.choose') }}</option>
                      <option v-for="item in items" :key="item.id" :value="item.id">
                        {{ item.name }} — {{ formatXaf(item.unitPriceXaf) }} ({{
                          t('orders.pharmacist.available', { n: item.available })
                        }})
                      </option>
                    </select>
                  </label>
                  <BaseInput
                    v-model="line.quantity"
                    :label="t('orders.pharmacist.qty')"
                    inputmode="numeric"
                  />
                  <BaseRadioGroup
                    v-model="line.kind"
                    :legend="t('orders.pharmacist.kind')"
                    :options="kindOptions"
                  />
                  <BaseInput
                    v-if="line.kind === 'EQUIVALENT'"
                    v-model="line.substituteFor"
                    :label="t('orders.pharmacist.replaces')"
                  />
                  <p v-if="itemOf(line)" class="font-bold">{{ formatXaf(lineTotal(line)) }}</p>
                  <BaseButton
                    v-if="lines.length > 1"
                    variant="secondary"
                    icon="trash"
                    @click="lines.splice(index, 1)"
                  >
                    {{ t('orders.pharmacist.removeLine') }}
                  </BaseButton>
                </fieldset>
                <BaseButton variant="secondary" icon="plus" @click="lines.push(blank())">
                  {{ t('orders.pharmacist.addLine') }}
                </BaseButton>
                <BaseTextarea
                  v-model="quoteNote"
                  :label="t('orders.pharmacist.noteQuote')"
                  :maxlength="300"
                />
                <p class="text-2xl font-bold" data-testid="preview-total">
                  {{ formatXaf(previewTotal) }}
                </p>
                <p v-if="pharmacy.data.value" class="text-muted">
                  {{
                    t('orders.pharmacist.validity', {
                      hours: pharmacy.data.value.quoteValidityHours,
                    })
                  }}
                </p>
                <BaseButton
                  type="submit"
                  size="large"
                  block
                  icon="check"
                  :disabled="!valid"
                  :loading="action.pending.value"
                  data-testid="send-quote"
                >
                  {{ t('orders.pharmacist.sendQuote') }}
                </BaseButton>
              </form>
            </BaseCard>

            <BaseCard
              v-if="data.status === 'SUBMITTED' || data.status === 'IN_REVIEW'"
              as="section"
              :title="t('orders.pharmacist.refuseTitle')"
            >
              <BaseTextarea
                v-model="reason"
                :label="t('orders.pharmacist.refuseReason')"
                :maxlength="300"
              />
              <BaseButton
                class="mt-3"
                variant="danger"
                :disabled="reason.trim().length < 3"
                @click="refuseOpen = true"
              >
                {{ t('orders.pharmacist.refuse') }}
              </BaseButton>
            </BaseCard>
          </div>

          <BaseCard as="section" :title="t('orders.patient.timeline')">
            <ol class="flex flex-col gap-3">
              <li v-for="(entry, index) in data.timeline" :key="index" class="flex flex-col">
                <span class="font-bold">{{ t(`orders.status.${entry.status}`) }}</span>
                <span class="text-muted">{{ formatMoment(entry.at) }}</span>
              </li>
            </ol>
          </BaseCard>
        </div>

        <ConfirmDialog
          v-model:open="refuseOpen"
          :title="t('orders.pharmacist.refuseConfirmTitle')"
          :description="t('orders.pharmacist.refuseConfirmBody')"
          :confirm-label="t('orders.pharmacist.refuseConfirm')"
          :cancel-label="t('orders.pharmacist.keep')"
          danger
          @confirm="refuse"
        />
      </template>
    </PageLayout>
  </PharmacistShell>
</template>
