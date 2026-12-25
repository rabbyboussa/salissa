<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { treatmentsApi } from '@/features/treatments/treatments-api';
import { useErrorMessage } from '@/shared/forms/use-action';
import AppIcon from '@/shared/ui/AppIcon.vue';
import BaseButton from '@/shared/ui/BaseButton.vue';
import StateView from '@/shared/ui/StateView.vue';
import StatusBanner from '@/shared/ui/StatusBanner.vue';
import { useSessionStore } from '@/stores/session';
import { useSyncStore } from '@/stores/sync';
import type { Intake, IntakeEvent } from './intakes-api';
import { selectForHome } from './local-apply';
import PatientShell from './PatientShell.vue';
import { formatClock, formatLongDate } from './time';
import { useToday } from './use-today';

const { t } = useI18n();
const session = useSessionStore();
const sync = useSyncStore();
const errorMessage = useErrorMessage();
const { query, items, timezone, today, now, online, fromCache, localDateOf } = useToday();

const selection = computed(() => selectForHome(items.value, today.value, localDateOf, now.value));

// Médicaments « si besoin » : proposés seulement quand on peut les lire (liste des traitements).
const treatments = useQuery({
  queryKey: ['treatments', 'ACTIVE'],
  queryFn: ({ signal }) => treatmentsApi.list('ACTIVE', signal),
  retry: 0,
});
const asNeeded = computed(
  () => treatments.data.value?.items.filter((item) => item.schedule?.kind === 'AS_NEEDED') ?? [],
);

const clock = (iso: string | null) => (iso ? formatClock(iso, timezone.value) : '');
const mealLabel = (intake: Intake) => t(`care.meal.${intake.meal}`);

function event(
  intake: Pick<Intake, 'id'>,
  type: IntakeEvent['type'],
  extra?: Partial<IntakeEvent>,
) {
  const base: IntakeEvent = {
    eventId: crypto.randomUUID(),
    intakeId: intake.id,
    type,
    occurredAt: new Date().toISOString(),
  };
  return { ...base, ...extra };
}

const take = (intake: Intake) => sync.enqueue(event(intake, 'TAKE'));
const postpone = (intake: Intake) =>
  sync.enqueue(event(intake, 'POSTPONE', { postponeMinutes: 15 }));
const skip = (intake: Intake) => sync.enqueue(event(intake, 'SKIP'));
const undo = (intake: Intake) => sync.enqueue(event(intake, 'UNDO'));
function takeAsNeeded(treatmentId: string, name: string, dosageText: string, quantity: number) {
  const id = crypto.randomUUID();
  return sync.enqueue(event({ id }, 'TAKE_AS_NEEDED', { treatmentId }), {
    treatmentName: name,
    dosageText,
    quantity,
  });
}

function canUndo(intake: Intake): boolean {
  return (
    intake.status === 'TAKEN' &&
    intake.undoableUntil !== null &&
    new Date(intake.undoableUntil).getTime() > now.value
  );
}
const justTaken = computed(
  () =>
    items.value
      .filter((item) => canUndo(item))
      .sort((a, b) => (b.takenAt ?? '').localeCompare(a.takenAt ?? ''))[0],
);

const statusKey = (intake: Intake) =>
  `care.status.${intake.late && intake.status === 'TAKEN' ? 'LATE' : intake.status}`;
</script>

