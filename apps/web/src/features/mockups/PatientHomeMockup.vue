<script setup lang="ts">
import { computed, ref } from 'vue';
import AppIcon from '@/shared/ui/AppIcon.vue';
import NavBar, { type NavEntry } from '@/shared/ui/NavBar.vue';

/**
 * MAQUETTE (développement uniquement) : accueil patient, deux directions visuelles.
 * Textes et données fictifs, en dur volontairement ; ils passeront par vue-i18n si une direction est retenue.
 */
const props = defineProps<{ variant: 'soleil' | 'jardin' }>();

const taken = ref(false);
const isSoleil = computed(() => props.variant === 'soleil');

const nav: [NavEntry, NavEntry, NavEntry, NavEntry] = [
  { to: '/maquettes/accueil', label: 'Accueil', icon: 'home' },
  { to: '/maquettes/accueil?m=1', label: 'Traitement', icon: 'pill' },
  { to: '/maquettes/accueil?m=2', label: 'Agenda', icon: 'calendar' },
  { to: '/maquettes/accueil?m=3', label: 'Compte', icon: 'user' },
];

interface Slot {
  time: string;
  name: string;
  detail: string;
  state: 'done' | 'next' | 'later';
}
const slots = computed<Slot[]>(() => [
  { time: '8 h 00', name: 'Médicament A', detail: '1 comprimé · avant le repas', state: 'done' },
  {
    time: '12 h 30',
    name: 'Médicament B',
    detail: '1 comprimé · pendant le repas',
    state: taken.value ? 'done' : 'next',
  },
  {
    time: '19 h 30',
    name: 'Médicament B',
    detail: '1 comprimé · pendant le repas',
    state: 'later',
  },
  { time: '21 h 00', name: 'Médicament C', detail: '2 gélules · après le repas', state: 'later' },
]);
const doneCount = computed(() => slots.value.filter((slot) => slot.state === 'done').length);
</script>

