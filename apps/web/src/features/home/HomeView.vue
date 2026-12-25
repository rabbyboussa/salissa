<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import { useSessionStore } from '@/stores/session';
import CaregiverHome from '@/features/care/CaregiverHome.vue';
import SimpleHome from '@/features/follow/SimpleHome.vue';
import { useSimpleMode } from '@/features/follow/use-simple-mode';
import PatientHome from '@/features/intakes/PatientHome.vue';
import { useApiStatus } from './useApiStatus';

const { t } = useI18n();
const session = useSessionStore();
const { isPending, isError, refetch } = useApiStatus();
const { simple } = useSimpleMode();

const linkClass =
  'inline-flex min-h-16 items-center justify-center rounded-control border-2 px-6 text-center text-xl font-bold';
</script>

<template>
  <template v-if="session.isAuthenticated && session.hasRole('PATIENT')">
    <SimpleHome v-if="simple" />
    <PatientHome v-else />
  </template>
  <CaregiverHome v-else-if="session.isAuthenticated && session.hasRole('CAREGIVER')" />
  <section v-else class="mx-auto flex max-w-xl flex-col gap-6 px-4 py-8">
    <h1 class="text-3xl font-bold">
      {{
        session.isAuthenticated && session.user
          ? t('auth.home.hello', { name: session.user.firstName })
          : t('home.title')
      }}
    </h1>
    <p class="text-lg">{{ t('home.lead') }}</p>

    <nav class="flex flex-col gap-3" :aria-label="t('nav.label')">
      <template v-if="session.isAuthenticated">
        <RouterLink
          v-if="session.hasRole('PHARMACIST')"
          :to="{ name: 'pharmacy-orders' }"
          :class="[linkClass, 'border-primary bg-primary text-on-primary']"
        >
          {{ t('orders.pharmacist.queue') }}
        </RouterLink>
        <RouterLink
          v-if="session.hasRole('ADMIN')"
          :to="{ name: 'admin-pharmacies' }"
          :class="[linkClass, 'border-primary bg-primary text-on-primary']"
        >
          {{ t('orders.admin.title') }}
        </RouterLink>
        <RouterLink
          v-if="session.hasRole('HEALTH_EDITOR')"
          :to="{ name: 'advice-editor' }"
          :class="[linkClass, 'border-primary bg-primary text-on-primary']"
        >
          {{ t('follow.editor.title') }}
        </RouterLink>
        <RouterLink
          :to="{ name: 'account' }"
          :class="[linkClass, 'border-primary bg-primary text-on-primary']"
        >
          {{ t('auth.home.account') }}
        </RouterLink>
      </template>
      <template v-else>
        <RouterLink
          :to="{ name: 'signup' }"
          :class="[linkClass, 'border-primary bg-primary text-on-primary']"
        >
          {{ t('auth.home.signup') }}
        </RouterLink>
        <RouterLink
          :to="{ name: 'login' }"
          :class="[linkClass, 'border-primary bg-surface text-primary']"
        >
          {{ t('auth.home.login') }}
        </RouterLink>
        <RouterLink
          :to="{ name: 'activate' }"
          :class="[linkClass, 'border-primary bg-surface text-primary']"
        >
          {{ t('auth.home.activate') }}
        </RouterLink>
      </template>
    </nav>

    <div class="rounded-card border-2 border-primary bg-surface p-4" aria-live="polite">
      <h2 class="text-lg font-semibold">{{ t('home.status.label') }}</h2>
      <p v-if="isPending" class="mt-2">{{ t('home.status.loading') }}</p>
      <div v-else-if="isError" class="mt-2 flex flex-col gap-3">
        <p class="font-medium text-danger" role="alert">{{ t('home.status.error') }}</p>
        <button
          type="button"
          class="min-h-16 rounded-control bg-primary px-6 text-lg font-bold text-on-primary"
          @click="refetch()"
        >
          {{ t('home.status.retry') }}
        </button>
      </div>
      <p v-else class="mt-2 font-medium">✓ {{ t('home.status.ok') }}</p>
    </div>
  </section>
</template>
