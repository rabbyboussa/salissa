<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useAction } from '@/shared/forms/use-action';
import AppIcon from '@/shared/ui/AppIcon.vue';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCheckbox from '@/shared/ui/BaseCheckbox.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { helpApi, type Help, type HelpKind } from './care-api';

const { t } = useI18n();
const client = useQueryClient();
const send = useAction();
const close = useAction();

const KINDS: HelpKind[] = ['FEEL_UNWELL', 'NO_MEDICATION', 'CANNOT_USE_APP', 'CALL_ME'];
const chosen = ref<HelpKind | null>(null);
const shareLocation = ref(false);
const locationNote = ref('');
// Un seul identifiant par demande : réessayer renvoie la même demande, sans prévenir deux fois les proches.
const requestId = ref(crypto.randomUUID());
const help = ref<Help | null>(null);

const config = useQuery({
  queryKey: ['help', 'config'],
  queryFn: ({ signal }) => helpApi.config(signal),
  retry: 0,
});
const numbers = computed(() => config.data.value?.emergencyNumbers ?? []);

const current = useQuery({
  queryKey: ['help', 'current'],
  queryFn: ({ signal }) => helpApi.current(signal),
  retry: 0,
});
// Reprendre le suivi d'une demande encore ouverte quand on revient sur l'écran.
const tracked = computed(
  () =>
    help.value ?? (current.data.value?.help?.status === 'OPEN' ? current.data.value.help : null),
);

const poll = useQuery({
  queryKey: computed(() => ['help', 'one', tracked.value?.id]),
  queryFn: ({ signal }) => helpApi.get((tracked.value as Help).id, signal),
  enabled: computed(() => tracked.value !== null),
  refetchInterval: 8_000,
  retry: 0,
});
const view = computed<Help | null>(() => poll.data.value ?? tracked.value);

function position(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { timeout: 8_000, maximumAge: 60_000 },
    );
  });
}

async function submit(): Promise<void> {
  if (!chosen.value) return;
  locationNote.value = '';
  const kind = chosen.value;
  const result = await send.run(async () => {
    let location: { lat: number; lng: number } | undefined;
    if (shareLocation.value) {
      const found = await position();
      if (found) location = found;
      else locationNote.value = t('family.help.locationDenied');
    }
    return helpApi.create({ requestId: requestId.value, kind, ...(location ? { location } : {}) });
  });
  if (result) {
    help.value = result;
    await client.invalidateQueries({ queryKey: ['help'] });
  }
}

async function finish(): Promise<void> {
  const id = view.value?.id;
  if (!id) return;
  const done = await close.run(() => helpApi.close(id));
  if (done !== undefined || close.error.value === null) {
    help.value = null;
    chosen.value = null;
    requestId.value = crypto.randomUUID();
    await client.invalidateQueries({ queryKey: ['help'] });
  }
}

/** Pas de réseau : on le dit clairement et on propose d'appeler directement. */
const offline = computed(() => send.errorCode.value === 'network_error');
onMounted(() => void current.refetch());

function responseLine(d: Help['deliveries'][number]): string {
  if (d.response === 'HANDLING') return t('family.help.handling', { name: d.firstName });
  if (d.seen) return t('family.help.seen', { name: d.firstName });
  return t('family.help.received', { name: d.firstName });
}
</script>

