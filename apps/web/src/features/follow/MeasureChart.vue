<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { Measure, MeasureKind, Threshold } from './follow-api';

/**
 * Courbe SVG simple. Elle n'est qu'une aide : le résumé en texte (fourni par la page) dit la même chose.
 * La tension trace deux courbes : trait plein (haute) et pointillé (basse), jamais la couleur seule.
 */
const props = defineProps<{
  kind: MeasureKind;
  points: Measure[];
  thresholds: Threshold[];
  label: string;
}>();
const { t } = useI18n();

const W = 320;
const H = 160;
const PAD = { left: 8, right: 8, top: 12, bottom: 12 };

const times = computed(() => props.points.map((p) => new Date(p.measuredAt).getTime()));

interface Line {
  id: string;
  dashed: boolean;
  d: string;
  dots: Array<{ x: number; y: number; out: boolean }>;
}

const model = computed(() => {
  const series: Array<{ id: string; dashed: boolean; values: Array<number | null> }> = [
    { id: 'main', dashed: false, values: props.points.map((p) => p.value1) },
  ];
  if (props.kind === 'BLOOD_PRESSURE') {
    series.push({ id: 'second', dashed: true, values: props.points.map((p) => p.value2) });
  }
  const bounds = props.thresholds
    .flatMap((th) => [th.min1, th.max1])
    .filter((v): v is number => v !== null);
  const all = [...series.flatMap((s) => s.values), ...bounds].filter(
    (v): v is number => v !== null,
  );
  if (all.length === 0) return { lines: [] as Line[], guides: [] as number[] };
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const t0 = Math.min(...times.value);
  const t1 = Math.max(...times.value);
  const tSpan = t1 - t0 || 1;
  const x = (time: number) =>
    times.value.length === 1
      ? W / 2
      : PAD.left + ((time - t0) / tSpan) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - (v - min) / span) * (H - PAD.top - PAD.bottom);
  const lines: Line[] = series.map((s) => {
    const dots = s.values.flatMap((v, i) =>
      v === null
        ? []
        : [{ x: x(times.value[i]!), y: y(v), out: props.points[i]!.outOfRange !== null }],
    );
    return {
      id: s.id,
      dashed: s.dashed,
      dots,
      d: dots
        .map((dot, i) => `${i === 0 ? 'M' : 'L'}${dot.x.toFixed(1)} ${dot.y.toFixed(1)}`)
        .join(' '),
    };
  });
  return { lines, guides: bounds.map(y) };
});
</script>

<template>
  <figure class="rounded-card border-2 border-line bg-surface p-3">
    <svg
      :viewBox="`0 0 ${W} ${H}`"
      role="img"
      :aria-label="label"
      class="h-auto w-full text-primary"
      data-testid="measure-chart"
    >
      <line
        v-for="(g, i) in model.guides"
        :key="`g${i}`"
        :x1="PAD.left"
        :x2="W - PAD.right"
        :y1="g"
        :y2="g"
        stroke="currentColor"
        stroke-width="1"
        stroke-dasharray="2 4"
        opacity="0.6"
      />
      <g v-for="line in model.lines" :key="line.id">
        <path
          :d="line.d"
          fill="none"
          stroke="currentColor"
          stroke-width="2.5"
          :stroke-dasharray="line.dashed ? '6 4' : undefined"
        />
        <template v-for="(dot, i) in line.dots" :key="i">
          <rect
            v-if="dot.out"
            :x="dot.x - 5"
            :y="dot.y - 5"
            width="10"
            height="10"
            fill="currentColor"
          />
          <circle v-else :cx="dot.x" :cy="dot.y" r="3.5" fill="currentColor" />
        </template>
      </g>
    </svg>
    <figcaption class="mt-2 text-muted">
      <template v-if="kind === 'BLOOD_PRESSURE'">{{
        t('follow.measures.detail.legendBp')
      }}</template>
      <template v-if="thresholds.length > 0">
        {{ t('follow.measures.detail.legendGuides') }}</template
      >
      {{ t('follow.measures.detail.legendOut') }}
    </figcaption>
  </figure>
</template>
