<script setup lang="ts">
import {
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogRoot,
  AlertDialogTitle,
} from 'reka-ui';

/** Confirmation explicite d'une action importante. Aucune fermeture automatique, aucun délai. */
defineProps<{
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
}>();

const open = defineModel<boolean>('open', { default: false });
const emit = defineEmits<{ confirm: [] }>();
</script>

<template>
  <AlertDialogRoot v-model:open="open">
    <AlertDialogPortal>
      <AlertDialogOverlay class="fixed inset-0 z-40 bg-ink/60" />
      <AlertDialogContent
        class="fixed top-1/2 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-card border-2 border-line bg-surface p-6"
      >
        <AlertDialogTitle class="text-2xl font-bold">{{ title }}</AlertDialogTitle>
        <AlertDialogDescription class="text-lg">{{ description }}</AlertDialogDescription>
        <div class="flex flex-col gap-3">
          <AlertDialogAction
            class="min-h-16 rounded-control border-2 px-6 text-xl font-bold"
            :class="
              danger
                ? 'border-danger bg-danger text-paper'
                : 'border-primary bg-primary text-on-primary'
            "
            @click="emit('confirm')"
          >
            {{ confirmLabel }}
          </AlertDialogAction>
          <AlertDialogCancel
            class="min-h-16 rounded-control border-2 border-primary bg-surface px-6 text-xl font-bold text-primary"
          >
            {{ cancelLabel }}
          </AlertDialogCancel>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>
