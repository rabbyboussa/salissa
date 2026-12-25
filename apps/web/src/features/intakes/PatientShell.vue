<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import { useSimpleMode } from '@/features/follow/use-simple-mode';
import AppIcon from '@/shared/ui/AppIcon.vue';
import AppShell from '@/shared/ui/AppShell.vue';
import type { NavEntry } from '@/shared/ui/NavBar.vue';

/** Cadre commun des écrans du patient : 4 entrées (3 en mode simplifié), barre du bas sur mobile, menu latéral sur ordinateur. */
const { t } = useI18n();
const { simple } = useSimpleMode();
const entries = computed<[NavEntry, NavEntry?, NavEntry?, NavEntry?]>(() =>
  simple.value
    ? [
        { to: '/', label: t('nav.home'), icon: 'home' },
        { to: '/medicaments', label: t('follow.simple.medicines'), icon: 'pill' },
        { to: '/compte', label: t('nav.profile'), icon: 'user' },
      ]
    : [
        { to: '/', label: t('nav.home'), icon: 'home' },
        { to: '/traitements', label: t('nav.treatments'), icon: 'pill' },
        { to: '/sante', label: t('nav.health'), icon: 'heart' },
        { to: '/compte', label: t('nav.profile'), icon: 'user' },
      ],
);
</script>

<template>
  <AppShell :entries="entries" :nav-label="t('nav.label')">
    <!-- Visible sur tous les écrans du patient : une personne en difficulté ne doit jamais chercher l'aide. -->
    <div class="sticky top-0 z-20 border-b-2 border-line bg-surface px-4 py-2">
      <RouterLink
        :to="{ name: 'help' }"
        class="mx-auto flex min-h-12 max-w-xl items-center justify-center gap-3 rounded-control border-2 border-danger bg-danger-bg px-4 text-lg font-bold text-danger"
        data-testid="help-bar"
      >
        <AppIcon name="help" /> {{ t('family.help.bar') }}
      </RouterLink>
    </div>
    <slot />
  </AppShell>
</template>
