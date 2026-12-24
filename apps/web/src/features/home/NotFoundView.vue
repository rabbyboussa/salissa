<script setup lang="ts">
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
</script>

<template>
  <section class="mx-auto flex max-w-xl flex-col gap-6 px-4 py-8">
    <h1 class="text-3xl font-bold">{{ t('notFound.title') }}</h1>
    <RouterLink
      to="/"
      class="inline-flex min-h-16 items-center justify-center rounded-xl bg-primary px-6 text-lg font-semibold text-primary-ink"
    >
      {{ t('notFound.back') }}
    </RouterLink>
  </section>
</template>
