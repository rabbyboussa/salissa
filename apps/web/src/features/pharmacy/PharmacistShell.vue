<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import AppShell from '@/shared/ui/AppShell.vue';
import type { NavEntry } from '@/shared/ui/NavBar.vue';

/** Cadre de l'espace pharmacien : commandes, stock, pharmacie, compte. */
const { t } = useI18n();
const entries: [NavEntry, NavEntry, NavEntry, NavEntry] = [
  { to: '/pharmacie/commandes', label: t('nav.orders'), icon: 'file' },
  { to: '/pharmacie/stock', label: t('nav.stock'), icon: 'pill' },
  { to: '/pharmacie/reglages', label: t('nav.pharmacySettings'), icon: 'settings' },
  { to: '/compte', label: t('nav.profile'), icon: 'user' },
];
</script>

<template>
  <AppShell :entries="entries" :nav-label="t('nav.label')"><slot /></AppShell>
</template>
