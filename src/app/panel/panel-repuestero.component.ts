import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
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
  usuarioSesion,
} from '../../application/services/demo-api.service';
import { SupabaseService, type TiendaHabilitada } from '../../application/services/supabase.service';
import { rolSesion, setRolSesion } from '../sesion';
import { timeout } from 'rxjs';

type TabId = 'cotizar' | 'retirados' | 'retiros' | 'liquidaciones';
type FiltroCola = 'todas' | 'urgentes' | 'con_foto' | 'con_oem';
type StockMode = 'mostrador' | 'deposito' | 'sin_stock';

@Component({
  selector: 'app-panel-repuestero',
  standalone: true,
  imports: [CommonModule, FormsModule],
  styles: [`
    :host {
      display: block;
      width: 100%;
      min-height: 100vh;
      background-color: #C88E62;
      background-image:
        radial-gradient(ellipse 95% 85% at 50% 25%, #DDA072 0%, #CE8E5E 50%, #BD7C4D 100%);
      background-attachment: fixed;
      color: #171412;
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", sans-serif;
      -webkit-font-smoothing: antialiased;
      overflow-x: hidden;
    }
    .counter-card {
      background: #171412;
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow:
        0 24px 60px -15px rgba(92, 45, 25, 0.38),
        0 12px 28px rgba(0, 0, 0, 0.24),
        inset 0 1px 1px rgba(255, 255, 255, 0.14);
    }
    /* Dock inferior móvil: mismo estilo que la consola del comprador */
    .jobs-dock {
      background: #121110;
      border: 1px solid rgba(255, 255, 255, 0.16);
      box-shadow:
        0 25px 50px -10px rgba(50, 20, 10, 0.55),
        0 10px 25px -5px rgba(0, 0, 0, 0.6),
        0 0 0 1px rgba(255, 255, 255, 0.1);
    }
    .dock-wrap {
      padding-bottom: max(0.6rem, env(safe-area-inset-bottom));
      /* Tapa el contenido que asoma por debajo del dock redondeado */
      background: linear-gradient(to top, #14110E 0%, #14110E 72%, rgba(20, 17, 14, 0.94) 88%, rgba(20, 17, 14, 0) 100%);
    }
    button:focus-visible {
      outline: 2px solid #F5C342;
      outline-offset: 2px;
    }
  `],
  template: `
  <div class="min-h-screen w-full flex text-[#171412]">
  <!-- SIDEBAR DEL MOSTRADOR -->
  <aside class="hidden md:flex md:sticky md:top-0 md:h-screen w-60 xl:w-64 shrink-0 bg-[#171412]/95 backdrop-blur-2xl border-r border-black/15 flex-col justify-between p-6 text-stone-100">
    <div class="space-y-8">
      <!-- BRAND -->
      <a href="#" (click)="volver(); $event.preventDefault()" class="flex items-center gap-3 px-1 group">
        <div class="w-9 h-9 rounded-xl bg-[#1F1B18] p-1 border border-white/15 flex items-center justify-center overflow-hidden shrink-0">
          <img src="/toolboxLogo.webp" alt="Toolbox Logo" class="w-full h-full object-contain rounded-lg mix-blend-screen contrast-125 brightness-110" />
        </div>
        <div class="min-w-0">
          <div class="text-sm font-extrabold tracking-tight text-white leading-none">Toolbox</div>
          <div class="text-[11px] text-amber-300 font-semibold truncate mt-1">{{ nombreTienda() }}</div>
        </div>
      </a>

      <!-- NAVEGACIÓN -->
      <nav class="space-y-1.5 text-[13px] font-medium">
        <button type="button" (click)="tab.set('cotizar')"
          [class]="tab() === 'cotizar' ? 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-amber-400 text-[#171412] font-bold cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
          <span>Para cotizar</span>
          <span [class]="tab() === 'cotizar' ? 'w-5 h-5 rounded-full bg-[#171412]/15 text-[#171412] text-[11px] font-extrabold flex items-center justify-center' : 'w-5 h-5 rounded-full bg-white/10 text-stone-200 text-[11px] font-bold flex items-center justify-center'">
            {{ solicitudesFiltradas().length }}
          </span>
        </button>

        <button type="button" (click)="tab.set('retirados')"
          [class]="tab() === 'retirados' ? 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-amber-400 text-[#171412] font-bold cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
          <span>Retirados</span>
          <span class="w-5 h-5 rounded-full bg-emerald-400/15 text-emerald-300 text-[11px] font-bold flex items-center justify-center">
            {{ cotizacionesAceptadas().length }}
          </span>
        </button>

        <button type="button" (click)="tab.set('retiros')"
          [class]="tab() === 'retiros' ? 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-amber-400 text-[#171412] font-bold cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
          <span>Horarios de retiro</span>
          <span class="px-1.5 py-0.5 rounded-md bg-white/10 text-stone-300 font-mono text-[10px]">
            {{ horaProximoRetiro() }}
          </span>
        </button>

        <button type="button" (click)="tab.set('liquidaciones')"
          [class]="tab() === 'liquidaciones' ? 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-amber-400 text-[#171412] font-bold cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
          <span>Liquidaciones</span>
        </button>
      </nav>
    </div>

    <!-- ESTADO EN LÍNEA + VENDEDOR -->
    <div class="space-y-3">
      <div class="p-3 rounded-2xl border flex items-center justify-between gap-2"
           [class]="online() ? 'bg-emerald-400/10 border-emerald-400/30' : 'bg-rose-400/10 border-rose-400/30'">
        <span class="flex items-center gap-2 text-xs font-bold" [class.text-emerald-300]="online()" [class.text-rose-300]="!online()">
          <span class="w-2 h-2 rounded-full" [class.bg-emerald-400]="online()" [class.bg-rose-400]="!online()"></span>
          {{ online() ? 'En línea' : 'Pausado' }}
        </span>
        <button type="button" (click)="online.set(!online())"
          class="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white cursor-pointer transition">
          {{ online() ? 'Pausar' : 'Reanudar' }}
        </button>
      </div>

      <div class="flex items-center gap-3 px-2 pt-3 border-t border-white/[0.08]">
        <div class="w-8 h-8 rounded-full bg-amber-400 text-[#171412] font-bold text-xs flex items-center justify-center shrink-0">{{ inicialesTienda() }}</div>
        <div class="min-w-0">
          <div class="text-xs font-bold text-white truncate">{{ nombreVendedor() }}</div>
          <div class="text-[11px] text-stone-400 truncate">{{ direccionMostrador() }}</div>
        </div>
      </div>

      <button type="button" (click)="volver()"
        class="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-rose-400/15 border border-white/10 hover:border-rose-400/30 text-xs font-semibold text-stone-300 hover:text-rose-200 cursor-pointer transition">
        <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"></path>
        </svg>
        <span>Volver al inicio</span>
      </button>
    </div>
  </aside>

  <!-- ÁREA DE TRABAJO PRINCIPAL -->
  <div class="flex-1 flex flex-col min-w-0">
    <main class="flex-1 px-4 sm:px-8 lg:px-10 py-7 space-y-5 max-w-[1400px] w-full mx-auto">

      <!-- TOPBAR CON KPIS DE MOSTRADOR -->
      <header class="flex flex-wrap items-center justify-between gap-4">
        <div class="min-w-0">
          <p class="text-[11px] font-bold uppercase tracking-wider text-[#171412]/60">
            Mostrador en vivo @if (ciudadTienda()) { · {{ ciudadTienda() }} }
          </p>
          <h1 class="text-2xl font-extrabold tracking-tight text-[#171412] truncate">{{ nombreTienda() }}</h1>
          <p class="text-xs text-[#171412]/80 font-medium mt-0.5">Regla de 3 clics: disponibilidad, precio + marca y foto real del repuesto.</p>
        </div>

        <div class="flex items-center gap-2.5 flex-wrap">
          <!-- Bultos ya preparados que salen en esta tanda: cierra el circuito preparación → retiro -->
          @if (listosParaTanda()) {
            <span class="min-h-[44px] px-3.5 py-2 rounded-2xl bg-emerald-400 text-[#171412] flex items-center gap-2 shadow-sm">
              <svg aria-hidden="true" class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"></path></svg>
              <span class="text-left leading-tight">
                <span class="block text-[11px] font-black uppercase tracking-wider opacity-80">Listos para esta salida</span>
                <span class="block text-[15px] font-extrabold">{{ listosParaTanda() }} bulto{{ listosParaTanda() === 1 ? '' : 's' }} · {{ horaProximoRetiro() }}</span>
              </span>
            </span>
          }

          <!-- Próximo retiro: el dato que importa, en grande -->
          <button type="button" (click)="tab.set('retiros')"
            class="min-h-[44px] px-4 py-2 rounded-2xl bg-[#171412] hover:bg-[#241F1C] shadow-sm flex items-center gap-3 cursor-pointer transition">
            <span class="text-left">
              <span class="block text-[11px] font-bold uppercase tracking-wider text-stone-400">Próximo retiro</span>
              <span class="block text-[28px] font-black leading-none text-amber-300 font-mono">{{ horaProximoRetiro() }}</span>
            </span>
            <svg aria-hidden="true" class="w-4 h-4 text-stone-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"></path></svg>
          </button>
        </div>
      </header>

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

          <!-- FILTROS DE MOSTRADOR: una sola fila con scroll horizontal en mobile -->
          <div class="flex items-center gap-2">
            <div class="flex items-center gap-2 overflow-x-auto no-scrollbar flex-1 min-w-0">
              <button type="button" (click)="filtro.set('todas')"
                [class]="'shrink-0 min-h-[44px] px-4 py-3 rounded-full text-xs cursor-pointer transition ' + (filtro() === 'todas' ? 'bg-[#171412] text-amber-300 font-bold shadow-sm' : 'bg-[#171412]/80 hover:bg-[#171412] text-white font-semibold')">
                Todas ({{ solicitudes().length }})
              </button>
              <button type="button" (click)="filtro.set('urgentes')"
                [class]="'shrink-0 min-h-[44px] px-4 py-3 rounded-full text-xs cursor-pointer transition ' + (filtro() === 'urgentes' ? 'bg-[#171412] text-amber-300 font-bold shadow-sm' : 'bg-[#171412]/80 hover:bg-[#171412] text-rose-300 font-semibold')">
                Urgentes
              </button>
              <button type="button" (click)="filtro.set('con_foto')"
                [class]="'shrink-0 min-h-[44px] px-4 py-3 rounded-full text-xs cursor-pointer transition ' + (filtro() === 'con_foto' ? 'bg-[#171412] text-amber-300 font-bold shadow-sm' : 'bg-[#171412]/80 hover:bg-[#171412] text-white font-semibold')">
                Con foto de muestra
              </button>
              <button type="button" (click)="filtro.set('con_oem')"
                [class]="'shrink-0 min-h-[44px] px-4 py-3 rounded-full text-xs cursor-pointer transition ' + (filtro() === 'con_oem' ? 'bg-[#171412] text-amber-300 font-bold shadow-sm' : 'bg-[#171412]/80 hover:bg-[#171412] text-white font-semibold')">
                Con código OEM
              </button>
            </div>
            <button type="button" (click)="cargar()" class="shrink-0 min-h-[44px] px-4 py-3 rounded-full bg-[#171412]/85 hover:bg-[#171412] text-amber-300 font-mono text-xs font-bold cursor-pointer transition">
              ↻ actualizar
            </button>
          </div>

          <!-- WORKSPACE UNIFICADO: COLA (IZQ) + COTIZADOR 3 CLICS (DER) -->
          <section class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">

            <!-- COLA DE SOLICITUDES (a pantalla completa hasta elegir una solicitud) -->
            <div [class]="'lg:col-span-5 counter-card rounded-3xl overflow-hidden text-stone-100 ' + (elegida() ? 'hidden lg:flex lg:flex-col' : 'flex flex-col')">
              <div class="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-2">
                <span class="text-xs font-bold uppercase tracking-wider text-stone-300">Solicitudes abiertas</span>
                <span class="text-[11px] font-mono text-amber-300">Se cierran al vencer</span>
              </div>

              <div class="divide-y divide-white/[0.06] flex-1 max-h-[560px] overflow-y-auto">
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
                  } @else {
                    <div class="px-5 py-8 text-xs font-mono text-stone-400">No hay solicitudes abiertas en esta vista.</div>
                  }
                } @else {
                  @for (s of solicitudesFiltradas(); track s.id) {
                    <button type="button" (click)="elegir(s)"
                      [class]="'w-full text-left px-5 py-3.5 transition cursor-pointer flex items-center gap-3.5 ' + (elegida()?.id === s.id ? 'bg-amber-400/[0.1] border-l-4 border-amber-400' : 'hover:bg-white/[0.04]')">
                      <!-- Miniatura: solo foto REAL del comprador; sin foto → ícono neutro -->
                      @if (tieneFoto(s)) {
                        <img [src]="fotoReal(s)!" [alt]="tituloSolicitud(s)" class="w-12 h-12 rounded-xl object-cover border border-white/15 shrink-0" />
                      } @else {
                        <span aria-hidden="true"
                          class="w-12 h-12 rounded-xl border border-dashed border-white/25 bg-white/[0.04] text-stone-500 flex items-center justify-center shrink-0">
                          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16l4.6-4.6a2 2 0 012.8 0L16 16m-2-22-1.6 1.6a2 2 0 012.8 0L20 14M4 8h16a1 1 0 011 1v9a2 2 0 01-2 2H6a2 2 0 01-2-2V9a1 1 0 011-1z"></path><path d="M3 3l18 18"></path></svg>
                        </span>
                      }
                      <div class="min-w-0 flex-1">
                        <div class="flex items-start justify-between gap-2">
                          <!-- Pieza + diferenciador primero: 2 líneas para no cortar lado/medida/cantidad -->
                          <span class="text-sm font-bold text-white leading-snug line-clamp-2">{{ tituloSolicitud(s) }}</span>
                          <span class="shrink-0" [class]="restanteSegundos(s) <= 1200 ? 'px-2 py-0.5 rounded-md bg-rose-400/15 text-rose-300 text-[11px] font-mono font-bold' : 'px-2 py-0.5 rounded-md bg-white/10 text-stone-200 text-[11px] font-mono font-bold'">
                            {{ formatearMmSs(restanteSegundos(s)) }}
                          </span>
                        </div>
                        <div class="text-xs text-stone-300 truncate mt-1">{{ detalleSolicitud(s) }}</div>
                        <div class="flex items-center justify-between gap-2 mt-1">
                          <span [class]="tieneFoto(s) ? 'px-2 py-0.5 rounded-full bg-emerald-400/15 text-emerald-300 text-[10px] font-bold' : 'px-2 py-0.5 rounded-full bg-white/10 text-stone-300 text-[10px] font-bold'">
                            {{ tieneFoto(s) ? 'Con foto' : 'Sin foto' }}
                          </span>
                          <span class="text-[11px] font-mono text-stone-400 shrink-0">#TB-{{ s.id.slice(0, 4).toUpperCase() }}</span>
                        </div>
                      </div>
                    </button>
                  }
                }
              </div>
            </div>

            <!-- DETALLE DE LA SOLICITUD + COTIZADOR RÁPIDO (REGLA DE 3 CLICS) -->
            <div [class]="'lg:col-span-7 counter-card rounded-3xl p-6 justify-between gap-5 text-stone-100 ' + (elegida() ? 'flex flex-col' : 'hidden lg:flex lg:flex-col')">
              @if (!elegida()) {
                <div class="py-16 text-center text-sm font-mono text-stone-400">
                  ← Elegí una solicitud abierta de la cola para cotizar en 3 clics.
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
                        <span class="text-[11px] text-emerald-300 font-semibold">
                          {{ fotoCliente() ? 'Con foto de muestra' : 'Solicitud verificada' }}
                        </span>
                        <span class="px-2 py-0.5 rounded-md bg-rose-400/15 text-rose-300 font-mono text-[11px] font-bold">
                          Vence en {{ formatearMmSs(restanteSegundos(elegida()!)) }}
                        </span>
                      </div>
                      <h2 class="text-lg font-extrabold text-white mt-0.5 break-words sm:truncate">{{ tituloSolicitud(elegida()!) }}</h2>
                      <div class="text-xs text-stone-400 mt-0.5 break-words sm:truncate">{{ detalleSolicitud(elegida()!) }}</div>
                    </div>
                  </div>

                  <button type="button" (click)="mostrarPregunta.set(!mostrarPregunta())"
                    class="min-h-11 w-full sm:w-auto px-3.5 py-2 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-xs font-semibold text-stone-200 shrink-0 cursor-pointer transition">
                    Consultar al cliente
                  </button>
                </div>

                <!-- FOTOS DE MUESTRA DEL CLIENTE (solo fotos reales; sin relleno genérico) -->
                <div class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/[0.08]">
                  <div class="flex items-center gap-2.5 flex-wrap">
                    <span class="text-[11px] font-bold uppercase tracking-wider text-stone-400 mr-1">Fotos de muestra:</span>
                    @if (fotosMuestra(elegida()!).length === 0) {
                      <span class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-dashed border-white/20 text-[11px] text-stone-400">
                        <svg aria-hidden="true" class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.6"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16l4.6-4.6a2 2 0 012.8 0L16 16M4 8h16v10a2 2 0 01-2 2H6a2 2 0 01-2-2V8z"></path><path d="M3 3l18 18"></path></svg>
                        El comprador no adjuntó fotos
                      </span>
                    }
                    @for (url of fotosMuestra(elegida()!); track url) {
                      <a [href]="url" target="_blank" rel="noopener">
                        <img [src]="url" alt="Muestra del cliente" class="w-11 h-11 rounded-xl object-cover border border-white/20 hover:border-amber-400 transition" />
                      </a>
                    }
                  </div>
                  <span class="text-[11px] text-stone-400">Referencia enviada por el cliente</span>
                </div>

                <!-- CONSULTA RÁPIDA DESPLEGABLE (CONECTADA AL BACKEND) -->
                @if (mostrarPregunta() || aclaraciones().length > 0) {
                  <div class="p-3 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2">
                    <div class="flex items-center gap-2">
                      <input [(ngModel)]="preguntaRapida" type="text" placeholder="Ej: ¿Lleva vástago fino o grueso? (sin teléfonos ni direcciones)"
                        class="flex-1 bg-transparent text-xs text-white placeholder-stone-400 focus:outline-none px-2" />
                      <button type="button" (click)="enviarPregunta()" [disabled]="!preguntaRapida.trim()"
                        class="px-3 py-1 rounded-full bg-amber-400 disabled:opacity-40 text-[#171412] text-xs font-bold cursor-pointer">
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

                <!-- PASO 1: DISPONIBILIDAD -->
                <div class="space-y-2">
                  <label class="text-[11px] font-bold uppercase tracking-wider text-stone-400">1. Disponibilidad</label>
                  <div class="grid grid-cols-3 gap-2.5">
                    <button type="button" (click)="stockMode.set('mostrador')"
                      [class]="stockMode() === 'mostrador' ? 'py-2.5 px-3 rounded-xl bg-emerald-400/15 border border-emerald-400/50 text-emerald-300 text-xs font-bold cursor-pointer transition' : 'py-2.5 px-3 rounded-xl bg-white/[0.04] border border-white/10 text-stone-300 hover:bg-white/[0.08] text-xs font-semibold cursor-pointer transition'">
                      En mostrador (Hoy)
                    </button>
                    <button type="button" (click)="stockMode.set('deposito')"
                      [class]="stockMode() === 'deposito' ? 'py-2.5 px-3 rounded-xl bg-amber-400/15 border border-amber-400/50 text-amber-300 text-xs font-bold cursor-pointer transition' : 'py-2.5 px-3 rounded-xl bg-white/[0.04] border border-white/10 text-stone-300 hover:bg-white/[0.08] text-xs font-semibold cursor-pointer transition'">
                      Depósito (2 hs)
                    </button>
                    <button type="button" (click)="stockMode.set('sin_stock')"
                      [class]="stockMode() === 'sin_stock' ? 'py-2.5 px-3 rounded-xl bg-rose-400/15 border border-rose-400/50 text-rose-300 text-xs font-bold cursor-pointer transition' : 'py-2.5 px-3 rounded-xl bg-white/[0.04] border border-white/10 text-rose-300 hover:bg-rose-400/10 text-xs font-semibold cursor-pointer transition'">
                      Sin stock
                    </button>
                  </div>
                </div>

                <!-- PASO 2: PRECIO + MARCA -->
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div class="space-y-1.5">
                    <label class="text-[11px] font-bold uppercase tracking-wider text-stone-400">2. Precio total (ARS)</label>
                    <div class="flex items-center h-12 px-4 rounded-2xl bg-white/[0.05] border border-white/15 focus-within:border-amber-400">
                      <span class="text-sm font-mono text-stone-400 mr-2">$</span>
                      <input [(ngModel)]="monto" type="number" min="1" placeholder="21500" class="w-full bg-transparent text-lg font-mono font-extrabold text-white focus:outline-none" />
                    </div>
                  </div>
                  <div class="space-y-1.5">
                    <label class="text-[11px] font-bold uppercase tracking-wider text-stone-400">Marca ofrecida</label>
                    <input [(ngModel)]="marcaRepuesto" type="text" placeholder="Ej: Fras-le / Bosch" class="w-full h-12 px-4 rounded-2xl bg-white/[0.05] border border-white/15 focus:border-amber-400 focus:outline-none text-sm font-bold text-white" />
                  </div>
                </div>

                <!-- PASO 3: FOTO REAL + DEFAULTS INTELIGENTES -->
                <div class="space-y-3">
                  <div class="flex items-center justify-between">
                    <label class="text-[11px] font-bold uppercase tracking-wider text-stone-400">3. Foto real de la caja / pieza (obligatoria)</label>
                    <span class="text-[11px] font-semibold" [class.text-emerald-300]="fotoArchivo()" [class.text-amber-300]="!fotoArchivo()">
                      {{ fotoArchivo() ? 'Lista para enviar ✓' : 'Adjuntá foto de estantería' }}
                    </span>
                  </div>

                  <input type="file" accept="image/*" class="hidden" (change)="elegirFoto($event)" #fotoInput />
                  <div class="p-3 rounded-2xl bg-white/[0.03] border border-dashed flex items-center justify-between gap-3"
                       [class.border-emerald-400/40]="fotoArchivo()" [class.border-white/20]="!fotoArchivo()">
                    <div class="flex items-center gap-3 min-w-0">
                      <img [src]="fotoPreview() || '/img/vendedor-pastillas.jpg'" alt="Foto cargada" class="w-10 h-10 rounded-xl object-cover border border-white/15 shrink-0" />
                      <div class="min-w-0">
                        <div class="text-xs font-bold text-white truncate">{{ fotoArchivo()?.name || 'Sin foto adjunta' }}</div>
                        <div class="text-[11px] text-stone-400">Confirma stock real en estantería</div>
                      </div>
                    </div>
                    <button type="button" (click)="fotoInput.click()"
                      class="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-stone-200 cursor-pointer transition shrink-0">
                      {{ fotoArchivo() ? 'Cambiar foto' : '📷 Adjuntar foto' }}
                    </button>
                  </div>

                  <!-- DEFAULTS EN 1 LÍNEA + BOTÓN EDITAR -->
                  <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-400 pt-1">
                    <span>
                      Por defecto: <strong class="text-stone-200">{{ condicion }}</strong> ·
                      <strong class="text-stone-200">Vigencia {{ ttlHoras }} hs</strong> ·
                      <strong class="text-stone-200">{{ bulto === 'oversized' ? 'Bulto grande (+$' + recargoBulto + ')' : 'Bulto estándar' }}</strong>
                    </span>
                    <button type="button" (click)="mostrarExtras.set(!mostrarExtras())" class="text-amber-300 font-semibold hover:underline cursor-pointer">
                      {{ mostrarExtras() ? 'Ocultar opciones' : 'Editar opciones' }}
                    </button>
                  </div>

                  @if (mostrarExtras()) {
                    <div class="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
                      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label class="text-[10px] font-bold uppercase text-stone-400">Vigencia (TTL)</label>
                          <select [(ngModel)]="ttlHoras" class="w-full mt-1 h-9 px-2.5 rounded-xl bg-[#1F1B18] border border-white/15 text-xs text-white focus:outline-none">
                            <option [ngValue]="12">12 horas</option>
                            <option [ngValue]="24">24 horas</option>
                            <option [ngValue]="48">48 horas</option>
                          </select>
                        </div>
                        <div>
                          <label class="text-[10px] font-bold uppercase text-stone-400">Condición</label>
                          <select [(ngModel)]="condicion" class="w-full mt-1 h-9 px-2.5 rounded-xl bg-[#1F1B18] border border-white/15 text-xs text-white focus:outline-none">
                            <option value="nuevo">Nuevo</option>
                            <option value="reacondicionado">Recambio / Reparado</option>
                            <option value="usado">Usado</option>
                          </select>
                        </div>
                        <div>
                          <label class="text-[10px] font-bold uppercase text-stone-400">Tipo de bulto</label>
                          <select [(ngModel)]="bulto" class="w-full mt-1 h-9 px-2.5 rounded-xl bg-[#1F1B18] border border-white/15 text-xs text-white focus:outline-none">
                            <option value="standard">Estándar (arancel normal)</option>
                            <option value="oversized">Grande / Pesado</option>
                          </select>
                        </div>
                      </div>
                      @if (bulto === 'oversized') {
                        <div>
                          <label class="text-[10px] font-bold uppercase text-amber-300">Recargo por volumen/peso (ARS)</label>
                          <input [(ngModel)]="recargoBulto" type="number" min="0" placeholder="4500" class="w-full mt-1 h-9 px-3 rounded-xl bg-[#1F1B18] border border-amber-400/40 text-xs text-white focus:outline-none" />
                        </div>
                      }
                      <div>
                        <label class="text-[10px] font-bold uppercase text-stone-400">Nota para el cliente (sin teléfonos ni direcciones)</label>
                        <input [(ngModel)]="notas" type="text" placeholder="Ej: En caja sellada, listo para tanda 10:30" class="w-full mt-1 h-9 px-3 rounded-xl bg-[#1F1B18] border border-white/15 text-xs text-white placeholder-stone-500 focus:outline-none" />
                      </div>
                    </div>
                  }
                </div>

                <!-- CTA PRINCIPAL -->
                <div class="pt-1 space-y-2">
                  <button type="button" (click)="cotizar()"
                    [disabled]="enviando() || stockMode() === 'sin_stock' || !monto || !fotoArchivo()"
                    class="w-full h-12 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed text-[#171412] text-sm font-extrabold cursor-pointer transition">
                    @if (enviando()) {
                      <span class="inline-flex items-center justify-center gap-2">
                        <svg aria-hidden="true" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                          <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" class="opacity-25"></circle>
                          <path d="M4 12a8 8 0 018-8" stroke="currentColor" stroke-width="4" stroke-linecap="round"></path>
                        </svg>
                        {{ faseEnvio() === 'foto' ? 'Subiendo foto…' : 'Enviando cotización…' }}
                      </span>
                    } @else {
                      {{ stockMode() === 'sin_stock' ? 'Sin stock seleccionado' : 'Enviar cotización →' }}
                    }
                  </button>
                  @if (enviando()) {
                    <p class="text-[11px] text-stone-400 text-center">
                      {{ faseEnvio() === 'foto'
                        ? 'Subiendo la foto a la nube… la primera vez puede tardar hasta 30 s.'
                        : 'Enviando la cotización al cliente…' }}
                    </p>
                  }
                  @if (mensaje()) {
                    <p class="text-xs font-mono" [class.text-emerald-300]="exito()" [class.text-rose-300]="!exito()">{{ mensaje() }}</p>
                  }
                </div>
              }
            </div>

          </section>

          <!-- LISTOS PARA RETIRAR POR EL LOCAL -->
          <section class="counter-card rounded-3xl p-5 text-stone-100 space-y-3.5">
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-bold text-white">Mis cotizaciones &amp; listos para retirar</h2>
              <button type="button" (click)="tab.set('retirados')" class="min-h-[44px] inline-flex items-center text-xs font-bold text-amber-300 hover:underline cursor-pointer">Ver retirados →</button>
            </div>

            @if (misCotizaciones().length === 0) {
              <p class="text-xs font-mono text-stone-400">Todavía no enviaste cotizaciones en esta sesión.</p>
            } @else {
              <div class="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                @for (c of misCotizaciones().slice(0, 6); track c.id) {
                  <div class="p-3.5 rounded-2xl bg-white/[0.04] flex items-center justify-between gap-3"
                       [class]="c.status === 'ACCEPTED' ? 'border border-emerald-400/25' : 'border border-white/10'">
                    <div class="min-w-0">
                      <div class="text-xs font-bold text-white truncate">{{ piezaCotizacion(c) }}</div>
                      @if (mostrarMarca(c)) {
                        <div class="text-[11px] text-stone-400 truncate">{{ marcaVisible(c.part_brand) }}</div>
                      }
                      <div class="text-[11px] text-stone-400 mt-0.5">
                        <strong [class]="c.status === 'ACCEPTED' ? 'text-emerald-300 font-mono' : 'text-amber-300 font-mono'">$ {{ c.total_amount.toLocaleString('es-AR') }}</strong>
                        · {{ c.status === 'ACCEPTED' ? 'Pago confirmado' : 'Esperando pago' }}
                      </div>
                      @if (c.status !== 'ACCEPTED') {
                        <div class="text-[10px] text-stone-500 mt-0.5">Se prepara cuando se acredite el pago</div>
                      } @else if (c.prep_confirmed_at) {
                        <div class="text-[10px] text-emerald-300/85 mt-0.5">En la tanda de las {{ horaProximoRetiro() }}</div>
                      }
                    </div>
                    @if (c.status === 'ACCEPTED') {
                      @if (c.prep_confirmed_at) {
                        <span class="min-h-[44px] px-4 inline-flex items-center rounded-full bg-emerald-400/20 text-emerald-300 text-[11px] font-bold shrink-0">Listo ✓</span>
                      } @else {
                        <button type="button" (click)="confirmarPrep(c)"
                          class="min-h-[44px] px-4 rounded-full bg-emerald-400 text-[#171412] text-[11px] font-extrabold shrink-0 cursor-pointer transition hover:bg-emerald-300">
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
            }
          </section>

        </div>
      }

      <!-- ══════════════════════════════════════════════════════════════════ -->
      <!-- VISTA 2: RETIRADOS POR EL LOCAL                                    -->
      <!-- ══════════════════════════════════════════════════════════════════ -->
      @if (tab() === 'retirados') {
        <section class="counter-card rounded-3xl overflow-hidden text-stone-100">
          <div class="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-sm font-bold text-white">Pedidos aceptados y listos en mostrador</h2>
              <p class="text-[11px] text-stone-400 mt-0.5">Confirmá disponibilidad física o informá quiebre de stock ante imprevistos.</p>
            </div>
            <span class="px-3 py-1 rounded-full bg-emerald-400/15 text-emerald-300 text-xs font-bold">{{ cotizacionesAceptadas().length }} operaciones</span>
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
                        <span class="text-emerald-300 font-semibold">Bulto preparado · sale en la tanda de las {{ horaProximoRetiro() }}</span>
                      } @else {
                        Pendiente de preparar
                      }
                    </div>
                  </div>
                  <div class="flex items-center gap-2 flex-wrap">
                    @if (!c.prep_confirmed_at && !c.stock_issue_reported_at) {
                      <button type="button" (click)="confirmarPrep(c)" class="min-h-[44px] px-4 rounded-full bg-emerald-400 text-[#171412] text-xs font-extrabold cursor-pointer hover:bg-emerald-300 transition">Confirmar bulto</button>
                      <button type="button" (click)="informarQuiebre(c)" class="min-h-[44px] px-4 rounded-full bg-rose-500/20 text-rose-200 border border-rose-500/40 text-xs font-bold cursor-pointer hover:bg-rose-500/30 transition">Sin stock</button>
                    } @else if (c.stock_issue_reported_at) {
                      <span class="min-h-[44px] px-4 inline-flex items-center rounded-full bg-rose-400/15 text-rose-300 text-xs font-bold">Quiebre informado</span>
                    } @else {
                      <span class="min-h-[44px] px-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 text-emerald-300 text-xs font-bold">Listo · tanda {{ horaProximoRetiro() }} ✓</span>
                    }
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
                    </div>
                  </div>
                  <div class="flex items-center gap-2">
                    <input #codInput type="text" maxlength="4" [value]="t.id.slice(0, 4).toUpperCase()" aria-label="Código de retiro"
                      class="w-20 h-9 px-3 rounded-xl bg-white/[0.06] border border-white/15 text-center font-mono text-xs font-bold text-white focus:border-amber-400 focus:outline-none" />
                    <button type="button" (click)="validarRetiroTanda(t.id, codInput.value)"
                      [class]="tandasValidadas()[t.id] ? 'px-3.5 py-2 rounded-full bg-emerald-400/20 border border-emerald-400/40 text-emerald-300 text-xs font-bold shrink-0' : 'px-3.5 py-2 rounded-full bg-amber-400 hover:bg-amber-300 text-[#171412] text-xs font-extrabold cursor-pointer transition shrink-0'">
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
                  [class]="'min-h-[44px] px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#171412] text-[13px] font-extrabold cursor-pointer transition' + (bankGuardando() ? ' opacity-60 pointer-events-none' : '')">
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

    <!-- DOCK INFERIOR MÓVIL: mismas 4 secciones que el sidebar (sólo < md) -->
    <div class="md:hidden fixed inset-x-0 bottom-0 z-40 px-3 dock-wrap">
      <div class="jobs-dock rounded-3xl overflow-hidden text-white">
        <nav class="flex items-stretch justify-between px-1 py-0.5" aria-label="Navegación del mostrador">

          <button type="button" (click)="tab.set('cotizar')" [attr.aria-current]="tab() === 'cotizar' ? 'page' : null"
                  class="flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[46px] cursor-pointer transition-all active:scale-90"
                  [ngClass]="tab() === 'cotizar' ? 'text-amber-400 font-bold' : 'text-stone-400 hover:text-white'"
                  aria-label="Para cotizar">
            <span class="relative">
              <svg aria-hidden="true" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"></path></svg>
              @if (solicitudesFiltradas().length) {
                <span class="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-[#171412] text-[11px] font-black leading-4 text-center">{{ solicitudesFiltradas().length > 99 ? '99+' : solicitudesFiltradas().length }}</span>
              }
            </span>
            <span class="text-[11px] tracking-tight" [ngClass]="tab() === 'cotizar' ? 'font-bold' : 'font-semibold'">Cotizar</span>
          </button>

          <button type="button" (click)="tab.set('retirados')" [attr.aria-current]="tab() === 'retirados' ? 'page' : null"
                  class="flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[46px] cursor-pointer transition-all active:scale-90"
                  [ngClass]="tab() === 'retirados' ? 'text-amber-400 font-bold' : 'text-stone-400 hover:text-white'"
                  aria-label="Retirados">
            <span class="relative">
              <svg aria-hidden="true" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
              @if (cotizacionesAceptadas().length) {
                <span class="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-400 text-[#171412] text-[11px] font-black leading-4 text-center">{{ cotizacionesAceptadas().length > 99 ? '99+' : cotizacionesAceptadas().length }}</span>
              }
            </span>
            <span class="text-[11px] tracking-tight" [ngClass]="tab() === 'retirados' ? 'font-bold' : 'font-semibold'">Retirados</span>
          </button>

          <button type="button" (click)="tab.set('retiros')" [attr.aria-current]="tab() === 'retiros' ? 'page' : null"
                  class="flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[46px] cursor-pointer transition-all active:scale-90"
                  [ngClass]="tab() === 'retiros' ? 'text-amber-400 font-bold' : 'text-stone-400 hover:text-white'"
                  aria-label="Horarios de retiro">
            <svg aria-hidden="true" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
            <span class="text-[11px] tracking-tight" [ngClass]="tab() === 'retiros' ? 'font-bold' : 'font-semibold'">Horarios</span>
          </button>

          <button type="button" (click)="tab.set('liquidaciones')" [attr.aria-current]="tab() === 'liquidaciones' ? 'page' : null"
                  class="flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[46px] cursor-pointer transition-all active:scale-90"
                  [ngClass]="tab() === 'liquidaciones' ? 'text-amber-400 font-bold' : 'text-stone-400 hover:text-white'"
                  aria-label="Liquidaciones">
            <svg aria-hidden="true" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h18M7 15h2m4 0h2M5 6h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2z"></path></svg>
            <span class="text-[11px] tracking-tight" [ngClass]="tab() === 'liquidaciones' ? 'font-bold' : 'font-semibold'">Liquidar</span>
          </button>

          <!-- Sin botón "Inicio" en el dock: el panel es el destino del repuestero
               y salir de acá lo mandaba al home del comprador. -->
        </nav>
      </div>
    </div>
  </div>
  </div>
  `,
})
export class PanelRepuesteroComponent implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(DemoApiService);
  private readonly sb = inject(SupabaseService);
  private desuscribir?: () => void;
  private tick?: ReturnType<typeof setInterval>;

  ahora = signal(Date.now());
  tandasValidadas = signal<Record<string, boolean>>({});
  tab = signal<TabId>('cotizar');
  filtro = signal<FiltroCola>('todas');
  online = signal(true);
  stockMode = signal<StockMode>('mostrador');
  mostrarPregunta = signal(false);
  mostrarExtras = signal(false);

  solicitudes = signal<SolicitudBackend[]>([]);
  misCotizaciones = signal<CotizacionBackend[]>([]);
  aclaraciones = signal<AclaracionBackend[]>([]);
  tandas = signal<TandaBackend[]>([]);
  liquidaciones = signal<LiquidacionAdminBackend[]>([]);
  corte = signal<CorteBackend | null>(null);
  elegida = signal<SolicitudBackend | null>(null);

  ciudadMostrador = '';
  /** Tienda habilitada que opera este mostrador (datos reales de `stores`). */
  tienda = signal<TiendaHabilitada | null>(null);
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

  fotoArchivo = signal<File | null>(null);
  fotoPreview = signal<string | null>(null);
  cargando = signal(false);
  enviando = signal(false);
  /** Fase del envío para que el botón nunca parezca congelado:
   *  'foto' = subiendo la imagen a la nube (puede tardar ~20-30 s en frío),
   *  'cotizacion' = enviando la cotización al cliente. */
  faseEnvio = signal<'foto' | 'cotizacion'>('foto');
  mensaje = signal<string | null>(null);
  exito = signal(false);
  /** true cuando el backend respondió 401: la cola está vacía por falta de
   *  sesión real, no porque no haya solicitudes. */
  sinSesion = signal(false);

  solicitudesFiltradas = computed(() => {
    const f = this.filtro();
    const list = this.solicitudes();
    if (f === 'urgentes') return list.filter(s => s.urgency_level === 'URGENT' || (s.current_broadcast_wave ?? 1) >= 2);
    if (f === 'con_foto') return list.filter(s => this.tieneFoto(s));
    if (f === 'con_oem') return list.filter(s => s.items.some(it => !!it.part_number));
    return list;
  });

  cotizacionesAceptadas = computed(() => this.misCotizaciones().filter(c => c.status === 'ACCEPTED'));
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
    // Deep link: /mostrador?tab=liquidaciones (lo usa el home del vendedor).
    const tabParam = this.route.snapshot.queryParamMap.get('tab') as TabId | null;
    if (tabParam && ['cotizar', 'retirados', 'retiros', 'liquidaciones'].includes(tabParam)) {
      this.tab.set(tabParam);
    }
    this.tick = setInterval(() => this.ahora.set(Date.now()), 1000);
    this.cargarTiendas().finally(() => this.cargar());
    this.desuscribir = this.sb.suscribirTablas(
      'rt-mostrador-nuevo',
      ['parts_requests', 'vendor_quotes', 'request_clarifications', 'dispatch_batches'],
      () => this.cargar(),
    );
  }

  /** Tiendas approved: la del usuario logueado si existe; si no, la última elegida. */
  private async cargarTiendas(): Promise<void> {
    try {
      const lista = await this.sb.tiendasAprobadas();
      if (!lista.length) return;
      const guardada = sessionStorage.getItem('toolbox-tienda-id');
      const usuario = usuarioSesion();
      const duenio = usuario?.id ?? (rolSesion() === 'repuestero' ? this.api.idRepuestero : null);
      const propia = duenio ? lista.find(t => t.owner_id === duenio) : undefined;
      const elegida = lista.find(t => t.id === guardada) ?? propia ?? lista[0];
      this.aplicarTienda(elegida);
    } catch {
      // Sin tiendas aprobadas no hay mostrador operativo.
    }
  }

  private aplicarTienda(t: TiendaHabilitada): void {
    this.tienda.set(t);
    sessionStorage.setItem('toolbox-tienda-id', t.id);
    // La cola se pide para la ciudad de la tienda; el backend aplica las olas
    // (Ola 1 en su ciudad → Ola 2 corredor) sin que el vendedor lo vea.
    this.ciudadMostrador = t.city;
    // Datos de transferencia ya guardados (si los hay) precargan el formulario.
    this.bankHolder = t.bank_holder ?? '';
    this.bankAlias = t.bank_alias ?? '';
    this.bankCbu = t.bank_cbu ?? '';
  }

  ngOnDestroy(): void {
    if (this.tick) clearInterval(this.tick);
    this.desuscribir?.();
  }

  volver(): void {
    // El repuestero NO vuelve al home público (ese es el buscador del comprador):
    // desde el panel, "inicio" es SIEMPRE el resumen de SU tienda, haya rol o no
    // en la sesión (sin toolbox-rol quedaba en '/' y lo sacaba del panel).
    this.router.navigate(['/inicio-vendedor']);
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
      },
      error: err => {
        this.bankGuardando.set(false);
        this.bankExito.set(false);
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
        // En escritorio (≥1024px) la cola y el detalle van lado a lado: se
        // preselecciona la primera. En pantallas chicas el detalle es una vista
        // aparte, así que arranca en la lista y se entra con un toque.
        if (!this.elegida() && lista.length > 0 && window.innerWidth >= 1024) {
          this.elegir(lista[0]);
        }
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
    this.api.misCotizaciones(this.vendorId()).subscribe({
      next: list => this.misCotizaciones.set(list),
      error: () => {},
    });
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
  }

  /** 401 (producción con EXIGIR_JWT): la sesión demo local no lleva JWT.
   *  Se limpia el rol demo y se va al home, donde está el login de cuenta real. */
  irALogin(): void {
    setRolSesion(null);
    this.router.navigate(['/']);
  }

  elegir(s: SolicitudBackend): void {
    this.elegida.set(s);
    this.monto = null;
    this.notas = '';
    this.bulto = 'standard';
    this.quitarFoto();
    this.mensaje.set(null);
    this.api.aclaraciones(s.id).subscribe({
      next: list => this.aclaraciones.set(list),
      error: () => this.aclaraciones.set([]),
    });
    // En pantallas chicas el detalle reemplaza a la cola: arrancamos arriba.
    if (window.innerWidth < 1024) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** Cierra el detalle y vuelve a la cola de solicitudes (vista móvil/tablet). */
  cerrarDetalle(): void {
    this.elegida.set(null);
    this.monto = null;
    this.notas = '';
    this.bulto = 'standard';
    this.quitarFoto();
    this.mensaje.set(null);
    this.mostrarPregunta.set(false);
    this.aclaraciones.set([]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
    return s.items
      .map(it => it.sample_photo_url)
      .filter((u): u is string => !!u)
      .slice(0, 3);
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

  /** Bultos confirmados que salen en la próxima tanda (vínculo preparación → retiro). */
  listosParaTanda = computed(() =>
    this.cotizacionesAceptadas().filter(c => !!c.prep_confirmed_at && !c.stock_issue_reported_at).length);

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

  elegirFoto(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.fotoArchivo.set(file);
    const reader = new FileReader();
    reader.onload = () => this.fotoPreview.set(reader.result as string);
    reader.readAsDataURL(file);
  }

  quitarFoto(): void {
    this.fotoArchivo.set(null);
    this.fotoPreview.set(null);
  }

  cotizar(): void {
    const s = this.elegida();
    if (!s || !this.monto || this.monto <= 0 || !this.fotoArchivo() || this.enviando()) return;
    this.enviando.set(true);
    this.faseEnvio.set('foto');

    // La primera subida a Supabase Storage puede tardar ~20-30 s (arranque
    // frío): timeout para que el botón nunca se quede "congelado" sin salida.
    this.api.subirFoto(this.fotoArchivo()!).pipe(timeout({ first: 60_000 })).subscribe({
      next: url => {
        this.faseEnvio.set('cotizacion');
        const notaStock = this.stockMode() === 'deposito' ? 'Depósito (2 hs)' : 'En mostrador (Hoy)';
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
            this.enviando.set(false);
            this.mensaje.set('✓ Cotización enviada — el cliente la ve en vivo.');
            this.exito.set(true);
            this.monto = null;
            this.marcaRepuesto = '';
            this.notas = '';
            this.quitarFoto();
            this.cargar();
          },
          error: err => {
            this.enviando.set(false);
            this.mensaje.set(
              err?.name === 'TimeoutError'
                ? '⚠ El envío tardó más de 30 s. Volvé a intentar (la foto ya quedó subida).'
                : (err?.error?.detail ? `⚠ ${err.error.detail}` : '⚠ Error enviando la cotización.'),
            );
            this.exito.set(false);
          },
        });
      },
      error: err => {
        this.enviando.set(false);
        this.mensaje.set(
          err?.name === 'TimeoutError'
            ? '⚠ La subida de la foto tardó más de 60 s (conexión lenta). Volvé a intentar.'
            : (err?.error?.detail ? `⚠ ${err.error.detail}` : '⚠ No se pudo subir la foto.'),
        );
        this.exito.set(false);
      },
    });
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
        this.mensaje.set('Quiebre de stock informado a Administración.');
        this.exito.set(false);
        this.cargar();
      },
      error: err => {
        this.mensaje.set(`⚠ ${err?.error?.detail ?? 'No pude informar el quiebre de stock.'}`);
        this.exito.set(false);
      },
    });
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
