import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { forkJoin } from 'rxjs';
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
  PedidoBackend,
  SolicitudBackend,
  TramoEnvioBackend,
  VehiculoBackend,
  usuarioSesion,
} from '../../../application/services/demo-api.service';
import { SupabaseService } from '../../../application/services/supabase.service';
import { setRolSesion } from '../../sesion';

type TabComprador = 'cotizaciones' | 'pedidos' | 'transferencias' | 'garage' | 'permisos';
type QuoteSubView = 'requests' | 'responses' | 'accepted';
type SolicitudConOfertas = SolicitudBackend & {
  cotizaciones?: CotizacionBackend[];
  aclaraciones?: AclaracionBackend[];
};

// Consola Desktop del Comprador (estética Steve Jobs UX): sidebar focalizada,
// separación entre "Mis pedidos" (sin precios) y "Respuestas listas", filtro por auto,
// comprobantes con corte en vivo, garaje real y permisos de taller.
@Component({
  selector: 'app-comprador-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  styles: [`
    :host {
      display: block;
      width: 100%;
      min-height: 100vh;
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .buyer-card {
      background: linear-gradient(180deg, #1A1614 0%, #120F0D 100%);
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 24px 55px -16px rgba(58, 28, 12, 0.5), inset 0 1px 1px rgba(255, 255, 255, 0.12);
    }
    .sidebar-panel {
      background: linear-gradient(180deg, #151210 0%, #0E0C0A 100%);
      border-right: 1px solid rgba(255, 255, 255, 0.1);
    }
    .tabular-nums { font-variant-numeric: tabular-nums; }
  `],
  template: `
  <div class="min-h-screen w-full flex text-[#171412]">

    <!-- SIDEBAR FOCALIZADA (solo desktop >= md) -->
    <aside class="hidden md:flex w-60 xl:w-64 sticky top-0 h-screen min-h-screen overflow-y-auto shrink-0 sidebar-panel flex-col justify-between p-5 text-stone-100">
      <div class="space-y-8">
        <!-- BRAND -->
        <a href="#" (click)="irABuscar(); $event.preventDefault()" class="flex items-center gap-3 px-1 py-1 group">
          <div class="w-9 h-9 rounded-xl bg-[#1F1B18] p-1 border border-white/15 flex items-center justify-center overflow-hidden shrink-0">
            <img src="/toolboxLogo.webp" alt="Toolbox Logo" class="w-full h-full object-contain rounded-lg mix-blend-screen contrast-125 brightness-110" />
          </div>
          <div>
            <div class="text-sm font-extrabold tracking-tight text-white leading-none">Toolbox</div>
            <div class="text-[11px] text-amber-300 font-semibold mt-1">Panel Comprador</div>
          </div>
        </a>

        <!-- NAVEGACIÓN LIMPIA (4 DESTINOS CLAROS) -->
        <nav class="space-y-1.5 text-[13px] font-medium">
          <button type="button" (click)="confirmandoEnvio.set(null); tab.set('cotizaciones')"
            [class]="tab() === 'cotizaciones' ? 'w-full flex items-center justify-between px-3.5 py-3.5 rounded-xl bg-amber-400 text-[#171412] font-bold cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-3.5 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
            <span>Cotizaciones</span>
            <span [class]="tab() === 'cotizaciones' ? 'w-5 h-5 rounded-full bg-[#171412]/15 text-[#171412] text-[11px] font-extrabold flex items-center justify-center' : 'w-5 h-5 rounded-full bg-white/10 text-stone-200 text-[11px] font-bold flex items-center justify-center'">
              {{ solicitudes().length }}
            </span>
          </button>

          <button type="button" (click)="confirmandoEnvio.set(null); tab.set('pedidos')"
            [class]="tab() === 'pedidos' ? 'w-full flex items-center justify-between px-3.5 py-3.5 rounded-xl bg-amber-400 text-[#171412] font-bold cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-3.5 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
            <span>Mis pedidos</span>
            <span class="px-1.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 text-[10px] font-bold">
              {{ pedidosPendientes().length || pedidos().length }}
            </span>
          </button>

          <button type="button" (click)="confirmandoEnvio.set(null); irATransferencias()"
            [class]="tab() === 'transferencias' ? 'w-full flex items-center justify-between px-3.5 py-3.5 rounded-xl bg-amber-400 text-[#171412] font-bold cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-3.5 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
            <span>Transferencias</span>
            <span [class]="tab() === 'transferencias' ? 'px-1.5 py-0.5 rounded-full bg-[#171412]/15 text-[#171412] text-[10px] font-extrabold' : 'px-1.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 text-[10px] font-bold'">
              {{ transferencias().length }}
            </span>
          </button>

          <button type="button" (click)="tab.set('garage')"
            [class]="tab() === 'garage' ? 'w-full flex items-center justify-between px-3.5 py-3.5 rounded-xl bg-amber-400 text-[#171412] font-bold cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-3.5 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
            <span>Mi garaje</span>
            <span class="text-[11px] font-mono" [class.text-stone-900]="tab() === 'garage'" [class.text-stone-400]="tab() !== 'garage'">
              {{ vehiculos().length }}
            </span>
          </button>

          <button type="button" (click)="tab.set('permisos')"
            [class]="tab() === 'permisos' ? 'w-full flex items-center justify-between px-3.5 py-3.5 rounded-xl bg-amber-400 text-[#171412] font-bold cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-3.5 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
            <span>Permisos taller</span>
          </button>
        </nav>
      </div>

      <!-- PERFIL + SALIR -->
      <div class="space-y-3">
        <div class="flex items-center gap-3 px-2 pt-3 border-t border-white/[0.08]">
          <div class="w-8 h-8 rounded-full bg-amber-400 text-[#171412] font-bold text-xs flex items-center justify-center shrink-0">{{ iniciales }}</div>
          <div class="min-w-0">
            <div class="text-xs font-bold text-white truncate">{{ nombreUsuario }}</div>
            <div class="text-[11px] text-stone-300 truncate">Trelew · Particular</div>
          </div>
        </div>

        <button type="button" (click)="cerrarSesion()"
          class="w-full flex items-center justify-center gap-2 px-3 py-3.5 rounded-xl bg-white/[0.04] hover:bg-rose-400/15 border border-white/10 hover:border-rose-400/30 text-xs font-semibold text-stone-300 hover:text-rose-200 cursor-pointer transition">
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
            <div class="w-8 h-8 rounded-xl bg-[#171412] p-1 border border-white/15 flex items-center justify-center shrink-0">
              <img src="/toolboxLogo.webp" alt="Toolbox Logo" class="w-full h-full object-contain rounded-lg mix-blend-screen contrast-125 brightness-110" />
            </div>
            <div class="min-w-0">
              <div class="text-xs font-extrabold tracking-tight text-white uppercase leading-none">Toolbox <span class="text-amber-400">Patagonia</span></div>
              <div class="text-[10px] text-stone-400 font-mono mt-0.5">Consola Comprador</div>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button type="button" (click)="cerrarSesion()"
              class="min-h-[36px] px-3 rounded-xl bg-white/[0.06] border border-white/10 text-[11px] font-semibold text-stone-200 cursor-pointer">
              Salir
            </button>
            <div class="w-9 h-9 rounded-xl bg-amber-400 text-[#171412] font-extrabold text-xs flex items-center justify-center shadow-md" [title]="nombreUsuario">
              {{ iniciales }}
            </div>
          </div>
        </div>

        <!-- TOPBAR -->
        <header class="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div>
            <p class="text-[11px] font-bold uppercase tracking-wider text-amber-300 md:text-[#171412]/75">
              Hola, {{ primerNombre }} · {{ vehiculoActivo() ? vehiculoActivo()!.brand + ' ' + vehiculoActivo()!.model : 'Tu garaje' }}
            </p>
            <h1 class="text-xl sm:text-2xl font-extrabold tracking-tight text-white md:text-[#171412] mt-0.5">{{ tituloTab() }}</h1>
            <p class="hidden md:block text-xs text-[#171412]/80 font-medium mt-0.5">{{ subtituloTab() }}</p>
          </div>

          <div class="flex items-center gap-2.5 flex-wrap">
            @if (otroAutoConRespuestas(); as otro) {
              <button type="button" (click)="abrirRespuestasDe(otro)"
                class="px-3.5 py-2.5 sm:py-3.5 rounded-full bg-[#171412] hover:bg-[#241F1C] border border-emerald-400/50 text-xs font-bold text-white shadow-sm flex items-center gap-2 cursor-pointer transition">
                <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <span class="text-emerald-300">Otro auto:</span>
                <span>{{ nombreVehiculo(otro.vehicle_id) }} · {{ otro.cotizaciones?.length ?? 0 }} resp.</span>
              </button>
            }

            @if (vehiculos().length === 1 && vehiculoActivo()) {
              <button type="button" (click)="tab.set('garage')"
                class="hidden md:flex px-3.5 py-3.5 rounded-full bg-[#171412] hover:bg-[#241F1C] border border-white/15 text-xs font-bold text-white shadow-md items-center gap-2 cursor-pointer transition">
                <span>{{ vehiculoActivo()!.brand }} {{ vehiculoActivo()!.model }}</span>
                <span class="font-mono text-stone-400 text-[11px]">{{ vehiculoActivo()!.license_plate }}</span>
              </button>
            }

            @if (vehiculos().length > 1) {
              <div class="inline-flex p-1 rounded-full bg-[#171412] border border-white/15 shadow-md overflow-x-auto max-w-full">
                <button type="button" (click)="filtroVehiculoId.set('all')"
                  [class]="filtroVehiculoId() === 'all' ? 'px-3 sm:px-3.5 py-1.5 rounded-full bg-white/15 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap' : 'px-3 sm:px-3.5 py-1.5 rounded-full text-stone-400 hover:text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap'">
                  Todos ({{ vehiculos().length }})
                </button>
                @for (v of vehiculos(); track v.id) {
                  <button type="button" (click)="filtroVehiculoId.set(v.id)"
                    [class]="filtroVehiculoId() === v.id ? 'px-3 sm:px-3.5 py-1.5 rounded-full bg-white/15 text-amber-300 text-xs font-bold transition cursor-pointer whitespace-nowrap' : 'px-3 sm:px-3.5 py-1.5 rounded-full text-stone-400 hover:text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap'">
                    {{ v.brand }} {{ v.model }}
                  </button>
                }
              </div>
            }

            <button type="button" (click)="irABuscar()"
              class="hidden md:flex px-4 py-3.5 rounded-full bg-[#171412] hover:bg-black text-amber-400 border border-amber-400/35 text-xs font-extrabold shadow-md cursor-pointer transition items-center gap-1.5">
              <span>+</span> Solicitar repuesto
            </button>
          </div>
        </header>

        @if (mensaje()) {
          <div class="px-4 py-2.5 rounded-2xl bg-[#171412] text-xs font-mono text-emerald-300 border border-emerald-400/30 flex items-center justify-between gap-3">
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

                  <div class="flex items-center justify-center gap-3 px-4 py-2 rounded-xl bg-amber-400/15 border border-amber-400/50">
                    <span class="w-8 h-8 rounded-full bg-amber-400 text-[#171412] flex items-center justify-center text-xs font-mono font-extrabold shrink-0">2</span>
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
                          class="px-2.5 py-1 rounded-full bg-[#0E0C0A] border border-white/15 text-[11px] font-semibold text-stone-200 focus:outline-none">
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
                        [class]="'w-full text-left p-4 rounded-2xl border transition cursor-pointer ' + (lugarEnvio() === 'taller' ? 'bg-amber-400/10 border-amber-400/70' : 'bg-[#0E0C0A] border-white/[0.08] hover:border-white/20')">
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
                        [class]="'w-full text-left p-4 rounded-2xl border transition cursor-pointer ' + (lugarEnvio() === 'gps' ? 'bg-amber-400/10 border-amber-400/70' : 'bg-[#0E0C0A] border-white/[0.08] hover:border-white/20')">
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
                        [class]="'w-full text-left p-4 rounded-2xl border transition cursor-pointer ' + (lugarEnvio() === 'otro' ? 'bg-amber-400/10 border-amber-400/70' : 'bg-[#0E0C0A] border-white/[0.08] hover:border-white/20')">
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
                            class="w-full px-4 py-3 rounded-xl bg-[#0E0C0A] border border-amber-400/40 text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-amber-400" />
                        </div>
                      }
                    </div>

                    <div class="p-3.5 rounded-2xl bg-[#0E0C0A] border border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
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
                        [class]="'text-left p-3.5 rounded-2xl border transition cursor-pointer ' + (tandaElegida() === 'Hoy · Media mañana (10:30)' ? 'bg-amber-400/10 border-amber-400/70' : 'bg-[#0E0C0A]/60 border-white/[0.06] opacity-75 hover:opacity-100')">
                        <div class="text-xs font-extrabold text-stone-200">Hoy · Media mañana</div>
                        <div class="font-mono text-[11px] text-stone-300 font-bold mt-0.5">10:30 hs</div>
                        <div class="text-[10px] text-stone-400 mt-1">Solo compras hasta 09:30 hs</div>
                      </button>

                      <button type="button" (click)="tandaElegida.set('Hoy · Media tarde (16:30)')"
                        [class]="'text-left p-3.5 rounded-2xl border transition cursor-pointer ' + (tandaElegida() === 'Hoy · Media tarde (16:30)' ? 'bg-amber-400/10 border-amber-400/70' : 'bg-[#0E0C0A] border-white/[0.08] hover:border-white/20')">
                        <div class="text-xs font-extrabold text-white">Hoy · Media tarde</div>
                        <div class="font-mono text-[11px] text-amber-300 font-bold mt-0.5">16:30 hs</div>
                        <div class="text-[10px] text-emerald-300 mt-1">
                          {{ corte() ? 'Próxima salida · ' + restanteCorte() : 'Aplica a tu horario actual' }}
                        </div>
                      </button>

                      <button type="button" (click)="tandaElegida.set('Próximo día · 10:30 hs')"
                        [class]="'text-left p-3.5 rounded-2xl border transition cursor-pointer ' + (tandaElegida() === 'Próximo día · 10:30 hs' ? 'bg-amber-400/10 border-amber-400/70' : 'bg-[#0E0C0A] border-white/[0.08] hover:border-white/20')">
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

                  <div class="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#0E0C0A] border border-white/[0.08]">
                    <div class="flex -space-x-3 overflow-hidden shrink-0">
                      @if (env.oferta.item_photo_url) {
                        @for (foto of fotosDeCotizacion(env.oferta.item_photo_url); track foto) {
                          <img [src]="foto" [alt]="tituloSolicitud(env.solicitud)" class="w-16 h-16 rounded-xl object-cover border-2 border-[#0E0C0A] shadow-md" />
                        }
                      } @else {
                        <img [src]="fotoSolicitud(env.solicitud)" [alt]="tituloSolicitud(env.solicitud)" class="w-16 h-16 rounded-xl object-cover border border-white/10" />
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
                    class="w-full py-4 px-6 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-[#171412] font-extrabold text-sm shadow-xl shadow-amber-500/15 transition flex items-center justify-center gap-2 cursor-pointer">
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

                  <div class="flex items-center justify-end gap-3 px-4 py-2 rounded-xl bg-amber-400/15 border border-amber-400/50">
                    <div class="text-right min-w-0">
                      <div class="text-[10px] font-mono uppercase tracking-wider text-amber-300 font-extrabold">Paso 3 de 3 · Estás acá</div>
                      <div class="text-xs font-extrabold text-white truncate">Pago y despacho</div>
                    </div>
                    <span class="w-8 h-8 rounded-full bg-amber-400 text-[#171412] flex items-center justify-center text-xs font-mono font-extrabold shrink-0 shadow-[0_0_16px_rgba(251,191,36,0.45)]">3</span>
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
                    <div class="p-4 rounded-2xl bg-[#0E0C0A] border border-white/[0.08] space-y-3">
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
                        <span class="text-stone-400">Toolbox Patagonia S.R.L.</span>
                      </div>
                    </div>

                    <!-- Subir comprobante -->
                    <input #proofCheckout type="file" accept="image/*,.pdf" class="hidden" (change)="onArchivo($event)" />
                    <div (click)="proofCheckout.click()"
                      [class]="archivo()
                        ? 'p-5 rounded-2xl border-2 border-emerald-400/60 bg-emerald-500/10 transition cursor-pointer flex items-center justify-between gap-4'
                        : 'p-5 rounded-2xl border-2 border-dashed border-white/15 hover:border-amber-400/60 bg-[#0E0C0A] transition cursor-pointer flex items-center justify-between gap-4'">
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
                        class="mt-1.5 w-full px-4 py-2.5 rounded-xl bg-[#0E0C0A] border border-white/15 text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-amber-400" />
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

                  <div class="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#0E0C0A] border border-white/[0.08]">
                  <div class="flex -space-x-3 overflow-hidden shrink-0">
                    @if (env.oferta.item_photo_url) {
                      @for (foto of fotosDeCotizacion(env.oferta.item_photo_url); track foto) {
                        <img [src]="foto" [alt]="tituloSolicitud(env.solicitud)" class="w-16 h-16 rounded-xl object-cover border-2 border-[#0E0C0A] shadow-md" />
                      }
                    } @else {
                      <img [src]="fotoSolicitud(env.solicitud)" [alt]="tituloSolicitud(env.solicitud)" class="w-16 h-16 rounded-xl object-cover border border-white/10" />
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
                    class="w-full py-4 px-6 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-[#171412] font-extrabold text-sm shadow-xl shadow-amber-500/15 transition flex items-center justify-center gap-2 cursor-pointer">
                    <span>{{ subiendo() ? 'Enviando comprobante…' : 'Confirmar pago y despachar moto' }}</span>
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6"></path></svg>
                  </button>
                </aside>
              </div>
            </div>
            }
          } @else {
          <div class="space-y-4">

            <!-- BARRA DE TABS Y FILTROS: 1 fila limpia en móvil -->
            <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
              <!-- Estados claros en 1 sola fila horizontal -->
              <div class="flex items-center p-1 rounded-full bg-[#171412] border border-white/15 shadow-md overflow-x-auto no-scrollbar max-w-full">
                <button type="button" (click)="subVista.set('requests'); solicitudDetalleId.set(null); detalleMovilAbierto.set(false)"
                  [class]="subVista() === 'requests' ? 'shrink-0 px-3 sm:px-4 py-1.5 rounded-full bg-amber-400 text-[#171412] text-[11px] sm:text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap' : 'shrink-0 px-3 sm:px-4 py-1.5 rounded-full text-stone-300 hover:text-white text-[11px] sm:text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap'">
                  <span class="sm:hidden">Listas</span><span class="hidden sm:inline">Listas para elegir</span>
                  <span class="px-1.5 py-0.5 rounded-full font-mono text-[10px]"
                    [class]="subVista() === 'requests' ? 'bg-[#171412]/15 text-[#171412]' : 'bg-emerald-400/20 text-emerald-300'">
                    {{ solicitudesPorElegir().length }}
                  </span>
                </button>
                <button type="button" (click)="subVista.set('responses'); detalleMovilAbierto.set(false)"
                  [class]="subVista() === 'responses' ? 'shrink-0 px-3 sm:px-4 py-1.5 rounded-full bg-amber-400 text-[#171412] text-[11px] sm:text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap' : 'shrink-0 px-3 sm:px-4 py-1.5 rounded-full text-stone-300 hover:text-white text-[11px] sm:text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap'">
                  <span class="sm:hidden">En espera</span><span class="hidden sm:inline">Esperando mostradores</span>
                  <span class="px-1.5 py-0.5 rounded-full font-mono text-[10px]"
                    [class]="subVista() === 'responses' ? 'bg-[#171412]/15 text-[#171412]' : 'bg-white/10 text-stone-300'">
                    {{ solicitudesEnEspera().length }}
                  </span>
                </button>
                @if (solicitudesAceptadas().length > 0) {
                  <button type="button" (click)="subVista.set('accepted'); solicitudDetalleId.set(null); detalleMovilAbierto.set(false)"
                    [class]="subVista() === 'accepted' ? 'shrink-0 px-3 sm:px-4 py-1.5 rounded-full bg-emerald-400 text-[#171412] text-[11px] sm:text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap' : 'shrink-0 px-3 sm:px-4 py-1.5 rounded-full text-stone-300 hover:text-white text-[11px] sm:text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap'">
                    <span>Aceptadas</span>
                    <span class="px-1.5 py-0.5 rounded-full font-mono text-[10px]"
                      [class]="subVista() === 'accepted' ? 'bg-[#171412]/15 text-[#171412]' : 'bg-emerald-400/20 text-emerald-300'">
                      {{ solicitudesAceptadas().length }}
                    </span>
                  </button>
                }
              </div>

              <!-- Buscador + orden en 1 sola fila compacta -->
              <div class="flex items-center gap-2 w-full lg:w-auto">
                <div class="relative flex-1 lg:flex-initial">
                  <svg class="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                  <input type="text"
                    [ngModel]="busquedaPedido()"
                    (ngModelChange)="busquedaPedido.set($event)"
                    placeholder="Filtrar repuesto..."
                    class="w-full lg:w-52 pl-8 pr-7 py-1.5 rounded-full bg-[#171412] border border-white/15 text-xs text-white placeholder:text-stone-400 focus:outline-none focus:border-amber-400/60" />
                  @if (busquedaPedido()) {
                    <button type="button" (click)="busquedaPedido.set('')" aria-label="Limpiar búsqueda"
                      class="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white text-xs cursor-pointer">✕</button>
                  }
                </div>

                @if (subVista() === 'requests') {
                  <div class="inline-flex p-0.5 rounded-full bg-[#171412] border border-white/15 shrink-0">
                    <button type="button" (click)="ordenRespuestas.set('recientes')"
                      [class]="ordenRespuestas() === 'recientes' ? 'px-2.5 sm:px-3 py-1 rounded-full bg-white/15 text-white text-[11px] font-bold transition cursor-pointer' : 'px-2.5 sm:px-3 py-1 rounded-full text-stone-400 hover:text-white text-[11px] font-semibold transition cursor-pointer'">
                      Recientes
                    </button>
                    <button type="button" (click)="ordenRespuestas.set('menor_precio')"
                      [class]="ordenRespuestas() === 'menor_precio' ? 'px-2.5 sm:px-3 py-1 rounded-full bg-white/15 text-white text-[11px] font-bold transition cursor-pointer' : 'px-2.5 sm:px-3 py-1 rounded-full text-stone-400 hover:text-white text-[11px] font-semibold transition cursor-pointer'">
                      <span class="sm:hidden">Precio</span><span class="hidden sm:inline">Menor precio</span>
                    </button>
                  </div>
                }

                <button type="button" (click)="recargar()" title="Actualizar ahora"
                  class="hidden sm:flex px-3 py-1.5 rounded-full bg-[#171412]/85 hover:bg-[#171412] border border-white/10 text-[11px] text-emerald-300 font-medium items-center gap-1.5 cursor-pointer transition shrink-0">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  En vivo
                </button>
              </div>
            </div>

            <!-- MAESTRO-DETALLE: 6 COLS LISTA + 6 COLS DETALLE (para Listas para elegir o Aceptadas) -->
            @if (subVista() === 'requests' || subVista() === 'accepted') {
              @let listaActiva = subVista() === 'accepted' ? solicitudesAceptadasVisibles() : solicitudesConRespuestaVisibles();
              <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

                <!-- COLUMNA IZQUIERDA (6 COLS): LISTA LIMPIA Y ESCANEABLE -->
                <section [class]="'lg:col-span-6 buyer-card rounded-[1.75rem] overflow-hidden lg:max-h-[700px] text-stone-100 ' + (detalleMovilAbierto() ? 'hidden lg:flex lg:flex-col' : 'flex flex-col')">
                  <div class="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
                    <span class="text-xs font-bold uppercase tracking-wider text-stone-300">
                      {{ subVista() === 'accepted' ? 'Cotizaciones ya aceptadas' : 'Respuestas recibidas' }}
                    </span>
                    <span class="text-[11px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 px-2.5 py-0.5 rounded-full">
                      {{ listaActiva.length }} {{ subVista() === 'accepted' ? 'aceptadas' : 'con precio' }}
                    </span>
                  </div>

                  <div class="overflow-y-auto divide-y divide-white/[0.06]">
                    @if (cargando()) {
                      <div class="px-5 py-8 text-xs font-mono text-stone-300">Cargando solicitudes…</div>
                    } @else if (listaActiva.length === 0) {
                      <div class="px-5 py-8 text-xs font-mono text-stone-300">
                        {{ busquedaPedido() ? 'No encontramos cotizaciones con ese filtro.' : (subVista() === 'accepted' ? 'No tenés cotizaciones aceptadas.' : 'No tenés cotizaciones pendientes de elegir.') }}
                      </div>
                    } @else {
                      @for (s of listaActiva; track s.id) {
                        @let cant = s.cotizaciones?.length ?? 0;
                        @let ofertaMin = mejorOferta(s);
                        @let sel = solicitudDetalle()?.id === s.id;
                        @let yaAceptada = tieneAceptada(s);
                        <button type="button" (click)="abrirRespuestasDe(s)"
                          [class]="'w-full text-left px-5 py-4 flex items-center justify-between gap-3 transition cursor-pointer ' + (sel ? 'bg-amber-400/[0.09] border-l-2 border-l-amber-400' : 'hover:bg-white/[0.03]')">
                          <div class="flex items-center gap-3.5 min-w-0">
                            <img [src]="fotoSolicitud(s)" [alt]="tituloSolicitud(s)"
                              [class]="'w-11 h-11 rounded-xl object-cover border shrink-0 ' + (sel ? 'border-amber-400/50' : 'border-white/10')" />
                            <div class="min-w-0">
                              <div class="flex items-center gap-2 min-w-0">
                                <span class="text-sm font-bold text-white line-clamp-2 sm:truncate">{{ tituloSolicitud(s) }}</span>
                                @if (yaAceptada) {
                                  <span class="px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-400/35 text-emerald-300 text-[10px] font-bold shrink-0">Aceptada</span>
                                } @else if (vehiculos().length > 1) {
                                  <span class="px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/35 text-amber-300 text-[10px] font-bold shrink-0">
                                    {{ nombreVehiculo(s.vehicle_id) }}
                                  </span>
                                }
                              </div>
                              <div class="text-xs text-stone-300 mt-0.5">
                                {{ cant === 1 ? '1 respuesta' : cant + ' respuestas' }} · {{ s.created_at | date:'dd/MM HH:mm' }}
                              </div>
                            </div>
                          </div>

                          <div class="flex items-center gap-3 shrink-0">
                            @if (ofertaMin) {
                              <div class="text-right">
                                <div class="font-mono text-sm font-extrabold text-emerald-400 tabular-nums whitespace-nowrap">
                                  {{ cant > 1 ? 'Desde ' : '' }}$ {{ ofertaMin.total_amount.toLocaleString('es-AR') }}
                                </div>
                                <div class="text-[10px] text-stone-400">
                                  @if (marcaLimpia(ofertaMin.part_brand)) { {{ marcaLimpia(ofertaMin.part_brand) }} · }{{ ofertaMin.branch_city || 'Trelew' }}
                                </div>
                              </div>
                            }
                            <svg class="w-4 h-4 shrink-0" [class]="sel ? 'text-amber-400' : 'text-stone-500'" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                          </div>
                        </button>
                      }
                    }
                  </div>
                </section>

                <!-- COLUMNA DERECHA (6 COLS): DETALLE Y COMPARACIÓN DIRECTA -->
                <section [class]="'lg:col-span-6 buyer-card rounded-[1.75rem] overflow-hidden sticky top-6 text-stone-100 ' + (detalleMovilAbierto() ? 'block' : 'hidden lg:block')">
                  <button type="button" (click)="detalleMovilAbierto.set(false)"
                    class="lg:hidden w-full px-5 py-3 border-b border-white/[0.08] bg-white/[0.04] text-left text-xs font-bold text-amber-300 flex items-center gap-1.5 cursor-pointer">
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
                        <!-- Imagen principal de la opción seleccionada -->
                        <div class="flex items-center gap-4 p-4 rounded-2xl bg-[#0E0C0A] border border-white/[0.08]">
                          @if (activa.item_photo_url) {
                            <div class="flex -space-x-4 overflow-hidden shrink-0">
                              @for (foto of fotosDeCotizacion(activa.item_photo_url); track foto) {
                                <img [src]="foto" [alt]="'Foto del repuesto: ' + (marcaLimpia(activa.part_brand) || 'repuesto')" class="w-24 h-24 rounded-xl object-cover border-2 border-[#0E0C0A] shadow-md" />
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
                              [class]="'w-full text-left p-4 rounded-2xl border transition cursor-pointer flex items-center justify-between gap-4 ' + (selOferta ? 'bg-amber-400/10 border-amber-400/60' : 'bg-[#0E0C0A] border-white/[0.08] hover:border-white/20')">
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
                                    <span class="w-2 h-2 rounded-full bg-[#171412]"></span>
                                  }
                                </span>
                              </div>
                            </button>
                          }
                        </div>

                        <!-- UNA SOLA ACCIÓN PRINCIPAL -->
                        @if (activa.status === 'SUBMITTED') {
                          <button type="button" (click)="iniciarConfirmacionEnvio(det, activa)" [disabled]="aceptandoId() === activa.id"
                            class="w-full py-4 px-6 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-[#171412] font-extrabold text-sm shadow-xl shadow-amber-500/15 transition flex items-center justify-center gap-2 cursor-pointer">
                            <span>Confirmar por $ {{ activa.total_amount.toLocaleString('es-AR') }} y elegir envío</span>
                            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6"/></svg>
                          </button>
                        } @else {
                          <button type="button" (click)="irATransferenciaDeCotizacion(activa)"
                            class="w-full py-4 px-6 rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-[#171412] font-extrabold text-sm shadow-xl transition flex items-center justify-center gap-2 cursor-pointer">
                            <span>Continuar transferencia / cargar comprobante</span>
                            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6"/></svg>
                          </button>
                        }
                      </div>
                    }
                  } @else {
                    <div class="p-10 text-center text-xs font-mono text-stone-400">
                      Elegí un repuesto de la lista para ver la foto real, marca y confirmar tu compra.
                    </div>
                  }
                </section>

              </div>
            }

            <!-- SUBVISTA B: ESPERANDO MOSTRADORES -->
            @if (subVista() === 'responses') {
              <section class="buyer-card rounded-[1.75rem] overflow-hidden text-stone-100">
                <div class="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
                  <div>
                    <h2 class="text-sm font-extrabold text-white">Esperando respuesta de mostradores</h2>
                    <p class="text-xs text-stone-300 mt-0.5">Apenas un mostrador cotice con precio y foto, pasa automáticamente a "Listas para elegir".</p>
                  </div>
                  <span class="px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-xs font-mono text-stone-300 shrink-0">
                    {{ solicitudesEnEsperaVisibles().length }} en curso
                  </span>
                </div>

                <div class="divide-y divide-white/[0.06]">
                  @if (solicitudesEnEsperaVisibles().length === 0) {
                    <div class="px-6 py-8 text-xs font-mono text-stone-300">
                      {{ busquedaPedido() ? 'Sin pedidos pendientes para esa búsqueda.' : 'No tenés solicitudes esperando cotización.' }}
                    </div>
                  } @else {
                    @for (s of solicitudesEnEsperaVisibles(); track s.id) {
                      <div class="px-6 py-4 space-y-2.5 hover:bg-white/[0.03] transition">
                        <div class="flex items-center justify-between gap-3">
                          <div class="flex items-center gap-3.5 min-w-0 flex-1">
                            <img [src]="fotoSolicitud(s)" [alt]="tituloSolicitud(s)" class="w-11 h-11 rounded-xl object-cover border border-white/10 shrink-0" />
                            <div class="min-w-0">
                              <div class="flex items-center gap-2 flex-wrap">
                                <span class="text-sm font-bold text-white truncate" [title]="tituloSolicitud(s)">{{ tituloSolicitud(s) }}</span>
                                <span class="px-2 py-0.5 rounded-full bg-white/[0.08] text-stone-300 text-[10px] font-semibold">{{ nombreVehiculo(s.vehicle_id) }}</span>
                              </div>
                              <div class="text-xs text-stone-300 mt-0.5 truncate">
                                {{ (s.current_broadcast_wave ?? 1) >= 2 ? 'Red completa del corredor' : (s.origin_city ? 'Mostradores de ' + s.origin_city : 'Mostradores de tu zona') }} · {{ s.created_at | date:'dd/MM HH:mm' }}
                              </div>
                            </div>
                          </div>
                          <div class="flex items-center gap-2 shrink-0">
                            @if (s.status === 'PENDING_OWNER_APPROVAL') {
                              <button type="button" (click)="decidirListaMecanico(s, true)" class="px-3.5 py-1.5 rounded-full bg-emerald-400 text-[#171412] text-xs font-extrabold cursor-pointer">Aprobar lista</button>
                              <button type="button" (click)="decidirListaMecanico(s, false)" class="px-3.5 py-1.5 rounded-full bg-rose-500/20 text-rose-200 text-xs font-bold cursor-pointer">Rechazar</button>
                            } @else {
                              <span class="px-3.5 py-1 rounded-full bg-white/[0.06] border border-white/10 text-stone-300 text-[11px] font-semibold whitespace-nowrap">
                                En espera
                              </span>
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
                                    <input #respIn placeholder="Responder en panel…" class="px-2.5 py-1 rounded-lg bg-black/50 border border-white/15 text-xs text-white outline-none" />
                                    <button type="button" (click)="responderConsulta(s.id, ac.id, respIn.value); respIn.value = ''" class="px-3 py-1 rounded-lg bg-amber-400 text-[#171412] text-xs font-bold cursor-pointer">Enviar</button>
                                  </div>
                                }
                              </div>
                            }
                          </div>
                        }
                      </div>
                    }
                  }
                </div>
              </section>
            }
          </div>
        }

        }

        <!-- ════════════════════════════════════════════════════════════════ -->
        <!-- VISTA 2: MIS PEDIDOS                                             -->
        <!-- ════════════════════════════════════════════════════════════════ -->
        @if (tab() === 'pedidos') {
          <div class="space-y-5">
            @for (p of pedidosPendientes(); track p.id) {
              <section class="buyer-card rounded-3xl p-6 text-stone-100 space-y-4 border border-amber-400/35">
                <div class="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                      [class]="p.latest_proof_status === 'pending' ? 'bg-cyan-400/20 text-cyan-300' : p.latest_proof_status === 'rejected' ? 'bg-rose-400/20 text-rose-300' : 'bg-amber-400/15 text-amber-300'">
                      {{ p.latest_proof_status === 'pending' ? 'Comprobante en verificación' : p.latest_proof_status === 'rejected' ? 'Comprobante rechazado' : 'Pendiente de pago' }}
                    </span>
                    <h2 class="text-base font-extrabold text-white mt-1.5">Pedido #{{ p.id.slice(0, 8) }}</h2>
                    <p class="text-xs text-stone-400 mt-0.5">Transferí y cargá el comprobante antes del corte para asignar tanda.</p>
                  </div>
                  <div class="flex items-center gap-4">
                    <div class="text-xl font-extrabold font-mono text-white tabular-nums">$ {{ p.total_amount.toLocaleString('es-AR') }}</div>
                    @if (p.latest_proof_status !== 'pending') {
                      <button type="button" (click)="abrirPago(p)"
                        class="px-5 py-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-[#171412] text-xs font-extrabold cursor-pointer transition">
                        {{ abriendoId() === p.id ? 'Cerrar' : 'Cargar comprobante →' }}
                      </button>
                    }
                  </div>
                </div>

                @if (abriendoId() === p.id) {
                  <div class="p-4 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4">
                    <!-- Datos para transferir (Alias / CBU + Total) -->
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-black/35 border border-amber-400/25">
                      <div class="flex items-center justify-between gap-2">
                        <div class="min-w-0">
                          <div class="text-[10px] font-bold uppercase tracking-wider text-stone-400">Alias para transferir</div>
                          <div class="text-xs font-mono font-bold text-white truncate">{{ aliasCbu.alias }}</div>
                        </div>
                        <button type="button" (click)="copiarDato('alias', aliasCbu.alias)"
                          class="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-amber-300 cursor-pointer shrink-0">
                          {{ datoCopiado() === 'alias' ? '✓ Copiado' : 'Copiar' }}
                        </button>
                      </div>
                      <div class="flex items-center justify-between gap-2">
                        <div class="min-w-0">
                          <div class="text-[10px] font-bold uppercase tracking-wider text-stone-400">CBU</div>
                          <div class="text-xs font-mono font-bold text-white truncate">{{ aliasCbu.cbu }}</div>
                        </div>
                        <button type="button" (click)="copiarDato('cbu', aliasCbu.cbu)"
                          class="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-amber-300 cursor-pointer shrink-0">
                          {{ datoCopiado() === 'cbu' ? '✓ Copiado' : 'Copiar' }}
                        </button>
                      </div>
                      <div class="sm:text-right">
                        <div class="text-[10px] font-bold uppercase tracking-wider text-stone-400">Total a transferir</div>
                        <div class="text-base font-mono font-extrabold text-emerald-300 tabular-nums">$ {{ totalAPagar(p).toLocaleString('es-AR') }}</div>
                      </div>
                    </div>

                    <div class="flex flex-wrap items-center gap-3">
                      <label class="text-xs text-stone-300 font-semibold">Ciudad de entrega:</label>
                      <select [value]="ciudadPago()" (change)="cambiarCiudad($any($event.target).value)"
                        class="px-3 py-1.5 rounded-xl bg-[#1F1B18] border border-white/15 text-xs text-white outline-none">
                        <option value="Trelew">Trelew</option>
                        <option value="Puerto Madryn">Puerto Madryn</option>
                        <option value="Comodoro Rivadavia">Comodoro Rivadavia</option>
                        <option value="Rawson">Rawson</option>
                        <option value="Gaiman">Gaiman</option>
                      </select>
                      @if (corte()) {
                        <span class="text-xs font-mono text-amber-300">Próxima salida: {{ corte()!.windowLabel }} · cierra en {{ restanteCorte() }}</span>
                      }
                    </div>
                    @if (arancelActual()) {
                      <p class="text-xs font-mono text-stone-300">Arancel tramo: $ {{ arancelActual()!.total.toLocaleString('es-AR') }} · Total a transferir: <strong class="text-white">$ {{ totalAPagar(p).toLocaleString('es-AR') }}</strong></p>
                    }
                    <div class="flex flex-wrap items-center gap-3">
                      <input type="file" accept="image/*" (change)="onArchivo($event)" class="text-xs text-stone-300" />
                      <input [value]="referencia()" (input)="referencia.set($any($event.target).value)" placeholder="N° operación / referencia" class="px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white outline-none" />
                      <button type="button" (click)="enviarComprobante(p)" [disabled]="subiendo() || !archivo()"
                        class="px-4 py-2 rounded-full bg-emerald-400 disabled:opacity-40 text-[#171412] text-xs font-extrabold cursor-pointer">
                        {{ subiendo() ? 'Subiendo…' : 'Enviar comprobante' }}
                      </button>
                    </div>
                    @if (errorPago()) {
                      <p class="text-xs font-mono text-rose-300">{{ errorPago() }}</p>
                    }
                  </div>
                }
              </section>
            }

            <section class="buyer-card rounded-3xl overflow-hidden text-stone-100">
              <div class="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
                <h3 class="text-sm font-bold text-white">Historial de pedidos acreditados</h3>
                <span class="text-xs text-stone-400">{{ pedidosAcreditados().length }} entregas</span>
              </div>
              <div class="divide-y divide-white/[0.06] text-xs">
                @if (pedidosAcreditados().length === 0) {
                  <div class="px-6 py-6 font-mono text-stone-400">Todavía no tenés pedidos acreditados.</div>
                } @else {
                  @for (p of pedidosAcreditados(); track p.id) {
                    <div class="px-6 py-4 space-y-2">
                      <div class="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <div class="text-sm font-bold text-white">Pedido #{{ p.id.slice(0, 8) }}</div>
                          <div class="text-stone-400 mt-0.5">{{ p.status === 'delivered' ? 'Entregado · Conformidad sin devolución' : 'Acreditado · En tanda de despacho' }}</div>
                        </div>
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="font-mono font-bold text-emerald-300 text-sm tabular-nums mr-2">$ {{ p.total_amount.toLocaleString('es-AR') }}</span>
                          <button type="button" (click)="verTimeline(p)" class="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white font-semibold cursor-pointer">Seguimiento</button>
                          <button type="button" (click)="autorizarReceptorPedido(p)" class="px-3 py-1.5 rounded-full bg-amber-400/15 text-amber-300 font-semibold cursor-pointer">Receptor</button>
                          <button type="button" (click)="verConstanciaInterna(p)" class="px-3 py-1.5 rounded-full bg-emerald-400/15 text-emerald-300 font-semibold cursor-pointer">Constancia</button>
                          <button type="button" (click)="solicitarReembolso(p)" class="px-3 py-1.5 rounded-full bg-rose-500/15 text-rose-300 font-semibold cursor-pointer">Reembolso</button>
                        </div>
                      </div>
                      @if (timelineAbierta() === p.id) {
                        <div class="pl-3 border-l border-cyan-400/30 space-y-1">
                          @for (e of eventos()[p.id] ?? []; track e.id) {
                            <p class="text-[11px] font-mono text-stone-300">{{ e.created_at | date:'dd/MM HH:mm' }} · {{ e.event_type }}</p>
                          }
                        </div>
                      }
                    </div>
                  }
                }
              </div>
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
              <div class="inline-flex flex-wrap p-1 rounded-full bg-[#171412] border border-white/15 shadow-md gap-1">
                <button type="button" (click)="filtroTransferencia.set('all')"
                  [ngClass]="filtroTransferencia() === 'all' ? 'bg-white text-[#171412] font-extrabold' : 'text-stone-300 hover:text-white font-bold'"
                  class="min-h-[44px] px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 cursor-pointer transition">
                  Todos ({{ transferenciasPorBusqueda().length }})
                </button>
                <button type="button" (click)="filtroTransferencia.set('accepted')"
                  [ngClass]="filtroTransferencia() === 'accepted' ? 'bg-white text-[#171412] font-extrabold' : 'text-stone-300 hover:text-white font-bold'"
                  class="min-h-[44px] px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 cursor-pointer transition">
                  <span class="w-2 h-2 rounded-full bg-sky-400"></span> Aceptados ({{ conteoTransferencia('accepted') }})
                </button>
                <button type="button" (click)="filtroTransferencia.set('checking')"
                  [ngClass]="filtroTransferencia() === 'checking' ? 'bg-white text-[#171412] font-extrabold' : 'text-stone-300 hover:text-white font-bold'"
                  class="min-h-[44px] px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 cursor-pointer transition">
                  <span class="w-2 h-2 rounded-full bg-amber-400"></span> Sin aprobar ({{ conteoTransferencia('checking') }})
                </button>
                <button type="button" (click)="filtroTransferencia.set('verified')"
                  [ngClass]="filtroTransferencia() === 'verified' ? 'bg-white text-[#171412] font-extrabold' : 'text-stone-300 hover:text-white font-bold'"
                  class="min-h-[44px] px-4 py-2 rounded-full text-xs inline-flex items-center gap-1.5 cursor-pointer transition">
                  <span class="w-2 h-2 rounded-full bg-emerald-400"></span> Aprobados ({{ conteoTransferencia('verified') }})
                </button>
              </div>

              <div class="relative">
                <svg class="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                <input type="text" [value]="busquedaTransferencia()" (input)="busquedaTransferencia.set($any($event.target).value)"
                  placeholder="Filtrar repuesto..."
                  aria-label="Filtrar transferencias por repuesto o código"
                  class="pl-10 pr-4 min-h-[44px] py-2 rounded-full bg-[#171412] border border-white/15 text-xs text-white placeholder:text-stone-400 focus:outline-none focus:border-amber-400 w-56" />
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
                        <button type="button" (click)="seleccionarTransferencia(p)"
                          [ngClass]="transferenciaSel()?.id === p.id ? 'bg-white/[0.09] border-l-2 border-l-amber-400' : 'hover:bg-white/[0.04]'"
                          class="w-full text-left px-5 py-4 flex items-center justify-between gap-4 cursor-pointer transition">
                          <div class="flex items-center gap-4 min-w-0 flex-1">
                            @if (fotoTransferencia(p); as foto) {
                              <img [src]="foto" [alt]="tituloTransferencia(p)"
                                [ngClass]="transferenciaSel()?.id === p.id ? 'border-amber-400' : 'border-white/15'"
                                class="w-14 h-14 rounded-2xl object-cover border shrink-0" />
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
                        <span class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold bg-sky-400 text-[#171412]">✓</span>
                        <span class="text-sm font-bold text-white">Aceptado</span>
                      </div>
                      <div class="flex-1 h-0.5 mx-2" [ngClass]="estadoTransferencia(p) !== 'accepted' ? 'bg-amber-400/70' : 'bg-white/10'"></div>
                      <div class="flex items-center gap-2.5">
                        <span class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold"
                          [ngClass]="estadoTransferencia(p) === 'verified' ? 'bg-emerald-400 text-[#171412]' : estadoTransferencia(p) === 'checking' ? 'bg-amber-400 text-[#171412]' : 'bg-white/10 text-stone-400'">
                          {{ estadoTransferencia(p) === 'verified' ? '✓' : '2' }}
                        </span>
                        <span class="text-sm font-bold" [ngClass]="estadoTransferencia(p) !== 'accepted' ? 'text-white' : 'text-stone-400'">Transferido</span>
                      </div>
                      <div class="flex-1 h-0.5 mx-2" [ngClass]="estadoTransferencia(p) === 'verified' ? 'bg-emerald-400/70' : 'bg-white/10'"></div>
                      <div class="flex items-center gap-2.5">
                        <span class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold"
                          [ngClass]="estadoTransferencia(p) === 'verified' ? 'bg-emerald-400 text-[#171412]' : 'bg-white/10 text-stone-400'">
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
                        class="w-full min-h-[56px] py-4 px-6 rounded-2xl bg-white hover:bg-stone-100 text-[#171412] font-extrabold text-base transition flex items-center justify-center gap-2 shadow-lg cursor-pointer">
                        <span>Ver comprobante de transferencia</span>
                        <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6"></path></svg>
                      </a>
                    } @else {
                      <button type="button" (click)="accionTransferencia(p)"
                        [ngClass]="estadoTransferencia(p) === 'checking' ? 'bg-white hover:bg-stone-100' : 'bg-amber-400 hover:bg-amber-300'"
                        class="w-full min-h-[56px] py-4 px-6 rounded-2xl text-[#171412] font-extrabold text-base transition flex items-center justify-center gap-2 shadow-lg cursor-pointer">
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
          <div class="space-y-4">
            @for (v of vehiculos(); track v.id; let idx = $index) {
              <section class="buyer-card rounded-3xl p-6 text-stone-100 flex flex-wrap items-center justify-between gap-4">
                <div class="flex items-center gap-4">
                  <img src="/img/veh-passat.jpg" [alt]="v.brand + ' ' + v.model" class="w-20 h-14 rounded-2xl object-cover border border-white/15" />
                  <div>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold"
                      [class]="idx === 0 ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/10 text-stone-300'">
                      {{ idx === 0 ? 'Vehículo activo' : 'Registrado' }}
                    </span>
                    <h2 class="text-lg font-extrabold text-white mt-1">{{ v.brand }} {{ v.model }} ({{ v.year }})</h2>
                    <p class="text-xs text-stone-400 font-mono">{{ v.license_plate }} · {{ v.vin || 'Sin VIN' }} · {{ v.engine_details || 'Motor verificado' }}</p>
                  </div>
                </div>
                <button type="button" (click)="irABuscar()" class="px-4 py-2 rounded-full bg-amber-400 text-[#171412] text-xs font-extrabold cursor-pointer">
                  Solicitar repuesto →
                </button>
              </section>
            }

            <!-- MANTENIMIENTO PREVENTIVO DEL AUTO ACTIVO -->
            @if (vehiculoActivo(); as auto) {
              <section class="buyer-card rounded-3xl p-6 text-stone-100 space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div class="text-[11px] font-bold uppercase tracking-wider text-amber-300">Mantenimiento preventivo</div>
                    <h3 class="text-base font-extrabold text-white mt-0.5">{{ auto.brand }} {{ auto.model }} · {{ auto.license_plate }}</h3>
                  </div>
                  <button type="button" (click)="irABuscar()"
                    class="px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-bold text-amber-300 cursor-pointer transition">
                    + Solicitar repuesto
                  </button>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div class="p-4 rounded-2xl bg-rose-500/10 border border-rose-400/30 space-y-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-sm font-bold text-white flex items-center gap-2">
                        <span class="w-2 h-2 rounded-full bg-rose-400"></span>
                        Distribución · toca a los 120.000 km
                      </span>
                      <span class="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200 text-[10px] font-extrabold uppercase">Urgente</span>
                    </div>
                    <p class="text-xs text-stone-300">{{ auto.brand }} {{ auto.model }} · Kit correa + tensor · alerta desde los 115.000 km</p>
                  </div>

                  <div class="p-4 rounded-2xl bg-amber-400/10 border border-amber-400/30 space-y-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-sm font-bold text-white flex items-center gap-2">
                        <span class="w-2 h-2 rounded-full bg-amber-400"></span>
                        Cambio de aceite · vence a los 80.000 km
                      </span>
                      <span class="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 text-[10px] font-extrabold uppercase">Pronto</span>
                    </div>
                    <p class="text-xs text-stone-300">Sintético 5W-40 + filtro · último cambio hace 3.500 km</p>
                  </div>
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
                  <select #vehSel class="px-3 py-2 rounded-xl bg-[#1F1B18] border border-white/15 text-xs text-white outline-none">
                    @for (v of vehiculos(); track v.id) {
                      <option [value]="v.id">{{ v.license_plate }} · {{ v.brand }} {{ v.model }}</option>
                    }
                  </select>
                  <select #mecSel class="px-3 py-2 rounded-xl bg-[#1F1B18] border border-white/15 text-xs text-white outline-none">
                    @for (m of mecanicos(); track m.id) {
                      <option [value]="m.id">{{ m.full_name }}{{ m.business_name ? ' (' + m.business_name + ')' : '' }}</option>
                    }
                  </select>
                  <button type="button" (click)="habilitarMecanico(vehSel.value, mecSel.value)"
                    class="px-5 py-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-[#171412] text-xs font-extrabold cursor-pointer transition">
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
                  <button type="button" (click)="revocarPermiso(auth.id)" class="px-4 py-2 rounded-full bg-rose-500/20 text-rose-200 border border-rose-500/40 text-xs font-bold cursor-pointer">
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
        <div class="fixed inset-0 z-[90] overflow-y-auto" style="background:radial-gradient(120% 90% at 50% -10%, #DDA072 0%, #CE8E5E 45%, #BD7C4D 100%)">
          <div class="min-h-full max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">

            <!-- Barra superior: volver + identificación -->
            <div class="flex flex-wrap items-center justify-between gap-3">
              <button type="button" (click)="cerrarSeguimiento()"
                class="min-h-[44px] px-5 py-3 rounded-full bg-[#171412] hover:bg-[#241F1C] text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer transition border border-white/15 shadow-lg">
                <span aria-hidden="true">←</span>
                <span>Volver a Transferencias</span>
              </button>
              <div class="flex flex-wrap items-center gap-2">
                <span class="px-3.5 py-2 rounded-full bg-[#171412] text-emerald-300 text-[11px] font-mono font-bold border border-emerald-400/40 shadow">✓ Pago acreditado</span>
                <span class="px-3.5 py-2 rounded-full bg-[#171412] text-amber-300 text-[11px] font-mono font-bold border border-amber-400/40 shadow">#TB-{{ seg.id.slice(0, 4).toUpperCase() }}</span>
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
                <p class="text-[11px] font-mono text-[#4A3120] px-1 leading-relaxed">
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
                          [class]="etiquetaTramo(t, i + 1).hecho ? 'bg-emerald-400 text-[#171412]' : etiquetaTramo(t, i + 1).enCurso ? 'bg-amber-400 text-[#171412]' : 'bg-white/10 text-stone-300'">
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
        <div class="fixed inset-0 z-[95] overflow-y-auto" style="background:radial-gradient(ellipse 95% 85% at 50% 20%, #DDA072 0%, #CE8E5E 50%, #BD7C4D 100%)">

          <!-- Header minimalista -->
          <header class="w-full px-4 sm:px-8 pt-6 pb-3">
            <div class="max-w-[860px] mx-auto flex items-center justify-between gap-3">
              <button type="button" (click)="volverComprobanteCheckout()"
                class="min-h-[44px] px-4 py-3 rounded-full bg-[#171412] hover:bg-black text-stone-200 hover:text-white border border-white/15 text-xs font-bold transition flex items-center gap-1.5 shadow-md cursor-pointer">
                <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"></path></svg>
                <span>Pago</span>
              </button>
              <div class="flex items-center gap-2.5">
                <div class="w-9 h-9 rounded-xl bg-[#171412] p-1 border border-white/15 flex items-center justify-center overflow-hidden shrink-0">
                  <img src="/toolboxLogo.webp" alt="Toolbox Logo" class="w-full h-full object-contain rounded-lg mix-blend-screen contrast-125 brightness-110" />
                </div>
                <span class="text-sm font-extrabold text-[#171412] tracking-tight">Toolbox Patagonia</span>
              </div>
              @if (vehiculoActivo(); as auto) {
                <div class="hidden sm:flex px-3.5 py-2 rounded-full bg-[#171412] border border-white/15 text-[11px] font-mono font-bold text-stone-200 shadow-md">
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
                    @if (co.foto) {
                      <img [src]="co.foto" [alt]="co.titulo" class="w-14 h-14 rounded-xl object-cover border border-white/15 shrink-0" />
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
                  class="w-full sm:flex-1 min-h-[48px] py-4 px-6 rounded-2xl bg-amber-400 hover:bg-amber-300 text-[#171412] font-extrabold text-base shadow-xl shadow-amber-500/15 transition flex items-center justify-center gap-2 cursor-pointer">
                  <span>Ver estado en Transferencias</span>
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6"></path></svg>
                </button>
                <!-- Seguimiento bloqueado hasta que el administrador apruebe la transferencia -->
                <div class="w-full sm:w-auto min-h-[48px] py-4 px-6 rounded-2xl bg-white/[0.05] border border-dashed border-white/20 text-stone-400 font-bold text-base flex items-center justify-center gap-2 select-none"
                  role="status" aria-disabled="true">
                  <svg class="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path></svg>
                  <span>Seguimiento al aprobarse el pago</span>
                </div>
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
    <nav class="max-w-md mx-auto rounded-full bg-[#121110]/95 backdrop-blur-xl border border-white/15 shadow-2xl px-1.5 pt-1.5 pb-1 flex items-center justify-between gap-0.5 text-white" aria-label="Navegación comprador">
      <button type="button" (click)="confirmandoEnvio.set(null); detalleMovilAbierto.set(false); tab.set('cotizaciones')"
        class="flex-1 min-w-0 py-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition"
        [class]="tab() === 'cotizaciones' ? 'text-amber-400 font-bold bg-white/[0.08]' : 'text-stone-300'">
        <span class="relative inline-flex mt-0.5">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2"></path></svg>
          @if (solicitudesPorElegir().length) {
            <span class="absolute -top-2 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-amber-400 text-[#171412] text-[8.5px] font-black leading-[14px] text-center ring-1 ring-[#121110]">{{ solicitudesPorElegir().length }}</span>
          }
        </span>
        <span class="text-[9.5px] leading-none whitespace-nowrap">Cotizar</span>
      </button>

      <button type="button" (click)="confirmandoEnvio.set(null); tab.set('garage')"
        class="flex-1 min-w-0 py-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition"
        [class]="tab() === 'garage' ? 'text-amber-400 font-bold bg-white/[0.08]' : 'text-stone-300'">
        <svg class="w-4 h-4 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M8 17h8M5 11l1.5-4.5A2 2 0 018.4 5h7.2a2 2 0 011.9 1.5L19 11M4 11h16v6a1 1 0 01-1 1h-1a1 1 0 01-1-1v-1H7v1a1 1 0 01-1 1H5a1 1 0 01-1-1v-6z"></path></svg>
        <span class="text-[9.5px] leading-none whitespace-nowrap">Garaje</span>
      </button>

      <button type="button" (click)="irABuscar()"
        class="px-3.5 py-1.5 rounded-full bg-amber-400 text-[#171412] font-extrabold flex flex-col items-center justify-center gap-0.5 shadow-lg cursor-pointer active:scale-95 transition shrink-0">
        <span class="text-sm leading-none font-black">+</span>
        <span class="text-[9.5px] leading-none whitespace-nowrap">Solicitar</span>
      </button>

      <button type="button" (click)="confirmandoEnvio.set(null); tab.set('transferencias')"
        class="flex-1 min-w-0 py-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition"
        [class]="tab() === 'transferencias' ? 'text-amber-400 font-bold bg-white/[0.08]' : 'text-stone-300'">
        <span class="relative inline-flex mt-0.5">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"></path></svg>
          @if (conteoTransferencia('accepted') + conteoTransferencia('checking') > 0) {
            <span class="absolute -top-2 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-emerald-400 text-[#171412] text-[8.5px] font-black leading-[14px] text-center ring-1 ring-[#121110]">{{ conteoTransferencia('accepted') + conteoTransferencia('checking') }}</span>
          }
        </span>
        <span class="text-[9.5px] leading-none whitespace-nowrap">Pagos</span>
      </button>

      <button type="button" (click)="confirmandoEnvio.set(null); tab.set('pedidos')"
        class="flex-1 min-w-0 py-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition"
        [class]="tab() === 'pedidos' ? 'text-amber-400 font-bold bg-white/[0.08]' : 'text-stone-300'">
        <span class="relative inline-flex mt-0.5">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10"></path></svg>
          @if (pedidosPendientes().length) {
            <span class="absolute -top-2 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-amber-400 text-[#171412] text-[8.5px] font-black leading-[14px] text-center ring-1 ring-[#121110]">{{ pedidosPendientes().length }}</span>
          }
        </span>
        <span class="text-[9.5px] leading-none whitespace-nowrap">Pedidos</span>
      </button>
    </nav>
  </div>
  `,
})
export class CompradorPanelComponent implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly api = inject(DemoApiService);
  private readonly sb = inject(SupabaseService);
  private desuscribir?: () => void;
  private tick?: ReturnType<typeof setInterval>;
  private refresco?: ReturnType<typeof setInterval>;

  private readonly sesion = usuarioSesion();
  readonly nombreUsuario = this.sesion?.nombre ?? 'Lucas Rodríguez';
  readonly primerNombre = this.nombreUsuario.split(/\s+/)[0] || 'Lucas';
  readonly iniciales = (this.sesion?.nombre ?? 'LR')
    .split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase() ?? '').join('') || 'LR';

  tab = signal<TabComprador>('cotizaciones');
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

  otroAutoConRespuestas = computed(() => {
    const activo = this.vehiculoActivo()?.id;
    return this.solicitudes().find(s => s.vehicle_id !== activo && (s.cotizaciones?.length ?? 0) > 0) ?? null;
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
  fotoTransferencia(p: PedidoBackend): string | null {
    const s = this.solicitudDePedido(p);
    if (!s) return null;
    const of = (s.cotizaciones ?? []).find(c => c.id === p.vendor_quote_id) ?? this.ofertaActivaDetalle(s);
    return of?.item_photo_url || this.fotoSolicitud(s);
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
    this.tramosSeg.set(legs ?? []);
    this.segCargando.set(false);
    this.segActualizado.set(Date.now());
    this.actualizarMarcadorSeguimiento(false);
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
      est.textContent = '.leaflet-tooltip.tbx-tip{background:rgba(23,20,18,.92);border:1px solid rgba(255,255,255,.18);color:#E7E5E4;font-family:JetBrains Mono,monospace;font-size:10px;padding:3px 9px;border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.45)}.leaflet-tooltip.tbx-tip::before{display:none}.leaflet-touch .leaflet-bar a,.leaflet-bar a,.leaflet-bar a:hover{width:44px !important;height:44px !important;line-height:44px !important;font-size:17px}.leaflet-bar{border-radius:14px;overflow:hidden;box-shadow:0 6px 18px rgba(0,0,0,.35)}.leaflet-control-attribution{font-size:10px;background:rgba(255,255,255,.85)}';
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
      html: '<div style="width:34px;height:34px;border-radius:9999px;background:#171412;border:2px solid #C88E62;color:#F5D9BE;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:12px;font-family:JetBrains Mono,monospace;box-shadow:0 6px 18px rgba(0,0,0,.45)">OR</div>',
      iconSize: [34, 34], iconAnchor: [17, 17],
    });
    L.marker(ruta[0], { icon: iconoOrigen }).addTo(mapa)
      .bindTooltip('Origen: Trelew (hub de salida)', { permanent: true, direction: 'bottom', className: 'tbx-tip' });

    // Destino
    const iconoDest = L.divIcon({
      className: '',
      html: '<div style="width:36px;height:36px;border-radius:9999px;background:#171412;border:2px solid #34D399;color:#34D399;display:flex;align-items:center;justify-content:center;font-size:16px;box-shadow:0 6px 18px rgba(0,0,0,.45)">📍</div>',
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
    cotizaciones: 'Incluye respuestas de todos los autos de tu garaje.',
    pedidos: 'Comprobantes pendientes y seguimiento de entregas.',
    transferencias: 'Revisá tus pedidos aceptados, comprobantes en validación y pagos aprobados.',
    garage: 'Tus vehículos guardados y mantenimiento preventivo.',
    permisos: 'Controlá qué mecánico puede pedir cotizaciones por tu auto.',
  }[this.tab()]));

  ngOnInit(): void {
    this.recargar();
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
        this.solicitudes.set(solicitudes.map(s => ({
          ...s,
          cotizaciones: porSolicitud.get(s.id) ?? [],
        })));
        this.cargando.set(false);
        // El refresco automático sólo busca pedidos y cotizaciones. Las
        // consultas del mecánico se cargan en la carga completa o al volver
        // a entrar, para no repetir una llamada por pedido cada 15 s.
        if (!silencioso) {
          solicitudes.forEach(s => {
            this.api.aclaraciones(s.id).subscribe({
              next: acl => this.solicitudes.update(arr => arr.map(x => x.id === s.id ? { ...x, aclaraciones: acl } : x)),
              error: () => {},
            });
          });
        }
      },
      error: () => this.cargando.set(false),
    });
    if (!silencioso) {
      this.api.pedidos(this.api.idComprador).subscribe({
        next: p => {
          this.pedidos.set(p);
          // Si está abierta la sección Transferencias, traer el timeline de la
          // orden seleccionada cuando todavía no esté en caché.
          if (this.tab() === 'transferencias') this.cargarEventosTransferencia();
        },
        error: () => {},
      });
      this.api.garaje(this.api.idComprador).subscribe({ next: v => this.vehiculos.set(v), error: () => {} });
      this.api.mecanicos().subscribe({ next: m => this.mecanicos.set(m), error: () => {} });
      this.api.autorizacionesMecanico({ ownerId: this.api.idComprador }).subscribe({ next: a => this.autorizaciones.set(a), error: () => {} });
    }
  }

  nombreVehiculo(vehicleId: string): string {
    if (!vehicleId) return 'Sin vehículo asignado';
    const v = this.vehiculos().find(x => x.id === vehicleId);
    return v ? `${v.brand} ${v.model} (${v.license_plate})` : 'Sin vehículo asignado';
  }

  tituloSolicitud(s: SolicitudBackend): string {
    return s.items[0]?.part_name || 'Repuesto solicitado';
  }

  fotoSolicitud(s: SolicitudBackend): string {
    const u = s.items.find(i => i.sample_photo_url)?.sample_photo_url;
    if (u) return u;
    const n = this.tituloSolicitud(s).toLowerCase();
    if (n.includes('filtro')) return '/img/vendedor-filtro.jpg';
    if (n.includes('disco')) return '/img/vendedor-discos.jpg';
    if (n.includes('kit') || n.includes('distribuci')) return '/img/vendedor-kit.jpg';
    return '/img/vendedor-pastillas.jpg';
  }

  abrirPrimeraRespuesta(): void {
    const first = this.solicitudesConRespuesta()[0];
    if (first) {
      this.solicitudDetalleId.set(first.id);
      const aceptada = (first.cotizaciones ?? []).find(c => c.status === 'ACCEPTED');
      this.cotizacionElegidaId.set(aceptada?.id ?? this.cotizacionesOrdenadas(first)[0]?.id ?? null);
    }
    this.subVista.set('responses');
  }

  abrirRespuestasDe(s: SolicitudConOfertas): void {
    this.solicitudDetalleId.set(s.id);
    const aceptada = (s.cotizaciones ?? []).find(c => c.status === 'ACCEPTED');
    this.cotizacionElegidaId.set(aceptada?.id ?? this.cotizacionesOrdenadas(s)[0]?.id ?? null);
    this.tab.set('cotizaciones');
    this.subVista.set(aceptada ? 'accepted' : 'requests');
    this.detalleMovilAbierto.set(true);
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

  confirmandoEnvio = signal<{ solicitud: SolicitudConOfertas; oferta: CotizacionBackend } | null>(null);
  /** Pantalla "¡Listo! Recibimos tu comprobante" con los datos reales del envío. */
  checkoutConfirmado = signal<{
    orden: PedidoBackend;
    titulo: string;
    foto: string | null;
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
              foto: env ? env.oferta.item_photo_url || this.fotoSolicitud(env.solicitud) : null,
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
      next: () => this.mensaje.set('✓ Solicitud de reembolso enviada a Administración.'),
    });
  }

  habilitarMecanico(vehicleId: string, mechanicId: string): void {
    this.api.otorgarAutorizacion({ vehicleId, ownerId: this.api.idComprador, mechanicId, hours: 72 }).subscribe({
      next: () => {
        this.mensaje.set('✓ Permiso temporal habilitado por 72 horas.');
        this.recargar();
      },
    });
  }

  revocarPermiso(authId: string): void {
    this.api.revocarAutorizacion(authId, this.api.idComprador).subscribe({
      next: () => {
        this.mensaje.set('Permiso revocado.');
        this.recargar();
      },
    });
  }

  irABuscar(): void {
    this.router.navigate(['/que-necesitas']);
  }

  cerrarSesion(): void {
    setRolSesion(null);
    sessionStorage.removeItem('toolbox-usuario');
    void this.sb.cerrarSesion();
    this.router.navigate(['/']);
  }

  fotosDeCotizacion(url: string | null): string[] {
    if (!url) return [];
    return url.split(',');
  }
}
