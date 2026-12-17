import { Component, OnDestroy, OnInit, computed, input, output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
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
} from '../../../application/services/demo-api.service';
import { SearchQueryService } from '../../../application/services/search-query.service';
import { SupabaseService } from '../../../application/services/supabase.service';
import { Router } from '@angular/router';

// Sección REAL del panel comprador: lista de espera de cotizaciones + pedidos,
// contra el backend FastAPI (que persiste en Supabase). La búsqueda de repuestos
// vive en el home: acá solo se espera la respuesta de los repuesteros, se acepta
// la cotización, se sube el comprobante y se sigue la acreditación/tanda.
@Component({
  selector: 'app-comprador-real',
  standalone: true,
  imports: [CommonModule],
  styles: [`
    .console-real{background:rgba(18,17,16,.94);border:1px solid rgba(255,255,255,.14);border-radius:1.5rem;box-shadow:0 20px 40px -10px rgba(50,20,10,.45),0 10px 25px -5px rgba(0,0,0,.5),0 0 0 1px rgba(255,255,255,.08),inset 0 1px 1px rgba(255,255,255,.22)}
    .campo-pago{background:rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.15);border-radius:.75rem;padding:.6rem .75rem;color:var(--text-light);font-size:13px;outline:none}
    .campo-pago:focus{border-color:rgba(245,195,66,.6)}
  `],
  template: `
  <div class="console-real p-4 space-y-4 text-white">

    <!-- ══ Sección Solicitudes: cotizaciones + avisos de pedidos ══ -->
    @if (seccion() === 'solicitudes') {

    <!-- Encabezado Estilo Prototipo -->
    <div class="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="min-w-0">
          <div class="text-[10px] font-extrabold tracking-[0.12em] uppercase text-amber-400">TUS PEDIDOS DE REPUESTOS</div>
          <h3 class="text-xl font-extrabold text-white tracking-tight mt-0.5">Cotizaciones en curso</h3>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        @if (solicitudesListas().length > 0) {
          <span class="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 text-[10px] font-black border border-emerald-500/30 uppercase tracking-wider">
            {{ solicitudesListas().length }} con precio
          </span>
        }
        <button (click)="recargar()" class="p-2 rounded-xl bg-white/5 border border-white/10 text-amber-300 hover:bg-white/10 transition cursor-pointer" aria-label="Actualizar">
          <svg aria-hidden="true" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>
        </button>
      </div>
    </div>

    <!-- Lista de solicitudes + cotizaciones recibidas -->
    <div class="space-y-6 pt-2">
      @if (cargando()) {
        <div class="py-12 text-center space-y-3">
          <div class="inline-block w-8 h-8 border-2 border-amber-400/20 border-t-amber-400 rounded-full animate-spin"></div>
          <p class="text-[13px] text-stone-500 font-medium">Actualizando radar de repuestos…</p>
        </div>
      } @else if (solicitudes().length === 0) {
        <div class="rounded-3xl border border-dashed border-white/15 p-8 text-center space-y-4 bg-white/[0.02]">
          <div class="w-12 h-12 rounded-full bg-amber-400/10 border border-amber-400/20 flex items-center justify-center mx-auto text-amber-400">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
          </div>
          <p class="text-[14px] text-stone-300 font-medium leading-relaxed">Todavía no tenés solicitudes activas.<br>Buscá un repuesto para que los locales coticen.</p>
          <button (click)="irAInicio()" class="inline-flex items-center gap-2 h-11 px-6 rounded-full bg-amber-400 hover:bg-amber-300 text-stone-950 text-[13px] font-black transition cursor-pointer shadow-lg shadow-amber-400/10">
            <span>Buscar repuestos</span>
            <svg aria-hidden="true" class="w-4 h-4 stroke-[3]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"></path></svg>
          </button>
        </div>
      }

      <!-- BLOQUE 1: LISTAS PARA ELEGIR (YA TIENEN COTIZACIÓN O ACCIÓN) -->
      @if (solicitudesListas().length > 0) {
        <div class="space-y-3">
          <div class="px-1 flex items-center justify-between">
            <span class="text-[10px] font-extrabold tracking-[0.15em] uppercase text-amber-400">LISTAS PARA ELEGIR</span>
          </div>

          @for (s of solicitudesListas(); track s.id) {
            <div class="bg-[#1F1C14] border-[1.5px] border-amber-400/50 rounded-2xl p-4 shadow-xl shadow-black/40 overflow-hidden relative">
              <!-- Indicador de Ola de Difusión -->
              <div class="absolute top-0 right-0">
                <span class="px-3 py-1 rounded-bl-xl bg-amber-400/10 border-l border-b border-amber-400/20 text-[9px] font-black uppercase tracking-widest text-amber-400/80">
                  {{ (s.current_broadcast_wave ?? 1) >= 2 ? 'Red Corredor' : 'Zona Local' }}
                </span>
              </div>

              <div class="flex items-center gap-2 mb-3">
                <span class="text-[10px] font-bold text-stone-500 uppercase tracking-tight">{{ s.created_at | date:'dd/MM HH:mm' }}</span>
                <span class="w-1 h-1 rounded-full bg-stone-700"></span>
                <span class="text-[10px] font-black text-emerald-400 uppercase tracking-tight">{{ estadoSolicitud(s) }}</span>
              </div>

              @if (s.status === 'PENDING_OWNER_APPROVAL') {
                <div class="mb-4 p-3 rounded-xl bg-amber-400/10 border border-amber-400/30 flex flex-col gap-3">
                  <span class="text-[12px] font-bold text-amber-200 leading-tight">Tu mecánico armó una lista de repuestos que requiere tu aprobación para cotizar.</span>
                  <div class="flex gap-2">
                    <button (click)="decidirListaMecanico(s, true)" class="flex-1 h-10 rounded-lg bg-emerald-400 text-stone-950 text-[11px] font-black cursor-pointer uppercase tracking-wider">APROBAR LISTA</button>
                    <button (click)="decidirListaMecanico(s, false)" class="px-4 h-10 rounded-lg bg-rose-500/20 text-rose-200 border border-rose-500/40 text-[11px] font-bold cursor-pointer">RECHAZAR</button>
                  </div>
                </div>
              }

              <div class="space-y-3">
                @for (it of s.items; track it.id) {
                  <div class="flex items-start gap-3">
                    <div class="relative">
                      @if (it.sample_photo_url) {
                        <img [src]="it.sample_photo_url" alt="Muestra" (click)="abrirVisor([it.sample_photo_url], 0)" class="h-14 w-14 rounded-xl object-cover border border-white/10 shrink-0 cursor-zoom-in shadow-md" />
                      } @else {
                        <div class="h-14 w-14 rounded-xl bg-white/5 border border-white/5 flex items-center justify-center text-stone-600 shrink-0">
                          <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                        </div>
                      }
                      <span class="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-stone-900 border border-white/10 flex items-center justify-center text-[10px] font-black text-white">
                        {{ it.quantity }}
                      </span>
                    </div>
                    <div class="min-w-0 pt-0.5">
                      <p class="text-[15px] font-black text-stone-100 leading-none mb-1">{{ it.part_name }}</p>
                      @if (it.position_side || it.variant_spec) {
                        <p class="text-[11px] font-bold text-stone-400 uppercase tracking-tight">{{ it.position_side || '' }} {{ it.variant_spec || '' }}</p>
                      }
                    </div>
                  </div>
                }
              </div>

              <!-- Consultas estructuradas -->
              @if (s.aclaraciones && s.aclaraciones.length > 0) {
                <div class="mt-4 space-y-2 border-t border-white/5 pt-3">
                  @for (ac of s.aclaraciones; track ac.id) {
                    <div class="bg-white/5 rounded-xl p-3 text-[11px] border border-white/5">
                      <p class="text-amber-300 font-bold mb-1 flex items-center gap-1.5">
                        <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                        CONSULTA ({{ ac.sender_role === 'vendor' ? 'MOSTRADOR' : 'MECÁNICO' }})
                      </p>
                      <p class="text-stone-200 mb-2 leading-relaxed">{{ ac.question_text }}</p>
                      @if (ac.answer_text) {
                        <p class="text-emerald-400 font-bold mt-2 pt-2 border-t border-white/5">✓ Tu respuesta: <span class="text-stone-300 font-medium">{{ ac.answer_text }}</span></p>
                      } @else {
                        <div class="flex gap-2 mt-2">
                          <input #respInput placeholder="Responder..." class="campo-pago flex-1 h-10 !rounded-lg text-xs" />
                          <button (click)="responderConsulta(s.id, ac.id, respInput.value); respInput.value = ''" class="h-10 px-4 rounded-lg bg-amber-400 text-stone-950 font-black text-[10px] uppercase tracking-wider cursor-pointer transition active:scale-95">Enviar</button>
                        </div>
                      }
                    </div>
                  }
                </div>
              }

              <!-- Cotizaciones Recibidas Estilo Cupertino -->
              <div class="mt-5 space-y-2">
                @if (s.cotizaciones && s.cotizaciones.length > 0) {
                  <div class="flex items-center gap-2 mb-2 px-1">
                    <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    <span class="text-[10px] font-black text-stone-400 uppercase tracking-widest">Ofertas recibidas</span>
                  </div>
                  @for (c of s.cotizaciones; track c.id) {
                    <div class="flex items-center justify-between gap-3 bg-black/40 border border-white/10 rounded-2xl p-3 hover:border-emerald-500/40 transition-colors">
                      <div class="flex items-center gap-3 min-w-0">
                        @if (c.item_photo_url) {
                          <div class="flex -space-x-3 overflow-hidden shrink-0">
                            @let urls = fotosDeCotizacion(c.item_photo_url);
                            @for (foto of urls; track foto; let idx = $index) {
                              <img [src]="foto" alt="Real" (click)="abrirVisor(urls, idx)" class="h-12 w-12 rounded-xl object-cover border-2 border-[#1F1C14] shadow-lg cursor-zoom-in" />
                            }
                          </div>
                        }
                        <div class="min-w-0">
                          <p class="text-[11px] font-black text-stone-100 uppercase tracking-tight truncate">
                            {{ c.part_brand || 'Marca no especificada' }}
                            @if (c.item_condition) { <span class="text-stone-500 font-bold ml-1">· {{ c.item_condition.toUpperCase() }}</span> }
                          </p>
                          <p class="text-[11px] text-stone-400 font-medium truncate flex items-center gap-1">
                            <svg class="w-3 h-3 text-stone-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.828a2 2 0 01-2.828 0L6.586 16.657M12 11a3 3 0 110-6 3 3 0 010 6z"></path></svg>
                            {{ c.branch_city || 'Corredor Patagónico' }}
                          </p>
                          @if (c.package_size === 'oversized') {
                            <span class="mt-1 inline-flex px-1.5 py-0.5 rounded bg-amber-400/10 text-amber-300 text-[9px] font-black uppercase tracking-tighter border border-amber-400/20">Bulto Grande</span>
                          }
                        </div>
                      </div>
                      <div class="flex items-center gap-2.5 shrink-0">
                        <div class="text-right">
                          <p class="text-lg font-black text-emerald-400 leading-none tabular-nums">{{ c.currency }} $ {{ formato(c.total_amount) }}</p>
                          <p class="text-[9px] font-bold text-stone-500 uppercase tracking-tighter mt-1">vence {{ c.expires_at | date:'HH:mm' }}</p>
                        </div>
                        @if (c.status === 'SUBMITTED') {
                          <button (click)="aceptar(c)" [disabled]="aceptandoId() === c.id"
                            class="h-10 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 text-stone-950 text-[11px] font-black transition cursor-pointer active:scale-95 shadow-lg shadow-emerald-400/10">
                            {{ aceptandoId() === c.id ? '…' : 'ELEGIR' }}
                          </button>
                        }
                      </div>
                    </div>
                  }
                } @else {
                  <div class="py-4 text-center">
                    <p class="text-[11px] font-bold text-stone-600 uppercase tracking-widest animate-pulse">Buscando las mejores ofertas…</p>
                  </div>
                }
              </div>
            </div>
          }
        </div>
      }

      <!-- BLOQUE 2: ESPERANDO RESPUESTA -->
      @if (solicitudesEnEspera().length > 0) {
        <div class="space-y-3">
          <div class="px-1 flex items-center justify-between">
            <span class="text-[10px] font-bold tracking-[0.15em] uppercase text-stone-500">EN COLA DE COTIZACIÓN</span>
          </div>

          @for (s of solicitudesEnEspera(); track s.id) {
            <div class="bg-white/[0.03] border border-white/10 rounded-2xl p-3.5 opacity-75 flex items-center justify-between gap-4">
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-10 h-10 rounded-full bg-white/5 border border-white/5 flex items-center justify-center text-stone-500 shrink-0">
                  <svg class="w-5 h-5 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                </div>
                <div class="min-w-0">
                  <p class="text-sm font-bold text-stone-200 truncate">{{ s.items[0]?.part_name || 'Pedido de repuesto' }}</p>
                  <p class="text-[11px] font-medium text-stone-500 mt-0.5">Enviado {{ s.created_at | date:'HH:mm' }} · {{ (s.current_broadcast_wave ?? 1) >= 2 ? 'Red Corredor' : 'Zona Local' }}</p>
                </div>
              </div>
              <span class="px-2.5 py-1 rounded-full bg-white/5 text-stone-400 text-[10px] font-black uppercase tracking-wider shrink-0 border border-white/5">
                Buscando precio
              </span>
            </div>
          }
        </div>
      }

      @if (solicitudes().length > PASO_LISTA && !todasLasSolicitudes()) {
        <button type="button" (click)="todasLasSolicitudes.set(true)"
          class="w-full h-11 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[12px] font-black text-stone-400 uppercase tracking-widest transition cursor-pointer">
          Ver las {{ solicitudes().length - PASO_LISTA }} anteriores ↓
        </button>
      }
    </div>

    <!-- Aviso flotante de pagos pendientes -->
    @if (pendientesPago() > 0) {
      <div class="fixed bottom-20 left-4 right-4 z-40 md:static md:mt-6">
        <button type="button" (click)="irAPedidos.emit()" class="w-full h-14 rounded-2xl bg-rose-500/90 backdrop-blur-xl border border-rose-400/30 px-5 flex items-center justify-between gap-3 text-left transition cursor-pointer shadow-2xl shadow-rose-900/40 group">
          <div class="flex items-center gap-3">
            <span class="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center text-white">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"></path></svg>
            </span>
            <span class="text-[14px] font-black text-white uppercase tracking-tight">{{ pendientesPago() }} pedidos esperan tu pago</span>
          </div>
          <span class="text-[11px] font-black text-white bg-black/20 px-3 py-1 rounded-full group-hover:bg-black/30 transition">IR A PAGOS →</span>
        </button>
      </div>
    }
    } @if (seccion() === 'pedidos') {

    <!-- ══ Sección Pedidos: órdenes reales + comprobante + tanda ══ -->
    <div class="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
      <div class="flex items-center gap-2.5 min-w-0">
        <span class="w-9 h-9 rounded-xl bg-amber-400/10 text-amber-300 flex items-center justify-center shrink-0">
          <svg aria-hidden="true" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"></path><path d="M3 10h18"></path></svg>
        </span>
        <span class="min-w-0">
          <span class="block text-[11px] font-bold uppercase tracking-wider text-stone-500">Pagos y seguimiento</span>
          <h3 class="text-[15px] font-black tracking-tight text-white truncate">Tus pedidos</h3>
        </span>
      </div>
      <div class="flex items-center gap-2">
        <button (click)="mostrarHistorial.set(!mostrarHistorial())" class="inline-flex items-center gap-1.5 min-h-[44px] px-2 -my-1 text-[11px] font-bold text-stone-400 hover:text-stone-200 transition cursor-pointer shrink-0">
          {{ mostrarHistorial() ? 'Ver activos' : 'Ver historial' }}
        </button>
        <button (click)="recargar()" class="inline-flex items-center gap-1.5 min-h-[44px] px-2 -my-1 text-[11px] font-bold text-amber-300 hover:text-amber-200 transition cursor-pointer shrink-0" aria-label="Actualizar pedidos">
          <svg aria-hidden="true" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>
          Actualizar
        </button>
      </div>
    </div>

    @if (mensaje()) {
      <p class="text-[11px] font-bold text-amber-300 bg-amber-400/10 border border-amber-400/30 rounded-xl px-3 py-2">{{ mensaje() }}</p>
    }

    @if (cargando()) {
      <p class="text-[13px] text-stone-500">Cargando pedidos…</p>
    } @else if (pedidos().length === 0) {
      <div class="rounded-2xl border border-dashed border-white/15 p-5 text-center space-y-3">
        <p class="text-[13px] text-stone-400 leading-snug">Todavía no tenés pedidos — cuando aceptes una cotización aparece acá.</p>
        <button (click)="irAInicio()" class="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-[13px] font-black transition cursor-pointer">
          <span>Buscar repuestos</span>
          <svg aria-hidden="true" class="w-4 h-4 stroke-[2.5]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"></path></svg>
        </button>
      </div>
    }
    @if (!cargando() && pendientesPago() > 0) {
      <p class="text-[11px] font-bold text-rose-300 bg-rose-400/10 border border-rose-400/30 rounded-xl px-3 py-2">{{ pendientesPago() }} pedidos esperan comprobante</p>
    }
    <div class="space-y-2">
      @for (p of (mostrarHistorial() ? pedidosFinalizados() : pedidosActivos()); track p.id) {
        <div class="bg-white/5 border border-white/10 rounded-xl px-3 py-2.5">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div class="min-w-0">
              <p class="text-[11px] font-bold text-stone-200 truncate">Pedido #{{ p.id.slice(0, 8) }}</p>
              <p class="text-[11px] text-stone-500">
                {{ p.created_at | date:'dd/MM HH:mm' }}
                @if (p.delivery_city) { · {{ p.delivery_city }} }
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2 sm:shrink-0">
              <p class="text-[15px] font-black text-emerald-300">$ {{ formato(p.total_amount) }}</p>

              @if (p.latest_proof_status === 'pending') {
                <span class="px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 text-[11px] font-black border border-amber-400/40">EN VERIFICACIÓN</span>
              } @else if (p.latest_proof_status === 'rejected') {
                <span class="px-2 py-0.5 rounded-full bg-rose-400/15 text-rose-300 text-[11px] font-black border border-rose-400/40">RECHAZADO</span>
                <button (click)="abrirPago(p)" class="min-h-[44px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-[11px] font-black transition cursor-pointer">REINTENTAR</button>
              } @else if (p.status === 'paid' || p.status === 'delivered') {
                <span class="px-2 py-0.5 rounded-full bg-emerald-400/15 text-emerald-300 text-[11px] font-black border border-emerald-400/40">{{ p.status === 'delivered' ? 'ENTREGADO' : 'ACREDITADO' }}</span>
                <button (click)="verTimeline(p)" class="min-h-[44px] px-2 text-[11px] text-amber-300 hover:text-amber-200 transition cursor-pointer">seguimiento</button>
                <button (click)="autorizarReceptorPedido(p)" class="min-h-[44px] px-2 text-[11px] text-amber-300 hover:text-amber-200 transition cursor-pointer">receptor</button>
                <button (click)="verConstanciaInterna(p)" class="min-h-[44px] px-2 text-[11px] text-emerald-300 hover:text-emerald-200 transition cursor-pointer">constancia</button>
                <button (click)="solicitarReembolso(p)" class="min-h-[44px] px-2 text-[11px] text-rose-300 hover:text-rose-200 transition cursor-pointer">reembolso</button>
              } @else if (p.status === 'delivered') {
                <span class="px-2 py-0.5 rounded-full bg-emerald-400/15 text-emerald-300 text-[11px] font-black border border-emerald-400/40">ENTREGADO</span>
                <button (click)="repetirPedido(p)" class="min-h-[44px] px-2 text-[11px] text-amber-300 hover:text-amber-200 transition cursor-pointer">repetir</button>
              } @else if (p.status === 'cancelled') {
                <span class="px-2 py-0.5 rounded-full bg-stone-500/15 text-stone-400 text-[11px] font-black border border-stone-500/40">CANCELADO</span>
                <button (click)="repetirPedido(p)" class="min-h-[44px] px-2 text-[11px] text-amber-300 hover:text-amber-200 transition cursor-pointer">reintentar</button>
              } @else {
                <span class="px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 text-[11px] font-black border border-amber-400/40">PENDIENTE DE PAGO</span>
                <button (click)="abrirPago(p)" class="min-h-[44px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-[11px] font-black transition cursor-pointer">CARGAR COMPROBANTE</button>
              }
            </div>
          </div>

          @if (p.latest_proof_status === 'rejected' && p.latest_proof_reason) {
            <p class="mt-1 text-[11px] text-rose-300">Motivo: {{ p.latest_proof_reason }}</p>
          }

          <!-- Formulario de comprobante -->
          @if (abriendoId() === p.id) {
            <div class="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/5 p-3 space-y-3">
              <div class="flex flex-wrap items-center gap-2">
                <label for="ciudad-{{ p.id }}" class="text-[11px] text-stone-400 uppercase tracking-wider">Ciudad de entrega</label>
                <select id="ciudad-{{ p.id }}" [value]="ciudadPago()" (change)="cambiarCiudad($any($event.target).value)"
                  class="campo-pago min-h-[44px] cursor-pointer">
                  <option value="Trelew">Trelew</option>
                  <option value="Puerto Madryn">Puerto Madryn</option>
                  <option value="Comodoro Rivadavia">Comodoro Rivadavia</option>
                </select>
              </div>

              @if (corte()) {
                <p class="text-[11px] text-amber-300">
                  Próxima salida: {{ corte()!.windowLabel }} · cierra en {{ restanteCorte() }}
                </p>
                <p class="text-[11px] font-bold text-emerald-400">
                  🚀 {{ proyeccionLlegada() }}
                </p>
              } @else {
                <p class="text-[11px] text-stone-500">Calculando próxima salida…</p>
              }

              @if (arancelActual()) {
                <p class="text-[11px] text-stone-400">
                  Arancel Trelew → {{ ciudadPago() }}: $ {{ formato(arancelActual()!.total) }}
                  <span class="text-stone-600">(incluye 1 kg · {{ arancelActual()!.estimatedHours }} h estimadas)</span>
                </p>
              }

              <p class="text-[11px] font-bold text-stone-100">Total a transferir: $ {{ formato(totalAPagar(p)) }}</p>

              <input type="file" accept="image/*" (change)="onArchivo($event)" aria-label="Comprobante de transferencia"
                class="block w-full text-[11px] text-stone-300 file:mr-3 file:min-h-[44px] file:px-3 file:rounded-lg file:border-0 file:bg-white/10 file:text-stone-100 file:text-[11px] file:font-bold file:cursor-pointer" />

              <input [value]="referencia()" (input)="referencia.set($any($event.target).value)"
                placeholder="N° de operación / referencia (opcional)" class="campo-pago w-full min-h-[44px]" />

              <div class="flex flex-wrap gap-2">
                <button (click)="enviarComprobante(p)" [disabled]="subiendo() || !archivo()"
                  class="min-h-[44px] px-4 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-stone-950 text-[11px] font-black transition cursor-pointer">
                  {{ subiendo() ? 'SUBIENDO…' : 'ENVIAR COMPROBANTE' }}
                </button>
                <button (click)="cerrarPago()" class="min-h-[44px] px-3 rounded-lg bg-white/10 hover:bg-white/15 text-stone-200 text-[11px] font-black transition cursor-pointer">CANCELAR</button>
              </div>

              @if (errorPago()) {
                <p class="text-[11px] text-rose-300">{{ errorPago() }}</p>
              }
            </div>
          }

          <!-- Línea de tiempo -->
          @if (timelineAbierta() === p.id) {
            <div class="mt-3 border-l border-amber-400/30 pl-3 space-y-2">
              @if (!eventos()[p.id]) {
                <p class="text-[11px] text-stone-500">Cargando seguimiento…</p>
              } @else if (eventos()[p.id].length === 0) {
                <p class="text-[11px] text-stone-500">Sin eventos registrados.</p>
              } @else {
                @for (e of eventos()[p.id]; track e.id) {
                  <div>
                    <p class="text-[11px] font-bold text-stone-200">{{ etiquetaEvento(e.event_type) }}</p>
                    <p class="text-[11px] text-stone-500">{{ e.created_at | date:'dd/MM HH:mm' }} · {{ detalleEvento(e) }}</p>
                  </div>
                }
              }
            </div>
          }
        </div>
      }
      </div>
    }

    <!-- Permisos temporales a mecánicos (#10, colapsable; sólo en Solicitudes) -->
    @if (seccion() === 'solicitudes') {
    <div class="pt-3 border-t border-white/10">
      <button type="button" (click)="permisosAbiertos.set(!permisosAbiertos())"
        [attr.aria-expanded]="permisosAbiertos()"
        class="w-full min-h-[44px] flex items-center justify-between gap-2 text-left cursor-pointer">
        <span class="flex items-center gap-2 flex-wrap">
          <span class="text-[11px] font-black text-amber-300 uppercase tracking-wider">Permisos a mecánicos</span>
          <span class="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-stone-200 text-[11px] font-bold">{{ autorizaciones().length }}</span>
        </span>
        <svg aria-hidden="true" class="w-4 h-4 text-stone-400 transition-transform duration-200 shrink-0" [ngClass]="permisosAbiertos() ? 'rotate-180' : ''" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"></path></svg>
      </button>
      @if (permisosAbiertos()) {
      <div class="mt-2.5 space-y-2.5">
      @if (vehiculos().length && mecanicos().length) {
        <div class="flex flex-wrap items-center gap-2">
          <select #vehSel class="campo-pago min-h-[44px]">
            @for (v of vehiculos(); track v.id) {
              <option [value]="v.id">{{ v.license_plate }} · {{ v.brand }} {{ v.model }}</option>
            }
          </select>
          <select #mecSel class="campo-pago min-h-[44px]">
            @for (m of mecanicos(); track m.id) {
              <option [value]="m.id">{{ m.full_name }}{{ m.business_name ? ' (' + m.business_name + ')' : '' }}</option>
            }
          </select>
          <button (click)="habilitarMecanico(vehSel.value, mecSel.value)"
            class="min-h-[44px] px-3 rounded-lg bg-amber-400 text-stone-950 text-[11px] font-black cursor-pointer">
            Habilitar 72h
          </button>
        </div>
      }
      @for (auth of autorizaciones(); track auth.id) {
        <div class="bg-white/5 border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
          <span class="text-stone-300">Permiso {{ auth.status.toUpperCase() }} · vence {{ auth.expires_at | date:'dd/MM HH:mm' }}</span>
          @if (auth.status === 'active') {
            <button (click)="revocarPermiso(auth.id)" class="min-h-[44px] px-3 rounded-lg bg-rose-500/20 text-rose-200 border border-rose-500/40 font-bold cursor-pointer">Revocar</button>
          }
        </div>
      }
      </div>
      }
    </div>
    }
  </div>

  @if (visorFotos(); as v) {
    <div class="fixed inset-0 z-[100] flex flex-col bg-black/95 backdrop-blur-sm overflow-hidden animate-in fade-in duration-200">
      <div class="flex items-center justify-between p-4 text-white">
        <div class="min-w-0">
          <div class="text-[10px] font-bold uppercase tracking-widest text-amber-400">Inspección de pieza</div>
          <div class="text-[11px] text-stone-300 mt-0.5">{{ v.index + 1 }} de {{ v.urls.length }}</div>
        </div>
        <button type="button" (click)="visorFotos.set(null)"
          class="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center transition cursor-pointer">
          ✕
        </button>
      </div>

      <div class="flex-1 relative flex items-center justify-center p-4 group">
        @if (v.urls.length > 1) {
          <button type="button" (click)="retrocederFoto()" 
            class="absolute left-2 z-10 w-10 h-10 rounded-full bg-black/40 border border-white/10 flex items-center justify-center text-white transition-opacity opacity-0 group-hover:opacity-100 cursor-pointer">
            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/></svg>
          </button>
          <button type="button" (click)="avanzarFoto()" 
            class="absolute right-2 z-10 w-10 h-10 rounded-full bg-black/40 border border-white/10 flex items-center justify-center text-white transition-opacity opacity-0 group-hover:opacity-100 cursor-pointer">
            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
          </button>
        }
        
        <img [src]="v.urls[v.index]" alt="Foto ampliada" class="max-w-full max-h-full object-contain rounded-xl shadow-2xl animate-in zoom-in-95 duration-300" />
      </div>

      @if (v.urls.length > 1) {
        <div class="p-4 bg-gradient-to-t from-black to-transparent flex flex-col items-center gap-4">
          <div class="flex items-center gap-2 overflow-x-auto max-w-full px-2 pb-1 no-scrollbar">
            @for (url of v.urls; track url; let idx = $index) {
              <button type="button" (click)="visorFotos.set({ urls: v.urls, index: idx })"
                class="relative w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 transition-all"
                [class.border-amber-400]="idx === v.index" [class.border-white/10]="idx !== v.index"
                [class.opacity-50]="idx !== v.index" [class.scale-90]="idx !== v.index">
                <img [src]="url" alt="Miniatura" class="w-full h-full object-cover" />
              </button>
            }
          </div>
        </div>
      }
    </div>
  }
  `
})
export class CompradorRealComponent implements OnInit, OnDestroy {

