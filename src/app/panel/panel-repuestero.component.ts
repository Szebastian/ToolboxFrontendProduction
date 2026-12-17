import { Component, HostListener, OnDestroy, OnInit, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  AclaracionBackend,
  CorteBackend,
  CotizacionBackend,
  DemoApiService,
  LiquidacionAdminBackend,
  SolicitudBackend,
  TandaBackend,
  TramoEnvioBackend,
  usuarioSesion,
  setUsuarioSesion,
  VehiculoFichaBackend,
} from '../../application/services/demo-api.service';
import { SupabaseService, type TiendaHabilitada } from '../../application/services/supabase.service';
import { RemoteCameraService } from '../../application/services/remote-camera.service';
import { rolSesion, setRolSesion } from '../sesion';
import { SonidoService } from '../core/sonido.service';
import { DeteccionSolicitudes } from '../core/deteccion-solicitudes';
import { BotonSonidoComponent } from '../shared/boton-sonido.component';
import { DockRepuesteroComponent } from '../shared/dock-repuestero.component';
import { ArticuloInventario, ArticuloInventarioInput, InventarioTiendaService } from '../../application/services/inventario-tienda.service';
import { firstValueFrom, forkJoin, map, retry, timeout } from 'rxjs';

type TabId = 'cotizar' | 'stock' | 'retirados' | 'retiros' | 'historial' | 'liquidaciones';
type FiltroCola = 'todas' | 'urgentes' | 'con_foto' | 'con_oem';
type FiltroStock = 'todos' | 'basicos' | 'sin_foto' | 'pausados';

