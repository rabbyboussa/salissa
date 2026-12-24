<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useApiStatus } from './useApiStatus';

const { t } = useI18n();
const { isPending, isError, refetch } = useApiStatus();
</script>

<template>
  <section class="mx-auto flex max-w-xl flex-col gap-6 px-4 py-8">
    <h1 class="text-3xl font-bold">{{ t('home.title') }}</h1>
    <p class="text-lg">{{ t('home.lead') }}</p>

    <div class="rounded-2xl border-2 border-primary p-4" aria-live="polite">
      <h2 class="text-lg font-semibold">{{ t('home.status.label') }}</h2>
      <p v-if="isPending" class="mt-2">{{ t('home.status.loading') }}</p>
      <div v-else-if="isError" class="mt-2 flex flex-col gap-3">
        <p class="font-medium text-danger" role="alert">{{ t('home.status.error') }}</p>
        <button
          type="button"
          class="min-h-16 rounded-xl bg-primary px-6 text-lg font-semibold text-primary-ink"
          @click="refetch()"
        >
          {{ t('home.status.retry') }}
        </button>
      </div>
      <p v-else class="mt-2 font-medium">✓ {{ t('home.status.ok') }}</p>
    </div>
  </section>
</template>
