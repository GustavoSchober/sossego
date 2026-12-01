import { createRouter, createWebHashHistory } from 'vue-router'

/**
 * Rotas espelhando as abas do original: foco, bloqueios, proteções e ajustes.
 */
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/focus' },
    { path: '/focus', name: 'focus', component: () => import('./views/FocusView.vue'), meta: { title: 'Foco' } },
    { path: '/blocks', name: 'blocks', component: () => import('./views/BlocksView.vue'), meta: { title: 'Bloqueios' } },
    { path: '/blocks/:id', name: 'block-edit', component: () => import('./views/BlockEditView.vue'), meta: { title: 'Editar bloqueio' } },
    { path: '/protection', name: 'protection', component: () => import('./views/ProtectionView.vue'), meta: { title: 'Proteções' } },
    { path: '/stats', name: 'stats', component: () => import('./views/StatsView.vue'), meta: { title: 'Estatísticas' } },
    { path: '/settings', name: 'settings', component: () => import('./views/SettingsView.vue'), meta: { title: 'Ajustes' } }
  ]
})
