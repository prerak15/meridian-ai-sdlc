import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import type { Permission } from '@/auth/permissions'

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    /** Route is reachable without signing in. */
    public?: boolean
    /** Permission required to open the route (see src/auth/permissions.ts). */
    permission?: Permission
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { public: true, title: 'Sign in' },
  },
  {
    path: '/',
    component: () => import('@/layouts/AppLayout.vue'),
    children: [
      {
        path: '',
        name: 'dashboard',
        component: () => import('@/views/DashboardView.vue'),
        meta: { title: 'Dashboard' },
      },
      {
        path: 'customers',
        name: 'customers',
        component: () => import('@/views/customers/CustomerListView.vue'),
        meta: { title: 'Customers' },
      },
      {
        path: 'customers/:id',
        name: 'customer-detail',
        component: () => import('@/views/customers/CustomerDetailView.vue'),
        props: true,
        meta: { title: 'Customer' },
      },
      {
        path: 'policies',
        name: 'policies',
        component: () => import('@/views/policies/PolicyListView.vue'),
        meta: { title: 'Policies' },
      },
      {
        path: 'policies/new',
        name: 'quote-new',
        component: () => import('@/views/policies/QuoteWizardView.vue'),
        meta: { title: 'New quote', permission: 'quotePolicies' },
      },
      {
        path: 'policies/:id',
        name: 'policy-detail',
        component: () => import('@/views/policies/PolicyDetailView.vue'),
        props: true,
        meta: { title: 'Policy' },
      },
      {
        path: 'claims',
        name: 'claims',
        component: () => import('@/views/claims/ClaimListView.vue'),
        meta: { title: 'Claims' },
      },
      {
        path: 'claims/new',
        name: 'claim-new',
        component: () => import('@/views/claims/ClaimFnolView.vue'),
        meta: { title: 'Report a claim', permission: 'reportClaims' },
      },
      {
        path: 'claims/:id',
        name: 'claim-detail',
        component: () => import('@/views/claims/ClaimDetailView.vue'),
        props: true,
        meta: { title: 'Claim' },
      },
      {
        path: 'admin/audit',
        name: 'audit',
        component: () => import('@/views/admin/AuditLogView.vue'),
        meta: { title: 'Audit log', permission: 'administer' },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { public: true, title: 'Not found' },
  },
]

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})

router.beforeEach((to) => {
  const auth = useAuthStore()
  if (!to.meta.public && !auth.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  if (to.name === 'login' && auth.isAuthenticated) {
    return { name: 'dashboard' }
  }
  if (to.meta.permission && !auth.can(to.meta.permission)) {
    return { name: 'dashboard' }
  }
  return true
})

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · Meridian` : 'Meridian Policy & Claims'
})