  private readonly api = inject(DemoApiService);
  private readonly sb = inject(SupabaseService);
  private readonly router = inject(Router);
  private readonly q = inject(SearchQueryService);
  private tick?: ReturnType<typeof setInterval>;
  private desuscribir?: () => void;

  solicitudes = signal<(SolicitudBackend & { cotizaciones?: CotizacionBackend[]; aclaraciones?: AclaracionBackend[] })[]>([]);
  pedidos = signal<PedidoBackend[]>([]);
  vehiculos = signal<VehiculoBackend[]>([]);
  mecanicos = signal<MecanicoBackend[]>([]);
  autorizaciones = signal<AutorizacionMecanicoBackend[]>([]);
  cargando = signal(false);
  aceptandoId = signal<string | null>(null);
  mensaje = signal<string | null>(null);

  /** Sección a renderizar: la misma consola alimenta Solicitudes y la solapa Pedidos. */
  readonly seccion = input<'solicitudes' | 'pedidos'>('solicitudes');
  /** Pide navegar a la solapa Pedidos del menú inferior (lo resuelve el panel móvil). */
  readonly irAPedidos = output<void>();

  // Compresión de la vista: la lista y las secciones secundarias arrancan plegadas.
  readonly PASO_LISTA = 4;
  todasLasSolicitudes = signal(false);
  permisosAbiertos = signal(false);
  mostrarHistorial = signal(false);

