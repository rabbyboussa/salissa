<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { careApi } from '@/features/care/care-api';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useAction, useErrorMessage } from '@/shared/forms/use-action';
import BaseButton from '@/shared/ui/BaseButton.vue';
import BaseCheckbox from '@/shared/ui/BaseCheckbox.vue';
import BaseInput from '@/shared/ui/BaseInput.vue';
import BaseRadioGroup from '@/shared/ui/BaseRadioGroup.vue';
import BaseTextarea from '@/shared/ui/BaseTextarea.vue';
import ConfirmDialog from '@/shared/ui/ConfirmDialog.vue';
import LinkButton from '@/shared/ui/LinkButton.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import {
  appointmentsApi,
  type Appointment,
  type AppointmentInput,
  type AppointmentKind,
} from './follow-api';
import { isoToLocal, localToIso } from './zoned';
import { usePatientTimezone } from './use-timezone';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const client = useQueryClient();
const errorMessage = useErrorMessage();
const save = useAction();
const side = useAction();
const timezone = usePatientTimezone();

const id = computed(() => (route.params['id'] ? String(route.params['id']) : null));
const editing = computed(() => id.value !== null);

const existing = useQuery({
  queryKey: computed(() => ['appointments', 'one', id.value]),
  queryFn: ({ signal }) => appointmentsApi.get(id.value!, signal),
  enabled: editing,
  retry: 1,
});
const caregivers = useQuery({
  queryKey: ['care', 'caregivers'],
  queryFn: ({ signal }) => careApi.caregivers(signal),
  enabled: editing,
});

const REMINDERS = [
  { minutes: 10_080, key: 'remind7d' },
  { minutes: 1_440, key: 'remind1d' },
  { minutes: 120, key: 'remind2h' },
] as const;

const form = reactive({
  kind: 'CONSULTATION' as AppointmentKind,
  date: '',
  time: '',
  practitioner: '',
  location: '',
  documents: '',
  questions: '',
  notes: '',
  reminders: { 10080: true, 1440: true, 120: true } as Record<number, boolean>,
});
const dateError = ref('');
const saved = ref(false);
const removing = ref(false);

function fill(item: Appointment): void {
  const local = isoToLocal(item.startsAt, timezone.value);
  form.kind = item.kind;
  form.date = local.date;
  form.time = local.time;
  form.practitioner = item.practitioner ?? '';
  form.location = item.location ?? '';
  form.documents = item.documentsToBring ?? '';
  form.questions = item.questionsToAsk ?? '';
  form.notes = item.notes ?? '';
  for (const r of REMINDERS)
    form.reminders[r.minutes] = item.reminderOffsetsMin.includes(r.minutes);
}
watch(
  [() => existing.data.value, timezone],
  ([item]) => {
    if (item) fill(item);
  },
  { immediate: true },
);

const kinds = computed(() =>
  (['CONSULTATION', 'ANALYSIS', 'CHECKUP', 'OTHER'] as const).map((value) => ({
    value,
    label: t(`follow.appointments.kind.${value}`),
  })),
);

function payload(): AppointmentInput | null {
  const startsAt = localToIso(form.date, form.time, timezone.value);
  if (!startsAt) return null;
  return {
    kind: form.kind,
    startsAt,
    practitioner: form.practitioner,
    location: form.location,
    documentsToBring: form.documents,
    questionsToAsk: form.questions,
    ...(editing.value ? { notes: form.notes } : {}),
    reminderOffsetsMin: REMINDERS.filter((r) => form.reminders[r.minutes]).map((r) => r.minutes),
  };
}

async function submit(): Promise<void> {
  saved.value = false;
  dateError.value = '';
  const body = payload();
  if (!body) {
    dateError.value = t('follow.appointments.form.invalidDate');
    return;
  }
  const result = await save.run(() =>
    editing.value ? appointmentsApi.update(id.value!, body) : appointmentsApi.create(body),
  );
  if (!result) return;
  await client.invalidateQueries({ queryKey: ['appointments'] });
  if (editing.value) saved.value = true;
  else await router.replace({ name: 'appointment-edit', params: { id: result.id } });
}

async function setStatus(status: 'DONE' | 'CANCELLED'): Promise<void> {
  const done = await side.run(() => appointmentsApi.update(id.value!, { status }));
  if (done) {
    await client.invalidateQueries({ queryKey: ['appointments'] });
    await router.push({ name: 'appointments' });
  }
}

async function confirmRemove(): Promise<void> {
  const done = await side.run(async () => {
    await appointmentsApi.remove(id.value!);
    return true;
  });
  removing.value = false;
  if (done) {
    await client.invalidateQueries({ queryKey: ['appointments'] });
    await router.push({ name: 'appointments' });
  }
}

// Accompagnement : seuls les proches qui voient déjà les rendez-vous peuvent être sollicités.
const eligible = computed(() =>
  (caregivers.data.value?.items ?? []).filter(
    (c) => c.status === 'ACTIVE' && c.permissions.includes('VIEW_APPOINTMENTS'),
  ),
);
const companionOf = (caregiverId: string) =>
  existing.data.value?.companions.find((c) => c.caregiverId === caregiverId);

async function propose(caregiverId: string): Promise<void> {
  const done = await side.run(async () => {
    await appointmentsApi.propose(id.value!, caregiverId);
    return true;
  });
  if (done) await existing.refetch();
}
async function withdraw(caregiverId: string): Promise<void> {
  const done = await side.run(async () => {
    await appointmentsApi.withdraw(id.value!, caregiverId);
    return true;
  });
  if (done) await existing.refetch();
}
</script>

