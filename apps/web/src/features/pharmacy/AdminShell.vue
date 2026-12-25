<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import AppShell from '@/shared/ui/AppShell.vue';
import type { NavEntry } from '@/shared/ui/NavBar.vue';

/** Cadre de l'administration (pharmacies et liste des médicaments non livrables). */
const { t } = useI18n();
const entries: [NavEntry, NavEntry, NavEntry] = [
  { to: '/', label: t('nav.home'), icon: 'home' },
  { to: '/admin/pharmacies', label: t('nav.admin'), icon: 'pill' },
  { to: '/compte', label: t('nav.profile'), icon: 'user' },
];
</script>

<template>
  <AppShell :entries="entries" :nav-label="t('nav.label')"><slot /></AppShell>
</template>
