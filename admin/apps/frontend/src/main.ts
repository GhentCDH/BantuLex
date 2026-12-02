import './style.css';
import { createApp, defineAsyncComponent, defineComponent, h, markRaw, ref } from 'vue';
import { createRouter, createWebHistory, useRoute, type RouteRecordRaw } from 'vue-router';
import axios from 'axios';
import { CroutonPlugin, CroutonRouter } from '@ghentcdh/crouton-vue';
import { ModalService } from '@ghentcdh/crouton-vue';
import App from './App.vue';
import CoordinateList from './maps/CoordinateList.vue';
import CoordinateDetail from './maps/CoordinateDetail.vue';
import mapConfig from './maps/config.json';
import BulkImport from './bulk/BulkImport.vue';
import BulkEdit from './bulk/BulkEdit.vue';
import ReconstructionPage from './blr/ReconstructionPage.vue';
import TimestampValue from './timestamps/TimestampValue.vue';
import TimestampCell from './timestamps/TimestampCell.vue';
import { TIMESTAMP_FIELDS, fieldOf } from './timestamps/time';
import RelationLink from './relations/RelationLink.vue';
import RelatedTable from './relations/RelatedTable.vue';
import ReconstructionLinks from './relations/ReconstructionLinks.vue';
import { returnToOrigin } from './relations/links';
// Custom pages under /admin/crouton/<id>: Crouton has no extension point for them, so the
// sidebar entry is added to its layout response and the route wrapper renders the page.
// Relation links lead to another resource's record. Crouton reads ?id=&event= only when its resource view mounts,
// and its modals are global, so the view is keyed by resource and the open modals are closed on such navigation.
const PAGES: Record<string, { label: string; component: any }> = {
  'bulk-import': { label: 'Reflexes import', component: BulkImport },
  'bulk-edit': { label: 'Reflexes editor', component: BulkEdit },
  'reconstruction-form': { label: 'Reconstruction editor', component: ReconstructionPage },
};
// Order of the Lexical data group: each resource list next to its own pages; unlisted entries go last.
const LEXICAL_ORDER = ['reconstruction', 'reconstruction-form', 'reflex', 'bulk-import', 'bulk-edit'];
const lexicalRank = (id: string) => { const i = LEXICAL_ORDER.indexOf(id); return i < 0 ? LEXICAL_ORDER.length : i; };
const resourceRoute = CroutonRouter.flatMap((route): RouteRecordRaw[] => ('children' in route && route.children) || []).find(route => route.name === 'crouton/form')!;
const NativeResourceView = defineAsyncComponent(resourceRoute.component as () => Promise<any>);
// Crouton re-fetches every resource definition once its translations have loaded. A view mounted before that reload
// opens a ?id=&event= deep link on a definition that is then replaced, and the modal never appears; so the pages are
// rendered after the first translations response (the reload runs in the same tick). The timeout is a fallback.
const croutonReady = ref(false);
const markCroutonReady = () => setTimeout(() => { croutonReady.value = true; });
setTimeout(markCroutonReady, 5000);
const isTranslations = (url?: string) => /\/_app\/translations(\?|$)/.test(url ?? '');
resourceRoute.component = defineComponent({ setup() { const route = useRoute(); return () => !croutonReady.value ? null : PAGES[route.params.formId as string] ? h(PAGES[route.params.formId as string].component) : h('div', [h(NativeResourceView, { key: route.params.formId as string }), route.params.formId === mapConfig.resource ? h(CoordinateList) : null]); } }) as any;
const router = createRouter({ history: createWebHistory(import.meta.env.BASE_URL), routes: [{ path: '/', children: [...CroutonRouter] }] });
// getInstance() first: closeAll() fails before the first modal has created the service.
router.beforeEach((to, from) => { if (to.params.formId !== from.params.formId) { ModalService.getInstance(); ModalService.closeAll(); } });
// An edit opened from a detail view returns there after Save or Cancel.
returnToOrigin(router);
const api = axios.create({ baseURL: '/api' });
api.interceptors.response.use((response) => {
  if (isTranslations(response.config.url)) markCroutonReady();
  if (/\/_app\/layout(\?|$)/.test(response.config.url ?? '')) {
    const lexical = response.data?.sidebar?.find((item: any) => item.id === 'lexical');
    for (const [id, page] of Object.entries(PAGES)) if (lexical?.children && !lexical.children.some((c: any) => c.id === id)) lexical.children.push({ id, label: page.label });
    lexical?.children?.sort((x: any, y: any) => lexicalRank(x.id) - lexicalRank(y.id));
  }
  return response;
}, (error) => {
  if (isTranslations(error?.config?.url)) markCroutonReady();
  return Promise.reject(error);
});
// Read-only renderers for the detail view, selected by a computed column's fieldInput.options.format.
const readonlyFormats: Record<string, any> = { 'coordinate-map': CoordinateDetail, 'relation-link': RelationLink, 'related-table': RelatedTable, 'reconstruction-links': ReconstructionLinks };
const isTimestamp = (element: any) => TIMESTAMP_FIELDS.has(fieldOf(element) ?? '') ? 30 : -1;
const readonlyRenderers = [
  ...Object.entries(readonlyFormats).map(([format, renderer]) => ({ tester: (ui: any) => ui.options?.format === format ? 30 : -1, renderer: markRaw(renderer) })),
  // Stored UTC timestamps in the browser's time zone, in the detail view and in list tables.
  { tester: (ui: any) => ui.scope ? isTimestamp(ui) : -1, renderer: markRaw(TimestampValue) },
];
const cellRenderers = [{ tester: isTimestamp, renderer: markRaw(TimestampCell) }];
createApp(App).use(CroutonPlugin(api, { readonlyRenderers, cellRenderers })).use(router).mount('#app');
