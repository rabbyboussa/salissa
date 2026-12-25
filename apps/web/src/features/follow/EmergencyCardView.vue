<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCheckbox from '@/shared/ui/BaseCheckbox.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import BaseRadioGroup from '@/shared/ui/BaseRadioGroup.vue';
import BaseTextarea from '@/shared/ui/BaseTextarea.vue';
import ConfirmDialog from '@/shared/ui/ConfirmDialog.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { emergencyApi } from './follow-api';
import { formatWhen } from './measure-format';
import { usePatientTimezone } from './use-timezone';

const { t } = useI18n();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const timezone = usePatientTimezone();
const profileAction = useAction();
const contactAction = useAction();
const cardAction = useAction();

const profile = useQuery({
  queryKey: ['emergency', 'profile'],
  queryFn: ({ signal }) => emergencyApi.profile(signal),
  retry: 1,
});
const contacts = useQuery({
  queryKey: ['emergency', 'contacts'],
  queryFn: ({ signal }) => emergencyApi.contacts(signal),
  retry: 1,
});
const card = useQuery({
  queryKey: ['emergency', 'card'],
  queryFn: ({ signal }) => emergencyApi.card(signal),
  retry: 1,
});

// Mes informations
const info = reactive({ doctorName: '', doctorPhone: '', allergies: '' });
const infoSaved = ref(false);
watch(
  () => profile.data.value,
  (p) => {
    if (!p) return;
    info.doctorName = p.doctorName ?? '';
    info.doctorPhone = p.doctorPhone ?? '';
    info.allergies = p.allergies ?? '';
  },
  { immediate: true },
);
async function saveProfile(): Promise<void> {
  infoSaved.value = false;
  const done = await profileAction.run(() =>
    emergencyApi.setProfile({
      doctorName: info.doctorName,
      doctorPhone: info.doctorPhone,
      allergies: info.allergies,
    }),
  );
  if (done) {
    infoSaved.value = true;
    await client.invalidateQueries({ queryKey: ['emergency', 'profile'] });
  }
}

// Personnes à prévenir
const newContact = reactive({ name: '', relation: '', phone: '' });
async function addContact(): Promise<void> {
  const done = await contactAction.run(() =>
    emergencyApi.addContact({
      name: newContact.name,
      phone: newContact.phone,
      ...(newContact.relation.trim() ? { relation: newContact.relation } : {}),
    }),
  );
  if (done) {
    newContact.name = '';
    newContact.relation = '';
    newContact.phone = '';
    await client.invalidateQueries({ queryKey: ['emergency', 'contacts'] });
  }
}
async function removeContact(id: string): Promise<void> {
  const done = await contactAction.run(async () => {
    await emergencyApi.removeContact(id);
    return true;
  });
  if (done) await client.invalidateQueries({ queryKey: ['emergency', 'contacts'] });
}

// La carte
const shows = reactive({ allergies: true, treatments: true, contacts: true });
const validity = ref('90');
const validityOptions = computed(() => [
  { value: '30', label: t('follow.card.v30') },
  { value: '90', label: t('follow.card.v90') },
  { value: '365', label: t('follow.card.v365') },
  { value: 'none', label: t('follow.card.vNone') },
]);
watch(
  () => card.data.value,
  (c) => {
    if (!c) return;
    shows.allergies = c.showAllergies;
    shows.treatments = c.showTreatments;
    shows.contacts = c.showContacts;
  },
  { immediate: true },
);

interface Shown {
  svg: { size: number; path: string };
  link: string;
}
const shown = ref<Shown | null>(null);
const copied = ref(false);
const revoking = ref(false);
const optionsSaved = ref(false);

async function activate(): Promise<void> {
  copied.value = false;
  const result = await cardAction.run(() =>
    emergencyApi.activate({
      showAllergies: shows.allergies,
      showTreatments: shows.treatments,
      showContacts: shows.contacts,
      ...(validity.value === 'none' ? {} : { validForDays: Number(validity.value) }),
    }),
  );
  if (!result) return;
  // Le jeton est dans le fragment (#…) : il ne part jamais vers un serveur dans l'adresse de la page.
  const link = `${window.location.origin}/urgence#${result.token}`;
  const { qrShape } = await import('@/features/care/qr');
  const shape = qrShape(link);
  shown.value = { svg: { size: shape.size, path: shape.path }, link };
  await client.invalidateQueries({ queryKey: ['emergency', 'card'] });
}

