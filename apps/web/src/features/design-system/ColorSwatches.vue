<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { contrastRatio } from '@/shared/utils/contrast';
import { useUiStore } from '@/stores/ui';

const { t } = useI18n();
const ui = useUiStore();

/** [variable du jeton, fond de comparaison, minimum visé] */
const pairs: Array<[string, string, number]> = [
  ['ink', 'paper', 7],
  ['muted', 'paper', 7],
  ['primary', 'paper', 4.5],
  ['on-primary', 'primary', 7],
  ['accent', 'paper', 4.5],
  ['danger', 'paper', 4.5],
  ['success', 'success-bg', 4.5],
  ['warn', 'warn-bg', 4.5],
  ['border', 'paper', 3],
  ['focus', 'paper', 3],
];

interface Row {
  token: string;
  background: string;
  color: string;
  backgroundColor: string;
  ratio: number;
  minimum: number;
}

const rows = ref<Row[]>([]);

function read(): void {
  const style = getComputedStyle(document.documentElement);
  const value = (name: string) => style.getPropertyValue(`--c-${name}`).trim();
  rows.value = pairs.map(([token, background, minimum]) => ({
    token,
    background,
    color: value(token),
    backgroundColor: value(background),
    ratio: contrastRatio(value(token), value(background)),
    minimum,
  }));
}

onMounted(read);
watch(
  () => ui.theme,
  () => queueMicrotask(read),
);
</script>

<template>
  <ul class="grid gap-3 sm:grid-cols-2">
    <li
      v-for="row in rows"
      :key="row.token"
      class="flex min-w-0 items-center gap-3 rounded-control border-2 border-line bg-surface p-3"
    >
      <span
        class="flex size-14 shrink-0 items-center justify-center rounded-control border-2 border-line text-xl font-bold"
        :style="{ backgroundColor: row.backgroundColor, color: row.color }"
        aria-hidden="true"
      >
        Aa
      </span>
      <span class="flex min-w-0 flex-col">
        <span class="font-bold">{{ row.token }} / {{ row.background }}</span>
        <span class="text-muted">
          {{ t('designSystem.colors.ratio') }} {{ row.ratio.toFixed(1) }}:1 (≥ {{ row.minimum }}) :
          {{
            row.ratio >= row.minimum
              ? `✓ ${t('designSystem.colors.pass')}`
              : `✗ ${t('designSystem.colors.fail')}`
          }}
        </span>
      </span>
    </li>
  </ul>
</template>
