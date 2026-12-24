<script setup lang="ts">
import { RouterLink, useRoute, useRouter } from 'vue-router';
import AppIcon, { type IconName } from './AppIcon.vue';

export interface NavEntry {
  to: string;
  label: string;
  icon: IconName;
}

/** Barre du bas (mobile, 4 entrées maximum, libellés visibles) ou latérale (ordinateur). */
defineProps<{
  /** 4 entrées au plus : le type l'impose. */
  entries: [NavEntry, NavEntry?, NavEntry?, NavEntry?];
  label: string;
  orientation: 'bottom' | 'side';
}>();

const route = useRoute();
const router = useRouter();

// Actif = URL complète identique (requête et ancre comprises), pas seulement le même chemin.
function isCurrent(to: string): boolean {
  return router.resolve(to).fullPath === route.fullPath;
}
</script>

<template>
  <nav
    :aria-label="label"
    class="@container bg-surface"
    :class="
      orientation === 'bottom'
        ? 'border-t-2 border-line'
        : 'flex h-full w-64 flex-col border-r-2 border-line p-3'
    "
  >
    <ul
      :class="
        orientation === 'bottom'
          ? 'grid grid-cols-2 @min-[17.5rem]:grid-cols-4'
          : 'flex flex-col gap-2'
      "
    >
      <template v-for="entry in entries" :key="entry?.to">
        <li v-if="entry" class="min-w-0">
          <RouterLink v-slot="{ href, navigate }" :to="entry.to" custom>
            <a
              :href="href"
              :aria-current="isCurrent(entry.to) ? 'page' : undefined"
              class="flex min-h-16 items-center font-bold text-primary aria-[current=page]:bg-primary aria-[current=page]:text-on-primary"
              :class="
                orientation === 'bottom'
                  ? 'flex-col justify-center gap-1 px-1 py-2 text-center text-base'
                  : 'gap-3 rounded-control px-4 text-lg'
              "
              @click="navigate"
            >
              <AppIcon :name="entry.icon" />
              <span>{{ entry.label }}</span>
            </a>
          </RouterLink>
        </li>
      </template>
    </ul>
  </nav>
</template>
