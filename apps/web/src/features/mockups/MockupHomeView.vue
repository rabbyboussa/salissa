<script setup lang="ts">
import { ref } from 'vue';
import PatientHomeMockup from './PatientHomeMockup.vue';

/** Page de validation (développement uniquement) : compare deux directions de l'accueil patient. */
const variant = ref<'soleil' | 'jardin'>('soleil');
const compare = ref(false);
</script>

<template>
  <div class="min-h-dvh bg-surface px-4 py-6">
    <div class="mx-auto flex max-w-5xl flex-col gap-4">
      <h1 class="text-2xl font-bold">Maquette : accueil patient</h1>
      <p class="text-muted">
        Données fictives. Touchez « J’ai pris mon médicament » pour voir la suite.
      </p>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="choice in [
            { v: 'soleil', l: 'A · Soleil' },
            { v: 'jardin', l: 'B · Jardin' },
          ] as const"
          :key="choice.v"
          type="button"
          class="min-h-12 rounded-control border-2 border-primary px-5 text-lg font-bold"
          :class="
            !compare && variant === choice.v
              ? 'bg-primary text-on-primary'
              : 'bg-surface text-primary'
          "
          @click="((variant = choice.v), (compare = false))"
        >
          {{ choice.l }}
        </button>
        <button
          type="button"
          class="min-h-12 rounded-control border-2 border-primary px-5 text-lg font-bold"
          :class="compare ? 'bg-primary text-on-primary' : 'bg-surface text-primary'"
          @click="compare = !compare"
        >
          Côte à côte
        </button>
      </div>

      <div class="flex flex-wrap items-start justify-center gap-8">
        <template v-for="v in compare ? (['soleil', 'jardin'] as const) : [variant]" :key="v">
          <div
            class="h-[46rem] w-[23.5rem] max-w-full overflow-auto rounded-[2rem] border-4 border-ink shadow-xl"
          >
            <PatientHomeMockup :variant="v" />
          </div>
        </template>
      </div>
    </div>
  </div>
</template>