async function saveOptions(): Promise<void> {
  optionsSaved.value = false;
  const done = await cardAction.run(() =>
    emergencyApi.options({
      showAllergies: shows.allergies,
      showTreatments: shows.treatments,
      showContacts: shows.contacts,
    }),
  );
  if (done) {
    optionsSaved.value = true;
    await client.invalidateQueries({ queryKey: ['emergency', 'card'] });
  }
}

async function revoke(): Promise<void> {
  const done = await cardAction.run(async () => {
    await emergencyApi.revoke();
    return true;
  });
  revoking.value = false;
  if (done) {
    shown.value = null;
    await client.invalidateQueries({ queryKey: ['emergency', 'card'] });
  }
}

async function copy(): Promise<void> {
  if (!shown.value) return;
  try {
    await navigator.clipboard.writeText(shown.value.link);
    copied.value = true;
  } catch {
    copied.value = false;
  }
}
</script>

<template>
  <PatientShell>
    <PageLayout wide :title="t('follow.card.title')" :lead="t('follow.card.lead')">
      <StateView
        v-if="card.isPending.value || profile.isPending.value || contacts.isPending.value"
        kind="loading"
        :title="t('common.loading')"
      />
      <StateView
        v-else-if="card.isError.value || profile.isError.value || contacts.isError.value"
        kind="error"
        :title="errorMessage(card.error.value ?? profile.error.value ?? contacts.error.value)"
      >
        <template #action
          ><BaseButton
            @click="
              () => {
                card.refetch();
                profile.refetch();
                contacts.refetch();
              }
            "
            >{{ t('common.retry') }}</BaseButton
          ></template
        >
      </StateView>
      <div v-else class="grid gap-8 lg:grid-cols-2 lg:items-start">
        <div class="flex flex-col gap-6">
          <form
            class="flex flex-col gap-4 rounded-card border-2 border-line bg-surface p-4"
            novalidate
            @submit.prevent="saveProfile"
          >
            <h2 class="text-xl font-bold">{{ t('follow.card.profileTitle') }}</h2>
            <BaseInput v-model="info.doctorName" :label="t('follow.card.doctorName')" />
            <BaseInput
              v-model="info.doctorPhone"
              type="tel"
              inputmode="tel"
              :label="t('follow.card.doctorPhone')"
            />
            <BaseTextarea
              v-model="info.allergies"
              :label="t('follow.card.allergies')"
              :hint="t('follow.card.allergiesHint')"
              :rows="3"
              :maxlength="500"
            />
            <StatusBanner
              v-if="profileAction.error.value"
              variant="error"
              :title="t('common.errorPrefix')"
              >{{ profileAction.error.value }}</StatusBanner
            >
            <StatusBanner
              v-if="infoSaved"
              variant="success"
              :title="t('follow.card.profileSaved')"
            />
            <BaseButton type="submit" :loading="profileAction.pending.value">{{
              t('follow.card.saveProfile')
            }}</BaseButton>
          </form>

          <section
            class="flex flex-col gap-4 rounded-card border-2 border-line bg-surface p-4"
            aria-labelledby="contacts-title"
          >
            <h2 id="contacts-title" class="text-xl font-bold">
              {{ t('follow.card.contactsTitle') }}
            </h2>
            <p class="text-muted">{{ t('follow.card.contactsLead') }}</p>
            <p v-if="contacts.data.value!.items.length === 0" class="font-bold">
              {{ t('follow.card.contactsNone') }}
            </p>
            <ul class="flex flex-col gap-2">
              <li
                v-for="c in contacts.data.value!.items"
                :key="c.id"
                class="flex flex-wrap items-center justify-between gap-2"
                data-testid="contact-row"
              >
                <span class="text-lg"
                  ><strong>{{ c.name }}</strong
                  ><template v-if="c.relation"> · {{ c.relation }}</template> · {{ c.phone }}</span
                >
                <BaseButton variant="ghost" icon="trash" @click="removeContact(c.id)">{{
                  t('follow.card.removeContact', { name: c.name })
                }}</BaseButton>
              </li>
            </ul>
            <form class="flex flex-col gap-3" novalidate @submit.prevent="addContact">
              <BaseInput v-model="newContact.name" :label="t('follow.card.contactName')" required />
              <BaseInput v-model="newContact.relation" :label="t('follow.card.contactRelation')" />
              <BaseInput
                v-model="newContact.phone"
                type="tel"
                inputmode="tel"
                :label="t('follow.card.contactPhone')"
                required
              />
              <StatusBanner
                v-if="contactAction.error.value"
                variant="error"
                :title="t('common.errorPrefix')"
                >{{ contactAction.error.value }}</StatusBanner
              >
              <BaseButton
                type="submit"
                variant="secondary"
                icon="plus"
                :loading="contactAction.pending.value"
                >{{ t('follow.card.addContact') }}</BaseButton
              >
            </form>
          </section>
        </div>

        <section
          class="flex flex-col gap-4 rounded-card border-2 border-line bg-surface p-4"
          aria-labelledby="card-title"
        >
          <h2 id="card-title" class="text-xl font-bold">{{ t('follow.card.cardTitle') }}</h2>
          <p class="text-lg font-bold" role="status">
            {{ card.data.value!.active ? t('follow.card.active') : t('follow.card.inactive') }}
          </p>
          <p v-if="card.data.value!.active && card.data.value!.expiresAt" class="text-muted">
            {{
              t('follow.card.activeUntil', {
                date: formatWhen(card.data.value!.expiresAt, timezone),
              })
            }}
          </p>

          <fieldset class="flex flex-col gap-2">
            <legend class="text-lg font-bold">{{ t('follow.card.show') }}</legend>
            <BaseCheckbox v-model="shows.allergies" :label="t('follow.card.showAllergies')" />
            <BaseCheckbox v-model="shows.treatments" :label="t('follow.card.showTreatments')" />
            <BaseCheckbox v-model="shows.contacts" :label="t('follow.card.showContacts')" />
          </fieldset>
          <BaseRadioGroup
            v-model="validity"
            :legend="t('follow.card.validity')"
            :options="validityOptions"
          />

          <StatusBanner
            v-if="cardAction.error.value"
            variant="error"
            :title="t('common.errorPrefix')"
            >{{ cardAction.error.value }}</StatusBanner
          >
          <StatusBanner
            v-if="optionsSaved"
            variant="success"
            :title="t('follow.card.optionsSaved')"
          />
          <div class="flex flex-col gap-3">
            <BaseButton size="large" block :loading="cardAction.pending.value" @click="activate">
              {{
                card.data.value!.active ? t('follow.card.regenerate') : t('follow.card.activate')
              }}
            </BaseButton>
            <p v-if="card.data.value!.active" class="text-muted">
              {{ t('follow.card.regenerateHint') }}
            </p>
            <template v-if="card.data.value!.active">
              <BaseButton
                variant="secondary"
                :disabled="cardAction.pending.value"
                @click="saveOptions"
                >{{ t('follow.card.saveProfile') }}</BaseButton
              >
              <BaseButton variant="danger" @click="revoking = true">{{
                t('follow.card.revoke')
              }}</BaseButton>
            </template>
          </div>

          <div v-if="shown" class="flex flex-col items-center gap-3" data-testid="card-qr">
            <svg
              class="w-64 max-w-full rounded-control bg-white p-2"
              role="img"
              :aria-label="t('follow.card.qrLabel')"
              :viewBox="`0 0 ${shown.svg.size} ${shown.svg.size}`"
              shape-rendering="crispEdges"
            >
              <path :d="shown.svg.path" fill="#000" />
            </svg>
            <p class="text-center font-bold">{{ t('follow.card.qrOnce') }}</p>
            <p class="text-muted">{{ t('follow.card.qrLink') }}</p>
            <p class="max-w-full text-sm break-all select-all">{{ shown.link }}</p>
            <BaseButton variant="secondary" @click="copy">{{
              copied ? t('follow.card.copied') : t('follow.card.copy')
            }}</BaseButton>
          </div>

          <p class="text-muted">
            {{
              card.data.value!.views.count === 0
                ? t('follow.card.viewsNone')
                : t('follow.card.views', { count: card.data.value!.views.count })
            }}
            <template v-if="card.data.value!.views.last">
              ·
              {{
                t('follow.card.viewsLast', {
                  date: formatWhen(card.data.value!.views.last, timezone),
                })
              }}</template
            >
          </p>
        </section>
      </div>

      <ConfirmDialog
        v-model:open="revoking"
        :title="t('follow.card.revokeTitle')"
        :description="t('follow.card.revokeBody')"
        :confirm-label="t('follow.card.revokeConfirm')"
        :cancel-label="t('follow.card.keep')"
        danger
        @confirm="revoke"
      />
    </PageLayout>
  </PatientShell>
</template>
