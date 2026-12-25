import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import type { RoleName } from '@/features/auth/auth-api';
import { onSessionExpired } from '@/shared/api/http';
import { useSessionStore } from '@/stores/session';

declare module 'vue-router' {
  interface RouteMeta {
    /** Page réservée aux personnes connectées. */
    requiresAuth?: boolean;
    /** Page réservée à ces rôles (en plus de la connexion). */
    roles?: RoleName[];
    /** Page de connexion ou d'inscription : inutile une fois connecté. */
    guestOnly?: boolean;
    /** Page accessible avec une session limitée (second facteur à terminer). */
    allowLimited?: boolean;
  }
}

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: () => import('@/features/home/HomeView.vue') },
  {
    path: '/inscription',
    name: 'signup',
    component: () => import('@/features/auth/SignupView.vue'),
    meta: { guestOnly: true },
  },
  {
    path: '/activer',
    name: 'activate',
    component: () => import('@/features/auth/ActivateView.vue'),
    meta: { guestOnly: true },
  },
  {
    path: '/connexion',
    name: 'login',
    component: () => import('@/features/auth/LoginView.vue'),
    meta: { guestOnly: true },
  },
  {
    path: '/connexion/sms',
    name: 'login-sms',
    component: () => import('@/features/auth/SmsLoginView.vue'),
    meta: { guestOnly: true },
  },
  {
    path: '/connexion/verification',
    name: 'totp-verify',
    component: () => import('@/features/auth/TotpVerifyView.vue'),
    meta: { guestOnly: true },
  },
  {
    path: '/securite/verification-en-deux-etapes',
    name: 'totp-enroll',
    component: () => import('@/features/auth/TotpEnrollView.vue'),
    meta: { requiresAuth: true, allowLimited: true },
  },
  {
    path: '/traitements',
    name: 'treatments',
    component: () => import('@/features/treatments/TreatmentsView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/traitements/nouveau',
    name: 'treatment-new',
    component: () => import('@/features/treatments/TreatmentWizardView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/traitements/:id/modifier',
    name: 'treatment-edit',
    component: () => import('@/features/treatments/TreatmentWizardView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/medicaments',
    name: 'medicines',
    component: () => import('@/features/intakes/PatientHome.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/sante',
    name: 'health',
    component: () => import('@/features/follow/HealthHubView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/mesures',
    name: 'measures',
    component: () => import('@/features/follow/MeasuresView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/mesures/ajouter/:kind',
    name: 'measure-add',
    component: () => import('@/features/follow/MeasureAddView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/mesures/valeurs-du-medecin',
    name: 'thresholds',
    component: () => import('@/features/follow/ThresholdsView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/mesures/:kind',
    name: 'measure-detail',
    component: () => import('@/features/follow/MeasureDetailView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/rendez-vous',
    name: 'appointments',
    component: () => import('@/features/follow/AppointmentsView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/rendez-vous/nouveau',
    name: 'appointment-new',
    component: () => import('@/features/follow/AppointmentFormView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/rendez-vous/:id',
    name: 'appointment-edit',
    component: () => import('@/features/follow/AppointmentFormView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/conseils',
    name: 'advice',
    component: () => import('@/features/follow/AdviceListView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT', 'CAREGIVER', 'HEALTH_EDITOR'] },
  },
  {
    path: '/conseils/:slug',
    name: 'advice-detail',
    component: () => import('@/features/follow/AdviceDetailView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT', 'CAREGIVER', 'HEALTH_EDITOR'] },
  },
  {
    path: '/editeur/conseils',
    name: 'advice-editor',
    component: () => import('@/features/follow/AdviceEditorView.vue'),
    meta: { requiresAuth: true, roles: ['HEALTH_EDITOR'] },
  },
  {
    path: '/rapports',
    name: 'reports',
    component: () => import('@/features/follow/ReportsView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/carte-urgence',
    name: 'emergency-card',
    component: () => import('@/features/follow/EmergencyCardView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    // Ouverte par un tiers qui a scanné la carte : aucun compte. Le jeton est dans le fragment (#…).
    path: '/urgence',
    name: 'emergency-public',
    component: () => import('@/features/follow/EmergencyPublicView.vue'),
  },
  {
    path: '/commandes',
    name: 'orders',
    component: () => import('@/features/orders/OrdersView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/commandes/nouvelle',
    name: 'order-new',
    component: () => import('@/features/orders/OrderNewView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/commandes/:id',
    name: 'order-detail',
    component: () => import('@/features/orders/OrderDetailView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/pharmacie/commandes',
    name: 'pharmacy-orders',
    component: () => import('@/features/pharmacy/PharmacyOrdersView.vue'),
    meta: { requiresAuth: true, roles: ['PHARMACIST'] },
  },
  {
    path: '/pharmacie/commandes/:id',
    name: 'pharmacy-order',
    component: () => import('@/features/pharmacy/PharmacyOrderDetailView.vue'),
    meta: { requiresAuth: true, roles: ['PHARMACIST'] },
  },
  {
    path: '/pharmacie/stock',
    name: 'pharmacy-stock',
    component: () => import('@/features/pharmacy/PharmacyStockView.vue'),
    meta: { requiresAuth: true, roles: ['PHARMACIST'] },
  },
  {
    path: '/pharmacie/reglages',
    name: 'pharmacy-settings',
    component: () => import('@/features/pharmacy/PharmacySettingsView.vue'),
    meta: { requiresAuth: true, roles: ['PHARMACIST'] },
  },
  {
    path: '/admin/pharmacies',
    name: 'admin-pharmacies',
    component: () => import('@/features/pharmacy/AdminPharmaciesView.vue'),
    meta: { requiresAuth: true, roles: ['ADMIN'] },
  },
  {
    path: '/aide',
    name: 'help',
    component: () => import('@/features/care/HelpView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/proches',
    name: 'family',
    component: () => import('@/features/care/FamilyView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/suivi/:patientId',
    name: 'follow',
    component: () => import('@/features/care/PatientFollowView.vue'),
    meta: { requiresAuth: true, roles: ['CAREGIVER'] },
  },
  {
    path: '/invitations',
    name: 'caregiver-invitations',
    component: () => import('@/features/care/CaregiverInvitesView.vue'),
    meta: { requiresAuth: true, roles: ['CAREGIVER'] },
  },
  {
    // Arrivée par QR code : le jeton est dans le fragment (#…), jamais dans le chemin ni la requête.
    path: '/invitation',
    name: 'invitation',
    component: () => import('@/features/care/CaregiverInvitesView.vue'),
    meta: { requiresAuth: true, roles: ['CAREGIVER'] },
  },
  {
    path: '/agenda',
    name: 'agenda',
    component: () => import('@/features/intakes/AgendaView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/rappels',
    name: 'reminder-settings',
    component: () => import('@/features/treatments/ReminderSettingsView.vue'),
    meta: { requiresAuth: true, roles: ['PATIENT'] },
  },
  {
    path: '/compte',
    name: 'account',
    component: () => import('@/features/auth/AccountView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/proches/ajouter',
    name: 'assisted-start',
    component: () => import('@/features/auth/AssistedStartView.vue'),
    meta: { requiresAuth: true, roles: ['CAREGIVER'] },
  },
];

// Page interne de validation : n'existe que pendant le développement (absente du build de production).
if (import.meta.env.DEV) {
  routes.push({
    path: '/design-system',
    name: 'design-system',
    component: () => import('@/features/design-system/DesignSystemView.vue'),
  });
  routes.push({
    path: '/maquettes/accueil',
    name: 'mockup-home',
    component: () => import('@/features/mockups/MockupHomeView.vue'),
  });
}

routes.push({
  path: '/:pathMatch(.*)*',
  name: 'not-found',
  component: () => import('@/features/home/NotFoundView.vue'),
});

export function createAppRouter(history = createWebHistory()) {
  const router = createRouter({ history, routes });

  // Refus par défaut côté interface aussi ; le serveur reste l'autorité (rôle ET droit sur la ressource).
  router.beforeEach(async (to) => {
    const session = useSessionStore();
    if (session.status === 'unknown') await session.load();

    if (to.meta.requiresAuth && !session.isAuthenticated) {
      return { name: 'login', query: { redirect: to.fullPath } };
    }
    if (session.isAuthenticated && session.mfaPending && !to.meta.allowLimited) {
      return { name: 'totp-enroll' };
    }
    if (to.meta.guestOnly && session.isAuthenticated) return { name: 'home' };
    if (to.meta.roles && !to.meta.roles.some((role) => session.hasRole(role))) {
      return { name: 'home' };
    }
    return true;
  });

  onSessionExpired(() => {
    const session = useSessionStore();
    if (!session.isAuthenticated) return;
    session.setAnonymous();
    void router.replace({ name: 'login', query: { redirect: router.currentRoute.value.fullPath } });
  });

  return router;
}