  // Comprobante de transferencia
  abriendoId = signal<string | null>(null);
  ciudadPago = signal('Trelew');
  referencia = signal('');
  archivo = signal<File | null>(null);
  corte = signal<CorteBackend | null>(null);
  arancelActual = signal<ArancelBackend | null>(null);
  subiendo = signal(false);
  errorPago = signal('');
  ahora = signal(Date.now());

  // Seguimiento
  timelineAbierta = signal<string | null>(null);
  eventos = signal<Record<string, EventoOrdenBackend[]>>({});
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

  restanteCorte = computed(() => {
    const c = this.corte();
    if (!c) return '';
    const ms = new Date(c.cutoffAt).getTime() - this.ahora();
    if (ms <= 0) return 'corte vencido';
    const totalMin = Math.floor(ms / 60_000);
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return h > 0 ? `${h} h ${m} min` : `${m} min`;
  });

  /** Estimador visual de llegada (#21): hoy tarde, mañana mañana, etc. */
  proyeccionLlegada = computed(() => {
    const c = this.corte();
    const a = this.arancelActual();
    if (!c) return 'Calculando llegada...';
    
    // Si es Trelew local, llega en la misma ventana de despacho.
    // Si es interurbano, sumamos las horas estimadas del tramo.
    const dispatchDate = new Date(c.dispatchAt);
    const travelHours = a?.estimatedHours || 0;
    const arrivalDate = new Date(dispatchDate.getTime() + travelHours * 3600_000);
    
    const esHoy = arrivalDate.toDateString() === new Date().toDateString();
    const esManana = arrivalDate.toDateString() === new Date(Date.now() + 86400_000).toDateString();
    
    let momento = '';
    const hora = arrivalDate.getHours();
    if (hora < 14) momento = 'media mañana';
    else if (hora < 20) momento = 'media tarde';
    else momento = 'noche';

    const dia = esHoy ? 'hoy' : (esManana ? 'mañana' : arrivalDate.toLocaleDateString('es-AR', { weekday: 'long' }));
    return `Llega ${dia} ${momento}`;
  });