<template>
  <PatientShell>
    <div class="flex min-h-full flex-col bg-paper text-ink">
      <header class="bg-info-bg px-5 pt-6 pb-8">
        <h1 class="text-4xl leading-tight font-bold">
          {{ t('care.home.hello', { name: session.user?.firstName ?? '' }) }}
        </h1>
        <p v-if="today" class="mt-1 text-xl first-letter:uppercase">{{ formatLongDate(today) }}</p>
      </header>

      <div class="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 py-5">
        <StatusBanner
          v-if="sync.pendingCount > 0"
          variant="offline"
          :title="t('care.sync.pendingTitle', { count: sync.pendingCount }, sync.pendingCount)"
        >
          {{ t('care.sync.pendingBody') }}
        </StatusBanner>
        <StatusBanner
          v-else-if="!online || fromCache"
          variant="offline"
          :title="t('care.sync.offlineTitle')"
        >
          {{ t('care.sync.offlineBody') }}
        </StatusBanner>
        <StatusBanner
          v-if="sync.rejected > 0"
          variant="warning"
          :title="t('care.sync.rejectedTitle')"
        >
          {{ t('care.sync.rejectedBody') }}
          <BaseButton variant="secondary" @click="sync.acknowledgeRejected()">
            {{ t('care.sync.rejectedOk') }}
          </BaseButton>
        </StatusBanner>

        <StateView v-if="query.isPending.value" kind="loading" :title="t('common.loading')" />
        <StateView
          v-else-if="query.isError.value"
          :kind="online ? 'error' : 'offline'"
          :title="online ? errorMessage(query.error.value) : t('care.sync.offlineTitle')"
        >
          <template #action>
            <BaseButton @click="query.refetch()">{{ t('common.retry') }}</BaseButton>
          </template>
        </StateView>

        <template v-else>
          <!-- Prise à faire maintenant : une seule action principale -->
          <section
            v-if="selection.current"
            class="rounded-[1.75rem] border-2 border-primary bg-surface p-5 shadow-md"
            aria-labelledby="now-title"
            data-testid="current-intake"
          >
            <p class="text-lg font-bold text-accent">
              {{
                t('care.home.itsTime', {
                  time: clock(selection.current.postponedUntil ?? selection.current.scheduledAt),
                })
              }}
            </p>
            <div class="mt-3 flex items-center gap-4">
              <span
                class="flex size-16 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"
              >
                <AppIcon name="pill" />
              </span>
              <div class="min-w-0">
                <h2 id="now-title" class="text-3xl font-bold break-words">
                  {{ selection.current.treatmentName }}
                </h2>
                <p class="text-xl">
                  {{ selection.current.dosageText }} · {{ mealLabel(selection.current) }}
                </p>
              </div>
            </div>
            <BaseButton
              class="mt-5"
              size="large"
              block
              icon="check"
              @click="take(selection.current)"
            >
              {{ t('care.home.take') }}
            </BaseButton>
            <div class="mt-3 flex flex-wrap justify-center gap-x-6">
              <BaseButton variant="ghost" @click="postpone(selection.current)">{{
                t('care.home.postpone')
              }}</BaseButton>
              <BaseButton variant="ghost" @click="skip(selection.current)">{{
                t('care.home.skip')
              }}</BaseButton>
            </div>
          </section>

          <section
            v-else-if="justTaken"
            class="rounded-[1.75rem] border-2 border-success bg-success-bg p-5"
            aria-live="polite"
            data-testid="just-taken"
          >
            <p class="flex items-center gap-3 text-2xl font-bold text-success">
              <AppIcon name="check" />
              {{ t('care.home.noted', { name: session.user?.firstName ?? '' }) }}
            </p>
            <p class="mt-2 text-lg">
              {{
                t('care.home.notedDetail', {
                  name: justTaken.treatmentName,
                  time: clock(justTaken.takenAt),
                })
              }}
            </p>
            <BaseButton class="mt-3" variant="secondary" @click="undo(justTaken)">
              {{ t('care.home.undo') }}
            </BaseButton>
          </section>

          <StateView
            v-else-if="!selection.next && selection.rest.length === 0 && asNeeded.length === 0"
            kind="empty"
            :title="t('care.home.emptyTitle')"
          >
            {{ t('care.home.emptyBody') }}
            <template #action>
              <RouterLink
                to="/traitements/nouveau"
                class="inline-flex min-h-12 items-center rounded-control border-2 border-primary bg-primary px-6 text-lg font-bold text-on-primary"
              >
                {{ t('care.treatments.add') }}
              </RouterLink>
            </template>
          </StateView>

          <section
            v-else-if="selection.next"
            aria-labelledby="next-title"
            class="rounded-card border-2 border-line bg-surface p-4"
          >
            <h2 id="next-title" class="text-lg font-bold">{{ t('care.home.nextTitle') }}</h2>
            <p class="mt-1 text-2xl font-bold">
              {{ clock(selection.next.postponedUntil ?? selection.next.scheduledAt) }} ·
              {{ selection.next.treatmentName }}
            </p>
            <p class="text-muted">
              {{ selection.next.dosageText }} · {{ mealLabel(selection.next) }}
            </p>
          </section>

          <!-- Prises dont la confirmation manque : jamais appelées « oubli » -->
          <section
            v-if="selection.unconfirmed.length > 0"
            aria-labelledby="unconfirmed-title"
            class="rounded-card border-2 border-warn bg-warn-bg p-4"
            data-testid="unconfirmed"
          >
            <h2 id="unconfirmed-title" class="text-lg font-bold">
              {{ t('care.home.unconfirmedTitle') }}
            </h2>
            <ul class="mt-3 flex flex-col gap-4">
              <li v-for="intake in selection.unconfirmed" :key="intake.id">
                <p class="text-xl font-bold">
                  {{ clock(intake.scheduledAt) }} · {{ intake.treatmentName }}
                </p>
                <p class="mt-1">{{ t('care.missedAdvice') }}</p>
                <BaseButton class="mt-2" variant="secondary" icon="check" @click="take(intake)">
                  {{ t('care.home.takeLate') }}
                </BaseButton>
              </li>
            </ul>
          </section>

          <section v-if="selection.rest.length > 0" aria-labelledby="rest-title">
            <h2 id="rest-title" class="mb-3 text-xl font-bold">{{ t('care.home.todayTitle') }}</h2>
            <ul class="flex flex-col gap-3">
              <li
                v-for="intake in selection.rest"
                :key="intake.id"
                class="flex items-center gap-4 rounded-card border-2 border-line bg-surface p-4"
              >
                <span class="w-20 shrink-0 text-xl font-bold">
                  {{
                    clock(
                      intake.asNeeded
                        ? intake.takenAt
                        : (intake.postponedUntil ?? intake.scheduledAt),
                    )
                  }}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block text-lg font-bold break-words">{{
                    intake.treatmentName
                  }}</span>
                  <span class="block text-muted"
                    >{{ intake.dosageText }} · {{ mealLabel(intake) }}</span
                  >
                  <span v-if="intake.declaredByCaregiver" class="block font-bold">{{
                    t('care.home.declaredByCaregiver')
                  }}</span>
                </span>
                <span
                  class="flex items-center gap-1 font-bold"
                  :class="intake.status === 'TAKEN' ? 'text-success' : ''"
                >
                  <AppIcon v-if="intake.status === 'TAKEN'" name="check" />
                  {{ t(statusKey(intake)) }}
                </span>
              </li>
            </ul>
          </section>

          <section
            v-if="asNeeded.length > 0"
            aria-labelledby="asneeded-title"
            class="rounded-card border-2 border-line bg-surface p-4"
          >
            <h2 id="asneeded-title" class="text-xl font-bold">
              {{ t('care.home.asNeededTitle') }}
            </h2>
            <p class="mt-1 text-muted">{{ t('care.home.asNeededHint') }}</p>
            <ul class="mt-3 flex flex-col gap-3">
              <li
                v-for="item in asNeeded"
                :key="item.id"
                class="flex flex-wrap items-center justify-between gap-3"
              >
                <span class="min-w-0">
                  <span class="block text-lg font-bold break-words">{{ item.name }}</span>
                  <span class="block text-muted">{{ item.dosageText }}</span>
                </span>
                <BaseButton
                  variant="secondary"
                  @click="takeAsNeeded(item.id, item.name, item.dosageText, item.quantityPerIntake)"
                >
                  {{ t('care.home.tookAsNeeded') }}
                </BaseButton>
              </li>
            </ul>
          </section>

          <p v-if="!online" class="text-center text-muted">{{ t('care.sync.offlineReminders') }}</p>
        </template>
      </div>
    </div>
  </PatientShell>
</template>
