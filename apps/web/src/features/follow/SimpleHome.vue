<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import PatientShell from '@/features/intakes/PatientShell.vue';
import ActionTile from '@/shared/ui/ActionTile.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';
import { useSessionStore } from '@/stores/session';
import { emergencyApi } from './follow-api';

/** Mode simplifié : trois grandes actions, rien d'autre. */
const { t } = useI18n();
const session = useSessionStore();
const contacts = useQuery({
  queryKey: ['emergency', 'contacts'],
  queryFn: ({ signal }) => emergencyApi.contacts(signal),
  retry: 0,
});
const first = computed(() => contacts.data.value?.items[0]);
</script>

<template>
  <PatientShell>
    <PageLayout :title="t('auth.home.hello', { name: session.user?.firstName ?? '' })">
      <ul class="flex flex-col gap-4">
        <li>
          <ActionTile
            to="/medicaments"
            icon="pill"
            :title="t('follow.simple.medicines')"
            :description="t('follow.simple.medicinesHint')"
          />
        </li>
        <li>
          <a
            v-if="first"
            :href="`tel:${first.phone}`"
            class="flex min-h-20 w-full items-center gap-4 rounded-card border-2 border-primary bg-surface p-4 text-left"
            data-testid="simple-call"
          >
            <span
              class="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"
            >
              <svg
                viewBox="0 0 24 24"
                width="1.5em"
                height="1.5em"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path
                  d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"
                />
              </svg>
            </span>
            <span class="flex min-w-0 flex-col">
              <span class="text-xl font-bold">{{ t('follow.simple.call') }}</span>
              <span class="text-muted">{{
                t('follow.simple.callHint', { name: first.name })
              }}</span>
            </span>
          </a>
          <ActionTile
            v-else
            to="/carte-urgence"
            icon="phone"
            :title="t('follow.simple.callNone')"
            :description="t('follow.simple.callNoneBody')"
          />
        </li>
        <li>
          <ActionTile
            to="/aide"
            icon="help"
            tone="emphasis"
            :title="t('follow.simple.help')"
            :description="t('follow.simple.helpHint')"
          />
        </li>
      </ul>
    </PageLayout>
  </PatientShell>
</template>