  /** Solicitudes que ya tienen al menos una cotización o necesitan aprobación. */
  solicitudesListas = computed(() =>
    this.solicitudes().filter(s => (s.cotizaciones?.length ?? 0) > 0 || s.status === 'PENDING_OWNER_APPROVAL')
  );

  /** Solicitudes enviadas que todavía no tienen respuestas. */
  solicitudesEnEspera = computed(() =>
    this.solicitudes().filter(s => (s.cotizaciones?.length ?? 0) === 0 && s.status !== 'PENDING_OWNER_APPROVAL')
  );

  /**
   * Lista comprimida: primero las solicitudes que necesitan acción (cotización
   * para revisar o lista del mecánico esperando aprobación), después el resto.
   * Se muestran las primeras PASO_LISTA salvo que el comprador pida ver todas.
   */
  solicitudesVisibles = computed(() => {
    const requiereAccion = (s: SolicitudBackend & { cotizaciones?: CotizacionBackend[] }): boolean =>
      (s.cotizaciones?.length ?? 0) > 0 || s.status === 'PENDING_OWNER_APPROVAL';
    const lista = [...this.solicitudes()].sort((a, b) => Number(requiereAccion(b)) - Number(requiereAccion(a)));
    return this.todasLasSolicitudes() ? lista : lista.slice(0, this.PASO_LISTA);
  });

