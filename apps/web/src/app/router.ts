import { createRouter, createWebHistory } from 'vue-router';

export function createAppRouter(history = createWebHistory()) {
  return createRouter({
    history,
    routes: [
      { path: '/', name: 'home', component: () => import('@/features/home/HomeView.vue') },
      {
        path: '/:pathMatch(.*)*',
        name: 'not-found',
        component: () => import('@/features/home/NotFoundView.vue'),
      },
    ],
  });
}
