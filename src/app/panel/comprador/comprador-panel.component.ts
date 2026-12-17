import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { catchError, forkJoin, from, map, mergeMap, of, retry, timeout } from 'rxjs';
import * as L from 'leaflet';
import {
  AclaracionBackend,
  ArancelBackend,
  AutorizacionMecanicoBackend,
  CorteBackend,
  CotizacionBackend,
  DemoApiService,
  EventoOrdenBackend,
  MecanicoBackend,
  NotificacionBackend,
  PedidoBackend,
  SolicitudBackend,
  TramoEnvioBackend,
  VehiculoBackend,
  usuarioSesion,
} from '../../../application/services/demo-api.service';
import { SupabaseService } from '../../../application/services/supabase.service';
import {
  PERIODOS_SERVICE,
  PerfilPreventivoService,
  RANGOS_KM,
  SISTEMAS_MANTENIMIENTO,
  SistemaEstado,
  SistemaMantenimiento,
  USOS,
} from '../../perfil-preventivo.service';
import { setRolSesion } from '../../sesion';
import { SonidoService } from '../../core/sonido.service';
import { BotonSonidoComponent } from '../../shared/boton-sonido.component';

type TabComprador = 'cotizaciones' | 'pedidos' | 'transferencias' | 'garage' | 'permisos';
type QuoteSubView = 'requests' | 'accepted';
type SolicitudConOfertas = SolicitudBackend & {
  cotizaciones?: CotizacionBackend[];
  aclaraciones?: AclaracionBackend[];
};

/** Kits de mantenimiento que se envían como pedido real a los mostradores. */
const KITS_MANTENIMIENTO: Record<SistemaMantenimiento, { titulo: string; items: string[] }> = {
  aceite: {
    titulo: 'Kit de aceite y filtros',
    items: ['Filtro de aceite', 'Filtro de aire del motor', 'Filtro de habitáculo', 'Aceite de motor sintético (5 L)'],
  },
  refrigerante: {
    titulo: 'Kit de refrigerante',
    items: ['Refrigerante concentrado', 'Agua desmineralizada', 'Control de tapa y mangueras'],
  },
  distribucion: {
    titulo: 'Kit de distribución y bomba',
    items: ['Correa de distribución dentada', 'Rodillo tensor y guía', 'Bomba de agua con junta'],
  },
  frenos: {
    titulo: 'Kit de frenos delanteros',
    items: ['Juego de pastillas delanteras', 'Discos delanteros', 'Líquido de frenos'],
  },
  suspension: {
    titulo: 'Kit de suspensión',
    items: ['Amortiguadores delanteros', 'Bujes de parrilla', 'Extremos de dirección'],
  },
};

