<script setup lang="ts">
/** Icônes décoratives : toujours accompagnées d'un texte, donc masquées aux lecteurs d'écran. */
export type IconName =
  | 'check'
  | 'alert'
  | 'info'
  | 'offline'
  | 'pill'
  | 'phone'
  | 'help'
  | 'home'
  | 'calendar'
  | 'user'
  | 'arrow'
  | 'inbox'
  | 'spinner'
  | 'heart';

defineProps<{ name: IconName }>();

const paths: Record<IconName, string> = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  alert: 'M12 4l9 16H3L12 4zM12 10v4.5M12 17.5v.01',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v6M12 7.5v.01',
  offline: 'M3 3l18 18M8.5 8.8A9 9 0 0121 12M5 12.5a9 9 0 013-2.5M9 16.5a5 5 0 016 0M12 20v.01',
  pill: 'M10.5 20.5a4.95 4.95 0 01-7-7l10-10a4.95 4.95 0 017 7l-10 10zM8.5 8.5l7 7',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z',
  help: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.5M12 17v.01',
  home: 'M4 11l8-7 8 7v9a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1v-9z',
  calendar:
    'M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1zM4 10h16M8 3v4M16 3v4',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20a7.5 7.5 0 0115 0',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  inbox: 'M4 13l2-8h12l2 8M4 13v6h16v-6M4 13h5a3 3 0 006 0h5',
  spinner: 'M12 3a9 9 0 109 9',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z',
};
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    width="1.5em"
    height="1.5em"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
    class="shrink-0"
    :class="{ 'animate-spin': name === 'spinner' }"
  >
    <path :d="paths[name]" />
  </svg>
</template>
