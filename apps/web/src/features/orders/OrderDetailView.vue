<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCard from '@/shared/ui/BaseCard.vue';
import BaseCheckbox from '@/shared/ui/BaseCheckbox.vue';
import BaseRadioGroup from '@/shared/ui/BaseRadioGroup.vue';
import BaseTextarea from '@/shared/ui/BaseTextarea.vue';
import ConfirmDialog from '@/shared/ui/ConfirmDialog.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import {
  formatMoment,
  formatXaf,
  ordersApi,
  shrinkImage,
  type Fulfillment,
  type Order,
} from './orders-api';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const id = computed(() => String(route.params['id']));
const action = useAction();
const message = ref('');

const order = useQuery({
  queryKey: computed(() => ['orders', id.value]),
  queryFn: ({ signal }) => ordersApi.get(id.value, signal),
  refetchInterval: 20_000,
  retry: 1,
});
const data = computed(() => order.data.value);
const isDraft = computed(() => data.value?.status === 'DRAFT');
const canCancel = computed(() =>
  ['DRAFT', 'SUBMITTED', 'IN_REVIEW', 'QUOTE_SENT', 'AWAITING_PAYMENT'].includes(
    data.value?.status ?? '',
  ),
);

function store(next: Order): void {
  client.setQueryData(['orders', next.id], next);
  void client.invalidateQueries({ queryKey: ['orders'], exact: true });
}
async function run(fn: () => Promise<Order>, ok = ''): Promise<void> {
  message.value = '';
  const result = await action.run(fn);
  if (result) {
    store(result);
    message.value = ok;
  }
}

// ── Brouillon ───────────────────────────────────────────────────────────────
const note = ref<string | null>(null);
const noteValue = computed({
  get: () => note.value ?? data.value?.note ?? '',
  set: (value: string) => (note.value = value),
});
const saveNote = () =>
  run(() => ordersApi.update(id.value, { note: noteValue.value }), t('common.saved'));

const photoError = ref('');
const uploading = ref(false);
async function pick(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  photoError.value = '';
  uploading.value = true;
  try {
    await run(async () => ordersApi.addImage(id.value, await shrinkImage(file)));
  } catch {
    photoError.value = t('orders.patient.photoFailed');
  } finally {
    uploading.value = false;
  }
}
const removeImage = (imageId: string) => run(() => ordersApi.removeImage(id.value, imageId));

const viewing = ref<{ n: number; url: string } | null>(null);
async function view(imageId: string, n: number): Promise<void> {
  const result = await action.run(() => ordersApi.imageUrl(id.value, imageId));
  if (result) viewing.value = { n, url: result.url };
}

const submit = () => run(() => ordersApi.submit(id.value));

// ── Devis ───────────────────────────────────────────────────────────────────
const fulfillment = ref<Fulfillment>('PICKUP');
const acceptEquivalents = ref(false);
const quote = computed(() => data.value?.quote ?? null);
const expired = computed(
  () => quote.value !== null && new Date(quote.value.expiresAt).getTime() <= Date.now(),
);
const fulfillmentOptions = computed(() => [
  { value: 'PICKUP', label: t('orders.patient.pickup') },
  ...(quote.value?.deliveryAllowed
    ? [{ value: 'DELIVERY', label: t('orders.patient.delivery') }]
    : []),
]);
const accept = () =>
  run(
    () =>
      ordersApi.accept(id.value, {
        fulfillment: fulfillment.value,
        acceptEquivalents: acceptEquivalents.value,
      }),
    t('orders.patient.accepted'),
  );
const declineOpen = ref(false);
const decline = () => run(() => ordersApi.decline(id.value), t('orders.patient.declined'));

// ── Annulation et renouvellement ────────────────────────────────────────────
const cancelOpen = ref(false);
const cancel = () => run(() => ordersApi.cancel(id.value));
async function renew(): Promise<void> {
  const result = await action.run(() => ordersApi.renew(id.value));
  if (result) {
    await client.invalidateQueries({ queryKey: ['orders'] });
    await router.push(`/commandes/${result.id}`);
  }
}
</script>