@Component({
  selector: 'app-panel-repuestero',
  standalone: true,
  imports: [CommonModule, FormsModule, BotonSonidoComponent, DockRepuesteroComponent],
  styles: [`
    :host {
      display: block;
      width: 100%;
      min-height: 100vh;
      background-color: var(--bg-canvas-warm, var(--bg-canvas-warm));
      background-image:
        radial-gradient(ellipse 95% 85% at 50% 18%, #E1A679 0%, #CE8E5E 52%, #B87647 100%);
      background-attachment: fixed;
      color: var(--text-on-warm, var(--m3-ink));
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", sans-serif;
      -webkit-font-smoothing: antialiased;
      /* clip en vez de hidden: recorta el desborde horizontal SIN crear un
         scroll container, así el aside sticky sigue funcionando. */
      overflow-x: clip;
    }
    .counter-card {
      background: var(--surface-card, var(--m3-surface-container));
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow:
        0 24px 60px -15px rgba(92, 45, 25, 0.38),
        0 12px 28px rgba(0, 0, 0, 0.24),
        inset 0 1px 1px rgba(255, 255, 255, 0.14);
    }
    /* Filtros del mostrador: cuando hay más píldoras a la derecha, el borde
       derecho se desvanece para señalar el scroll horizontal. La clase se
       quina solo (chipsAlFinal) cuando el scroll llega al final. */
    .chips-fade {
      -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 36px), transparent);
      mask-image: linear-gradient(to right, #000 calc(100% - 36px), transparent);
    }
    /* ── Transición estilo Typeform al confirmar «Tengo en stock»:
       la pregunta sale hacia arriba y la siguiente vista (barra + precio + foto)
       entra desplazándose desde abajo, escalonada, con easing suave. ── */
    @keyframes tfvIn {
      from { opacity: 0; transform: translateY(20px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @keyframes tfvOut {
      from { opacity: 1; transform: translateY(0); }
      to { opacity: 0; transform: translateY(-16px); }
    }
    .tfv-in {
      animation: tfvIn 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    .tfv-out {
      animation: tfvOut 0.2s ease-in forwards;
    }
    button:focus-visible {
      outline: 2px solid var(--m3-highlight);
      outline-offset: 2px;
    }
  `],
  template: `
  <div class="min-h-screen w-full flex text-ink">
  <!-- SIDEBAR DEL MOSTRADOR -->
  <aside class="hidden md:flex md:sticky md:top-0 md:h-screen md:w-[272px] shrink-0 bg-surface-container-low/95 backdrop-blur-2xl border-r border-white/10 flex-col justify-between gap-3 overflow-y-auto overscroll-contain p-4 text-stone-100">
    <div class="space-y-3 lg:space-y-4">
      <!-- BRAND -->
      <div class="flex items-center gap-3 min-h-10 px-1 group">
        <div class="w-11 h-11 rounded-xl bg-surface-container-high p-1 border border-white/15 flex items-center justify-center overflow-hidden shrink-0">
          <img src="/hoy-mark.png" alt="Hoy Repuestos" class="w-full h-full object-contain rounded-lg" />
        </div>
        <div class="min-w-0">
          <div class="text-[15px] font-extrabold tracking-tight text-white leading-tight">Hoy Repuestos</div>
          <div class="text-[13px] text-amber-300 font-semibold truncate mt-1">{{ nombreTienda() }}</div>
        </div>
      </div>

        <div class="rounded-xl bg-surface-container-high border border-white/10 px-3 py-2.5 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" [class]="online() ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]' : 'bg-amber-400'"></span>
            <span class="text-[13px] font-semibold text-white truncate">{{ online() ? 'En línea' : 'Pausado' }}</span>
          </div>
          <button type="button" (click)="alternarOnline()"
            class="min-h-9 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-stone-200 cursor-pointer transition shrink-0">
            {{ online() ? 'Pausar' : 'Reanudar' }}
          </button>
        </div>

        <!-- NAVEGACIÓN: módulos disponibles del panel -->
      <nav class="space-y-1 text-[13px] font-medium" aria-label="Secciones del mostrador">
        <button type="button" (click)="tab.set('cotizar')" [attr.aria-current]="tab() === 'cotizar' ? 'page' : null"
          [class]="tab() === 'cotizar' ? 'w-full flex items-center justify-between min-h-11 px-3.5 py-2 rounded-xl bg-amber-400 text-ink font-extrabold shadow-sm cursor-pointer' : 'w-full flex items-center justify-between min-h-11 px-3.5 py-2 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
          <span class="flex items-center gap-2.5 min-w-0">
            <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"></path></svg>
            <span class="truncate">Mostrador</span>
          </span>
          <span [class]="tab() === 'cotizar' ? 'min-w-5 h-5 px-1.5 rounded-full bg-surface-container/15 text-ink text-[11px] font-mono font-extrabold flex items-center justify-center' : 'min-w-5 h-5 px-1.5 rounded-full bg-amber-400/15 text-amber-300 text-[11px] font-mono font-bold flex items-center justify-center'">
            {{ pendientes().length }}
          </span>
        </button>

        @if (stockHabilitado()) {
        <button type="button" (click)="tab.set('stock')" [attr.aria-current]="tab() === 'stock' ? 'page' : null"
          [class]="tab() === 'stock' ? 'w-full flex items-center justify-between min-h-11 px-3.5 py-2 rounded-xl bg-amber-400 text-ink font-extrabold shadow-sm cursor-pointer' : 'w-full flex items-center justify-between min-h-11 px-3.5 py-2 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
          <span class="flex items-center gap-2.5 min-w-0">
            <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21 16-9 5-9-5V8l9-5 9 5v8Z"></path><path d="m3.3 7 8.7 5 8.7-5M12 22V12"></path></svg>
            <span class="truncate">Mi Stock</span>
          </span>
          <span [class]="tab() === 'stock' ? 'min-w-5 h-5 px-1.5 rounded-full bg-surface-container/15 text-ink text-[10px] font-mono font-extrabold flex items-center justify-center' : 'min-w-5 h-5 px-1.5 rounded-full bg-white/10 text-stone-200 text-[10px] font-mono font-bold flex items-center justify-center'">
            {{ stockActivos() }}
          </span>
        </button>
        }

        <button type="button" (click)="tab.set('historial')" [attr.aria-current]="tab() === 'historial' ? 'page' : null"
          [class]="tab() === 'historial' ? 'w-full flex items-center justify-between min-h-11 px-3.5 py-2 rounded-xl bg-amber-400 text-ink font-extrabold shadow-sm cursor-pointer' : 'w-full flex items-center justify-between min-h-11 px-3.5 py-2 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
          <span class="flex items-center gap-2.5 min-w-0">
            <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M12 6v6l4 2"></path></svg>
            <span class="truncate">Seguimiento</span>
          </span>
          <span [class]="tab() === 'historial' ? 'min-w-5 h-5 px-1.5 rounded-full bg-surface-container/15 text-ink text-[11px] font-mono font-extrabold flex items-center justify-center' : 'min-w-5 h-5 px-1.5 rounded-full bg-white/10 text-stone-200 text-[11px] font-mono font-bold flex items-center justify-center'">
            {{ misCotizaciones().length }}
          </span>
        </button>

        <button type="button" (click)="tab.set('liquidaciones')" [attr.aria-current]="tab() === 'liquidaciones' ? 'page' : null"
          [class]="tab() === 'liquidaciones' ? 'w-full flex items-center justify-between min-h-11 px-3.5 py-2 rounded-xl bg-amber-400 text-ink font-extrabold shadow-sm cursor-pointer' : 'w-full flex items-center justify-between min-h-11 px-3.5 py-2 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
          <span class="flex items-center gap-2.5 min-w-0">
            <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"></rect><path d="M2 10h20"></path></svg>
            <span class="truncate">Caja y Liquidaciones</span>
          </span>
        </button>

        <!-- Accesos de trabajo (no son secciones principales) -->
        <div class="pt-1 mt-1 border-t border-white/[0.08] space-y-1">
          <button type="button" (click)="tab.set('retirados')"
            class="w-full flex items-center justify-between min-h-11 px-3.5 py-1.5 rounded-xl text-stone-400 hover:bg-white/[0.06] hover:text-white transition cursor-pointer text-left">
            <span class="flex items-center gap-2.5 min-w-0 text-[12px]">
              <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><path d="m22 4-10 10.01-3-3"></path></svg>
              <span class="truncate">Retiros confirmados</span>
            </span>
            <span class="min-w-5 h-5 px-1.5 rounded-full bg-emerald-400/15 text-emerald-300 text-[11px] font-mono font-bold flex items-center justify-center"
                  [title]="listosParaTanda() + ' bultos listos de ' + cotizacionesAceptadas().length + ' pedidos aceptados'">
              {{ contadorRetirados() }}
            </span>
          </button>
          <button type="button" (click)="tab.set('retiros')"
            class="w-full flex items-center justify-between min-h-11 px-3.5 py-1.5 rounded-xl text-stone-400 hover:bg-white/[0.06] hover:text-white transition cursor-pointer text-left">
            <span class="flex items-center gap-2.5 min-w-0 text-[12px]">
              <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18"></path></svg>
              <span class="truncate">Horarios de retiro</span>
            </span>
            <span class="shrink-0 px-1.5 py-0.5 rounded-md bg-white/10 text-stone-300 font-mono text-[10px]">
              {{ horaProximoRetiro() }}
            </span>
          </button>
        </div>
      </nav>

      <!-- Sesiones del mostrador: arriba, junto a la navegación, para que
           siempre esté a la vista en pantallas chicas -->
      <div class="sesiones-mostrador p-2.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[10px] font-mono uppercase tracking-wider text-stone-400">Sesiones activas</span>
          <button type="button" (click)="mostrarModalCamara.set(true)"
                  class="min-h-11 inline-flex items-center px-2.5 rounded bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/20 text-[10px] font-mono font-bold text-amber-300 uppercase transition cursor-pointer">
            Vincular
          </button>
        </div>
        <div class="space-y-1 text-xs">
          <div class="flex items-center justify-between text-stone-200">
            <span class="font-semibold">PC Mostrador</span>
            <span class="text-[11px] font-mono text-amber-300">Principal</span>
          </div>
          <div class="flex items-center justify-between text-stone-300">
            <span>Celular Depósito</span>
            <span class="text-[11px] font-mono font-bold" [class.text-emerald-400]="mobileConnected()" [class.text-stone-500]="!mobileConnected()">
              {{ mobileConnected() ? 'En línea' : 'Sin sesión' }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- PERFIL DEL VENDEDOR -->
    <div class="space-y-1.5">
      <div class="flex items-center gap-3 px-2 pt-2 border-t border-white/[0.08]">
        <div class="w-8 h-8 rounded-full bg-amber-400 text-ink font-bold text-xs flex items-center justify-center shrink-0">{{ inicialesTienda() }}</div>
        <div class="min-w-0 flex-1">
          <div class="text-xs font-bold text-white truncate">{{ nombreVendedor() }}</div>
          <div class="text-[11px] text-stone-400 truncate">{{ direccionMostrador() }}</div>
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

      <div class="space-y-1.5">
        <button type="button" (click)="abrirSalidaDirecta()"
          class="w-full flex items-center justify-center gap-2 min-h-11 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-rose-400/15 border border-white/10 hover:border-rose-400/30 text-xs font-semibold text-stone-300 hover:text-rose-200 cursor-pointer transition">
          <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"></path>
          </svg>
          <span>Cerrar sesión</span>
        </button>
      </div>
    </div>
  </aside>

  <!-- ÁREA DE TRABAJO PRINCIPAL -->
  <div class="flex-1 flex flex-col min-w-0">
    <main class="flex-1 px-3 sm:px-6 pt-20 md:pt-5 pb-24 md:py-7 space-y-3 sm:space-y-5 max-w-[1440px] w-full mx-auto">

      <!-- TOPBAR COMPACTA: en móvil 316px+ la ciudad y los badges entran en una fila limpia sin cortar -->
      <header class="space-y-1.5 sm:space-y-2 lg:hidden">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-3">
          <!-- Identidad del mostrador separada de sus acciones para evitar una cabecera apretada. -->
          <div class="sm:hidden">
            <p class="text-xs font-bold uppercase tracking-wider text-ink/75 truncate">
              Mostrador @if (ciudadTienda()) { · {{ ciudadTienda() }} }
            </p>
          </div>

          <!-- Nombre completo del comercio (sin truncar en móvil) -->
          <div class="min-w-0 flex-1">
            <p class="hidden sm:block text-[11px] font-bold uppercase tracking-wider text-ink/70">
              Mostrador en vivo @if (ciudadTienda()) { · {{ ciudadTienda() }} }
            </p>
            <h1 class="text-[21px] sm:text-3xl font-extrabold tracking-[-0.04em] sm:tracking-tight text-ink leading-tight sm:truncate">{{ nombreTienda() }}</h1>
          </div>

          <!-- ALERTA EN VIVO DEL CADETE: solo con tramos reales en ruta -->
          @if (cadeteEnCamino().length) {
            <div class="shrink-0 max-w-full px-4 py-2.5 rounded-2xl bg-surface-container border border-emerald-400/45 text-white shadow-lg flex items-center gap-3.5">
              <div class="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z"></path></svg>
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2 text-xs font-extrabold text-emerald-300">
                  <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span>Cadete en camino · {{ cadeteEnCamino()[0].fase }}</span>
                </div>
                <div class="text-xs text-stone-300 mt-0.5 truncate">
                  Retira <strong class="text-white">{{ cadeteEnCamino().length }} {{ cadeteEnCamino().length === 1 ? 'paquete confirmado' : 'paquetes confirmados' }}</strong>
                  ({{ cadeteEnCamino().map(p => p.codigo).join(', ') }})
                </div>
              </div>
            </div>
          }

          <!-- Próximo retiro en desktop -->
          <div class="hidden sm:flex items-center gap-2 shrink-0">
            <button type="button" (click)="tab.set('retiros')"
              class="shrink-0 min-h-[44px] px-4 py-2 rounded-2xl bg-surface-container hover:bg-surface-container-highest shadow-sm flex items-center gap-3 cursor-pointer transition">
              <span class="text-left">
                <span class="block text-[11px] font-bold uppercase tracking-wider text-stone-400">Próximo retiro</span>
                <span class="block text-[28px] font-black leading-none text-amber-300 font-mono">{{ horaProximoRetiro() }}</span>
              </span>
              <svg aria-hidden="true" class="w-4 h-4 text-stone-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"></path></svg>
            </button>
          </div>
        </div>
        <p class="hidden sm:block text-xs text-ink/80 font-medium">En 2 pasos: el precio y la foto real. Siempre en mostrador.</p>
      </header>

      <section class="hidden lg:grid lg:grid-cols-[minmax(220px,0.85fr)_minmax(430px,1.4fr)] gap-5 items-end" aria-label="Resumen del mostrador">
        <div class="min-w-0 pb-1">
          <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-low/15 border border-surface-container-low/15 text-xs font-bold uppercase tracking-[0.08em] text-ink">
            <span class="w-1.5 h-1.5 rounded-full" [class]="online() ? 'bg-emerald-700' : 'bg-amber-700'"></span>
            Mostrador en vivo @if (ciudadTienda()) { · {{ ciudadTienda() }} }
          </div>
          <h1 class="text-3xl xl:text-4xl font-extrabold tracking-tight text-ink leading-[1.08] mt-2">{{ nombreTienda() }}</h1>
          <p class="text-sm xl:text-base font-medium text-ink/85 mt-2">En 2 pasos: el precio y la foto real. Siempre en mostrador.</p>
          @if (cadeteEnCamino().length) {
            <div class="mt-3 px-3 py-2 rounded-xl bg-surface-container-low border border-emerald-400/45 text-white flex items-center gap-2.5">
              <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
              <div class="min-w-0">
                <div class="text-[11px] font-extrabold text-emerald-300">Cadete en camino · {{ cadeteEnCamino()[0].fase }}</div>
                <div class="text-[11px] text-stone-300 truncate">{{ cadeteEnCamino().length }} {{ cadeteEnCamino().length === 1 ? 'paquete confirmado' : 'paquetes confirmados' }} · {{ cadeteEnCamino().map(p => p.codigo).join(', ') }}</div>
              </div>
            </div>
          }
        </div>

        <div class="space-y-2.5 min-w-0">
          <div class="flex justify-end">
            <button type="button" (click)="tab.set('retiros')"
              class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-low text-stone-100 hover:bg-surface-container-high text-[11px] font-semibold shadow-sm cursor-pointer transition">
              <span class="w-2 h-2 rounded-full bg-amber-400"></span>
              <span>PRÓXIMO RETIRO</span>
              <span class="font-mono font-bold text-amber-300">{{ horaProximoRetiro() }}</span>
              <svg class="w-3.5 h-3.5 text-stone-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"></path></svg>
            </button>
          </div>
          <div class="grid grid-cols-3 gap-2.5">
            <div class="rounded-2xl bg-surface-container-low border border-white/10 px-3.5 py-3 shadow-md">
              <div class="text-[10px] font-bold uppercase tracking-[0.08em] text-stone-400">Pendientes hoy</div>
              <div class="text-2xl font-extrabold text-white font-mono mt-0.5 tabular-nums">{{ pendientes().length }}</div>
              <div class="text-[11px] text-stone-300 mt-0.5">En espera</div>
            </div>
            <div class="rounded-2xl bg-surface-container-low border border-white/10 px-3.5 py-3 shadow-md">
              <div class="text-[10px] font-bold uppercase tracking-[0.08em] text-stone-400">Efectividad</div>
              <div class="text-2xl font-extrabold text-amber-300 font-mono mt-0.5 tabular-nums">{{ efectividad().pct }}%</div>
              <div class="text-[11px] text-stone-300 mt-0.5">{{ efectividad().ganadas }} de {{ efectividad().total }} cotizadas</div>
            </div>
            <button type="button" (click)="tab.set('liquidaciones')"
              class="text-left rounded-2xl bg-surface-container-low hover:bg-surface-container-high border border-white/10 px-3.5 py-3 shadow-md cursor-pointer transition">
              <div class="text-[10px] font-bold uppercase tracking-[0.08em] text-stone-400">A cobrar (CBU)</div>
              <div class="text-xl xl:text-2xl font-extrabold text-emerald-300 font-mono mt-0.5 tabular-nums">$ {{ netoLiquidar().toLocaleString('es-AR') }}</div>
              <div class="text-[11px] text-stone-300 mt-0.5">Liquidación programada</div>
            </button>
          </div>
        </div>
      </section>

      <!-- Indicadores del comercio: siempre visibles al cambiar de módulo. -->
      <section class="grid grid-cols-3 gap-2 sm:gap-4 lg:hidden" aria-label="Resumen del mostrador">
        <div class="counter-card min-w-0 min-h-[88px] rounded-xl sm:rounded-2xl px-2.5 sm:px-5 py-2.5 sm:py-4 text-stone-100 flex flex-col items-center justify-center gap-1 text-center">
          <div class="w-full min-w-0">
            <div class="text-[9px] sm:text-[11px] font-mono uppercase tracking-wide sm:tracking-wider text-stone-400 truncate">Pendientes</div>
            <div class="font-mono text-lg sm:text-2xl font-extrabold text-white mt-0.5 tabular-nums leading-tight">{{ pendientes().length }}</div>
          </div>
          <div class="w-full text-[9px] sm:text-[11px] text-amber-300 font-semibold truncate">En espera</div>
        </div>

        <div class="counter-card min-w-0 min-h-[88px] rounded-xl sm:rounded-2xl px-2.5 sm:px-5 py-2.5 sm:py-4 text-stone-100 flex flex-col items-center justify-center gap-1 text-center">
          <div class="w-full min-w-0">
            <div class="text-[9px] sm:text-[11px] font-mono uppercase tracking-wide sm:tracking-wider text-stone-400 truncate">Efectividad</div>
            <div class="font-mono text-lg sm:text-2xl font-extrabold text-amber-300 mt-0.5 tabular-nums leading-tight">{{ efectividad().pct }}%</div>
          </div>
          <div class="w-full text-[9px] sm:text-[11px] text-stone-400 truncate">{{ efectividad().ganadas }}/{{ efectividad().total }} cotizadas</div>
        </div>

        <div class="counter-card min-w-0 min-h-[88px] rounded-xl sm:rounded-2xl px-2.5 sm:px-5 py-2.5 sm:py-4 text-stone-100 flex flex-col items-center justify-center gap-1 text-center">
          <div class="w-full min-w-0">
            <div class="text-[9px] sm:text-[11px] font-mono uppercase tracking-wide sm:tracking-wider text-stone-400 truncate">A cobrar</div>
            <div class="font-mono text-[13px] sm:text-2xl font-extrabold text-emerald-400 mt-0.5 tabular-nums truncate leading-tight">$ {{ netoLiquidar().toLocaleString('es-AR') }}</div>
          </div>
          <div class="w-full text-[9px] sm:text-[11px] text-amber-300 font-mono truncate">Programada</div>
        </div>
      </section>

      <!-- AVISOS DE ACCIONES FUERA DE COTIZAR (Retirados, Horarios, Liquidar):
           en Cotizar el mensaje vive junto al botón de envío… salvo que no haya
           solicitud elegida (p. ej. sesión requerida): ahí se ve acá arriba. -->
      @if ((tab() !== 'cotizar' || !elegida()) && mensaje()) {
        <div class="px-4 py-3 rounded-2xl bg-white/[0.05] border border-white/10">
          <p class="text-xs font-mono" [class.text-emerald-300]="exito()" [class.text-rose-300]="!exito()">{{ mensaje() }}</p>
        </div>
      }

      <!-- ══════════════════════════════════════════════════════════════════ -->
      <!-- VISTA 1: PARA COTIZAR                                              -->
      <!-- ══════════════════════════════════════════════════════════════════ -->
      @if (tab() === 'cotizar') {
        <div class="space-y-5">

          <!-- SUB-PESTAÑAS (solo móvil): separa lo nuevo de lo ya enviado y resetea el scroll -->
          <div class="lg:hidden flex items-center gap-1 p-1 rounded-xl bg-surface-container">
            <button type="button" (click)="irANuevas()"
              [attr.aria-pressed]="subTabCotiza() === 'nuevas'"
              [class]="subTabCotiza() === 'nuevas' ? 'flex-1 min-h-[44px] rounded-xl bg-amber-400 text-ink text-xs font-extrabold cursor-pointer transition' : 'flex-1 min-h-[44px] rounded-xl text-stone-200 text-xs font-bold cursor-pointer transition'">
              Nuevas ({{ pendientes().length }})
            </button>
            <button type="button" (click)="irAEspera()"
              [attr.aria-pressed]="subTabCotiza() === 'espera'"
              [class]="subTabCotiza() === 'espera' ? 'flex-1 min-h-[44px] rounded-xl bg-amber-400 text-ink text-xs font-extrabold cursor-pointer transition' : 'flex-1 min-h-[44px] rounded-xl text-stone-200 text-xs font-bold cursor-pointer transition'">
              En espera ({{ misCotizaciones().length }})
            </button>
          </div>

          <!-- FILTROS DE PETICIONES + MODO COLA / UNO A LA VEZ -->
          <div [class]="subTabCotiza() === 'espera' ? 'hidden lg:flex flex-wrap items-center justify-between gap-3' : 'flex flex-col lg:flex-row lg:flex-wrap lg:items-center lg:justify-between gap-2.5 lg:gap-3'">
            <div #chipsRow class="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar w-full lg:flex-1 min-w-0 py-0.5 pr-4"
              [class.chips-fade]="!chipsAlFinal()"
              (scroll)="chipsAlFinal.set(chipsRow.scrollWidth - chipsRow.clientWidth - chipsRow.scrollLeft < 4)">
              <button type="button" (click)="filtro.set('todas')"
                [attr.aria-pressed]="filtro() === 'todas'"
                [class]="'shrink-0 min-h-10 sm:min-h-[44px] px-3 sm:px-4 py-1.5 sm:py-2.5 rounded-full text-[11px] sm:text-xs cursor-pointer transition whitespace-nowrap ' + (filtro() === 'todas' ? 'bg-surface-container text-amber-300 font-bold shadow-sm' : 'bg-surface-container/80 hover:bg-surface-container text-white font-semibold')">
                Todas ({{ pendientes().length }})
              </button>
              <button type="button" (click)="filtro.set('urgentes')"
                [attr.aria-pressed]="filtro() === 'urgentes'"
                [class]="'shrink-0 min-h-10 sm:min-h-[44px] px-3 sm:px-4 py-1.5 sm:py-2.5 rounded-full text-[11px] sm:text-xs cursor-pointer transition whitespace-nowrap ' + (filtro() === 'urgentes' ? 'bg-surface-container text-amber-300 font-bold shadow-sm' : 'bg-surface-container/80 hover:bg-surface-container text-rose-300 font-semibold')">
                Urgentes ({{ pendUrgentes() }})
              </button>
              <button type="button" (click)="filtro.set('con_foto')"
                [attr.aria-pressed]="filtro() === 'con_foto'"
                [class]="'shrink-0 min-h-10 sm:min-h-[44px] px-3 sm:px-4 py-1.5 sm:py-2.5 rounded-full text-[11px] sm:text-xs cursor-pointer transition whitespace-nowrap ' + (filtro() === 'con_foto' ? 'bg-surface-container text-amber-300 font-bold shadow-sm' : 'bg-surface-container/80 hover:bg-surface-container text-white font-semibold')">
                <span class="sm:hidden">Con foto ({{ pendConFoto() }})</span><span class="hidden sm:inline">Con foto de muestra ({{ pendConFoto() }})</span>
              </button>
              <button type="button" (click)="filtro.set('con_oem')"
                [attr.aria-pressed]="filtro() === 'con_oem'"
                [class]="'shrink-0 min-h-10 sm:min-h-[44px] px-3 sm:px-4 py-1.5 sm:py-2.5 rounded-full text-[11px] sm:text-xs cursor-pointer transition whitespace-nowrap ' + (filtro() === 'con_oem' ? 'bg-surface-container text-amber-300 font-bold shadow-sm' : 'bg-surface-container/80 hover:bg-surface-container text-white font-semibold')">
                <span class="sm:hidden">Con OEM ({{ pendConOem() }})</span><span class="hidden sm:inline">Con código OEM ({{ pendConOem() }})</span>
              </button>
            </div>

            <div class="flex items-center justify-between gap-2 w-full lg:w-auto">
              <!-- Cola / Uno a la vez -->
              <div class="inline-flex max-[359px]:hidden p-1 rounded-full bg-surface-container/90 border border-white/10 text-xs" role="group" aria-label="Modo de la cola">
                <button type="button" (click)="modoUnoAVez.set(false)"
                  [attr.aria-pressed]="!modoUnoAVez()"
                  [class]="!modoUnoAVez() ? 'min-h-10 sm:min-h-[44px] px-4 py-2 rounded-full bg-amber-400 text-ink font-extrabold cursor-pointer transition' : 'min-h-10 sm:min-h-[44px] px-4 py-2 rounded-full text-stone-300 hover:text-white font-bold cursor-pointer transition'">
                  Cola
                </button>
                <button type="button" (click)="modoUnoAVez.set(true)"
                  [attr.aria-pressed]="modoUnoAVez()"
                  [class]="modoUnoAVez() ? 'min-h-10 sm:min-h-[44px] px-4 py-2 rounded-full bg-amber-400 text-ink font-extrabold cursor-pointer transition' : 'min-h-10 sm:min-h-[44px] px-4 py-2 rounded-full text-stone-300 hover:text-white font-bold cursor-pointer transition'">
                  Uno a la vez
                </button>
              </div>

            </div>
          </div>

          <!-- WORKSPACE UNIFICADO: COLA (IZQ) + COTIZADOR (DER) -->
          <section class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">

            <!-- COLA DE SOLICITUDES: 5 de 12 columnas al lado del cotizador (7) -->
            <div [class]="(modoUnoAVez() ? 'flex flex-col lg:hidden' : (elegida() || subTabCotiza() === 'espera' ? 'hidden lg:flex lg:flex-col' : 'flex flex-col')) + ' lg:col-span-5 counter-card rounded-2xl sm:rounded-3xl overflow-hidden text-stone-100'">
              <div class="px-4 sm:px-5 py-3 sm:py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <span class="block text-[11px] sm:text-xs font-bold uppercase tracking-wider text-stone-200 leading-tight">Solicitudes abiertas</span>
                  <span class="block text-[10px] sm:text-[11px] font-mono text-amber-300 whitespace-nowrap leading-tight mt-0.5">Se cierran al vencer</span>
                </div>
              </div>

              <div class="flex-1 min-w-0 px-3 py-3 space-y-3 lg:px-0 lg:py-0 lg:space-y-0 lg:divide-y lg:divide-white/[0.06] lg:max-h-[560px] lg:overflow-y-auto">
                @if (cargando()) {
                  <div class="px-5 py-8 text-xs font-mono text-stone-400">Cargando solicitudes abiertas…</div>
                } @else if (solicitudesFiltradas().length === 0) {
                  @if (sinSesion()) {
                    <!-- 401: la cola está vacía por falta de sesión, no por
                         falta de solicitudes → ofrecer entrar con la cuenta. -->
                    <div class="px-5 py-8 text-center space-y-3">
                      <p class="text-[13px] font-mono text-stone-400 leading-relaxed">
                        Esta vista necesita tu cuenta de repuestero:<br />sin sesión no se pueden ver las solicitudes.
                      </p>
                      <button type="button" (click)="irALogin()"
                        class="min-h-11 px-5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-stone-950 text-[11px] font-black uppercase tracking-wider cursor-pointer transition">
                        Iniciar sesión
                      </button>
                    </div>
                  } @else if (filtro() === 'todas' && solicitudes().length > 0 && pendientes().length === 0) {
                    <div class="px-5 py-8 text-center space-y-1">
                      <p class="text-[13px] font-mono text-emerald-300">✓ Ya cotizaste todas las solicitudes de esta vista.</p>
                      <p class="text-[11px] text-stone-400">Las tuyas están en "Mis cotizaciones", más abajo.</p>
                    </div>
                  } @else {
                    <div class="px-5 py-8 text-xs font-mono text-stone-400">No hay solicitudes abiertas en esta vista.</div>
                  }
                } @else {
                  @for (s of solicitudesFiltradas(); track s.id) {
                    <!-- Toda la tarjeta es clicable con feedback táctil claro -->
                    <div role="button" tabindex="0" (click)="elegir(s)" (keyup.enter)="elegir(s)"
                      [class]="'w-full min-w-0 text-left px-3.5 sm:px-5 py-3.5 transition active:scale-[0.99] active:bg-white/[0.08] flex items-center gap-3 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400 rounded-xl lg:rounded-none border border-white/[0.09] lg:border-0 bg-white/[0.025] lg:bg-transparent ' + (elegida()?.id === s.id ? 'bg-amber-400/[0.12] border-amber-400/50 lg:border-l-4 lg:border-l-amber-400' : 'hover:bg-white/[0.06]')">
                      <!-- Miniatura: solo cuando hay foto real del comprador -->
                      @if (tieneFoto(s)) {
                        <img [src]="fotoReal(s)!" [alt]="tituloSolicitud(s)" class="w-12 h-12 rounded-xl object-cover border border-white/15 shrink-0" />
                      }
                      <div class="min-w-0 flex-1">
                        <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 sm:gap-2">
                          <span class="text-[15px] sm:text-sm font-bold text-white leading-snug line-clamp-2">{{ tituloSolicitud(s) }}</span>
                          <!-- Código + temporizador agrupados; semáforo rojo fuerte cuando queda poco -->
                          <span class="shrink-0 flex items-center gap-1.5">
                            <span class="px-1.5 py-0.5 rounded-md bg-white/10 text-amber-300 text-[10px] font-mono font-bold">#TB-{{ s.id.slice(0, 4).toUpperCase() }}</span>
                            <span [class]="restanteSegundos(s) <= 1200
                              ? 'px-2.5 py-1 rounded-lg bg-rose-500/25 border border-rose-400/40 text-rose-200 text-xs font-mono font-black'
                              : 'px-2.5 py-1 rounded-lg bg-white/10 text-stone-200 text-xs font-mono font-bold'">
                              {{ formatearMmSs(restanteSegundos(s)) }}
                            </span>
                          </span>
                        </div>
                        @if (tecnicoTarjeta(s)) {
                          <div class="text-xs text-stone-200/85 truncate mt-1">{{ tecnicoTarjeta(s) }}</div>
                        }
                        <div class="flex flex-wrap items-center justify-between gap-2 mt-2">
                          @if (oemDe(s)) {
                            <div class="flex items-center gap-1.5 min-w-0">
                              <span class="text-[11px] font-mono text-amber-300 font-semibold truncate">OEM {{ oemDe(s) }}</span>
                              <button type="button" (click)="copiarOem(s, $event)"
                                [attr.aria-label]="'Copiar código OEM ' + oemDe(s)"
                                [class]="oemCopiado() === s.id
                                  ? 'shrink-0 min-h-[44px] px-2.5 rounded-lg bg-emerald-400/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold cursor-pointer transition'
                                  : 'shrink-0 min-h-[44px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-amber-300 text-[11px] font-bold cursor-pointer transition'">
                                {{ oemCopiado() === s.id ? '✓ Copiado' : 'Copiar OEM' }}
                              </button>
                            </div>
                          }
                          @if (tieneFoto(s)) {
                            <span class="px-2 py-1 rounded-full bg-emerald-400/15 border border-emerald-400/30 text-emerald-200 text-[10px] font-bold shrink-0">
                              Con foto de muestra
                            </span>
                          } @else {
                            <span class="text-[10px] font-medium text-stone-400 shrink-0">Sin foto</span>
                          }
                        </div>
                      </div>
                    </div>
                  }
                }
              </div>
            </div>

            <!-- DETALLE DE LA SOLICITUD + COTIZADOR UNIFICADO -->
            <div [class]="(modoUnoAVez() ? 'lg:col-span-12 ' : 'lg:col-span-7 ') + 'counter-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 justify-between gap-4 sm:gap-5 text-stone-100 ' + (elegida() ? 'flex flex-col' : 'hidden lg:flex lg:flex-col')">
              @if (!elegida()) {
                <div class="py-16 text-center text-sm font-mono text-stone-400">
                  ← Elegí una solicitud de la cola y cotizá en 2 pasos: el precio y la foto.
                </div>
              } @else {
                <!-- VOLVER A LA COLA (pantallas chicas: el detalle ocupa todo) -->
                <button type="button" (click)="cerrarDetalle()"
                  class="lg:hidden w-full min-h-11 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-stone-200 text-xs font-bold cursor-pointer transition shrink-0">
                  ← Volver a solicitudes
                </button>

                <!-- CABECERA DEL REPUESTO + MUESTRA + CONSULTA RÁPIDA -->
                <div class="flex flex-col sm:flex-row items-start justify-between gap-3 sm:gap-4 pb-4 border-b border-white/[0.08]">
                  <div class="flex items-center gap-3.5 min-w-0 w-full sm:w-auto">
                    @if (fotoReal(elegida()!)) {
                      <img [src]="fotoReal(elegida()!)" alt="Muestra del cliente" class="w-14 h-14 rounded-2xl object-cover border border-white/15 shrink-0" />
                    } @else {
                      <span aria-hidden="true" class="w-14 h-14 rounded-2xl border border-dashed border-white/25 bg-white/[0.04] text-stone-500 flex items-center justify-center shrink-0">
                        <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16l4.6-4.6a2 2 0 012.8 0L16 16m-2-22-1.6 1.6a2 2 0 012.8 0L20 14M4 8h16a1 1 0 011 1v9a2 2 0 01-2 2H6a2 2 0 01-2-2V9a1 1 0 011-1z"></path><path d="M3 3l18 18"></path></svg>
                      </span>
                    }
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-mono text-xs font-bold text-amber-300">#TB-{{ elegida()!.id.slice(0, 4).toUpperCase() }}</span>
                        @if (modoUnoAVez()) {
                          <span class="ml-1 px-2 py-0.5 rounded-full bg-white/10 text-stone-200 text-[11px] font-bold">
                            {{ indiceEnCola() + 1 }} / {{ solicitudesFiltradas().length }}
                          </span>
                        }
                        <span class="px-2 py-0.5 rounded-md bg-rose-400/15 text-rose-300 font-mono text-[11px] font-bold">
                          Vence en {{ formatearMmSs(restanteSegundos(elegida()!)) }}
                        </span>
                        <span class="text-[11px] text-stone-400 font-semibold">
                          {{ fotoCliente() ? 'El cliente mandó fotos' : 'El cliente no mandó fotos' }}
                        </span>
                      </div>
                      <!-- 1) QUÉ PIEZA pide -->
                      <h2 class="text-xl font-extrabold text-white mt-1 break-words">{{ tituloSolicitud(elegida()!) }}</h2>
                      <!-- 2) PARA QUÉ AUTO: lo que el repuestero necesita para saber si le queda -->
                      @if (lineaVehiculo()) {
                        <div class="mt-1.5 inline-flex items-start gap-1.5 text-[15px] font-extrabold text-amber-300 break-words">
                          <svg aria-hidden="true" class="w-4 h-4 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z"></path>
                            <path d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0"></path>
                          </svg>
                          <span>Para {{ lineaVehiculo() }}</span>
                        </div>
                      }
                      <!-- 3) datos técnicos de la pieza (15px, alto contraste para mostrador) -->
                      <div class="text-[15px] leading-relaxed text-stone-100 mt-2 break-words">{{ detalleSolicitud(elegida()!) }}</div>
                    </div>
                  </div>

                  <button type="button" (click)="mostrarPregunta.set(!mostrarPregunta())"
                    class="min-h-11 w-full sm:w-auto px-3.5 py-2 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-xs font-semibold text-stone-200 shrink-0 cursor-pointer transition">
                    Consultar al cliente
                  </button>
                </div>

                <!-- 1) RESPUESTA BINARIA: primero SOLO la decisión (Tengo / No tengo) -->
                @if (!stockConfirmado()) {
                  <div [class]="saliendoStock() ? 'space-y-2.5 tfv-out' : 'space-y-2.5 tfv-in'">
                    <p class="text-[11px] font-bold uppercase tracking-wider text-stone-400">1) ¿Tenés el repuesto en stock?</p>
                    <div class="grid grid-cols-2 gap-3" role="group" aria-label="Disponibilidad del repuesto">
                      <button type="button" (click)="confirmarTengo()"
                        class="min-h-[52px] py-3 px-4 rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition">
                        <span>✓ Tengo en stock</span>
                      </button>
                      <button type="button" (click)="marcarSinStock()"
                        class="min-h-[52px] py-3 px-4 rounded-2xl bg-white/[0.05] hover:bg-rose-500/20 border border-white/15 hover:border-rose-400/50 text-stone-300 hover:text-rose-200 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition">
                        <span>✕ No tengo</span>
                        <span class="text-[10px] font-mono text-stone-400">(Esc)</span>
                      </button>
                    </div>
                    <p class="text-[11px] text-stone-400">Sin stock → pasa a la siguiente solicitud. Con stock se abre precio y foto.</p>
                  </div>
                } @else {
                  <!-- Confirmado: barra compacta + se desbloquea precio y foto -->
                  <div class="tfv-in flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-emerald-500/10 border border-emerald-400/30">
                    <span class="text-sm font-extrabold text-emerald-300">✓ Tengo en stock · 2) Ahora precio y foto</span>
                    <div class="flex items-center gap-2">
                      <button type="button" (click)="stockConfirmado.set(false)"
                        class="min-h-[44px] px-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-[11px] font-bold text-stone-200 cursor-pointer transition">
                        Cambiar respuesta
                      </button>
                      <button type="button" (click)="marcarSinStock()"
                        class="min-h-[44px] px-3.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-[11px] font-bold text-rose-200 cursor-pointer transition">
                        ✕ No tengo <span class="font-mono text-[10px] opacity-70">(Esc)</span>
                      </button>
                    </div>
                  </div>
                }

                <!-- FOTOS DE MUESTRA DEL CLIENTE (solo fotos reales; click = agrandar) -->
                <div class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/[0.08]">
                  <div class="flex items-center gap-2.5 flex-wrap">
                    <span class="text-[11px] font-bold uppercase tracking-wider text-stone-400 mr-1">Lo que mandó el cliente:</span>
                    @if (fotosMuestra(elegida()!).length === 0) {
                      <span class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-dashed border-white/20 text-[11px] text-stone-400">
                        <svg aria-hidden="true" class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.6"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16l4.6-4.6a2 2 0 012.8 0L16 16M4 8h16v10a2 2 0 01-2 2H6a2 2 0 01-2-2V8z"></path><path d="M3 3l18 18"></path></svg>
                        El comprador no adjuntó fotos
                      </span>
                    }
                    @for (url of fotosMuestra(elegida()!); track url; let idx = $index) {
                      <button type="button" (click)="abrirVisor(fotosMuestra(elegida()!), idx)"
                        class="group relative w-16 h-16 rounded-xl overflow-hidden border border-white/25 hover:border-amber-400 focus-visible:border-amber-400 transition cursor-zoom-in shrink-0"
                        [attr.aria-label]="'Agrandar la foto que mandó el cliente'">
                        <img [src]="url" alt="Muestra del cliente" class="w-full h-full object-cover" />
                        <span class="absolute right-1 bottom-1 w-5 h-5 rounded-full bg-black/65 flex items-center justify-center" aria-hidden="true">
                          <svg class="w-3 h-3 text-white" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z"></path></svg>
                        </span>
                      </button>
                    }
                  </div>
                  <span class="text-[11px] text-stone-400">
                    {{ fotosMuestra(elegida()!).length ? 'Tocá la foto para agrandar' : 'Así lo pidió el cliente' }}
                  </span>
                </div>

                <!-- CONSULTA RÁPIDA DESPLEGABLE (CONECTADA AL BACKEND) -->
                @if (mostrarPregunta() || aclaraciones().length > 0) {
                  <div class="p-3 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2">
                    <div class="flex items-center gap-2">
                      <input [(ngModel)]="preguntaRapida" type="text" placeholder="Ej: ¿Lleva vástago fino o grueso? (sin teléfonos ni direcciones)"
                        class="flex-1 min-h-[44px] bg-transparent text-xs text-white placeholder-stone-400 focus:outline-none px-2" />
                      <button type="button" (click)="enviarPregunta()" [disabled]="!preguntaRapida.trim()"
                        class="min-h-11 px-4 rounded-full bg-amber-400 disabled:opacity-40 text-ink text-xs font-bold cursor-pointer">
                        Enviar
                      </button>
                    </div>
                    @for (ac of aclaraciones(); track ac.id) {
                      <div class="text-[11px] font-mono bg-black/30 rounded-xl px-3 py-1.5">
                        <span class="text-stone-300">❓ {{ ac.question_text }}</span>
                        @if (ac.answer_text) {
                          <span class="block text-emerald-300 mt-0.5">↳ {{ ac.answer_text }}</span>
                        }
                      </div>
                    }
                  </div>
                }

                <!-- PROGRESO: solo en móvil y solo cuando ya arrancó la cotización -->
                @if (stockConfirmado()) {
                <div class="lg:hidden tfv-in space-y-2.5 pb-3 border-b border-white/[0.08]" style="animation-delay: 60ms">
                  <div class="flex items-center justify-between gap-3">
                    <span class="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      Paso {{ pasoCotiza() }} de 2 · {{ pasosCotiza[pasoCotiza() - 1] }}
                    </span>
                    @if (recienEnviada()) {
                      <span class="text-[11px] font-bold text-emerald-300">✓ Cotización enviada</span>
                    }
                  </div>
                  <div class="grid grid-cols-2 gap-2" aria-hidden="true">
                    @for (p of [1, 2]; track p) {
                      <span class="h-1.5 rounded-full transition-colors" [class]="p < pasoCotiza() ? 'bg-emerald-400' : (p === pasoCotiza() ? 'bg-amber-400' : 'bg-white/10')"></span>
                    }
                  </div>
                  <div class="grid grid-cols-2 gap-2 text-center">
                    @for (p of [1, 2]; track p) {
                      <span class="text-[11px] font-semibold truncate" [class]="p === pasoCotiza() ? 'text-amber-300' : (p < pasoCotiza() ? 'text-emerald-300' : 'text-stone-500')">
                        {{ p }}. {{ pasosCotiza[p - 1] }}
                      </span>
                    }
                  </div>
                </div>
                }

                <!-- PASO 1: PRECIO + MARCA (recién después de confirmar stock) -->
                <div [class]="!stockConfirmado() ? 'hidden' : (pasoCotiza() === 1 ? 'tfv-in space-y-4' : 'hidden lg:block tfv-in space-y-4')" style="animation-delay: 110ms">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div class="space-y-1.5">
                      <label class="text-[11px] font-bold uppercase tracking-wider text-stone-300">Precio total (ARS)</label>
                      <div class="flex items-center h-12 px-4 rounded-2xl bg-white/[0.05] border border-white/15 focus-within:border-amber-400">
                        <span class="text-sm font-mono text-stone-400 mr-2">$</span>
                        <input id="input-precio-cotiza" [(ngModel)]="monto" (ngModelChange)="recienEnviada.set(false)" type="number" min="1" placeholder="21500" class="w-full bg-transparent text-xl font-mono font-extrabold text-white focus:outline-none" />
                      </div>
                    </div>
                    <div class="space-y-1.5">
                      <label class="text-[11px] font-bold uppercase tracking-wider text-stone-300">Marca ofrecida (opcional)</label>
                      <input [(ngModel)]="marcaRepuesto" type="text" placeholder="Ej: Fras-le / Bosch" class="w-full h-12 px-4 rounded-2xl bg-white/[0.05] border border-white/15 focus:border-amber-400 focus:outline-none text-sm font-bold text-white" />
                    </div>
                  </div>

                  <button type="button" (click)="siguientePaso()" [disabled]="!pasoListo()"
                    class="lg:hidden w-full min-h-12 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed text-ink text-sm font-extrabold cursor-pointer transition">
                    {{ monto && monto > 0 ? 'Siguiente: foto →' : 'Falta el precio' }}
                  </button>
                </div>

                <!-- PASO 2: FOTO REAL + OPCIONES -->
                <div [class]="!stockConfirmado() ? 'hidden' : (pasoCotiza() === 2 ? 'tfv-in space-y-3' : 'hidden lg:block tfv-in space-y-3')" style="animation-delay: 170ms">
                  <!-- RESUMEN DE LO ELEGIDO (solo móvil, en desktop ya está arriba) -->
                  <div class="lg:hidden p-3 rounded-2xl bg-white/[0.04] border border-white/10 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                    @if (lineaVehiculo()) {
                      <span class="text-stone-400">Auto: <strong class="text-white">{{ lineaVehiculo() }}</strong></span>
                    }
                    <span class="text-stone-400">Disponibilidad: <strong class="text-white">{{ etiquetaStock() }}</strong></span>
                    <span class="text-stone-400">Precio: <strong class="text-white">{{ monto ? ('$' + monto) : '—' }}</strong></span>
                    <span class="text-stone-400">Marca: <strong class="text-white">{{ marcaRepuesto.trim() || 'Sin indicar' }}</strong></span>
                    <span class="text-stone-400">Vigencia: <strong class="text-white">{{ ttlHoras }} hs</strong></span>
                  </div>

                  <div class="flex items-center justify-between">
                    <label class="text-[11px] font-bold uppercase tracking-wider text-stone-300">Foto real de la caja / pieza (obligatoria)</label>
                    <span class="text-[11px] font-semibold" [class.text-emerald-300]="fotoArchivos().length > 0" [class.text-amber-300]="fotoArchivos().length === 0">
                      {{ fotoArchivos().length > 0 ? (fotoArchivos().length + (fotoArchivos().length === 1 ? ' foto lista' : ' fotos listas') + ' ✓') : 'Adjuntá foto de estantería' }}
                    </span>
                  </div>

                  <input type="file" multiple accept="image/*" class="hidden" (change)="elegirFoto($event)" #fotoInput />
                  <div #fotoZona class="p-3 rounded-2xl bg-white/[0.03] border border-dashed flex flex-col gap-3"
                       [class.border-emerald-400/40]="fotoArchivos().length > 0 || fotoRemotaUrls().length > 0" [class.border-white/20]="!(fotoArchivos().length > 0 || fotoRemotaUrls().length > 0)"
                       [class.border-amber-400/60]="fotoZonaArrastrando()"
                       (dragover)="onFotoDragOver($event)"
                       (dragleave)="onFotoDragLeave()"
                       (drop)="onFotoDrop($event)">
                    <div class="flex items-center justify-between gap-3">
                      <div class="flex items-center gap-3 min-w-0">
                        <div class="flex -space-x-2 overflow-hidden">
                          @if (fotoRemotaUrls().length > 0) {
                            @for (url of fotoRemotaUrls(); track url) {
                              <button type="button" (click)="abrirVisor([url], 0)"
                        class="relative inline-block w-14 h-14 rounded-xl overflow-hidden border-2 border-surface-container shrink-0 cursor-zoom-in"
                                [attr.aria-label]="'Agrandar la foto enviada desde el celular'">
                                <img [src]="url" alt="Foto remota" class="w-full h-full object-cover" />
                                <span class="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-500 border border-surface-container flex items-center justify-center shadow-lg">
                                  <svg class="w-2 h-2 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="4"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"></path></svg>
                                </span>
                              </button>
                            }
                          }
                          @if (fotoPreviews().length > 0) {
                            @for (preview of fotoPreviews(); track preview; let idx = $index) {
                              <div class="relative group inline-block w-14 h-14 shrink-0">
                                <button type="button" (click)="abrirVisor(fotoPreviews(), idx)"
                                  class="w-full h-full rounded-xl overflow-hidden border-2 border-emerald-400/50 cursor-zoom-in"
                                  [attr.aria-label]="'Agrandar foto ' + (idx + 1)">
                                  <img [src]="preview" alt="Foto cargada" class="w-full h-full object-cover" />
                                </button>
                                <button type="button" (click)="quitarFoto(idx)"
                                  class="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-lg hover:bg-rose-400 transition-colors z-10"
                                  title="Quitar esta foto">
                                  <svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"></path></svg>
                                </button>
                              </div>
                            }
                          }
                          @if (fotoRemotaUrls().length === 0 && fotoPreviews().length === 0) {
                            <div class="w-14 h-14 rounded-xl border border-dashed border-white/20 flex items-center justify-center text-stone-500" aria-hidden="true">📷</div>
                          }
                        </div>
                        <div class="min-w-0">
                          <div class="text-xs font-bold text-white truncate">
                            @if (fotoRemotaUrls().length > 0) {
                              {{ fotoRemotaUrls().length + (fotoRemotaUrls().length === 1 ? ' foto' : ' fotos') + ' desde celular ✓' }}
                            } @else if (fotoArchivos().length > 0) {
                              {{ fotoArchivos().length + (fotoArchivos().length === 1 ? ' foto adjunta' : ' fotos adjuntas') }}
                            } @else {
                              Sin fotos adjuntas
                            }
                          </div>
                          <div class="text-[11px] text-stone-400">
                            {{ fotoRemotaUrls().length > 0 ? 'Sincronización Multicámara activa' : 'Confirma stock real en estantería' }}
                          </div>
                        </div>
                      </div>
                      <button type="button" (click)="fotoInput.click()"
                        class="min-h-11 px-4 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-stone-200 cursor-pointer transition shrink-0">
                        {{ fotoArchivos().length > 0 || fotoRemotaUrls().length > 0 ? 'Agregar más' : '📷 Adjuntar foto' }}
                      </button>
                    </div>
                  </div>

                  <!-- DEFAULTS EN 1 LÍNEA + BOTÓN EDITAR -->
                  <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-400 pt-1">
                    <span>
                      Por defecto: <strong class="text-stone-200">{{ condicion }}</strong> ·
                      <strong class="text-stone-200">Vigencia {{ ttlHoras }} hs</strong> ·
                      <strong class="text-stone-200">{{ bulto === 'oversized' ? 'Bulto grande (+$' + recargoBulto + ')' : 'Bulto estándar' }}</strong>
                    </span>
                    <button type="button" (click)="mostrarExtras.set(!mostrarExtras())" class="min-h-11 px-2 inline-flex items-center text-amber-300 font-semibold hover:underline cursor-pointer">
                      {{ mostrarExtras() ? 'Ocultar opciones' : 'Editar opciones' }}
                    </button>
                  </div>

                  @if (mostrarExtras()) {
                    <div class="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
                      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label class="text-[10px] font-bold uppercase text-stone-400">Vigencia (TTL)</label>
                          <select [(ngModel)]="ttlHoras" class="w-full mt-1 h-11 px-2.5 rounded-xl bg-surface-container-high border border-white/15 text-xs text-white focus:outline-none">
                            <option [ngValue]="12">12 horas</option>
                            <option [ngValue]="24">24 horas</option>
                            <option [ngValue]="48">48 horas</option>
                          </select>
                        </div>
                        <div>
                          <label class="text-[10px] font-bold uppercase text-stone-400">Condición</label>
                          <select [(ngModel)]="condicion" class="w-full mt-1 h-11 px-2.5 rounded-xl bg-surface-container-high border border-white/15 text-xs text-white focus:outline-none">
                            <option value="nuevo">Nuevo</option>
                            <option value="reacondicionado">Recambio / Reparado</option>
                            <option value="usado">Usado</option>
                          </select>
                        </div>
                        <div>
                          <label class="text-[10px] font-bold uppercase text-stone-400">Tipo de bulto</label>
                          <select [(ngModel)]="bulto" class="w-full mt-1 h-11 px-2.5 rounded-xl bg-surface-container-high border border-white/15 text-xs text-white focus:outline-none">
                            <option value="standard">Estándar (arancel normal)</option>
                            <option value="oversized">Grande / Pesado</option>
                          </select>
                        </div>
                      </div>
                      @if (bulto === 'oversized') {
                        <div>
                          <label class="text-[10px] font-bold uppercase text-amber-300">Recargo por volumen/peso (ARS)</label>
                          <input [(ngModel)]="recargoBulto" type="number" min="0" placeholder="4500" class="w-full mt-1 h-11 px-3 rounded-xl bg-surface-container-high border border-amber-400/40 text-xs text-white focus:outline-none" />
                        </div>
                      }
                      <div>
                        <label class="text-[10px] font-bold uppercase text-stone-400">Nota para el cliente (sin teléfonos ni direcciones)</label>
                        <input [(ngModel)]="notas" type="text" placeholder="Ej: En caja sellada, listo para tanda 10:30" class="w-full mt-1 h-11 px-3 rounded-xl bg-surface-container-high border border-white/15 text-xs text-white placeholder-stone-500 focus:outline-none" />
                      </div>
                    </div>
                  }

                  <button type="button" (click)="atrasPaso()"
                    class="lg:hidden w-full min-h-12 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-stone-200 text-sm font-bold cursor-pointer transition">
                    ← Atrás: revisar precio
                  </button>
                </div>

                <!-- CTA PRINCIPAL: aparece junto con precio y foto, no antes -->
                <div [class]="!stockConfirmado() && !recienEnviada() ? 'hidden' : (pasoCotiza() === 2 ? 'tfv-in pt-1 space-y-2' : 'hidden lg:block tfv-in pt-1 space-y-2')" style="animation-delay: 210ms">
                  <button type="button" (click)="recienEnviada() ? irAPendientes() : cotizar()"
                    [disabled]="enviando() || (!recienEnviada() && (!stockConfirmado() || !monto || (fotoArchivos().length === 0 && this.fotoRemotaUrls().length === 0)))"
                    [class]="claseBotonCotiza()"
                    [attr.aria-label]="etiquetaBotonCotiza()">
                    @if (enviando()) {
                      <span class="inline-flex items-center justify-center gap-2">
                        <svg aria-hidden="true" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                          <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" class="opacity-25"></circle>
                          <path d="M4 12a8 8 0 018-8" stroke="currentColor" stroke-width="4" stroke-linecap="round"></path>
                        </svg>
                        {{ faseEnvio() === 'foto' ? (fotoArchivos().length > 1 ? 'Subiendo fotos…' : 'Subiendo foto…') : 'Enviando cotización…' }}
                      </span>
                    } @else {
                      <span class="inline-flex items-center justify-center gap-1.5">
                        @if (recienEnviada()) {
                          <svg aria-hidden="true" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"></path></svg>
                        }
                        {{ etiquetaBotonCotiza() }}
                        @if (!recienEnviada() && stockConfirmado() && monto && (fotoArchivos().length > 0 || fotoRemotaUrls().length > 0)) {
                          <span class="px-2 py-0.5 rounded-md bg-surface-container/15 font-mono text-xs">Enter ↵</span>
                        }
                      </span>
                    }
                  </button>
                  @if (enviando()) {
                    <p class="text-[11px] text-stone-400 text-center">
                      {{ faseEnvio() === 'foto'
                        ? ('Subiendo la foto… ' + segundosEnvio() + ' s · la primera vez puede tardar hasta 30 s.')
                        : ('Enviando la cotización al cliente… ' + segundosEnvio() + ' s') }}
                    </p>
                  } @else if (recienEnviada()) {
                    <p class="text-[11px] text-emerald-300 text-center">Ya está en "Mis cotizaciones" · en 2 s volvés a la lista de pendientes.</p>
                  }
                  @if (mensaje() && exito()) {
                    <p role="status" aria-live="polite" class="text-[13px] font-mono text-emerald-300">{{ mensaje() }}</p>
                  }
                  <!-- Los errores NO van acá: se muestran en la ventana
                       emergente (modal) para que se lean de una. -->
                </div>

                <!-- ATAJOS DE TECLADO + CONTADOR DE SIN STOCK (real, de esta sesión) -->
                <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-stone-400 px-1 pt-2 border-t border-white/[0.06]">
                  <span>
                    Atajos: <strong class="text-stone-200">↑ ↓</strong> Navegar
                    @if (stockConfirmado()) {
                      · <strong class="text-stone-200">Enter</strong> Enviar
                    }
                    · <strong class="text-stone-200">Esc</strong> No tengo
                  </span>
                  <span>Sin stock hoy: <strong class="text-stone-200">{{ sinStockHoy() }}</strong></span>
                </div>
              }
            </div>

          </section>

          <!-- LISTOS PARA RETIRAR POR EL LOCAL: en móvil vive detrás de la
               sub-pestaña "En espera" (en desktop siempre se ve abajo como tabla compacta) -->
          <section [class]="'counter-card rounded-3xl p-5 text-stone-100 space-y-3.5 ' + (subTabCotiza() === 'espera' ? '' : 'hidden lg:block')">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="min-w-0 flex flex-wrap items-center gap-2.5">
                <h2 class="text-sm font-bold text-white">Retiros confirmados · Listos para embalar</h2>
                <span class="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-mono text-[11px] font-bold">Pago confirmado</span>
                <!-- La aclaración se dice UNA sola vez, con buen contraste para luz exterior -->
                <p class="w-full text-[11px] text-stone-200 mt-0.5">Esperando pago: se prepara cuando se acredite el pago.</p>
              </div>
              <div class="flex items-center gap-2 flex-wrap">
                <button type="button" (click)="tab.set('historial')"
                  class="min-h-[44px] px-3.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-bold text-amber-300 cursor-pointer transition">
                  {{ cotizacionesEsperandoDecision().length }} esperando pago →
                </button>
                <div class="inline-flex items-center gap-1 p-1 rounded-full bg-white/[0.05] border border-white/10 text-[11px]">
                  <button type="button" (click)="filtroEstadoCotiza.set('todas')"
                    [class]="filtroEstadoCotiza() === 'todas' ? 'inline-flex items-center min-h-[44px] px-2.5 rounded-full bg-amber-400 text-ink font-bold cursor-pointer' : 'inline-flex items-center min-h-[44px] px-2.5 rounded-full text-stone-300 hover:text-white font-semibold cursor-pointer'">
                    Todos ({{ misCotizaciones().length }})
                  </button>
                  <button type="button" (click)="filtroEstadoCotiza.set('ACCEPTED')"
                    [class]="filtroEstadoCotiza() === 'ACCEPTED' ? 'inline-flex items-center min-h-[44px] px-2.5 rounded-full bg-emerald-400 text-ink font-bold cursor-pointer' : 'inline-flex items-center min-h-[44px] px-2.5 rounded-full text-stone-300 hover:text-white font-semibold cursor-pointer'">
                    Listos para retirar
                  </button>
                  <button type="button" (click)="filtroEstadoCotiza.set('SUBMITTED')"
                    [class]="filtroEstadoCotiza() === 'SUBMITTED' ? 'inline-flex items-center min-h-[44px] px-2.5 rounded-full bg-amber-400 text-ink font-bold cursor-pointer' : 'inline-flex items-center min-h-[44px] px-2.5 rounded-full text-stone-300 hover:text-white font-semibold cursor-pointer'">
                    Esperando pago
                  </button>
                </div>
                <button type="button" (click)="tab.set('retirados')" class="min-h-[44px] inline-flex items-center text-xs font-bold text-amber-300 hover:underline cursor-pointer shrink-0">Ver retirados →</button>
              </div>
            </div>

            @if (cotizacionesFiltradas().length === 0) {
              <p class="text-xs font-mono text-stone-400">No hay cotizaciones en esta vista.</p>
            } @else {
              <!-- MÓVIL / TABLET: tarjetas compactas con alto contraste -->
              <div class="grid grid-cols-1 md:grid-cols-2 lg:hidden gap-3.5">
                @for (c of cotizacionesFiltradas().slice(0, 6); track c.id) {
                  <div class="p-3.5 rounded-2xl bg-white/[0.06] flex items-center justify-between gap-3"
                       [class]="c.status === 'ACCEPTED' ? 'border border-emerald-400/35' : 'border border-white/15'">
                    <div class="min-w-0">
                      <div class="text-xs font-bold text-white truncate">{{ piezaCotizacion(c) }}</div>
                      @if (mostrarMarca(c)) {
                        <div class="text-[11px] text-stone-200 truncate">{{ marcaVisible(c.part_brand) }}</div>
                      }
                      <div class="flex items-center gap-2 flex-wrap mt-1">
                        <span class="text-[20px] font-black font-mono leading-none" [class]="c.status === 'ACCEPTED' ? 'text-emerald-300' : 'text-white'">$ {{ c.total_amount.toLocaleString('es-AR') }}</span>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold" [class]="estadoCotizacion(c).clase">{{ estadoCotizacion(c).texto }}</span>
                      </div>
                    </div>
                    @if (c.status === 'ACCEPTED') {
                      @if (c.prep_confirmed_at) {
                        <span class="min-h-[44px] px-4 inline-flex items-center rounded-full bg-emerald-400/20 text-emerald-300 text-[11px] font-bold shrink-0">Listo ✓</span>
                      } @else {
                        <button type="button" (click)="confirmarPrep(c)"
                          class="min-h-[44px] px-4 rounded-full bg-emerald-400 text-ink text-[11px] font-extrabold shrink-0 cursor-pointer transition hover:bg-emerald-300">
                          Marcar listo
                        </button>
                      }
                    } @else {
                      <button type="button" (click)="reajustarMonto(c)" title="Corregir precio o condiciones mientras el pedido sigue esperando pago"
                        class="min-h-[44px] px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-stone-200 text-[11px] font-semibold shrink-0 cursor-pointer">
                        Ajustar
                      </button>
                    }
                  </div>
                }
              </div>

              <!-- DESKTOP: tabla compacta horizontal para escaneo rápido -->
              <div class="hidden lg:block overflow-x-auto">
                <table class="w-full text-left border-collapse">
                  <thead>
                    <tr class="border-b border-white/[0.08] text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      <th class="py-2.5 pr-4">Repuesto</th>
                      <th class="py-2.5 px-4">Marca</th>
                      <th class="py-2.5 px-4">Precio</th>
                      <th class="py-2.5 px-4">Estado</th>
                      <th class="py-2.5 pl-4 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-white/[0.06] text-xs">
                    @for (c of cotizacionesFiltradas().slice(0, 8); track c.id) {
                      <tr class="hover:bg-white/[0.03] transition">
                        <td class="py-2.5 pr-4 font-bold text-white max-w-[260px] truncate">{{ piezaCotizacion(c) }}</td>
                        <td class="py-2.5 px-4 text-stone-300">{{ mostrarMarca(c) ? marcaVisible(c.part_brand) : '—' }}</td>
                        <td class="py-2.5 px-4 font-mono font-extrabold text-sm" [class]="c.status === 'ACCEPTED' ? 'text-emerald-300' : 'text-white'">$ {{ c.total_amount.toLocaleString('es-AR') }}</td>
                        <td class="py-2.5 px-4">
                          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold" [class]="estadoCotizacion(c).clase">{{ estadoCotizacion(c).texto }}</span>
                        </td>
                        <td class="py-2.5 pl-4 text-right">
                          @if (c.status === 'ACCEPTED') {
                            @if (c.prep_confirmed_at) {
                              <span class="px-3 py-1 inline-flex items-center rounded-full bg-emerald-400/20 text-emerald-300 text-[11px] font-bold">Listo ✓</span>
                            } @else {
                              <button type="button" (click)="confirmarPrep(c)"
                                class="min-h-[44px] px-4 rounded-full bg-emerald-400 text-ink text-[11px] font-extrabold cursor-pointer transition hover:bg-emerald-300">
                                Marcar listo
                              </button>
                            }
                          } @else {
                            <button type="button" (click)="reajustarMonto(c)" title="Corregir precio o condiciones mientras el pedido sigue esperando pago"
                              class="min-h-[44px] px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-stone-200 text-[11px] font-semibold cursor-pointer">
                              Ajustar
                            </button>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </section>

        </div>
      }

      @if (tab() === 'stock' && stockHabilitado()) {
        <section class="max-w-5xl mx-auto w-full space-y-5 sm:space-y-6" aria-labelledby="stock-heading">
          <header class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div class="min-w-0">
              <p class="text-xs font-semibold text-ink/75 truncate">{{ nombreTienda() }}</p>
              <h1 id="stock-heading" class="text-2xl sm:text-3xl font-extrabold tracking-tight text-ink mt-1">Mi Stock</h1>
              <p class="text-sm text-ink/80 mt-1">Administrá los repuestos, precios y cantidades de tu mostrador.</p>
            </div>
            <div class="flex items-center justify-between sm:justify-end gap-3 px-4 py-3 rounded-2xl bg-surface-container-low border border-white/10 text-stone-100">
              <div>
                <div class="text-[11px] font-bold uppercase tracking-wider text-stone-400">Repuestos activos</div>
                <div class="text-xl font-extrabold font-mono text-white">{{ stockActivos() }} <span class="text-xs font-medium text-stone-400">de {{ stockItems().length }}</span></div>
              </div>
              <span class="w-9 h-9 rounded-xl bg-emerald-400/10 text-emerald-300 flex items-center justify-center" aria-hidden="true">
                <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"></path></svg>
              </span>
            </div>
          </header>

          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-surface-container border border-white/10 text-stone-100">
            <div class="min-w-0">
              <div class="text-sm font-bold text-white">Guardar cotizaciones en Mi Stock</div>
              <p class="text-xs text-stone-400 mt-1">Al enviar una cotización de un solo repuesto, guarda su precio y foto en tu inventario.</p>
            </div>
            <button type="button" role="switch" [attr.aria-checked]="autoGuardarStock()"
              (click)="alternarAutoGuardarStock()"
              [class]="autoGuardarStock() ? 'relative w-12 h-7 rounded-full bg-emerald-500 transition shrink-0 cursor-pointer' : 'relative w-12 h-7 rounded-full bg-stone-600 transition shrink-0 cursor-pointer'"
              [attr.aria-label]="autoGuardarStock() ? 'Desactivar guardado automático' : 'Activar guardado automático'">
              <span [class]="autoGuardarStock() ? 'absolute top-1 right-1 w-5 h-5 rounded-full bg-white shadow transition-transform' : 'absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform'"></span>
            </button>
          </div>

          @if (stockError()) {
            <div class="px-4 py-3 rounded-xl bg-rose-950/85 border border-rose-300/30 text-rose-100 text-sm" role="alert">{{ stockError() }}</div>
          }
          @if (stockAviso()) {
            <div class="px-4 py-3 rounded-xl bg-surface-container border border-amber-300/30 text-amber-100 text-sm" role="status">{{ stockAviso() }}</div>
          }

          <div class="flex flex-col sm:flex-row gap-2.5">
            <label class="relative flex-1">
              <span class="sr-only">Buscar en Mi Stock</span>
              <svg class="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><path d="m21 21-4.35-4.35"></path></svg>
              <input type="search" [(ngModel)]="stockBusqueda" name="stockBusqueda" placeholder="Buscar repuesto, marca o código"
                class="w-full min-h-11 pl-10 pr-3 rounded-xl bg-surface-container border border-white/10 text-sm text-white placeholder:text-stone-500 focus:border-amber-300 focus:outline-none" />
            </label>
            <div class="flex gap-2">
              <button type="button" (click)="descargarStockCsv()"
                class="flex-1 sm:flex-none min-h-11 px-3 rounded-xl bg-surface-container border border-white/10 text-stone-200 text-xs font-bold hover:bg-white/10 cursor-pointer">
                Exportar CSV
              </button>
              <label class="flex-1 sm:flex-none min-h-11 px-3 rounded-xl bg-surface-container border border-white/10 text-stone-200 text-xs font-bold hover:bg-white/10 inline-flex items-center justify-center cursor-pointer">
                Importar CSV
                <input type="file" accept=".csv,text/csv" class="sr-only" (change)="importarStockCsv($event)" />
              </label>
              <button type="button" (click)="abrirFormularioStock()"
                class="flex-1 sm:flex-none min-h-11 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-ink text-xs font-extrabold cursor-pointer whitespace-nowrap">
                + Cargar repuesto
              </button>
            </div>
          </div>

          @if (stockFormularioAbierto()) {
            <form (ngSubmit)="guardarArticuloStock()" class="p-4 sm:p-5 rounded-2xl bg-surface-container border border-amber-300/25 space-y-4 text-stone-100">
              <div class="flex items-center justify-between gap-3">
                <h2 class="text-base font-extrabold text-white">{{ stockEditandoId() ? 'Editar repuesto' : 'Cargar repuesto' }}</h2>
                <button type="button" (click)="cerrarFormularioStock()" class="w-9 h-9 rounded-full bg-white/[0.06] text-stone-300 hover:bg-white/[0.12] cursor-pointer" aria-label="Cerrar formulario">✕</button>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label class="sm:col-span-2">
                  <span class="block text-xs font-semibold text-stone-300 mb-1">Nombre del repuesto *</span>
                  <input required maxlength="160" [(ngModel)]="stockForm.part_name" name="part_name" class="w-full min-h-11 px-3 rounded-xl bg-white/[0.05] border border-white/10 text-sm text-white focus:border-amber-300 focus:outline-none" />
                </label>
                <label>
                  <span class="block text-xs font-semibold text-stone-300 mb-1">Marca</span>
                  <input maxlength="100" [(ngModel)]="stockForm.brand" name="brand" class="w-full min-h-11 px-3 rounded-xl bg-white/[0.05] border border-white/10 text-sm text-white focus:border-amber-300 focus:outline-none" />
                </label>
                <label>
                  <span class="block text-xs font-semibold text-stone-300 mb-1">Código / OEM</span>
                  <input maxlength="100" [(ngModel)]="stockForm.part_number" name="part_number" class="w-full min-h-11 px-3 rounded-xl bg-white/[0.05] border border-white/10 text-sm text-white focus:border-amber-300 focus:outline-none" />
                </label>
                <label>
                  <span class="block text-xs font-semibold text-stone-300 mb-1">Vehículo compatible</span>
                  <input maxlength="160" [(ngModel)]="stockForm.vehicle" name="vehicle" class="w-full min-h-11 px-3 rounded-xl bg-white/[0.05] border border-white/10 text-sm text-white focus:border-amber-300 focus:outline-none" />
                </label>
                <label>
                  <span class="block text-xs font-semibold text-stone-300 mb-1">Precio (ARS) *</span>
                  <input required type="number" min="0" step="0.01" [(ngModel)]="stockForm.price" name="price" class="w-full min-h-11 px-3 rounded-xl bg-white/[0.05] border border-white/10 text-sm text-white focus:border-amber-300 focus:outline-none" />
                </label>
                <label>
                  <span class="block text-xs font-semibold text-stone-300 mb-1">Cantidad disponible *</span>
                  <input required type="number" min="0" step="1" [(ngModel)]="stockForm.quantity" name="quantity" class="w-full min-h-11 px-3 rounded-xl bg-white/[0.05] border border-white/10 text-sm text-white focus:border-amber-300 focus:outline-none" />
                </label>
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="submit" [disabled]="stockGuardando()"
                  class="min-h-11 px-5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-ink text-sm font-extrabold cursor-pointer">
                  {{ stockGuardando() ? 'Guardando…' : (stockEditandoId() ? 'Guardar cambios' : 'Agregar a Mi Stock') }}
                </button>
                <button type="button" (click)="cerrarFormularioStock()" class="min-h-11 px-4 rounded-xl bg-white/[0.06] text-stone-300 text-sm font-semibold cursor-pointer">Cancelar</button>
              </div>
            </form>
          }

          <nav class="flex gap-2 overflow-x-auto pb-1 no-scrollbar" aria-label="Filtrar inventario">
            @for (f of filtrosStock; track f.id) {
              <button type="button" (click)="stockFiltro.set(f.id)" [attr.aria-pressed]="stockFiltro() === f.id"
                [class]="stockFiltro() === f.id ? 'shrink-0 min-h-10 px-3.5 rounded-full bg-surface-container text-amber-300 text-xs font-bold cursor-pointer' : 'shrink-0 min-h-10 px-3.5 rounded-full bg-surface-container/75 text-stone-300 text-xs font-semibold cursor-pointer hover:bg-surface-container'">
                {{ f.label }}
              </button>
            }
          </nav>

          @if (stockCargando()) {
            <div class="p-8 rounded-2xl bg-surface-container text-center text-sm text-stone-300" role="status">Cargando inventario…</div>
          } @else if (stockFiltrado().length === 0) {
            <div class="p-8 rounded-2xl bg-surface-container border border-white/10 text-center">
              <div class="mx-auto w-12 h-12 rounded-2xl bg-amber-300/10 text-amber-300 flex items-center justify-center" aria-hidden="true">
                <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m21 16-9 5-9-5V8l9-5 9 5v8Z"></path><path d="m3.3 7 8.7 5 8.7-5M12 22V12"></path></svg>
              </div>
              <h2 class="text-base font-bold text-white mt-3">{{ stockItems().length ? 'No encontramos repuestos' : 'Tu stock todavía está vacío' }}</h2>
              <p class="text-sm text-stone-400 mt-1">{{ stockItems().length ? 'Probá otra búsqueda o filtro.' : 'Cargá el primer repuesto para organizar tu inventario.' }}</p>
              @if (!stockItems().length) {
                <button type="button" (click)="abrirFormularioStock()" class="mt-4 min-h-11 px-4 rounded-xl bg-amber-400 text-ink text-sm font-extrabold cursor-pointer">Cargar primer repuesto</button>
              }
            </div>
          } @else {
            <div class="grid grid-cols-1 lg:hidden gap-3">
              @for (item of stockFiltrado(); track item.id) {
                <article class="p-4 rounded-2xl bg-surface-container border border-white/10 text-stone-100 space-y-3">
                  <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <h2 class="text-sm font-bold text-white leading-snug break-words">{{ item.part_name }}</h2>
                      <p class="text-xs text-stone-400 mt-1">{{ item.brand || 'Sin marca' }}@if (item.part_number) { · {{ item.part_number }} }</p>
                      @if (item.vehicle) { <p class="text-xs text-stone-400 mt-1">{{ item.vehicle }}</p> }
                    </div>
                    <span [class]="item.is_active ? 'shrink-0 px-2 py-1 rounded-full bg-emerald-400/10 text-emerald-300 text-[10px] font-bold' : 'shrink-0 px-2 py-1 rounded-full bg-white/10 text-stone-300 text-[10px] font-bold'">
                      {{ item.is_active ? 'Activo' : 'Pausado' }}
                    </span>
                  </div>
                  <div class="flex items-end justify-between gap-3 border-t border-white/[0.08] pt-3">
                    <div class="flex gap-5">
                      <div><div class="text-[10px] uppercase tracking-wide text-stone-500">Precio</div><div class="font-mono font-bold text-white mt-0.5">$ {{ item.price.toLocaleString('es-AR') }}</div></div>
                      <div><div class="text-[10px] uppercase tracking-wide text-stone-500">Cantidad</div><div class="font-mono font-bold text-white mt-0.5">{{ item.quantity }}</div></div>
                    </div>
                    <div class="flex gap-2">
                      <button type="button" (click)="editarArticuloStock(item)" class="min-h-10 px-3 rounded-lg bg-white/[0.08] text-stone-100 text-xs font-bold cursor-pointer">Editar</button>
                      <button type="button" (click)="alternarEstadoStock(item)" [disabled]="!item.is_active && item.quantity === 0" [attr.aria-label]="item.is_active ? 'Pausar ' + item.part_name : 'Activar ' + item.part_name" class="min-h-10 px-3 rounded-lg bg-white/[0.08] disabled:opacity-40 text-stone-100 text-xs font-bold cursor-pointer">{{ item.is_active ? 'Pausar' : 'Activar' }}</button>
                    </div>
                  </div>
                  <button type="button" (click)="eliminarArticuloStock(item)" class="text-[11px] font-semibold text-rose-300 hover:text-rose-200 cursor-pointer">Eliminar repuesto</button>
                </article>
              }
            </div>

            <div class="hidden lg:block overflow-x-auto rounded-2xl bg-surface-container border border-white/10">
              <table class="w-full text-left text-sm">
                <thead class="text-[11px] uppercase tracking-wider text-stone-400 border-b border-white/10">
                  <tr><th class="px-4 py-3">Repuesto</th><th class="px-4 py-3">Marca / código</th><th class="px-4 py-3 text-right">Precio</th><th class="px-4 py-3 text-right">Stock</th><th class="px-4 py-3">Estado</th><th class="px-4 py-3 text-right">Acciones</th></tr>
                </thead>
                <tbody class="divide-y divide-white/[0.08]">
                  @for (item of stockFiltrado(); track item.id) {
                    <tr class="hover:bg-white/[0.03]">
                      <td class="px-4 py-3 font-semibold text-white">{{ item.part_name }}<div class="text-xs text-stone-500 font-normal mt-1">{{ item.vehicle || 'Compatibilidad no especificada' }}</div></td>
                      <td class="px-4 py-3 text-stone-300">{{ item.brand || '—' }}<div class="text-xs text-stone-500 font-mono mt-1">{{ item.part_number || 'Sin código' }}</div></td>
                      <td class="px-4 py-3 text-right text-white font-mono">$ {{ item.price.toLocaleString('es-AR') }}</td>
                      <td class="px-4 py-3 text-right text-white font-mono">{{ item.quantity }}</td>
                      <td class="px-4 py-3"><span [class]="item.is_active ? 'text-emerald-300' : 'text-stone-400'">{{ item.is_active ? 'Activo' : 'Pausado' }}</span></td>
                      <td class="px-4 py-3 text-right whitespace-nowrap">
                        <button type="button" (click)="editarArticuloStock(item)" class="min-h-9 px-3 rounded-lg text-amber-300 hover:bg-white/[0.08] cursor-pointer">Editar</button>
                        <button type="button" (click)="alternarEstadoStock(item)" [disabled]="!item.is_active && item.quantity === 0" class="min-h-9 px-3 rounded-lg text-stone-200 hover:bg-white/[0.08] disabled:opacity-40 cursor-pointer">{{ item.is_active ? 'Pausar' : 'Activar' }}</button>
                        <button type="button" (click)="eliminarArticuloStock(item)" class="min-h-9 px-3 rounded-lg text-rose-300 hover:bg-white/[0.08] cursor-pointer">Eliminar</button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }

      <!-- ══════════════════════════════════════════════════════════════════ -->
      <!-- VISTA 2: RETIRADOS POR EL LOCAL                                    -->
      <!-- ══════════════════════════════════════════════════════════════════ -->
      @if (tab() === 'retirados') {
        <section class="counter-card rounded-3xl overflow-hidden text-stone-100">
          <div class="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-sm font-bold text-white">Pedidos aceptados y listos en mostrador</h2>
              <p class="text-[11px] text-stone-300 mt-0.5">Confirmá disponibilidad física o informá quiebre de stock ante imprevistos.</p>
            </div>
            <div class="flex items-center gap-2 flex-wrap">
              <button type="button" (click)="tab.set('retiros')"
                class="min-h-[44px] px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-amber-300 text-[11px] font-bold cursor-pointer transition">
                Horarios ({{ horaProximoRetiro() }}) →
              </button>
              <span class="px-3 py-1 rounded-full bg-emerald-400/15 text-emerald-300 text-xs font-bold">{{ cotizacionesAceptadas().length }} operaciones</span>
            </div>
          </div>
          <div class="divide-y divide-white/[0.06]">
            @if (cotizacionesAceptadas().length === 0) {
              <div class="px-6 py-8 text-xs font-mono text-stone-400">No hay pedidos aceptados todavía.</div>
            } @else {
              @for (c of cotizacionesAceptadas(); track c.id) {
                <div class="px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                  <div class="min-w-0">
                    <div class="text-sm font-bold text-white truncate">#{{ c.id.slice(0, 6).toUpperCase() }} · {{ piezaCotizacion(c) }}</div>
                    <div class="text-xs text-stone-400 mt-0.5">
                      @if (mostrarMarca(c)) {
                        <span>{{ marcaVisible(c.part_brand) }} · </span>
                      }
                      Monto <strong class="text-white font-mono">$ {{ c.total_amount.toLocaleString('es-AR') }}</strong> ·
                      @if (c.stock_issue_reported_at) {
                        Quiebre informado
                      } @else if (c.prep_confirmed_at) {
                        <span class="text-emerald-300 font-semibold">
                          {{ estadoLogistico(c.id) || ('Bulto preparado · sale en la tanda de las ' + horaProximoRetiro()) }}
                        </span>
                      } @else {
                        Pendiente de preparar
                      }
                    </div>
                  </div>
                  <div class="flex items-center gap-2 flex-wrap">
                    @if (!c.prep_confirmed_at && !c.stock_issue_reported_at) {
                      <button type="button" (click)="confirmarPrep(c)" class="min-h-[44px] px-4 rounded-full bg-emerald-400 text-ink text-xs font-extrabold cursor-pointer hover:bg-emerald-300 transition">Confirmar bulto</button>
                      <button type="button" (click)="informarQuiebre(c)" class="min-h-[44px] px-4 rounded-full bg-rose-500/20 text-rose-200 border border-rose-500/40 text-xs font-bold cursor-pointer hover:bg-rose-500/30 transition">Sin stock</button>
                    } @else if (c.stock_issue_reported_at) {
                      <span class="min-h-[44px] px-4 inline-flex items-center rounded-full bg-rose-400/15 text-rose-300 text-xs font-bold">Quiebre informado</span>
                    } @else {
                      <span class="min-h-[44px] px-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 text-emerald-300 text-xs font-bold">Listo · tanda {{ horaProximoRetiro() }} ✓</span>
                      @if (!estadoLogistico(c.id)?.includes('repartidor')) {
                        <button type="button" (click)="validarHandoffIndividual(c)" 
                          class="min-h-[44px] px-4 rounded-full bg-amber-400 text-ink text-xs font-extrabold cursor-pointer hover:bg-amber-300 transition">
                          Handoff Individual
                        </button>
                      }
                    }
                  </div>
                </div>
              }
            }
          </div>
        </section>
      }

      <!-- ══════════════════════════════════════════════════════════════════ -->
      <!-- VISTA 3B: HISTORIAL (VENTAS CONCRETADAS Y NO CONCRETADAS)          -->
      <!-- ══════════════════════════════════════════════════════════════════ -->
      @if (tab() === 'historial') {
        <!-- KPIs DE SEGUIMIENTO (datos reales del local) -->
        <section class="grid grid-cols-1 md:grid-cols-3 gap-4" aria-label="Indicadores de seguimiento">
          <div class="counter-card rounded-2xl px-5 py-4 text-stone-100 flex items-center justify-between gap-3">
            <div class="min-w-0">
              <div class="text-[11px] font-mono uppercase tracking-wider text-stone-400">Tasa de efectividad</div>
              <div class="font-mono text-2xl font-extrabold text-amber-300 mt-1 tabular-nums">{{ efectividad().pct }}%</div>
            </div>
            <span class="text-xs text-stone-300 text-right shrink-0">{{ efectividad().ganadas }} ganadas<br /><span class="text-stone-400">de {{ efectividad().total }} cotizaciones</span></span>
          </div>

          <div class="counter-card rounded-2xl px-5 py-4 text-stone-100 flex items-center justify-between gap-3">
            <div class="min-w-0">
              <div class="text-[11px] font-mono uppercase tracking-wider text-stone-400">A la expectativa</div>
              <div class="font-mono text-2xl font-extrabold text-white mt-1 tabular-nums">{{ cotizacionesEsperandoDecision().length }}</div>
            </div>
            <span class="text-xs text-stone-300 text-right shrink-0">Esperando<br /><span class="text-stone-400">decisión del comprador</span></span>
          </div>

          <div class="counter-card rounded-2xl px-5 py-4 text-stone-100 flex items-center justify-between gap-3">
            <div class="min-w-0">
              <div class="text-[11px] font-mono uppercase tracking-wider text-stone-400">Sin stock hoy</div>
              <div class="font-mono text-2xl font-extrabold text-rose-300 mt-1 tabular-nums">{{ sinStockHoy() }}</div>
            </div>
            <span class="text-xs text-stone-300 text-right shrink-0">Marcados<br /><span class="text-stone-400">«No tengo»</span></span>
          </div>
        </section>

        <!-- COTIZACIONES A LA EXPECTATIVA -->
        <section class="counter-card rounded-3xl p-5 sm:p-6 text-stone-100 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-3 flex-wrap">
              <h2 class="text-base font-extrabold text-white">Cotizaciones a la expectativa</h2>
              <span class="px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/30 text-amber-300 font-mono text-xs font-bold flex items-center gap-1.5">
                <span class="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
                Esperando decisión
              </span>
            </div>
            <span class="text-[11px] font-mono text-stone-400">El comprador decide aceptar o no tu precio</span>
          </div>

          @if (cotizacionesEsperandoDecision().length === 0) {
            <p class="text-xs font-mono text-stone-400">No hay cotizaciones esperando decisión ahora.</p>
          } @else {
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="border-b border-white/10 text-[11px] font-mono uppercase tracking-wider text-stone-400">
                    <th class="py-3 pr-4">Repuesto</th>
                    <th class="py-3 px-4">Marca</th>
                    <th class="py-3 px-4">Precio</th>
                    <th class="py-3 pl-4 text-right">Estado</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-white/[0.06] text-sm">
                  @for (c of cotizacionesEsperandoDecision(); track c.id) {
                    <tr class="hover:bg-white/[0.03] transition">
                      <td class="py-3.5 pr-4 font-bold text-white">{{ piezaCotizacion(c) }}</td>
                      <td class="py-3.5 px-4 text-stone-300">{{ mostrarMarca(c) ? marcaVisible(c.part_brand) : '—' }}</td>
                      <td class="py-3.5 px-4 font-mono font-extrabold text-white tabular-nums">$ {{ c.total_amount.toLocaleString('es-AR') }}</td>
                      <td class="py-3.5 pl-4 text-right">
                        <span class="px-2.5 py-1 rounded-full bg-amber-400/15 text-amber-300 text-xs font-bold">Esperando decisión</span>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>

        <!-- DEMANDA INSATISFECHA (STOCK PERDIDO REAL) + ALERTAS DE COMPETITIVIDAD (VISTA DE EJEMPLO) -->
        <section class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="counter-card rounded-3xl p-5 sm:p-6 text-stone-100 space-y-4">
            <div class="flex items-center justify-between gap-2">
              <div>
                <h3 class="text-base font-extrabold text-white">Demanda insatisfecha (Stock perdido)</h3>
                <p class="text-xs text-stone-400 mt-0.5">Piezas que marcaste «No tengo» en el mostrador</p>
              </div>
              <span class="px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-400/30 text-rose-300 font-mono text-xs font-bold">Esta sesión</span>
            </div>

            @if (sinStockLista().length === 0) {
              <p class="text-xs font-mono text-stone-400">Todavía no marcaste «No tengo» en esta sesión.</p>
            } @else {
              <div class="divide-y divide-white/[0.08]">
                @for (p of sinStockLista(); track p.id) {
                  <div class="py-3 flex items-center justify-between gap-3">
                    <div class="min-w-0">
                      <div class="text-sm font-bold text-white truncate">{{ p.parte }}</div>
                      <div class="text-xs text-stone-400 truncate">{{ p.vehiculo }}</div>
                    </div>
                    <span class="px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-300 font-mono text-xs font-bold shrink-0">Sin stock</span>
                  </div>
                }
              </div>
            }
          </div>

          <!-- Alertas de competitividad: sin fuente de datos real → VISTA DE EJEMPLO -->
          <details class="counter-card rounded-3xl p-5 sm:p-6 text-stone-100 space-y-4">
            <summary class="flex items-center justify-between gap-2 cursor-pointer list-none">
              <div>
                <h3 class="text-base font-extrabold text-white">Alertas de competitividad</h3>
                <p class="text-xs text-stone-400 mt-0.5">Señales anónimas sin revelar otros comercios</p>
              </div>
              <span class="px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-stone-300 font-mono text-[10px] font-bold uppercase shrink-0">Vista de ejemplo</span>
            </summary>

            <div class="space-y-3 pt-1">
              <div class="p-4 rounded-2xl bg-amber-400/10 border border-amber-400/25 space-y-1">
                <div class="flex items-center justify-between text-xs font-extrabold text-amber-300">
                  <span>Diferencia porcentual de precio</span>
                  <span class="font-mono">+11% arriba</span>
                </div>
                <p class="text-xs text-stone-200 leading-relaxed">Ejemplo: perdiste 3 cotizaciones de pastillas y filtros por estar un 11% por encima del precio elegido.</p>
              </div>

              <div class="p-4 rounded-2xl bg-rose-500/10 border border-rose-400/25 space-y-1">
                <div class="flex items-center justify-between text-xs font-extrabold text-rose-300">
                  <span>Tiempo de respuesta lento</span>
                  <span class="font-mono">&gt; 6,5 min</span>
                </div>
                <p class="text-xs text-stone-200 leading-relaxed">Ejemplo: perdiste 2 cotizaciones esta semana por demorar más de 6 min (el promedio elegido fue 2 min).</p>
              </div>
            </div>
          </details>
        </section>

        <section class="counter-card rounded-3xl overflow-hidden text-stone-100">
          <div class="px-5 sm:px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-sm font-bold text-white">Historial del mostrador</h2>
              <p class="text-[11px] text-stone-300 mt-0.5">Ventas concretadas y cotizaciones no concretadas de tu local.</p>
            </div>
            <div class="inline-flex items-center gap-1 p-1 rounded-full bg-white/[0.05] border border-white/10 text-[11px]">
              <button type="button" (click)="filtroHistorial.set('todas')"
                [class]="filtroHistorial() === 'todas' ? 'inline-flex items-center min-h-[44px] px-2.5 rounded-full bg-amber-400 text-ink font-bold cursor-pointer' : 'inline-flex items-center min-h-[44px] px-2.5 rounded-full text-stone-300 hover:text-white font-semibold cursor-pointer'">
                Todas ({{ misCotizaciones().length }})
              </button>
              <button type="button" (click)="filtroHistorial.set('concretadas')"
                [class]="filtroHistorial() === 'concretadas' ? 'inline-flex items-center min-h-[44px] px-2.5 rounded-full bg-emerald-400 text-ink font-bold cursor-pointer' : 'inline-flex items-center min-h-[44px] px-2.5 rounded-full text-stone-300 hover:text-white font-semibold cursor-pointer'">
                Concretadas ({{ cotizacionesAceptadas().length }})
              </button>
              <button type="button" (click)="filtroHistorial.set('no_concretadas')"
                [class]="filtroHistorial() === 'no_concretadas' ? 'inline-flex items-center min-h-[44px] px-2.5 rounded-full bg-amber-400 text-ink font-bold cursor-pointer' : 'inline-flex items-center min-h-[44px] px-2.5 rounded-full text-stone-300 hover:text-white font-semibold cursor-pointer'">
                No concretadas ({{ cotizacionesNoConcretadas().length }})
              </button>
            </div>
          </div>

          <div class="divide-y divide-white/[0.06]">
            @if (historialFiltrado().length === 0) {
              <div class="px-6 py-8 text-xs font-mono text-stone-300">No hay movimientos en esta vista todavía.</div>
            } @else {
              @for (c of historialFiltrado(); track c.id) {
                <div class="px-5 sm:px-6 py-3.5 flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <div class="text-sm font-bold text-white truncate">{{ piezaCotizacion(c) }}</div>
                    <div class="text-xs text-stone-300 mt-0.5 truncate">
                      @if (mostrarMarca(c)) {
                        <span>{{ marcaVisible(c.part_brand) }} · </span>
                      }
                      <span class="font-mono text-stone-400">#{{ c.id.slice(0, 6).toUpperCase() }}</span>
                    </div>
                  </div>
                  <div class="text-right shrink-0 space-y-1">
                    <div class="text-sm font-mono font-extrabold" [class]="c.status === 'ACCEPTED' ? 'text-emerald-300' : 'text-white'">
                      $ {{ c.total_amount.toLocaleString('es-AR') }}
                    </div>
                    <span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold"
                          [class]="c.status === 'ACCEPTED' ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/10 text-stone-300'">
                      {{ c.status === 'ACCEPTED' ? 'Venta concretada' : 'No concretada' }}
                    </span>
                  </div>
                </div>
              }
            }
          </div>
        </section>
      }

      <!-- ══════════════════════════════════════════════════════════════════ -->
      <!-- VISTA 3: HORARIOS DE RETIRO                                        -->
      <!-- ══════════════════════════════════════════════════════════════════ -->
      @if (tab() === 'retiros') {
        <section class="counter-card rounded-3xl overflow-hidden text-stone-100">
          <div class="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-sm font-bold text-white">Horarios de retiro en mostrador (2 salidas diarias)</h2>
              <p class="text-[11px] text-stone-400 mt-0.5">Cortes de media mañana y media tarde sincronizados con la red de reparto.</p>
            </div>
            @if (corte()) {
              <span class="px-3 py-1 rounded-full bg-emerald-400/15 text-emerald-300 text-xs font-bold">
                Próximo corte: {{ corte()!.windowLabel }} ({{ corte()!.minutesRemaining }} min)
              </span>
            }
          </div>
          <div class="divide-y divide-white/[0.06]">
            @if (tandas().length === 0) {
              <div class="px-6 py-8 text-xs font-mono text-stone-400">No hay tandas activas programadas para hoy.</div>
            } @else {
              @for (t of tandas().slice(0, 8); track t.id) {
                <div class="px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                  <div class="space-y-1">
                    <div class="flex items-center gap-2">
                      <span class="px-2 py-0.5 rounded-md bg-amber-400/15 text-amber-300 font-mono text-[11px] font-bold">
                        {{ t.dispatch_window === 'morning' ? 'Media mañana' : 'Media tarde' }}
                      </span>
                      <span class="text-sm font-bold text-white">{{ t.city }}</span>
                    </div>
                    <div class="text-xs text-stone-400">
                      Corte {{ t.cutoff_at | date:'dd/MM HH:mm' }} · {{ t.used }} / {{ t.capacity }} pedidos
                      @if (etaRepartidor()[t.id]) {
                        · <span class="text-amber-300 font-bold">Repartidor llega en {{ etaRepartidor()[t.id] }} min</span>
                      }
                    </div>
                  </div>
                  <div class="flex items-center gap-2">
                    <input #codInput type="text" maxlength="4" [value]="t.id.slice(0, 4).toUpperCase()" aria-label="Código de retiro"
                      class="w-20 h-11 px-3 rounded-xl bg-white/[0.06] border border-white/15 text-center font-mono text-xs font-bold text-white focus:border-amber-400 focus:outline-none" />
                    <button type="button" (click)="validarRetiroTanda(t.id, codInput.value)"
                      [class]="tandasValidadas()[t.id] ? 'min-h-[44px] px-4 py-2 rounded-full bg-emerald-400/20 border border-emerald-400/40 text-emerald-300 text-xs font-bold shrink-0' : 'min-h-[44px] px-4 py-2 rounded-full bg-amber-400 hover:bg-amber-300 text-ink text-xs font-extrabold cursor-pointer transition shrink-0'">
                      {{ tandasValidadas()[t.id] ? 'Retirado · Admin avisado ✓' : 'Validar código y avisar al admin' }}
                    </button>
                  </div>
                </div>
              }
            }
          </div>
        </section>
      }

      <!-- ══════════════════════════════════════════════════════════════════ -->
      <!-- VISTA 4: LIQUIDACIONES & CBU                                       -->
      <!-- ══════════════════════════════════════════════════════════════════ -->
      @if (tab() === 'liquidaciones') {
        <div class="space-y-5">
          <!-- LIQUIDACIÓN DIARIA POR CBU (resumen) -->
          <section class="counter-card rounded-3xl p-6 text-stone-100 space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div class="min-w-0">
                <div class="text-[11px] font-mono uppercase tracking-wider text-stone-400">Liquidación diaria por CBU</div>
                <div class="font-mono text-3xl font-extrabold text-emerald-400 mt-1 tabular-nums">$ {{ netoLiquidar().toLocaleString('es-AR') }}</div>
              </div>
              <span class="px-3.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-bold shrink-0">Transferencia programada</span>
            </div>
            <div class="text-sm text-stone-300 break-all">
              CBU destino:
              @if (tienda()?.bank_cbu) {
                <span class="font-mono text-white font-bold">{{ tienda()!.bank_cbu }}</span>
                <span class="ml-2 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[11px] font-bold">Cargado ✓</span>
              } @else if (hayDatosGuardados()) {
                <span class="text-amber-300 font-semibold">alias cargado, falta el CBU de 22 dígitos — completalo abajo.</span>
              } @else {
                <span class="text-amber-300 font-semibold">todavía no cargado — completá el formulario más abajo.</span>
              }
            </div>
          </section>

          <section class="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div class="counter-card rounded-2xl p-5 text-stone-100">
              <div class="text-xs text-stone-400">Bruto conformado</div>
              <div class="text-2xl font-extrabold font-mono text-white mt-1">$ {{ brutoLiquidar().toLocaleString('es-AR') }}</div>
              <div class="text-[11px] text-stone-400 mt-1">{{ cotizacionesAceptadas().length }} pedidos confirmados</div>
            </div>
            <div class="counter-card rounded-2xl p-5 text-stone-100">
              <div class="text-xs text-stone-400">Comisión operativa (3%)</div>
              <div class="text-2xl font-extrabold font-mono text-amber-300 mt-1">-$ {{ comisionLiquidar().toLocaleString('es-AR') }}</div>
              <div class="text-[11px] text-stone-400 mt-1">Descontada automáticamente</div>
            </div>
            <div class="counter-card rounded-2xl p-5 text-stone-100">
              <div class="text-xs text-stone-400">Neto a cobrar en tu CBU</div>
              <div class="text-2xl font-extrabold font-mono text-emerald-300 mt-1">$ {{ netoLiquidar().toLocaleString('es-AR') }}</div>
              <div class="text-[11px] text-emerald-300 font-semibold mt-1">Liquidación programada</div>
            </div>
          </section>

          <!-- Datos de transferencia: los carga el vendedor, los usa el administrador -->
          <section class="counter-card rounded-3xl p-6 text-stone-100">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="text-sm font-bold text-white">Datos para la transferencia (titular · alias · CBU)</div>
                <div class="text-xs text-stone-400 mt-1 max-w-2xl leading-snug">
                  Los usa el administrador para transferirte el neto y comprarte los repuestos al por mayor.
                  Se guardan en <span class="font-mono text-stone-300">{{ nombreTienda() }}</span> (Supabase).
                </div>
              </div>
              <span class="px-3 py-1.5 rounded-full text-xs font-bold shrink-0"
                    [class]="hayDatosGuardados() ? 'bg-emerald-400/15 text-emerald-300' : 'bg-amber-400/15 text-amber-300'">
                {{ hayDatosGuardados() ? 'Cargados ✓' : 'Pendiente' }}
              </span>
            </div>

            <form class="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3" (ngSubmit)="guardarDatosTransferencia()">
              <label class="block">
                <span class="block text-[11px] font-bold uppercase tracking-wider text-stone-400 mb-1">Titular de la cuenta</span>
                <input type="text" name="bankHolder" [(ngModel)]="bankHolder" autocomplete="off"
                  placeholder="Nombre y apellido o razón social"
                  class="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.06] border border-white/15 text-[15px] text-white placeholder:text-stone-500 focus:border-amber-400 focus:outline-none" />
              </label>

              <label class="block">
                <span class="block text-[11px] font-bold uppercase tracking-wider text-stone-400 mb-1">Alias</span>
                <input type="text" name="bankAlias" [(ngModel)]="bankAlias" autocomplete="off"
                  placeholder="mi.negocio.trelew"
                  class="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.06] border border-white/15 font-mono text-[15px] text-white placeholder:text-stone-500 focus:border-amber-400 focus:outline-none" />
              </label>

              <label class="block">
                <span class="block text-[11px] font-bold uppercase tracking-wider text-stone-400 mb-1">CBU (22 dígitos)</span>
                <input type="text" name="bankCbu" [(ngModel)]="bankCbu" inputmode="numeric" maxlength="22" autocomplete="off"
                  placeholder="0000000000000000000000"
                  class="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.06] border border-white/15 font-mono text-[15px] text-white placeholder:text-stone-500 focus:border-amber-400 focus:outline-none" />
              </label>

              <div class="md:col-span-3 flex flex-wrap items-center gap-2">
                <button type="submit"
                  [disabled]="bankGuardando()"
                  [class]="'min-h-[44px] px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-ink text-[13px] font-extrabold cursor-pointer transition' + (bankGuardando() ? ' opacity-60 pointer-events-none' : '')">
                  {{ bankGuardando() ? 'Guardando…' : 'Guardar datos' }}
                </button>

                @if (hayDatosGuardados()) {
                  <button type="button" (click)="copiarDatosTransferencia()"
                    class="min-h-[44px] px-5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[13px] font-bold text-stone-200 cursor-pointer transition">
                    {{ bankCopiado() ? 'Copiado ✓' : 'Copiar para el admin' }}
                  </button>
                }

                @if (bankMsg()) {
                  <span class="text-[13px] font-semibold" [class.text-emerald-300]="bankExito()" [class.text-rose-300]="!bankExito()">
                    {{ bankMsg() }}
                  </span>
                }
              </div>
            </form>
          </section>
        </div>
      }

      <!-- ESPACIADOR: deja scrollear el contenido por debajo del dock fijo (sólo móvil) -->
      <div class="h-24 md:hidden" aria-hidden="true"></div>

    </main>

    <!-- DOCK INFERIOR MÓVIL: barra flotante estilo pill + cápsula derecha con campana y avatar -->
    <!-- DOCK INFERIOR MÓVIL: menú único del repuestero (el mismo de /inicio-vendedor) -->
    <app-dock-repuestero
      [activo]="tabDock()"
      [accionesArriba]="true"
      [estadoMostrador]="online()"
      [pendientes]="solicitudesFiltradas().length"
      [retiros]="retirosDock()"
      [retirosTitulo]="tituloRetirosDock()"
      [hayAlertas]="solicitudesFiltradas().length > 0 || cotizacionesAceptadas().length > 0"
      [iniciales]="inicialesTienda()"
      [avatarTitulo]="nombreTienda() + ' · ' + nombreVendedor()"
      [avatarEtiqueta]="'Menú del comercio ' + nombreTienda()"
      (navegar)="tab.set($event)"
      (alertas)="cotizacionesAceptadas().length ? tab.set('retirados') : irANuevas()"
      (alternarEstado)="alternarOnline()"
      (avatar)="abrirMenuAvatar()" />

    <!-- BOTTOM SHEET DEL AVATAR: estado del mostrador, accesos secundarios y cerrar sesión -->
    @if (menuAvatarAbierto()) {
    <div class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 pt-[env(safe-area-inset-top)] sm:p-4" role="dialog" aria-modal="true" aria-labelledby="avatar-menu-titulo">
        <div class="absolute inset-0 bg-black/70 backdrop-blur-sm" (click)="cerrarMenuAvatar()"></div>
      <div class="relative w-full sm:max-w-sm max-h-[calc(100dvh-env(safe-area-inset-top)-0.5rem)] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl bg-surface-container border border-white/15 p-5 pb-[calc(1.75rem+env(safe-area-inset-bottom))] sm:pb-7 space-y-4 shadow-[0_-20px_50px_rgba(0,0,0,0.85)] text-stone-100">
          <!-- Cabecera comercio -->
          <div class="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-10 h-10 rounded-full bg-amber-400 text-ink font-extrabold text-xs flex items-center justify-center shrink-0">
                {{ inicialesTienda() }}
              </div>
              <div class="min-w-0">
                <h3 id="avatar-menu-titulo" class="text-sm font-extrabold text-white truncate">{{ nombreTienda() }}</h3>
                <p class="text-[11px] text-stone-300 truncate">{{ nombreVendedor() }} · {{ direccionMostrador() }}</p>
              </div>
            </div>
            <button type="button" (click)="cerrarMenuAvatar()" aria-label="Cerrar menú"
              class="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-stone-300 flex items-center justify-center cursor-pointer">
              ✕
            </button>
          </div>

          @if (tiendasDisponibles().length > 1) {
            <section class="space-y-2" role="group" aria-labelledby="selector-comercio-titulo">
              <div>
                <h4 id="selector-comercio-titulo" class="text-[10px] font-mono uppercase tracking-wider text-stone-400">Cambiar comercio</h4>
                <p class="mt-1 text-[11px] text-stone-500">Elegí el mostrador que querés administrar.</p>
              </div>
              <div class="space-y-1.5">
                @for (opcion of tiendasDisponibles(); track opcion.id) {
                  <button type="button" (click)="seleccionarTienda(opcion)"
                    [attr.aria-pressed]="tienda()?.id === opcion.id"
                    [class]="tienda()?.id === opcion.id
                      ? 'w-full min-h-14 px-3.5 py-2.5 rounded-2xl bg-amber-400/10 border border-amber-400/35 flex items-center justify-between gap-3 text-left cursor-default'
                      : 'w-full min-h-14 px-3.5 py-2.5 rounded-2xl bg-white/[0.04] border border-white/10 hover:bg-white/[0.08] flex items-center justify-between gap-3 text-left cursor-pointer transition'">
                    <span class="min-w-0">
                      <span class="block text-xs font-bold text-white truncate">{{ opcion.name }}</span>
                      <span class="block mt-0.5 text-[10px] text-stone-400 truncate">
                        {{ opcion.city }} · {{ opcion.inventory_enabled ? 'Mi Stock habilitado' : 'Mi Stock no habilitado' }}
                      </span>
                    </span>
                    @if (tienda()?.id === opcion.id) {
                      <span class="shrink-0 rounded-full bg-amber-400/15 px-2 py-1 text-[9px] font-extrabold uppercase tracking-wide text-amber-300">Activo</span>
                    } @else {
                      <span aria-hidden="true" class="w-4 h-4 shrink-0 rounded-full border border-white/30"></span>
                    }
                  </button>
                }
              </div>
            </section>
          }

          <!-- Estado del mostrador -->
          <div class="p-3 rounded-2xl border flex items-center justify-between gap-2"
               [class]="online() ? 'bg-emerald-400/10 border-emerald-400/30' : 'bg-rose-400/10 border-rose-400/30'">
            <span class="flex items-center gap-2 text-xs font-bold" [class.text-emerald-300]="online()" [class.text-rose-300]="!online()">
              <span class="w-2 h-2 rounded-full" [class.bg-emerald-400]="online()" [class.bg-rose-400]="!online()"></span>
              {{ online() ? 'Mostrador en línea' : 'Mostrador pausado' }}
            </span>
            <button type="button" (click)="alternarOnline()"
              class="min-h-[38px] px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer transition">
              {{ online() ? 'Pausar' : 'Reanudar' }}
            </button>
          </div>

          <!-- Sesiones activas (PC Mostrador + Celular Depósito) -->
          <div class="p-3 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[10px] font-mono uppercase tracking-wider text-stone-400">Sesiones activas</span>
              <button type="button" (click)="cerrarMenuAvatar(); mostrarModalCamara.set(true)"
                class="min-h-11 inline-flex items-center px-3 rounded-full bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-[10px] font-mono font-bold text-amber-300 uppercase cursor-pointer transition">
                Vincular
              </button>
            </div>
            <div class="space-y-1 text-xs">
              <div class="flex items-center justify-between text-stone-200">
                <span class="font-semibold">PC Mostrador</span>
                <span class="text-[11px] font-mono text-amber-300">Principal</span>
              </div>
              <div class="flex items-center justify-between text-stone-300">
                <span>Celular Depósito</span>
                <span class="text-[11px] font-mono font-bold" [class.text-emerald-400]="mobileConnected()" [class.text-stone-400]="!mobileConnected()">
                  {{ mobileConnected() ? 'En línea' : 'Sin sesión' }}
                </span>
              </div>
            </div>
          </div>

          <!-- Accesos secundarios -->
          <div class="space-y-1.5 text-xs font-semibold">
            @if (stockHabilitado()) {
            <button type="button" (click)="tab.set('stock'); cerrarMenuAvatar()"
              class="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.09] flex items-center justify-between text-stone-100 cursor-pointer transition">
              <span>Mi Stock</span>
              <span class="font-mono text-amber-300">{{ stockActivos() }} activos →</span>
            </button>
            }
            <button type="button" (click)="tab.set('retiros'); cerrarMenuAvatar()"
              class="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.09] flex items-center justify-between text-stone-100 cursor-pointer transition">
              <span>Horarios de retiro</span>
              <span class="font-mono text-amber-300">{{ horaProximoRetiro() }} →</span>
            </button>
            <button type="button" (click)="tab.set('liquidaciones'); cerrarMenuAvatar()"
              class="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.09] flex items-center justify-between text-stone-100 cursor-pointer transition">
              <span>Datos del local y CBU</span>
              <span class="text-stone-400">→</span>
            </button>
          </div>

          <!-- Cerrar sesión con confirmación previa -->
          <div class="pt-2 border-t border-white/[0.08]">
            @if (!confirmarSalida()) {
              <button type="button" (click)="confirmarSalida.set(true)"
                class="w-full min-h-[44px] rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 text-xs font-bold cursor-pointer transition">
                Cerrar sesión
              </button>
            } @else {
              <div class="p-3 rounded-2xl bg-rose-500/10 border border-rose-400/35 space-y-2.5">
                <p class="text-xs font-bold text-rose-200 text-center">¿Seguro que querés cerrar sesión?</p>
                <div class="flex items-center gap-2">
                  <button type="button" (click)="confirmarSalida.set(false)"
                    class="flex-1 min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-stone-200 cursor-pointer transition">
                    Cancelar
                  </button>
                  <button type="button" (click)="cerrarSesion()"
                    class="flex-1 min-h-[44px] rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-extrabold cursor-pointer transition">
                    Sí, salir
                  </button>
                </div>
              </div>
            }
          </div>
        </div>
      </div>
    }

    <!-- VENTANA EMERGENTE DE ERROR: los errores del flujo de cotizar se
         muestran como modal (no como texto chico junto al botón). -->
    @if (mostrarModalError()) {
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="modal-error-titulo">
        <div class="absolute inset-0 bg-black/70 backdrop-blur-sm" (click)="cerrarMensaje()"></div>
        <div class="relative w-full max-w-sm rounded-3xl bg-surface-container border border-rose-400/40 p-6 space-y-4 shadow-[0_25px_60px_-12px_rgba(0,0,0,0.85)]">
          <div class="w-12 h-12 rounded-2xl bg-rose-400/15 border border-rose-400/40 flex items-center justify-center shrink-0">
            <svg aria-hidden="true" class="w-6 h-6 text-rose-300" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"></path>
            </svg>
          </div>
          <div class="space-y-1.5">
            <h3 id="modal-error-titulo" class="text-xl font-extrabold text-white">{{ tituloModalError() }}</h3>
            <p class="text-[15px] leading-relaxed text-stone-300">{{ textoModalError() }}</p>
          </div>
          <button type="button" id="btn-modal-error" (click)="cerrarMensaje()"
            class="w-full min-h-12 rounded-2xl bg-rose-400 hover:bg-rose-300 text-ink text-sm font-extrabold cursor-pointer transition">
            Entendido
          </button>
        </div>
      </div>
    }

    <!-- MODAL VINCULACIÓN CELULAR -->
    @if (mostrarModalCamara()) {
      <div class="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl animate-in fade-in duration-300">
        <div class="w-full max-w-sm bg-surface-container rounded-[2.5rem] border border-white/10 p-8 shadow-2xl flex flex-col items-center text-center space-y-6">
          <div class="w-16 h-16 rounded-2xl bg-[#F4EBD7] p-3 flex items-center justify-center mb-2 shadow-lg shadow-amber-400/20">
            <img src="/hoy-mark.png" alt="Hoy Repuestos" class="w-full h-full object-contain" />
          </div>
          
          <div class="space-y-1.5">
            <h3 class="text-2xl font-black text-white tracking-tight">Vincular cámara</h3>
            <p class="text-sm text-stone-400 px-4">Escaneá el código para usar tu celular como cámara remota sincronizada.</p>
          </div>

          <div class="p-4 bg-white rounded-3xl shadow-inner shadow-black/20">
            <img [src]="qrCodeUrl()" alt="QR Code" class="w-44 h-44" />
          </div>

          <div class="w-full space-y-3">
             <div class="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3">
                <span class="text-[11px] font-mono text-stone-500 truncate text-left flex-1">{{ linkCorto() }}</span>
                <button type="button" (click)="copiarLink()" class="shrink-0 text-amber-300 text-[10px] font-black uppercase tracking-wider hover:text-white transition">
                  {{ linkCopiado() ? '✓ Copiado' : 'Copiar' }}
                </button>
             </div>
             
             <button type="button" (click)="mostrarModalCamara.set(false)" 
                     class="w-full min-h-14 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-white font-bold transition text-sm">
               Cerrar
             </button>
          </div>
        </div>
      </div>
    }
    <!-- VISOR DE FOTOS (Steve Jobs UX: foco total con navegación y miniaturas) -->
    @if (visorFotos(); as v) {
      <div class="fixed inset-0 z-[110] flex flex-col bg-black/95 backdrop-blur-xl animate-in fade-in duration-200"
           role="dialog" aria-modal="true" aria-label="Visor de fotos">
        <!-- Barra superior -->
        <div class="flex items-center justify-between gap-3 px-4 py-3 shrink-0 border-b border-white/10">
          <div class="min-w-0">
            <span class="block text-[10px] font-bold uppercase tracking-widest text-amber-400">Inspección de pieza</span>
            <span class="text-[11px] text-stone-400">{{ v.index + 1 }} de {{ v.urls.length }}</span>
          </div>
          <button type="button" (click)="visorFotos.set(null)"
            class="min-h-11 px-4 rounded-full bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer transition shrink-0"
            aria-label="Cerrar visor">
            ✕ Cerrar
          </button>
        </div>

        <!-- Área de imagen central -->
        <div class="flex-1 relative flex items-center justify-center p-4 group">
          @if (v.urls.length > 1) {
            <button type="button" (click)="retrocederFoto()" 
              class="absolute left-4 z-10 w-12 h-12 rounded-full bg-black/40 hover:bg-black/60 border border-white/10 flex items-center justify-center text-white transition-opacity opacity-0 group-hover:opacity-100 cursor-pointer">
              <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/></svg>
            </button>
            <button type="button" (click)="avanzarFoto()" 
              class="absolute right-4 z-10 w-12 h-12 rounded-full bg-black/40 hover:bg-black/60 border border-white/10 flex items-center justify-center text-white transition-opacity opacity-0 group-hover:opacity-100 cursor-pointer">
              <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
            </button>
          }
          
          <img [src]="v.urls[v.index]" alt="Foto ampliada" 
               class="max-w-full max-h-full object-contain rounded-2xl shadow-2xl border border-white/5 animate-in zoom-in-95 duration-300" />
        </div>

        <!-- Área de miniaturas inferior -->
        @if (v.urls.length > 1) {
          <div class="p-6 bg-black/40 flex flex-col items-center gap-4 border-t border-white/10">
            <div class="flex items-center gap-3 overflow-x-auto max-w-full px-4 pb-1 no-scrollbar">
              @for (url of v.urls; track url; let idx = $index) {
                <button type="button" (click)="visorFotos.set({ urls: v.urls, index: idx })"
                  class="relative w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition-all"
                  [class.border-amber-400]="idx === v.index" [class.border-white/10]="idx !== v.index"
                  [class.opacity-50]="idx !== v.index" [class.scale-90]="idx !== v.index">
                  <img [src]="url" alt="Miniatura" class="w-full h-full object-cover" />
                </button>
              }
            </div>
            <p class="text-[10px] font-mono text-stone-500 uppercase tracking-widest">Fotos capturadas en el mostrador</p>
          </div>
        }
      </div>
    }
  </div>
  `,
})
export class PanelRepuesteroComponent implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(DemoApiService);
  private readonly sb = inject(SupabaseService);
  private readonly inventario = inject(InventarioTiendaService);
  private readonly camera = inject(RemoteCameraService);
  public readonly sonido = inject(SonidoService);
  /** Detección compartida de solicitudes nuevas (home y mostrador). */
  private readonly detector = new DeteccionSolicitudes(this.sonido, () => this.online());

  // --- MODO CÁMARA REMOTA ---
  mobileConnected = this.camera.mobileConnected;
  mostrarModalCamara = signal(false);
  /** Visor de fotos ampliado con navegación. */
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
  fotoRemotaUrls = signal<string[]>([]);
  linkCopiado = signal(false);

  qrCodeUrl = computed(() => {
    const vId = this.tienda()?.owner_id || usuarioSesion()?.id || this.api.idRepuestero;
    const url = `${window.location.origin}/mostrador/camara?v=${vId}${this.ciudadLink()}`;
    return `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(url)}`;
  });

  linkCorto = computed(() => {
    const vId = this.tienda()?.owner_id || usuarioSesion()?.id || this.api.idRepuestero;
    return `${window.location.origin}/mostrador/camara?v=${vId}${this.ciudadLink()}`;
  });

  /** Ciudad de la tienda viajada en el link: el móvil pide la misma cola
   *  filtrada que el escritorio aunque la PC no esté publicando. */
  private ciudadLink = computed(() => {
    const ciudad = this.tienda()?.city;
    return ciudad ? `&c=${encodeURIComponent(ciudad)}` : '';
  });

  copiarLink(): void {
    void navigator.clipboard.writeText(this.linkCorto());
    this.linkCopiado.set(true);
    setTimeout(() => this.linkCopiado.set(false), 2000);
  }

  constructor() {
    effect(() => {
      const s = this.elegida();
      if (s) {
        this.camera.selectRequest(s.id);
      }
    });

    // La cola visible de la PC se sincroniza con el móvil (modo cámara):
    // el celular filtra su lista por estos ids y ve lo MISMO que el escritorio
    // (incluye los «No tengo» y las cotizaciones recién hechas).
    this.camera.queueProvider = () => this.pendientes().map(s => s.id);
    effect(() => {
      const ids = this.pendientes().map(s => s.id);
      this.camera.publishQueue(ids);
    });

    effect(() => {
      // Limpiar foto remota al cambiar de solicitud
      this.elegida();
      this.fotoRemotaUrls.set([]);
    });
  }
  // --------------------------

  private desuscribir?: () => void;
  private tick?: ReturnType<typeof setInterval>;
  /** Temporizador del refresco ligero de la cola (solicitudes abiertas). */
  private pollCola?: ReturnType<typeof setInterval>;
  /** Temporizador del avance automático posterior al envío (2 s). */
  private avanceTimer?: ReturnType<typeof setTimeout>;
  /** Cronómetro (1 s) de la espera de envío mientras `enviando` está en true. */
  private envioTimer?: ReturnType<typeof setInterval>;
  /** La preselección de escritorio ocurre una sola vez, al arrancar. */
  private preseleccionInicialHecha = false;
  /** ¿Ya llegó (o falló) la lista de cotizaciones del local? Sin ella no se
   *  sabe qué solicitud está pendiente de verdad. */
  private cotizacionesListas = false;

  ahora = signal(Date.now());
  tandasValidadas = signal<Record<string, boolean>>({});
  tab = signal<TabId>('cotizar');
  filtro = signal<FiltroCola>('todas');
  /** Sub-pestaña de la vista Cotizar en móvil: "nuevas" (la cola) o "espera"
   *  (las cotizaciones ya enviadas). En desktop la barra no se muestra. */
  subTabCotiza = signal<'nuevas' | 'espera'>('nuevas');
  /** true cuando el scroll de los filtros llegó al final: apaga el degradé. */
  chipsAlFinal = signal(false);
  /** id de la solicitud cuyo código OEM se copió recién (feedback "✓ Copiado"). */
  oemCopiado = signal<string | null>(null);
  online = signal(true);
  /** Estado previo de mis cotizaciones: detecta el paso a ACEPTADA. */
  private estadosCotizacion: Map<string, string> | null = null;
  /** Aclaraciones ya vistas de la solicitud abierta (aviso de mensaje). */
  private aclaracionesConocidas: Set<string> | null = null;
  /** "Para qué auto" es la pieza: ficha mínima del vehículo del comprador
   *  (sin patente ni VIN). Se carga al elegir la solicitud. */
  vehiculo = signal<VehiculoFichaBackend | null>(null);
  /** Flujo progresivo del cotizador (estilo typeform): un paso por vez.
   *  Solo se cotiza lo que está en mostrador, por eso son 2 pasos. */
  pasoCotiza = signal<1 | 2>(1);
  readonly pasosCotiza = ['Precio', 'Foto y envío'];
  mostrarPregunta = signal(false);
  mostrarExtras = signal(false);

  solicitudes = signal<SolicitudBackend[]>([]);
  /** Filtro rápido de la tabla/lista inferior de cotizaciones enviadas. */
  filtroEstadoCotiza = signal<'todas' | 'ACCEPTED' | 'SUBMITTED'>('todas');
  cotizacionesFiltradas = computed(() => {
    const f = this.filtroEstadoCotiza();
    const lista = this.misCotizaciones();
    if (f === 'todas') return lista;
    if (f === 'ACCEPTED') return lista.filter(c => c.status === 'ACCEPTED');
    return lista.filter(c => c.status !== 'ACCEPTED');
  });
  /** Solicitudes que este local ya cotizó: salen de la cola para no
   *  confundir al vendedor (una solicitud = una respuesta, que se sigue
   *  viendo en "Mis cotizaciones"). Se alimenta del envío recién hecho y
   *  de las cotizaciones que devuelve el backend al cargar. */
  cotizadas = signal<Set<string>>(new Set());
  misCotizaciones = signal<CotizacionBackend[]>([]);
  /** Seguimiento logístico: quoteId -> tramos de su orden vinculada. */
  tramosCargados = signal<Record<string, TramoEnvioBackend[]>>({});
  /** ETA dinámico del repartidor: tandaId -> minutos para llegada. */
  etaRepartidor = signal<Record<string, number>>({});
  aclaraciones = signal<AclaracionBackend[]>([]);
  tandas = signal<TandaBackend[]>([]);
  liquidaciones = signal<LiquidacionAdminBackend[]>([]);
  corte = signal<CorteBackend | null>(null);
  elegida = signal<SolicitudBackend | null>(null);

  ciudadMostrador = '';
  /** Tienda habilitada que opera este mostrador (datos reales de `stores`). */
  tienda = signal<TiendaHabilitada | null>(null);
  tiendasDisponibles = signal<TiendaHabilitada[]>([]);

  nombreTienda = computed(() => this.tienda()?.name ?? 'Mostrador');
  /** Evita "Av. Fontana 500, Trelew · Trelew" cuando la dirección ya trae la ciudad. */
  direccionMostrador = computed(() => {
    const t = this.tienda();
    if (!t) return 'Sin dirección';
    return t.address.includes(t.city) ? t.address : `${t.address} · ${t.city}`;
  });
  ciudadTienda = computed(() => this.tienda()?.city ?? '');
  inicialesTienda = computed(() => inicialesDe(this.nombreTienda()));
  nombreVendedor = computed(() => usuarioSesion()?.nombre?.trim() || 'Vendedor');
  /** El vendedor dueño de la tienda; si la tienda demo no tiene dueño, el vendedor demo. */
  vendorId = computed(() => this.tienda()?.owner_id || usuarioSesion()?.id || this.api.idRepuestero);

  stockItems = signal<ArticuloInventario[]>([]);
  stockCargando = signal(false);
  stockGuardando = signal(false);
  stockError = signal<string | null>(null);
  stockAviso = signal<string | null>(null);
  stockBusqueda = signal('');
  stockFiltro = signal<FiltroStock>('todos');
  stockFormularioAbierto = signal(false);
  stockEditandoId = signal<string | null>(null);
  stockHabilitado = computed(() => this.tienda()?.inventory_enabled === true);
  stockActivos = computed(() => this.stockItems().filter(item => item.is_active).length);
  autoGuardarStock = computed(() => this.tienda()?.inventory_auto_save ?? true);
  readonly filtrosStock: { id: FiltroStock; label: string }[] = [
    { id: 'todos', label: 'Todos' },
    { id: 'basicos', label: 'Mi inventario' },
    { id: 'sin_foto', label: 'Sin foto' },
    { id: 'pausados', label: 'Pausados' },
  ];
  stockForm: ArticuloInventarioInput = {
    part_name: '',
    brand: '',
    part_number: '',
    vehicle: '',
    price: 0,
    quantity: 1,
    source: 'basic',
  };
  stockFiltrado = computed(() => {
    const term = this.stockBusqueda().trim().toLocaleLowerCase('es-AR');
    const filter = this.stockFiltro();
    return this.stockItems().filter(item => {
      if (filter === 'basicos' && item.source !== 'basic') return false;
      if (filter === 'sin_foto' && item.photo_url) return false;
      if (filter === 'pausados' && item.is_active) return false;
      if (!term) return true;
      return [item.part_name, item.brand, item.part_number, item.vehicle]
        .some(value => value?.toLocaleLowerCase('es-AR').includes(term));
    });
  });

  // ── Datos de transferencia de la tienda (vista Liquidaciones) ──
  bankHolder = '';
  bankAlias = '';
  bankCbu = '';
  bankGuardando = signal(false);
  bankMsg = signal<string | null>(null);
  bankExito = signal(false);
  bankCopiado = signal(false);
  hayDatosGuardados = computed(() => {
    const t = this.tienda();
    return !!(t && (t.bank_cbu || t.bank_alias));
  });
  monto: number | null = null;
  ttlHoras = 24;
  marcaRepuesto = '';
  condicion = 'nuevo';
  bulto: 'standard' | 'oversized' = 'standard';
  recargoBulto = 4500;
  notas = '';
  preguntaRapida = '';

  fotoArchivos = signal<File[]>([]);
  fotoPreviews = signal<string[]>([]);
  /** true mientras el área de fotos del paso acepta arrastrar sobre ella. */
  fotoZonaArrastrando = signal(false);
  /** Referencia a la zona de arrastrar/pegar (para el pegado global). */
  @ViewChild('fotoZona') fotoZona: HTMLDivElement | null = null;
  cargando = signal(false);
  enviando = signal(false);
  /** true mientras el botón principal muestra "✓ Cotización enviada" (estado
   *  post-envío: se apaga al editar precio/foto o al cambiar de solicitud). */
  recienEnviada = signal(false);
  /** Fase del envío para que el botón nunca parezca congelado:
   *  'foto' = subiendo la imagen a la nube (puede tardar ~20-30 s en frío),
   *  'cotizacion' = enviando la cotización al cliente. */
  faseEnvio = signal<'foto' | 'cotizacion'>('foto');
  /** Segundos transcurridos desde que se tocó «Enviar»: la espera de la subida
   *  (OCR + nube) puede llegar a ~30 s y sin contador parece colgada. */
  segundosEnvio = signal(0);
  mensaje = signal<string | null>(null);
  exito = signal(false);
  /** ¿La ventana emergente de error debe estar visible? Solo dentro del flujo
   *  de cotizar con una solicitud elegida: fuera de ahí manda el banner. */
  mostrarModalError = computed(
    () => this.tab() === 'cotizar' && !!this.elegida() && !!this.mensaje() && !this.exito(),
  );

  /** Al abrirse el modal, el foco pasa al botón (lectores de pantalla). */
  private focoModal = effect(() => {
    if (this.mostrarModalError()) {
      setTimeout(() => document.getElementById('btn-modal-error')?.focus(), 60);
    }
  });
  /** true cuando el backend respondió 401: la cola está vacía por falta de
   *  sesión real, no porque no haya solicitudes. */
  sinSesion = signal(false);

  /** Cola ya limpia: sin las solicitudes que este local ya cotizó. */
  pendientes = computed(() => {
    const hechas = this.cotizadas();
    return this.solicitudes().filter(s => !hechas.has(s.id));
  });

  solicitudesFiltradas = computed(() => {
    const f = this.filtro();
    const list = this.pendientes();
    if (f === 'urgentes') return list.filter(s => s.urgency_level === 'URGENT' || (s.current_broadcast_wave ?? 1) >= 2);
    if (f === 'con_foto') return list.filter(s => this.tieneFoto(s));
    if (f === 'con_oem') return list.filter(s => s.items.some(it => !!it.part_number));
    return list;
  });

  cotizacionesAceptadas = computed(() => this.misCotizaciones().filter(c => c.status === 'ACCEPTED'));

  // ── Indicadores y modo del rediseño "Peticiones en Espera" ──
  /** Modo "Uno a la vez": en desktop oculta la cola y muestra el contador n/total. */
  modoUnoAVez = signal(false);
  /** Confirmación binaria «✓ Tengo en stock»: requisito para poder cotizar. */
  stockConfirmado = signal(false);
  /** true durante la salida animada de la pregunta binaria (efecto Typeform). */
  saliendoStock = signal(false);
  /** Pedidos marcados «No tengo» (acción real del vendedor, persistida en el navegador). */
  sinStock = signal<Record<string, { parte: string; vehiculo: string }>>({});
  private static readonly CLAVE_SIN_STOCK = 'toolbox-mostrador-sin-stock';

  pendUrgentes = computed(() =>
    this.pendientes().filter(s => s.urgency_level === 'URGENT' || (s.current_broadcast_wave ?? 1) >= 2).length);
  pendConFoto = computed(() => this.pendientes().filter(s => this.tieneFoto(s)).length);
  pendConOem = computed(() => this.pendientes().filter(s => s.items.some(it => !!it.part_number)).length);

  /** % de cierre real: cotizaciones aceptadas sobre las cotizadas. */
  efectividad = computed(() => {
    const total = this.misCotizaciones().length;
    const ganadas = this.cotizacionesAceptadas().length;
    return { total, ganadas, pct: total ? Math.round((ganadas / total) * 100) : 0 };
  });

  /** Cotizaciones vivas esperando la decisión del comprador (no vencidas). */
  cotizacionesEsperandoDecision = computed(() =>
    this.misCotizaciones().filter(c => c.status !== 'ACCEPTED' && !c.is_expired));

  sinStockHoy = computed(() => Object.keys(this.sinStock()).length);
  sinStockLista = computed(() =>
    Object.entries(this.sinStock()).map(([id, v]) => ({ id, ...v })));

  /** Posición de la solicitud elegida dentro de la cola filtrada (contador n/total). */
  indiceEnCola = computed(() => {
    const e = this.elegida();
    if (!e) return 0;
    const idx = this.solicitudesFiltradas().findIndex(s => s.id === e.id);
    return idx < 0 ? 0 : idx;
  });

  /** Pedidos con tramos reales en ruta (el cadete salió, aún no entregó). */
  cadeteEnCamino = computed(() => {
    const lista: { codigo: string; fase: string }[] = [];
    for (const c of this.cotizacionesAceptadas()) {
      const tramos = this.tramosCargados()[c.id] ?? [];
      if (!tramos.length) continue;
      const entregado = tramos.every(t => t.status === 'delivered');
      const enRuta = tramos.some(t => t.status === 'in_progress' || t.status === 'arrived_city');
      if (enRuta && !entregado) {
        lista.push({ codigo: `#TB-${c.id.slice(0, 4).toUpperCase()}`, fase: 'En ruta hacia el cliente' });
      }
    }
    return lista;
  });
  brutoLiquidar = computed(() => {
    const deLiq = this.liquidaciones().reduce((acc, l) => acc + l.gross_amount, 0);
    if (deLiq > 0) return Math.round(deLiq);
    return Math.round(this.cotizacionesAceptadas().reduce((acc, c) => acc + c.total_amount, 0));
  });
  comisionLiquidar = computed(() => Math.round(this.brutoLiquidar() * 0.03));
  netoLiquidar = computed(() => Math.max(0, this.brutoLiquidar() - this.comisionLiquidar()));

  horaProximoRetiro = computed(() => {
    const c = this.corte();
    if (!c) return '10:30';
    return c.window === 'morning' ? '10:30' : '16:30';
  });

  ngOnInit(): void {
    this.sonido.precargarRol('seller');
    // Deep link: /mostrador?tab=liquidaciones (lo usa el home del vendedor).
    const tabParam = this.route.snapshot.queryParamMap.get('tab') as TabId | null;
    if (tabParam && ['cotizar', 'stock', 'retirados', 'retiros', 'historial', 'liquidaciones'].includes(tabParam)) {
      this.tab.set(tabParam);
    }
    this.tick = setInterval(() => this.ahora.set(Date.now()), 1000);
    // Refresco ligero de la cola: Supabase Realtime no entrega eventos en el
    // proyecto actual, así que la cola también se consulta cada 12 s para
    // que una solicitud nueva aparezca y suene aunque no llegue el canal.
    this.pollCola = setInterval(() => this.refrescarCola(), 12_000);
    this.cargarSinStockLocal();
    this.cargarTiendas().finally(() => this.cargar());
    this.desuscribir = this.sb.suscribirTablas(
      'rt-mostrador-nuevo',
      ['parts_requests', 'vendor_quotes', 'request_clarifications', 'dispatch_batches'],
      () => this.cargar(),
    );
  }

  /** Refresco ligero de la cola (sólo la lista de solicitudes abiertas). */
  private refrescarCola(): void {
    if (!this.ciudadMostrador) return;
    this.api.solicitudesAbiertas(this.ciudadMostrador).subscribe({
      next: lista => {
        this.solicitudes.set(lista);
        this.detector.procesar(lista);
      },
    });
  }

  /** Tiendas approved: la del usuario logueado si existe; si no, la última elegida. */
  private async cargarTiendas(): Promise<void> {
    try {
      const lista = await this.sb.tiendasAprobadas();
      const storeAccess = this.route.snapshot.queryParamMap.get('storeAccess') === '1';
      if (rolSesion() === 'admin' && !storeAccess) {
        this.router.navigate(['/admin']);
        return;
      }
      if (storeAccess) {
        const storeId = this.route.snapshot.queryParamMap.get('store');
        const token = sessionStorage.getItem('toolbox-store-access-token');
        if (!storeId || !token) {
          window.alert('No hay una sesión válida para este comercio. Ingresá nuevamente desde Administración.');
          this.router.navigate(['/admin']);
          return;
        }
        try {
          const session = await firstValueFrom(this.api.validarSesionComercio(storeId, token));
          const tienda = lista.find(candidate => candidate.id === session.store_id && candidate.id === storeId);
          if (!tienda) throw new Error('La sesión no corresponde a un comercio aprobado.');
          this.tiendasDisponibles.set([tienda]);
          this.aplicarTienda(tienda);
          return;
        } catch (error) {
          sessionStorage.removeItem('toolbox-store-access-token');
          window.alert(`No se pudo validar la sesión del comercio: ${this.mensajeErrorInventario(error)}`);
          this.router.navigate(['/admin']);
          return;
        }
      }
      this.tiendasDisponibles.set(lista);
      if (!lista.length) {
        this.stockItems.set([]);
        this.stockError.set('No se encontró una tienda habilitada para administrar Mi Stock.');
        return;
      }
      const guardada = sessionStorage.getItem('toolbox-tienda-id');
      const usuario = usuarioSesion();
      const duenio = usuario?.id ?? (rolSesion() === 'repuestero' ? this.api.idRepuestero : null);
      const propia = duenio ? lista.find(t => t.owner_id === duenio) : undefined;
      const elegida = propia ?? lista.find(t => t.id === guardada) ?? lista[0];
      this.aplicarTienda(elegida);
    } catch (error) {
      this.stockError.set(this.mensajeErrorInventario(error));
    }
  }

  seleccionarTienda(seleccionada: TiendaHabilitada): void {
    if (!this.tiendasDisponibles().some(tienda => tienda.id === seleccionada.id)) {
      throw new Error('No se puede seleccionar un comercio que no está disponible.');
    }
    if (seleccionada.id === this.tienda()?.id) return;

    this.stockItems.set([]);
    this.stockFormularioAbierto.set(false);
    this.stockEditandoId.set(null);
    this.stockError.set(null);
    this.stockAviso.set(null);
    this.aplicarTienda(seleccionada);
    this.cerrarMenuAvatar();
    void this.cargar();
  }

  private aplicarTienda(t: TiendaHabilitada): void {
    this.tienda.set(t);
    sessionStorage.setItem('toolbox-tienda-id', t.id);
    if (t.inventory_enabled) {
      void this.cargarStock();
    } else {
      this.stockItems.set([]);
      if (this.tab() === 'stock') this.tab.set('cotizar');
    }

    // Inicializar canal de cámara remota
    const vId = t.owner_id || usuarioSesion()?.id || this.api.idRepuestero;
    this.camera.initialize(vId);
    this.camera.onPhotosUpdated(({ requestId, imageUrls }) => {
      console.log(`[RemoteCamera] Fotos recibidas para solicitud: ${requestId}`, imageUrls);
      
      // 1. Actualizar en la lista global de solicitudes (usamos la primera como principal para la miniatura de la lista)
      this.solicitudes.update(list => list.map(s => 
        s.id === requestId ? { ...s, item_photo_url: imageUrls[0] || null } : s
      ));

      // 2. Si es la solicitud que estamos viendo, actualizar los Signals de UI
      const actual = this.elegida();
      if (actual?.id === requestId) {
        console.log('[RemoteCamera] Solicitud coincide, actualizando lista de fotos.');
        this.fotoRemotaUrls.set(imageUrls);
        
        // Actualizar el objeto elegido para que el formulario vea el cambio (usamos la primera)
        this.elegida.set({ ...actual, item_photo_url: imageUrls[0] || null });
      } else {
        console.warn(`[RemoteCamera] Mismatch de solicitud. Recibida: ${requestId}, Elegida actual: ${actual?.id}`);
      }
    });

    // La cola se pide para la ciudad de la tienda; el backend aplica las olas
    // (Ola 1 en su ciudad → Ola 2 corredor) sin que el vendedor lo vea.
    this.ciudadMostrador = t.city;
    // Datos de transferencia ya guardados (si los hay) precargan el formulario.
    this.bankHolder = t.bank_holder ?? '';
    this.bankAlias = t.bank_alias ?? '';
    this.bankCbu = t.bank_cbu ?? '';
  }

  private mensajeErrorInventario(error: unknown): string {
    const err = error as { code?: string; message?: string; status?: number; error?: { detail?: string } };
    if (err?.status === 403) return err.error?.detail ?? 'Administración todavía no habilitó Mi Stock para esta tienda.';
    if (err?.status === 409) return err.error?.detail ?? 'Falta aplicar una migración de Mi Stock en Supabase.';
    if (err?.code === 'PGRST205' || err?.code === '42P01') {
      return 'Mi Stock todavía no está habilitado en la base de datos. Aplicá la migración supabase/13_mi_stock.sql.';
    }
    if (err?.error?.detail) return err.error.detail;
    return `No se pudo completar la operación de Mi Stock: ${err?.message ?? 'error desconocido'}`;
  }

  private informarErrorInventario(error: unknown): void {
    this.stockError.set(this.mensajeErrorInventario(error));
  }

  private async cargarStock(): Promise<void> {
    const tienda = this.tienda();
    if (!tienda || !tienda.inventory_enabled) {
      this.stockItems.set([]);
      return;
    }
    this.stockCargando.set(true);
    this.stockError.set(null);
    try {
      this.stockItems.set(await this.inventario.listar(tienda.id));
    } catch (error) {
      this.informarErrorInventario(error);
    } finally {
      this.stockCargando.set(false);
    }
  }

  async alternarAutoGuardarStock(): Promise<void> {
    const tienda = this.tienda();
    if (!tienda) {
      this.stockError.set('No hay una tienda seleccionada para guardar esta preferencia.');
      return;
    }
    const enabled = !this.autoGuardarStock();
    this.stockError.set(null);
    try {
      await this.inventario.actualizarAutoGuardado(tienda.id, enabled);
      this.tienda.set({ ...tienda, inventory_auto_save: enabled });
      this.stockAviso.set(enabled ? 'El guardado automático quedó activado.' : 'El guardado automático quedó desactivado.');
    } catch (error) {
      this.informarErrorInventario(error);
    }
  }

  abrirFormularioStock(): void {
    this.stockForm = {
      part_name: '',
      brand: '',
      part_number: '',
      vehicle: '',
      price: 0,
      quantity: 1,
      source: 'basic',
    };
    this.stockEditandoId.set(null);
    this.stockFormularioAbierto.set(true);
    this.stockError.set(null);
  }

  cerrarFormularioStock(): void {
    this.stockFormularioAbierto.set(false);
    this.stockEditandoId.set(null);
  }

  editarArticuloStock(item: ArticuloInventario): void {
    this.stockForm = {
      part_name: item.part_name,
      brand: item.brand ?? '',
      part_number: item.part_number ?? '',
      vehicle: item.vehicle ?? '',
      price: item.price,
      quantity: item.quantity,
      photo_url: item.photo_url,
      source: item.source,
    };
    this.stockEditandoId.set(item.id);
    this.stockFormularioAbierto.set(true);
    this.stockError.set(null);
  }

  async guardarArticuloStock(): Promise<void> {
    const tienda = this.tienda();
    const partName = this.stockForm.part_name.trim();
    const price = Number(this.stockForm.price);
    const quantity = Number(this.stockForm.quantity);
    if (!tienda || !partName || !Number.isFinite(price) || price < 0 ||
        !Number.isInteger(quantity) || quantity < 0) {
      this.stockError.set('Completá el nombre, un precio válido y una cantidad entera igual o mayor a cero.');
      return;
    }
    const input: ArticuloInventarioInput = {
      ...this.stockForm,
      part_name: partName,
      brand: this.stockForm.brand?.trim() || null,
      part_number: this.stockForm.part_number?.trim() || null,
      vehicle: this.stockForm.vehicle?.trim() || null,
      price,
      quantity,
    };
    this.stockGuardando.set(true);
    this.stockError.set(null);
    try {
      const saved = await this.inventario.guardar(tienda.id, input, this.stockEditandoId() ?? undefined);
      this.stockItems.update(items => {
        const index = items.findIndex(item => item.id === saved.id);
        if (index < 0) return [saved, ...items];
        return items.map(item => item.id === saved.id ? saved : item);
      });
      this.stockAviso.set(this.stockEditandoId() ? 'Repuesto actualizado.' : 'Repuesto agregado a Mi Stock.');
      this.cerrarFormularioStock();
    } catch (error) {
      this.informarErrorInventario(error);
    } finally {
      this.stockGuardando.set(false);
    }
  }

  async alternarEstadoStock(item: ArticuloInventario): Promise<void> {
    const tienda = this.tienda();
    if (!tienda) return;
    this.stockError.set(null);
    try {
      const updated = await this.inventario.actualizarEstado(tienda.id, item.id, !item.is_active);
      this.stockItems.update(items => items.map(current => current.id === updated.id ? updated : current));
      this.stockAviso.set(updated.is_active ? 'Repuesto activado.' : 'Repuesto pausado.');
    } catch (error) {
      this.informarErrorInventario(error);
    }
  }

  async eliminarArticuloStock(item: ArticuloInventario): Promise<void> {
    const tienda = this.tienda();
    if (!tienda || !window.confirm(`¿Eliminar "${item.part_name}" de Mi Stock? Esta acción no se puede deshacer.`)) return;
    this.stockError.set(null);
    try {
      await this.inventario.borrar(tienda.id, item.id);
      this.stockItems.update(items => items.filter(current => current.id !== item.id));
      this.stockAviso.set('Repuesto eliminado de Mi Stock.');
    } catch (error) {
      this.informarErrorInventario(error);
    }
  }

  descargarStockCsv(): void {
    const columns = ['part_name', 'brand', 'part_number', 'vehicle', 'price', 'quantity', 'photo_url', 'source'];
    const escape = (value: string | number | null): string => {
      const text = value == null ? '' : String(value);
      return `"${text.replace(/"/g, '""')}"`;
    };
    const content = [
      columns.join(','),
      ...this.stockItems().map(item => [
        item.part_name, item.brand, item.part_number, item.vehicle,
        item.price, item.quantity, item.photo_url, item.source,
      ].map(escape).join(',')),
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'mi-stock.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async importarStockCsv(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.stockError.set(null);
    try {
      const rows = this.parseCsv(await file.text());
      const headers = rows.shift()?.map(header => header.replace(/^\uFEFF/, '').trim().toLowerCase()) ?? [];
      const nameIndex = headers.indexOf('part_name');
      if (nameIndex < 0) throw new Error('El CSV debe incluir la columna part_name.');
      const items: ArticuloInventarioInput[] = rows
        .filter(row => row.some(value => value.trim()))
        .map(row => {
          const value = (column: string) => row[headers.indexOf(column)]?.trim() ?? '';
          const parseNumber = (raw: string): number => {
                const lastComma = raw.lastIndexOf(',');
                const lastDot = raw.lastIndexOf('.');
                const normalized = lastComma > lastDot
                  ? raw.replace(/\./g, '').replace(',', '.')
                  : lastComma >= 0
                    ? raw.replace(/,/g, '')
                    : raw;
            return Number(normalized);
          };
          const price = parseNumber(value('price') || '0');
          const quantity = parseNumber(value('quantity') || '0');
          const partName = row[nameIndex]?.trim() ?? '';
          if (!partName || !Number.isFinite(price) || price < 0 ||
              !Number.isInteger(quantity) || quantity < 0) {
            throw new Error(`Fila inválida para el repuesto "${partName || 'sin nombre'}". Revisá nombre, precio y cantidad.`);
          }
          return {
            part_name: partName,
            brand: value('brand') || null,
            part_number: value('part_number') || null,
            vehicle: value('vehicle') || null,
            price,
            quantity,
            photo_url: value('photo_url') || null,
            source: value('source') === 'shared' ? 'shared' : 'basic',
          };
        });
      if (!items.length) throw new Error('El CSV no contiene repuestos para importar.');
      const tienda = this.tienda();
      if (!tienda) throw new Error('No hay una tienda seleccionada para importar el inventario.');
      const imported = await this.inventario.importar(tienda.id, items);
      this.stockItems.update(current => [...imported, ...current]);
      this.stockAviso.set(`Se importaron ${imported.length} repuestos.`);
    } catch (error) {
      if (error instanceof Error && !('error' in error) && !('status' in error) && !error.message.startsWith('STOCK_')) {
        this.stockError.set(error.message);
      } else {
        this.informarErrorInventario(error);
      }
    } finally {
      input.value = '';
    }
  }

  private parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (quoted) {
        if (char === '"' && text[i + 1] === '"') {
          field += '"';
          i++;
        } else if (char === '"') {
          quoted = false;
        } else {
          field += char;
        }
      } else if (char === '"' && field.length === 0) {
        quoted = true;
      } else if (char === ',') {
        row.push(field);
        field = '';
      } else if (char === '\n' || char === '\r') {
        if (char === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += char;
      }
    }
    if (quoted) throw new Error('El CSV tiene un campo entre comillas sin cerrar.');
    if (field || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  }

  ngOnDestroy(): void {
    if (this.tick) clearInterval(this.tick);
    if (this.pollCola) clearInterval(this.pollCola);
    if (this.avanceTimer) clearTimeout(this.avanceTimer);
    this.pararCronometroEnvio();
    this.desuscribir?.();
    this.camera.disconnect();
    // Al salir del mostrador se corta la insistencia: el pedido sigue en la cola.
    this.sonido.detenerAlerta('new-quote-request');
  }

  volver(): void {
    // El repuestero NO vuelve al home público (ese es el buscador del comprador):
    // desde el panel, "inicio" es SIEMPRE el resumen de SU tienda, haya rol o no
    // en la sesión (sin toolbox-rol quedaba en '/' y lo sacaba del panel).
    this.router.navigate(['/inicio-vendedor']);
  }

  abrirMenuAvatar(): void {
    this.confirmarSalida.set(false);
    this.menuAvatarAbierto.set(true);
  }

  /** "Cerrar sesión" del sidebar: abre el menú ya en el paso de confirmación
   *  (mismo diálogo que el menú del avatar; la salida real limpia la sesión
   *  y lleva al home público, nunca a /inicio-vendedor). */
  abrirSalidaDirecta(): void {
    this.menuAvatarAbierto.set(true);
    this.confirmarSalida.set(true);
  }

  cerrarMenuAvatar(): void {
    this.confirmarSalida.set(false);
    this.menuAvatarAbierto.set(false);
  }

  cerrarSesion(): void {
    this.cerrarMenuAvatar();
    setRolSesion(null);
    sessionStorage.removeItem('toolbox-usuario');
    sessionStorage.removeItem('toolbox-tienda-id');
    sessionStorage.removeItem('toolbox-store-access-token');
    this.sb.cerrarSesion().catch(() => {});
    this.router.navigate(['/']);
  }

  /** Guarda titular / alias / CBU en public.stores (PUT /stores/{id}/bank-data). */
  guardarDatosTransferencia(): void {
    const t = this.tienda();
    this.bankMsg.set(null);
    if (!t) {
      this.bankExito.set(false);
      this.bankMsg.set('No hay una tienda cargada en este panel.');
      return;
    }
    const cbu = this.bankCbu.replace(/[\s-]/g, '');
    if (cbu && !/^\d{22}$/.test(cbu)) {
      this.bankExito.set(false);
      this.bankMsg.set('El CBU debe tener exactamente 22 dígitos.');
      return;
    }
    if (!this.bankHolder.trim() && !this.bankAlias.trim() && !cbu) {
      this.bankExito.set(false);
      this.bankMsg.set('Cargá al menos el titular o la cuenta (alias / CBU).');
      this.sonido.reproducir('validation-error');
      return;
    }

    this.bankGuardando.set(true);
    this.api.guardarDatosTransferencia(t.id, {
      holder: this.bankHolder.trim(),
      alias: this.bankAlias.trim(),
      cbu,
    }).subscribe({
      next: data => {
        this.tienda.update(cur => (cur ? {
          ...cur,
          bank_holder: data.bank_holder,
          bank_alias: data.bank_alias,
          bank_cbu: data.bank_cbu,
          bank_updated_at: data.bank_updated_at,
        } : cur));
        this.bankHolder = data.bank_holder ?? '';
        this.bankAlias = data.bank_alias ?? '';
        this.bankCbu = data.bank_cbu ?? '';
        this.bankGuardando.set(false);
        this.bankExito.set(true);
        this.bankMsg.set('Guardado. El administrador ya puede ver tus datos en Facturación.');
        this.sonido.reproducir('action-success');
      },
      error: err => {
        this.bankGuardando.set(false);
        this.bankExito.set(false);
        this.sonido.reproducir('validation-error');
        const detalle = err?.error?.detail;
        this.bankMsg.set(
          typeof detalle === 'string' && detalle.trim()
            ? detalle
            : 'No pude guardar: revisá que el backend esté en :10000 y que hayas corrido la migración 12 en Supabase.',
        );
      },
    });
  }

  async copiarDatosTransferencia(): Promise<void> {
    const t = this.tienda();
    if (!t) return;
    const texto = `Titular: ${t.bank_holder || '—'}\nAlias: ${t.bank_alias || '—'}\nCBU: ${t.bank_cbu || '—'}\nTienda: ${t.name}`;
    try {
      await navigator.clipboard.writeText(texto);
      this.bankCopiado.set(true);
      setTimeout(() => this.bankCopiado.set(false), 2000);
    } catch {
      this.bankExito.set(false);
      this.bankMsg.set('No pude acceder al portapapeles. Seleccioná los datos y copialos a mano.');
    }
  }

  cargar(): void {
    this.cargando.set(true);
    this.api.solicitudesAbiertas(this.ciudadMostrador || undefined).subscribe({
      next: lista => {
        this.solicitudes.set(lista);
        this.detector.procesar(lista);
        this.cargando.set(false);
        this.sinSesion.set(false);
        // Recordar títulos de piezas: una solicitud sale de la cola al cerrarse
        // y las cotizaciones viejas necesitan el nombre para mostrarlo.
        const titulos: Record<string, string> = {};
        for (const s of lista) {
          const nombre = s.items[0]?.part_name?.trim();
          if (nombre) titulos[s.id] = nombre;
        }
        guardarTitulosPiezas(titulos);
        // En escritorio (≥1024px) la cola y el detalle van lado a lado: al
        // ARRANCAR se preselecciona la primera pendiente (las ya cotizadas
        // no cuentan). Espera a que lleguen también las cotizaciones, para no
        // abrir una que ya esté cotizada y que el panel la cierre al tiro.
        this.preseleccionarInicial();
      },
      error: (err) => {
        this.cargando.set(false);
        if (err?.status === 401) {
          // Producción (EXIGIR_JWT=true) sin login real: no es "backend caído"
          // ni "cola vacía" — hace falta la cuenta del repuestero.
          this.sinSesion.set(true);
          this.mensaje.set('⚠ Sesión requerida: iniciá sesión con tu cuenta de repuestero para ver las solicitudes.');
          this.exito.set(false);
          return;
        }
        this.sinSesion.set(false);
        // En local el backend corre en :10000; en producción el host es otro,
        // así que el aviso no puede nombrar el puerto local.
        const enLocal = ['localhost', '127.0.0.1', '0.0.0.0'].includes(window.location.hostname);
        this.mensaje.set(enLocal ? '⚠ Backend no disponible en :10000.' : '⚠ No pude conectar con el servidor. Probá de nuevo en unos segundos.');
        this.exito.set(false);
      },
    });
    // El backend busca las cotizaciones por vendor_id (uuid de `stores.owner_id`).
    // Sin ese dato (local sin dueño cargado) no se pide nada: evitaría un 500
    // ruidoso en consola y el panel sigue operando con la cola real.
    const vendorUuid = this.vendorId();
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vendorUuid)) {
      this.api.misCotizaciones(vendorUuid).subscribe({
        next: list => {
          this.misCotizaciones.set(list);
          this.detectarVentaCerrada(list);
          this.marcarCotizadas(list.map(c => c.parts_request_id));
          this.cotizacionesListas = true;
          this.preseleccionarInicial();
          this.cargarSeguimiento(list);
        },
        error: () => {
          this.cotizacionesListas = true;
          this.preseleccionarInicial();
        },
      });
    } else {
      this.misCotizaciones.set([]);
      this.cotizacionesListas = true;
      this.preseleccionarInicial();
    }
    this.api.proximoCorte(this.ciudadMostrador || this.ciudadTienda() || 'Trelew').subscribe({
      next: c => this.corte.set(c),
      error: () => {},
    });
    this.api.tandas(this.ciudadMostrador || undefined).subscribe({
      next: list => this.tandas.set(list),
      error: () => {},
    });
    this.api.liquidacionesAdmin().subscribe({
      next: list => this.liquidaciones.set(list),
      error: () => {},
    });
    const abierta = this.elegida();
    if (abierta) this.refrescarAclaraciones(abierta.id);
  }

  /** Pausar cotizaciones corta la insistencia del aviso de solicitud nueva. */
  alternarOnline(): void {
    const nuevo = !this.online();
    this.online.set(nuevo);
    if (!nuevo) this.sonido.detenerAlerta('new-quote-request');
  }

  /** El comprador aceptó una cotización: hay que preparar el pedido. */
  private detectarVentaCerrada(list: CotizacionBackend[]): void {
    const primeraVez = this.estadosCotizacion === null;
    const previos = this.estadosCotizacion ?? new Map<string, string>();
    const vendida = list.some(c => c.status === 'ACCEPTED' && previos.get(c.id) !== 'ACCEPTED');
    this.estadosCotizacion = new Map(list.map(c => [c.id, c.status]));
    if (!primeraVez && vendida) this.sonido.reproducir('order-sold');
  }

  /** Aclaraciones de la solicitud abierta: avisa cuando entra una pregunta nueva. */
  private refrescarAclaraciones(requestId: string): void {
    this.api.aclaraciones(requestId).subscribe({
      next: list => {
        const primeraVez = this.aclaracionesConocidas === null;
        const conocidas = this.aclaracionesConocidas ?? new Set<string>();
        const nuevaDelComprador = list.some(a => !conocidas.has(a.id) && a.sender_role === 'buyer');
        list.forEach(a => conocidas.add(a.id));
        this.aclaracionesConocidas = conocidas;
        if (this.elegida()?.id === requestId) this.aclaraciones.set(list);
        if (!primeraVez && nuevaDelComprador) this.sonido.reproducir('chat-message');
      },
      error: () => {
        if (this.elegida()?.id === requestId) this.aclaraciones.set([]);
      },
    });
  }

  /** Suma las cotizaciones del local a "ya cotizadas": esas solicitudes
   *  salen de la cola. Si la que estaba abierta en el detalle ya fue
   *  cotizada, se pasa a la siguiente pendiente (o se cierra) — salvo que
   *  la acabemos de enviar, donde se mantiene la confirmación verde. */
  private marcarCotizadas(ids: string[]): void {
    if (!ids.length) return;
    const prev = this.cotizadas();
    const nuevo = new Set(prev);
    let cambio = false;
    for (const id of ids) {
      if (id && !nuevo.has(id)) { nuevo.add(id); cambio = true; }
    }
    if (cambio) this.cotizadas.set(nuevo);
    if (!cambio || this.tab() !== 'cotizar' || this.recienEnviada()) return;
    const abierta = this.elegida();
    if (!abierta || !nuevo.has(abierta.id)) return;
    // Ya cotizada: se vuelve a la lista, nunca se abre otra sola.
    this.cerrarDetalle();
  }

  /** 401 (producción con EXIGIR_JWT): la sesión demo local no lleva JWT.
   *  Se limpia el rol demo y se va al home, donde está el login de cuenta real. */
  irALogin(): void {
    setRolSesion(null);
    this.router.navigate(['/']);
  }

  elegir(s: SolicitudBackend): void {
    this.elegida.set(s);
    this.pasoCotiza.set(1); // cada solicitud arranca el flujo en el paso 1
    this.vehiculo.set(null);
    if (s.vehicle_id) {
      this.api.vehiculoParaCotizar(s.vehicle_id).subscribe({
        next: v => { if (this.elegida()?.id === s.id) this.vehiculo.set(v); },
        error: () => this.vehiculo.set(null),
      });
    }
    this.monto = null;
    this.notas = '';
    this.bulto = 'standard';
    this.stockConfirmado.set(false);
    this.limpiarFotos();
    this.mensaje.set(null);
    this.sonido.detenerAlerta('new-quote-request');
    this.aclaracionesConocidas = null;
    this.refrescarAclaraciones(s.id);
    // En pantallas chicas el detalle reemplaza a la cola: arrancamos arriba.
    if (window.innerWidth < 1024) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** El botón verde de "enviada" lleva a la LISTA de pendientes: cierra el
   *  detalle y deja la cola a la vista (nunca salta solo a la siguiente). */
  irAPendientes(): void {
    if (!this.recienEnviada()) return;
    this.cerrarDetalle();
  }

  /** Preselección inicial (solo escritorio, solo una vez): muestra la primera
   *  solicitud pendiente en el detalle al abrir el panel. Se espera a tener
   *  la cola Y las cotizaciones del local para no abrir algo ya cotizado. */
  private preseleccionarInicial(): void {
    if (this.preseleccionInicialHecha || !this.cotizacionesListas || this.elegida()) return;
    if (window.innerWidth < 1024) return;
    const pendientes = this.solicitudesFiltradas();
    if (!pendientes.length) return;
    this.preseleccionInicialHecha = true;
    this.elegir(pendientes[0]);
  }

  /** A los 2 s de enviada la cotización, vuelve SOLO a la lista de
   *  pendientes —nunca abre la siguiente solicitud por cotizar—, en el
   *  celular y en el escritorio. No pregunta: si el vendedor toca algo
   *  antes (elegir otra solicitud, cambiar de pestaña) el regreso se
   *  cancela solo (cada una de esas acciones deja recienEnviada en false). */
  private programarAvanceAutomatico(requestId: string): void {
    if (this.avanceTimer) clearTimeout(this.avanceTimer);
    this.avanceTimer = setTimeout(() => {
      this.avanceTimer = undefined;
      if (!this.recienEnviada() || this.tab() !== 'cotizar') return;
      if (this.elegida()?.id !== requestId) return;
      this.cerrarDetalle();
    }, 2000);
  }

  /** Menú / bottom sheet del avatar en móvil y confirmación de cierre de sesión. */
  menuAvatarAbierto = signal(false);
  confirmarSalida = signal(false);
  filtroHistorial = signal<'todas' | 'concretadas' | 'no_concretadas'>('todas');
  cotizacionesNoConcretadas = computed(() => this.misCotizaciones().filter(c => c.status !== 'ACCEPTED'));
  historialFiltrado = computed(() => {
    const f = this.filtroHistorial();
    if (f === 'concretadas') return this.cotizacionesAceptadas();
    if (f === 'no_concretadas') return this.cotizacionesNoConcretadas();
    return this.misCotizaciones();
  });

  /** Sub-pestaña móvil "Nuevas": cierra el detalle, muestra la cola y resetea scroll. */
  irANuevas(): void {
    this.cerrarDetalle();
    this.subTabCotiza.set('nuevas');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** Sub-pestaña móvil "En espera": cierra el detalle (si estaba abierto)
   *  y muestra las cotizaciones ya enviadas con scroll arriba. */
  irAEspera(): void {
    this.cerrarDetalle();
    this.subTabCotiza.set('espera');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** Cierra el detalle y vuelve a la cola de solicitudes (vista móvil/tablet). */
  cerrarDetalle(): void {
    this.elegida.set(null);
    this.pasoCotiza.set(1);
    this.vehiculo.set(null);
    this.monto = null;
    this.notas = '';
    this.bulto = 'standard';
    this.stockConfirmado.set(false);
    this.limpiarFotos();
    this.mensaje.set(null);
    this.mostrarPregunta.set(false);
    this.aclaraciones.set([]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ── Rediseño "Peticiones en Espera": cola, respuesta binaria y atajos ──

  /** «✓ Tengo en stock»: confirma disponibilidad y enfoca el precio.
   *  Efecto Typeform: la pregunta sale hacia arriba (200 ms) y recién
   *  entonces aparece la siguiente vista, que entra desplazándose. */
  confirmarTengo(): void {
    if (this.saliendoStock() || this.stockConfirmado()) return;
    const idSolicitud = this.elegida()?.id;
    this.saliendoStock.set(true);
    window.setTimeout(() => {
      this.saliendoStock.set(false);
      // Si en estos 200 ms cambió la solicitud, no se confirma nada.
      if (this.elegida()?.id !== idSolicitud) return;
      this.stockConfirmado.set(true);
      this.recienEnviada.set(false);
      // Enfoca el precio cuando la animación de entrada ya asentó.
      window.setTimeout(() => document.getElementById('input-precio-cotiza')?.focus(), 320);
    }, 200);
  }

  /** «✕ No tengo» (Esc): registra la pieza como stock perdido y pasa a la
   *  siguiente solicitud de la cola. La solicitud sigue viva en el backend;
   *  solo sale de esta vista para no volver a interrumpir al vendedor. */
  marcarSinStock(): void {
    const s = this.elegida();
    if (!s) return;
    const registro = {
      parte: this.tituloSolicitud(s),
      vehiculo: this.lineaVehiculo() ?? 'Vehículo no indicado',
    };
    this.sinStock.update(m => ({ ...m, [s.id]: registro }));
    try {
      localStorage.setItem(PanelRepuesteroComponent.CLAVE_SIN_STOCK, JSON.stringify(this.sinStock()));
    } catch { /* sin storage: el contador sigue en memoria */ }
    this.cotizadas.update(set => new Set(set).add(s.id));

    const restantes = this.solicitudesFiltradas().filter(x => x.id !== s.id);
    if (window.innerWidth >= 1024 && restantes.length) {
      this.elegir(restantes[0]);
    } else {
      this.cerrarDetalle();
    }
    this.mensaje.set('Registrado como «No tengo» · queda en Demanda insatisfecha.');
    this.exito.set(true);
  }

  /** Lee los «No tengo» guardados en este navegador. */
  private cargarSinStockLocal(): void {
    try {
      const crudo = localStorage.getItem(PanelRepuesteroComponent.CLAVE_SIN_STOCK);
      if (crudo) this.sinStock.set(JSON.parse(crudo));
    } catch { /* datos ilegibles: se arranca vacío */ }
  }

  /** Navega la cola con ↑ / ↓ (cicla sobre las filtradas). */
  navegarCola(delta: 1 | -1): void {
    if (this.tab() !== 'cotizar') return;
    const lista = this.solicitudesFiltradas();
    if (!lista.length) return;
    const actual = this.elegida();
    const idx = actual ? lista.findIndex(s => s.id === actual.id) : -1;
    const siguiente = lista[(idx + delta + lista.length) % lista.length];
    if (siguiente) this.elegir(siguiente);
  }

  /** Atajos de teclado del mostrador: ↑ ↓ navegar · Enter enviar · Esc «No tengo». */
  @HostListener('document:keydown', ['$event'])
  onTeclasMostrador(ev: KeyboardEvent): void {
    if (this.tab() !== 'cotizar') return;
    const objetivo = ev.target as HTMLElement | null;
    const tag = objetivo?.tagName ?? '';
    const enCampo = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    const enConsulta = tag === 'INPUT' && !!(objetivo as HTMLInputElement)?.placeholder?.includes('¿');

    if (ev.key === 'Escape') {
        // Primero el lightbox de la foto; después la X del modal de error;
        // acá solo el «No tengo».
        if (this.visorFotos()) { this.visorFotos.set(null); ev.preventDefault(); return; }
      if (this.mostrarModalError()) return;
      if (!this.elegida() || this.enviando()) return;
      ev.preventDefault();
      this.marcarSinStock();
      return;
    }

    if (ev.key === 'Enter') {
      if (this.mostrarModalError() || this.enviando() || this.recienEnviada()) return;
      if (enConsulta || tag === 'BUTTON' || tag === 'A' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (!this.elegida() || !this.stockConfirmado() || !this.monto || this.monto <= 0 || this.fotoArchivos().length === 0) return;
      ev.preventDefault();
      this.cotizar();
      return;
    }

    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      // En campos de texto/flechas numéricas el cursor manda; fuera de ahí, la cola.
      if (enCampo) return;
      ev.preventDefault();
      this.navegarCola(ev.key === 'ArrowDown' ? 1 : -1);
    }
  }

  tieneFoto(s: SolicitudBackend): boolean {
    return s.items.some(it => !!it.sample_photo_url);
  }

  /** Foto REAL adjuntada por el comprador (null si no hay: nunca imagen genérica). */
  fotoReal(s: SolicitudBackend): string | null {
    return s.items.find(it => it.sample_photo_url)?.sample_photo_url ?? null;
  }

  fotoCliente(): string | null {
    const e = this.elegida();
    return e ? this.fotoReal(e) : null;
  }

  /** Solo fotos de muestra reales, sin relleno de imágenes genéricas. */
  fotosMuestra(s: SolicitudBackend): string[] {
    const urls: string[] = [];
    s.items.forEach(it => {
      if (it.sample_photo_url) {
        it.sample_photo_url.split(',').forEach(u => {
          const trimmed = u.trim();
          if (trimmed) urls.push(trimmed);
        });
      }
    });
    return urls.slice(0, 4);
  }

  /** Marca curada para mostrar: typos corregidos ("boch" → Bosch) + title case. */
  marcaVisible(marca?: string | null): string {
    const bruto = (marca ?? '').trim();
    if (!bruto) return 'Repuesto';
    const conocida = MARCAS_CURADAS[bruto.toLowerCase().replace(/\s+/g, ' ')];
    if (conocida) return conocida;
    return bruto
      .split(/(\s+|[-/])/g)
      .map(p => (!/[\p{L}]/u.test(p) || /^\d/.test(p) ? p : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()))
      .join('');
  }

  /** Nombre de la pieza que se cotizó (backend → cola → caché local → marca). */
  piezaCotizacion(c: CotizacionBackend): string {
    const enCola = this.solicitudes().find(s => s.id === c.parts_request_id)?.items[0]?.part_name?.trim();
    return c.part_name?.trim() || enCola || tituloCacheado(c.parts_request_id) || this.marcaVisible(c.part_brand);
  }

  /** Muestra la línea de marca solo si el título ya es la pieza (evita repetir). */
  mostrarMarca(c: CotizacionBackend): boolean {
    const pieza = c.part_name?.trim()
      || this.solicitudes().find(s => s.id === c.parts_request_id)?.items[0]?.part_name?.trim()
      || tituloCacheado(c.parts_request_id);
    return !!pieza && !!c.part_brand?.trim() && this.marcaVisible(c.part_brand) !== pieza;
  }

  /** Estado corto de la cotización para su tarjeta: el porqué (p. ej. "se
   *  prepara cuando se acredite el pago") se explica una sola vez en el
   *  subtítulo de la sección. */
  estadoCotizacion(c: CotizacionBackend): { texto: string; clase: string } {
    if (c.status !== 'ACCEPTED') return { texto: 'Esperando pago', clase: 'bg-amber-400/15 text-amber-300' };
    if (c.prep_confirmed_at) return { texto: 'Listo para retirar', clase: 'bg-emerald-400/15 text-emerald-300' };
    return { texto: 'Pago confirmado', clase: 'bg-emerald-400/10 text-emerald-200' };
  }

  /** Bultos confirmados que salen en la próxima tanda (vínculo preparación → retiro). */
  listosParaTanda = computed(() =>
    this.cotizacionesAceptadas().filter(c => !!c.prep_confirmed_at && !c.stock_issue_reported_at).length);

  /** Contador de "Retirados" (sidebar y dock): bultos listos sobre pedidos
   *  aceptados — "1/8" — y, si todavía no hay ninguno listo, solo la cantidad
   *  de pedidos aceptados. El dato vive acá, no en el header. */
  contadorRetirados = computed(() => {
    const listos = this.listosParaTanda();
    const aceptadas = this.cotizacionesAceptadas().length;
    return listos > 0 ? `${listos}/${aceptadas}` : `${aceptadas}`;
  });

  /** Dock compartido: "Horarios de retiro" no está en el menú, ahí no se marca nada. */
  tabDock = computed(() => {
    const t = this.tab();
    return t === 'retiros' ? null : t;
  });

  /** Badge de Retiros del dock: vacío cuando no hay pedidos aceptados. */
  retirosDock = computed(() => (this.cotizacionesAceptadas().length ? this.contadorRetirados() : ''));

  tituloRetirosDock = computed(() => {
    const listos = this.listosParaTanda();
    const aceptadas = this.cotizacionesAceptadas().length;
    return listos > 0
      ? `${listos} bultos listos de ${aceptadas} pedidos aceptados`
      : `${aceptadas} pedidos aceptados`;
  });

  restanteSegundos(s: SolicitudBackend): number {
    // Ventana visible de 60 min desde creación (o 25 min en urgencias); mínimo 18:00 si es demo antigua
    const createdMs = new Date(s.created_at).getTime();
    const ventanaMs = (s.urgency_level === 'URGENT' ? 25 : 60) * 60_000;
    const diffSec = Math.floor((createdMs + ventanaMs - this.ahora()) / 1000);
    if (diffSec > 0) return diffSec;
    // Fallback cíclico de 45 min para solicitudes demo previas para que el reloj siga vivo
    const elapsed = Math.floor((this.ahora() - createdMs) / 1000) % 2700;
    return Math.max(60, 2700 - elapsed);
  }

  formatearMmSs(sec: number): string {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  validarRetiroTanda(tandaId: string, codigo: string): void {
    if (!codigo.trim()) return;
    this.tandasValidadas.update(m => ({ ...m, [tandaId]: true }));
  }

  tituloSolicitud(s: SolicitudBackend): string {
    if (!s.items.length) return 'Solicitud de repuesto';
    const first = s.items[0];
    return s.items.length > 1 ? `${first.part_name} (+${s.items.length - 1})` : `${first.part_name} × ${first.quantity}`;
  }

  /** Detalle técnico para el vendedor (spec, lado, OEM): sin origen de la consulta. */
  detalleSolicitud(s: SolicitudBackend): string {
    const it = s.items[0];
    if (!it) return 'Repuesto a cotizar';
    return [it.variant_spec, it.position_side, it.part_number ? `OEM ${it.part_number}` : '']
      .filter(Boolean)
      .join(' · ') || 'Repuesto a cotizar';
  }

  /** Código OEM de la solicitud (si tiene): es lo que el repuestero pega en
   *  su sistema de stock, por eso tiene botón propio de copiar. */
  oemDe(s: SolicitudBackend): string | null {
    return s.items[0]?.part_number?.trim() || null;
  }

  /** Segunda línea de la tarjeta de la cola: datos técnicos SIN el código
   *  OEM, que vive abajo en una sola línea para no duplicarse. */
  tecnicoTarjeta(s: SolicitudBackend): string {
    const it = s.items[0];
    if (!it) return '';
    return [it.variant_spec, it.position_side].filter(Boolean).join(' · ');
  }

  /** Copia el código OEM al portapapeles sin abrir el detalle de la solicitud. */
  copiarOem(s: SolicitudBackend, ev: Event): void {
    ev.stopPropagation();
    const cod = this.oemDe(s);
    if (!cod) return;
    navigator.clipboard?.writeText(cod).then(() => {
      this.oemCopiado.set(s.id);
      setTimeout(() => {
        if (this.oemCopiado() === s.id) this.oemCopiado.set(null);
      }, 1800);
    }).catch(() => {
      this.mensaje.set(`⚠ No pude copiar el código. Copialo a mano: ${cod}`);
      this.exito.set(false);
    });
  }

  /** "Para qué auto": marca, modelo y año. Es lo primero que necesita ver el
   *  repuestero para saber si le queda el repuesto. Sin patente ni VIN. */
  lineaVehiculo(): string | null {
    const v = this.vehiculo();
    if (!v) return null;
    const base = [v.brand, v.model].filter(Boolean).join(' ').trim();
    const anio = v.year ? String(v.year) : '';
    const linea = [base, anio].filter(Boolean).join(' · ');
    return linea || null;
  }

  elegirFoto(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    this.agregarFotosArchivos(Array.from(input.files));
    input.value = ''; // permitir re-selección
  }

  /** Agrega archivos (desde el input, arrastrar o pegar). */
  agregarFotosArchivos(files: File[]): void {
    if (!files.length) return;
    this.recienEnviada.set(false);
    this.fotoArchivos.update(prev => [...prev, ...files]);
    for (const file of files) {
      const reader = new FileReader();
      reader.onload = () => this.fotoPreviews.update(prev => [...prev, reader.result as string]);
      reader.readAsDataURL(file);
    }
  }

  onFotoDragOver(event: DragEvent): void {
    event.preventDefault();
    this.fotoZonaArrastrando.set(true);
  }

  onFotoDragLeave(): void {
    this.fotoZonaArrastrando.set(false);
  }

  onFotoDrop(event: DragEvent): void {
    event.preventDefault();
    this.fotoZonaArrastrando.set(false);
    const files = Array.from(event.dataTransfer?.files ?? []).filter(f => f.type.startsWith('image/'));
    this.agregarFotosArchivos(files);
  }

  /** Pegar una imagen también la agrega si la zona de fotos está en pantalla. */
  @HostListener('window:paste', ['$event'])
  onFotoPaste(event: ClipboardEvent): void {
    if (!this.fotoZona) return;
    const files = Array.from(event.clipboardData?.files ?? []).filter(f => f.type.startsWith('image/'));
    if (files.length) this.agregarFotosArchivos(files);
  }

  quitarFoto(index: number): void {
    this.fotoArchivos.update(prev => prev.filter((_, i) => i !== index));
    this.fotoPreviews.update(prev => prev.filter((_, i) => i !== index));
    this.recienEnviada.set(false);
  }

  limpiarFotos(): void {
    this.fotoArchivos.set([]);
    this.fotoPreviews.set([]);
    this.recienEnviada.set(false);
  }

  /** Etiqueta corta de la disponibilidad: siempre en mostrador (única modalidad). */
  etiquetaStock(): string {
    return 'En mostrador (Hoy)';
  }

  /** ¿Se puede avanzar desde el paso actual? */
  pasoListo(): boolean {
    if (this.pasoCotiza() === 1) return !!this.monto && this.monto > 0;
    return this.fotoArchivos().length > 0 || this.fotoRemotaUrls().length > 0;
  }

  siguientePaso(): void {
    if (!this.pasoListo() || this.pasoCotiza() >= 2) return;
    this.pasoCotiza.update(p => (p + 1) as 1 | 2);
    this.enfocarPaso();
  }

  atrasPaso(): void {
    if (this.pasoCotiza() <= 1) return;
    this.pasoCotiza.update(p => (p - 1) as 1 | 2);
    this.enfocarPaso();
  }

  /** En pantallas chicas el paso nuevo arranca arriba (igual que al elegir). */
  private enfocarPaso(): void {
    if (window.innerWidth < 1024) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** Texto del botón de cotizar según el estado: nunca sugiere "enviado"
   *  si todavía no lo está, ni "para enviar" si ya salió. */
  etiquetaBotonCotiza(): string {
    if (this.recienEnviada()) return 'Cotización enviada · Ver pendientes →';
    if (!this.stockConfirmado()) return 'Confirmá «Tengo en stock» para cotizar';
    const countL = this.fotoArchivos().length;
    const countR = this.fotoRemotaUrls().length;
    const tieneFoto = countL > 0 || countR > 0;
    if (!this.monto && !tieneFoto) return 'Completá precio y fotos para enviar';
    if (!this.monto) return 'Falta el precio';
    if (!tieneFoto) return 'Faltan las fotos (mínimo 1)';
    const count = countL + countR;
    return `Enviar cotización (${count} foto${count > 1 ? 's' : ''})`;
  }

  /** Estilos del botón: neutro cuando falta algo (no parece un estado
   *  "ya enviado"), ámbar cuando está listo, verde cuando ya se envió. */
  claseBotonCotiza(): string {
    const base = 'w-full h-12 rounded-2xl text-sm font-extrabold cursor-pointer transition';
    if (this.enviando()) return `${base} bg-amber-400/80 text-ink cursor-wait`;
    if (this.recienEnviada()) return `${base} bg-emerald-500 hover:bg-emerald-400 text-ink`;
    if (!this.stockConfirmado()) {
      return `${base} bg-white/10 border border-white/10 text-stone-400 cursor-not-allowed`;
    }
    const tieneFoto = this.fotoArchivos().length > 0 || this.fotoRemotaUrls().length > 0;
    if (this.monto && this.monto > 0 && !tieneFoto) {
      return `${base} bg-amber-400/20 border border-amber-400/50 text-amber-300 cursor-not-allowed`;
    }
    if (!this.monto || !tieneFoto) {
      return `${base} bg-white/10 border border-white/10 text-stone-400 cursor-not-allowed`;
    }
    return `${base} bg-amber-400 hover:bg-amber-300 text-ink`;
  }

  /** Cronómetro visible mientras el botón está en «Subiendo foto…» /
   *  «Enviando cotización…»: la subida real puede tardar hasta ~45 s (OCR +
   *  nube) y sin contador la espera parece una pantalla congelada. */
  private iniciarCronometroEnvio(): void {
    this.pararCronometroEnvio();
    this.segundosEnvio.set(0);
    this.envioTimer = setInterval(() => this.segundosEnvio.update(s => s + 1), 1000);
  }

  private pararCronometroEnvio(): void {
    if (this.envioTimer) {
      clearInterval(this.envioTimer);
      this.envioTimer = undefined;
    }
  }

  /** Termina el envío (éxito o error) y apaga el cronómetro. */
  private pararEnvio(): void {
    this.enviando.set(false);
    this.pararCronometroEnvio();
  }

  cotizar(): void {
    const s = this.elegida();
    const countL = this.fotoArchivos().length;
    const countR = this.fotoRemotaUrls().length;
    const tieneFoto = countL > 0 || countR > 0;
    if (!s || !this.monto || this.monto <= 0 || !tieneFoto || !this.stockConfirmado() || this.enviando()) return;
    this.recienEnviada.set(false);
    this.enviando.set(true);
    this.iniciarCronometroEnvio();
    const enviarCotizacion = (url: string) => {
      this.faseEnvio.set('cotizacion');
      const notaStock = 'En mostrador (Hoy)';
      const notaFinal = [notaStock, this.notas.trim()].filter(Boolean).join(' · ');
      this.api.cotizar({
        partsRequestId: s.id,
        vendorId: this.vendorId(),
        totalAmount: this.monto!,
        validityHours: this.ttlHoras,
        notes: notaFinal || undefined,
        itemPhotoUrl: url,
        partBrand: this.marcaRepuesto.trim() || undefined,
        itemCondition: this.condicion,
        packageSize: this.bulto,
        oversizedSurcharge: this.bulto === 'oversized' ? Number(this.recargoBulto || 0) : 0,
      }).pipe(timeout({ first: 30_000 })).subscribe({
        next: () => {
          this.pararEnvio();
          this.mensaje.set('✓ Cotización enviada — el cliente la ve en vivo.');
          this.exito.set(true);
          if (this.autoGuardarStock() && s.items.length === 1) {
            const requestedItem = s.items[0];
            const vehicle = this.vehiculo();
            const itemStock: ArticuloInventarioInput = {
              part_name: requestedItem.part_name,
              brand: this.marcaRepuesto.trim() || null,
              part_number: requestedItem.part_number,
              vehicle: vehicle ? `${vehicle.brand} ${vehicle.model} ${vehicle.year}`.trim() : null,
              price: this.monto! / Math.max(1, requestedItem.quantity),
              quantity: requestedItem.quantity,
              photo_url: url.split(',')[0] || null,
              source: 'basic',
            };
            const storeId = this.tienda()?.id;
            if (storeId && this.stockHabilitado()) {
              void this.inventario.guardarCotizacion(storeId, itemStock)
                .then(saved => {
                  this.stockItems.update(items => {
                    const exists = items.some(item => item.id === saved.id);
                    return exists
                      ? items.map(item => item.id === saved.id ? saved : item)
                      : [saved, ...items];
                  });
                  this.mensaje.update(message => `${message ?? ''} · Guardado en Mi Stock.`);
                })
                .catch(error => {
                  this.mensaje.update(message =>
                    `${message ?? ''} ⚠ No se pudo guardar en Mi Stock: ${this.mensajeErrorInventario(error)}`,
                  );
                });
            } else if (!storeId) {
              this.mensaje.update(message => `${message ?? ''} ⚠ No se guardó en Mi Stock porque no hay una tienda seleccionada.`);
            }
          }
          this.monto = null;
          this.marcaRepuesto = '';
          this.notas = '';
          this.fotoArchivos.set([]);
          this.fotoPreviews.set([]);
          this.fotoRemotaUrls.set([]);
          this.recienEnviada.set(true);
          this.cotizadas.update(set => new Set(set).add(s.id));
          this.solicitudes.update(lista => lista.filter(x => x.id !== s.id));
          this.sonido.reproducir('send-message');
          this.cargar();
          this.programarAvanceAutomatico(s.id);
        },
        error: err => {
          this.pararEnvio();
          this.mensaje.set(
            err?.name === 'TimeoutError'
              ? '⚠ El envío tardó más de 30 s. Volvé a intentar (las fotos ya quedaron subidas).'
              : (err?.error?.detail ? `⚠ ${err.error.detail}` : '⚠ Error enviando la cotización.'),
          );
          this.exito.set(false);
          this.sonido.reproducir('validation-error');
        },
      });
    };

    if (countL === 0 && countR > 0) {
      enviarCotizacion(this.fotoRemotaUrls().join(','));
    } else {
      this.faseEnvio.set('foto');
      const uploads = this.fotoArchivos().map(f => this.api.subirFoto(f));
      forkJoin(uploads).pipe(
        timeout({ first: 45_000 }),
        // La primera conexión a la nube a veces se cuelga: un solo reintento
        // automático evita que el vendedor quede mirando «Subiendo foto…».
        retry({ count: 1, delay: 400 }),
        map(urls => [...urls, ...this.fotoRemotaUrls()].join(','))
      ).subscribe({
        next: url => enviarCotizacion(url),
        error: err => {
          this.pararEnvio();
          this.mensaje.set(
            err?.name === 'TimeoutError'
              ? '⚠ La subida de las fotos superó el tiempo máximo. Revisá tu conexión y volvé a intentar.'
              : (err?.error?.detail ? `⚠ ${err.error.detail}` : '⚠ No se pudieron subir las fotos.'),
          );
          this.exito.set(false);
          this.sonido.reproducir('validation-error');
        }
      });
    }
  }

  enviarPregunta(): void {
    const s = this.elegida();
    const txt = this.preguntaRapida.trim();
    if (!s || !txt) return;
    this.api.crearAclaracion(s.id, {
      senderRole: 'vendor',
      senderId: this.vendorId(),
      questionCode: 'VENDOR_CHECK',
      questionText: txt,
    }).subscribe({
      next: ac => {
        this.aclaraciones.update(list => [...list, ac]);
        this.preguntaRapida = '';
        this.sonido.reproducir('send-message');
      },
      error: err => {
        this.mensaje.set(`⚠ ${err?.error?.detail ?? 'No se pudo enviar la pregunta.'}`);
        this.exito.set(false);
      },
    });
  }

  reajustarMonto(c: CotizacionBackend): void {
    const nuevo = window.prompt(
      'Nuevo precio en ARS (solo se puede ajustar mientras el pedido espera el pago):',
      String(c.total_amount),
    );
    if (!nuevo) return;
    const num = Number(nuevo);
    if (!num || num <= 0) return;
    this.api.actualizarCotizacion(c.id, { totalAmount: num }).subscribe({
      next: () => {
        this.mensaje.set('✓ Precio actualizado · el comprador ya ve el monto nuevo (solo editable antes de la aceptación).');
        this.exito.set(true);
        this.cargar();
      },
      error: err => {
        this.mensaje.set(`⚠ ${err?.error?.detail ?? 'No pude ajustar: la cotización ya fue aceptada y el monto queda bloqueado.'}`);
        this.exito.set(false);
        this.cargar();
      },
    });
  }

  confirmarPrep(c: CotizacionBackend): void {
    this.api.confirmarPreparacion(c.id).subscribe({
      next: () => {
        const hora = this.horaProximoRetiro();
        const ventana = this.corte()?.windowLabel;
        this.mensaje.set(
          ventana
            ? `✓ Bulto listo · entra en la tanda de las ${hora} (${ventana}).`
            : `✓ Bulto listo · entra en la tanda de las ${hora}.`,
        );
        this.exito.set(true);
        this.cargar();
      },
      error: err => {
        this.mensaje.set(`⚠ ${err?.error?.detail ?? 'No pude confirmar la preparación.'}`);
        this.exito.set(false);
      },
    });
  }

  informarQuiebre(c: CotizacionBackend): void {
    const motivo = window.prompt('Motivo del quiebre de stock:');
    if (!motivo || !motivo.trim()) return;
    this.api.reportarQuiebreStock(c.id, motivo.trim()).subscribe({
      next: () => {
        this.mensaje.set('✓ Quiebre de stock informado a Administración.');
        this.exito.set(true);
        this.cargar();
      },
      error: err => {
        this.mensaje.set(`⚠ ${err?.error?.detail ?? 'No pude informar el quiebre de stock.'}`);
        this.exito.set(false);
      },
    });
  }

  /** Simula la validación de entrega individual (Handoff) al repartidor. */
  validarHandoffIndividual(c: CotizacionBackend): void {
    const code = window.prompt(`Ingresá el código de 4 dígitos para el bulto #TB-${c.id.slice(0, 4).toUpperCase()}:`, c.id.slice(0, 4).toUpperCase());
    if (!code) return;

    this.mensaje.set(`✓ Handoff validado: El bulto #TB-${c.id.slice(0, 4).toUpperCase()} ya está en ruta.`);
    this.exito.set(true);

    // Simulamos el cambio de estado a "in_progress" (en tránsito)
    const mockTramo: TramoEnvioBackend = {
      id: 'mock-leg-' + c.id,
      order_id: c.id,
      batch_id: null,
      leg_number: 1,
      leg_type: 'origin_pickup',
      origin_city: this.ciudadTienda() || 'Trelew',
      destination_city: 'Destino',
      courier_id: null,
      status: 'in_progress',
      origin_check_ok: true,
      origin_discrepancy_reason: null,
      door_arrived_at: null,
      door_wait_limit_minutes: 5,
      delivery_photo_url: null,
      no_return_confirmed: false,
      delivered_at: null
    };
    this.tramosCargados.update(m => ({ ...m, [c.id]: [mockTramo] }));
  }

  /** Cierra la ventana emergente de error. */
  cerrarMensaje(): void {
    this.mensaje.set(null);
  }

  /** Carga tramos de envío para las cotizaciones aceptadas. */
  private cargarSeguimiento(quotes: CotizacionBackend[]): void {
    const aceptadas = quotes.filter(c => c.status === 'ACCEPTED');
    for (const c of aceptadas) {
      // Nota: En el backend actual, las órdenes se vinculan por vendor_quote_id.
      // Usamos el ID de cotización para buscar tramos.
      this.api.tramosDePedido(c.id).subscribe(tramos => {
        if (tramos && tramos.length > 0) {
          this.tramosCargados.update(m => ({ ...m, [c.id]: tramos }));
        }
      });
    }

    // Simulación de ETA para las tandas activas
    this.tandas().forEach(t => {
      if (!this.etaRepartidor()[t.id]) {
        const min = Math.floor(Math.random() * 20) + 5; // 5-25 min
        this.etaRepartidor.update(m => ({ ...m, [t.id]: min }));
      }
    });
  }

  /** Retorna el estado logístico amigable para el vendedor. */
  estadoLogistico(quoteId: string): string | null {
    const tramos = this.tramosCargados()[quoteId];
    if (!tramos) return null;

    const enTransito = tramos.some(t => t.status === 'in_progress' || t.status === 'arrived_city');
    const entregado = tramos.some(t => t.status === 'delivered');

    if (entregado) return 'Entregado al cliente';
    if (enTransito) return 'En tránsito (repartidor)';
    return 'En mostrador / Tanda asignada';
  }

  /** Título humano del modal según qué haya fallado. */
  tituloModalError(): string {
    const m = (this.mensaje() ?? '').toLowerCase();
    if (m.includes('foto') || m.includes('imagen')) return 'No se pudo usar esa foto';
    if (m.includes('sesión') || m.includes('servidor') || m.includes('conectar')) {
      return 'No pude conectar';
    }
    if (m.includes('precio') || m.includes('monto')) return 'No se pudo actualizar el precio';
    return 'No se pudo completar';
  }

  /** Cuerpo del modal sin ⚠/✓: el icono ya lo representa. */
  textoModalError(): string {
    return (this.mensaje() ?? '').replace(/^[⚠✓]\s*/, '');
  }

  /** Esc cierra la ventana emergente (y antes, la foto ampliada). */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.visorFotos()) { this.visorFotos.set(null); return; }
    if (this.mostrarModalError()) this.cerrarMensaje();
  }
}

/** Marcas conocidas de autopartes: corrige typos y unifica mayúsculas ("boch" → Bosch). */
const MARCAS_CURADAS: Record<string, string> = {
  bosch: 'Bosch',
  boch: 'Bosch',
  bosh: 'Bosch',
  'bosch premium': 'Bosch',
  monroe: 'Monroe',
  dolz: 'Dolz',
  skf: 'SKF',
  trw: 'TRW',
  valeo: 'Valeo',
  textar: 'Textar',
  mann: 'Mann Filter',
  'mann filter': 'Mann Filter',
  'fric-rot': 'Fric-Rot',
  fricrot: 'Fric-Rot',
  'fric rot': 'Fric-Rot',
  gates: 'Gates',
  continental: 'Continental',
  champion: 'Champion',
  ngk: 'NGK',
  brembo: 'Brembo',
  ferodo: 'Ferodo',
  wega: 'Wega',
  sachs: 'Sachs',
  kyb: 'KYB',
  denso: 'Denso',
  hella: 'Hella',
  corteco: 'Corteco',
  febi: 'Febi',
  lemforder: 'Lemförder',
};

/** Caché local de títulos de pieza: id de solicitud → nombre (sale de la cola al cerrarse). */
const CACHE_TITULOS_KEY = 'toolbox-titulos-piezas';

function leerTitulosPiezas(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_TITULOS_KEY) || '{}');
  } catch {
    return {};
  }
}

function guardarTitulosPiezas(titulos: Record<string, string>): void {
  try {
    const merged = { ...leerTitulosPiezas(), ...titulos };
    const ids = Object.keys(merged);
    if (ids.length > 400) {
      for (const id of ids.slice(0, ids.length - 400)) delete merged[id];
    }
    localStorage.setItem(CACHE_TITULOS_KEY, JSON.stringify(merged));
  } catch {
    /* sin storage disponible: se muestra solo la marca */
  }
}

function tituloCacheado(requestId: string): string | undefined {
  return leerTitulosPiezas()[requestId]?.trim() || undefined;
}

/** Iniciales para el avatar de la tienda (máximo dos palabras relevantes). */
function inicialesDe(nombre: string): string {
  const palabras = nombre
    .split(/\s+/)
    .map(p => p.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(p => p.length > 1);
  if (!palabras.length) return 'TB';
  return palabras.slice(0, 2).map(p => p[0]!.toUpperCase()).join('');
}
