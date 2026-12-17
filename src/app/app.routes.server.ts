import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * Rutas públicas que se prerenderizan (SSG) en la build.
 *
 * El rastreador (Bing, Google, DuckDuckGo) recibe HTML con contenido real
 * (H1, texto, links) en vez del `<app-root>` vacío de la SPA. Esto es lo
 * que hace posible la indexación.
 *
 * Los paneles privados (sesión + sessionStorage) quedan `Client`: no
 * aportan SEO y sólo agregan riesgo de romper el prerender.
 */
const RUTAS_PRERENDER = [
  '', // home
  'cotizacion',
  'camino-comprador',
  'que-necesitas',
  'identificacion-necesidad',
  'repuestos-sugeridos',
  'mi-lista',
  'buscar',
  'registro',
];

export const serverRoutes: ServerRoute[] = [
  ...RUTAS_PRERENDER.map(
    (path): ServerRoute => ({
      path,
      renderMode: RenderMode.Prerender,
    }),
  ),
  // Paneles y rutas privadas: SPA normal en el navegador.
  { path: '**', renderMode: RenderMode.Client },
];
