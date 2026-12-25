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
  | 'heart'
  | 'chart'
  | 'file'
  | 'card'
  | 'book'
  | 'plus'
  | 'trash'
  | 'download'
  | 'speaker'
  | 'settings';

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
  chart: 'M4 4v16h16M8 15l3-4 3 2 5-6',
  file: 'M7 3h7l5 5v12a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1zM14 3v5h5M9 13h6M9 17h6',
  card: 'M4 6h16a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V7a1 1 0 011-1zM7 11h4M7 14.5h6M16 10.5a1.5 1.5 0 110 .01',
  book: 'M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3V4zM5 17a3 3 0 013-3h11',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  speaker: 'M4 9.5h4l5-4v13l-5-4H4v-5zM16.5 9a4 4 0 010 6M19 6.5a7.5 7.5 0 010 11',
  settings:
    'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 3h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2L10 21h4l.5-2.6a7 7 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',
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
