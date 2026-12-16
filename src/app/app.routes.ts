import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./home/home.component').then(m => m.HomeComponent),
    title: 'Repuestos en Trelew y Chubut | Cotización online | Hoy Repuestos',
  },
  {
    path: 'cotizacion',
    loadComponent: () => import('./flujo/flujo.component').then(m => m.FlujoComponent),
    title: 'Hoy Repuestos · Cotización',
  },
  {
    path: 'camino-comprador',
    loadComponent: () => import('./camino-comprador/camino-comprador.component').then(m => m.CaminoCompradorComponent),
    title: 'Hoy Repuestos · Confirmá tu vehículo',
  },
  {
    path: 'que-necesitas',
    loadComponent: () => import('./necesidad/que-necesitas.component').then(m => m.QueNecesitasComponent),
    title: 'Hoy Repuestos · ¿Qué necesitás?',
  },
  {
    path: 'identificacion-necesidad',
    loadComponent: () => import('./necesidad/identificacion-necesidad.component').then(m => m.IdentificacionNecesidadComponent),
    title: 'Hoy Repuestos · Identificación de la necesidad',
  },
  {
    path: 'repuestos-sugeridos',
    loadComponent: () => import('./necesidad/repuestos-sugeridos.component').then(m => m.RepuestosSugeridosComponent),
    title: 'Hoy Repuestos · Sé qué repuesto necesito',
  },
  {
    path: 'mi-lista',
    loadComponent: () => import('./necesidad/mi-lista.component').then(m => m.MiListaComponent),
    title: 'Hoy Repuestos · Tu lista de repuestos',
  },
  {
    path: 'buscar',
    loadComponent: () => import('./buscar/buscar.component').then(m => m.BuscarComponent),
    title: 'Hoy Repuestos · Resultados de búsqueda',
  },
  {
    path: 'mostrador',
    loadComponent: () => import('./panel/panel-repuestero.component').then(m => m.PanelRepuesteroComponent),
    title: 'Hoy Repuestos · Panel Repuestero',
  },
  {
    path: 'mostrador/camara',
    loadComponent: () => import('./panel/vendedor/camara-movil.component').then(m => m.CamaraMovilComponent),
    title: 'Hoy Repuestos · Modo Cámara Depósito',
  },
  {
    path: 'inicio-vendedor',
    loadComponent: () => import('./home-vendedor/home-vendedor.component').then(m => m.HomeVendedorComponent),
    title: 'Hoy Repuestos · Inicio del Repuestero',
  },
  {
    path: 'cliente',
    loadComponent: () => import('./panel/panel-comprador.component').then(m => m.PanelCompradorComponent),
    title: 'Hoy Repuestos · Panel Cliente',
  },
  {
    path: 'taller',
    loadComponent: () => import('./taller/panel-taller.component').then(m => m.PanelTallerComponent),
    title: 'Hoy Repuestos · Panel de Taller',
  },
  {
    path: 'registro',
    loadComponent: () => import('./registro/registro.component').then(m => m.RegistroComponent),
    title: 'Hoy Repuestos · Crear Cuenta',
  },
  {
    path: 'admin',
    loadComponent: () => import('./admin/panel-admin.component').then(m => m.PanelAdminComponent),
    title: 'Hoy Repuestos · Panel Administración',
  },
  {
    path: 'repartidor',
    loadComponent: () => import('./repartidor/panel-repartidor.component').then(m => m.PanelRepartidorComponent),
    title: 'Hoy Repuestos · Panel Repartidor',
  },
  { path: '**', redirectTo: '' },
];
