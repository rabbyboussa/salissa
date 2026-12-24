<script setup lang="ts">
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
</script>

<template>
  <a
    href="#contenu"
    class="absolute -top-20 left-2 z-10 rounded bg-primary px-4 py-3 text-primary-ink focus:top-2"
  >
    {{ t('app.skipToContent') }}
  </a>
  <main id="contenu" tabindex="-1">
    <RouterView />
  </main>
</template>
