<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import AppShell from '@/shared/ui/AppShell.vue';
import type { NavEntry } from '@/shared/ui/NavBar.vue';

/** Cadre des écrans du proche : trois entrées, comme celui du patient (barre du bas ou menu latéral). */
const { t } = useI18n();
const entries: [NavEntry, NavEntry, NavEntry] = [
  { to: '/', label: t('nav.home'), icon: 'home' },
  { to: '/invitations', label: t('nav.invitations'), icon: 'heart' },
  { to: '/compte', label: t('nav.profile'), icon: 'user' },
];
</script>

<template>
  <AppShell :entries="entries" :nav-label="t('nav.label')"><slot /></AppShell>
</template>