<template>
  <PatientShell>
    <PageLayout
      wide
      :title="
        data ? t('orders.patient.reference', { ref: data.reference }) : t('orders.patient.title')
      "
    >
      <RouterLink
        to="/commandes"
        class="inline-flex min-h-12 items-center font-bold text-primary underline"
      >
        {{ t('orders.patient.back') }}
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

        <div class="grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
          <div class="flex flex-col gap-6">
            <BaseCard as="section">
              <p class="text-2xl font-bold" data-testid="status">
                {{ t(`orders.status.${data.status}`) }}
              </p>
              <p class="mt-2 text-lg">
                {{
                  t('orders.patient.at', {
                    name: data.pharmacy.name,
                    district: data.pharmacy.district,
                  })
                }}
              </p>
              <a
                :href="`tel:${data.pharmacy.phone}`"
                class="mt-3 inline-flex min-h-12 items-center font-bold text-primary underline"
              >
                {{ t('orders.patient.call') }} : {{ data.pharmacy.phone }}
              </a>
            </BaseCard>

            <section
              v-if="data.status === 'REFUSED'"
              class="rounded-card border-2 border-danger bg-danger-bg p-4"
              data-testid="refused"
            >
              <h2 class="text-xl font-bold">{{ t('orders.patient.refusedTitle') }}</h2>
              <p class="mt-1 text-lg">
                {{ t('orders.patient.refusedReason', { reason: data.refusalReason ?? '' }) }}
              </p>
            </section>

            <!-- Brouillon : ordonnance et message -->
            <BaseCard
              v-if="isDraft || data.images.length > 0"
              :title="t('orders.patient.photosTitle')"
            >
              <p>{{ t('orders.patient.photosLead') }}</p>
              <ul
                v-if="data.images.length > 0"
                class="mt-4 flex flex-col gap-3"
                data-testid="images"
              >
                <li
                  v-for="image in data.images"
                  :key="image.id"
                  class="flex flex-col gap-2 rounded-control border-2 border-line p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span class="text-lg font-bold">{{
                    t('orders.patient.photoN', { n: image.position + 1 })
                  }}</span>
                  <span class="flex flex-wrap gap-2">
                    <BaseButton
                      variant="secondary"
                      icon="file"
                      @click="view(image.id, image.position + 1)"
                    >
                      {{ t('orders.patient.viewPhoto', { n: image.position + 1 }) }}
                    </BaseButton>
                    <BaseButton
                      v-if="isDraft"
                      variant="secondary"
                      icon="trash"
                      @click="removeImage(image.id)"
                    >
                      {{ t('orders.patient.removePhoto', { n: image.position + 1 }) }}
                    </BaseButton>
                  </span>
                </li>
              </ul>
              <p v-else class="mt-3 text-muted">{{ t('orders.patient.noPhoto') }}</p>
              <img
                v-if="viewing"
                :src="viewing.url"
                :alt="t('orders.patient.photoN', { n: viewing.n })"
                class="mt-4 max-h-96 w-full rounded-control border-2 border-line object-contain"
              />
              <template v-if="isDraft">
                <label class="mt-4 flex flex-col gap-2 text-lg font-bold">
                  {{ t('orders.patient.addPhoto') }}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    class="min-h-12 text-base"
                    :disabled="uploading || data.images.length >= 4"
                    data-testid="photo-input"
                    @change="pick"
                  />
                </label>
                <p v-if="uploading" class="mt-2" role="status">
                  {{ t('orders.patient.uploading') }}
                </p>
                <p v-if="photoError" class="mt-2 font-bold text-danger" role="alert">
                  {{ photoError }}
                </p>
              </template>
              <p class="mt-3 text-muted">{{ t('orders.patient.photosKept') }}</p>
            </BaseCard>

            <BaseCard v-if="isDraft" as="section">
              <BaseTextarea
                v-model="noteValue"
                :label="t('orders.patient.noteLabel')"
                :hint="t('orders.patient.noteHint')"
                :maxlength="500"
              />
              <BaseButton
                class="mt-3"
                variant="secondary"
                :loading="action.pending.value"
                @click="saveNote"
              >
                {{ t('common.save') }}
              </BaseButton>
            </BaseCard>

            <div v-if="isDraft" class="flex flex-col gap-2">
              <BaseButton
                size="large"
                block
                icon="check"
                :loading="action.pending.value"
                data-testid="submit"
                @click="submit"
              >
                {{ t('orders.patient.submit') }}
              </BaseButton>
              <p class="text-muted">{{ t('orders.patient.submitHint') }}</p>
            </div>

            <!-- Devis -->
            <BaseCard
              v-if="quote && ['QUOTE_SENT', 'AWAITING_PAYMENT'].includes(data.status)"
              as="section"
              :title="t('orders.patient.quoteTitle')"
            >
              <p class="text-muted">
                {{ t('orders.patient.quoteValid', { date: formatMoment(quote.expiresAt) }) }}
              </p>
              <StatusBanner
                v-if="expired && data.status === 'QUOTE_SENT'"
                class="mt-3"
                variant="warning"
                :title="t('orders.patient.quoteExpiredBanner')"
              />
              <ul class="mt-4 flex flex-col gap-3" data-testid="quote-lines">
                <li
                  v-for="line in quote.lines"
                  :key="line.id"
                  class="flex flex-col gap-1 border-b-2 border-line pb-3"
                >
                  <span class="text-lg font-bold">{{ line.label }}</span>
                  <span v-if="line.kind === 'EQUIVALENT'" class="font-bold text-warn">
                    {{ t('orders.patient.lineEquivalent') }}
                    <template v-if="line.substituteFor">
                      · {{ t('orders.patient.lineReplaces', { name: line.substituteFor }) }}
                    </template>
                  </span>
                  <span>
                    {{
                      t('orders.patient.lineQty', {
                        qty: line.quantity,
                        price: formatXaf(line.unitPriceXaf),
                      })
                    }}
                    = <strong>{{ formatXaf(line.lineTotalXaf) }}</strong>
                  </span>
                </li>
              </ul>
              <p class="mt-4 text-2xl font-bold" data-testid="quote-total">
                {{ t('orders.patient.quoteTotal') }} : {{ formatXaf(quote.totalXaf) }}
              </p>
              <p v-if="quote.note" class="mt-2">
                {{ t('orders.patient.quoteNote', { note: quote.note }) }}
              </p>

              <template v-if="data.status === 'QUOTE_SENT'">
                <StatusBanner
                  v-if="quote.hasEquivalent"
                  class="mt-4"
                  variant="warning"
                  :title="t('orders.patient.equivalentWarning')"
                />
                <div v-if="quote.hasEquivalent" class="mt-3">
                  <BaseCheckbox
                    v-model="acceptEquivalents"
                    :label="t('orders.patient.equivalentConsent')"
                  />
                </div>
                <div class="mt-4">
                  <BaseRadioGroup
                    v-model="fulfillment"
                    :legend="t('orders.patient.fulfillment')"
                    :options="fulfillmentOptions"
                  />
                  <p v-if="!quote.deliveryAllowed" class="mt-2 text-muted">
                    {{ t('orders.patient.deliveryBlocked') }}
                  </p>
                </div>
                <div class="mt-5 flex flex-col gap-3">
                  <BaseButton
                    size="large"
                    block
                    icon="check"
                    :disabled="expired || (quote.hasEquivalent && !acceptEquivalents)"
                    :loading="action.pending.value"
                    data-testid="accept"
                    @click="accept"
                  >
                    {{ t('orders.patient.accept') }}
                  </BaseButton>
                  <BaseButton variant="secondary" block @click="declineOpen = true">
                    {{ t('orders.patient.decline') }}
                  </BaseButton>
                </div>
              </template>
              <template v-else>
                <p class="mt-4 text-lg font-bold">
                  {{
                    data.fulfillment === 'DELIVERY'
                      ? t('orders.patient.fulfillmentDelivery')
                      : t('orders.patient.fulfillmentPickup')
                  }}
                </p>
                <StatusBanner
                  class="mt-3"
                  variant="info"
                  :title="t('orders.patient.acceptedBody')"
                />
              </template>
            </BaseCard>

            <div class="flex flex-col gap-3 sm:flex-row">
              <BaseButton v-if="canCancel" variant="secondary" @click="cancelOpen = true">
                {{ t('orders.patient.cancel') }}
              </BaseButton>
              <BaseButton
                v-if="!isDraft"
                variant="secondary"
                :loading="action.pending.value"
                @click="renew"
              >
                {{ t('orders.patient.renew') }}
              </BaseButton>
            </div>
            <p v-if="!isDraft" class="text-muted">{{ t('orders.patient.renewHint') }}</p>
          </div>

          <BaseCard as="section" :title="t('orders.patient.timeline')">
            <ol class="flex flex-col gap-3" data-testid="timeline">
              <li v-for="(entry, index) in data.timeline" :key="index" class="flex flex-col">
                <span class="font-bold">{{ t(`orders.status.${entry.status}`) }}</span>
                <span class="text-muted">{{ formatMoment(entry.at) }}</span>
              </li>
            </ol>
            <p class="mt-4 text-muted">{{ t('orders.patient.neutralNote') }}</p>
          </BaseCard>
        </div>

        <ConfirmDialog
          v-model:open="cancelOpen"
          :title="t('orders.patient.cancelTitle')"
          :description="t('orders.patient.cancelBody')"
          :confirm-label="t('orders.patient.cancelConfirm')"
          :cancel-label="t('orders.patient.keep')"
          danger
          @confirm="cancel"
        />
        <ConfirmDialog
          v-model:open="declineOpen"
          :title="t('orders.patient.declineTitle')"
          :description="t('orders.patient.declineBody')"
          :confirm-label="t('orders.patient.declineConfirm')"
          :cancel-label="t('orders.patient.keep')"
          @confirm="decline"
        />
      </template>
    </PageLayout>
  </PatientShell>
</template>
