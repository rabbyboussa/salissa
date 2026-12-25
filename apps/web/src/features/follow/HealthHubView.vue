<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import PatientShell from '@/features/intakes/PatientShell.vue';
import ActionTile from '@/shared/ui/ActionTile.vue';
import PageLayout from '@/shared/ui/PageLayout.vue';

const { t } = useI18n();
const tiles = [
  { to: '/mesures', icon: 'chart', key: 'measures' },
  { to: '/rendez-vous', icon: 'calendar', key: 'appointments' },
  { to: '/conseils', icon: 'book', key: 'advice' },
  { to: '/commandes', icon: 'pill', key: 'orders' },
  { to: '/rapports', icon: 'file', key: 'report' },
  { to: '/carte-urgence', icon: 'card', key: 'card' },
  { to: '/agenda', icon: 'pill', key: 'agenda' },
  { to: '/proches', icon: 'user', key: 'family' },
] as const;
</script>

<template>
  <PatientShell>
    <PageLayout wide :title="t('follow.hub.title')" :lead="t('follow.hub.lead')">
      <ul class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <li v-for="tile in tiles" :key="tile.key">
          <ActionTile
            :to="tile.to"
            :icon="tile.icon"
            :title="t(`follow.hub.${tile.key}`)"
            :description="t(`follow.hub.${tile.key}Hint`)"
          />
        </li>
      </ul>
    </PageLayout>
  </PatientShell>
</template>
