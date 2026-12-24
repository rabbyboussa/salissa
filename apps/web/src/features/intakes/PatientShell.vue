<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import AppShell from '@/shared/ui/AppShell.vue';
import type { NavEntry } from '@/shared/ui/NavBar.vue';

/** Cadre commun des écrans du patient : 4 entrées, barre du bas sur mobile, menu latéral sur ordinateur. */
const { t } = useI18n();
const entries: [NavEntry, NavEntry, NavEntry, NavEntry] = [
  { to: '/', label: t('nav.home'), icon: 'home' },
  { to: '/traitements', label: t('nav.treatments'), icon: 'pill' },
  { to: '/agenda', label: t('nav.agenda'), icon: 'calendar' },
  { to: '/compte', label: t('nav.profile'), icon: 'user' },
];
</script>

<template>
  <AppShell :entries="entries" :nav-label="t('nav.label')">
    <slot />
  </AppShell>
</template>
