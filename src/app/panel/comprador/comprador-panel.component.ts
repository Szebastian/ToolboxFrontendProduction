import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { forkJoin } from 'rxjs';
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
  VehiculoBackend,
  usuarioSesion,
} from '../../../application/services/demo-api.service';
import { SupabaseService } from '../../../application/services/supabase.service';
import { setRolSesion } from '../../sesion';

type TabComprador = 'cotizaciones' | 'pedidos' | 'garage' | 'permisos';
type QuoteSubView = 'requests' | 'responses';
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
      background: #171412;
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow:
        0 24px 60px -15px rgba(92, 45, 25, 0.38),
        0 12px 28px rgba(0, 0, 0, 0.24),
        inset 0 1px 1px rgba(255, 255, 255, 0.14);
    }
    .tabular-nums { font-variant-numeric: tabular-nums; }
  `],
  template: `
  <div class="min-h-screen w-full flex text-[#171412]">

    <!-- SIDEBAR FOCALIZADA (1 TAREA POR PESTAÑA) -->
    <aside class="w-60 xl:w-64 md:sticky md:top-0 md:h-screen shrink-0 bg-[#171412]/95 backdrop-blur-2xl border-r border-black/15 flex flex-col justify-between p-6 text-stone-100">
      <div class="space-y-8">
        <!-- BRAND -->
        <a href="#" (click)="irABuscar(); $event.preventDefault()" class="flex items-center gap-3 px-1 group">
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
          <button type="button" (click)="tab.set('cotizaciones')"
            [class]="tab() === 'cotizaciones' ? 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-amber-400 text-[#171412] font-bold cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
            <span>Cotizaciones</span>
            <span [class]="tab() === 'cotizaciones' ? 'w-5 h-5 rounded-full bg-[#171412]/15 text-[#171412] text-[11px] font-extrabold flex items-center justify-center' : 'w-5 h-5 rounded-full bg-white/10 text-stone-200 text-[11px] font-bold flex items-center justify-center'">
              {{ solicitudes().length }}
            </span>
          </button>

          <button type="button" (click)="tab.set('pedidos')"
            [class]="tab() === 'pedidos' ? 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-amber-400 text-[#171412] font-bold cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
            <span>Mis pedidos</span>
            <span class="px-1.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 text-[10px] font-bold">
              {{ pedidosPendientes().length || pedidos().length }}
            </span>
          </button>

          <button type="button" (click)="tab.set('garage')"
            [class]="tab() === 'garage' ? 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-amber-400 text-[#171412] font-bold cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
            <span>Mi garaje</span>
            <span class="text-[11px] font-mono" [class.text-stone-900]="tab() === 'garage'" [class.text-stone-400]="tab() !== 'garage'">
              {{ vehiculos().length }}
            </span>
          </button>

          <button type="button" (click)="tab.set('permisos')"
            [class]="tab() === 'permisos' ? 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-amber-400 text-[#171412] font-bold cursor-pointer' : 'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-stone-300 hover:bg-white/[0.06] hover:text-white transition cursor-pointer'">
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
            <div class="text-[11px] text-stone-400 truncate">Trelew · Particular</div>
          </div>
        </div>

        <button type="button" (click)="cerrarSesion()"
          class="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-rose-400/15 border border-white/10 hover:border-rose-400/30 text-xs font-semibold text-stone-300 hover:text-rose-200 cursor-pointer transition">
          <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"></path>
          </svg>
          <span>Cerrar sesión</span>
        </button>
      </div>
    </aside>

    <!-- ÁREA PRINCIPAL -->
    <div class="flex-1 flex flex-col min-w-0">
      <main class="flex-1 px-8 lg:px-10 py-7 space-y-6 max-w-6xl w-full mx-auto">

        <!-- TOPBAR -->
        <header class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 class="text-2xl font-extrabold tracking-tight text-[#171412]">{{ tituloTab() }}</h1>
            <p class="text-xs text-[#171412]/80 font-medium mt-0.5">{{ subtituloTab() }}</p>
          </div>

          <div class="flex items-center gap-2.5 flex-wrap">
            @if (otroAutoConRespuestas(); as otro) {
              <button type="button" (click)="abrirRespuestasDe(otro)"
                class="px-3.5 py-2 rounded-full bg-[#171412] hover:bg-[#241F1C] border border-emerald-400/50 text-xs font-bold text-white shadow-sm flex items-center gap-2 cursor-pointer transition">
                <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <span class="text-emerald-300">Otro auto:</span>
                <span>{{ nombreVehiculo(otro.vehicle_id) }} · {{ otro.cotizaciones?.length ?? 0 }} resp.</span>
              </button>
            }

            @if (vehiculoActivo(); as v) {
              <button type="button" (click)="tab.set('garage')"
                class="px-3.5 py-2 rounded-full bg-[#171412]/85 hover:bg-[#171412] text-xs font-bold text-white shadow-sm flex items-center gap-2 cursor-pointer transition">
                <span>{{ v.brand }} {{ v.model }}</span>
                <span class="font-mono text-stone-400 text-[11px]">{{ v.license_plate }}</span>
              </button>
            }

            <button type="button" (click)="irABuscar()"
              class="px-4 py-2 rounded-full bg-[#171412] hover:bg-[#241F1C] text-amber-300 text-xs font-extrabold shadow-sm cursor-pointer transition">
              + Buscar repuesto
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
        <!-- VISTA 1: COTIZACIONES (MIS PEDIDOS vs RESPUESTAS LISTAS)         -->
        <!-- ════════════════════════════════════════════════════════════════ -->
        @if (tab() === 'cotizaciones') {
          <div class="space-y-5">

            <!-- BARRA SUPERIOR: SEGMENTED CONTROL + FILTRO POR AUTO -->
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="inline-flex p-1 rounded-2xl bg-[#171412]/90 border border-white/10 shadow-sm">
                <button type="button" (click)="subVista.set('requests')"
                  [class]="subVista() === 'requests' ? 'px-4 py-2 rounded-xl bg-amber-400 text-[#171412] text-xs font-extrabold cursor-pointer transition' : 'px-4 py-2 rounded-xl text-stone-300 hover:text-white text-xs font-bold cursor-pointer transition'">
                  Mis pedidos ({{ solicitudesFiltradas().length }})
                </button>
                <button type="button" (click)="abrirPrimeraRespuesta()"
                  [class]="subVista() === 'responses' ? 'px-4 py-2 rounded-xl bg-amber-400 text-[#171412] text-xs font-extrabold cursor-pointer transition flex items-center gap-2' : 'px-4 py-2 rounded-xl text-stone-300 hover:text-white text-xs font-bold cursor-pointer transition flex items-center gap-2'">
                  <span>Respuestas listas</span>
                  <span class="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold"
                    [class]="subVista() === 'responses' ? 'bg-[#171412]/15 text-[#171412]' : 'bg-emerald-400/20 text-emerald-300'">
                    {{ solicitudesConRespuesta().length }}
                  </span>
                </button>
              </div>

              <div class="flex items-center gap-1.5 flex-wrap">
                <button type="button" (click)="filtroVehiculoId.set('all')"
                  [class]="filtroVehiculoId() === 'all' ? 'px-3 py-1.5 rounded-full bg-[#171412] text-white text-xs font-bold cursor-pointer transition' : 'px-3 py-1.5 rounded-full bg-[#171412]/55 hover:bg-[#171412]/80 text-white text-xs font-semibold cursor-pointer transition'">
                  Todos ({{ vehiculos().length }} autos)
                </button>
                @for (v of vehiculos(); track v.id) {
                  <button type="button" (click)="filtroVehiculoId.set(v.id)"
                    [class]="filtroVehiculoId() === v.id ? 'px-3 py-1.5 rounded-full bg-[#171412] text-amber-300 text-xs font-bold cursor-pointer transition' : 'px-3 py-1.5 rounded-full bg-[#171412]/55 hover:bg-[#171412]/80 text-white text-xs font-semibold cursor-pointer transition'">
                    {{ v.brand }} {{ v.model }}
                  </button>
                }
              </div>
            </div>

            <!-- SUBVISTA A: MIS PEDIDOS (SIN PRECIOS) -->
            @if (subVista() === 'requests') {
              <div class="space-y-5">

                <!-- PEDIDOS CON RESPUESTA -->
                <section class="buyer-card rounded-3xl overflow-hidden text-stone-100">
                  <div class="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 class="text-sm font-extrabold text-white">Pedidos con respuestas de mostradores</h2>
                      <p class="text-xs text-stone-400 mt-0.5">Tu pedido no lleva precio: entrá a ver qué cotizó cada vendedor.</p>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                      <button type="button" (click)="recargar()"
                        class="min-h-11 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-stone-200 text-[11px] font-bold cursor-pointer transition">
                        Actualizar
                      </button>
                      <span class="px-2.5 py-1 rounded-full bg-emerald-400/15 text-emerald-300 text-[11px] font-bold">
                        {{ solicitudesConRespuesta().length }} con respuesta
                      </span>
                    </div>
                  </div>

                  <div class="divide-y divide-white/[0.06]">
                    @if (cargando()) {
                      <div class="px-6 py-6 text-xs font-mono text-stone-400">Cargando solicitudes…</div>
                    } @else if (solicitudesConRespuesta().length === 0) {
                      <div class="px-6 py-6 text-xs font-mono text-stone-400">Todavía no llegaron respuestas. Apenas cotice un mostrador, aparece acá.</div>
                    } @else {
                      @for (s of solicitudesConRespuesta(); track s.id) {
                        <div (click)="abrirRespuestasDe(s)"
                          class="px-6 py-4 hover:bg-white/[0.04] flex flex-wrap items-center justify-between gap-4 cursor-pointer transition">
                          <div class="flex items-center gap-4 min-w-0">
                            <img [src]="fotoSolicitud(s)" [alt]="tituloSolicitud(s)" class="w-12 h-12 rounded-2xl object-cover border border-emerald-400/35 shrink-0" />
                            <div class="min-w-0">
                              <div class="flex items-center gap-2 flex-wrap">
                                <span class="text-sm font-extrabold text-white">{{ tituloSolicitud(s) }}</span>
                                <span class="px-2 py-0.5 rounded-full bg-white/[0.08] text-stone-300 text-[10px] font-semibold">
                                  {{ nombreVehiculo(s.vehicle_id) }}
                                </span>
                              </div>
                              <div class="text-xs text-stone-400 mt-0.5">
                                {{ s.cotizaciones?.length ?? 0 }} mostrador{{ (s.cotizaciones?.length ?? 0) === 1 ? '' : 'es' }} respondieron
                              </div>
                            </div>
                          </div>
                          <span class="px-4 py-2 rounded-full bg-amber-400 text-[#171412] text-xs font-extrabold shrink-0">
                            Ver {{ s.cotizaciones?.length ?? 0 }} respuesta{{ (s.cotizaciones?.length ?? 0) === 1 ? '' : 's' }} →
                          </span>
                        </div>
                      }
                    }
                  </div>
                </section>

                <!-- ESPERANDO MOSTRADORES -->
                <section class="buyer-card rounded-3xl overflow-hidden text-stone-100">
                  <div class="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 class="text-sm font-extrabold text-white">Esperando mostradores</h2>
                      <p class="text-xs text-stone-400 mt-0.5">Apenas un mostrador responda con precio y foto, el pedido pasa arriba. Se actualiza solo cada 15 s.</p>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                      <button type="button" (click)="recargar()"
                        class="min-h-11 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-stone-200 text-[11px] font-bold cursor-pointer transition">
                        Actualizar
                      </button>
                      <span class="text-xs font-mono text-stone-400">{{ solicitudesEnEspera().length }} en curso</span>
                    </div>
                  </div>

                  <div class="divide-y divide-white/[0.06]">
                    @if (solicitudesEnEspera().length === 0) {
                      <div class="px-6 py-6 text-xs font-mono text-stone-400">No tenés solicitudes esperando cotización.</div>
                    } @else {
                      @for (s of solicitudesEnEspera(); track s.id) {
                        <div class="px-6 py-4 space-y-2.5">
                          <div class="flex items-center justify-between gap-3">
                            <div class="flex items-center gap-3 min-w-0 flex-1">
                              <img [src]="fotoSolicitud(s)" [alt]="tituloSolicitud(s)" class="w-12 h-12 rounded-2xl object-cover border border-white/15 shrink-0" />
                              <div class="min-w-0">
                                <div class="text-sm font-bold text-white truncate" [title]="tituloSolicitud(s)">{{ tituloSolicitud(s) }}</div>
                                <div class="text-xs text-stone-400 mt-0.5 truncate">
                                  {{ nombreVehiculo(s.vehicle_id) }} ·
                                  {{ (s.current_broadcast_wave ?? 1) >= 2 ? 'Red completa de mostradores' : 'Mostradores de ' + (s.origin_city || 'tu zona') }}
                                </div>
                              </div>
                            </div>
                            <div class="flex items-center gap-2 shrink-0">
                              @if (s.status === 'PENDING_OWNER_APPROVAL') {
                                <button type="button" (click)="decidirListaMecanico(s, true)" class="px-3 py-1.5 rounded-full bg-emerald-400 text-[#171412] text-xs font-extrabold cursor-pointer">Aprobar lista</button>
                                <button type="button" (click)="decidirListaMecanico(s, false)" class="px-3 py-1.5 rounded-full bg-rose-500/20 text-rose-200 text-xs font-bold cursor-pointer">Rechazar</button>
                              }
                              @if (s.status !== 'PENDING_OWNER_APPROVAL') {
                                <span class="px-3 py-1 rounded-full bg-amber-400/15 text-amber-300 text-[11px] font-mono font-bold whitespace-nowrap"
                                      title="Esperando respuesta de los mostradores">
                                  En espera
                                </span>
                              }
                            </div>
                          </div>

                          @if (s.aclaraciones && s.aclaraciones.length > 0) {
                            <div class="pl-16 space-y-1.5">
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
              </div>
            }

            <!-- SUBVISTA B: RESPUESTAS DE LOS MOSTRADORES -->
            @if (subVista() === 'responses') {
              <div class="space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <button type="button" (click)="subVista.set('requests')"
                    class="px-3.5 py-1.5 rounded-full bg-[#171412]/90 hover:bg-[#171412] text-white text-xs font-bold cursor-pointer transition">
                    ← Volver a mis pedidos
                  </button>
                  <div class="flex items-center gap-2 flex-wrap">
                    @for (s of solicitudesConRespuesta(); track s.id) {
                      <button type="button" (click)="solicitudDetalleId.set(s.id); cotizacionElegidaId.set(null)"
                        [class]="solicitudDetalle()?.id === s.id ? 'px-3.5 py-1.5 rounded-full bg-[#171412] text-amber-300 text-xs font-bold cursor-pointer transition' : 'px-3.5 py-1.5 rounded-full bg-[#171412]/50 hover:bg-[#171412]/80 text-white text-xs font-semibold cursor-pointer transition'">
                        {{ tituloSolicitud(s) }} ({{ s.cotizaciones?.length ?? 0 }})
                      </button>
                    }
                  </div>
                </div>

                @if (solicitudDetalle(); as det) {
                  <section class="buyer-card rounded-3xl p-6 lg:p-7 text-stone-100 space-y-6">
                    <div class="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-white/[0.08]">
                      <div class="flex items-center gap-4">
                        <img [src]="fotoSolicitud(det)" [alt]="tituloSolicitud(det)" class="w-14 h-14 rounded-2xl object-cover border border-white/15 shrink-0" />
                        <div>
                          <span class="text-xs font-bold text-emerald-300">{{ det.cotizaciones?.length ?? 0 }} oferta{{ (det.cotizaciones?.length ?? 0) === 1 ? '' : 's' }} recibida{{ (det.cotizaciones?.length ?? 0) === 1 ? '' : 's' }}</span>
                          <h2 class="text-xl font-extrabold text-white leading-tight mt-0.5">{{ tituloSolicitud(det) }}</h2>
                          <div class="text-xs text-stone-400 mt-0.5">{{ nombreVehiculo(det.vehicle_id) }}</div>
                        </div>
                      </div>
                      <div class="text-right">
                        <div class="text-xs text-stone-400">Mejor precio encontrado</div>
                        <div class="text-3xl font-extrabold font-mono text-emerald-300 tabular-nums">$ {{ mejorPrecio(det).toLocaleString('es-AR') }}</div>
                      </div>
                    </div>

                    <!-- RESPUESTAS ANÓNIMAS: FILA COMPRIMIDA HASTA HACER CLICK -->
                    <div class="space-y-2">
                      @for (c of det.cotizaciones ?? []; track c.id) {
                        @let abierta = cotizacionElegidaId() === c.id;
                        <div [class]="abierta ? 'rounded-2xl border border-amber-400 bg-amber-400/[0.10] overflow-hidden' : 'rounded-2xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.07] overflow-hidden transition'">
                          <button type="button" (click)="cotizacionElegidaId.set(abierta ? null : c.id)"
                            [attr.aria-expanded]="abierta"
                            class="w-full min-h-[64px] flex items-center gap-3 px-4 py-3 text-left cursor-pointer">
                            @if (c.item_photo_url) {
                              <img [src]="c.item_photo_url" [alt]="'Foto del repuesto: ' + (c.part_brand || 'repuesto')"
                                class="w-12 h-12 rounded-xl object-cover border border-white/15 shrink-0" loading="lazy" decoding="async" />
                            } @else {
                              <div class="w-12 h-12 rounded-xl border border-dashed border-white/15 shrink-0 flex items-center justify-center text-[9px] text-stone-500">Sin foto</div>
                            }
                            <div class="min-w-0 flex-1">
                              <div class="flex items-baseline gap-2 min-w-0">
                                <span class="text-sm font-bold text-white truncate">{{ c.part_brand || 'Repuesto compatible' }}</span>
                                <span class="text-[11px] text-stone-400 shrink-0">{{ c.item_condition || 'nuevo' }}</span>
                              </div>
                              <div class="text-[10px] font-bold uppercase tracking-wider text-amber-300 mt-0.5">{{ c.branch_city || 'Corredor Patagónico' }}</div>
                            </div>
                            <div class="text-right shrink-0">
                              <div class="text-lg font-extrabold font-mono text-white tabular-nums leading-none">$ {{ c.total_amount.toLocaleString('es-AR') }}</div>
                              <div class="text-[10px] text-stone-400 mt-1">{{ abierta ? 'Ocultar detalle' : 'Ver foto y detalle' }}</div>
                            </div>
                            <span class="text-stone-500 text-xs shrink-0" aria-hidden="true">{{ abierta ? '▾' : '▸' }}</span>
                          </button>

                          @if (abierta) {
                            <div class="px-4 pb-4 space-y-3">
                              @if (c.item_photo_url) {
                                <img [src]="c.item_photo_url" [alt]="'Foto del repuesto: ' + (c.part_brand || 'repuesto')"
                                  class="w-full max-h-60 object-contain rounded-xl border border-white/15 bg-black/30" loading="lazy" decoding="async" />
                              }
                              <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-300">
                                <span>
                                  @if (c.notes) { {{ c.notes }} } @else { Publicado por un mostrador del corredor }
                                  @if (c.package_size === 'oversized') { · Bulto grande +$ {{ (c.oversized_surcharge || 0).toLocaleString('es-AR') }} }
                                </span>
                                <span class="text-stone-400">Vence {{ c.expires_at | date:'dd/MM HH:mm' }}</span>
                              </div>
                              <p class="text-[11px] text-stone-500">Identidad del local protegida hasta acreditar el pago.</p>
                              @if (c.status === 'SUBMITTED') {
                                <button type="button" (click)="aceptar(c)" [disabled]="aceptandoId() === c.id"
                                  class="w-full min-h-[48px] px-6 rounded-full bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-[#171412] text-sm font-extrabold cursor-pointer transition">
                                  {{ aceptandoId() === c.id ? 'Generando pedido…' : 'Elegir $ ' + c.total_amount.toLocaleString('es-AR') + ' y continuar →' }}
                                </button>
                              } @else {
                                <span class="inline-block px-4 py-2 rounded-full bg-emerald-400/20 text-emerald-300 text-xs font-bold">Cotización aceptada ✓</span>
                              }
                            </div>
                          }
                        </div>
                      }
                    </div>
                  </section>
                }
              </div>
            }
          </div>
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
                  <div class="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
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
                  Buscar repuesto →
                </button>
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
    </div>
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
  readonly iniciales = (this.sesion?.nombre ?? 'LR')
    .split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase() ?? '').join('') || 'LR';

  tab = signal<TabComprador>('cotizaciones');
  subVista = signal<QuoteSubView>('requests');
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

  vehiculoActivo = computed(() => this.vehiculos()[0] ?? null);

  solicitudesFiltradas = computed(() => {
    const f = this.filtroVehiculoId();
    return f === 'all' ? this.solicitudes() : this.solicitudes().filter(s => s.vehicle_id === f);
  });

  solicitudesConRespuesta = computed(() =>
    this.solicitudesFiltradas().filter(s => (s.cotizaciones?.length ?? 0) > 0),
  );

  solicitudesEnEspera = computed(() =>
    this.solicitudesFiltradas().filter(s => (s.cotizaciones?.length ?? 0) === 0),
  );

  otroAutoConRespuestas = computed(() => {
    const activo = this.vehiculoActivo()?.id;
    return this.solicitudes().find(s => s.vehicle_id !== activo && (s.cotizaciones?.length ?? 0) > 0) ?? null;
  });

  solicitudDetalle = computed(() => {
    const id = this.solicitudDetalleId();
    const list = this.solicitudesConRespuesta();
    return (id ? list.find(s => s.id === id) : null) ?? list[0] ?? null;
  });

  pedidosPendientes = computed(() => this.pedidos().filter(p => p.status !== 'paid' && p.status !== 'delivered'));
  pedidosAcreditados = computed(() => this.pedidos().filter(p => p.status === 'paid' || p.status === 'delivered'));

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
    garage: 'Mi garaje',
    permisos: 'Permisos de taller',
  }[this.tab()]));

  subtituloTab = computed(() => ({
    cotizaciones: 'Incluye respuestas de todos los autos de tu garaje.',
    pedidos: 'Comprobantes pendientes y seguimiento de entregas.',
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
      this.api.pedidos(this.api.idComprador).subscribe({ next: p => this.pedidos.set(p), error: () => {} });
      this.api.garaje(this.api.idComprador).subscribe({ next: v => this.vehiculos.set(v), error: () => {} });
      this.api.mecanicos().subscribe({ next: m => this.mecanicos.set(m), error: () => {} });
      this.api.autorizacionesMecanico({ ownerId: this.api.idComprador }).subscribe({ next: a => this.autorizaciones.set(a), error: () => {} });
    }
  }

  nombreVehiculo(vehicleId: string): string {
    const v = this.vehiculos().find(x => x.id === vehicleId);
    return v ? `${v.brand} ${v.model} (${v.license_plate})` : 'Vehículo del garaje';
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
    if (first) this.solicitudDetalleId.set(first.id);
    this.subVista.set('responses');
  }

  abrirRespuestasDe(s: SolicitudConOfertas): void {
    this.solicitudDetalleId.set(s.id);
    this.cotizacionElegidaId.set(null);
    this.tab.set('cotizaciones');
    this.subVista.set('responses');
  }

  mejorPrecio(s: SolicitudConOfertas): number {
    const prices = (s.cotizaciones ?? []).map(c => c.total_amount);
    return prices.length ? Math.min(...prices) : 0;
  }

  aceptar(c: CotizacionBackend): void {
    this.aceptandoId.set(c.id);
    this.api.aceptarCotizacion(c.id, this.api.idComprador).subscribe({
      next: orden => {
        this.aceptandoId.set(null);
        this.mensaje.set(`✓ Pedido #${orden.id.slice(0, 8)} generado — cargá el comprobante en Mis pedidos.`);
        this.tab.set('pedidos');
        this.abriendoId.set(orden.id);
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

  abrirPago(p: PedidoBackend): void {
    this.abriendoId.set(this.abriendoId() === p.id ? null : p.id);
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
}