  /** Pedidos activos (en curso de pago o envío). */
  pedidosActivos = computed(() => this.pedidos().filter(p => p.status !== 'delivered' && p.status !== 'cancelled'));

  /** Historial de pedidos finalizados (#7). */
  pedidosFinalizados = computed(() => this.pedidos().filter(p => p.status === 'delivered' || p.status === 'cancelled'));

  /** Pedidos que todavía esperan que el comprador cargue (o recargue) el comprobante. */
  pendientesPago = computed(() =>
    this.pedidosActivos().filter(p =>
      p.latest_proof_status !== 'pending' &&
      p.status !== 'paid',
    ).length);

  ngOnInit(): void {
    this.recargar();
    this.tick = setInterval(() => this.ahora.set(Date.now()), 30_000);
    this.desuscribir = this.sb.suscribirTablas(
      'rt-comprador',
      ['parts_requests', 'vendor_quotes', 'orders', 'payment_proofs', 'request_clarifications', 'mechanic_authorizations'],
      () => this.recargar(),
    );
  }

  ngOnDestroy(): void {
    if (this.tick) clearInterval(this.tick);
    this.desuscribir?.();
  }

  /** Abre la home del comprador, donde se piden los repuestos. */
  irAInicio(): void {
    this.router.navigate(['/']);
  }