<template>
  <PatientShell>
    <PageLayout
      :title="view ? t('family.help.sentTitle') : t('family.help.title')"
      :lead="view ? undefined : t('family.help.lead')"
    >
      <!-- Suivi de la demande envoyée -->
      <template v-if="view">
        <StatusBanner v-if="view.noOneToNotify" variant="warning" :title="t('family.help.noOne')">
          <RouterLink :to="{ name: 'family' }" class="font-bold underline">{{
            t('family.help.myFamily')
          }}</RouterLink>
        </StatusBanner>
        <ul v-else class="flex flex-col gap-3" aria-live="polite" data-testid="help-deliveries">
          <li
            v-for="d in view.deliveries"
            :key="d.rank"
            class="flex items-center gap-3 rounded-card border-2 border-line bg-surface p-4 text-lg"
          >
            <AppIcon :name="d.response === 'HANDLING' ? 'check' : 'phone'" />
            <span>{{ responseLine(d) }}</span>
          </li>
        </ul>
        <p v-if="view.status === 'OPEN'" class="text-lg" role="status">
          {{ t('family.help.waiting') }}
        </p>
        <StatusBanner
          v-else-if="view.status === 'EXHAUSTED' && !view.noOneToNotify"
          variant="warning"
          :title="t('family.help.exhausted')"
        />
        <StatusBanner
          v-else-if="view.status === 'ANSWERED'"
          variant="success"
          :title="t('family.help.answered')"
        />
        <p v-else-if="view.status === 'CLOSED'" class="text-lg">{{ t('family.help.closed') }}</p>

        <div v-if="numbers.length > 0" class="flex flex-col gap-3">
          <a
            v-for="n in numbers"
            :key="n.number"
            :href="`tel:${n.number.replaceAll(' ', '')}`"
            class="inline-flex min-h-16 items-center justify-center gap-3 rounded-control border-2 border-danger bg-danger-bg px-6 text-xl font-bold text-danger"
          >
            <AppIcon name="phone" />
            {{ t('family.help.callNumber', { label: n.label, number: n.number }) }}
          </a>
        </div>
        <BaseButton
          v-if="view.status !== 'CLOSED'"
          size="large"
          block
          :loading="close.pending.value"
          :loading-label="t('family.help.closing')"
          @click="finish"
        >
          {{ t('family.help.close') }}
        </BaseButton>
        <StatusBanner v-if="close.error.value" variant="error" :title="t('common.errorPrefix')">{{
          close.error.value
        }}</StatusBanner>
      </template>

      <!-- Choix du besoin -->
      <template v-else>
        <p class="rounded-control border-2 border-line bg-surface p-3 text-lg">
          {{ t('family.help.notEmergency') }}
        </p>

        <div v-if="!chosen" class="flex flex-col gap-4">
          <button
            v-for="kind in KINDS"
            :key="kind"
            type="button"
            class="min-h-20 rounded-card border-2 border-primary bg-surface px-5 text-left text-2xl font-bold text-primary"
            :data-testid="`help-${kind}`"
            @click="chosen = kind"
          >
            {{ t(`family.help.${kind}`) }}
          </button>
        </div>

        <template v-else>
          <h2 class="text-2xl font-bold">{{ t(`family.help.${chosen}`) }}</h2>

          <!-- Malaise : les numéros d'urgence passent en premier -->
          <section
            v-if="chosen === 'FEEL_UNWELL'"
            class="flex flex-col gap-3"
            aria-labelledby="emergency-title"
          >
            <h3 id="emergency-title" class="text-xl font-bold">
              {{ t('family.help.emergencyTitle') }}
            </h3>
            <a
              v-for="n in numbers"
              :key="n.number"
              :href="`tel:${n.number.replaceAll(' ', '')}`"
              class="inline-flex min-h-16 items-center justify-center gap-3 rounded-control border-2 border-danger bg-danger px-6 text-xl font-bold text-paper"
            >
              <AppIcon name="phone" />
              {{ t('family.help.callNumber', { label: n.label, number: n.number }) }}
            </a>
            <p v-if="numbers.length === 0" class="text-lg font-bold">
              {{ t('family.help.emergencyNone') }}
            </p>
          </section>

          <BaseCheckbox
            v-model="shareLocation"
            :label="t('family.help.location')"
            :description="t('family.help.locationHint')"
          />
          <p v-if="locationNote" class="text-lg" role="status">{{ locationNote }}</p>

          <StatusBanner v-if="offline" variant="offline" :title="t('family.help.failedTitle')">
            {{ t('family.help.failedBody') }}
          </StatusBanner>
          <StatusBanner
            v-else-if="send.error.value"
            variant="error"
            :title="t('common.errorPrefix')"
            >{{ send.error.value }}</StatusBanner
          >
          <div v-if="offline" class="flex flex-col gap-3">
            <a
              v-for="n in numbers"
              :key="n.number"
              :href="`tel:${n.number.replaceAll(' ', '')}`"
              class="inline-flex min-h-16 items-center justify-center gap-3 rounded-control border-2 border-danger bg-danger-bg px-6 text-xl font-bold text-danger"
            >
              <AppIcon name="phone" />
              {{ t('family.help.callNumber', { label: n.label, number: n.number }) }}
            </a>
          </div>

          <BaseButton
            size="large"
            block
            icon="phone"
            :loading="send.pending.value"
            :loading-label="t('family.help.sending')"
            @click="submit"
          >
            {{ offline ? t('family.help.retry') : t('family.help.send') }}
          </BaseButton>
          <BaseButton variant="ghost" block @click="chosen = null">{{
            t('family.help.back')
          }}</BaseButton>
        </template>
      </template>
    </PageLayout>
  </PatientShell>
</template>
