<script setup lang="ts">
import { computed } from 'vue';
import AppIcon, { type IconName } from './AppIcon.vue';

const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
    /** `large` : action principale du patient (≥ 64 px de haut). */
    size?: 'normal' | 'large';
    type?: 'button' | 'submit' | 'reset';
    icon?: IconName;
    loading?: boolean;
    /** Texte annoncé et affiché pendant le chargement. */
    loadingLabel?: string;
    disabled?: boolean;
    block?: boolean;
  }>(),
  { variant: 'primary', size: 'normal', type: 'button', loadingLabel: 'Veuillez patienter…' },
);

const emit = defineEmits<{ click: [event: MouseEvent] }>();

const inactive = computed(() => props.disabled || props.loading);

const classes = computed(() => [
  'inline-flex max-w-full items-center justify-center gap-3 rounded-control border-2 px-6 text-center font-bold',
  'transition-colors select-none',
  props.size === 'large' ? 'min-h-16 text-xl' : 'min-h-12 text-lg',
  props.block ? 'w-full' : '',
  inactive.value ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
  {
    primary: 'border-primary bg-primary text-on-primary',
    secondary: 'border-primary bg-surface text-primary',
    danger: 'border-danger bg-danger text-paper',
    ghost: 'border-transparent bg-transparent text-primary underline',
  }[props.variant],
]);

function onClick(event: MouseEvent): void {
  // aria-disabled garde le focus sur le bouton (utile aux lecteurs d'écran) ; on bloque l'action.
  if (inactive.value) {
    event.preventDefault();
    return;
  }
  emit('click', event);
}
</script>

<template>
  <button
    :type="type"
    :class="classes"
    :aria-disabled="inactive || undefined"
    :aria-busy="loading || undefined"
    @click="onClick"
  >
    <AppIcon v-if="loading" name="spinner" />
    <AppIcon v-else-if="icon" :name="icon" />
    <span class="min-w-0">{{ loading ? loadingLabel : '' }}<slot v-if="!loading" /></span>
  </button>
</template>