  recargar(): void {
    this.cargando.set(true);
    this.mensaje.set(null);

    // Los pedidos los usa ambas secciones: el aviso de comprobante vive en
    // Solicitudes y la lista completa en la solapa Pedidos del menú.
    this.api.pedidos(this.api.idComprador).subscribe({
      next: pedidos => {
        this.pedidos.set(pedidos);
        if (this.seccion() === 'pedidos') this.cargando.set(false);
      },
      error: () => {
        this.pedidos.set([]);
        if (this.seccion() === 'pedidos') {
          this.cargando.set(false);
          this.mensaje.set('⚠ Backend no disponible — ¿el backend está corriendo en :10000?');
        }
      },
    });

    // En la solapa Pedidos no hace falta pedir solicitudes, garaje ni permisos.
    if (this.seccion() === 'pedidos') return;

    this.api.solicitudesComprador(this.api.idComprador).subscribe({
      next: propias => {
        this.solicitudes.set(propias);
        this.cargando.set(false);
        this.solicitudes().forEach(s => {
          this.cargarCotizaciones(s.id);
          this.cargarAclaraciones(s.id);
        });
      },
      error: () => {
        this.cargando.set(false);
        this.mensaje.set('⚠ Backend no disponible — ¿el backend está corriendo en :10000?');
      },
    });

    this.api.garaje(this.api.idComprador).subscribe({
      next: v => this.vehiculos.set(v),
      error: () => this.vehiculos.set([]),
    });

    this.api.mecanicos().subscribe({
      next: m => this.mecanicos.set(m),
      error: () => this.mecanicos.set([]),
    });

    this.api.autorizacionesMecanico({ ownerId: this.api.idComprador }).subscribe({
      next: a => this.autorizaciones.set(a),
      error: () => this.autorizaciones.set([]),
    });
  }