<template>
  <PatientShell>
    <PageLayout
      wide
      :title="
        editing ? t('follow.appointments.form.editTitle') : t('follow.appointments.form.newTitle')
      "
    >
      <StateView
        v-if="editing && existing.isPending.value"
        kind="loading"
        :title="t('common.loading')"
      />
      <StateView
        v-else-if="editing && existing.isError.value"
        kind="error"
        :title="errorMessage(existing.error.value)"
      >
        <template #action
          ><BaseButton @click="existing.refetch()">{{ t('common.retry') }}</BaseButton></template
        >
      </StateView>
      <div v-else class="grid gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
        <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
          <BaseRadioGroup
            v-model="form.kind"
            :legend="t('follow.appointments.form.kind')"
            :options="kinds"
          />
          <div class="grid gap-4 sm:grid-cols-2">
            <BaseInput
              v-model="form.date"
              type="date"
              :label="t('follow.appointments.form.date')"
              :error="dateError || undefined"
              required
            />
            <BaseInput
              v-model="form.time"
              type="time"
              :label="t('follow.appointments.form.time')"
              required
            />
          </div>
          <BaseInput
            v-model="form.practitioner"
            :label="t('follow.appointments.form.practitioner')"
          />
          <BaseInput v-model="form.location" :label="t('follow.appointments.form.location')" />
          <BaseTextarea
            v-model="form.documents"
            :label="t('follow.appointments.form.documents')"
            :rows="3"
            :maxlength="500"
          />
          <BaseTextarea
            v-model="form.questions"
            :label="t('follow.appointments.form.questions')"
            :rows="3"
            :maxlength="1000"
          />
          <BaseTextarea
            v-if="editing"
            v-model="form.notes"
            :label="t('follow.appointments.form.notes')"
            :hint="t('follow.appointments.form.notesHint')"
            :rows="4"
            :maxlength="2000"
          />
          <fieldset class="flex flex-col gap-2">
            <legend class="text-lg font-bold">{{ t('follow.appointments.form.reminders') }}</legend>
            <BaseCheckbox
              v-for="r in REMINDERS"
              :key="r.minutes"
              v-model="form.reminders[r.minutes]!"
              :label="t(`follow.appointments.form.${r.key}`)"
            />
          </fieldset>
          <StatusBanner v-if="save.error.value" variant="error" :title="t('common.errorPrefix')">{{
            save.error.value
          }}</StatusBanner>
          <StatusBanner
            v-if="saved"
            variant="success"
            :title="t('follow.appointments.form.saved')"
          />
          <BaseButton type="submit" size="large" block :loading="save.pending.value">
            {{ t('follow.appointments.form.save') }}
          </BaseButton>
        </form>

        <aside v-if="editing" class="flex flex-col gap-6">
          <section
            class="flex flex-col gap-3 rounded-card border-2 border-line bg-surface p-4"
            aria-labelledby="companion-title"
          >
            <h2 id="companion-title" class="text-xl font-bold">
              {{ t('follow.appointments.companion.title') }}
            </h2>
            <p class="text-muted">{{ t('follow.appointments.companion.lead') }}</p>
            <p v-if="eligible.length === 0" class="font-bold">
              {{ t('follow.appointments.companion.none') }}
            </p>
            <ul class="flex flex-col gap-3">
              <li v-for="c in eligible" :key="c.id" class="flex flex-col gap-2">
                <template v-if="companionOf(c.caregiverId)">
                  <p class="text-lg">
                    {{ c.firstName }}
                    {{ t(`follow.appointments.companion.${companionOf(c.caregiverId)!.status}`) }}
                  </p>
                  <BaseButton
                    variant="secondary"
                    :disabled="side.pending.value"
                    @click="withdraw(c.caregiverId)"
                  >
                    {{ t('follow.appointments.companion.withdraw') }}
                  </BaseButton>
                </template>
                <BaseButton
                  v-else
                  variant="secondary"
                  :loading="side.pending.value"
                  @click="propose(c.caregiverId)"
                >
                  {{ t('follow.appointments.companion.propose', { name: c.firstName }) }}
                </BaseButton>
              </li>
            </ul>
          </section>

          <section class="flex flex-col gap-3" aria-label="actions">
            <StatusBanner
              v-if="side.error.value"
              variant="error"
              :title="t('common.errorPrefix')"
              >{{ side.error.value }}</StatusBanner
            >
            <BaseButton
              variant="secondary"
              icon="check"
              :disabled="side.pending.value"
              @click="setStatus('DONE')"
            >
              {{ t('follow.appointments.form.markDone') }}
            </BaseButton>
            <BaseButton
              variant="secondary"
              :disabled="side.pending.value"
              @click="setStatus('CANCELLED')"
            >
              {{ t('follow.appointments.form.cancel') }}
            </BaseButton>
            <LinkButton to="/rendez-vous/nouveau">{{
              t('follow.appointments.form.next')
            }}</LinkButton>
            <BaseButton variant="ghost" icon="trash" @click="removing = true">
              {{ t('follow.appointments.form.remove') }}
            </BaseButton>
          </section>
        </aside>
      </div>

      <ConfirmDialog
        v-model:open="removing"
        :title="t('follow.appointments.form.removeTitle')"
        :description="t('follow.appointments.form.removeBody')"
        :confirm-label="t('follow.appointments.form.removeConfirm')"
        :cancel-label="t('follow.appointments.form.keep')"
        danger
        @confirm="confirmRemove"
      />
    </PageLayout>
  </PatientShell>
</template>
