<script setup lang="ts">
import { computed } from 'vue';
import CaregiverShell from '@/features/care/CaregiverShell.vue';
import PatientShell from '@/features/intakes/PatientShell.vue';
import { useSessionStore } from '@/stores/session';
import EditorShell from './EditorShell.vue';

/** Les fiches de conseils se lisent comme patient, proche ou éditeur : même contenu, cadre adapté. */
const session = useSessionStore();
const shell = computed(() => {
  if (session.hasRole('PATIENT')) return PatientShell;
  if (session.hasRole('CAREGIVER')) return CaregiverShell;
  return EditorShell;
});
</script>

<template>
  <component :is="shell"><slot /></component>
</template>