  private cargarCotizaciones(requestId: string): void {
    this.api.cotizacionesDeSolicitud(requestId).subscribe({
      next: cotizaciones => this.solicitudes.update(lista =>
        lista.map(s => (s.id === requestId ? { ...s, cotizaciones } : s))
      ),
      error: () => this.solicitudes.update(lista =>
        lista.map(s => (s.id === requestId ? { ...s, cotizaciones: [] } : s))
      ),
    });
  }

  aceptar(c: CotizacionBackend): void {
    if (!window.confirm(`¿Aceptás la cotización de $ ${this.formato(c.total_amount)}? Se generará un pedido pendiente de pago.`)) {
      return;
    }
    this.aceptandoId.set(c.id);
    this.api.aceptarCotizacion(c.id, this.api.idComprador).subscribe({
      next: orden => {
        this.aceptandoId.set(null);
        this.mensaje.set(`✅ Pedido generado — pendiente de pago ($ ${this.formato(orden.total_amount)}).`);
        this.recargar();
      },
      error: err => {
        this.aceptandoId.set(null);
        this.mensaje.set(`⚠ No se pudo aceptar: ${err?.error?.detail ?? 'error del backend'}`);
      },
    });
  }

  // ── Comprobante ──
  abrirPago(p: PedidoBackend): void {
    this.abriendoId.set(p.id);
    this.ciudadPago.set(p.delivery_city || 'Trelew');
    this.referencia.set('');
    this.archivo.set(null);
    this.errorPago.set('');
    this.cargarLogistica();
  }

  cerrarPago(): void {
    this.abriendoId.set(null);
    this.errorPago.set('');
  }

  cambiarCiudad(ciudad: string): void {
    this.ciudadPago.set(ciudad);
    this.cargarLogistica();
  }

  private cargarLogistica(): void {
    const ciudad = this.ciudadPago();
    this.corte.set(null);
    this.arancelActual.set(null);
    this.api.proximoCorte(ciudad).subscribe({
      next: corte => this.corte.set(corte),
      error: () => this.corte.set(null),
    });
    if (ciudad !== 'Trelew') {
      this.api.arancel('Trelew', ciudad).subscribe({
        next: arancel => this.arancelActual.set(arancel),
        error: () => this.arancelActual.set(null),
      });
    }
  }

  onArchivo(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    this.archivo.set(input.files?.[0] ?? null);
  }

  /** Total a transferir: repuesto (sin arancel previo) + arancel de la ciudad elegida + recargo por bulto (#37). */
  totalAPagar(p: PedidoBackend): number {
    const base = p.total_amount - (p.shipping_cost ?? 0);
    const arancel = this.arancelActual()?.total ?? 0;
    
    // Buscamos si la cotización aceptada tiene recargo por bulto grande
    const solicitud = this.solicitudes().find(s => s.id === p.parts_request_id);
    const quote = solicitud?.cotizaciones?.find(c => c.id === p.vendor_quote_id);
    const recargo = quote?.package_size === 'oversized' ? (quote.oversized_surcharge || 0) : 0;

    return Math.round((base + arancel + recargo) * 100) / 100;
  }