<template>
  <div class="flex min-h-full flex-col bg-paper text-ink">
    <!-- ───────── Direction A : « Soleil » — chaleureuse, une grande carte centrale ───────── -->
    <template v-if="isSoleil">
      <header
        class="relative overflow-hidden px-5 pt-6 pb-16"
        style="background: color-mix(in srgb, var(--c-accent) 16%, var(--c-paper))"
      >
        <p class="text-lg font-bold text-primary">Salissa</p>
        <h1 class="mt-3 text-4xl leading-tight font-bold">Bonjour Awa</h1>
        <p class="mt-1 text-xl">Mardi 24 décembre</p>
        <svg
          class="pointer-events-none absolute -right-4 -bottom-2 h-36 w-56"
          viewBox="0 0 224 144"
          aria-hidden="true"
        >
          <circle cx="160" cy="48" r="30" fill="var(--c-accent)" opacity="0.9" />
          <path
            d="M0 144 C40 84 96 84 140 120 C170 96 200 100 224 120 V144 Z"
            fill="var(--c-primary)"
            opacity="0.85"
          />
          <path d="M0 144 C30 116 70 112 104 132 V144 Z" fill="var(--c-primary)" />
        </svg>
      </header>

      <main class="-mt-10 flex flex-1 flex-col gap-5 px-4 pb-6">
        <section
          v-if="!taken"
          class="relative z-10 rounded-[1.75rem] border-2 border-primary bg-surface p-5 shadow-md"
          aria-labelledby="now"
        >
          <p id="now" class="text-lg font-bold text-accent">C’est l’heure · 12 h 30</p>
          <div class="mt-3 flex items-center gap-4">
            <span
              class="flex size-16 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"
            >
              <AppIcon name="pill" />
            </span>
            <div>
              <h2 class="text-3xl font-bold">Médicament B</h2>
              <p class="text-xl">1 comprimé · pendant le repas</p>
            </div>
          </div>
          <button
            type="button"
            class="mt-5 flex min-h-20 w-full items-center justify-center gap-3 rounded-[1.25rem] bg-primary px-6 text-2xl font-bold text-on-primary"
            @click="taken = true"
          >
            <AppIcon name="check" /> J’ai pris mon médicament
          </button>
          <button
            type="button"
            class="mt-3 min-h-12 w-full text-lg font-bold text-primary underline"
          >
            Pas maintenant
          </button>
        </section>

        <section
          v-else
          class="relative z-10 rounded-[1.75rem] border-2 border-success bg-success-bg p-5"
          aria-live="polite"
        >
          <p class="flex items-center gap-3 text-2xl font-bold text-success">
            <AppIcon name="check" /> C’est noté. Merci Awa.
          </p>
          <p class="mt-2 text-lg">Prise de 12 h 30 enregistrée. Une erreur ?</p>
          <button
            type="button"
            class="mt-3 min-h-12 rounded-control border-2 border-primary bg-surface px-5 text-lg font-bold text-primary"
            @click="taken = false"
          >
            Annuler (encore 10 minutes)
          </button>
        </section>

        <section aria-labelledby="later">
          <h2 id="later" class="mb-3 text-xl font-bold">Plus tard aujourd’hui</h2>
          <ul class="flex flex-col gap-3">
            <li
              v-for="slot in slots.filter(
                (s) => s.state !== 'next' && !(s.state === 'done' && s.time === '8 h 00'),
              )"
              :key="slot.time"
              class="flex items-center gap-4 rounded-card border-2 border-line bg-surface p-4"
            >
              <span class="w-20 shrink-0 text-xl font-bold">{{ slot.time }}</span>
              <span class="min-w-0 flex-1">
                <span class="block text-lg font-bold">{{ slot.name }}</span>
                <span class="block text-muted">{{ slot.detail }}</span>
              </span>
              <span
                v-if="slot.state === 'done'"
                class="flex items-center gap-1 font-bold text-success"
              >
                <AppIcon name="check" /> Pris
              </span>
            </li>
          </ul>
        </section>
      </main>
    </template>

    <!-- ───────── Direction B : « Jardin » — calme, la journée en un coup d'œil ───────── -->
    <template v-else>
      <header class="px-5 pt-6 pb-6" style="background: var(--c-info-bg)">
        <p class="text-lg font-bold text-primary">Salissa</p>
        <h1 class="mt-3 text-3xl leading-tight font-bold">Bonjour Awa</h1>
        <p class="text-lg">Mardi 24 décembre</p>

        <div class="mt-5 rounded-card bg-surface p-4">
          <p class="text-xl font-bold">
            {{ doneCount }} {{ doneCount > 1 ? 'prises' : 'prise' }} sur
            {{ slots.length }} aujourd’hui
          </p>
          <ul class="mt-3 flex gap-2" aria-hidden="true">
            <li
              v-for="slot in slots"
              :key="slot.time"
              class="h-4 flex-1 rounded-full border-2 border-primary"
              :class="slot.state === 'done' ? 'bg-primary' : 'bg-surface'"
            />
          </ul>
          <p class="mt-2 text-muted">Vous êtes sur la bonne voie.</p>
        </div>
      </header>

      <main class="flex flex-1 flex-col gap-5 px-4 py-5">
        <h2 class="text-xl font-bold">Que dois-je prendre maintenant ?</h2>

        <section
          v-if="!taken"
          class="flex flex-col gap-4 rounded-card border-l-8 border-accent bg-surface p-5 shadow-sm"
          aria-labelledby="now-b"
        >
          <div>
            <p id="now-b" class="text-lg font-bold text-accent">12 h 30 · maintenant</p>
            <p class="text-3xl font-bold">Médicament B</p>
            <p class="text-xl">1 comprimé · pendant le repas</p>
          </div>
          <button
            type="button"
            class="flex min-h-16 w-full items-center justify-center gap-3 rounded-control bg-primary px-6 text-xl font-bold text-on-primary"
            @click="taken = true"
          >
            <AppIcon name="check" /> J’ai pris mon médicament
          </button>
        </section>
        <section v-else class="rounded-card bg-success-bg p-5" aria-live="polite">
          <p class="flex items-center gap-3 text-2xl font-bold text-success">
            <AppIcon name="check" /> C’est noté
          </p>
          <button
            type="button"
            class="mt-3 min-h-12 text-lg font-bold text-primary underline"
            @click="taken = false"
          >
            Annuler cette prise
          </button>
        </section>

        <section aria-labelledby="day">
          <h2 id="day" class="mb-3 text-xl font-bold">Ma journée</h2>
          <ol class="relative flex flex-col gap-0 border-l-4 border-line pl-6">
            <li v-for="slot in slots" :key="slot.time" class="relative pb-5 last:pb-0">
              <span
                class="absolute top-1 -left-[2.15rem] flex size-8 items-center justify-center rounded-full border-4 border-paper"
                :class="
                  slot.state === 'done'
                    ? 'bg-primary text-on-primary'
                    : slot.state === 'next'
                      ? 'bg-accent text-paper'
                      : 'bg-line text-paper'
                "
              >
                <AppIcon v-if="slot.state === 'done'" name="check" />
              </span>
              <p class="text-lg font-bold">
                {{ slot.time }} · {{ slot.name }}
                <span v-if="slot.state === 'done'" class="text-success"> — pris</span>
                <span v-else-if="slot.state === 'next'" class="text-accent"> — maintenant</span>
              </p>
              <p class="text-muted">{{ slot.detail }}</p>
            </li>
          </ol>
        </section>
      </main>
    </template>

    <!-- Aide : présente sur tous les écrans du patient, au-dessus de la navigation -->
    <div class="px-4 pb-3">
      <button
        type="button"
        class="flex min-h-14 w-full items-center justify-center gap-3 rounded-control border-2 border-accent bg-surface px-5 text-xl font-bold text-accent"
      >
        <AppIcon name="help" /> J’ai besoin d’aide
      </button>
    </div>
    <div class="sticky bottom-0">
      <NavBar :entries="nav" label="Navigation du patient" orientation="bottom" />
    </div>
  </div>
</template>