// Consola Desktop del Comprador (estética Steve Jobs UX): sidebar focalizada,
// separación entre "Mis pedidos" (sin precios) y "Respuestas listas", filtro por auto,
// comprobantes con corte en vivo, garaje real y permisos de taller.
@Component({
  selector: 'app-comprador-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, BotonSonidoComponent],
  styles: [`
    :host {
      display: block;
      width: 100%;
      min-height: 100vh;
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", sans-serif;
      -webkit-font-smoothing: antialiased;
      color: var(--m3-on-surface);
      background-color: var(--m3-surface-container-high);
      background-image: radial-gradient(ellipse 90% 80% at 50% 10%, var(--m3-surface-container-highest) 0%, var(--m3-surface-container-high) 55%, var(--m3-surface-container) 100%);
      background-attachment: fixed;
    }
    .buyer-card {
      background: linear-gradient(180deg, var(--m3-surface-container) 0%, var(--m3-surface-deep) 100%);
      border: 1px solid rgba(255, 255, 255, 0.10);
      box-shadow: 0 24px 55px -16px rgba(24, 14, 6, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.08);
    }
    .sidebar-panel {
      background: linear-gradient(180deg, var(--m3-surface-deep) 0%, var(--m3-surface-dim) 100%);
      border-right: 1px solid rgba(255, 255, 255, 0.08);
    }
    .notif-popover {
      background: rgba(20, 20, 22, 0.92);
      backdrop-filter: blur(28px) saturate(180%);
      -webkit-backdrop-filter: blur(28px) saturate(180%);
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 36px 80px -16px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.12);
    }
    .tabular-nums { font-variant-numeric: tabular-nums; }
  `],
  template: `
  <div class="min-h-screen w-full flex text-on-surface">

    <!-- SIDEBAR FOCALIZADA (solo desktop >= md) -->
    <aside class="hidden md:flex w-60 xl:w-64 sticky top-0 h-screen min-h-screen overflow-y-auto shrink-0 sidebar-panel flex-col justify-between p-5 text-white z-30">
      <div class="space-y-7">
        <!-- BRAND -->
        <a href="#" (click)="irABuscar(); $event.preventDefault()" class="flex items-center gap-3 px-1 min-h-[44px] group transition-transform hover:scale-[1.02] active:scale-95">
          <div class="w-9 h-9 rounded-xl bg-surface-container-highest p-1 border border-white/15 flex items-center justify-center overflow-hidden shrink-0">
            <img src="/hoy-mark.png" alt="Hoy Repuestos" class="w-full h-full object-contain rounded-lg" />
          </div>
          <div>
            <div class="text-sm font-extrabold tracking-tight text-white leading-none">Hoy Repuestos</div>
            <div class="text-[11px] font-medium text-stone-400 mt-1">Panel Comprador</div>
          </div>
        </a>

        <!-- NAVEGACIÓN (pills del mockup) -->
        <nav class="space-y-1.5 text-sm font-medium">
          <button type="button" (click)="confirmandoEnvio.set(null); tab.set('cotizaciones')"
            [class]="tab() === 'cotizaciones' ? 'w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-full bg-highlight text-ink font-bold shadow-sm cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-full text-stone-300 hover:text-white hover:bg-white/[0.06] transition cursor-pointer'">
            <span>Cotizaciones</span>
            <span [class]="tab() === 'cotizaciones' ? 'px-2 py-0.5 rounded-full bg-surface-container/15 text-ink font-mono text-xs font-bold tabular-nums' : 'px-2 py-0.5 rounded-full bg-white/10 text-stone-300 font-mono text-xs font-bold tabular-nums'">
              {{ solicitudes().length }}
            </span>
          </button>

          <button type="button" (click)="irAPedidos()"
            [class]="tab() === 'pedidos' ? 'w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-full bg-highlight text-ink font-bold shadow-sm cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-full text-stone-300 hover:text-white hover:bg-white/[0.06] transition cursor-pointer'">
            <span>Mis pedidos</span>
            <span [class]="tab() === 'pedidos' ? 'px-2 py-0.5 rounded-full bg-surface-container/15 text-ink font-mono text-xs font-bold tabular-nums' : 'px-2 py-0.5 rounded-full bg-highlight/15 text-highlight font-mono text-xs font-bold tabular-nums'">
              {{ pedidosPendientes().length || pedidos().length }}
            </span>
          </button>

          <button type="button" (click)="confirmandoEnvio.set(null); irATransferencias()"
            [class]="tab() === 'transferencias' ? 'w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-full bg-highlight text-ink font-bold shadow-sm cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-full text-stone-300 hover:text-white hover:bg-white/[0.06] transition cursor-pointer'">
            <span>Transferencias</span>
            <span [class]="tab() === 'transferencias' ? 'px-2 py-0.5 rounded-full bg-surface-container/15 text-ink font-mono text-xs font-bold tabular-nums' : 'px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-mono text-xs font-bold tabular-nums'">
              {{ transferencias().length }}
            </span>
          </button>

          <button type="button" (click)="irAGaraje()"
            [class]="tab() === 'garage' ? 'w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-full bg-highlight text-ink font-bold shadow-sm cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-full text-stone-300 hover:text-white hover:bg-white/[0.06] transition cursor-pointer'">
            <span class="flex items-center gap-2 min-w-0">
              <span>Mi garaje</span>
              @if (vehiculoActivo() && perfilSvc.alertas() > 0) {
                <span class="w-2 h-2 rounded-full bg-[#B45309] shrink-0"
                  [attr.title]="perfilSvc.alertas() + (perfilSvc.alertas() === 1 ? ' service para revisar' : ' services para revisar')"
                  [attr.aria-label]="perfilSvc.alertas() + ' services para revisar'"></span>
              }
            </span>
            <span [class]="tab() === 'garage' ? 'font-mono text-xs font-bold text-ink' : 'font-mono text-xs font-bold text-stone-400'">{{ vehiculos().length }}</span>
          </button>

          <button type="button" (click)="tab.set('permisos')"
            [class]="tab() === 'permisos' ? 'w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-full bg-highlight text-ink font-bold shadow-sm cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-full text-stone-300 hover:text-white hover:bg-white/[0.06] transition cursor-pointer'">
            <span>Permisos taller</span>
          </button>
        </nav>

        <!-- TU GARAJE: filtrar las respuestas por vehículo (datos reales) -->
        @if (vehiculos().length) {
          <div class="pt-5 mt-5 space-y-1.5 border-t border-white/[0.08]">
            <div class="px-2 text-[11px] font-bold uppercase tracking-widest text-stone-500">Tu garaje</div>
            <button type="button" (click)="filtrarPorVehiculo('all')"
              [class]="filtroVehiculoId() === 'all' ? 'w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[44px] rounded-full bg-highlight text-ink text-xs font-bold cursor-pointer shadow-sm' : 'w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[44px] rounded-full text-stone-300 hover:bg-white/[0.06] hover:text-white text-xs font-medium cursor-pointer transition'">
              <span class="truncate">Todos los vehículos</span>
              <span class="font-mono text-[11px] font-bold shrink-0">{{ solicitudes().length }}</span>
            </button>
            @for (v of vehiculos(); track v.id) {
              <button type="button" (click)="filtrarPorVehiculo(v.id)"
                [class]="filtroVehiculoId() === v.id ? 'w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[44px] rounded-full bg-highlight text-ink text-xs font-bold cursor-pointer shadow-sm' : 'w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[44px] rounded-full text-stone-300 hover:bg-white/[0.06] hover:text-white text-xs font-medium cursor-pointer transition'">
                <span class="truncate">{{ v.brand }} {{ v.model }}</span>
                <span class="font-mono text-[11px] font-bold shrink-0">{{ conteoVehiculo(v.id) }}</span>
              </button>
            }
          </div>
        }
      </div>

      <!-- PERFIL + SALIR -->
      <div class="pt-4 border-t border-white/10 space-y-3">
        <div class="flex items-center gap-2.5 px-1">
          <div class="w-8 h-8 rounded-full bg-highlight text-ink font-mono text-xs font-extrabold flex items-center justify-center shrink-0">{{ iniciales }}</div>
          <div class="min-w-0 flex-1">
            <div class="text-xs font-bold text-white truncate">{{ nombreUsuario }}</div>
            <div class="text-[11px] text-stone-400 truncate">Trelew · Particular</div>
          </div>
          <button type="button" (click)="sonido.alternarSilencio()" 
                  class="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  [title]="sonido.silenciado() ? 'Activar sonidos' : 'Silenciar sonidos'">
            @if (sonido.silenciado()) {
              <svg class="w-3.5 h-3.5 text-stone-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5L6 9H3v6h3l5 4V5zM22 9l-6 6M16 9l6 6"></path></svg>
            } @else {
              <svg class="w-3.5 h-3.5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5L6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13"></path></svg>
            }
          </button>
        </div>

        <button type="button" (click)="cerrarSesion()"
          class="w-full min-h-[44px] flex items-center justify-center gap-2 px-3.5 py-2 rounded-full border border-white/10 text-stone-400 hover:text-white hover:bg-white/[0.05] text-xs font-medium transition cursor-pointer">
          <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"></path>
          </svg>
          <span>Cerrar sesión</span>
        </button>
      </div>
    </aside>

    <!-- ÁREA PRINCIPAL -->
    <div class="flex-1 flex flex-col min-w-0">
      <main class="flex-1 px-4 sm:px-6 lg:px-8 pt-4 sm:py-7 pb-24 md:pb-7 space-y-5 sm:space-y-6 max-w-[1680px] w-full mx-auto">

        <!-- TOPBAR MÓVIL COMPACTA (solo < md) -->
        <div class="md:hidden flex items-center justify-between gap-3 pb-2 border-b border-white/10">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-8 h-8 rounded-xl bg-surface-container p-1 border border-white/15 flex items-center justify-center shrink-0">
              <img src="/hoy-mark.png" alt="Hoy Repuestos" class="w-full h-full object-contain rounded-lg" />
            </div>
            <div class="min-w-0 max-[359px]:hidden">
              <div class="text-xs font-extrabold tracking-tight text-white uppercase leading-none truncate">Hoy Repuestos</div>
              <div class="text-[10px] text-stone-400 font-mono mt-0.5 truncate">Consola Comprador</div>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <!-- CAMPANA (misma que desktop) -->
            <div class="relative shrink-0">
              @if (notifAbierta()) {
                <div class="fixed inset-0 z-40" (click)="cerrarNotificaciones()" aria-hidden="true"></div>
              }
              <button type="button" (click)="alternarNotificaciones()" aria-label="Notificaciones"
                [attr.aria-expanded]="notifAbierta()"
                class="relative w-11 h-11 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-white cursor-pointer">
                <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"></path></svg>
                @if (notifNoLeidas() > 0) {
                  <span class="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-amber-400 text-ink text-[9px] font-black leading-[16px] text-center ring-2 ring-surface-container">
                    {{ notifNoLeidas() > 9 ? '9+' : notifNoLeidas() }}
                  </span>
                }
              </button>
              @if (notifAbierta()) {
                <section class="notif-popover fixed left-3 right-3 top-[4.5rem] z-50 rounded-3xl overflow-hidden animate-fadeIn">
                  <div class="px-4 pt-4 pb-2.5 flex items-center justify-between gap-3">
                    <div class="flex items-center gap-2">
                      <p class="text-[15px] font-semibold text-on-surface tracking-tight">Notificaciones</p>
                      @if (notifNoLeidas() > 0) {
                        <span class="text-[11px] font-medium text-stone-300 tabular-nums">{{ notifNoLeidas() }} nuevas</span>
                      }
                    </div>
                    <button type="button" (click)="cerrarNotificaciones()" aria-label="Cerrar notificaciones"
                      class="w-11 h-11 -mr-2 flex items-center justify-center text-stone-400 hover:text-white transition-colors cursor-pointer">✕</button>
                  </div>
                  @if (notificaciones().length === 0) {
                    <div class="px-6 py-8 text-center">
                      <div class="w-12 h-12 bg-white/[0.05] rounded-2xl flex items-center justify-center mx-auto mb-3">
                        <svg class="w-6 h-6 text-stone-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"></path></svg>
                      </div>
                      <p class="text-[12px] font-medium text-stone-400">Todo al día por aquí</p>
                    </div>
                  } @else {
                    <div class="px-2 pb-2 space-y-1 max-h-[58vh] overflow-y-auto overscroll-contain">
                      @for (n of notificaciones(); track n.id) {
                        <div class="px-2.5 py-2.5 rounded-2xl bg-white/[0.04] flex gap-3 items-start">
                          <span class="w-9 h-9 rounded-xl shrink-0 flex items-center justify-center text-base"
                            [class.bg-emerald-500/15]="n.topic !== 'payment.rejected'" [class.text-emerald-300]="n.topic !== 'payment.rejected'"
                            [class.bg-rose-500/15]="n.topic === 'payment.rejected'" [class.text-rose-300]="n.topic === 'payment.rejected'">
                            {{ n.topic === 'payment.rejected' ? '⚠' : '✓' }}
                          </span>
                          <div class="min-w-0 flex-1 pt-0.5">
                            <p class="text-[13px] font-medium text-on-surface leading-snug">{{ mensajeNotificacion(n) }}</p>
                            <p class="text-[11px] font-mono text-stone-400 mt-1 uppercase tracking-wider">{{ n.created_at | date:'dd MMM · HH:mm' }}</p>
                          </div>
                        </div>
                      }
                    </div>
                  }
                  <div class="px-4 py-2.5 border-t border-white/[0.07] flex items-center justify-between text-[11px]">
                    <span class="text-stone-400">En vivo · Trelew</span>
                    <button type="button" (click)="cerrarNotificaciones()" class="min-h-[44px] font-medium text-stone-300 hover:text-white transition cursor-pointer">Cerrar</button>
                  </div>
                </section>
              }
            </div>
            <div class="relative">
              <button type="button" (click)="alternarMenuUsuario()" aria-label="Opciones de usuario"
                aria-haspopup="menu" [attr.aria-expanded]="menuUsuarioAbierto()"
                class="w-9 h-9 rounded-xl bg-amber-400 text-ink font-extrabold text-xs flex items-center justify-center shadow-md cursor-pointer"
                [title]="nombreUsuario">
                {{ iniciales }}
              </button>
              @if (menuUsuarioAbierto()) {
                <div class="fixed inset-0 z-40" (click)="cerrarMenuUsuario()" aria-hidden="true"></div>
                <section role="menu" [attr.aria-label]="'Opciones de ' + nombreUsuario"
                  class="absolute right-0 top-full z-50 mt-2 w-56 rounded-2xl border border-white/10 bg-surface-container-highest p-2 shadow-2xl">
                  <div class="px-3 py-2">
                    <p class="truncate text-sm font-bold text-white">{{ nombreUsuario }}</p>
                    <p class="text-xs text-stone-400">Cuenta comprador</p>
                  </div>
                  <button type="button" role="menuitem" (click)="cerrarSesion()"
                    class="flex min-h-[44px] w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-semibold text-rose-300 transition hover:bg-rose-500/10 cursor-pointer">
                    <svg class="h-4 w-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"></path>
                    </svg>
                    Cerrar sesión
                  </button>
                </section>
              }
            </div>
          </div>
        </div>

        <!-- TOPBAR -->
        <header class="space-y-3 animate-fadeIn">
          <div class="flex items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="text-[11px] font-bold tracking-wider uppercase text-highlight">
                Hola, {{ primerNombre }}{{ vehiculoActivo() ? ' · ' + vehiculoActivo()!.brand + ' ' + vehiculoActivo()!.model : '' }}
              </p>
              <h1 class="text-2xl md:text-[26px] font-extrabold text-on-surface tracking-tight leading-tight mt-1">{{ tituloTab() }}</h1>
            </div>
            <p class="hidden lg:block text-xs font-medium text-stone-400 max-w-xs text-right">{{ subtituloTab() }}</p>
          </div>

          <!-- FILA DE ACCIÓN: VEHÍCULO + BUSCADOR + CAMPANA -->
          <div class="flex flex-wrap md:flex-nowrap items-center gap-2.5">
            <!-- Selector maestro de vehículo (datos reales del garaje) -->
            <div class="relative shrink-0 order-1 md:order-none">
              <svg class="w-3.5 h-3.5 text-highlight absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l1.5-4.5A2 2 0 018.4 7h7.2a2 2 0 011.9 1.5L19 13m-14 0v5a1 1 0 001 1h1a1 1 0 001-1v-1h8v1a1 1 0 001 1h1a1 1 0 001-1v-5m-14 0h14M7.5 16h.01M16.5 16h.01"></path></svg>
              <select [ngModel]="filtroVehiculoId()" (ngModelChange)="filtroVehiculoId.set($event)"
                aria-label="Cambiar vehículo del garaje"
                class="h-[46px] pl-10 pr-9 rounded-full bg-surface-container border border-white/20 text-white text-xs font-bold shadow-md hover:bg-surface-container-highest hover:border-highlight/40 transition cursor-pointer focus:outline-none focus:border-highlight/60 appearance-none">
                <option value="all">Todos los vehículos</option>
                @for (v of vehiculos(); track v.id) {
                  <option [value]="v.id">{{ v.brand }} {{ v.model }} · {{ v.license_plate }}</option>
                }
              </select>
              <svg class="w-3 h-3 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"></path></svg>
            </div>

            <!-- Buscador protagonista -->
            <form (submit)="buscarRepuesto(busquedaRepuesto.value); $event.preventDefault()"
              class="order-3 md:order-none w-full md:flex-1 min-w-0 h-[48px] flex items-center gap-2 pl-4 pr-0 rounded-full overflow-hidden bg-surface-container-low border-[1.5px] border-highlightDim/55 focus-within:border-highlight shadow-lg transition">
              <svg class="w-4 h-4 text-highlight shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.2-5.2m1.7-4.8a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z"></path></svg>
              <input #busquedaRepuesto type="text" placeholder="¿Qué repuesto necesitás para tu {{ vehiculoActivo()?.model || 'vehículo' }}?"
                aria-label="Buscar y pedir un repuesto nuevo"
                class="w-full min-w-0 h-full bg-transparent text-[13px] font-medium text-white placeholder-stone-400 focus:outline-none" />
              <button type="submit"
                class="h-[45px] px-5 rounded-full bg-highlight hover:bg-highlightDim text-ink text-xs font-extrabold transition shrink-0 cursor-pointer">
                Pedir
              </button>
            </form>

            <!-- CAMPANA DE NOTIFICACIONES (solo desktop; en móvil vive en la topbar) -->
            <div class="relative shrink-0 order-2 md:order-none ml-auto md:ml-0 hidden md:block">
              @if (notifAbierta()) {
                <div class="fixed inset-0 z-40" (click)="cerrarNotificaciones()" aria-hidden="true"></div>
              }
              <button type="button" (click)="alternarNotificaciones()" aria-label="Notificaciones"
                [attr.aria-expanded]="notifAbierta()"
                class="relative flex items-center gap-1.5 h-[46px] px-3.5 rounded-full bg-surfaceNeutral/95 backdrop-blur-xl border border-white/15 text-on-surface text-xs font-semibold shadow-lg hover:bg-[#242426] transition cursor-pointer">
                <svg class="w-4 h-4 text-highlight" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"></path></svg>
                @if (notifNoLeidas() > 0) {
                  <span class="px-1.5 py-0.5 rounded-full bg-highlight text-[#110E0C] font-mono text-[11px] font-bold leading-none tabular-nums">
                    {{ notifNoLeidas() > 9 ? '9+' : notifNoLeidas() }}
                  </span>
                }
              </button>

              @if (notifAbierta()) {
                <section class="notif-popover absolute right-0 top-full mt-3 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-3xl overflow-hidden animate-fadeIn">
                  <div class="px-4 pt-4 pb-2.5 flex items-center justify-between gap-3">
                    <div class="flex items-center gap-2">
                      <p class="text-[15px] font-semibold text-on-surface tracking-tight">Notificaciones</p>
                      @if (notifNoLeidas() > 0) {
                        <span class="text-[11px] font-medium text-stone-300 tabular-nums">{{ notifNoLeidas() }} nuevas</span>
                      }
                    </div>
                    <button type="button" (click)="cerrarNotificaciones()" aria-label="Cerrar"
                      class="w-11 h-11 -mr-2 flex items-center justify-center text-stone-400 hover:text-white transition-colors cursor-pointer">✕</button>
                  </div>
                  @if (notificaciones().length === 0) {
                    <div class="px-6 py-8 text-center">
                      <div class="w-12 h-12 bg-white/[0.05] rounded-2xl flex items-center justify-center mx-auto mb-3">
                        <svg class="w-6 h-6 text-stone-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"></path></svg>
                      </div>
                      <p class="text-[12px] font-medium text-stone-400">Todo al día por aquí</p>
                    </div>
                  } @else {
                    <div class="px-2 pb-2 space-y-1 max-h-[24rem] overflow-y-auto overscroll-contain">
                      @for (n of notificaciones(); track n.id) {
                        <div class="px-2.5 py-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.07] transition flex gap-3 items-start">
                          <span class="w-9 h-9 rounded-xl shrink-0 flex items-center justify-center text-base"
                            [class.bg-emerald-500/15]="n.topic !== 'payment.rejected'" [class.text-emerald-300]="n.topic !== 'payment.rejected'"
                            [class.bg-rose-500/15]="n.topic === 'payment.rejected'" [class.text-rose-300]="n.topic === 'payment.rejected'">
                            {{ n.topic === 'payment.rejected' ? '⚠' : '✓' }}
                          </span>
                          <div class="min-w-0 flex-1 pt-0.5">
                            <p class="text-[13px] font-medium text-on-surface leading-snug">{{ mensajeNotificacion(n) }}</p>
                            <p class="text-[11px] font-mono text-stone-400 mt-1 uppercase tracking-wider">{{ n.created_at | date:'dd MMM · HH:mm' }}</p>
                          </div>
                        </div>
                      }
                    </div>
                  }
                  <div class="px-4 py-2.5 border-t border-white/[0.07] flex items-center justify-between text-[11px]">
                    <span class="text-stone-400">En vivo · Trelew</span>
                    <button type="button" (click)="cerrarNotificaciones()" class="font-medium text-stone-300 hover:text-white transition cursor-pointer">Cerrar</button>
                  </div>
                </section>
              }
            </div>
          </div>
        </header>

        <!-- TOAST DE NOTIFICACIÓN (llega cuando el admin acredita el pago) -->
        @if (notifToast(); as n) {
          <div role="status" class="fixed top-3 right-3 left-3 sm:left-auto z-[110] sm:w-[min(24rem,calc(100vw-1.5rem))] rounded-2xl bg-surface-container border border-amber-400/50 shadow-2xl p-4 flex gap-3 items-start">
            <span class="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-sm font-black"
              [class.bg-emerald-500/20]="n.topic !== 'payment.rejected'" [class.text-emerald-300]="n.topic !== 'payment.rejected'"
              [class.bg-rose-500/20]="n.topic === 'payment.rejected'" [class.text-rose-300]="n.topic === 'payment.rejected'">
              {{ n.topic === 'payment.rejected' ? '⚠' : '✓' }}
            </span>
            <div class="min-w-0 flex-1">
              <p class="text-[13px] font-bold text-white leading-snug">{{ mensajeNotificacion(n) }}</p>
              <button type="button" (click)="notifToast.set(null); alternarNotificaciones()"
                class="mt-1 min-h-[44px] text-[11px] font-mono font-bold text-amber-300 underline cursor-pointer">
                Ver notificaciones
              </button>
            </div>
            <button type="button" (click)="notifToast.set(null)" aria-label="Cerrar notificación"
              class="w-11 h-11 shrink-0 -mt-1 -mr-1 flex items-center justify-center text-stone-400 hover:text-white cursor-pointer">
              ✕
            </button>
          </div>
        }

        @if (mensaje()) {
          <div class="px-4 py-2.5 rounded-2xl bg-surface-container text-xs font-mono text-emerald-300 border border-emerald-400/30 flex items-center justify-between gap-3">
            <span>{{ mensaje() }}</span>
            <button type="button" (click)="mensaje.set(null)" class="text-stone-400 hover:text-white cursor-pointer">✕</button>
          </div>
        }

        <!-- ════════════════════════════════════════════════════════════════ -->
        <!-- VISTA 1: COTIZACIONES (MAESTRO-DETALLE + PASO 2 ENVÍO INLINE)    -->
        <!-- ════════════════════════════════════════════════════════════════ -->
        @if (tab() === 'cotizaciones') {
          @if (confirmandoEnvio(); as env) {
            @if (pasoCheckout() === 'envio') {
            <!-- PASO 2 DE 3: CONFIRMAR ENVÍO DENTRO DEL MISMO PANEL (SIN CAMBIAR DE PANTALLA) -->
            <div class="space-y-4">
              <div class="buyer-card rounded-2xl px-5 py-4 text-stone-100">
                <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <button type="button" (click)="confirmandoEnvio.set(null)"
                    class="px-3.5 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/15 text-xs font-bold text-stone-200 cursor-pointer transition flex items-center gap-1.5">
                    <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"></path></svg>
                    Volver a cotizaciones
                  </button>
                  <span class="px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/35 text-amber-300 font-mono text-[10px] font-extrabold uppercase tracking-wider">
                    Paso 2 de 3 · Confirmar envío
                  </span>
                </div>

                <div class="grid grid-cols-3 items-center gap-4">
                  <button type="button" (click)="confirmandoEnvio.set(null)" class="flex items-center gap-3 group text-left cursor-pointer">
                    <span class="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 flex items-center justify-center text-xs font-extrabold shrink-0">✓</span>
                    <div class="min-w-0">
                      <div class="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold">Paso 1 · Listo</div>
                      <div class="text-xs font-bold text-stone-300 group-hover:text-white truncate">Elegir repuesto</div>
                    </div>
                  </button>

                  <div class="flex items-center justify-center gap-3 px-4 py-2 min-h-[44px] rounded-xl bg-amber-400/15 border border-amber-400/50">
                    <span class="w-8 h-8 rounded-full bg-amber-400 text-ink flex items-center justify-center text-xs font-mono font-extrabold shrink-0">2</span>
                    <div class="min-w-0">
                      <div class="text-[10px] font-mono uppercase tracking-wider text-amber-300 font-extrabold">Paso 2 · Estás acá</div>
                      <div class="text-xs font-extrabold text-white truncate">Confirmar envío</div>
                    </div>
                  </div>

                  <div class="flex items-center justify-end gap-3 opacity-60">
                    <div class="text-right min-w-0">
                      <div class="text-[10px] font-mono uppercase tracking-wider text-stone-400 font-bold">Paso 3</div>
                      <div class="text-xs font-semibold text-stone-400 truncate">Pago y despacho</div>
                    </div>
                    <span class="w-8 h-8 rounded-full bg-white/[0.06] border border-white/15 text-stone-400 flex items-center justify-center text-xs font-mono font-bold shrink-0">3</span>
                  </div>
                </div>

                <div class="mt-3 h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
                  <div class="h-full w-2/3 rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-amber-300"></div>
                </div>
              </div>

              <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <!-- IZQUIERDA (7 COLS): DESTINO + NAFTA + HORARIO DE COMPRA -->
                <section class="lg:col-span-7 buyer-card rounded-[1.75rem] p-6 space-y-6 text-stone-100">
                  <div class="space-y-2.5">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                      <span class="text-xs font-bold uppercase tracking-wider text-stone-400">1. ¿Dónde entregamos el repuesto?</span>
                      <div class="flex items-center gap-2">
                        <select [value]="ciudadPago()" (change)="cambiarCiudad($any($event.target).value)"
                          class="px-2.5 py-1 rounded-full bg-surfaceDeep border border-white/15 text-[11px] font-semibold text-stone-200 focus:outline-none">
                          <option value="Trelew">Trelew</option>
                          <option value="Puerto Madryn">Puerto Madryn</option>
                          <option value="Rawson">Rawson</option>
                          <option value="Gaiman">Gaiman</option>
                          <option value="Comodoro Rivadavia">Comodoro Rivadavia</option>
                        </select>
                        <span class="px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/35 text-amber-300 font-mono text-[10px] font-bold">Envío directo en moto</span>
                      </div>
                    </div>

                    <div class="space-y-2.5">
                      <button type="button" (click)="seleccionarLugarEnvio('taller')"
                        [class]="'w-full text-left p-4 rounded-2xl border transition cursor-pointer ' + (lugarEnvio() === 'taller' ? 'bg-amber-400/10 border-amber-400/70' : 'bg-surfaceDeep border-white/[0.08] hover:border-white/20')">
                        <div class="flex items-center justify-between gap-4">
                          <div class="flex items-center gap-3.5">
                            <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border"
                              [class]="lugarEnvio() === 'taller' ? 'bg-amber-400/15 border-amber-400/35 text-amber-300' : 'bg-white/[0.06] border-white/10 text-stone-300'">
                              <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"></path></svg>
                            </div>
                            <div>
                              <span class="text-sm font-extrabold text-white">En mi taller mecánico</span>
                              <div class="text-xs text-stone-300 mt-0.5">{{ nombreTallerEnvio() }} · 4,2 km desde mostrador</div>
                            </div>
                          </div>
                          <div class="text-right shrink-0">
                            <div class="font-mono text-sm font-extrabold tabular-nums" [class]="lugarEnvio() === 'taller' ? 'text-amber-300' : 'text-emerald-400'">$ 2.500</div>
                            <div class="text-[10px] text-stone-400">Nafta + moto</div>
                          </div>
                        </div>
                      </button>

                      <button type="button" (click)="seleccionarLugarEnvio('gps')"
                        [class]="'w-full text-left p-4 rounded-2xl border transition cursor-pointer ' + (lugarEnvio() === 'gps' ? 'bg-amber-400/10 border-amber-400/70' : 'bg-surfaceDeep border-white/[0.08] hover:border-white/20')">
                        <div class="flex items-center justify-between gap-4">
                          <div class="flex items-center gap-3.5">
                            <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border"
                              [class]="lugarEnvio() === 'gps' ? 'bg-amber-400/15 border-amber-400/35 text-amber-300' : 'bg-white/[0.06] border-white/10 text-stone-300'">
                              <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"></path><path stroke-linecap="round" stroke-linejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
                            </div>
                            <div>
                              <span class="text-sm font-extrabold text-white">Mi ubicación actual por GPS</span>
                              <div class="text-xs mt-0.5" [class]="gpsFijado() ? 'text-emerald-300' : 'text-stone-400'">
                                {{ gpsFijado() ? '✓ Ubicación GPS fijada · 2,8 km est.' : 'Compartís tu punto exacto · Calculamos km y nafta' }}
                              </div>
                            </div>
                          </div>
                          <div class="text-right shrink-0">
                            <div class="font-mono text-sm font-extrabold tabular-nums" [class]="lugarEnvio() === 'gps' ? 'text-amber-300' : 'text-emerald-400'">$ 1.900</div>
                            <div class="text-[10px] text-stone-400">2,8 km est.</div>
                          </div>
                        </div>
                      </button>

                      <button type="button" (click)="seleccionarLugarEnvio('otro')"
                        [class]="'w-full text-left p-4 rounded-2xl border transition cursor-pointer ' + (lugarEnvio() === 'otro' ? 'bg-amber-400/10 border-amber-400/70' : 'bg-surfaceDeep border-white/[0.08] hover:border-white/20')">
                        <div class="flex items-center justify-between gap-4">
                          <div class="flex items-center gap-3.5">
                            <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border"
                              [class]="lugarEnvio() === 'otro' ? 'bg-amber-400/15 border-amber-400/35 text-amber-300' : 'bg-white/[0.06] border-white/10 text-stone-300'">
                              <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"></path></svg>
                            </div>
                            <div>
                              <span class="text-sm font-extrabold text-white">Otro lugar (casa, trabajo, etc.)</span>
                              <div class="text-xs text-stone-400 mt-0.5">Escribís la dirección para calcular distancia y nafta</div>
                            </div>
                          </div>
                          <div class="text-right shrink-0">
                            <div class="font-mono text-sm font-extrabold tabular-nums" [class]="lugarEnvio() === 'otro' ? 'text-amber-300' : 'text-emerald-400'">$ 2.200</div>
                            <div class="text-[10px] text-stone-400">3,5 km est.</div>
                          </div>
                        </div>
                      </button>

                      @if (lugarEnvio() === 'otro') {
                        <div class="pt-1">
                          <input type="text" [ngModel]="direccionOtro()" (ngModelChange)="direccionOtro.set($event)"
                            placeholder="Ej: Av. Fontana 428, portón negro, preguntar por Lucas..."
                            class="w-full px-4 py-3 rounded-xl bg-surfaceDeep border border-amber-400/40 text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-amber-400" />
                        </div>
                      }
                    </div>

                    <div class="p-3.5 rounded-2xl bg-surfaceDeep border border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div class="flex items-center gap-2 text-stone-300">
                        <span class="w-2 h-2 rounded-full bg-amber-400"></span>
                        <span>Cálculo por distancia y nafta (<span class="font-mono font-bold text-white">{{ distanciaLugarEnvio() }}</span>@if (arancelActual()) { + tramo {{ ciudadPago() }} })</span>
                      </div>
                      <span class="font-mono font-extrabold text-amber-300 tabular-nums">$ {{ costoEnvioCalculado().toLocaleString('es-AR') }}</span>
                    </div>
                  </div>

                  <div class="space-y-3 pt-4 border-t border-white/[0.07]">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span class="text-xs font-bold uppercase tracking-wider text-stone-400">2. ¿Cuándo sale según tu horario de compra?</span>
                      <span class="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-mono text-[10px] font-bold">
                        Comprando {{ ahora() | date:'HH:mm' }} hs
                      </span>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <button type="button" (click)="tandaElegida.set('Hoy · Media mañana (10:30)')"
                        [class]="'text-left p-3.5 rounded-2xl border transition cursor-pointer ' + (tandaElegida() === 'Hoy · Media mañana (10:30)' ? 'bg-amber-400/10 border-amber-400/70' : 'bg-surfaceDeep/60 border-white/[0.06] opacity-75 hover:opacity-100')">
                        <div class="text-xs font-extrabold text-stone-200">Hoy · Media mañana</div>
                        <div class="font-mono text-[11px] text-stone-300 font-bold mt-0.5">10:30 hs</div>
                        <div class="text-[10px] text-stone-400 mt-1">Solo compras hasta 09:30 hs</div>
                      </button>

                      <button type="button" (click)="tandaElegida.set('Hoy · Media tarde (16:30)')"
                        [class]="'text-left p-3.5 rounded-2xl border transition cursor-pointer ' + (tandaElegida() === 'Hoy · Media tarde (16:30)' ? 'bg-amber-400/10 border-amber-400/70' : 'bg-surfaceDeep border-white/[0.08] hover:border-white/20')">
                        <div class="text-xs font-extrabold text-white">Hoy · Media tarde</div>
                        <div class="font-mono text-[11px] text-amber-300 font-bold mt-0.5">16:30 hs</div>
                        <div class="text-[10px] text-emerald-300 mt-1">
                          {{ corte() ? 'Próxima salida · ' + restanteCorte() : 'Aplica a tu horario actual' }}
                        </div>
                      </button>

                      <button type="button" (click)="tandaElegida.set('Próximo día · 10:30 hs')"
                        [class]="'text-left p-3.5 rounded-2xl border transition cursor-pointer ' + (tandaElegida() === 'Próximo día · 10:30 hs' ? 'bg-amber-400/10 border-amber-400/70' : 'bg-surfaceDeep border-white/[0.08] hover:border-white/20')">
                        <div class="text-xs font-extrabold text-white">Próximo día</div>
                        <div class="font-mono text-[11px] text-stone-300 font-bold mt-0.5">Mañana 10:30 hs</div>
                        <div class="text-[10px] text-stone-400 mt-1">O si comprás luego de 15:45</div>
                      </button>
                    </div>
                  </div>
                </section>

                <!-- DERECHA (5 COLS): RESUMEN Y ACCIÓN ÚNICA -->
                <aside class="lg:col-span-5 buyer-card rounded-[1.75rem] p-6 space-y-5 sticky top-6 text-stone-100">
                  <div class="text-xs font-bold uppercase tracking-wider text-stone-400">Resumen de tu compra</div>

                  <div class="flex items-center gap-3.5 p-3.5 rounded-2xl bg-surfaceDeep border border-white/[0.08]">
                    <div class="flex -space-x-3 overflow-hidden shrink-0">
                      @if (env.oferta.item_photo_url) {
                            @let urls = fotosDeCotizacion(env.oferta.item_photo_url);
                            @for (foto of urls; track foto; let idx = $index) {
                              <img [src]="foto" [alt]="tituloSolicitud(env.solicitud)" (click)="abrirVisor(urls, idx)" class="w-16 h-16 rounded-xl object-cover border-2 border-surfaceDeep shadow-md cursor-zoom-in" />
                            }
                          } @else {
                            @let fotosS = fotosDeSolicitud(env.solicitud);
                            <img [src]="fotoSolicitud(env.solicitud)" [alt]="tituloSolicitud(env.solicitud)" (click)="abrirVisor(fotosS.length > 0 ? fotosS : [fotoSolicitud(env.solicitud)], 0)" class="w-16 h-16 rounded-xl object-cover border border-white/10 cursor-zoom-in" />
                          }
                    </div>
                    <div class="min-w-0">
                      <div class="text-sm font-extrabold text-white truncate">{{ tituloSolicitud(env.solicitud) }}</div>
                      <div class="text-xs text-stone-300 mt-0.5">{{ marcaLimpia(env.oferta.part_brand) || 'Repuesto compatible' }}</div>
                      <div class="text-[11px] font-mono text-amber-400 mt-1">{{ nombreVehiculo(env.solicitud.vehicle_id) }}</div>
                    </div>
                  </div>

                  <div class="space-y-2.5 text-xs border-y border-white/[0.08] py-4">
                    <div class="flex items-center justify-between text-stone-300">
                      <span>Repuesto verificado</span>
                      <span class="font-mono font-bold text-white tabular-nums">$ {{ env.oferta.total_amount.toLocaleString('es-AR') }}</span>
                    </div>
                    <div class="flex items-center justify-between text-stone-300 gap-2">
                      <span class="truncate">Tanda: {{ tandaElegida() }}</span>
                      <span class="text-emerald-300 font-semibold shrink-0">Según horario</span>
                    </div>
                    <div class="flex items-center justify-between text-stone-300 gap-2">
                      <span class="truncate">Envío (nafta) · {{ etiquetaLugarEnvio() }}</span>
                      <span class="font-mono font-bold text-white tabular-nums shrink-0">$ {{ costoEnvioCalculado().toLocaleString('es-AR') }}</span>
                    </div>
                    <div class="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                      <span class="text-sm font-extrabold text-white">Total a transferir</span>
                      <span class="font-mono text-2xl font-extrabold text-emerald-400 tabular-nums">$ {{ totalConfirmarEnvio().toLocaleString('es-AR') }}</span>
                    </div>
                  </div>

                  <div class="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/25 flex items-start gap-3">
                    <svg class="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"></path></svg>
                    <p class="text-[11px] text-emerald-200 leading-relaxed">
                      El envío se realiza sí o sí en moto oficial. El cadete controla la pieza y te la muestra en mano antes de firmar.
                    </p>
                  </div>

                  <button type="button" (click)="confirmarEnvioYContinuar()" [disabled]="aceptandoId() === env.oferta.id"
                    class="w-full py-4 px-6 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-ink font-extrabold text-sm shadow-xl shadow-amber-500/15 transition flex items-center justify-center gap-2 cursor-pointer">
                    <span>{{ aceptandoId() === env.oferta.id ? 'Generando pedido…' : 'Continuar a transferir · $ ' + totalConfirmarEnvio().toLocaleString('es-AR') }}</span>
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6"></path></svg>
                  </button>
                </aside>
              </div>
            </div>
            } @else {
            <!-- PASO 3 DE 3: PAGO Y DESPACHO DENTRO DEL MISMO PANEL -->
            <div class="space-y-4">
              <div class="buyer-card rounded-2xl px-5 py-4 text-stone-100">
                <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <button type="button" (click)="pasoCheckout.set('envio')"
                    class="px-3.5 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/15 text-xs font-bold text-stone-200 cursor-pointer transition flex items-center gap-1.5">
                    <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"></path></svg>
                    Envío
                  </button>
                  <span class="px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/35 text-amber-300 font-mono text-[10px] font-extrabold uppercase tracking-wider">
                    Paso 3 de 3 · Transferencia
                  </span>
                </div>

                <div class="grid grid-cols-3 items-center gap-4">
                  <button type="button" (click)="confirmandoEnvio.set(null)" class="flex items-center gap-3 group text-left cursor-pointer">
                    <span class="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 flex items-center justify-center text-xs font-extrabold shrink-0">✓</span>
                    <div class="min-w-0">
                      <div class="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold">Paso 1 · Listo</div>
                      <div class="text-xs font-bold text-stone-300 group-hover:text-white truncate">Elegir repuesto</div>
                    </div>
                  </button>

                  <button type="button" (click)="pasoCheckout.set('envio')" class="flex items-center justify-center gap-3 group text-left cursor-pointer">
                    <span class="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 flex items-center justify-center text-xs font-extrabold shrink-0">✓</span>
                    <div class="min-w-0">
                      <div class="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold">Paso 2 · Listo</div>
                      <div class="text-xs font-bold text-stone-300 group-hover:text-white truncate">Confirmar envío</div>
                    </div>
                  </button>

                  <div class="flex items-center justify-end gap-3 px-4 py-2 min-h-[44px] rounded-xl bg-amber-400/15 border border-amber-400/50">
                    <div class="text-right min-w-0">
                      <div class="text-[10px] font-mono uppercase tracking-wider text-amber-300 font-extrabold">Paso 3 de 3 · Estás acá</div>
                      <div class="text-xs font-extrabold text-white truncate">Pago y despacho</div>
                    </div>
                    <span class="w-8 h-8 rounded-full bg-amber-400 text-ink flex items-center justify-center text-xs font-mono font-extrabold shrink-0 shadow-[0_0_16px_rgba(251,191,36,0.45)]">3</span>
                  </div>
                </div>

                <div class="mt-3 h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
                  <div class="h-full w-full rounded-full bg-gradient-to-r from-emerald-400 via-emerald-300 to-amber-400"></div>
                </div>
              </div>

              <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <!-- IZQUIERDA (7 COLS): TRANSFERENCIA BANCARIA ÚNICA -->
                <section class="lg:col-span-7 buyer-card rounded-[1.75rem] p-6 space-y-5 text-stone-100">
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-bold uppercase tracking-wider text-stone-400">Transferencia bancaria</span>
                    <span class="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[10px] font-extrabold uppercase">Sin recargo</span>
                  </div>

                  <div class="space-y-4">
                    <div class="p-4 rounded-2xl bg-surfaceDeep border border-white/[0.08] space-y-3">
                      <div class="flex items-center justify-between gap-3 flex-wrap">
                        <div>
                          <div class="text-[10px] font-mono uppercase tracking-wider text-stone-400">
                            1. Transferí $ {{ totalConfirmarEnvio().toLocaleString('es-AR') }} (repuesto + envío) a este alias
                          </div>
                          <div class="font-mono text-lg font-extrabold text-amber-300 mt-0.5">{{ aliasCbu.alias }}</div>
                        </div>
                        <button type="button" (click)="copiarDato('alias', aliasCbu.alias)"
                          class="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold transition cursor-pointer shrink-0"
                          [class]="datoCopiado() === 'alias' ? 'text-emerald-300' : 'text-white'">
                          {{ datoCopiado() === 'alias' ? '✓ Copiado' : 'Copiar alias' }}
                        </button>
                      </div>

                      <div class="pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div class="flex items-center gap-2">
                          <span class="text-stone-400">CBU:</span>
                          <span class="font-mono text-stone-200">{{ aliasCbu.cbu }}</span>
                          <button type="button" (click)="copiarDato('cbu', aliasCbu.cbu)"
                            class="px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/15 text-[10px] font-bold cursor-pointer"
                            [class]="datoCopiado() === 'cbu' ? 'text-emerald-300' : 'text-amber-300'">
                            {{ datoCopiado() === 'cbu' ? '✓' : 'Copiar' }}
                          </button>
                        </div>
                        <span class="text-stone-400">Hoy Repuestos S.R.L.</span>
                      </div>
                    </div>

                    <!-- Subir comprobante -->
                    <input #proofCheckout type="file" accept="image/*,.pdf" class="hidden" (change)="onArchivo($event)" />
                    <div (click)="proofCheckout.click()"
                      [class]="archivo()
                        ? 'p-5 rounded-2xl border-2 border-emerald-400/60 bg-emerald-500/10 transition cursor-pointer flex items-center justify-between gap-4'
                        : 'p-5 rounded-2xl border-2 border-dashed border-white/15 hover:border-amber-400/60 bg-surfaceDeep transition cursor-pointer flex items-center justify-between gap-4'">
                      <div class="flex items-center gap-3.5 min-w-0">
                        <div class="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border"
                          [class]="archivo() ? 'bg-emerald-400/20 border-emerald-400/40 text-emerald-300' : 'bg-amber-400/15 border-amber-400/35 text-amber-300'">
                          <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"></path></svg>
                        </div>
                        <div class="min-w-0">
                          <div class="text-sm font-bold text-white truncate">
                            {{ archivo() ? archivo()!.name : '2. Adjuntá el comprobante de transferencia' }}
                          </div>
                          <div class="text-xs text-stone-400 mt-0.5">
                            {{ archivo() ? 'Listo para validar · Tocá para cambiar' : 'JPG, PNG o PDF · Se valida al instante para liberar la moto' }}
                          </div>
                        </div>
                      </div>
                      <span class="px-3 py-1.5 rounded-xl text-xs font-bold shrink-0"
                        [class]="archivo() ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-stone-200'">
                        {{ archivo() ? '✓ Adjuntado' : 'Elegir archivo' }}
                      </span>
                    </div>

                    <div>
                      <label class="text-[10px] font-mono uppercase tracking-wider text-stone-400">N° de operación / referencia (opcional)</label>
                      <input [value]="referencia()" (input)="referencia.set($any($event.target).value)"
                        placeholder="Ej: COELSA / MP 849201"
                        class="mt-1.5 w-full px-4 py-2.5 rounded-xl bg-surfaceDeep border border-white/15 text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-amber-400" />
                    </div>

                    @if (errorPago()) {
                      <p class="text-xs font-mono text-rose-300">{{ errorPago() }}</p>
                    }
                  </div>
                </section>

                <!-- DERECHA (5 COLS): RESUMEN FINAL Y ACCIÓN ÚNICA -->
                <aside class="lg:col-span-5 buyer-card rounded-[1.75rem] p-6 space-y-5 sticky top-6 text-stone-100">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-bold uppercase tracking-wider text-stone-400">Resumen final</span>
                    <button type="button" (click)="pasoCheckout.set('envio')" class="text-[11px] font-bold text-amber-300 hover:text-amber-200 cursor-pointer">
                      Cambiar envío
                    </button>
                  </div>

                  <div class="flex items-center gap-3.5 p-3.5 rounded-2xl bg-surfaceDeep border border-white/[0.08]">
                  <div class="flex -space-x-3 overflow-hidden shrink-0">
                    @if (env.oferta.item_photo_url) {
                      @let urls = fotosDeCotizacion(env.oferta.item_photo_url);
                      @for (foto of urls; track foto; let idx = $index) {
                        <img [src]="foto" [alt]="tituloSolicitud(env.solicitud)" (click)="abrirVisor(urls, idx)" class="w-16 h-16 rounded-xl object-cover border-2 border-surfaceDeep shadow-md cursor-zoom-in" />
                      }
                    } @else {
                        @let fotosS = fotosDeSolicitud(env.solicitud);
                        <img [src]="fotoSolicitud(env.solicitud)" [alt]="tituloSolicitud(env.solicitud)" (click)="abrirVisor(fotosS.length > 0 ? fotosS : [fotoSolicitud(env.solicitud)], 0)" class="w-16 h-16 rounded-xl object-cover border border-white/10 cursor-zoom-in" />
                      }
                  </div>
                    <div class="min-w-0">
                      <div class="text-sm font-extrabold text-white truncate">{{ tituloSolicitud(env.solicitud) }}</div>
                      <div class="text-xs text-stone-300 mt-0.5">{{ marcaLimpia(env.oferta.part_brand) || 'Repuesto compatible' }}</div>
                      <div class="text-[11px] font-mono text-amber-400 mt-1">{{ nombreVehiculo(env.solicitud.vehicle_id) }}</div>
                    </div>
                  </div>

                  <div class="space-y-2.5 text-xs border-y border-white/[0.08] py-4">
                    <div class="flex items-center justify-between text-stone-300">
                      <span>Repuesto verificado</span>
                      <span class="font-mono font-bold text-white tabular-nums">$ {{ env.oferta.total_amount.toLocaleString('es-AR') }}</span>
                    </div>
                    <div class="flex items-center justify-between text-stone-300 gap-2">
                      <span class="truncate">{{ etiquetaLugarEnvio() }} ({{ distanciaLugarEnvio() }}) · {{ tandaElegida() }}</span>
                      <span class="font-mono font-bold text-white tabular-nums shrink-0">$ {{ costoEnvioCalculado().toLocaleString('es-AR') }}</span>
                    </div>
                    <div class="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                      <span class="text-sm font-extrabold text-white">Total a transferir</span>
                      <span class="font-mono text-2xl font-extrabold text-emerald-400 tabular-nums">$ {{ totalConfirmarEnvio().toLocaleString('es-AR') }}</span>
                    </div>
                  </div>

                  <div class="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/25 flex items-start gap-3">
                    <svg class="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"></path></svg>
                    <p class="text-[11px] text-emerald-200 leading-relaxed">
                      Tu dinero queda resguardado hasta que firmes conformidad al recibir la pieza en mano.
                    </p>
                  </div>

                  <button type="button" (click)="confirmarPagoCheckout()" [disabled]="subiendo() || !archivo()"
                    class="w-full py-4 px-6 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-ink font-extrabold text-sm shadow-xl shadow-amber-500/15 transition flex items-center justify-center gap-2 cursor-pointer">
                    <span>{{ subiendo() ? 'Enviando comprobante…' : 'Confirmar pago y despachar moto' }}</span>
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6"></path></svg>
                  </button>
                </aside>
              </div>
            </div>
            }
          } @else {
          <div class="space-y-4">

            <!-- BUSCADOR INTERNO + ORDEN (datos reales) -->
            <div class="flex flex-wrap items-center gap-2.5 animate-fadeIn">
              <div class="relative flex-1 min-w-[170px]">
                <svg class="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.2-5.2m1.7-4.8a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z"></path></svg>
                <input type="text"
                  [ngModel]="busquedaPedido()"
                  (ngModelChange)="busquedaPedido.set($event)"
                  placeholder="Buscar entre tus pedidos…"
                  aria-label="Buscar entre tus cotizaciones"
                  class="w-full h-[46px] pl-10 pr-10 rounded-full bg-surface-container-low border border-white/[0.12] text-[13px] font-medium text-white placeholder-stone-500 focus:outline-none focus:border-highlight/60" />
                @if (busquedaPedido()) {
                  <button type="button" (click)="busquedaPedido.set('')" aria-label="Limpiar búsqueda"
                    class="absolute right-1.5 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center rounded-full text-stone-400 hover:text-white cursor-pointer">✕</button>
                }
              </div>

              <div class="inline-flex p-1 rounded-full bg-surface-container-low border border-white/[0.12] shrink-0">
                <button type="button" (click)="ordenRespuestas.set('recientes')"
                  [class]="ordenRespuestas() === 'recientes' ? 'px-3.5 min-h-[44px] rounded-full bg-white/[0.10] text-white text-xs font-semibold cursor-pointer' : 'px-3.5 min-h-[44px] rounded-full text-stone-400 hover:text-white text-xs font-medium cursor-pointer transition'">
                  Recientes
                </button>
                <button type="button" (click)="ordenRespuestas.set('menor_precio')"
                  [class]="ordenRespuestas() === 'menor_precio' ? 'px-3.5 min-h-[44px] rounded-full bg-white/[0.10] text-white text-xs font-semibold cursor-pointer' : 'px-3.5 min-h-[44px] rounded-full text-stone-400 hover:text-white text-xs font-medium cursor-pointer transition'">
                  Menor precio
                </button>
              </div>

              <button type="button" (click)="recargar()" title="Actualizar"
                class="hidden sm:inline-flex items-center gap-2 min-h-[46px] px-4 rounded-full bg-emerald-500/10 border border-emerald-400/30 text-emerald-300 text-xs font-semibold cursor-pointer transition hover:bg-emerald-500/15 shrink-0">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                En vivo
              </button>
            </div>

            @let hayDetalle = solicitudesConRespuestaVisibles().length > 0 || solicitudesAceptadasVisibles().length > 0;
            <!-- LISTA ÚNICA AGRUPADA + DETALLE -->
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">

              <!-- COLUMNA IZQUIERDA: LISTA ÚNICA AGRUPADA -->
              <section [class]="'appliance-card rounded-[1.5rem] overflow-hidden text-on-surface lg:max-h-[74vh] lg:overflow-y-auto ' + (hayDetalle ? 'lg:col-span-6' : 'lg:col-span-12') + (detalleMovilAbierto() ? ' hidden lg:block' : ' block')">
                @if (cargando()) {
                  <div class="px-5 py-10 text-xs font-mono text-stone-400">Cargando tus cotizaciones…</div>
                } @else if (!solicitudesConRespuestaVisibles().length && !solicitudesEnEsperaVisibles().length && !solicitudesAceptadasVisibles().length) {
                  <div class="px-5 py-10 text-xs font-mono text-stone-400">
                    {{ busquedaPedido() ? 'No encontramos cotizaciones con esa búsqueda.' : 'Todavía no pediste ningún repuesto.' }}
                  </div>
                } @else {

                  <!-- GRUPO 1: LISTAS PARA ELEGIR -->
                  @if (solicitudesConRespuestaVisibles().length) {
                    <div class="flex items-center justify-between px-4 pt-4 pb-2">
                      <h2 class="text-[11px] font-mono font-bold uppercase tracking-[0.16em] text-highlight">Listas para elegir</h2>
                      <span class="text-[11px] font-mono text-stone-400 tabular-nums">{{ solicitudesConRespuestaVisibles().length }}</span>
                    </div>
                    @for (s of solicitudesConRespuestaVisibles(); track s.id) {
                      @let cant = s.cotizaciones?.length ?? 0;
                      @let ofertaMin = mejorOferta(s);
                      @let precioMax = precioMaximo(s);
                      @let sel = solicitudDetalle()?.id === s.id;
                      @let fotosS = fotosDeSolicitud(s);
                      <button type="button" (click)="abrirRespuestasDe(s)"
                        [class]="'w-full text-left px-4 py-3.5 flex items-center gap-3 transition border-t border-white/[0.06] cursor-pointer ' + (sel ? 'bg-white/[0.06]' : 'hover:bg-white/[0.04]')">
                        <img [src]="fotoSolicitud(s)" [alt]="tituloSolicitud(s)" (click)="$event.stopPropagation(); abrirVisor(fotosS.length > 0 ? fotosS : [fotoSolicitud(s)], 0)"
                          [class]="'w-11 h-11 rounded-xl object-cover border shrink-0 cursor-zoom-in ' + (sel ? 'border-highlight/50' : 'border-white/10')" />
                        <div class="min-w-0 flex-1">
                          <div class="flex items-center gap-2 min-w-0">
                            <span class="text-[13px] font-semibold text-on-surface truncate" [title]="tituloSolicitud(s)">{{ tituloSolicitud(s) }}</span>
                            @if (vehiculos().length > 1) {
                              <span class="px-2 py-0.5 rounded-full bg-white/[0.08] text-stone-300 text-[10px] font-medium shrink-0">{{ nombreVehiculo(s.vehicle_id) }}</span>
                            }
                          </div>
                          <div class="text-[11px] text-stone-400 mt-0.5 truncate">
                            {{ cant === 1 ? '1 respuesta' : cant + ' respuestas' }} · {{ s.created_at | date:'dd/MM HH:mm' }}@if (ofertaMin) { · {{ ofertaMin.branch_city || 'Trelew' }} }
                          </div>
                        </div>
                        <div class="text-right shrink-0">
                          @if (ofertaMin) {
                            <div class="font-mono text-[13px] font-bold text-highlight tabular-nums whitespace-nowrap">
                              @if (cant > 1 && precioMax > ofertaMin.total_amount) {
                                $ {{ ofertaMin.total_amount.toLocaleString('es-AR') }} – $ {{ precioMax.toLocaleString('es-AR') }}
                              } @else {
                                $ {{ ofertaMin.total_amount.toLocaleString('es-AR') }}
                              }
                            </div>
                            <div class="text-[11px] text-stone-400 truncate max-w-[9rem]">{{ marcaLimpia(ofertaMin.part_brand) || 'Repuesto compatible' }}</div>
                          }
                        </div>
                        <svg class="w-4 h-4 shrink-0" [class]="sel ? 'text-highlight' : 'text-stone-500'" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                      </button>
                    }
                  }

                  <!-- GRUPO 2: ESPERANDO RESPUESTA DE MOSTRADORES -->
                  @if (solicitudesEnEsperaVisibles().length) {
                    <div class="flex items-center justify-between px-4 pt-5 pb-2 border-t border-white/[0.07]" [class.mt-2]="solicitudesConRespuestaVisibles().length > 0">
                      <h2 class="text-[11px] font-mono font-bold uppercase tracking-[0.16em] text-stone-400">Esperando respuesta de mostradores</h2>
                      <span class="text-[11px] font-mono text-stone-400 tabular-nums">{{ solicitudesEnEsperaVisibles().length }}</span>
                    </div>
                    @for (s of solicitudesEnEsperaVisibles(); track s.id) {
                      @let fotosS = fotosDeSolicitud(s);
                      <div class="px-4 py-3.5 border-t border-white/[0.06] space-y-2.5 hover:bg-white/[0.03] transition">
                        <div class="flex items-center justify-between gap-3">
                          <div class="flex items-center gap-3 min-w-0 flex-1">
                            <img [src]="fotoSolicitud(s)" [alt]="tituloSolicitud(s)" (click)="abrirVisor(fotosS.length > 0 ? fotosS : [fotoSolicitud(s)], 0)"
                              class="w-11 h-11 rounded-xl object-cover border border-white/10 shrink-0 cursor-zoom-in" />
                            <div class="min-w-0">
                              <div class="flex items-center gap-2 min-w-0">
                                <span class="text-[13px] font-semibold text-on-surface truncate" [title]="tituloSolicitud(s)">{{ tituloSolicitud(s) }}</span>
                                @if (vehiculos().length > 1) {
                                  <span class="px-2 py-0.5 rounded-full bg-white/[0.08] text-stone-300 text-[10px] font-medium shrink-0">{{ nombreVehiculo(s.vehicle_id) }}</span>
                                }
                              </div>
                              <div class="text-[11px] text-stone-400 mt-0.5 truncate">
                                {{ (s.current_broadcast_wave ?? 1) >= 2 ? 'Red completa del corredor' : (s.origin_city ? 'Mostradores de ' + s.origin_city : 'Mostradores de tu zona') }} · {{ s.created_at | date:'dd/MM HH:mm' }}
                              </div>
                            </div>
                          </div>
                          <div class="flex items-center gap-2 shrink-0">
                            @if (s.status === 'PENDING_OWNER_APPROVAL') {
                              <button type="button" (click)="decidirListaMecanico(s, true)" class="min-h-[44px] px-3.5 rounded-full bg-emerald-400 text-ink text-xs font-bold cursor-pointer">Aprobar lista</button>
                              <button type="button" (click)="decidirListaMecanico(s, false)" class="min-h-[44px] px-3.5 rounded-full bg-rose-500/15 border border-rose-400/30 text-rose-200 text-xs font-semibold cursor-pointer">Rechazar</button>
                            } @else {
                              <span class="px-3 py-1.5 rounded-full bg-white/[0.05] border border-white/10 text-stone-400 text-[11px] font-medium whitespace-nowrap">En espera</span>
                            }
                          </div>
                        </div>

                        @if (s.aclaraciones && s.aclaraciones.length > 0) {
                          <div class="pl-14 space-y-1.5">
                            @for (ac of s.aclaraciones; track ac.id) {
                              <div class="bg-white/[0.04] rounded-xl p-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                                <span class="text-cyan-200">❓ {{ ac.question_text }}</span>
                                @if (ac.answer_text) {
                                  <span class="text-emerald-300 font-semibold">✓ {{ ac.answer_text }}</span>
                                } @else {
                                  <div class="flex gap-1.5">
                                    <input #respIn placeholder="Responder en panel…" aria-label="Responder consulta del mostrador" class="px-2.5 py-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white outline-none" />
                                    <button type="button" (click)="responderConsulta(s.id, ac.id, respIn.value); respIn.value = ''" class="min-h-[44px] px-3 rounded-lg bg-amber-400 text-ink text-xs font-bold cursor-pointer">Enviar</button>
                                  </div>
                                }
                              </div>
                            }
                          </div>
                        }
                      </div>
                    }
                  }

                  <!-- GRUPO 3: ACEPTADAS -->
                  @if (solicitudesAceptadasVisibles().length) {
                    <div class="flex items-center justify-between px-4 pt-5 pb-2 border-t border-white/[0.07]" [class.mt-2]="solicitudesConRespuestaVisibles().length > 0 || solicitudesEnEsperaVisibles().length > 0">
                      <h2 class="text-[11px] font-mono font-bold uppercase tracking-[0.16em] text-emerald-300">Aceptadas</h2>
                      <span class="text-[11px] font-mono text-stone-400 tabular-nums">{{ solicitudesAceptadasVisibles().length }}</span>
                    </div>
                    @for (s of solicitudesAceptadasVisibles(); track s.id) {
                      @let cant = s.cotizaciones?.length ?? 0;
                      @let ofertaAceptada = ofertaActivaDetalle(s);
                      @let sel = solicitudDetalle()?.id === s.id;
                      @let fotosS = fotosDeSolicitud(s);
                      <button type="button" (click)="abrirRespuestasDe(s)"
                        [class]="'w-full text-left px-4 py-3.5 flex items-center gap-3 transition border-t border-white/[0.06] cursor-pointer ' + (sel ? 'bg-white/[0.06]' : 'hover:bg-white/[0.04]')">
                        <img [src]="fotoSolicitud(s)" [alt]="tituloSolicitud(s)" (click)="$event.stopPropagation(); abrirVisor(fotosS.length > 0 ? fotosS : [fotoSolicitud(s)], 0)"
                          [class]="'w-11 h-11 rounded-xl object-cover border shrink-0 cursor-zoom-in ' + (sel ? 'border-emerald-400/50' : 'border-white/10')" />
                        <div class="min-w-0 flex-1">
                          <div class="flex items-center gap-2 min-w-0">
                            <span class="text-[13px] font-semibold text-on-surface truncate" [title]="tituloSolicitud(s)">{{ tituloSolicitud(s) }}</span>
                            <span class="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 text-[10px] font-semibold shrink-0">Aceptada</span>
                          </div>
                          <div class="text-[11px] text-stone-400 mt-0.5 truncate">
                            {{ cant === 1 ? '1 respuesta' : cant + ' respuestas' }} · {{ s.created_at | date:'dd/MM HH:mm' }}@if (ofertaAceptada) { · {{ ofertaAceptada.branch_city || 'Trelew' }} }
                          </div>
                        </div>
                        <div class="text-right shrink-0">
                          @if (ofertaAceptada) {
                            <div class="font-mono text-[13px] font-bold text-emerald-300 tabular-nums whitespace-nowrap">$ {{ ofertaAceptada.total_amount.toLocaleString('es-AR') }}</div>
                            <div class="text-[11px] text-stone-400 truncate max-w-[9rem]">{{ marcaLimpia(ofertaAceptada.part_brand) || 'Repuesto compatible' }}</div>
                          }
                        </div>
                        <svg class="w-4 h-4 shrink-0" [class]="sel ? 'text-emerald-300' : 'text-stone-500'" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                      </button>
                    }
                  }
                }
              </section>

                <!-- COLUMNA DERECHA (6 COLS): DETALLE Y COMPARACIÓN DIRECTA -->
                @if (hayDetalle) {
                <section [class]="'lg:col-span-6 appliance-card rounded-[1.5rem] overflow-hidden lg:sticky lg:top-5 text-on-surface ' + (detalleMovilAbierto() ? 'block' : 'hidden lg:block')">
                  <button type="button" (click)="detalleMovilAbierto.set(false)"
                    class="lg:hidden w-full px-5 py-3.5 min-h-[44px] border-b border-white/[0.08] bg-white/[0.04] text-left text-xs font-semibold text-highlight flex items-center gap-1.5 cursor-pointer">
                    <span>← Volver a la lista</span>
                  </button>
                  @if (solicitudDetalle(); as det) {
                    @let ofertas = cotizacionesOrdenadas(det);
                    @let activa = ofertaActivaDetalle(det);
                    <div class="px-6 py-5 border-b border-white/[0.08] flex items-start justify-between gap-4">
                      <div class="min-w-0">
                        <div class="flex items-center gap-2 text-[11px] flex-wrap">
                          <span class="font-bold uppercase tracking-wider text-amber-400">{{ nombreVehiculo(det.vehicle_id) }}</span>
                          <span class="text-stone-500">·</span>
                          <span class="text-stone-300 font-mono">{{ det.created_at | date:'dd/MM · HH:mm' }}</span>
                        </div>
                        <h2 class="text-xl font-extrabold text-white tracking-tight mt-1">{{ tituloSolicitud(det) }}</h2>
                      </div>
                      <span class="px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-xs font-semibold text-stone-300 shrink-0">
                        {{ ofertas.length }} {{ ofertas.length === 1 ? 'opción' : 'opciones' }}
                      </span>
                    </div>

                    @if (activa) {
                      <div class="p-6 space-y-5">
                        <!-- BARRA DE CONFIANZA (solo datos reales de la oferta) -->
                        <div class="flex flex-wrap gap-2">
                          <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-400/25 text-[11px] font-bold text-emerald-300">
                            <svg class="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
                            {{ ofertas.length }} {{ ofertas.length === 1 ? 'respuesta con precio y foto' : 'respuestas con precio y foto' }}
                          </span>
                          <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-400/10 border border-amber-400/25 text-[11px] font-bold text-amber-300">
                            <svg class="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                            Vence {{ activa.expires_at | date:'dd/MM HH:mm' }}
                          </span>
                          <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-sky-500/10 border border-sky-400/25 text-[11px] font-bold text-sky-300">
                            <svg class="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"/></svg>
                            Transferencia aceptada
                          </span>
                          <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-[11px] font-bold text-stone-300">
                            <svg class="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                            Mostrador en {{ activa.branch_city || 'Trelew' }}
                          </span>
                        </div>

                        <!-- Imagen principal de la opción seleccionada -->
                        <div class="flex items-center gap-4 p-4 rounded-2xl bg-surfaceDeep border border-white/[0.08]">
                          @if (activa.item_photo_url) {
                            <div class="flex -space-x-4 overflow-hidden shrink-0">
                              @let urls = fotosDeCotizacion(activa.item_photo_url);
                              @for (foto of urls; track foto; let idx = $index) {
                                <img [src]="foto" [alt]="'Foto del repuesto: ' + (marcaLimpia(activa.part_brand) || 'repuesto')" (click)="abrirVisor(urls, idx)" class="w-24 h-24 rounded-xl object-cover border-2 border-surfaceDeep shadow-md cursor-zoom-in" />
                              }
                            </div>
                          } @else {
                            <div class="w-24 h-24 rounded-xl border border-dashed border-white/15 shrink-0 flex items-center justify-center text-[10px] text-stone-400 text-center px-2">
                              Sin foto adjunta
                            </div>
                          }
                          <div class="min-w-0 flex-1">
                            <span class="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">Foto real del mostrador</span>
                            <div class="text-base font-extrabold text-white mt-0.5">
                              {{ marcaLimpia(activa.part_brand) || 'Repuesto compatible' }}
                            </div>
                            <div class="text-xs text-stone-300 mt-0.5">
                              {{ activa.notes || 'Stock inmediato en mostrador del corredor' }}
                              @if (activa.package_size === 'oversized') { · Bulto grande +$ {{ (activa.oversized_surcharge || 0).toLocaleString('es-AR') }} }
                            </div>
                            <div class="text-[11px] text-stone-400 mt-1">
                              {{ activa.item_condition || 'nuevo' }} · {{ activa.branch_city || 'Corredor Patagónico' }} · Vence {{ activa.expires_at | date:'dd/MM HH:mm' }}
                            </div>
                          </div>
                        </div>

                        <!-- Lista de ofertas para elegir -->
                        <div class="space-y-2.5">
                          <div class="text-[11px] font-bold uppercase tracking-wider text-stone-400">Elegí una opción</div>
                          @for (c of ofertas; track c.id; let idx = $index) {
                            @let selOferta = activa.id === c.id;
                            <button type="button" (click)="cotizacionElegidaId.set(c.id)"
                              [class]="'w-full text-left p-4 rounded-2xl border transition cursor-pointer flex items-center justify-between gap-4 ' + (selOferta ? 'bg-amber-400/10 border-amber-400/60' : 'bg-surfaceDeep border-white/[0.08] hover:border-white/20')">
                              <div class="min-w-0">
                                <div class="flex items-center gap-2 flex-wrap">
                                  <span class="text-sm font-bold text-white">{{ marcaLimpia(c.part_brand) || 'Repuesto compatible' }}</span>
                                  @if (idx === 0) {
                                    <span class="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[10px] font-extrabold uppercase">Más barato</span>
                                  }
                                  @if (c.status === 'ACCEPTED') {
                                    <span class="px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 text-[10px] font-bold">Aceptada ✓</span>
                                  }
                                </div>
                                <div class="text-xs text-stone-300 mt-0.5">{{ c.branch_city || 'Trelew' }} · {{ c.item_condition || 'nuevo' }}</div>
                              </div>
                              <div class="flex items-center gap-3 shrink-0">
                                <span class="font-mono text-lg font-extrabold tabular-nums" [class]="selOferta ? 'text-amber-300' : 'text-emerald-400'">
                                  $ {{ c.total_amount.toLocaleString('es-AR') }}
                                </span>
                                <span class="w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0"
                                  [class]="selOferta ? 'border-amber-400 bg-amber-400' : 'border-stone-600'">
                                  @if (selOferta) {
                                    <span class="w-2 h-2 rounded-full bg-surface-container"></span>
                                  }
                                </span>
                              </div>
                            </button>
                          }
                        </div>

                        <!-- UNA SOLA ACCIÓN PRINCIPAL -->
                        @if (activa.status === 'SUBMITTED') {
                          <button type="button" (click)="iniciarConfirmacionEnvio(det, activa)" [disabled]="aceptandoId() === activa.id"
                            class="w-full py-4 px-6 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-ink font-extrabold text-sm shadow-xl shadow-amber-500/15 transition flex items-center justify-center gap-2 cursor-pointer">
                            <span>Confirmar por $ {{ activa.total_amount.toLocaleString('es-AR') }} y elegir envío</span>
                            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6"/></svg>
                          </button>
                        } @else {
                          <button type="button" (click)="irATransferenciaDeCotizacion(activa)"
                            class="w-full py-4 px-6 rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-ink font-extrabold text-sm shadow-xl transition flex items-center justify-center gap-2 cursor-pointer">
                            <span>Continuar transferencia / cargar comprobante</span>
                            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6"/></svg>
                          </button>
                        }
                      </div>
                    }
                  } @else {
                    <div class="p-10 text-center text-xs font-mono text-stone-400">
                      Elegí un repuesto de la lista para ver la foto real.
                    </div>
                  }
                </section>
                }

              </div>
          </div>
        }

        }

        <!-- ════════════════════════════════════════════════════════════════ -->
        <!-- VISTA 2: MIS PEDIDOS                                             -->
        <!-- ════════════════════════════════════════════════════════════════ -->
        @if (tab() === 'pedidos') {
          <div class="space-y-4 sm:space-y-5">

            <!-- ENCABEZADO + FILTROS SEGMENTADOS (datos reales de las órdenes) -->
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="min-w-0">
                <p class="text-[13px] text-stone-400">
                  {{ pedidosBase().length }} {{ pedidosBase().length === 1 ? 'pedido' : 'pedidos' }}
                  @if (vehiculoActivo()) {
                    · {{ vehiculoActivo()!.brand }} {{ vehiculoActivo()!.model }} ·
                    <span class="font-mono text-stone-300">{{ vehiculoActivo()!.license_plate }}</span>
                  }
                </p>
              </div>

              <div class="w-full sm:w-auto overflow-x-auto -mx-1 px-1">
                <div class="inline-flex items-center p-1 rounded-full bg-surface-container border border-white/10 gap-0.5 whitespace-nowrap" role="tablist" aria-label="Filtrar pedidos">
                  <button type="button" (click)="cambiarFiltroPedido('all')"
                    [ngClass]="filtroPedido() === 'all' ? 'bg-highlight text-ink font-bold' : 'text-stone-400 hover:text-white font-medium'"
                    class="min-h-[44px] px-3.5 py-2 rounded-full text-[13px] transition cursor-pointer">
                    Todos <span class="font-mono opacity-70 ml-0.5">{{ conteoPedido('all') }}</span>
                  </button>
                  <button type="button" (click)="cambiarFiltroPedido('active')"
                    [ngClass]="filtroPedido() === 'active' ? 'bg-highlight text-ink font-bold' : 'text-stone-400 hover:text-white font-medium'"
                    class="min-h-[44px] px-3.5 py-2 rounded-full text-[13px] transition cursor-pointer">
                    En curso <span class="font-mono opacity-70 ml-0.5">{{ conteoPedido('active') }}</span>
                  </button>
                  <button type="button" (click)="cambiarFiltroPedido('pending')"
                    [ngClass]="filtroPedido() === 'pending' ? 'bg-highlight text-ink font-bold' : 'text-stone-400 hover:text-white font-medium'"
                    class="min-h-[44px] px-3.5 py-2 rounded-full text-[13px] transition cursor-pointer">
                    Por confirmar <span class="font-mono opacity-70 ml-0.5">{{ conteoPedido('pending') }}</span>
                  </button>
                  <button type="button" (click)="cambiarFiltroPedido('delivered')"
                    [ngClass]="filtroPedido() === 'delivered' ? 'bg-highlight text-ink font-bold' : 'text-stone-400 hover:text-white font-medium'"
                    class="min-h-[44px] px-3.5 py-2 rounded-full text-[13px] transition cursor-pointer">
                    Entregados <span class="font-mono opacity-70 ml-0.5">{{ conteoPedido('delivered') }}</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- PRÓXIMA SALIDA REAL (solo si hay comprobantes por cargar y corte vigente) -->
            @if (corte() && pedidosFaltaTransferir().length) {
              <section class="buyer-card rounded-3xl p-4 sm:p-5 border border-amber-400/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div class="flex items-start gap-3 min-w-0">
                  <span class="w-11 h-11 rounded-2xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
                    <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0"></path></svg>
                  </span>
                  <div class="min-w-0">
                    <p class="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-300">Próxima salida · {{ corte()!.windowLabel }}</p>
                    <p class="text-[15px] font-extrabold text-white mt-0.5">Cierra en {{ restanteCorte() }}</p>
                    <p class="text-[13px] text-stone-400 mt-0.5">
                      {{ pedidosFaltaTransferir().length }} {{ pedidosFaltaTransferir().length === 1 ? 'pedido espera' : 'pedidos esperan' }} tu comprobante · despacho {{ corte()!.dispatchAt | date:'dd/MM HH:mm' }} hs
                    </p>
                  </div>
                </div>
                <button type="button" (click)="cambiarFiltroPedido('pending')"
                  class="min-h-[44px] px-4 rounded-full bg-highlight hover:bg-highlightDim text-ink text-[13px] font-bold shrink-0 cursor-pointer transition">
                  Ver pendientes
                </button>
              </section>
            }

            <!-- LISTA DE PEDIDOS (misma tarjeta para todos los estados) -->
            <div class="px-1 flex items-center justify-between gap-3">
              <h2 class="text-[11px] font-semibold text-stone-400 tracking-wide uppercase">Actividad de pedidos</h2>
              <span class="text-[11px] text-stone-500 tabular-nums">Mostrando {{ pedidosListados().length }} de {{ pedidosVisibles().length }} pedidos</span>
            </div>

            <section class="buyer-card rounded-3xl overflow-hidden text-stone-100">
              @if (pedidosVisibles().length === 0) {
                <div class="px-6 py-12 text-center">
                  <div class="w-12 h-12 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center mx-auto mb-3">
                    <svg class="w-6 h-6 text-stone-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"></path></svg>
                  </div>
                  <p class="text-[15px] font-semibold text-white">
                    {{ pedidosBase().length === 0 ? 'Todavía no tenés pedidos' : 'No hay pedidos en este estado' }}
                  </p>
                  <p class="text-[13px] text-stone-400 mt-1 max-w-sm mx-auto">
                    {{ pedidosBase().length === 0 ? 'Cuando aceptes una cotización y confirmes el pago, el pedido aparece acá.' : 'Probá con otro filtro para ver el resto de tus pedidos.' }}
                  </p>
                  @if (pedidosBase().length > 0 && filtroPedido() !== 'all') {
                    <button type="button" (click)="cambiarFiltroPedido('all')"
                      class="mt-4 min-h-[44px] px-4 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-[13px] font-semibold text-stone-200 cursor-pointer transition">
                      Ver todos los pedidos
                    </button>
                  }
                </div>
              } @else {
                <div class="divide-y divide-white/[0.07]">
                  @for (p of pedidosListados(); track p.id) {
                    @let foto = fotoTransferencia(p);
                    @let fotos = fotosTransferencia(p);
                    @let abierto = pedidoDetalleId() === p.id;
                    <article class="px-4 sm:px-5 py-4 hover:bg-white/[0.02] transition">
                      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <!-- Producto -->
                        <div class="flex items-center gap-3 min-w-0 lg:w-[46%]">
                          @if (foto) {
                            <button type="button" (click)="abrirVisor(fotos.length > 0 ? fotos : [foto], 0)"
                              [attr.aria-label]="'Ver foto de ' + tituloTransferencia(p)"
                              class="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl overflow-hidden border border-white/10 shrink-0 cursor-zoom-in">
                              <img [src]="foto" [alt]="tituloTransferencia(p)" class="w-full h-full object-cover" />
                            </button>
                          } @else {
                            <span class="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center shrink-0">
                              <svg class="w-5 h-5 text-stone-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"></path></svg>
                            </span>
                          }
                          <div class="min-w-0">
                            <div class="flex items-center gap-2 flex-wrap">
                              <h3 class="text-[15px] font-semibold text-white leading-snug truncate" [title]="tituloTransferencia(p)">{{ tituloTransferencia(p) }}</h3>
                              <span class="font-mono text-[11px] text-stone-500">{{ codigoTransferencia(p) }}</span>
                            </div>
                            <p class="text-[13px] text-stone-400 mt-0.5 truncate">
                              {{ vehiculoTransferencia(p) || 'Vehículo sin asignar' }} · {{ fechaPedido(p) }}
                            </p>
                          </div>
                        </div>

                        <!-- Estado + precio + acción -->
                        <div class="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-2.5 sm:gap-4 flex-1">
                          <div class="flex items-center gap-2.5 shrink-0">
                            <span class="px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap" [ngClass]="etiquetaEstadoPedido(p).clase">{{ etiquetaEstadoPedido(p).texto }}</span>
                            <span class="font-mono text-[15px] font-semibold tabular-nums whitespace-nowrap" [class]="tipoPedido(p) === 'delivered' ? 'text-stone-300' : 'text-white'">$ {{ p.total_amount.toLocaleString('es-AR') }}</span>
                          </div>
                          <div class="flex items-center gap-2 w-full sm:w-auto shrink-0">
                            <button type="button" (click)="accionPedido(p)"
                              [ngClass]="accionPedidoClase(p)"
                              class="flex-1 sm:flex-none min-h-[44px] px-4 rounded-full text-[13px] whitespace-nowrap transition cursor-pointer">
                              {{ etiquetaAccionPedido(p) }}
                            </button>
                            <button type="button" (click)="alternarDetallePedido(p.id)" [attr.aria-expanded]="abierto"
                              aria-label="Ver detalle del pedido"
                              class="w-11 h-11 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-stone-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0">
                              <svg class="w-4 h-4 transition-transform" [class.rotate-180]="abierto" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"></path></svg>
                            </button>
                          </div>
                        </div>
                      </div>

                      <!-- DETALLE EXPANDIBLE: estado, entrega y acciones reales -->
                      @if (abierto) {
                        <div class="mt-3.5 pt-3.5 border-t border-white/[0.08] space-y-3">
                          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            <div class="rounded-xl bg-white/[0.04] border border-white/[0.07] px-3 py-2.5 min-w-0">
                              <div class="text-[11px] font-mono uppercase tracking-wider text-stone-500">Estado</div>
                              <div class="text-[13px] font-semibold mt-0.5 truncate" [ngClass]="etiquetaEstadoPedido(p).textoClase">{{ etiquetaEstadoCorto(p) }}</div>
                            </div>
                            <div class="rounded-xl bg-white/[0.04] border border-white/[0.07] px-3 py-2.5 min-w-0">
                              <div class="text-[11px] font-mono uppercase tracking-wider text-stone-500">Pedido</div>
                              <div class="text-[13px] font-mono font-semibold text-white mt-0.5 truncate">{{ codigoTransferencia(p) }}</div>
                            </div>
                            <div class="rounded-xl bg-white/[0.04] border border-white/[0.07] px-3 py-2.5 min-w-0">
                              <div class="text-[11px] font-mono uppercase tracking-wider text-stone-500">Total</div>
                              <div class="text-[13px] font-mono font-semibold text-white mt-0.5 truncate">$ {{ p.total_amount.toLocaleString('es-AR') }}</div>
                            </div>
                            <div class="rounded-xl bg-white/[0.04] border border-white/[0.07] px-3 py-2.5 min-w-0">
                              <div class="text-[11px] font-mono uppercase tracking-wider text-stone-500">Entrega</div>
                              <div class="text-[13px] font-semibold text-white mt-0.5 truncate">{{ p.delivery_city || 'Se elige al transferir' }}</div>
                            </div>
                          </div>

                          <p class="text-[11px] font-mono text-stone-500">
                            Creado {{ fmtFecha(p.created_at) }}@if (p.payment_verified_at) { · Pago aprobado {{ fmtFecha(p.payment_verified_at) }} }
                          </p>

                          <div class="flex flex-wrap items-center gap-2">
                            @if (p.status === 'delivered') {
                              <button type="button" (click)="irAGaraje()"
                                class="min-h-[44px] px-3.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/25 text-emerald-300 text-[13px] font-semibold cursor-pointer transition">
                                Actualizar Mi garaje →
                              </button>
                            }
                            <button type="button" (click)="verTimeline(p)"
                              [attr.aria-expanded]="timelineAbierta() === p.id"
                              class="min-h-[44px] px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-stone-200 text-[13px] font-semibold cursor-pointer transition">
                              Línea de tiempo
                            </button>
                            @if (p.status === 'paid' || p.status === 'delivered') {
                              <button type="button" (click)="autorizarReceptorPedido(p)"
                                class="min-h-[44px] px-3.5 rounded-full bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 text-[13px] font-semibold cursor-pointer transition">
                                Receptor
                              </button>
                              <button type="button" (click)="verConstanciaInterna(p)"
                                class="min-h-[44px] px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-stone-200 text-[13px] font-semibold cursor-pointer transition">
                                Constancia
                              </button>
                              <button type="button" (click)="solicitarReembolso(p)"
                                class="min-h-[44px] px-3.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[13px] font-semibold cursor-pointer transition">
                                Reembolso
                              </button>
                            }
                            @if (p.latest_proof_url) {
                              <a [href]="p.latest_proof_url" target="_blank" rel="noopener"
                                class="min-h-[44px] inline-flex items-center px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-stone-200 text-[13px] font-semibold transition">
                                Ver comprobante
                              </a>
                            }
                            @if (solicitudDePedido(p); as solHist) {
                              <button type="button" (click)="alternarHistorial(p.id)"
                                [attr.aria-expanded]="historialPedidoId() === p.id"
                                class="min-h-[44px] px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-stone-200 text-[13px] font-semibold cursor-pointer transition">
                                Historial de cotizaciones · {{ (solHist.cotizaciones?.length ?? 0) }}
                              </button>
                            }
                          </div>

                          @if (timelineAbierta() === p.id) {
                            <div class="pl-3 border-l border-emerald-400/30 space-y-1">
                              @if ((eventos()[p.id] ?? []).length === 0) {
                                <p class="text-[11px] font-mono text-stone-500">Sin eventos registrados todavía.</p>
                              } @else {
                                @for (e of eventos()[p.id] ?? []; track e.id) {
                                  <p class="text-[11px] font-mono text-stone-300">{{ e.created_at | date:'dd/MM HH:mm' }} · {{ e.event_type }}</p>
                                }
                              }
                            </div>
                          }

                          @if (solicitudDePedido(p); as solHist) {
                            @if (historialPedidoId() === p.id) {
                              <div class="space-y-2">
                                @for (c of cotizacionesHistorial(solHist); track c.id) {
                                  <div class="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-white/[0.04] border"
                                    [class.border-amber-400/50]="c.id === p.vendor_quote_id"
                                    [class.border-white/[0.08]]="c.id !== p.vendor_quote_id">
                                    <div class="min-w-0">
                                      <div class="text-[13px] font-bold text-white truncate">{{ marcaLimpia(c.part_brand) || 'Repuesto compatible' }}</div>
                                      <div class="text-[11px] text-stone-400 mt-0.5">{{ c.branch_city || 'Trelew' }} · {{ c.item_condition || 'nuevo' }} · {{ c.created_at | date:'dd/MM HH:mm' }}</div>
                                    </div>
                                    <div class="text-right shrink-0">
                                      <div class="font-mono text-[13px] font-extrabold tabular-nums" [class]="c.id === p.vendor_quote_id ? 'text-amber-300' : 'text-emerald-300'">
                                        $ {{ c.total_amount.toLocaleString('es-AR') }}
                                      </div>
                                      @if (c.id === p.vendor_quote_id) {
                                        <div class="text-[11px] font-black text-amber-400 uppercase tracking-wider">Elegida</div>
                                      }
                                    </div>
                                  </div>
                                }
                              </div>
                            }
                          }
                        </div>
                      }

                      <!-- PAGO INLINE: alias/CBU, ciudad, arancel y comprobante -->
                      @if (abriendoId() === p.id) {
                        <div class="mt-3.5 p-4 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4">
                          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-black/35 border border-amber-400/25">
                            <div class="flex items-center justify-between gap-2">
                              <div class="min-w-0">
                                <div class="text-[11px] font-bold uppercase tracking-wider text-stone-400">Alias para transferir</div>
                                <div class="text-[13px] font-mono font-bold text-white truncate">{{ aliasCbu.alias }}</div>
                              </div>
                              <button type="button" (click)="copiarDato('alias', aliasCbu.alias)"
                                class="min-h-[44px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-amber-300 cursor-pointer shrink-0">
                                {{ datoCopiado() === 'alias' ? '✓ Copiado' : 'Copiar' }}
                              </button>
                            </div>
                            <div class="flex items-center justify-between gap-2">
                              <div class="min-w-0">
                                <div class="text-[11px] font-bold uppercase tracking-wider text-stone-400">CBU</div>
                                <div class="text-[13px] font-mono font-bold text-white truncate">{{ aliasCbu.cbu }}</div>
                              </div>
                              <button type="button" (click)="copiarDato('cbu', aliasCbu.cbu)"
                                class="min-h-[44px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-amber-300 cursor-pointer shrink-0">
                                {{ datoCopiado() === 'cbu' ? '✓ Copiado' : 'Copiar' }}
                              </button>
                            </div>
                            <div class="sm:text-right">
                              <div class="text-[11px] font-bold uppercase tracking-wider text-stone-400">Total a transferir</div>
                              <div class="text-[15px] font-mono font-extrabold text-emerald-300 tabular-nums">$ {{ totalAPagar(p).toLocaleString('es-AR') }}</div>
                            </div>
                          </div>

                          <div class="flex flex-wrap items-center gap-3">
                            <label class="text-[13px] text-stone-300 font-semibold">Ciudad de entrega:</label>
                            <select [value]="ciudadPago()" (change)="cambiarCiudad($any($event.target).value)"
                              aria-label="Ciudad de entrega"
                              class="min-h-[44px] px-3 rounded-xl bg-surface-container-high border border-white/15 text-[13px] text-white outline-none">
                              <option value="Trelew">Trelew</option>
                              <option value="Puerto Madryn">Puerto Madryn</option>
                              <option value="Comodoro Rivadavia">Comodoro Rivadavia</option>
                              <option value="Rawson">Rawson</option>
                              <option value="Gaiman">Gaiman</option>
                            </select>
                            @if (corte()) {
                              <span class="text-[13px] font-mono text-amber-300">Próxima salida: {{ corte()!.windowLabel }} · cierra en {{ restanteCorte() }}</span>
                            }
                          </div>
                          @if (arancelActual()) {
                            <p class="text-[13px] font-mono text-stone-300">Arancel tramo: $ {{ arancelActual()!.total.toLocaleString('es-AR') }} · Total a transferir: <strong class="text-white">$ {{ totalAPagar(p).toLocaleString('es-AR') }}</strong></p>
                          }
                          <div class="flex flex-wrap items-center gap-3">
                            <input type="file" accept="image/*" (change)="onArchivo($event)" aria-label="Comprobante de transferencia" class="min-h-[44px] text-[13px] text-stone-300" />
                            <input [value]="referencia()" (input)="referencia.set($any($event.target).value)" placeholder="N° operación / referencia" aria-label="Número de operación o referencia" class="min-h-[44px] px-3 rounded-xl bg-black/50 border border-white/15 text-[13px] text-white outline-none" />
                            <button type="button" (click)="enviarComprobante(p)" [disabled]="subiendo() || !archivo()"
                              class="min-h-[44px] px-4 rounded-full bg-emerald-400 disabled:opacity-40 text-ink text-[13px] font-extrabold cursor-pointer">
                              {{ subiendo() ? 'Subiendo…' : 'Enviar comprobante' }}
                            </button>
                          </div>
                          @if (errorPago()) {
                            <p class="text-[13px] font-mono text-rose-300">{{ errorPago() }}</p>
                          }
                        </div>
                      }
                    </article>
                  }

                  @if (pedidosRestantes() > 0) {
                    <div class="px-4 py-3.5 text-center bg-white/[0.015]">
                      <button type="button" (click)="mostrarMasPedidos()"
                        class="min-h-[44px] px-4 text-[13px] font-medium text-stone-400 hover:text-white transition cursor-pointer">
                        Ver los {{ pedidosRestantes() }} pedidos anteriores ↓
                      </button>
                    </div>
                  } @else if (pedidosVisibles().length > 8) {
                    <div class="px-4 py-3.5 text-center bg-white/[0.015]">
                      <button type="button" (click)="mostrarMenosPedidos()"
                        class="min-h-[44px] px-4 text-[13px] font-medium text-stone-400 hover:text-white transition cursor-pointer">
                        Mostrar menos ↑
                      </button>
                    </div>
                  }
                </div>
              }
            </section>
          </div>
        }

        <!-- ════════════════════════════════════════════════════════════════ -->
        <!-- VISTA 2b: TRANSFERENCIAS Y PAGOS (lista + detalle en paralelo)   -->
        <!-- ════════════════════════════════════════════════════════════════ -->
        @if (tab() === 'transferencias') {
          <div class="space-y-5">

            <!-- FILTROS POR ESTADO + BUSCADOR -->
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="inline-flex flex-wrap p-1 rounded-full bg-surface-container border border-white/15 shadow-md gap-1">
                <button type="button" (click)="filtroTransferencia.set('all')"
                  [ngClass]="filtroTransferencia() === 'all' ? 'bg-highlight text-ink font-extrabold' : 'text-stone-300 hover:text-white font-bold'"
                  class="min-h-[44px] px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 cursor-pointer transition">
                  Todos ({{ transferenciasPorBusqueda().length }})
                </button>
                <button type="button" (click)="filtroTransferencia.set('accepted')"
                  [ngClass]="filtroTransferencia() === 'accepted' ? 'bg-highlight text-ink font-extrabold' : 'text-stone-300 hover:text-white font-bold'"
                  class="min-h-[44px] px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 cursor-pointer transition">
                  <span class="w-2 h-2 rounded-full bg-sky-400"></span> Aceptados ({{ conteoTransferencia('accepted') }})
                </button>
                <button type="button" (click)="filtroTransferencia.set('checking')"
                  [ngClass]="filtroTransferencia() === 'checking' ? 'bg-highlight text-ink font-extrabold' : 'text-stone-300 hover:text-white font-bold'"
                  class="min-h-[44px] px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 cursor-pointer transition">
                  <span class="w-2 h-2 rounded-full bg-amber-400"></span> Sin aprobar ({{ conteoTransferencia('checking') }})
                </button>
                <button type="button" (click)="filtroTransferencia.set('verified')"
                  [ngClass]="filtroTransferencia() === 'verified' ? 'bg-highlight text-ink font-extrabold' : 'text-stone-300 hover:text-white font-bold'"
                  class="min-h-[44px] px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 cursor-pointer transition">
                  <span class="w-2 h-2 rounded-full bg-emerald-400"></span> Aprobados ({{ conteoTransferencia('verified') }})
                </button>
              </div>

              <div class="relative">
                <svg class="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                <input type="text" [value]="busquedaTransferencia()" (input)="busquedaTransferencia.set($any($event.target).value)"
                  placeholder="Filtrar repuesto..."
                  aria-label="Filtrar transferencias por repuesto o código"
                  class="pl-10 pr-4 min-h-[44px] py-2 rounded-full bg-surface-container border border-white/15 text-xs text-white placeholder:text-stone-400 focus:outline-none focus:border-amber-400 w-56" />
              </div>
            </div>

            <!-- MAESTRO-DETALLE -->
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

              <!-- COLUMNA IZQUIERDA: LISTA AGRUPADA -->
              <section class="lg:col-span-6 buyer-card rounded-3xl overflow-hidden flex flex-col max-h-[820px]">
                <div class="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-2">
                  <span class="text-sm font-extrabold uppercase tracking-wide text-white">Estado de tus compras</span>
                  <span class="text-xs font-mono font-bold text-emerald-200 bg-emerald-500/20 border border-emerald-400/40 px-3 py-1 rounded-full">{{ transferenciasFiltradas().length }} en seguimiento</span>
                </div>

                <div class="overflow-y-auto divide-y divide-white/[0.08]">
                  @for (g of gruposTransferencias(); track g.key) {
                    @if (g.items.length > 0) {
                      <div class="px-5 pt-4 pb-2 bg-white/[0.02] flex items-center justify-between">
                        <span class="flex items-center gap-2 text-xs font-bold uppercase tracking-wider" [ngClass]="g.texto">
                          <span class="w-2 h-2 rounded-full" [ngClass]="g.dot"></span>
                          {{ g.label }}
                        </span>
                        <span class="font-mono text-xs text-stone-400">{{ g.items.length }}</span>
                      </div>

                          @for (p of g.items; track p.id) {
                            @let fotos = fotosTransferencia(p);
                            <button type="button" (click)="seleccionarTransferencia(p)"
                              [ngClass]="transferenciaSel()?.id === p.id ? 'bg-white/[0.09] border-l-2 border-l-amber-400' : 'hover:bg-white/[0.04]'"
                              class="w-full text-left px-5 py-4 flex items-center justify-between gap-4 cursor-pointer transition">
                              <div class="flex items-center gap-4 min-w-0 flex-1">
                                @if (fotos.length > 0) {
                                  <img [src]="fotos[0]" [alt]="tituloTransferencia(p)" (click)="$event.stopPropagation(); abrirVisor(fotos, 0)"
                                    [ngClass]="transferenciaSel()?.id === p.id ? 'border-amber-400' : 'border-white/15'"
                                    class="w-14 h-14 rounded-2xl object-cover border shrink-0 cursor-zoom-in" />
                                } @else {
                              <div class="w-14 h-14 rounded-2xl bg-white/[0.06] border border-white/15 flex items-center justify-center shrink-0">
                                <svg class="w-6 h-6 text-stone-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"></path></svg>
                              </div>
                            }
                            <div class="min-w-0 flex-1">
                              <div class="text-base font-bold text-white leading-snug truncate">{{ tituloTransferencia(p) }}</div>
                              <div class="text-sm text-stone-300 mt-0.5 truncate">{{ codigoTransferencia(p) }} · {{ estadoTransferenciaTextos(p).desc }}</div>
                            </div>
                          </div>
                          <div class="text-right shrink-0">
                            <div class="font-mono text-lg font-bold text-white tabular-nums">$ {{ p.total_amount.toLocaleString('es-AR') }}</div>
                            <div class="text-xs font-bold mt-0.5" [ngClass]="estadoTransferenciaTextos(p).clase">{{ estadoTransferenciaTextos(p).corto }}</div>
                          </div>
                        </button>
                      }
                    }
                  }

                  @if (transferenciasFiltradas().length === 0) {
                    <div class="p-8 text-center text-sm text-stone-300">No hay pedidos con ese filtro.</div>
                  }
                </div>
              </section>

              <!-- COLUMNA DERECHA: DETALLE + STEPPER + TIMELINE + ACCIÓN -->
              <section id="detalle-transferencia" class="lg:col-span-6 buyer-card rounded-3xl overflow-hidden lg:sticky lg:top-6">
                @if (transferenciaSel(); as p) {
                  <div class="p-6 sm:p-7 border-b border-white/[0.08] flex flex-wrap items-start justify-between gap-4">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2.5 flex-wrap">
                        <span class="px-3 py-1 rounded-full text-xs font-extrabold border" [ngClass]="estadoTransferenciaTextos(p).badgeClase">{{ estadoTransferenciaTextos(p).badge }}</span>
                        <span class="text-sm font-medium text-stone-300">{{ codigoTransferencia(p) }}@if (vehiculoTransferencia(p); as v) { · {{ v }} }</span>
                      </div>
                      <h2 class="text-xl sm:text-2xl font-extrabold text-white tracking-tight mt-3 leading-snug">{{ tituloTransferencia(p) }}</h2>
                      <div class="text-sm text-stone-300 mt-1">{{ destinoTransferencia(p) }}</div>
                    </div>
                    <div class="text-right shrink-0">
                      <div class="font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums tracking-tight">$ {{ p.total_amount.toLocaleString('es-AR') }}</div>
                      <div class="text-xs text-stone-400 mt-1">{{ fmtFecha(p.latest_proof_at ?? p.created_at) }}</div>
                    </div>
                  </div>

                  <div class="p-6 sm:p-7 space-y-7">
                    <!-- STEPPER CONECTADO (3 PASOS) -->
                    <div class="flex items-center justify-between gap-2 px-1">
                      <div class="flex items-center gap-2.5">
                        <span class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold bg-sky-400 text-ink">✓</span>
                        <span class="text-sm font-bold text-white">Aceptado</span>
                      </div>
                      <div class="flex-1 h-0.5 mx-2" [ngClass]="estadoTransferencia(p) !== 'accepted' ? 'bg-amber-400/70' : 'bg-white/10'"></div>
                      <div class="flex items-center gap-2.5">
                        <span class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold"
                          [ngClass]="estadoTransferencia(p) === 'verified' ? 'bg-emerald-400 text-ink' : estadoTransferencia(p) === 'checking' ? 'bg-amber-400 text-ink' : 'bg-white/10 text-stone-400'">
                          {{ estadoTransferencia(p) === 'verified' ? '✓' : '2' }}
                        </span>
                        <span class="text-sm font-bold" [ngClass]="estadoTransferencia(p) !== 'accepted' ? 'text-white' : 'text-stone-400'">Transferido</span>
                      </div>
                      <div class="flex-1 h-0.5 mx-2" [ngClass]="estadoTransferencia(p) === 'verified' ? 'bg-emerald-400/70' : 'bg-white/10'"></div>
                      <div class="flex items-center gap-2.5">
                        <span class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold"
                          [ngClass]="estadoTransferencia(p) === 'verified' ? 'bg-emerald-400 text-ink' : 'bg-white/10 text-stone-400'">
                          {{ estadoTransferencia(p) === 'verified' ? '✓' : '3' }}
                        </span>
                        <span class="text-sm font-bold" [ngClass]="estadoTransferencia(p) === 'verified' ? 'text-white' : 'text-stone-400'">Aprobado</span>
                      </div>
                    </div>

                    <!-- LÍNEA DE TIEMPO (EVENTOS REALES DE LA ORDEN) -->
                    <div class="divide-y divide-white/[0.08] border-t border-b border-white/[0.08]">
                      @for (paso of pasosTransferencia(p); track $index) {
                        <div class="py-4 flex items-start gap-4">
                          <span class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 mt-0.5"
                            [ngClass]="paso.hecho ? (paso.alerta ? 'bg-rose-400/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300') : 'bg-amber-400/20 text-amber-300'">
                            {{ paso.hecho ? (paso.alerta ? '✗' : '✓') : '•' }}
                          </span>
                          <div class="min-w-0 flex-1">
                            <div class="flex items-center justify-between gap-2">
                              <span class="text-base font-bold text-white">{{ paso.label }}</span>
                              <span class="font-mono text-xs font-semibold shrink-0"
                                [ngClass]="paso.hecho ? (paso.alerta ? 'text-rose-300' : 'text-emerald-300') : 'text-amber-300'">{{ paso.hora }}</span>
                            </div>
                            @if (paso.detalle) {
                              <div class="text-sm text-stone-300 mt-0.5 leading-snug">{{ paso.detalle }}</div>
                            }
                          </div>
                        </div>
                      }
                      @if (!eventos()[p.id]) {
                        <div class="py-3 text-[11px] font-mono text-stone-400">Cargando seguimiento…</div>
                      }
                    </div>

                    <!-- UNA SOLA ACCIÓN PRINCIPAL -->
                    @if (estadoTransferencia(p) === 'checking' && p.latest_proof_status !== 'rejected' && p.latest_proof_url) {
                      <a [href]="p.latest_proof_url" target="_blank" rel="noopener"
                        class="w-full min-h-[56px] py-4 px-6 rounded-2xl bg-highlight hover:bg-highlightDim text-ink font-extrabold text-base transition flex items-center justify-center gap-2 shadow-lg cursor-pointer">
                        <span>Ver comprobante de transferencia</span>
                        <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6"></path></svg>
                      </a>
                    } @else {
                      <button type="button" (click)="accionTransferencia(p)"
                        [ngClass]="estadoTransferencia(p) === 'checking' ? 'bg-highlight hover:bg-highlightDim' : 'bg-amber-400 hover:bg-amber-300'"
                        class="w-full min-h-[56px] py-4 px-6 rounded-2xl text-ink font-extrabold text-base transition flex items-center justify-center gap-2 shadow-lg cursor-pointer">
                        <span>{{ etiquetaAccionTransferencia(p) }}</span>
                        <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6"></path></svg>
                      </button>
                    }
                  </div>
                } @else {
                  <div class="p-8 text-center text-sm text-stone-300">No hay transferencias en esta vista.</div>
                }
              </section>
            </div>
          </div>
        }

        <!-- ════════════════════════════════════════════════════════════════ -->
        <!-- VISTA 3: MI GARAJE                                               -->
        <!-- ════════════════════════════════════════════════════════════════ -->
        @if (tab() === 'garage') {
          <div class="space-y-5 animate-fadeIn">

            @if (vehiculoActivo(); as auto) {
              <!-- HERO: VEHÍCULO REAL + ODÓMETRO CARGADO POR EL COMPRADOR -->
              <section class="appliance-card rounded-[1.75rem] overflow-hidden">
                <div class="p-5 sm:p-7 flex flex-col lg:flex-row gap-5 lg:gap-7 lg:items-center justify-between">
                  <div class="min-w-0 flex-1 space-y-4">
                    <div class="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-[0.18em] text-stone-400">
                      <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                      Vehículo activo
                    </div>

                    <div class="space-y-2">
                      <h2 class="text-[22px] sm:text-[26px] font-black tracking-tight text-white leading-none">
                        {{ auto.brand }} {{ auto.model }}
                        <span class="text-stone-500 font-bold text-base">{{ auto.year }}</span>
                      </h2>
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="plate-badge">{{ auto.license_plate }}</span>
                        @if (auto.engine_details) {
                          <span class="text-[11px] font-mono text-stone-400 uppercase tracking-wide">{{ auto.engine_details }}</span>
                        }
                        @if (perfilSvc.perfil().uso) {
                          <span class="px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-medium text-stone-300">Uso {{ perfilSvc.perfil().uso }}</span>
                        }
                      </div>
                    </div>

                    <div class="pt-1 space-y-3">
                      @if (perfilSvc.perfil().km != null) {
                        <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
                          <div>
                            <div class="text-[11px] font-mono font-bold uppercase tracking-widest text-stone-500">Odómetro cargado por vos</div>
                            <div class="font-mono text-[30px] sm:text-[34px] font-semibold text-white tabular-nums leading-none mt-1">
                              {{ formatearKm(perfilSvc.perfil().km) }} <span class="text-sm text-stone-400 font-medium">km</span>
                            </div>
                          </div>
                          @if (perfilSvc.alertas() > 0) {
                            <span class="px-2.5 py-1 rounded-full bg-amber-400/15 text-amber-300 text-[11px] font-bold border border-amber-400/25">
                              {{ perfilSvc.alertas() }} {{ perfilSvc.alertas() === 1 ? 'service para revisar' : 'services para revisar' }}
                            </span>
                          }
                        </div>
                      } @else {
                        <p class="text-[13px] text-stone-400 leading-snug max-w-sm">
                          Todavía no cargaste el kilometraje. Con ese dato calculamos cuándo toca cada service.
                        </p>
                      }

                      <div class="flex flex-wrap items-center gap-2">
                        <button type="button" (click)="abrirKmModal()"
                          class="min-h-[44px] px-4 rounded-full bg-highlight hover:bg-highlightDim text-ink text-xs font-extrabold transition cursor-pointer">
                          {{ perfilSvc.perfil().km != null ? 'Actualizar km' : 'Cargar kilometraje' }}
                        </button>
                        <button type="button" (click)="abrirWizard()"
                          class="min-h-[44px] px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-stone-200 text-xs font-bold transition cursor-pointer">
                          {{ perfilSvc.listo() ? 'Revisar perfil' : 'Configurar en 30 seg' }}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div class="relative w-full lg:w-[300px] h-40 sm:h-44 rounded-2xl overflow-hidden shrink-0 border border-white/10 bg-surface-container-low">
                    @if (fotoVehiculo(auto); as foto) {
                      <img [src]="foto" [alt]="auto.brand + ' ' + auto.model" class="w-full h-full object-cover opacity-90" />
                    } @else {
                      <div class="w-full h-full flex items-center justify-center text-stone-600">
                        <svg class="w-14 h-14" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/></svg>
                      </div>
                    }
                    <div class="absolute inset-0 bg-gradient-to-t from-surfaceDeep via-transparent to-transparent"></div>
                    <div class="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                      <span class="text-[11px] font-mono text-stone-300 uppercase tracking-wider truncate">{{ auto.brand }} {{ auto.model }}</span>
                      <span class="text-[11px] font-mono text-stone-400">{{ auto.year }}</span>
                    </div>
                  </div>
                </div>
              </section>

              @if (garajeError()) {
                <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/[0.07] px-4 py-3">
                  <p class="text-xs text-amber-200">Mostramos los últimos datos guardados. No pudimos actualizarlos con el servidor.</p>
                  <button type="button" (click)="recargarGaraje()"
                    class="min-h-[44px] px-3.5 rounded-full bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 text-xs font-bold transition cursor-pointer">
                    Reintentar
                  </button>
                </div>
              }
            } @else if (!garajeCargado()) {
              <section class="appliance-card rounded-[1.75rem] p-5 sm:p-7 animate-pulse" aria-busy="true" aria-label="Cargando tu garaje">
                <div class="h-3 w-32 rounded bg-white/10"></div>
                <div class="h-7 w-64 max-w-full rounded bg-white/10 mt-4"></div>
                <div class="h-9 w-44 max-w-full rounded bg-white/10 mt-3"></div>
                <div class="flex gap-2 mt-5">
                  <div class="h-11 w-40 rounded-full bg-white/10"></div>
                  <div class="h-11 w-36 rounded-full bg-white/10"></div>
                </div>
                <p class="text-[11px] font-mono uppercase tracking-[0.18em] text-stone-500 mt-4">Cargando tu garaje…</p>
              </section>
            } @else if (garajeError()) {
              <section class="appliance-card rounded-[1.75rem] p-6 sm:p-8 space-y-3">
                <div class="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-[0.18em] text-rose-300">
                  <span class="w-1.5 h-1.5 rounded-full bg-rose-400"></span>
                  No pudimos cargar tu garaje
                </div>
                <p class="text-[13px] text-stone-400 leading-relaxed max-w-md">Revisá la conexión y volvé a intentar. Tus datos preventivos siguen guardados en este navegador.</p>
                <button type="button" (click)="recargarGaraje()"
                  class="min-h-[44px] px-4 rounded-full bg-highlight hover:bg-highlightDim text-ink text-xs font-extrabold transition cursor-pointer">
                  Reintentar
                </button>
              </section>
            } @else {
              <section class="appliance-card rounded-[1.5rem] p-6 sm:p-8 space-y-3">
                <div class="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-[0.18em] text-stone-400">
                  <span class="w-1.5 h-1.5 rounded-full bg-stone-500"></span>
                  Garaje vacío
                </div>
                <h2 class="text-xl font-black text-white tracking-tight">Todavía no hay un vehículo</h2>
                <p class="text-[13px] text-stone-400 leading-relaxed max-w-md">
                  Cuando registres tu auto vas a poder cargar el kilometraje, ver cuándo toca cada service y pedir el kit a los mostradores.
                </p>
                <button type="button" (click)="irABuscar()"
                  class="min-h-[44px] px-4 rounded-full bg-highlight hover:bg-highlightDim text-ink text-xs font-extrabold transition cursor-pointer">
                  Buscar un repuesto
                </button>
              </section>
            }

            @if (vehiculoActivo()) {
            <!-- PERFIL PREVENTIVO: SÓLO DATOS QUE CARGÓ EL COMPRADOR -->
            @if (!perfilSvc.listo()) {
              <section class="appliance-card rounded-[1.5rem] p-5 sm:p-6 space-y-4">
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div class="min-w-0">
                    <h3 class="text-sm font-extrabold text-white">Completá tu perfil preventivo</h3>
                    <p class="text-xs text-stone-400 mt-1 max-w-lg">Con 3 datos calculamos los vencimientos de tu auto. Se guardan en este navegador.</p>
                  </div>
                  <span class="font-mono text-[11px] font-bold text-amber-300 tabular-nums">{{ perfilSvc.completitud() }}%</span>
                </div>
                <div class="h-1.5 rounded-full bg-white/10 overflow-hidden" role="progressbar" [attr.aria-valuenow]="perfilSvc.completitud()" aria-valuemin="0" aria-valuemax="100" aria-label="Perfil preventivo completado">
                  <div class="h-full bg-highlight transition-all" [style.width.%]="perfilSvc.completitud()"></div>
                </div>
                <div class="flex flex-wrap gap-2">
                  @for (f of perfilSvc.etiquetaFaltante(); track f) {
                    <span class="px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-[11px] text-stone-300">Falta {{ f }}</span>
                  }
                </div>
                <button type="button" (click)="abrirWizard()"
                  class="min-h-[44px] px-4 rounded-full bg-highlight hover:bg-highlightDim text-ink text-xs font-extrabold transition cursor-pointer">
                  Completar ahora
                </button>
              </section>
            }

            <!-- SALUD DEL VEHÍCULO: SISTEMAS DE MANTENIMIENTO, SÓLO CON REGISTROS REALES -->
            <section class="space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2 px-1">
                <h2 class="text-[11px] font-mono font-bold uppercase tracking-[0.18em] text-stone-400">Salud del vehículo</h2>
                <span class="text-[11px] font-mono text-stone-500">{{ perfilSvc.sistemasConRegistro() }} de {{ perfilSvc.sistemas().length }} sistemas con registro</span>
              </div>

              <div class="appliance-card rounded-[1.5rem] divide-y divide-white/[0.07] overflow-hidden">
                @for (s of perfilSvc.sistemas(); track s.id) {
                  <article class="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-4 hover:bg-white/[0.015] transition">
                    <div class="flex items-center gap-3.5 min-w-0 lg:w-[38%]">
                      <div class="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center text-highlight shrink-0">
                        @switch (s.id) {
                          @case ('aceite') {
                            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3.6c3.2 3.4 6 6.4 6 9.9a6 6 0 11-12 0c0-3.5 2.8-6.5 6-9.9z"/></svg>
                          }
                          @case ('refrigerante') {
                            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M14 14.76V5a2 2 0 10-4 0v9.76a4 4 0 104 0z"/></svg>
                          }
                          @case ('distribucion') {
                            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M10.3 4.3a2 2 0 013.4 0l.6 1a2 2 0 002.3.9l1.2-.3a2 2 0 012.3 2.9l-.6 1a2 2 0 00.4 2.5l.9.8a2 2 0 010 3l-.9.8a2 2 0 00-.4 2.5l.6 1a2 2 0 01-2.3 2.9l-1.2-.3a2 2 0 00-2.3.9l-.6 1a2 2 0 01-3.4 0l-.6-1a2 2 0 00-2.3-.9l-1.2.3a2 2 0 01-2.3-2.9l.6-1a2 2 0 00-.4-2.5l-.9-.8a2 2 0 010-3l.9-.8a2 2 0 00.4-2.5l-.6-1a2 2 0 012.3-2.9l1.2.3a2 2 0 002.3-.9l.6-1z"/><circle cx="12" cy="12" r="2.6"/></svg>
                          }
                          @case ('suspension') {
                            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3v3M9 6h6M9.5 8.5l5 2M9.5 11l5 2M9.5 13.5l5 2M9 15.5h6M12 16v5"/></svg>
                          }
                          @default {
                            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.4"/><path stroke-linecap="round" d="M12 4v3M12 17v3M4 12h3M17 12h3"/></svg>
                          }
                        }
                      </div>
                      <div class="min-w-0">
                        <h3 class="text-[15px] font-bold text-white leading-tight truncate">{{ s.nombre }}</h3>
                        <div class="flex items-center gap-2 mt-1 min-w-0">
                          <span [class]="'px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ' + claseBadgeSistema(s)">{{ etiquetaSistema(s) }}</span>
                          <p class="text-xs text-stone-400 truncate">{{ s.detalle }}</p>
                        </div>
                      </div>
                    </div>

                    <div class="flex-1 max-w-md space-y-1.5">
                      @if (s.estado === 'sin-registro') {
                        <div class="flex items-center justify-between gap-2 text-xs">
                          <span class="text-stone-400 min-w-0 truncate">{{ s.id === 'aceite' && perfilSvc.perfil().ultimoServicePeriodo ? 'Service: ' + etiquetaPeriodo(perfilSvc.perfil().ultimoServicePeriodo) : 'Sin registro de cambio' }}</span>
                        </div>
                        <div class="flex items-center gap-2">
                          <div class="flex-1 h-1 rounded-full bg-white/[0.06]"></div>
                          <span class="font-mono text-[10px] text-stone-500 tabular-nums shrink-0">cada {{ formatearKm(s.intervaloKm) }} km</span>
                        </div>
                      } @else if (s.estado === 'sin-km') {
                        <div class="flex items-center justify-between gap-2 text-xs">
                          <span class="text-amber-300 font-medium min-w-0 truncate">Cambio a los {{ formatearKm(s.ultimoKm) }} km</span>
                        </div>
                        <div class="flex items-center gap-2">
                          <div class="flex-1 h-1 rounded-full bg-white/[0.06]"></div>
                          <span class="font-mono text-[10px] text-stone-500 shrink-0">falta km actual</span>
                        </div>
                      } @else {
                        <div class="flex items-center justify-between gap-2 text-xs">
                          <span [class]="claseTextoRestante(s)" class="min-w-0">{{ textoRestante(s) }}</span>
                        </div>
                        <div class="flex items-center gap-2">
                          <div class="flex-1 h-1 rounded-full bg-white/[0.08] overflow-hidden">
                            <div [class]="'h-full rounded-full transition-all duration-300 ' + claseBarraSistema(s)" [style.width.%]="s.usadoPct"></div>
                          </div>
                          <span class="font-mono text-[10px] text-stone-500 tabular-nums shrink-0"
                            [attr.title]="'Próximo a los ' + formatearKm(s.kmObjetivo) + ' km'"
                            [attr.aria-label]="'Próximo a los ' + formatearKm(s.kmObjetivo) + ' km'">
                            → {{ formatearKm(s.kmObjetivo) }} km
                          </span>
                        </div>
                      }
                    </div>

                    <div class="flex items-center gap-2 shrink-0">
                      <button type="button" (click)="abrirCambio(s.id)"
                        class="min-h-[44px] px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-stone-200 text-xs font-bold transition cursor-pointer">
                        Ya lo cambié
                      </button>
                      <button type="button" (click)="abrirKit(s.id)" [disabled]="!vehiculoActivo()"
                        [class]="'min-h-[44px] px-4 rounded-full text-xs font-extrabold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ' + claseBotonKit(s)">
                        Pedir kit →
                      </button>
                    </div>
                  </article>
                }
              </div>

              <p class="px-1 text-[10px] font-mono text-stone-500 leading-relaxed">
                Los intervalos son de referencia. El mostrador confirma la pieza y el intervalo exacto para tu motor.
              </p>
            </section>
            }

            <!-- ACTIVIDAD REAL DEL VEHÍCULO ACTIVO -->
            @if (vehiculoActivo(); as auto) {
              <section class="appliance-card rounded-[1.5rem] p-5 sm:p-6 space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h2 class="text-[11px] font-mono font-bold uppercase tracking-[0.18em] text-stone-400">Actividad del {{ auto.brand }} {{ auto.model }}</h2>
                  <button type="button" (click)="irACotizacionesDesdeKit()" class="min-h-[44px] px-3 text-xs font-bold text-amber-300 hover:text-amber-200 transition cursor-pointer">Ver cotizaciones →</button>
                </div>
                <div class="grid grid-cols-3 gap-3">
                  <div class="rounded-2xl bg-white/[0.04] border border-white/[0.08] px-4 py-3.5">
                    <div class="font-mono text-[22px] font-semibold text-white tabular-nums leading-none">{{ solicitudesDelVehiculo(auto.id) }}</div>
                    <div class="text-[11px] text-stone-400 mt-1.5">Solicitudes enviadas</div>
                  </div>
                  <div class="rounded-2xl bg-white/[0.04] border border-white/[0.08] px-4 py-3.5">
                    <div class="font-mono text-[22px] font-semibold text-white tabular-nums leading-none">{{ respuestasDelVehiculo(auto.id) }}</div>
                    <div class="text-[11px] text-stone-400 mt-1.5">Respuestas recibidas</div>
                  </div>
                  <div class="rounded-2xl bg-white/[0.04] border border-white/[0.08] px-4 py-3.5">
                    <div class="font-mono text-[22px] font-semibold text-white tabular-nums leading-none">{{ pedidosDelVehiculo(auto.id) }}</div>
                    <div class="text-[11px] text-stone-400 mt-1.5">Pedidos generados</div>
                  </div>
                </div>
                <p class="text-[10px] font-mono text-stone-500">El perfil preventivo se guarda en este navegador, por comprador.</p>
              </section>
            }

            <!-- OTROS VEHÍCULOS DEL GARAJE (DATOS REALES) -->
            @if (vehiculos().length > 1) {
              <section class="space-y-2.5">
                <h2 class="px-1 text-[11px] font-mono font-bold uppercase tracking-[0.18em] text-stone-400">Otros vehículos</h2>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  @for (v of vehiculos(); track v.id) {
                    @if (v.id !== vehiculoActivo()?.id) {
                      <article class="appliance-card rounded-2xl p-4 flex items-center justify-between gap-3">
                        <div class="min-w-0">
                          <div class="text-sm font-bold text-white truncate">{{ v.brand }} {{ v.model }} <span class="text-stone-500 font-medium">{{ v.year }}</span></div>
                          <div class="flex items-center gap-2 mt-1.5">
                            <span class="plate-badge">{{ v.license_plate }}</span>
                            <span class="text-[11px] font-mono text-stone-500">{{ solicitudesDelVehiculo(v.id) }} pedidos</span>
                          </div>
                        </div>
                        <button type="button" (click)="filtrarPorVehiculo(v.id); tab.set('cotizaciones')"
                          class="min-h-[44px] px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-xs font-bold text-stone-200 transition cursor-pointer shrink-0">
                          Ver
                        </button>
                      </article>
                    }
                  }
                </div>
              </section>
            }
          </div>
        }

        <!-- ════════════════════════════════════════════════════════════════ -->
        <!-- VISTA 4: PERMISOS DE TALLER                                      -->
        <!-- ════════════════════════════════════════════════════════════════ -->
        @if (tab() === 'permisos') {
          <div class="space-y-4">
            <section class="buyer-card rounded-3xl p-6 text-stone-100 space-y-4">
              <div>
                <h2 class="text-base font-extrabold text-white">Permiso temporal a mecánico</h2>
                <p class="text-xs text-stone-400 mt-1">Autorizá a un taller habilitado a armar listas de repuestos para tu vehículo durante 72 horas.</p>
              </div>
              @if (vehiculos().length && mecanicos().length) {
                <div class="flex flex-wrap items-center gap-3">
                  <select #vehSel aria-label="Vehículo a autorizar" class="min-h-[44px] px-3 rounded-xl bg-surface-container-high border border-white/15 text-xs text-white outline-none">
                    @for (v of vehiculos(); track v.id) {
                      <option [value]="v.id">{{ v.license_plate }} · {{ v.brand }} {{ v.model }}</option>
                    }
                  </select>
                  <select #mecSel aria-label="Mecánico a autorizar" class="min-h-[44px] px-3 rounded-xl bg-surface-container-high border border-white/15 text-xs text-white outline-none">
                    @for (m of mecanicos(); track m.id) {
                      <option [value]="m.id">{{ m.full_name }}{{ m.business_name ? ' (' + m.business_name + ')' : '' }}</option>
                    }
                  </select>
                  <button type="button" (click)="habilitarMecanico(vehSel.value, mecSel.value)"
                    class="min-h-[44px] px-5 rounded-full bg-amber-400 hover:bg-amber-300 text-ink text-xs font-extrabold cursor-pointer transition">
                    Habilitar 72 hs
                  </button>
                </div>
              }
            </section>

            @for (auth of autorizaciones(); track auth.id) {
              <section class="buyer-card rounded-2xl px-6 py-4 text-stone-100 flex items-center justify-between gap-4">
                <div>
                  <div class="text-sm font-bold text-white">Autorización {{ auth.status.toUpperCase() }}</div>
                  <div class="text-xs font-mono text-stone-400">Vence {{ auth.expires_at | date:'dd/MM HH:mm' }}</div>
                </div>
                @if (auth.status === 'active') {
                  <button type="button" (click)="revocarPermiso(auth.id)" class="min-h-[44px] px-4 rounded-full bg-rose-500/20 text-rose-200 border border-rose-500/40 text-xs font-bold cursor-pointer">
                    Revocar
                  </button>
                }
              </section>
            }
          </div>
          }

      </main>

      <!-- ════════════════════════════════════════════════════════════════ -->
      <!-- SEGUIMIENTO EN VIVO: MAPA REAL DEL PEDIDO ACREDITADO              -->
      <!-- ════════════════════════════════════════════════════════════════ -->
      @if (seguimiento(); as seg) {
        <div class="fixed inset-0 z-[90] overflow-y-auto" style="background:radial-gradient(ellipse 90% 80% at 50% 10%, var(--m3-surface-container-highest) 0%, var(--m3-surface-container-high) 55%, var(--m3-surface-container) 100%)">
          <div class="min-h-full max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">

            <!-- Barra superior: volver + identificación -->
            <div class="flex flex-wrap items-center justify-between gap-3">
              <button type="button" (click)="cerrarSeguimiento()"
                class="min-h-[44px] px-5 py-3 rounded-full bg-surface-container hover:bg-surface-container-highest text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer transition border border-white/15 shadow-lg">
                <span aria-hidden="true">←</span>
                <span>Volver a Transferencias</span>
              </button>
              <div class="flex flex-wrap items-center gap-2">
                <span class="px-3.5 py-2 rounded-full bg-surface-container text-emerald-300 text-[11px] font-mono font-bold border border-emerald-400/40 shadow">✓ Pago acreditado</span>
                <span class="px-3.5 py-2 rounded-full bg-surface-container text-amber-300 text-[11px] font-mono font-bold border border-amber-400/40 shadow">#TB-{{ seg.id.slice(0, 4).toUpperCase() }}</span>
              </div>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">

              <!-- MAPA EN VIVO -->
              <div class="lg:col-span-7 space-y-3">
                <div class="buyer-card rounded-3xl p-2 relative overflow-hidden shadow-2xl">
                  <!-- Estado en vivo flotante -->
                  <div class="absolute top-4 left-4 right-4 z-20 flex items-start justify-between gap-2 pointer-events-none">
                    <div class="pointer-events-auto flex items-center gap-2.5 bg-black/85 backdrop-blur px-4 py-2.5 rounded-2xl border border-white/15 shadow-xl">
                      <span class="relative flex h-2.5 w-2.5 shrink-0">
                        <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400"></span>
                      </span>
                      <div class="min-w-0">
                        <div class="text-[10px] text-stone-400 font-mono uppercase tracking-wider">Envío en vivo</div>
                        <div class="text-sm font-bold text-white truncate">{{ faseSeguimiento() }}</div>
                      </div>
                    </div>
                    <div class="pointer-events-auto hidden sm:block bg-black/85 backdrop-blur px-3.5 py-2.5 rounded-2xl border border-white/15 text-[11px] font-mono text-stone-300 shadow-xl">
                      Auto cada 10 s
                    </div>
                  </div>

                  <!-- Viewport Leaflet -->
                  <div class="relative w-full h-[420px] sm:h-[470px] rounded-2xl overflow-hidden bg-neutral-900">
                    <div id="mapaSeguimiento" class="absolute inset-0 z-0"></div>
                    <div class="absolute bottom-3 left-3 right-3 z-20 bg-black/85 backdrop-blur border border-white/10 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-stone-300 shadow-xl">
                      <span>Trelew → {{ ciudadSeguimiento() }}</span>
                      <span class="text-amber-300 font-bold">{{ faseSeguimiento() }}</span>
                    </div>
                  </div>
                </div>
                <p class="text-[11px] font-mono text-stone-400 px-1 leading-relaxed">
                  Trayecto estimado por ruta (Ruta 2 / Ruta 3). La posición del repartidor avanza según el estado real de cada tramo del envío.
                </p>
              </div>

              <!-- ESTADO POR TRAMOS (datos reales) -->
              <div class="lg:col-span-5 space-y-3">
                <div class="buyer-card rounded-3xl p-5 sm:p-6 text-stone-100 space-y-4 shadow-xl">
                  <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="text-[10px] font-bold uppercase tracking-wider text-stone-400">Pedido</div>
                      <h2 class="text-lg font-extrabold text-white truncate">{{ tituloTransferencia(seg) }}</h2>
                      <p class="text-xs text-stone-400 mt-0.5">$ {{ seg.total_amount.toLocaleString('es-AR') }}</p>
                    </div>
                    <span class="px-3 py-1.5 rounded-full bg-emerald-400/15 text-emerald-300 border border-emerald-400/40 text-[11px] font-bold shrink-0">✓ Acreditado</span>
                  </div>

                  @if (segCargando()) {
                    <p class="text-xs font-mono text-stone-400">Cargando tramos del envío…</p>
                  }
                  @if (segError()) {
                    <p class="text-xs font-mono text-rose-300">{{ segError() }}</p>
                  }

                  <div class="space-y-2">
                    @for (t of tramosSeg(); track t.id; let i = $index) {
                      <div class="p-3.5 rounded-2xl bg-black/40 border border-white/10 flex items-start gap-3">
                        <div class="w-8 h-8 rounded-xl shrink-0 flex items-center justify-center text-[11px] font-black font-mono"
                          [class]="etiquetaTramo(t, i + 1).hecho ? 'bg-emerald-400 text-ink' : etiquetaTramo(t, i + 1).enCurso ? 'bg-amber-400 text-ink' : 'bg-white/10 text-stone-300'">
                          {{ etiquetaTramo(t, i + 1).hecho ? '✓' : i + 1 }}
                        </div>
                        <div class="min-w-0 flex-1">
                          <div class="text-xs font-bold text-white leading-snug">{{ etiquetaTramo(t, i + 1).titulo }}</div>
                          <div class="text-[11px] font-mono mt-1"
                            [class]="etiquetaTramo(t, i + 1).hecho ? 'text-emerald-300' : etiquetaTramo(t, i + 1).enCurso ? 'text-amber-300' : 'text-stone-400'">
                            {{ etiquetaTramo(t, i + 1).estado }}@if (etiquetaTramo(t, i + 1).hora) { · {{ etiquetaTramo(t, i + 1).hora }} }
                          </div>
                        </div>
                      </div>
                    }
                    @if (!tramosSeg().length && !segCargando()) {
                      <div class="p-4 rounded-2xl bg-black/40 border border-white/10 text-xs font-mono text-stone-400">
                        Sin tramos de envío para este pedido.
                      </div>
                    }
                  </div>

                  <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
                    <span class="text-[11px] font-mono text-stone-400">
                      @if (segActualizado(); as t) {
                        Última actualización: {{ t | date: 'HH:mm:ss' }}
                      } @else {
                        Sin actualizar aún
                      }
                    </span>
                    <button type="button" (click)="refrescarTramos()"
                      class="min-h-[44px] px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 text-xs font-bold text-white cursor-pointer transition">
                      Actualizar ahora
                    </button>
                  </div>
                </div>

                <!-- Entrega -->
                <div class="buyer-card rounded-3xl p-5 text-stone-100 space-y-2 shadow-xl">
                  <div class="text-[10px] font-bold uppercase tracking-wider text-stone-400">Entrega</div>
                  <div class="text-sm font-extrabold text-white">{{ ciudadSeguimiento() }}</div>
                  <p class="text-[11px] font-mono text-stone-400 leading-relaxed">
                    @if (seg.delivery_city) {
                      Ciudad de entrega cargada en el pedido.
                    } @else {
                      Sin ciudad cargada en el pedido · entrega local en Trelew.
                    }
                  </p>
                </div>
              </div>

            </div>
          </div>
        </div>
      }

      <!-- ════════════════════════════════════════════════════════════════ -->
      <!-- CONFIRMACIÓN: COMPROBANTE ENVIADO (datos reales del pedido)       -->
      <!-- ════════════════════════════════════════════════════════════════ -->
      @if (checkoutConfirmado(); as co) {
        <div class="fixed inset-0 z-[95] overflow-y-auto" style="background:radial-gradient(ellipse 90% 80% at 50% 10%, var(--m3-surface-container-highest) 0%, var(--m3-surface-container-high) 55%, var(--m3-surface-container) 100%)">

          <!-- Header minimalista -->
          <header class="w-full px-4 sm:px-8 pt-6 pb-3">
            <div class="max-w-[860px] mx-auto flex items-center justify-between gap-3">
              <button type="button" (click)="volverComprobanteCheckout()"
                class="min-h-[44px] px-4 py-3 rounded-full bg-surface-container hover:bg-black text-stone-200 hover:text-white border border-white/15 text-xs font-bold transition flex items-center gap-1.5 shadow-md cursor-pointer">
                <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"></path></svg>
                <span>Pago</span>
              </button>
              <div class="flex items-center gap-2.5">
                <div class="w-9 h-9 rounded-xl bg-surface-container p-1 border border-white/15 flex items-center justify-center overflow-hidden shrink-0">
                  <img src="/hoy-mark.png" alt="Hoy Repuestos" class="w-full h-full object-contain rounded-lg" />
                </div>
                <span class="text-sm font-extrabold text-white tracking-tight">Hoy Repuestos</span>
              </div>
              @if (vehiculoActivo(); as auto) {
                <div class="hidden sm:flex px-3.5 py-2 rounded-full bg-surface-container border border-white/15 text-[11px] font-mono font-bold text-stone-200 shadow-md">
                  {{ auto.brand }} {{ auto.model }}
                </div>
              }
            </div>
          </header>

          <!-- Contenido centrado -->
          <main class="px-4 sm:px-8 py-6 flex items-start justify-center">
            <div class="w-full max-w-[780px] buyer-card rounded-[2rem] p-6 sm:p-10 space-y-8 text-stone-100">

              <!-- Hero de confirmación -->
              <div class="text-center space-y-4">
                <div class="w-16 h-16 mx-auto rounded-full bg-emerald-500/20 border-2 border-emerald-400/60 text-emerald-300 flex items-center justify-center shadow-[0_0_32px_rgba(52,211,153,0.28)]">
                  <svg class="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.8"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"></path></svg>
                </div>
                <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-mono text-[11px] font-extrabold uppercase tracking-wider">
                  Pedido #TB-{{ co.orden.id.slice(0, 4).toUpperCase() }} · Comprobante enviado
                </div>
                <h1 class="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">¡Listo! Recibimos tu comprobante</h1>
                <p class="text-sm sm:text-base text-stone-300 leading-relaxed max-w-xl mx-auto">
                  El equipo revisa tu transferencia. En cuanto el administrador la aprueba, se habilita el <strong class="text-white">seguimiento en vivo</strong> y sale la moto.
                </p>
              </div>

              <!-- Resumen del pedido (datos reales) -->
              <div class="border-y border-white/10 py-6 space-y-4">
                <div class="flex items-center justify-between gap-4">
                  <div class="flex items-center gap-4 min-w-0">
                    @if (co.fotos.length > 0) {
                      <img [src]="co.fotos[0]" [alt]="co.titulo" (click)="abrirVisor(co.fotos, 0)" class="w-14 h-14 rounded-xl object-cover border border-white/15 shrink-0 cursor-zoom-in" />
                    } @else {
                      <div class="w-14 h-14 rounded-xl bg-white/10 border border-white/15 shrink-0 flex items-center justify-center text-xl">📦</div>
                    }
                    <div class="min-w-0">
                      <div class="text-base font-extrabold text-white truncate">{{ co.titulo }}</div>
                      <div class="text-sm text-stone-300 mt-0.5 truncate">{{ co.detalle }}</div>
                    </div>
                  </div>
                  <div class="text-right shrink-0">
                    <div class="text-xs font-mono uppercase tracking-wider text-stone-400">Transferido</div>
                    <div class="font-mono text-2xl font-extrabold text-emerald-400 tabular-nums">$ {{ co.monto.toLocaleString('es-AR') }}</div>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-white/[0.07] text-sm">
                  <div class="min-w-0">
                    <div class="text-xs font-mono uppercase tracking-wider text-stone-400">Comprobante adjunto</div>
                    <div class="mt-1 font-semibold text-white flex items-center gap-2">
                      <span class="truncate">{{ co.archivo }}</span>
                      <span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold shrink-0">✓ Recibido</span>
                    </div>
                  </div>
                  <div class="min-w-0">
                    <div class="text-xs font-mono uppercase tracking-wider text-stone-400">Envío programado</div>
                    <div class="mt-1 font-semibold text-white truncate">{{ etiquetaLugarEnvio() }} ({{ distanciaLugarEnvio() }}) · {{ co.tanda }}</div>
                  </div>
                </div>
              </div>

              <!-- Qué pasa ahora -->
              <div class="space-y-4">
                <div class="text-xs font-mono uppercase tracking-wider text-stone-400 font-bold">Qué pasa ahora</div>
                <ol class="space-y-3.5">
                  <li class="flex items-start gap-3.5">
                    <span class="w-7 h-7 rounded-full bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 flex items-center justify-center text-xs font-extrabold shrink-0 mt-0.5">✓</span>
                    <div class="flex-1 flex flex-wrap items-baseline justify-between gap-2">
                      <span class="text-base font-bold text-white">Comprobante recibido</span>
                      <span class="text-xs font-mono font-bold text-emerald-300">Listo · {{ co.hora }}</span>
                    </div>
                  </li>
                  <li class="flex items-start gap-3.5">
                    <span class="w-7 h-7 rounded-full bg-amber-400/20 border border-amber-400/60 text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                      <span class="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse"></span>
                    </span>
                    <div class="flex-1 flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <div class="text-base font-bold text-amber-200">Aprobación del administrador</div>
                        <div class="text-sm text-stone-300 mt-0.5">Revisamos la acreditación en cuenta. Al aprobarse se habilita el seguimiento.</div>
                      </div>
                      <span class="text-xs font-mono font-bold text-amber-300">En curso</span>
                    </div>
                  </li>
                  <li class="flex items-start gap-3.5">
                    <span class="w-7 h-7 rounded-full bg-white/[0.06] border border-white/15 text-stone-400 flex items-center justify-center text-xs font-mono font-bold shrink-0 mt-0.5">3</span>
                    <div class="flex-1 flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <div class="text-base font-semibold text-stone-300">Aviso y despacho en moto</div>
                        <div class="text-sm text-stone-400 mt-0.5">Te avisamos en el panel ni bien salga hacia tu destino.</div>
                      </div>
                      <span class="text-xs font-mono text-stone-400">{{ co.tanda }}</span>
                    </div>
                  </li>
                </ol>
              </div>

              <!-- Acciones -->
              <div class="pt-2 flex flex-col sm:flex-row items-center gap-3.5">
                <button type="button" (click)="verEstadoCheckout()"
                  class="w-full sm:flex-1 min-h-[48px] py-4 px-6 rounded-2xl bg-amber-400 hover:bg-amber-300 text-ink font-extrabold text-base shadow-xl shadow-amber-500/15 transition flex items-center justify-center gap-2 cursor-pointer">
                  <span>Ver estado en Transferencias</span>
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6"></path></svg>
                </button>
              </div>
              <p class="text-center text-[11px] font-mono text-stone-400 leading-relaxed">
                El mapa en vivo del repartidor se habilita cuando el administrador aprueba la transferencia.
              </p>

              <p class="text-center text-xs text-stone-400 flex flex-wrap items-center justify-center gap-x-1.5">
                <span>¿Subiste otro archivo por error?</span>
                <button type="button" (click)="volverComprobanteCheckout()" class="inline-flex items-center min-h-[44px] px-2 text-amber-300 hover:text-amber-200 font-semibold underline underline-offset-4 cursor-pointer">Volver a cambiar comprobante</button>
                <span>antes de la aprobación.</span>
              </p>

            </div>
          </main>
        </div>
      }

    </div>
  </div>

  <!-- DOCK INFERIOR MÓVIL (mismos datos reales que Desktop, solo < md) -->
  <div class="md:hidden fixed inset-x-0 bottom-0 z-40 px-2.5 pb-2" style="padding-bottom: max(0.5rem, env(safe-area-inset-bottom));">
    <nav class="max-w-md mx-auto rounded-full bg-surface/95 backdrop-blur-xl border border-white/15 shadow-2xl px-1.5 pt-1.5 pb-1 flex items-center justify-between gap-0.5 text-white" aria-label="Navegación comprador">
      <button type="button" (click)="confirmandoEnvio.set(null); detalleMovilAbierto.set(false); tab.set('cotizaciones')"
        class="flex-1 min-w-0 py-1.5 min-h-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition"
        [class]="tab() === 'cotizaciones' ? 'text-amber-400 font-bold bg-white/[0.08]' : 'text-stone-300'">
        <span class="relative inline-flex mt-0.5">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2"></path></svg>
          @if (solicitudesPorElegir().length) {
            <span class="absolute -top-2 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-amber-400 text-ink text-[8.5px] font-black leading-[14px] text-center ring-1 ring-surface">{{ solicitudesPorElegir().length }}</span>
          }
        </span>
        <span class="text-[9.5px] leading-none whitespace-nowrap">Cotizar</span>
      </button>

      <button type="button" (click)="confirmandoEnvio.set(null); irAGaraje()"
        class="flex-1 min-w-0 py-1.5 min-h-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition"
        [class]="tab() === 'garage' ? 'text-amber-400 font-bold bg-white/[0.08]' : 'text-stone-300'">
        <svg class="w-4 h-4 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M8 17h8M5 11l1.5-4.5A2 2 0 018.4 5h7.2a2 2 0 011.9 1.5L19 11M4 11h16v6a1 1 0 01-1 1h-1a1 1 0 01-1-1v-1H7v1a1 1 0 01-1 1H5a1 1 0 01-1-1v-6z"></path></svg>
        <span class="text-[9.5px] leading-none whitespace-nowrap">Garaje</span>
      </button>

      <button type="button" (click)="irABuscar()"
        class="px-3.5 py-1.5 min-h-[44px] rounded-full bg-amber-400 text-ink font-extrabold flex flex-col items-center justify-center gap-0.5 shadow-lg cursor-pointer active:scale-95 transition shrink-0">
        <span class="text-sm leading-none font-black">+</span>
        <span class="text-[9.5px] leading-none whitespace-nowrap">Solicitar</span>
      </button>

      <button type="button" (click)="confirmandoEnvio.set(null); tab.set('transferencias')"
        class="flex-1 min-w-0 py-1.5 min-h-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition"
        [class]="tab() === 'transferencias' ? 'text-amber-400 font-bold bg-white/[0.08]' : 'text-stone-300'">
        <span class="relative inline-flex mt-0.5">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"></path></svg>
          @if (conteoTransferencia('accepted') + conteoTransferencia('checking') > 0) {
            <span class="absolute -top-2 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-emerald-400 text-ink text-[8.5px] font-black leading-[14px] text-center ring-1 ring-surface">{{ conteoTransferencia('accepted') + conteoTransferencia('checking') }}</span>
          }
        </span>
        <span class="text-[9.5px] leading-none whitespace-nowrap">Pagos</span>
      </button>

      <button type="button" (click)="confirmandoEnvio.set(null); tab.set('pedidos')"
        class="flex-1 min-w-0 py-1.5 min-h-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition"
        [class]="tab() === 'pedidos' ? 'text-amber-400 font-bold bg-white/[0.08]' : 'text-stone-300'">
        <span class="relative inline-flex mt-0.5">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10"></path></svg>
          @if (pedidosPendientes().length) {
            <span class="absolute -top-2 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-amber-400 text-ink text-[8.5px] font-black leading-[14px] text-center ring-1 ring-surface">{{ pedidosPendientes().length }}</span>
          }
        </span>
        <span class="text-[9.5px] leading-none whitespace-nowrap">Pedidos</span>
      </button>
    </nav>
  </div>

  <!-- VISOR DE FOTO GRANDE (Steve Jobs UX: foco total con navegación) -->
  @if (visorFotos(); as v) {
    <div class="fixed inset-0 z-[100] flex flex-col bg-black/95 backdrop-blur-sm overflow-hidden animate-in fade-in duration-200">
      <div class="flex items-center justify-between p-4 sm:p-6 text-white">
        <div class="min-w-0">
          <div class="text-[11px] font-mono uppercase tracking-widest text-amber-400 font-black">Vista de inspección real</div>
          <div class="text-sm font-bold truncate">Confirmá los detalles antes de pagar · {{ v.index + 1 }} de {{ v.urls.length }}</div>
        </div>
        <button type="button" (click)="visorFotos.set(null)"
          class="w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center transition cursor-pointer"
          aria-label="Cerrar vista de foto">
          <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
        </button>
      </div>

      <div class="flex-1 relative flex items-center justify-center p-4 sm:p-10 group">
        @if (v.urls.length > 1) {
          <button type="button" (click)="retrocederFoto()" 
            class="absolute left-4 z-10 w-12 h-12 rounded-full bg-black/20 hover:bg-black/50 border border-white/10 flex items-center justify-center text-white transition-opacity opacity-0 group-hover:opacity-100 cursor-pointer">
            <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/></svg>
          </button>
          <button type="button" (click)="avanzarFoto()" 
            class="absolute right-4 z-10 w-12 h-12 rounded-full bg-black/20 hover:bg-black/50 border border-white/10 flex items-center justify-center text-white transition-opacity opacity-0 group-hover:opacity-100 cursor-pointer">
            <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
          </button>
        }
        
        <img [src]="v.urls[v.index]" alt="Foto ampliada del repuesto" 
             class="max-w-full max-h-full object-contain rounded-2xl shadow-[0_0_80px_rgba(0,0,0,0.8)] border border-white/5 animate-in zoom-in-95 duration-300" />
      </div>

      <div class="p-6 bg-gradient-to-t from-black to-transparent flex flex-col items-center gap-6">
        @if (v.urls.length > 1) {
          <div class="flex items-center gap-2.5 overflow-x-auto max-w-full px-4 pb-2 no-scrollbar">
            @for (url of v.urls; track url; let idx = $index) {
              <button type="button" (click)="visorFotos.set({ urls: v.urls, index: idx })"
                class="relative w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition-all"
                [class.border-amber-400]="idx === v.index" [class.border-white/10]="idx !== v.index"
                [class.opacity-50]="idx !== v.index" [class.scale-90]="idx !== v.index">
                <img [src]="url" alt="Miniatura" class="w-full h-full object-cover" />
              </button>
            }
          </div>
        }
        <p class="text-[11px] font-mono text-stone-500 uppercase tracking-widest">
          Esta es la foto real del mostrador del vendedor
        </p>
      </div>
    </div>
  }

  <!-- MODAL ODÓMETRO (dato real cargado por el comprador) -->
  @if (kmModalAbierto()) {
    <div class="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-5"
      (click)="kmModalAbierto.set(false)" role="presentation">
      <section class="w-full max-w-md appliance-card rounded-[1.5rem] p-5 sm:p-6 space-y-4 my-auto" role="dialog" aria-modal="true" aria-labelledby="km-modal-title"
        (click)="$event.stopPropagation()">
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-highlight">Odómetro</div>
            <h3 id="km-modal-title" class="text-lg font-extrabold text-white mt-0.5">Actualizar kilometraje</h3>
          </div>
          <button type="button" (click)="kmModalAbierto.set(false)" aria-label="Cerrar"
            class="w-11 h-11 -mr-1 flex items-center justify-center rounded-full bg-white/[0.06] text-stone-300 hover:text-white cursor-pointer">✕</button>
        </div>
        <div class="space-y-2">
          <label for="km-actual" class="block text-xs font-medium text-stone-300">Escribí el número que ves en el tablero:</label>
          <input id="km-actual" type="number" inputmode="numeric" min="0" [value]="kmInput()" (input)="kmInput.set($any($event.target).value)"
            class="w-full min-h-[52px] px-4 rounded-2xl bg-surface-dim border border-white/20 focus:border-highlight font-mono text-xl font-extrabold text-white text-center outline-none" />
        </div>
        <button type="button" (click)="guardarKm()" [disabled]="kmInput() === ''"
          class="w-full min-h-[52px] rounded-full bg-highlight hover:bg-highlightDim disabled:opacity-40 text-ink text-sm font-extrabold transition cursor-pointer">
          Guardar kilometraje
        </button>
      </section>
    </div>
  }

  <!-- MODAL PERFIL PREVENTIVO: 3 PREGUNTAS (TYPEFORM) -->
  @if (perfilSvc.abierto()) {
    <div class="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-5 overflow-y-auto"
      (click)="cerrarWizard()" role="presentation">
      <section class="w-full max-w-md appliance-card rounded-[1.5rem] p-5 sm:p-6 space-y-5 my-auto" role="dialog" aria-modal="true" aria-labelledby="wizard-title"
        (click)="$event.stopPropagation()">
        <div class="flex items-center justify-between gap-3">
          <span class="text-[11px] font-mono font-bold tracking-[0.12em] uppercase text-highlight">Pregunta {{ wizardPaso() }} de 3</span>
          <button type="button" (click)="cerrarWizard()" aria-label="Cerrar"
            class="w-11 h-11 -mr-1 flex items-center justify-center rounded-full bg-white/[0.06] text-stone-300 hover:text-white cursor-pointer">✕</button>
        </div>
        <div class="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
          <div class="h-full bg-highlight transition-all duration-200" [style.width.%]="wizardPaso() * 33.3"></div>
        </div>

        @if (wizardPaso() === 1) {
          <div class="space-y-4">
            <h3 id="wizard-title" class="text-lg font-extrabold text-white leading-snug">¿Cuántos kilómetros tiene hoy tu {{ vehiculoActivo()?.model || 'auto' }}?</h3>
            <div class="grid grid-cols-2 gap-2.5">
              @for (r of rangosKm; track r.etiqueta) {
                <button type="button" (click)="perfilSvc.setKm(r.km)"
                  [class]="rangoSeleccionado(r.km) ? 'min-h-[48px] p-3 rounded-2xl bg-highlight/15 border border-highlight text-sm font-mono font-bold text-highlight cursor-pointer' : 'min-h-[48px] p-3 rounded-2xl bg-white/[0.06] border border-white/15 hover:border-highlight/60 text-sm font-mono font-bold text-white cursor-pointer transition'">
                  {{ r.etiqueta }}
                </button>
              }
            </div>
            <div class="space-y-2">
              <label for="wizard-km" class="block text-xs font-medium text-stone-300">O escribí el número exacto:</label>
              <input id="wizard-km" type="number" inputmode="numeric" min="0" [value]="perfilSvc.draft().km"
                (input)="perfilSvc.setKm($any($event.target).value)"
                class="w-full min-h-[52px] px-4 rounded-2xl bg-surface-dim border border-white/20 focus:border-highlight font-mono text-xl font-extrabold text-white text-center outline-none" />
            </div>
          </div>
        }

        @if (wizardPaso() === 2) {
          <div class="space-y-4">
            <h3 class="text-lg font-extrabold text-white leading-snug">¿Cuándo fue el último cambio de aceite y filtros?</h3>
            <div class="space-y-2">
              @for (p of periodosService; track p.valor) {
                <button type="button" (click)="perfilSvc.setPeriodo(p.valor)"
                  [class]="perfilSvc.draft().periodo === p.valor ? 'w-full min-h-[48px] text-left px-4 rounded-2xl bg-highlight/15 border border-highlight text-sm font-semibold text-highlight cursor-pointer' : 'w-full min-h-[48px] text-left px-4 rounded-2xl bg-white/[0.06] border border-white/15 hover:border-highlight/60 text-sm font-semibold text-white cursor-pointer transition'">
                  {{ p.etiqueta }}
                </button>
              }
            </div>
            <div class="space-y-2">
              <label for="wizard-service" class="block text-xs font-medium text-stone-300">Si lo sabés, a qué kilometraje:</label>
              <input id="wizard-service" type="number" inputmode="numeric" min="0" placeholder="Opcional" [value]="perfilSvc.draft().service"
                (input)="perfilSvc.setService($any($event.target).value)"
                class="w-full min-h-[52px] px-4 rounded-2xl bg-surface-dim border border-white/20 focus:border-highlight font-mono text-lg font-bold text-white text-center outline-none placeholder:text-stone-600" />
            </div>
          </div>
        }

        @if (wizardPaso() === 3) {
          <div class="space-y-4">
            <h3 class="text-lg font-extrabold text-white leading-snug">¿Cómo usás el auto la mayor parte del tiempo?</h3>
            <div class="space-y-2">
              @for (u of usosVehiculo; track u.valor) {
                <button type="button" (click)="perfilSvc.setUso(u.valor)"
                  [class]="perfilSvc.draft().uso === u.valor ? 'w-full min-h-[48px] text-left px-4 rounded-2xl bg-highlight/15 border border-highlight text-sm font-semibold text-highlight cursor-pointer' : 'w-full min-h-[48px] text-left px-4 rounded-2xl bg-white/[0.06] border border-white/15 hover:border-highlight/60 text-sm font-semibold text-white cursor-pointer transition'">
                  {{ u.etiqueta }}
                </button>
              }
            </div>
          </div>
        }

        @if (wizardError()) {
          <p class="text-xs font-medium text-rose-300" role="alert">{{ wizardError() }}</p>
        }

        <div class="flex items-center gap-2 pt-1">
          @if (wizardPaso() > 1) {
            <button type="button" (click)="wizardAtras()"
              class="min-h-[48px] px-4 rounded-full bg-white/[0.06] border border-white/10 text-stone-300 text-xs font-bold transition cursor-pointer">
              Atrás
            </button>
          }
          <button type="button" (click)="wizardSiguiente()"
            class="flex-1 min-h-[48px] px-4 rounded-full bg-highlight hover:bg-highlightDim text-ink text-sm font-extrabold transition cursor-pointer">
            {{ wizardPaso() === 3 ? 'Guardar perfil' : 'Siguiente' }}
          </button>
        </div>
        <p class="text-[10px] font-mono text-stone-500">Se guarda en este navegador. No se envía al mostrador hasta que pidas un kit.</p>
      </section>
    </div>
  }

  <!-- MODAL "YA LO CAMBIÉ" -->
  @if (cambioSistema(); as sistema) {
    <div class="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-5"
      (click)="cambioSistema.set(null)" role="presentation">
      <section class="w-full max-w-md appliance-card rounded-[1.5rem] p-5 sm:p-6 space-y-4 my-auto" role="dialog" aria-modal="true" aria-labelledby="cambio-title"
        (click)="$event.stopPropagation()">
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-emerald-400">Reiniciar contador</div>
            <h3 id="cambio-title" class="text-lg font-extrabold text-white mt-0.5">
              {{ nombreSistema(sistema) }}
            </h3>
          </div>
          <button type="button" (click)="cambioSistema.set(null)" aria-label="Cerrar"
            class="w-11 h-11 -mr-1 flex items-center justify-center rounded-full bg-white/[0.06] text-stone-300 hover:text-white cursor-pointer">✕</button>
        </div>
        <div class="space-y-2">
          <label for="cambio-km" class="block text-xs font-medium text-stone-300">¿A qué kilometraje lo cambiaste?</label>
          <input id="cambio-km" type="number" inputmode="numeric" min="0" [value]="cambioKm()" (input)="cambioKm.set($any($event.target).value)"
            class="w-full min-h-[52px] px-4 rounded-2xl bg-surface-dim border border-white/20 focus:border-emerald-400 font-mono text-xl font-extrabold text-white text-center outline-none" />
        </div>
        <button type="button" (click)="confirmarCambio()" [disabled]="cambioKm() === ''"
          class="w-full min-h-[52px] rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#0B1712] text-sm font-extrabold transition cursor-pointer">
          Sí, reiniciar seguimiento →
        </button>
      </section>
    </div>
  }

  <!-- MODAL KIT: PEDIDO REAL A MOSTRADORES -->
  @if (kitDe(kitSistema()); as kit) {
    <div class="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-5 overflow-y-auto"
      (click)="cerrarKit()" role="presentation">
      <section class="w-full max-w-md appliance-card rounded-[1.5rem] p-5 sm:p-6 space-y-4 my-auto" role="dialog" aria-modal="true" aria-labelledby="kit-title"
        (click)="$event.stopPropagation()">
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-highlight">Pedido a mostradores · {{ vehiculoActivo()?.brand }} {{ vehiculoActivo()?.model }}</div>
            <h3 id="kit-title" class="text-lg font-extrabold text-white mt-0.5">{{ kit.titulo }}</h3>
          </div>
          <button type="button" (click)="cerrarKit()" aria-label="Cerrar"
            class="w-11 h-11 -mr-1 flex items-center justify-center rounded-full bg-white/[0.06] text-stone-300 hover:text-white cursor-pointer">✕</button>
        </div>

        @if (kitEnviado()) {
          <div class="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-4 space-y-1.5">
            <p class="text-sm font-bold text-emerald-300">Pedido enviado</p>
            <p class="text-xs text-stone-300 leading-relaxed">Los mostradores de Trelew van a responder con precio, stock y foto en Cotizaciones.</p>
          </div>
          <div class="flex flex-col sm:flex-row gap-2">
            <button type="button" (click)="irACotizacionesDesdeKit()"
              class="flex-1 min-h-[48px] rounded-full bg-highlight hover:bg-highlightDim text-ink text-sm font-extrabold transition cursor-pointer">
              Ver cotizaciones →
            </button>
            <button type="button" (click)="cerrarKit()"
              class="min-h-[48px] px-4 rounded-full bg-white/[0.06] border border-white/10 text-stone-300 text-xs font-bold transition cursor-pointer">
              Cerrar
            </button>
          </div>
        } @else {
          <div class="rounded-2xl bg-surface-dim border border-white/10 p-4 space-y-2">
            @for (item of kit.items; track item) {
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="text-stone-200">• {{ item }}</span>
                <span class="text-stone-500 font-medium shrink-0">A cotizar</span>
              </div>
            }
          </div>
          <p class="text-[11px] text-stone-400 leading-relaxed">No es una compra: enviás la lista y cada mostrador responde con precio y stock real.</p>
          @if (kitError()) {
            <p class="text-xs font-medium text-rose-300" role="alert">{{ kitError() }}</p>
          }
          <button type="button" (click)="enviarKit()" [disabled]="enviandoKit()"
            class="w-full min-h-[52px] rounded-full bg-highlight hover:bg-highlightDim disabled:opacity-50 text-ink text-sm font-extrabold transition cursor-pointer">
            {{ enviandoKit() ? 'Enviando…' : 'Enviar pedido a mostradores de Trelew →' }}
          </button>
        }
      </section>
    </div>
  }
  `,
})
export class CompradorPanelComponent implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly api = inject(DemoApiService);
  private readonly sb = inject(SupabaseService);
  public readonly sonido = inject(SonidoService);
  readonly perfilSvc = inject(PerfilPreventivoService);
  private desuscribir?: () => void;
  private tick?: ReturnType<typeof setInterval>;
  private refresco?: ReturnType<typeof setInterval>;

  private readonly sesion = usuarioSesion();
  readonly nombreUsuario = this.sesion?.nombre ?? 'Lucas Rodríguez';
  readonly primerNombre = this.nombreUsuario.split(/\s+/)[0] || 'Lucas';
  readonly iniciales = (this.sesion?.nombre ?? 'LR')
    .split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase() ?? '').join('') || 'LR';

  tab = signal<TabComprador>('cotizaciones');
  menuUsuarioAbierto = signal(false);
  subVista = signal<QuoteSubView>('requests');
  detalleMovilAbierto = signal(false);
  filtroVehiculoId = signal<string>('all');
  solicitudDetalleId = signal<string | null>(null);
  cotizacionElegidaId = signal<string | null>(null);

  solicitudes = signal<SolicitudConOfertas[]>([]);
  pedidos = signal<PedidoBackend[]>([]);
  vehiculos = signal<VehiculoBackend[]>([]);
  mecanicos = signal<MecanicoBackend[]>([]);
  autorizaciones = signal<AutorizacionMecanicoBackend[]>([]);

  cargando = signal(false);
  aceptandoId = signal<string | null>(null);
  mensaje = signal<string | null>(null);
  // El garaje llega aparte de las cotizaciones: sin este flag el estado vacío
  // aparece durante la carga inicial y parece que el comprador no tiene auto.
  garajeCargado = signal(false);
  garajeError = signal(false);

  // ── MI GARAJE: perfil preventivo, odómetro y kits ──────────────────────────
  readonly periodosService = PERIODOS_SERVICE;
  readonly usosVehiculo = USOS;
  readonly rangosKm = RANGOS_KM;

  wizardPaso = signal(1);
  wizardError = signal('');
  kmModalAbierto = signal(false);
  kmInput = signal('');
  cambioSistema = signal<SistemaMantenimiento | null>(null);
  cambioKm = signal('');
  kitSistema = signal<SistemaMantenimiento | null>(null);
  enviandoKit = signal(false);
  kitEnviado = signal(false);
  kitError = signal('');

  // ── NOTIFICACIONES AL COMPRADOR (pago acreditado: mañana/tarde, rechazos) ──
  notificaciones = signal<NotificacionBackend[]>([]);
  notifAbierta = signal(false);
  notifToast = signal<NotificacionBackend | null>(null);
  visorFotos = signal<{ urls: string[], index: number } | null>(null);

  abrirVisor(urls: string[], index: number): void {
    if (urls.length === 0) return;
    this.visorFotos.set({ urls, index });
  }

  retrocederFoto(): void {
    const v = this.visorFotos();
    if (!v) return;
    const nuevoIndex = (v.index - 1 + v.urls.length) % v.urls.length;
    this.visorFotos.set({ ...v, index: nuevoIndex });
  }

  avanzarFoto(): void {
    const v = this.visorFotos();
    if (!v) return;
    const nuevoIndex = (v.index + 1) % v.urls.length;
    this.visorFotos.set({ ...v, index: nuevoIndex });
  }
  /** Ids leídos: el estado de lectura vive en local, por comprador. */
  private leidasNotif = signal<Set<string>>(new Set());
  notifNoLeidas = computed(() => {
    const leidas = this.leidasNotif();
    return this.notificaciones().filter(n => !leidas.has(n.id)).length;
  });
  /** Vistas ya conocidas: sólo las NOTIFICACIONES NUEVAS disparan el toast. */
  private notifConocidas = new Set<string>();
  private primeraCargaNotif = true;
  private primeraCargaCompletada = false;
  /** Cotizaciones ya vistas: una nueva respuesta de mostrador hace sonar el aviso. */
  private cotizacionesConocidas: Set<string> | null = null;
  /** Tramos ya vistos: detecta el paso a "en camino". */
  private tramosConocidos: Map<number, string> | null = null;
  /** Aclaraciones ya vistas: sólo las respuestas nuevas hacen sonar el chat. */
  private aclaracionesConocidas: Set<string> | null = null;
  private toastTimer?: ReturnType<typeof setTimeout>;

  // Pago
  abriendoId = signal<string | null>(null);
  ciudadPago = signal('Trelew');
  referencia = signal('');
  archivo = signal<File | null>(null);
  corte = signal<CorteBackend | null>(null);
  arancelActual = signal<ArancelBackend | null>(null);
  subiendo = signal(false);
  errorPago = signal('');
  ahora = signal(Date.now());
  timelineAbierta = signal<string | null>(null);
  eventos = signal<Record<string, EventoOrdenBackend[]>>({});

  // ── SEGUIMIENTO EN VIVO: mapa real de un pedido acreditado ──
  seguimiento = signal<PedidoBackend | null>(null);
  tramosSeg = signal<TramoEnvioBackend[]>([]);
  segCargando = signal(false);
  segError = signal('');
  segActualizado = signal<number | null>(null);
  private mapaSeg: L.Map | null = null;
  private marcadorSeg: L.Marker | null = null;
  private timerSeg?: ReturnType<typeof setInterval>;

  vehiculoActivo = computed(() => this.vehiculos()[0] ?? null);

  solicitudesFiltradas = computed(() => {
    const f = this.filtroVehiculoId();
    return f === 'all' ? this.solicitudes() : this.solicitudes().filter(s => s.vehicle_id === f);
  });

  busquedaPedido = signal('');
  ordenRespuestas = signal<'recientes' | 'menor_precio'>('recientes');

  solicitudesConRespuesta = computed(() =>
    this.solicitudesFiltradas().filter(s => (s.cotizaciones?.length ?? 0) > 0),
  );

  /** Solo solicitudes con respuestas que TODAVÍA no tienen una cotización aceptada. */
  solicitudesPorElegir = computed(() =>
    this.solicitudesConRespuesta().filter(s => !this.tieneAceptada(s)),
  );

  /** Solicitudes que ya tienen una cotización aceptada (separadas para no confundir). */
  solicitudesAceptadas = computed(() =>
    this.solicitudesConRespuesta().filter(s => this.tieneAceptada(s)),
  );

  solicitudesConRespuestaVisibles = computed(() => {
    const q = this.busquedaPedido().trim().toLowerCase();
    let list = this.solicitudesPorElegir();
    if (q) {
      list = list.filter(s =>
        this.tituloSolicitud(s).toLowerCase().includes(q)
        || this.nombreVehiculo(s.vehicle_id).toLowerCase().includes(q),
      );
    }
    if (this.ordenRespuestas() === 'menor_precio') {
      return [...list].sort((a, b) => this.mejorPrecio(a) - this.mejorPrecio(b));
    }
    return [...list].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  });

  solicitudesAceptadasVisibles = computed(() => {
    const q = this.busquedaPedido().trim().toLowerCase();
    let list = this.solicitudesAceptadas();
    if (q) {
      list = list.filter(s =>
        this.tituloSolicitud(s).toLowerCase().includes(q)
        || this.nombreVehiculo(s.vehicle_id).toLowerCase().includes(q),
      );
    }
    return [...list].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  });

  solicitudesEnEspera = computed(() =>
    this.solicitudesFiltradas().filter(s => (s.cotizaciones?.length ?? 0) === 0),
  );

  solicitudesEnEsperaVisibles = computed(() => {
    const q = this.busquedaPedido().trim().toLowerCase();
    let list = this.solicitudesEnEspera();
    if (q) {
      list = list.filter(s =>
        this.tituloSolicitud(s).toLowerCase().includes(q)
        || this.nombreVehiculo(s.vehicle_id).toLowerCase().includes(q),
      );
    }
    return [...list].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  });

  solicitudDetalle = computed(() => {
    const id = this.solicitudDetalleId();
    const list = this.subVista() === 'accepted'
      ? this.solicitudesAceptadasVisibles()
      : this.solicitudesConRespuestaVisibles();
    return (id ? list.find(s => s.id === id) : null) ?? list[0] ?? null;
  });

  pedidosPendientes = computed(() => this.pedidos().filter(p => p.status !== 'paid' && p.status !== 'delivered'));
  pedidosAcreditados = computed(() => this.pedidos().filter(p => p.status === 'paid' || p.status === 'delivered'));

  // ── MIS PEDIDOS: filtros por estado real de la orden ──────────────────────
  filtroPedido = signal<'all' | 'pending' | 'active' | 'delivered'>('all');
  pedidoDetalleId = signal<string | null>(null);

  /** Pedidos del vehículo elegido en el garaje, más nuevos primero. */
  pedidosBase = computed(() => {
    const v = this.filtroVehiculoId();
    const base = v === 'all'
      ? this.pedidos()
      : this.pedidos().filter(p => this.solicitudDePedido(p)?.vehicle_id === v);
    return [...base].sort((a, b) =>
      new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime());
  });

  /** Por confirmar = falta transferir o comprobante sin aprobar. */
  tipoPedido(p: PedidoBackend): 'pending' | 'active' | 'delivered' {
    if (p.status === 'delivered') return 'delivered';
    return this.estadoTransferencia(p) === 'verified' ? 'active' : 'pending';
  }

  conteoPedido(tipo: 'all' | 'pending' | 'active' | 'delivered'): number {
    if (tipo === 'all') return this.pedidosBase().length;
    return this.pedidosBase().filter(p => this.tipoPedido(p) === tipo).length;
  }

  pedidosVisibles = computed(() => {
    const f = this.filtroPedido();
    return f === 'all' ? this.pedidosBase() : this.pedidosBase().filter(p => this.tipoPedido(p) === f);
  });

  /** La lista arranca con las más recientes; el resto se despliega a pedido. */
  limitePedidos = signal(8);

  pedidosListados = computed(() => this.pedidosVisibles().slice(0, this.limitePedidos()));

  pedidosRestantes = computed(() =>
    Math.max(0, this.pedidosVisibles().length - this.pedidosListados().length),
  );

  cambiarFiltroPedido(f: 'all' | 'pending' | 'active' | 'delivered'): void {
    this.filtroPedido.set(f);
    this.limitePedidos.set(8);
    this.pedidoDetalleId.set(null);
  }

  mostrarMasPedidos(): void {
    this.limitePedidos.set(this.pedidosVisibles().length);
  }

  mostrarMenosPedidos(): void {
    this.limitePedidos.set(8);
  }

  /** Órdenes aceptadas que todavía esperan el comprobante del comprador. */
  pedidosFaltaTransferir = computed(() =>
    this.pedidosBase().filter(p => this.estadoTransferencia(p) === 'accepted'),
  );

  alternarDetallePedido(id: string): void {
    this.pedidoDetalleId.set(this.pedidoDetalleId() === id ? null : id);
  }

  /** Badge de estado con los datos reales del circuito de pago. */
  etiquetaEstadoPedido(p: PedidoBackend): { texto: string; clase: string; textoClase: string } {
    if (p.status === 'delivered') {
      return { texto: 'Entregado', clase: 'bg-white/[0.07] text-stone-300 border border-white/10', textoClase: 'text-stone-300' };
    }
    const e = this.estadoTransferencia(p);
    if (e === 'accepted') {
      return { texto: 'Pendiente de pago', clase: 'bg-amber-400/15 text-amber-300 border border-amber-400/30', textoClase: 'text-amber-300' };
    }
    if (e === 'checking') {
      return p.latest_proof_status === 'rejected'
        ? { texto: 'Comprobante rechazado', clase: 'bg-rose-500/15 text-rose-300 border border-rose-400/30', textoClase: 'text-rose-300' }
        : { texto: 'Comprobante en revisión', clase: 'bg-sky-500/15 text-sky-300 border border-sky-400/30', textoClase: 'text-sky-300' };
    }
    return { texto: 'En curso · Pago aprobado', clase: 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30', textoClase: 'text-emerald-300' };
  }

  /** Estado corto para las celdas del detalle (sin truncar la etiqueta larga). */
  etiquetaEstadoCorto(p: PedidoBackend): string {
    if (p.status === 'delivered') return 'Entregado';
    const e = this.estadoTransferencia(p);
    if (e === 'accepted') return 'Pendiente';
    if (e === 'checking') return p.latest_proof_status === 'rejected' ? 'Rechazado' : 'En revisión';
    return 'Pago aprobado';
  }

  /** Fecha real de la orden, compacta para la fila. */
  fechaPedido(p: PedidoBackend): string {
    if (!p.created_at) return 'Sin fecha';
    const d = new Date(p.created_at);
    if (isNaN(d.getTime())) return 'Sin fecha';
    const dias = Math.floor((Date.now() - d.getTime()) / 86_400_000);
    if (dias <= 0) return `Hoy · ${this.fmtHora(p.created_at)}`;
    if (dias === 1) return `Ayer · ${this.fmtHora(p.created_at)}`;
    if (dias < 7) return `Hace ${dias} días`;
    return d.toLocaleDateString('es-AR', { day: '2-digit', month: 'short' });
  }

  etiquetaAccionPedido(p: PedidoBackend): string {
    if (this.tipoPedido(p) === 'delivered') return 'Ver detalle';
    if (this.tipoPedido(p) === 'active') return 'Ver seguimiento';
    const e = this.estadoTransferencia(p);
    if (e === 'checking') return p.latest_proof_url ? 'Ver comprobante' : 'Ver detalle';
    return p.latest_proof_status === 'rejected' ? 'Reenviar comprobante →' : 'Subir comprobante →';
  }

  accionPedidoClase(p: PedidoBackend): string {
    const tipo = this.tipoPedido(p);
    if (tipo === 'active') return 'bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-semibold hover:bg-emerald-500/25';
    if (tipo === 'pending' && this.estadoTransferencia(p) !== 'checking') {
      return 'bg-highlight hover:bg-highlightDim text-ink font-bold';
    }
    return 'bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-stone-200 font-semibold';
  }

  accionPedido(p: PedidoBackend): void {
    const tipo = this.tipoPedido(p);
    if (tipo === 'active') { this.abrirSeguimiento(p); return; }
    if (tipo === 'delivered') { this.alternarDetallePedido(p.id); return; }
    if (this.estadoTransferencia(p) === 'checking') {
      if (p.latest_proof_url) { window.open(p.latest_proof_url, '_blank', 'noopener'); return; }
      this.alternarDetallePedido(p.id);
      return;
    }
    this.abrirPago(p);
  }

  /** Abre Mis pedidos y trae la próxima salida real para el banner. */
  irAPedidos(): void {
    this.confirmandoEnvio.set(null);
    this.detalleMovilAbierto.set(false);
    this.tab.set('pedidos');
    this.cargarLogistica();
  }

  // ── TRANSFERENCIAS (pagos por transferencia, datos reales de las órdenes) ──
  filtroTransferencia = signal<'all' | 'accepted' | 'checking' | 'verified'>('all');
  busquedaTransferencia = signal('');
  transferenciaSelId = signal<string | null>(null);

  /** El badge del sidebar: todas las transferencias en seguimiento. */
  transferencias = computed(() => this.pedidos());

  /** Paso real del circuito de pago de una orden. */
  estadoTransferencia(p: PedidoBackend): 'accepted' | 'checking' | 'verified' {
    if (p.payment_verified_at || p.latest_proof_status === 'verified' || p.status === 'paid' || p.status === 'delivered') {
      return 'verified';
    }
    if (p.latest_proof_status === 'pending' || p.latest_proof_status === 'rejected') {
      return 'checking';
    }
    return 'accepted';
  }

  transferenciasPorBusqueda = computed(() => {
    const q = this.busquedaTransferencia().trim().toLowerCase();
    const base = this.transferencias();
    if (!q) return base;
    return base.filter(p =>
      this.tituloTransferencia(p).toLowerCase().includes(q)
      || this.codigoTransferencia(p).toLowerCase().includes(q)
      || p.id.toLowerCase().includes(q),
    );
  });

  transferenciasFiltradas = computed(() => {
    const f = this.filtroTransferencia();
    const base = this.transferenciasPorBusqueda();
    return f === 'all' ? base : base.filter(p => this.estadoTransferencia(p) === f);
  });

  /** Conteo por estado para los chips (se recalcula con la búsqueda). */
  conteoTransferencia(estado: 'accepted' | 'checking' | 'verified'): number {
    return this.transferenciasPorBusqueda().filter(p => this.estadoTransferencia(p) === estado).length;
  }

  /** Selección maestro-detalle: la elegida o la primera de la lista filtrada. */
  transferenciaSel = computed<PedidoBackend | null>(() => {
    const list = this.transferenciasFiltradas();
    if (!list.length) return null;
    return list.find(p => p.id === this.transferenciaSelId()) ?? list[0];
  });

  /** Lista agrupada como en el mockup: Aceptados → Sin aprobar → Aprobados. */
  gruposTransferencias = computed(() => {
    const items = this.transferenciasFiltradas();
    return [
      { key: 'accepted', label: 'Aceptados · Falta transferir', dot: 'bg-sky-400', texto: 'text-sky-300', items: items.filter(p => this.estadoTransferencia(p) === 'accepted') },
      { key: 'checking', label: 'Transferidos · Sin aprobar', dot: 'bg-amber-400', texto: 'text-amber-300', items: items.filter(p => this.estadoTransferencia(p) === 'checking') },
      { key: 'verified', label: 'Transferidos · Aprobados', dot: 'bg-emerald-400', texto: 'text-emerald-300', items: items.filter(p => this.estadoTransferencia(p) === 'verified') },
    ];
  });

  codigoTransferencia(p: PedidoBackend): string {
    return `#TB-${p.id.slice(0, 4).toUpperCase()}`;
  }

  solicitudDePedido(p: PedidoBackend): SolicitudConOfertas | null {
    return this.solicitudes().find(s => s.id === p.parts_request_id) ?? null;
  }

  tituloTransferencia(p: PedidoBackend): string {
    const s = this.solicitudDePedido(p);
    return s ? this.tituloSolicitud(s) : `Pedido #${p.id.slice(0, 8)}`;
  }

  /** Foto real: la de la cotización aceptada; si no, la foto de la solicitud. */
  fotosTransferencia(p: PedidoBackend): string[] {
    const s = this.solicitudDePedido(p);
    if (!s) return [];
    const of = (s.cotizaciones ?? []).find(c => c.id === p.vendor_quote_id) ?? this.ofertaActivaDetalle(s);
    if (of?.item_photo_url) return this.fotosDeCotizacion(of.item_photo_url);
    return this.fotosDeSolicitud(s);
  }

  fotoTransferencia(p: PedidoBackend): string | null {
    const urls = this.fotosTransferencia(p);
    return urls.length > 0 ? urls[0] : null;
  }

  vehiculoTransferencia(p: PedidoBackend): string | null {
    const s = this.solicitudDePedido(p);
    if (!s?.vehicle_id) return null;
    const nombre = this.nombreVehiculo(s.vehicle_id);
    return nombre === 'Sin vehículo asignado' ? null : nombre;
  }

  /** Destino real: ciudad de entrega + tanda si el pago ya fue verificado. */
  destinoTransferencia(p: PedidoBackend): string {
    const ev = (this.eventos()[p.id] ?? []).find(e => e.event_type === 'payment_verified');
    const det = (ev?.detail ?? {}) as Record<string, unknown>;
    const ciudad = p.delivery_city || (typeof det['city'] === 'string' ? det['city'] : '');
    const tanda = typeof det['window'] === 'string' ? ` · Tanda ${det['window']}` : '';
    if (ciudad) return `Entrega en ${ciudad}${tanda}`;
    return 'Elegí la ciudad de entrega al cargar el comprobante';
  }

  /** Textos de la tarjeta y del badge del detalle, por estado real. */
  estadoTransferenciaTextos(p: PedidoBackend): { corto: string; desc: string; clase: string; badge: string; badgeClase: string } {
    const e = this.estadoTransferencia(p);
    if (e === 'verified') {
      return {
        corto: '✓ Aprobado', desc: 'Pago aprobado · Tanda asignada', clase: 'text-emerald-300',
        badge: '✓ Aprobado', badgeClase: 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40',
      };
    }
    if (e === 'checking') {
      const rechazado = p.latest_proof_status === 'rejected';
      return {
        corto: '◷ Sin aprobar',
        desc: rechazado ? 'Comprobante rechazado · volvé a cargarlo' : 'Comprobante en revisión',
        clase: 'text-amber-300',
        badge: rechazado ? '✗ Comprobante rechazado' : '◷ Sin aprobar',
        badgeClase: rechazado
          ? 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
          : 'bg-amber-400/20 text-amber-300 border border-amber-400/40',
      };
    }
    return {
      corto: '• Aceptado', desc: 'Falta transferir el pago', clase: 'text-sky-300',
      badge: '• Falta transferir', badgeClase: 'bg-sky-500/20 text-sky-300 border border-sky-400/40',
    };
  }

  fmtFecha(iso: string | null | undefined): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  fmtHora(iso: string | null | undefined): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} hs`;
  }

  /** Timeline real de la orden (order_events) + pasos pendientes del estado. */
  pasosTransferencia(p: PedidoBackend): { label: string; hora: string; detalle: string; hecho: boolean; alerta?: boolean }[] {
    const pasos: { label: string; hora: string; detalle: string; hecho: boolean; alerta?: boolean }[] = [{
      label: 'Precio aceptado · Pedido generado',
      hora: this.fmtFecha(p.created_at),
      detalle: `Pedido por $ ${p.total_amount.toLocaleString('es-AR')} listo para transferir.`,
      hecho: true,
    }];
    for (const e of this.eventos()[p.id] ?? []) {
      const det = (e.detail ?? {}) as Record<string, unknown>;
      if (e.event_type === 'proof_submitted') {
        const monto = typeof det['amount'] === 'number' ? `$ ${det['amount'].toLocaleString('es-AR')}` : '';
        const ref = typeof det['reference'] === 'string' && det['reference'] ? ` · ref. ${det['reference']}` : '';
        const ciudad = typeof det['deliveryCity'] === 'string' ? ` · ${det['deliveryCity']}` : '';
        pasos.push({ label: 'Comprobante enviado', hora: this.fmtHora(e.created_at), detalle: `${monto}${ref}${ciudad}`, hecho: true });
      } else if (e.event_type === 'payment_rejected') {
        const motivo = typeof det['reason'] === 'string' ? det['reason'] : 'Revisá el motivo y volvé a cargarlo.';
        pasos.push({ label: 'Comprobante rechazado', hora: this.fmtHora(e.created_at), detalle: motivo, hecho: true, alerta: true });
      } else if (e.event_type === 'payment_verified') {
        const ciudad = typeof det['city'] === 'string' ? det['city'] : '';
        const ventana = typeof det['window'] === 'string' ? det['window'] : '';
        const despacho = typeof det['dispatchAt'] === 'string' ? this.fmtFecha(det['dispatchAt']) : '';
        const tanda = ciudad && ventana ? `${ciudad} · Tanda ${ventana}` : ciudad;
        pasos.push({
          label: 'Pago aprobado · Tanda asignada',
          hora: this.fmtHora(e.created_at),
          detalle: [tanda, despacho ? `Despacho ${despacho}` : ''].filter(Boolean).join(' · '),
          hecho: true,
        });
      } else {
        pasos.push({ label: e.event_type, hora: this.fmtHora(e.created_at), detalle: '', hecho: true });
      }
    }
    const estado = this.estadoTransferencia(p);
    if (estado === 'accepted') {
      pasos.push({ label: 'Comprobante pendiente', hora: 'Pendiente', detalle: 'Cargá el comprobante para iniciar la verificación.', hecho: false });
    } else if (estado === 'checking') {
      if (p.latest_proof_status === 'rejected') {
        pasos.push({ label: 'Nuevo comprobante', hora: 'Pendiente', detalle: 'Volvé a cargar el comprobante corregido para continuar.', hecho: false });
      } else {
        pasos.push({ label: 'Sistema comprobando transferencia', hora: 'En curso', detalle: 'Validando la acreditación con el banco receptor.', hecho: false });
      }
    }
    return pasos;
  }

  /** Acción principal del detalle (una sola, como en el mockup). */
  etiquetaAccionTransferencia(p: PedidoBackend): string {
    const e = this.estadoTransferencia(p);
    if (e === 'verified') return 'Ver seguimiento de mi pedido';
    if (e === 'accepted') return 'Transferir y cargar comprobante';
    return p.latest_proof_status === 'rejected' ? 'Reenviar comprobante corregido' : 'Ver comprobante de transferencia';
  }

  accionTransferencia(p: PedidoBackend): void {
    const e = this.estadoTransferencia(p);
    if (e === 'verified') {
      // Pago acreditado → mapa en vivo del trayecto del repartidor.
      this.abrirSeguimiento(p);
      return;
    }
    if (e === 'accepted' || p.latest_proof_status === 'rejected') {
      // Reutiliza el flujo real de "Mis pedidos": alias/CBU, ciudad, arancel y archivo.
      this.tab.set('pedidos');
      this.abrirPago(p, true);
      return;
    }
    if (p.latest_proof_url) {
      window.open(p.latest_proof_url, '_blank', 'noopener');
      return;
    }
    this.tab.set('pedidos');
  }

  irATransferencias(): void {
    this.tab.set('transferencias');
    this.cargarEventosTransferencia();
  }

  // ══════════════════════════════════════════════════════════════
  // SEGUIMIENTO EN VIVO (mapa real: tramos del pedido + polling 10 s)
  // ══════════════════════════════════════════════════════════════

  /** Coordenadas reales de las ciudades del corredor logístico. */
  private static readonly CIUDAD: Record<string, [number, number]> = {
    'Trelew': [-43.2489, -65.3051],
    'Rawson': [-43.3004, -65.1023],
    'Gaiman': [-43.2925, -65.4844],
    'Puerto Madryn': [-42.7692, -65.0385],
    'Comodoro Rivadavia': [-45.8641, -67.4966],
  };

  /** Trayecto estimado por ruta entre Trelew y cada destino del corredor. */
  private static readonly TRAYECTOS: Record<string, [number, number][]> = {
    'Rawson': [[-43.2489, -65.3051], [-43.2600, -65.2300], [-43.2900, -65.1500], [-43.3004, -65.1023]],
    'Gaiman': [[-43.2489, -65.3051], [-43.2650, -65.3600], [-43.2800, -65.4200], [-43.2925, -65.4844]],
    'Puerto Madryn': [[-43.2489, -65.3051], [-43.2100, -65.3400], [-43.1300, -65.3100], [-43.0200, -65.2200], [-42.9000, -65.1300], [-42.7692, -65.0385]],
    'Comodoro Rivadavia': [[-43.2489, -65.3051], [-43.2100, -65.3400], [-42.7692, -65.0385], [-43.4500, -65.5500], [-43.8333, -65.7167], [-44.7000, -66.2500], [-45.3500, -66.9500], [-45.8641, -67.4966]],
  };

  /** Recorrido estimado dentro de Trelew (pedido sin ciudad de entrega cargada). */
  private static readonly RUTA_LOCAL: [number, number][] = [
    [-43.2489, -65.3051], [-43.2545, -65.3115], [-43.2610, -65.3045],
  ];

  /** Ciudad de entrega del pedido (o Trelew si no tiene cargada). */
  ciudadSeguimiento(): string {
    return this.seguimiento()?.delivery_city?.trim() || 'Trelew';
  }

  /** Geometría del trayecto a dibujar según el destino real del pedido. */
  rutaSeguimiento(): [number, number][] {
    const dest = this.ciudadSeguimiento();
    if (dest === 'Trelew') return CompradorPanelComponent.RUTA_LOCAL;
    return CompradorPanelComponent.TRAYECTOS[dest] ?? CompradorPanelComponent.RUTA_LOCAL;
  }

  /** Abre el mapa en vivo: crea (si no existen) los tramos reales y arranca el polling. */
  /**
   * Mapa en vivo del pedido. Solo con transferencia APROBADA por el administrador
   * (estado 'verified'): sin acreditación no hay tramos creados ni envío en curso.
   */
  abrirSeguimiento(p: PedidoBackend): void {
    if (this.estadoTransferencia(p) !== 'verified') {
      this.mensaje.set('El seguimiento se habilita cuando el administrador apruebe la transferencia.');
      this.irATransferencias();
      this.transferenciaSelId.set(p.id);
      this.cargarEventosTransferencia();
      return;
    }
    this.cerrarSeguimiento();
    this.seguimiento.set(p);
    this.tramosSeg.set([]);
    this.segError.set('');
    this.segActualizado.set(null);
    this.segCargando.set(true);
    const destino = p.delivery_city?.trim() || 'Trelew';
    this.api.asegurarTramos({ orderId: p.id, destinationCity: destino }).subscribe({
      next: legs => this.entrarTramos(legs),
      // Sin permiso para crear → al menos lee los que ya existen.
      error: () => this.api.tramosDePedido(p.id).subscribe({
        next: legs => this.entrarTramos(legs),
        error: () => {
          this.segCargando.set(false);
          this.segError.set('No se pudo cargar el estado del envío (¿backend dormido?).');
        },
      }),
    });
    setTimeout(() => this.iniciarMapaSeguimiento(), 160);
    this.timerSeg = setInterval(() => this.refrescarTramos(), 10_000);
  }

  private entrarTramos(legs: TramoEnvioBackend[] | null): void {
    this.detectarSalida(legs ?? []);
    this.tramosSeg.set(legs ?? []);
    this.segCargando.set(false);
    this.segActualizado.set(Date.now());
    this.actualizarMarcadorSeguimiento(false);
  }

  /**
   * "El cadete salió": algún tramo pasó a `in_progress`. Se compara contra el
   * estado anterior para no repetir el aviso en cada refresco de 10 s.
   */
  private detectarSalida(legs: TramoEnvioBackend[]): void {
    const previos = this.tramosConocidos;
    this.tramosConocidos = new Map(legs.map(t => [t.leg_number, t.status]));
    if (!previos || !legs.length) return;
    const salio = legs.some(t =>
      t.status === 'in_progress' &&
      previos.has(t.leg_number) &&
      previos.get(t.leg_number) !== 'in_progress',
    );
    if (salio) this.sonido.reproducir('delivery-on-way');
  }

  /** Cierra el mapa y detiene el polling (también al destruir el componente). */
  cerrarSeguimiento(): void {
    if (this.timerSeg) {
      clearInterval(this.timerSeg);
      this.timerSeg = undefined;
    }
    this.seguimiento.set(null);
    this.mapaSeg?.remove();
    this.mapaSeg = null;
    this.marcadorSeg = null;
    this.tramosConocidos = null;
  }

  /** Polling en vivo: vuelve a pedir los tramos reales al backend. */
  refrescarTramos(): void {
    const p = this.seguimiento();
    if (!p) return;
    this.api.tramosDePedido(p.id).subscribe({
      next: legs => this.entrarTramos(legs ?? []),
      error: () => { /* una racha fallida no rompe el mapa: sigue el último estado */ },
    });
  }

  /** Estado real de un tramo por número (1 retiro · 2 interurbano · 3 entrega). */
  estadoTramo(n: number): string | null {
    return this.tramosSeg().find(t => t.leg_number === n)?.status ?? null;
  }

  /** Avance real del repartidor en el trayecto según los estados de los tramos. */
  avanceSeguimiento(): number {
    const e1 = this.estadoTramo(1);
    const e2 = this.estadoTramo(2);
    const e3 = this.estadoTramo(3);
    let f = 0;
    if (e1 === 'in_progress') f = Math.max(f, 0.12);
    if (e1 === 'delivered') f = Math.max(f, 0.25);
    if (e2 === 'in_progress') f = Math.max(f, 0.55);
    if (e2 === 'arrived_city' || e2 === 'delivered') f = Math.max(f, 0.85);
    if (e3 === 'in_progress') f = Math.max(f, 0.92);
    if (e3 === 'delivered') f = 1;
    return f;
  }

  /** Fase del envío en lenguaje humano (derivada solo de estados reales). */
  faseSeguimiento(): string {
    if (!this.tramosSeg().length) {
      return this.segCargando() ? 'Cargando estado del envío…' : 'Sin tramos de envío';
    }
    const e1 = this.estadoTramo(1);
    const e2 = this.estadoTramo(2);
    const e3 = this.estadoTramo(3);
    if ([e1, e2, e3].some(e => e === 'blocked_discrepancy' || e === 'frozen')) return 'Envío retenido';
    if (e3 === 'delivered') return 'Entregado';
    if (e3 === 'in_progress') return 'En entrega puerta a puerta';
    if (e2 === 'arrived_city') return `Llegó a ${this.ciudadSeguimiento()}`;
    if (e2 === 'delivered') return `Descargó en ${this.ciudadSeguimiento()}`;
    if (e2 === 'in_progress') return 'En tramo interurbano';
    if (e1 === 'delivered') return 'Lista para la salida';
    if (e1 === 'in_progress') return 'Retiro en el origen';
    return 'En preparación en el mostrador';
  }

  /** Título y estado legibles de un tramo, con su timestamp real si existe. */
  /** nro: posición visible (1..n). Los pedidos locales no tienen tramo interurbano,
   *  así que leg_number salta de 1 a 3 y al comprador le mostraríamos un "2" fantasma. */
  etiquetaTramo(t: TramoEnvioBackend, nro: number = t.leg_number): { titulo: string; estado: string; hora: string; hecho: boolean; enCurso: boolean } {
    const tipo = t.leg_type === 'origin_pickup' ? 'Retiro en el origen'
      : t.leg_type === 'intercity_transit' ? 'Tramo interurbano' : 'Entrega final';
    const estados: Record<string, string> = {
      pending: 'Pendiente',
      in_progress: 'En curso',
      blocked_discrepancy: 'Retenido por discrepancia',
      arrived_city: 'Llegó a la ciudad',
      delivered: 'Completado',
      frozen: 'Tanda congelada',
      rescheduled: 'Reprogramado',
    };
    const hora = t.delivered_at ? this.fmtHora(t.delivered_at)
      : t.door_arrived_at ? this.fmtHora(t.door_arrived_at) : '';
    return {
      titulo: `${nro}. ${tipo} · ${t.origin_city} → ${t.destination_city}`,
      estado: estados[t.status] ?? t.status,
      hora,
      hecho: t.status === 'delivered',
      enCurso: t.status === 'in_progress' || t.status === 'arrived_city',
    };
  }

  /** Mapa Leaflet real (OSM): trayecto estimado + pin del repartidor en vivo. */
  private iniciarMapaSeguimiento(): void {
    const cont = document.getElementById('mapaSeguimiento');
    if (!cont || this.mapaSeg) return;
    const ruta = this.rutaSeguimiento();

    const mapa = L.map('mapaSeguimiento', { scrollWheelZoom: false });
    mapa.fitBounds(L.latLngBounds(ruta), { padding: [30, 30] });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(mapa);

    // Tooltip temático + controles táctiles (el CSS escopado de Angular no llega a los nodos de Leaflet)
    if (!document.getElementById('leaflet-tema-tbx')) {
      const est = document.createElement('style');
      est.id = 'leaflet-tema-tbx';
      est.textContent = '.leaflet-tooltip.tbx-tip{background:rgba(23,20,18,.92);border:1px solid rgba(255,255,255,.18);color:var(--text-light);font-family:JetBrains Mono,monospace;font-size:10px;padding:3px 9px;border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.45)}.leaflet-tooltip.tbx-tip::before{display:none}.leaflet-touch .leaflet-bar a,.leaflet-bar a,.leaflet-bar a:hover{width:44px !important;height:44px !important;line-height:44px !important;font-size:17px}.leaflet-bar{border-radius:14px;overflow:hidden;box-shadow:0 6px 18px rgba(0,0,0,.35)}.leaflet-control-attribution{font-size:10px;background:rgba(255,255,255,.85)}';
      document.head.appendChild(est);
    }
    // Sin link de branding: solo queda el crédito de OpenStreetMap.
    mapa.attributionControl.setPrefix('');

    // Trayecto: halo + línea en marrón comprador (#C88E62)
    L.polyline(ruta, { color: '#C88E62', weight: 10, opacity: 0.25, lineCap: 'round' }).addTo(mapa);
    L.polyline(ruta, { color: '#C88E62', weight: 4, opacity: 0.95, lineCap: 'round' }).addTo(mapa);

    // Origen (hub de Trelew)
    const iconoOrigen = L.divIcon({
      className: '',
      html: '<div style="width:34px;height:34px;border-radius:9999px;background:var(--m3-surface-container);border:2px solid #C88E62;color:#F5D9BE;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:12px;font-family:JetBrains Mono,monospace;box-shadow:0 6px 18px rgba(0,0,0,.45)">OR</div>',
      iconSize: [34, 34], iconAnchor: [17, 17],
    });
    L.marker(ruta[0], { icon: iconoOrigen }).addTo(mapa)
      .bindTooltip('Origen: Trelew (hub de salida)', { permanent: true, direction: 'bottom', className: 'tbx-tip' });

    // Destino
    const iconoDest = L.divIcon({
      className: '',
      html: '<div style="width:36px;height:36px;border-radius:9999px;background:var(--m3-surface-container);border:2px solid var(--m3-success);color:var(--m3-secondary);display:flex;align-items:center;justify-content:center;font-size:16px;box-shadow:0 6px 18px rgba(0,0,0,.45)">📍</div>',
      iconSize: [36, 36], iconAnchor: [18, 18],
    });
    L.marker(ruta[ruta.length - 1], { icon: iconoDest }).addTo(mapa)
      .bindTooltip(`Destino: ${this.ciudadSeguimiento()}`, { permanent: true, direction: 'bottom', className: 'tbx-tip' });

    this.mapaSeg = mapa;
    this.actualizarMarcadorSeguimiento(false);
    setTimeout(() => mapa.invalidateSize(), 160);
  }

  /** Mueve el pin del repartidor al punto que corresponde a su estado real. */
  private actualizarMarcadorSeguimiento(animar = true): void {
    if (!this.mapaSeg) return;
    const punto = this.puntoEnRuta(this.avanceSeguimiento());
    const contenido = `Repartidor · ${this.faseSeguimiento()}`;
    if (!this.marcadorSeg) {
      const icono = L.divIcon({
        className: '',
        html: '<div style="width:46px;height:46px;border-radius:16px;background:#fff;border:2px solid #C88E62;display:flex;align-items:center;justify-content:center;font-size:22px;box-shadow:0 10px 30px rgba(0,0,0,.5)">🛵</div>',
        iconSize: [46, 46], iconAnchor: [23, 23],
      });
      this.marcadorSeg = L.marker(punto, { icon: icono, zIndexOffset: 900 }).addTo(this.mapaSeg)
        .bindTooltip(contenido, { direction: 'top', className: 'tbx-tip', offset: [0, -22] });
      return;
    }
    this.marcadorSeg.setLatLng(punto);
    this.marcadorSeg.setTooltipContent(contenido);
    if (animar) this.mapaSeg.panTo(punto, { animate: true, duration: 0.6 });
  }

  /** Punto del trayecto para una fracción 0..1 (interpolación por longitud). */
  private puntoEnRuta(f: number): [number, number] {
    const ruta = this.rutaSeguimiento();
    if (ruta.length < 2) return ruta[0];
    const tramos: number[] = [];
    let total = 0;
    for (let i = 1; i < ruta.length; i++) {
      const d = this.distanciaKm(ruta[i - 1], ruta[i]);
      tramos.push(d);
      total += d;
    }
    let objetivo = total * Math.min(Math.max(f, 0), 1);
    for (let i = 0; i < tramos.length; i++) {
      if (objetivo <= tramos[i] || i === tramos.length - 1) {
        const t = tramos[i] ? objetivo / tramos[i] : 0;
        const a = ruta[i];
        const b = ruta[i + 1];
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      }
      objetivo -= tramos[i];
    }
    return ruta[0];
  }

  private distanciaKm(a: [number, number], b: [number, number]): number {
    const dx = (b[0] - a[0]) * 111;
    const dy = (b[1] - a[1]) * 111 * Math.cos((a[0] * Math.PI) / 180);
    return Math.hypot(dx, dy);
  }

  seleccionarTransferencia(p: PedidoBackend): void {
    this.transferenciaSelId.set(p.id);
    this.cargarEventosTransferencia();
    // En pantallas angostas la lista ocupa todo el ancho: bajar al detalle.
    if (window.innerWidth < 1024) {
      document.getElementById('detalle-transferencia')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  private cargarEventosTransferencia(): void {
    const p = this.transferenciaSel();
    if (!p || this.eventos()[p.id]) return;
    this.api.lineaDeTiempo(p.id).subscribe({
      next: ev => this.eventos.update(m => ({ ...m, [p.id]: ev })),
      error: () => {},
    });
  }

  restanteCorte = computed(() => {
    const c = this.corte();
    if (!c) return '';
    const ms = new Date(c.cutoffAt).getTime() - this.ahora();
    if (ms <= 0) return 'corte vencido';
    const min = Math.floor(ms / 60_000);
    return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
  });

  tituloTab = computed(() => ({
    cotizaciones: 'Tus cotizaciones',
    pedidos: 'Mis pedidos',
    transferencias: 'Transferencias y pagos',
    garage: 'Mi garaje',
    permisos: 'Permisos de taller',
  }[this.tab()]));

  subtituloTab = computed(() => ({
    cotizaciones: 'Respuestas de los mostradores, agrupadas por repuesto.',
    pedidos: 'Comprobantes y entregas en curso.',
    transferencias: 'Pagos, comprobantes y saldos.',
    garage: this.subtituloGaraje(),
    permisos: 'Mecánicos autorizados.',
  }[this.tab()]));

  private subtituloGaraje(): string {
    const v = this.vehiculoActivo();
    return v ? `${v.brand} ${v.model} · ${v.license_plate}` : 'Tus vehículos guardados.';
  }

  ngOnInit(): void {
    this.sonido.precargarRol('buyer');
    this.leidasNotif.set(this.leerNotifLeidas());
    // El perfil preventivo vive en localStorage por comprador: releerlo al
    // entrar evita mostrar datos de una sesión anterior en el mismo navegador.
    this.perfilSvc.sincronizar();
    // Pintar de inmediato el último garaje real conocido evita la tarjeta
    // vacía mientras responde el backend; la API actualiza en segundo plano.
    const cache = this.leerGarajeCache();
    if (cache.length) {
      this.vehiculos.set(cache);
      this.garajeCargado.set(true);
    }
    this.recargar();
    // Próxima salida real: se pide al entrar para que el banner de Mis pedidos
    // no aparezca tarde por la cola de peticiones de la carga inicial.
    this.cargarLogistica();
    this.tick = setInterval(() => this.ahora.set(Date.now()), 30_000);
    // Refresco periódico: aunque Supabase Realtime no entregue eventos al rol
    // anónimo, las respuestas de los mostradores aparecen sin recargar la página.
    this.refresco = setInterval(() => this.recargar(true), 15_000);
    this.desuscribir = this.sb.suscribirTablas(
      'rt-comprador-desktop',
      ['parts_requests', 'vendor_quotes', 'orders', 'payment_proofs', 'request_clarifications', 'mechanic_authorizations'],
      () => this.recargar(),
    );
  }

  ngOnDestroy(): void {
    if (this.tick) clearInterval(this.tick);
    if (this.refresco) clearInterval(this.refresco);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.cerrarSeguimiento();
    this.desuscribir?.();
  }

  /** `silencioso` evita el cartel de carga en el refresco automático. */
  recargar(silencioso = false): void {
    if (!silencioso) this.cargando.set(true);
    forkJoin({
      solicitudes: this.api.solicitudesComprador(this.api.idComprador),
      cotizaciones: this.api.cotizacionesDeComprador(this.api.idComprador),
    }).subscribe({
      next: ({ solicitudes, cotizaciones }) => {
        const porSolicitud = new Map<string, CotizacionBackend[]>();
        for (const c of cotizaciones) {
          const arr = porSolicitud.get(c.parts_request_id) ?? [];
          arr.push(c);
          porSolicitud.set(c.parts_request_id, arr);
        }
        const conOfertas = solicitudes.map(s => ({
          ...s,
          cotizaciones: porSolicitud.get(s.id) ?? [],
        }));
        this.solicitudes.set(conOfertas);
        this.cargando.set(false);
        // Una cotización que antes no estaba = un mostrador respondió.
        this.detectarCotizacionNueva(cotizaciones);
        // Las consultas del mecánico o mostrador se revisan en todas las 
        // solicitudes que no tienen oferta aceptada aún.
        this.cargarAclaracionesEnEspera(conOfertas);
        
        // Marcamos que la carga inicial terminó para habilitar sonidos en los siguientes eventos.
        this.primeraCargaCompletada = true;
      },
      error: () => this.cargando.set(false),
    });
    // Los contadores de Pedidos y Pagos dependen de esta lista: también se
    // actualiza en el refresco silencioso periódico.
    this.api.pedidos(this.api.idComprador).subscribe({
      next: p => {
        this.pedidos.set(p);
        // Si está abierta la sección Transferencias, traer el timeline de la
        // orden seleccionada cuando todavía no esté en caché.
        if (this.tab() === 'transferencias') this.cargarEventosTransferencia();
      },
      error: () => {},
    });
    if (!silencioso) {
      this.api.mecanicos().subscribe({ next: m => this.mecanicos.set(m), error: () => {} });
      this.api.autorizacionesMecanico({ ownerId: this.api.idComprador }).subscribe({ next: a => this.autorizaciones.set(a), error: () => {} });
    }
    // El garaje no se refresca cada 15 s para no golpear la API, pero sí se
    // reintenta mientras no haya datos: un fallo en la carga inicial dejaba
    // la pestaña "Mi garaje" en blanco hasta recargar toda la página.
    if (!silencioso || !this.garajeCargado() || this.garajeError()) {
      this.cargarGaraje(silencioso ? 1 : 3);
    }
    // Notificaciones (pago acreditado / rechazo): siempre en silencio, con el
    // refresco de 15 s y con cada evento realtime de `orders`.
    this.cargarNotificaciones();
  }

  // ── GARAJE: caché local + reintentos ─────────────────────────────────────

  /**
   * Cache del último garaje real de este comprador. Permite mostrar el auto,
   * el odómetro y los sistemas al instante mientras la API responde (o si el
   * backend está frío/caído), sin inventar datos: es la última respuesta real.
   */
  private claveGarajeCache(): string {
    return 'tb_garaje_' + (this.api.idComprador || 'demo');
  }

  private leerGarajeCache(): VehiculoBackend[] {
    try {
      const crudo = localStorage.getItem(this.claveGarajeCache());
      if (!crudo) return [];
      const lista = JSON.parse(crudo);
      return Array.isArray(lista)
        ? lista.filter(v => v && typeof v === 'object' && typeof v.id === 'string')
        : [];
    } catch { return []; }
  }

  private guardarGarajeCache(vehiculos: VehiculoBackend[]): void {
    try { localStorage.setItem(this.claveGarajeCache(), JSON.stringify(vehiculos)); } catch { /* almacenamiento no disponible */ }
  }

  /** Abre "Mi garaje" y, si no hay datos o falló la última carga, reintenta. */
  irAGaraje(): void {
    this.tab.set('garage');
    if (!this.garajeCargado() || this.garajeError()) this.cargarGaraje(3);
  }

  /** Reintento manual desde el aviso o el estado de error. */
  recargarGaraje(): void {
    this.garajeError.set(false);
    this.cargarGaraje(3);
  }

  private cargarGaraje(reintentos = 1): void {
    this.api.garaje(this.api.idComprador)
      .pipe(timeout({ each: 10_000 }), retry({ count: Math.max(0, reintentos - 1), delay: 1_500 }))
      .subscribe({
        next: v => {
          this.vehiculos.set(v);
          this.guardarGarajeCache(v);
          this.perfilSvc.setBaseCedula(v.length > 0);
          this.garajeCargado.set(true);
          this.garajeError.set(false);
        },
        error: () => {
          // Con caché se siguen mostrando los últimos datos reales; sin caché
          // se muestra el estado de error, nunca un garaje vacío falso.
          this.garajeCargado.set(true);
          this.garajeError.set(true);
        },
      });
  }

  // ── NOTIFICACIONES AL COMPRADOR ──

  /** Carga las notificaciones del comprador desde event_outbox (vía backend). */
  private cargarNotificaciones(): void {
    this.api.notificacionesComprador(this.api.idComprador).subscribe({
      next: lista => {
        const nuevas = lista.filter(n => !this.notifConocidas.has(n.id));
        // Sólo las llegadas DESPUÉS de la primera carga levantan el toast:
        // la primera carga no satura con avisos viejos.
        if (!this.primeraCargaNotif) {
          for (const n of nuevas) {
            if (!this.leidasNotif().has(n.id)) this.mostrarToastNotif(n);
            this.sonarNotificacion(n);
          }
        }
        lista.forEach(n => this.notifConocidas.add(n.id));
        this.primeraCargaNotif = false;
        this.notificaciones.set(lista);
      },
      error: () => { /* silencioso: el panel funciona aunque falle el aviso */ },
    });
  }

  alternarNotificaciones(): void {
    const abierto = !this.notifAbierta();
    this.notifAbierta.set(abierto);
    if (abierto) this.marcarNotificacionesLeidas();
  }

  cerrarNotificaciones(): void {
    this.notifAbierta.set(false);
  }

  /** Abrir la campana deja todo leído (estado local por comprador). */
  marcarNotificacionesLeidas(): void {
    const ids = new Set(this.leidasNotif());
    this.notificaciones().forEach(n => ids.add(n.id));
    this.leidasNotif.set(ids);
    try {
      localStorage.setItem(`toolbox-notif-leidas-${this.api.idComprador}`, JSON.stringify([...ids]));
    } catch {
      // Sin storage (modo privado): la lectura queda sólo en memoria.
    }
  }

  private leerNotifLeidas(): Set<string> {
    try {
      const raw = localStorage.getItem(`toolbox-notif-leidas-${this.api.idComprador}`);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.filter(x => typeof x === 'string') : []);
    } catch {
      return new Set();
    }
  }

  private mostrarToastNotif(n: NotificacionBackend): void {
    this.notifToast.set(n);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.notifToast.set(null), 12000);
  }

  /** Sonido del aviso según lo que pasó realmente, no según el canal. */
  private sonarNotificacion(n: NotificacionBackend): void {
    if (n.topic === 'payment.verified') this.sonido.reproducir('payment-confirmed');
    else if (n.topic === 'payment.rejected') this.sonido.reproducir('validation-error');
    else this.sonido.reproducir('chat-message');
  }

  /**
   * Texto del aviso: cuando se acredita dice si el pedido entra en la salida
   * DE LA MAÑANA o DE LA TARDE (según la hora de corte que le asignó la tanda).
   */
  mensajeNotificacion(n: NotificacionBackend): string {
    const p = n.payload || {};
    const pedido = p.orderId ? `#${p.orderId.slice(0, 8)}` : 'tu pedido';
    if (n.topic === 'payment.verified') {
      const ventana = p.window === 'morning'
        ? 'la mañana (media mañana)'
        : p.window === 'afternoon' ? 'la tarde (media tarde)' : 'la próxima salida';
      const ciudad = p.city ? ` de ${p.city}` : '';
      const sale = p.dispatchAt ? ` (sale el ${this.fechaCorta(p.dispatchAt)})` : '';
      return `Pago acreditado — el pedido ${pedido} entra en la salida de ${ventana}${ciudad}${sale}.`;
    }
    if (n.topic === 'payment.rejected') {
      const motivo = p.reason ? `: ${p.reason}` : '';
      return `Comprobante rechazado${motivo} — podés volver a cargarlo en el pedido ${pedido}.`;
    }
    return `Actualización del pedido ${pedido}.`;
  }

  private fechaCorta(iso: string): string {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  nombreVehiculo(vehicleId: string): string {
    if (!vehicleId) return 'Sin vehículo asignado';
    const v = this.vehiculos().find(x => x.id === vehicleId);
    return v ? `${v.brand} ${v.model} (${v.license_plate})` : 'Sin vehículo asignado';
  }

  tituloSolicitud(s: SolicitudBackend): string {
    return s.items[0]?.part_name || 'Repuesto solicitado';
  }

  fotosDeSolicitud(s: SolicitudBackend | null): string[] {
    if (!s) return [];
    const urls: string[] = [];
    s.items.forEach(it => {
      if (it.sample_photo_url) {
        it.sample_photo_url.split(',').forEach(u => {
          const trimmed = u.trim();
          if (trimmed) urls.push(trimmed);
        });
      }
    });
    return urls;
  }

  fotoSolicitud(s: SolicitudBackend): string {
    const urls = this.fotosDeSolicitud(s);
    if (urls.length > 0) return urls[0];
    const n = this.tituloSolicitud(s).toLowerCase();
    if (n.includes('filtro')) return '/img/vendedor-filtro.jpg';
    if (n.includes('disco')) return '/img/vendedor-discos.jpg';
    if (n.includes('kit') || n.includes('distribuci')) return '/img/vendedor-kit.jpg';
    return '/img/vendedor-pastillas.jpg';
  }

  abrirRespuestasDe(s: SolicitudConOfertas): void {
    this.solicitudDetalleId.set(s.id);
    const aceptada = (s.cotizaciones ?? []).find(c => c.status === 'ACCEPTED');
    this.cotizacionElegidaId.set(aceptada?.id ?? this.cotizacionesOrdenadas(s)[0]?.id ?? null);
    this.tab.set('cotizaciones');
    this.subVista.set(aceptada ? 'accepted' : 'requests');
    this.detalleMovilAbierto.set(true);
  }

  /**
   * Aclaraciones del mecánico o mostrador de las solicitudes activas.
   * Se piden de a 3 para no saturar el backend; las aceptadas no las usan.
   */
  private cargarAclaracionesEnEspera(lista: SolicitudConOfertas[]): void {
    const ids = lista
      .filter(s => !this.tieneAceptada(s))
      .map(s => s.id);
    if (!ids.length) return;
    from(ids).pipe(
      mergeMap(id => this.api.aclaraciones(id).pipe(
        map(acl => ({ id, acl })),
        catchError(() => of({ id, acl: [] as AclaracionBackend[] })),
      ), 3),
    ).subscribe(({ id, acl }) => {
      this.detectarAclaracionNueva(acl);
      this.solicitudes.update(arr => arr.map(x => x.id === id ? { ...x, aclaraciones: acl } : x));
    });
  }

  /** Respuesta nueva de un mostrador en las consultas: suena el aviso de mensaje. */
  private detectarAclaracionNueva(acl: AclaracionBackend[]): void {
    const conocidas = this.aclaracionesConocidas ?? new Set<string>();
    const nuevaDeMostrador = acl.some(a => !conocidas.has(a.id) && a.sender_role === 'vendor');
    
    // Si es la primera vez que detectamos, no debe sonar (ya estaban ahí).
    // Usamos el flag global primeraCargaCompletada para evitar condiciones de carrera en paralelo.
    const debeSonar = this.primeraCargaCompletada && nuevaDeMostrador;

    acl.forEach(a => conocidas.add(a.id));
    this.aclaracionesConocidas = conocidas;
    
    if (debeSonar) this.sonido.reproducir('chat-message');
  }

  /** Cotización nueva (id que antes no existía) en cualquiera de mis solicitudes. */
  private detectarCotizacionNueva(cotizaciones: CotizacionBackend[]): void {
    const conocidas = this.cotizacionesConocidas ?? new Set<string>();
    const nueva = cotizaciones.some(c => !conocidas.has(c.id));
    
    const debeSonar = this.primeraCargaCompletada && nueva;

    cotizaciones.forEach(c => conocidas.add(c.id));
    this.cotizacionesConocidas = conocidas;
    
    if (debeSonar) this.sonido.reproducir('quote-received');
  }

  tieneAceptada(s: SolicitudConOfertas): boolean {
    return (s.cotizaciones ?? []).some(c => c.status === 'ACCEPTED');
  }

  ofertaActivaDetalle(det: SolicitudConOfertas): CotizacionBackend | null {
    const ordenadas = this.cotizacionesOrdenadas(det);
    const elegida = this.cotizacionElegidaId();
    return (elegida ? ordenadas.find(c => c.id === elegida) : null) ?? ordenadas[0] ?? null;
  }

  marcaLimpia(brand?: string | null): string {
    const clean = (brand ?? '').trim();
    if (clean.length < 2 || /^[-._/]+$/.test(clean)) return '';
    return clean;
  }

  cotizacionesOrdenadas(s: SolicitudConOfertas): CotizacionBackend[] {
    return [...(s.cotizaciones ?? [])].sort((a, b) => a.total_amount - b.total_amount);
  }

  mejorOferta(s: SolicitudConOfertas): CotizacionBackend | null {
    return this.cotizacionesOrdenadas(s)[0] ?? null;
  }

  mejorPrecio(s: SolicitudConOfertas): number {
    return this.mejorOferta(s)?.total_amount ?? 0;
  }

  /** Precio más alto entre las respuestas: para mostrar el rango $ min – $ max. */
  precioMaximo(s: SolicitudConOfertas): number {
    return (s.cotizaciones ?? []).reduce((max, c) => Math.max(max, c.total_amount), 0);
  }

  /** Historial de cotizaciones de un repuesto: más nuevas primero. */
  cotizacionesHistorial(s: SolicitudConOfertas): CotizacionBackend[] {
    return [...(s.cotizaciones ?? [])].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  historialPedidoId = signal<string | null>(null);

  alternarHistorial(orderId: string): void {
    this.historialPedidoId.set(this.historialPedidoId() === orderId ? null : orderId);
  }

  /** Chips del garaje: cuántas respuestas tiene cada vehículo. */
  conteoVehiculo(vehicleId: string): number {
    return this.solicitudes().filter(s => s.vehicle_id === vehicleId).length;
  }

  /** Filtrar el listado por un vehículo del garaje (sidebar o select). */
  filtrarPorVehiculo(vehicleId: string): void {
    this.filtroVehiculoId.set(vehicleId);
    this.tab.set('cotizaciones');
    this.subVista.set('requests');
    this.solicitudDetalleId.set(null);
    this.detalleMovilAbierto.set(false);
  }

  confirmandoEnvio = signal<{ solicitud: SolicitudConOfertas; oferta: CotizacionBackend } | null>(null);
  /** Pantalla "¡Listo! Recibimos tu comprobante" con los datos reales del envío. */
  checkoutConfirmado = signal<{
    orden: PedidoBackend;
    titulo: string;
    fotos: string[];
    detalle: string;
    archivo: string;
    monto: number;
    hora: string;
    tanda: string;
  } | null>(null);
  pasoCheckout = signal<'envio' | 'pago'>('envio');
  ordenCheckout = signal<PedidoBackend | null>(null);
  lugarEnvio = signal<'taller' | 'gps' | 'otro'>('taller');
  gpsFijado = signal(false);
  direccionOtro = signal('');
  tandaElegida = signal('Hoy · Media tarde (16:30)');

  nombreTallerEnvio = computed(() => {
    const auth = this.autorizaciones().find(a => a.status === 'active');
    if (auth?.mechanic_id) {
      const mec = this.mecanicos().find(m => m.id === auth.mechanic_id);
      if (mec?.full_name) return `Taller de ${mec.full_name}`;
    }
    return 'Taller Patagónico · Ruta 25 Km 4';
  });

  distanciaLugarEnvio = computed(() => {
    const l = this.lugarEnvio();
    return l === 'gps' ? '2,8 km' : l === 'otro' ? '3,5 km' : '4,2 km';
  });

  etiquetaLugarEnvio = computed(() => {
    const l = this.lugarEnvio();
    if (l === 'gps') return 'Ubicación GPS';
    if (l === 'otro') return this.direccionOtro().trim() || 'Otro domicilio';
    return this.nombreTallerEnvio().split(' · ')[0];
  });

  costoEnvioCalculado = computed(() => {
    const l = this.lugarEnvio();
    const baseNafta = l === 'gps' ? 1900 : l === 'otro' ? 2200 : 2500;
    return baseNafta + (this.arancelActual()?.total ?? 0);
  });

  totalConfirmarEnvio = computed(() => {
    const env = this.confirmandoEnvio();
    if (!env) return 0;
    return env.oferta.total_amount + this.costoEnvioCalculado();
  });

  iniciarConfirmacionEnvio(solicitud: SolicitudConOfertas, oferta: CotizacionBackend): void {
    this.confirmandoEnvio.set({ solicitud, oferta });
    this.pasoCheckout.set('envio');
    this.ordenCheckout.set(null);
    this.errorPago.set('');
    this.ciudadPago.set(oferta.branch_city || 'Trelew');
    this.cargarLogistica();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  seleccionarLugarEnvio(lugar: 'taller' | 'gps' | 'otro'): void {
    this.lugarEnvio.set(lugar);
    if (lugar === 'gps' && !this.gpsFijado()) {
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          () => this.gpsFijado.set(true),
          () => this.gpsFijado.set(true),
          { timeout: 4000 },
        );
      } else {
        this.gpsFijado.set(true);
      }
    }
  }

  confirmarEnvioYContinuar(): void {
    const env = this.confirmandoEnvio();
    if (!env) return;
    if (env.oferta.status !== 'SUBMITTED') {
      const match = this.pedidos().find(p => p.vendor_quote_id === env.oferta.id || p.parts_request_id === env.oferta.parts_request_id) ?? null;
      this.ordenCheckout.set(match);
      this.pasoCheckout.set('pago');
      return;
    }
    this.aceptar(env.oferta, true);
  }

  confirmarPagoCheckout(): void {
    const env = this.confirmandoEnvio();
    const orden = this.ordenCheckout()
      ?? (env ? this.pedidos().find(p => p.vendor_quote_id === env.oferta.id || p.parts_request_id === env.oferta.parts_request_id) ?? null : null);
    if (!orden) {
      this.errorPago.set('No encontramos el pedido de esta compra. Volvé a elegir la respuesta y probá de nuevo.');
      return;
    }
    if (!this.archivo()) return;
    this.subiendo.set(true);
    this.errorPago.set('');
    const archivo = this.archivo()!;
    this.api.subirFoto(archivo, 'proof').subscribe({
      next: url => {
        this.api.subirComprobante({
          orderId: orden.id,
          proofUrl: url,
          amount: this.totalConfirmarEnvio(),
          reference: this.referencia().trim() || undefined,
          deliveryCity: this.ciudadPago(),
          uploadedBy: this.api.idComprador,
        }).subscribe({
          next: () => {
            this.subiendo.set(false);
            this.eventos.update(m => { const n = { ...m }; delete n[orden.id]; return n; });
            this.recargar();
            // Pantalla de confirmación "Comprobante enviado" (datos reales del pedido).
            const c = this.corte();
            this.checkoutConfirmado.set({
              orden,
              titulo: env ? this.tituloSolicitud(env.solicitud) : `Pedido #TB-${orden.id.slice(0, 4).toUpperCase()}`,
              fotos: env ? (env.oferta.item_photo_url ? this.fotosDeCotizacion(env.oferta.item_photo_url) : this.fotosDeSolicitud(env.solicitud)) : [],
              detalle: env
                ? [this.marcaLimpia(env.oferta.part_brand) || 'Repuesto compatible', this.nombreVehiculo(env.solicitud.vehicle_id)].join(' · ')
                : this.ciudadPago(),
              archivo: archivo.name,
              monto: this.totalConfirmarEnvio(),
              hora: this.fmtHora(new Date().toISOString()),
              tanda: c ? `Próxima salida ${c.windowLabel} · ${this.fmtHora(c.dispatchAt)}` : this.tandaElegida(),
            });
            this.archivo.set(null);
            this.referencia.set('');
            this.abriendoId.set(null);
          },
          error: err => {
            this.subiendo.set(false);
            this.errorPago.set(err?.error?.detail ?? 'Error al registrar comprobante.');
          },
        });
      },
      error: () => {
        this.subiendo.set(false);
        this.errorPago.set('No se pudo subir la imagen.');
      },
    });
  }

  /** Confirmación → estado real del pedido en la tab Transferencias. */
  verEstadoCheckout(): void {
    const co = this.checkoutConfirmado();
    this.cerrarConfirmacionCheckout();
    this.tab.set('transferencias');
    if (co) {
      this.transferenciaSelId.set(co.orden.id);
      this.cargarEventosTransferencia();
    }
  }

  /** Confirmación → vuelve al paso de envío para cambiar el comprobante. */
  volverComprobanteCheckout(): void {
    this.checkoutConfirmado.set(null);
    this.pasoCheckout.set('pago');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  private cerrarConfirmacionCheckout(): void {
    this.checkoutConfirmado.set(null);
    this.confirmandoEnvio.set(null);
    this.ordenCheckout.set(null);
    this.pasoCheckout.set('envio');
  }

  readonly aliasCbu = { alias: 'TOOLBOX.PATAGONIA.MP', cbu: '0000003100084920114209' };
  datoCopiado = signal<'alias' | 'cbu' | null>(null);

  copiarDato(campo: 'alias' | 'cbu', valor: string): void {
    navigator.clipboard?.writeText(valor).then(() => {
      this.datoCopiado.set(campo);
      setTimeout(() => { if (this.datoCopiado() === campo) this.datoCopiado.set(null); }, 1800);
    }).catch(() => {});
  }

  irATransferenciaDeCotizacion(c: CotizacionBackend): void {
    const orden = this.pedidos().find(p => p.vendor_quote_id === c.id || p.parts_request_id === c.parts_request_id);
    this.tab.set('pedidos');
    if (orden) {
      this.abrirPago(orden, true);
      return;
    }
    this.api.pedidos(this.api.idComprador).subscribe({
      next: list => {
        this.pedidos.set(list);
        const match = list.find(p => p.vendor_quote_id === c.id || p.parts_request_id === c.parts_request_id)
          ?? list.find(p => p.status !== 'paid' && p.status !== 'delivered');
        if (match) this.abrirPago(match, true);
      },
      error: () => {},
    });
  }

  aceptar(c: CotizacionBackend, enCheckout = false): void {
    this.aceptandoId.set(c.id);
    this.api.aceptarCotizacion(c.id, this.api.idComprador).subscribe({
      next: orden => {
        this.aceptandoId.set(null);
        this.mensaje.set(`✓ Pedido #${orden.id.slice(0, 8)} generado — transferí y cargá el comprobante.`);
        if (!this.pedidos().some(p => p.id === orden.id)) {
          this.pedidos.update(list => [orden, ...list]);
        }
        if (enCheckout) {
          this.ordenCheckout.set(orden);
          this.pasoCheckout.set('pago');
        } else {
          this.confirmandoEnvio.set(null);
          this.tab.set('pedidos');
          this.abrirPago(orden, true);
        }
        this.recargar();
      },
      error: err => {
        this.aceptandoId.set(null);
        this.mensaje.set(`⚠ ${err?.error?.detail ?? 'No se pudo aceptar la cotización.'}`);
      },
    });
  }

  decidirListaMecanico(s: SolicitudBackend, approved: boolean): void {
    this.api.aprobarListaMecanico(s.id, approved).subscribe({
      next: () => {
        this.mensaje.set(approved ? '✓ Lista aprobada y enviada a mostradores.' : 'Lista rechazada.');
        this.recargar();
      },
    });
  }

  responderConsulta(requestId: string, clarificationId: string, text: string): void {
    if (!text.trim()) return;
    this.api.responderAclaracion(clarificationId, { answerText: text.trim() }).subscribe({
      next: () => this.recargar(),
    });
  }

  abrirPago(p: PedidoBackend, forzar = false): void {
    this.abriendoId.set(forzar ? p.id : (this.abriendoId() === p.id ? null : p.id));
    this.ciudadPago.set(p.delivery_city || 'Trelew');
    this.cargarLogistica();
  }

  cambiarCiudad(c: string): void {
    this.ciudadPago.set(c);
    this.cargarLogistica();
  }

  private cargarLogistica(): void {
    const c = this.ciudadPago();
    this.api.proximoCorte(c).subscribe({ next: x => this.corte.set(x), error: () => {} });
    if (c !== 'Trelew') {
      this.api.arancel('Trelew', c).subscribe({ next: a => this.arancelActual.set(a), error: () => {} });
    } else {
      this.arancelActual.set(null);
    }
  }

  onArchivo(ev: Event): void {
    this.archivo.set((ev.target as HTMLInputElement).files?.[0] ?? null);
  }

  totalAPagar(p: PedidoBackend): number {
    return Math.round((p.total_amount - (p.shipping_cost ?? 0) + (this.arancelActual()?.total ?? 0)) * 100) / 100;
  }

  enviarComprobante(p: PedidoBackend): void {
    const f = this.archivo();
    if (!f) return;
    this.subiendo.set(true);
    this.api.subirFoto(f, 'proof').subscribe({
      next: url => {
        this.api.subirComprobante({
          orderId: p.id,
          proofUrl: url,
          amount: this.totalAPagar(p),
          reference: this.referencia().trim() || undefined,
          deliveryCity: this.ciudadPago(),
          uploadedBy: this.api.idComprador,
        }).subscribe({
          next: () => {
            this.subiendo.set(false);
            this.abriendoId.set(null);
            // El timeline de la orden queda desactualizado: limpiar la caché
            // para que la sección Transferencias vuelva a pedirlo.
            this.eventos.update(m => { const n = { ...m }; delete n[p.id]; return n; });
            this.mensaje.set('✓ Comprobante enviado para verificación antes del corte.');
            this.sonido.reproducir('send-message');
            this.recargar();
          },
          error: err => {
            this.subiendo.set(false);
            this.errorPago.set(err?.error?.detail ?? 'Error al registrar comprobante.');
          },
        });
      },
      error: () => {
        this.subiendo.set(false);
        this.errorPago.set('No se pudo subir la imagen.');
      },
    });
  }

  verTimeline(p: PedidoBackend): void {
    if (this.timelineAbierta() === p.id) { this.timelineAbierta.set(null); return; }
    this.timelineAbierta.set(p.id);
    this.api.lineaDeTiempo(p.id).subscribe({
      next: ev => this.eventos.update(m => ({ ...m, [p.id]: ev })),
      error: () => {},
    });
  }

  autorizarReceptorPedido(p: PedidoBackend): void {
    const name = window.prompt('Nombre completo de quien recibe:');
    if (!name?.trim()) return;
    const dni = window.prompt('DNI del receptor:');
    if (!dni?.trim()) return;
    this.api.autorizarReceptor(p.id, { name: name.trim(), dni: dni.trim() }).subscribe({
      next: () => this.mensaje.set(`✓ Receptor ${name.trim()} autorizado.`),
    });
  }

  verConstanciaInterna(p: PedidoBackend): void {
    const win = window.open('', '_blank', 'width=540,height=600');
    if (!win) return;
    win.document.write(`<html><body style="font-family:monospace;padding:24px;background:#111;color:#f5f5f5"><h2>TOOLBOX PATAGONIA · CONSTANCIA INTERNA</h2><p>Operación #${p.id}</p><p>Ciudad: ${p.delivery_city ?? 'Trelew'}</p><p>Total: ARS $ ${p.total_amount.toLocaleString('es-AR')}</p><p>Chequeo presencial en entrega = sin devolución.</p><button onclick="window.print()">Imprimir</button></body></html>`);
    win.document.close();
  }

  solicitarReembolso(p: PedidoBackend): void {
    const motivo = window.prompt('Motivo (stock_break / discrepancy / cancelled):', 'stock_break');
    if (!motivo?.trim()) return;
    this.api.crearReembolso({
      orderId: p.id,
      buyerId: this.api.idComprador,
      resolutionType: 'refund_transfer',
      reason: 'discrepancy',
      amount: p.total_amount,
      notes: motivo.trim(),
    }).subscribe({
      next: () => {
        this.mensaje.set('✓ Solicitud de reembolso enviada a Administración.');
        this.sonido.reproducir('send-message');
      },
      error: () => this.sonido.reproducir('validation-error'),
    });
  }

  habilitarMecanico(vehicleId: string, mechanicId: string): void {
    this.api.otorgarAutorizacion({ vehicleId, ownerId: this.api.idComprador, mechanicId, hours: 72 }).subscribe({
      next: () => {
        this.mensaje.set('✓ Permiso temporal habilitado por 72 horas.');
        this.sonido.reproducir('action-success');
        this.recargar();
      },
      error: () => this.sonido.reproducir('validation-error'),
    });
  }

  revocarPermiso(authId: string): void {
    this.api.revocarAutorizacion(authId, this.api.idComprador).subscribe({
      next: () => {
        this.mensaje.set('Permiso revocado.');
        this.sonido.reproducir('action-success');
        this.recargar();
      },
      error: () => this.sonido.reproducir('validation-error'),
    });
  }

  // ── MI GARAJE ─────────────────────────────────────────────────────────────

  formatearKm(n: number | null | undefined): string {
    return n == null ? '—' : Math.round(n).toLocaleString('es-AR');
  }

  etiquetaPeriodo(valor: string | null | undefined): string {
    return PERIODOS_SERVICE.find(p => p.valor === valor)?.etiqueta ?? '';
  }

  fotoVehiculo(v: VehiculoBackend): string | null {
    const modelo = `${v.brand} ${v.model}`.toLowerCase();
    if (modelo.includes('passat')) return '/img/veh-passat.jpg';
    if (modelo.includes('ranger')) return '/img/veh-ranger.jpg';
    if (modelo.includes('hilux')) return '/img/veh-hilux.jpg';
    return null;
  }

  abrirWizard(): void {
    this.wizardPaso.set(1);
    this.wizardError.set('');
    this.perfilSvc.abrir();
  }

  rangoSeleccionado(km: number): boolean {
    return Number(this.perfilSvc.draft().km) === km;
  }

  cerrarWizard(): void {
    this.perfilSvc.cerrar();
  }

  wizardAtras(): void {
    this.wizardError.set('');
    this.wizardPaso.update(p => Math.max(1, p - 1));
  }

  wizardSiguiente(): void {
    const paso = this.wizardPaso();
    const d = this.perfilSvc.draft();
    this.wizardError.set('');
    if (paso === 1) {
      const km = Number(d.km);
      if (d.km === '' || !Number.isFinite(km) || km < 0) {
        this.wizardError.set('Ingresá el kilometraje actual o elegí un rango.');
        this.sonido.reproducir('validation-error');
        return;
      }
      this.wizardPaso.set(2);
      return;
    }
    if (paso === 2) {
      if (!d.periodo && d.service === '') {
        this.wizardError.set('Indicá cuándo fue el último service.');
        this.sonido.reproducir('validation-error');
        return;
      }
      this.wizardPaso.set(3);
      return;
    }
    this.guardarPerfil();
  }

  guardarPerfil(): void {
    if (!this.perfilSvc.draftValido()) {
      this.wizardError.set('Faltan datos: kilometraje, último service y uso habitual.');
      this.sonido.reproducir('validation-error');
      return;
    }
    this.perfilSvc.guardar();
    this.sonido.reproducir('action-success');
    this.wizardPaso.set(1);
  }

  abrirKmModal(): void {
    const km = this.perfilSvc.perfil().km;
    this.kmInput.set(km != null ? String(km) : '');
    this.kmModalAbierto.set(true);
  }

  guardarKm(): void {
    const n = Number(this.kmInput());
    if (this.kmInput() === '' || !Number.isFinite(n) || n < 0) {
      this.sonido.reproducir('validation-error');
      return;
    }
    this.perfilSvc.actualizarKm(Math.round(n));
    this.sonido.reproducir('action-success');
    this.kmModalAbierto.set(false);
  }

  abrirCambio(sistema: SistemaMantenimiento): void {
    const p = this.perfilSvc.perfil();
    const referencia = p.ultimosCambios[sistema] ?? p.km;
    this.cambioKm.set(referencia != null ? String(referencia) : '');
    this.cambioSistema.set(sistema);
  }

  confirmarCambio(): void {
    const sistema = this.cambioSistema();
    const n = Number(this.cambioKm());
    if (!sistema || this.cambioKm() === '' || !Number.isFinite(n) || n < 0) {
      this.sonido.reproducir('validation-error');
      return;
    }
    this.perfilSvc.registrarCambio(sistema, Math.round(n));
    this.sonido.reproducir('action-success');
    this.cambioSistema.set(null);
  }

  abrirKit(sistema: SistemaMantenimiento): void {
    this.kitSistema.set(sistema);
    this.kitEnviado.set(false);
    this.kitError.set('');
    this.enviandoKit.set(false);
  }

  cerrarKit(): void {
    this.kitSistema.set(null);
    this.enviandoKit.set(false);
  }

  kitDe(sistema: SistemaMantenimiento | null): { titulo: string; items: string[] } | null {
    return sistema ? KITS_MANTENIMIENTO[sistema] : null;
  }

  enviarKit(): void {
    const sistema = this.kitSistema();
    const auto = this.vehiculoActivo();
    if (!sistema || !auto) return;
    const kit = KITS_MANTENIMIENTO[sistema];
    const detalle = `${kit.titulo} · ${auto.brand} ${auto.model} ${auto.year}`;
    this.enviandoKit.set(true);
    this.kitError.set('');
    this.api.crearSolicitud({
      customerId: this.api.idComprador,
      vehicleId: auto.id,
      urgencyLevel: 'STANDARD',
      items: kit.items.map(partName => ({ partName, description: detalle, quantity: 1 })),
    }).subscribe({
      next: () => {
        this.enviandoKit.set(false);
        this.kitEnviado.set(true);
        this.sonido.reproducir('send-message');
        this.recargar();
      },
      error: () => {
        this.enviandoKit.set(false);
        this.kitError.set('No se pudo enviar el pedido. Probá de nuevo.');
      },
    });
  }

  irACotizacionesDesdeKit(): void {
    this.cerrarKit();
    this.tab.set('cotizaciones');
    this.subVista.set('requests');
  }

  nombreSistema(id: SistemaMantenimiento): string {
    return SISTEMAS_MANTENIMIENTO.find(s => s.id === id)?.nombre ?? '';
  }

  etiquetaSistema(s: SistemaEstado): string {
    switch (s.estado) {
      case 'vencido': return 'Vencido';
      case 'proximo': return 'Próximo';
      case 'ok': return 'Al día';
      case 'sin-km': return 'Falta km';
      default: return 'Sin registro';
    }
  }

  claseBadgeSistema(s: SistemaEstado): string {
    switch (s.estado) {
      case 'vencido': return 'bg-rose-500/15 text-rose-300 border border-rose-500/30';
      case 'proximo': return 'bg-amber-400/15 text-amber-300 border border-amber-400/30';
      case 'ok': return 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
      default: return 'bg-white/[0.05] text-stone-400 border border-white/10';
    }
  }

  claseTextoRestante(s: SistemaEstado): string {
    return s.estado === 'vencido' ? 'font-bold text-rose-300'
      : s.estado === 'proximo' ? 'font-bold text-amber-300'
      : 'font-bold text-emerald-400';
  }

  textoRestante(s: SistemaEstado): string {
    if (s.restante == null) return '';
    if (s.restante < 0) return `Vencido hace ${this.formatearKm(Math.abs(s.restante))} km`;
    if (s.restante === 0) return 'Vence ahora';
    return `Faltan ${this.formatearKm(s.restante)} km`;
  }

  claseBarraSistema(s: SistemaEstado): string {
    return s.estado === 'vencido' ? 'bg-rose-400'
      : s.estado === 'proximo' ? 'bg-amber-400'
      : 'bg-emerald-400';
  }

  /** El mockup destaca en ámbar sólo los kits de sistemas que necesitan atención. */
  claseBotonKit(s: SistemaEstado): string {
    return s.estado === 'vencido' || s.estado === 'proximo'
      ? 'bg-highlight hover:bg-highlightDim text-ink'
      : 'bg-white/[0.08] hover:bg-white/[0.14] text-stone-200';
  }

  solicitudesDelVehiculo(vehicleId: string): number {
    return this.solicitudes().filter(s => s.vehicle_id === vehicleId).length;
  }

  respuestasDelVehiculo(vehicleId: string): number {
    return this.solicitudes()
      .filter(s => s.vehicle_id === vehicleId)
      .reduce((total, s) => total + (s.cotizaciones?.length ?? 0), 0);
  }

  pedidosDelVehiculo(vehicleId: string): number {
    const ids = new Set(this.solicitudes().filter(s => s.vehicle_id === vehicleId).map(s => s.id));
    return this.pedidos().filter(p => ids.has(p.parts_request_id)).length;
  }

  irABuscar(): void {
    this.router.navigate(['/que-necesitas']);
  }

  buscarRepuesto(consulta: string): void {
    const q = consulta.trim();
    this.router.navigate(['/buscar'], { queryParams: q ? { q } : {} });
  }

  cerrarSesion(): void {
    this.menuUsuarioAbierto.set(false);
    setRolSesion(null);
    sessionStorage.removeItem('toolbox-usuario');
    void this.sb.cerrarSesion();
    this.router.navigate(['/']);
  }

  alternarMenuUsuario(): void {
    this.menuUsuarioAbierto.update(abierto => !abierto);
  }

  cerrarMenuUsuario(): void {
    this.menuUsuarioAbierto.set(false);
  }

  fotosDeCotizacion(url: string | null): string[] {
    if (!url) return [];
    return url.split(',').map(u => u.trim()).filter(Boolean);
  }
}