  enviarComprobante(p: PedidoBackend): void {
    const archivo = this.archivo();
    if (!archivo) {
      this.errorPago.set('Adjuntá la foto del comprobante de transferencia.');
      return;
    }
    if (this.ciudadPago() !== 'Trelew' && !this.arancelActual()) {
      this.errorPago.set('No se pudo calcular el arancel del tramo. Reintentá en unos segundos.');
      return;
    }
    this.subiendo.set(true);
    this.errorPago.set('');

    this.api.subirFoto(archivo, 'proof').subscribe({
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
            this.mensaje.set('✅ Comprobante enviado — queda en verificación antes del corte.');
            this.recargar();
          },
          error: err => {
            this.subiendo.set(false);
            this.errorPago.set(`⚠ ${err?.error?.detail ?? 'No se pudo registrar el comprobante.'}`);
          },
        });
      },
      error: err => {
        this.subiendo.set(false);
        this.errorPago.set(`⚠ No se pudo subir la imagen: ${err?.error?.detail ?? 'error del backend'}`);
      },
    });
  }

  // ── Seguimiento ──
  verTimeline(p: PedidoBackend): void {
    if (this.timelineAbierta() === p.id) {
      this.timelineAbierta.set(null);
      return;
    }
    this.timelineAbierta.set(p.id);
    this.api.lineaDeTiempo(p.id).subscribe({
      next: eventos => this.eventos.update(m => ({ ...m, [p.id]: eventos })),
      error: () => this.eventos.update(m => ({ ...m, [p.id]: [] })),
    });
  }

  etiquetaEvento(tipo: string): string {
    switch (tipo) {
      case 'proof_submitted': return 'Comprobante cargado';
      case 'payment_verified': return 'Transferencia acreditada';
      case 'payment_rejected': return 'Comprobante rechazado';
      default: return tipo;
    }
  }

  detalleEvento(e: EventoOrdenBackend): string {
    const d = (e.detail || {}) as Record<string, unknown>;
    if (e.event_type === 'payment_verified') {
      const ventana = d['window'] === 'morning' ? 'media mañana' : 'media tarde';
      return `${d['city'] ?? ''} · ${ventana} · tanda ${String(d['batchId'] ?? '').slice(0, 8)}`;
    }
    if (e.event_type === 'payment_rejected') {
      return String(d['reason'] ?? '');
    }
    if (e.event_type === 'proof_submitted') {
      return `$ ${this.formato(Number(d['amount'] ?? 0))} · ${d['deliveryCity'] ?? ''}`;
    }
    return '';
  }

  private cargarAclaraciones(requestId: string): void {
    this.api.aclaraciones(requestId).subscribe({
      next: aclaraciones => this.solicitudes.update(lista =>
        lista.map(s => (s.id === requestId ? { ...s, aclaraciones } : s))
      ),
      error: () => { },
    });
  }

  decidirListaMecanico(s: SolicitudBackend, approved: boolean): void {
    this.api.aprobarListaMecanico(s.id, approved).subscribe({
      next: () => {
        this.mensaje.set(approved ? '✓ Lista aprobada y enviada a cotización.' : 'Lista del mecánico rechazada.');
        this.recargar();
      },
      error: err => this.mensaje.set(`⚠ ${err?.error?.detail ?? 'No se pudo actualizar.'}`),
    });
  }

  responderConsulta(requestId: string, clarificationId: string, answerText: string): void {
    const txt = answerText.trim();
    if (!txt) return;
    this.api.responderAclaracion(clarificationId, { answerText: txt }).subscribe({
      next: () => this.cargarAclaraciones(requestId),
      error: err => this.mensaje.set(`⚠ ${err?.error?.detail ?? 'No se pudo enviar la respuesta.'}`),
    });
  }

  solicitarReembolso(p: PedidoBackend): void {
    const motivo = window.prompt('Motivo (ej: stock_break, discrepancy o cancelled):', 'stock_break');
    if (!motivo || !motivo.trim()) return;
    const reason = (['stock_break', 'no_offers', 'overpayment', 'discrepancy', 'cancelled'].includes(motivo.trim())
      ? motivo.trim()
      : 'discrepancy') as 'stock_break' | 'no_offers' | 'overpayment' | 'discrepancy' | 'cancelled';
    this.api.crearReembolso({
      orderId: p.id,
      buyerId: this.api.idComprador,
      resolutionType: 'refund_transfer',
      reason,
      amount: p.total_amount,
      notes: 'Solicitado desde panel del comprador',
    }).subscribe({
      next: () => this.mensaje.set('✓ Solicitud de reembolso enviada a Administración.'),
      error: err => this.mensaje.set(`⚠ ${err?.error?.detail ?? 'No se pudo registrar el reembolso.'}`),
    });
  }

  autorizarReceptorPedido(p: PedidoBackend): void {
    const name = window.prompt('Nombre completo de quien recibe y chequea en entrega:');
    if (!name || !name.trim()) return;
    const dni = window.prompt('DNI del receptor autorizado:');
    if (!dni || !dni.trim()) return;
    this.api.autorizarReceptor(p.id, { name: name.trim(), dni: dni.trim() }).subscribe({
      next: () => this.mensaje.set(`✓ Receptor autorizado (${name.trim()}) registrado para el pedido #${p.id.slice(0, 8)}.`),
      error: err => this.mensaje.set(`⚠ ${err?.error?.detail ?? 'No se pudo registrar el receptor.'}`),
    });
  }

  repetirPedido(p: PedidoBackend): void {
    const s = this.solicitudes().find(sol => sol.id === p.parts_request_id);
    if (!s) {
      this.mensaje.set('Buscando datos de la solicitud original...');
      this.api.solicitudesComprador(this.api.idComprador).subscribe({
        next: list => {
          const found = list.find(sol => sol.id === p.parts_request_id);
          if (found) this.hacerRepetir(found);
          else this.mensaje.set('⚠ No se pudo recuperar la solicitud original.');
        },
        error: () => this.mensaje.set('⚠ Error de conexión al recuperar solicitud.')
      });
    } else {
      this.hacerRepetir(s);
    }
  }

  private hacerRepetir(s: SolicitudBackend): void {
    const query = s.items.map(i => i.part_name).join(', ');
    this.q.set(query);
    // Convertimos los ítems de la solicitud a RepuestoCandidato para el servicio de búsqueda
    this.q.setPiezas(s.items.map(i => ({
      id: i.id,
      nombre: i.part_name,
      descripcionTecnica: i.description || '',
      marca: '',
      compatibilidad: [],
      stockLocal: false,
      precioRango: 'A cotizar',
      fuente: 'toolbox-backend',
      imagen: i.sample_photo_url || undefined
    })));
    this.mensaje.set('✓ Búsqueda recuperada. Redirigiendo...');
    setTimeout(() => this.router.navigate(['/buscar']), 800);
  }

  verConstanciaInterna(p: PedidoBackend): void {
    const win = window.open('', '_blank', 'width=540,height=620');
    if (!win) return;
    win.document.write(`
      <html><head><title>Constancia Hoy Repuestos #${p.id.slice(0, 8)}</title></head>
      <body style="font-family:monospace;padding:24px;background:#111;color:#f5f5f5">
        <h2>TOOLBOX PATAGONIA · CONSTANCIA INTERNA DE OPERACIÓN</h2>
        <p style="color:#aaa">Documento interno no fiscal (sin validez como factura AFIP)</p>
        <hr style="border-color:#333"/>
        <p><strong>Operación:</strong> #${p.id}</p>
        <p><strong>Ciudad destino:</strong> ${p.delivery_city ?? 'Trelew'}</p>
        <p><strong>Estado:</strong> ${p.status}</p>
        <p><strong>Total transferido:</strong> ARS $ ${this.formato(p.total_amount)}</p>
        <p><strong>Fecha:</strong> ${new Date(p.created_at ?? Date.now()).toLocaleString('es-AR')}</p>
        <hr style="border-color:#333"/>
        <p>Regla operativa: Chequeo presencial en entrega = sin devolución.</p>
        <button onclick="window.print()" style="margin-top:16px;padding:8px 16px;cursor:pointer">Imprimir / Guardar PDF</button>
      </body></html>
    `);
    win.document.close();
  }

  habilitarMecanico(vehicleId: string, mechanicId: string): void {
    if (!vehicleId || !mechanicId) return;
    this.api.otorgarAutorizacion({ vehicleId, ownerId: this.api.idComprador, mechanicId, hours: 72 }).subscribe({
      next: () => {
        this.mensaje.set('✓ Permiso temporal habilitado por 72 horas.');
        this.recargar();
      },
      error: err => this.mensaje.set(`⚠ ${err?.error?.detail ?? 'No se pudo habilitar.'}`),
    });
  }

  revocarPermiso(authId: string): void {
    this.api.revocarAutorizacion(authId, this.api.idComprador).subscribe({
      next: () => {
        this.mensaje.set('Permiso del mecánico revocado.');
        this.recargar();
      },
      error: err => this.mensaje.set(`⚠ ${err?.error?.detail ?? 'No se pudo revocar.'}`),
    });
  }

  /** Etiqueta honesta: el comprador espera respuestas, no un chequeo de stock. */
  estadoSolicitud(s: SolicitudBackend & { cotizaciones?: CotizacionBackend[] }): string {
    if (s.status === 'PENDING_OWNER_APPROVAL') return 'Revisá la lista de tu mecánico';
    if (s.cotizaciones && s.cotizaciones.length > 0) return 'Respuestas recibidas';
    return 'Esperando respuesta';
  }

  formato(n: number): string {
    return n.toLocaleString('es-AR');
  }

  fotosDeCotizacion(url: string | null): string[] {
    if (!url) return [];
    return url.split(',');
  }
}
