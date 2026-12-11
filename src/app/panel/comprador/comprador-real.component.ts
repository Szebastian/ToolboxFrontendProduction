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
    .campo-pago{background:rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.15);border-radius:.75rem;padding:.6rem .75rem;color:#E7E5E4;font-size:13px;outline:none}
    .campo-pago:focus{border-color:rgba(245,195,66,.6)}
  `],
  template: `
  <div class="console-real p-4 space-y-4 text-white">

    <!-- ══ Sección Solicitudes: cotizaciones + avisos de pedidos ══ -->
    @if (seccion() === 'solicitudes') {

    <!-- Encabezado -->
    <div class="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
      <div class="flex items-center gap-2.5 min-w-0">
        <span class="w-9 h-9 rounded-xl bg-amber-400/10 text-amber-300 flex items-center justify-center shrink-0">
          <svg aria-hidden="true" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"></path></svg>
        </span>
        <span class="min-w-0">
          <span class="block text-[11px] font-bold uppercase tracking-wider text-stone-500">Esperando respuestas</span>
          <h3 class="text-[15px] font-black tracking-tight text-white truncate">Cotizaciones de repuestos</h3>
        </span>
      </div>
      <button (click)="recargar()" class="inline-flex items-center gap-1.5 min-h-[44px] px-2 -my-1 text-[11px] font-bold text-amber-300 hover:text-amber-200 transition cursor-pointer shrink-0" aria-label="Actualizar cotizaciones">
        <svg aria-hidden="true" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>
        Actualizar
      </button>
    </div>

    <p class="text-[11px] leading-relaxed text-stone-400">Pedí repuestos desde el inicio — acá llegan las respuestas de los repuesteros.</p>

    @if (mensaje()) {
      <p class="text-[11px] font-bold text-amber-300 bg-amber-400/10 border border-amber-400/30 rounded-xl px-3 py-2">{{ mensaje() }}</p>
    }

    <!-- Lista de solicitudes + cotizaciones recibidas -->
    <div class="space-y-3">
      @if (cargando()) {
        <p class="text-[13px] text-stone-500">Cargando solicitudes…</p>
      } @else if (solicitudes().length === 0) {
        <div class="rounded-2xl border border-dashed border-white/15 p-5 text-center space-y-3">
          <p class="text-[13px] text-stone-400 leading-snug">Todavía no tenés solicitudes activas — buscá un repuesto en el inicio para empezar.</p>
          <button (click)="irAInicio()" class="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-[13px] font-black transition cursor-pointer">
            <span>Buscar repuestos</span>
            <svg aria-hidden="true" class="w-4 h-4 stroke-[2.5]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"></path></svg>
          </button>
        </div>
      }

      @for (s of solicitudesVisibles(); track s.id) {
        <div class="bg-black/40 border border-white/10 rounded-2xl p-4">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-[11px] text-stone-500">{{ s.created_at | date:'dd/MM HH:mm' }} · Pedido enviado</span>
              <span class="px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 text-[11px] font-bold border border-amber-400/30">
                {{ (s.current_broadcast_wave ?? 1) >= 2 ? 'Red completa' : (s.origin_city || 'Tu zona') }}
              </span>
            </div>
            <div class="flex items-center gap-2">
              <span class="px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 text-[11px] font-black border border-amber-400/40">{{ estadoSolicitud(s) }}</span>
            </div>
          </div>

          @if (s.status === 'PENDING_OWNER_APPROVAL') {
            <div class="mb-3 p-2.5 rounded-xl bg-amber-400/10 border border-amber-400/30 flex flex-wrap items-center justify-between gap-2">
              <span class="text-[11px] text-amber-200">Lista armada por tu mecánico esperando aprobación</span>
              <div class="flex gap-2">
                <button (click)="decidirListaMecanico(s, true)" class="min-h-[44px] px-3 rounded-lg bg-emerald-400 text-stone-950 text-[11px] font-black cursor-pointer">APROBAR</button>
                <button (click)="decidirListaMecanico(s, false)" class="min-h-[44px] px-3 rounded-lg bg-rose-500/20 text-rose-200 border border-rose-500/40 text-[11px] font-bold cursor-pointer">RECHAZAR</button>
              </div>
            </div>
          }

          @for (it of s.items; track it.id) {
            <div class="flex items-center gap-3">
              @if (it.sample_photo_url) {
                <img [src]="it.sample_photo_url" alt="Foto de la pieza" class="h-12 w-12 rounded-lg object-cover border border-white/15 shrink-0" />
              }
              <div class="min-w-0">
                <p class="text-[15px] font-bold text-stone-100">{{ it.part_name }} <span class="text-stone-500 font-normal">× {{ it.quantity }}</span></p>
                @if (it.position_side || it.variant_spec) {
                  <p class="text-[11px] text-stone-400">{{ it.position_side || '' }} {{ it.variant_spec || '' }}</p>
                }
              </div>
            </div>
          }

          <!-- Consultas estructuradas en panel (cero WhatsApp) -->
          @if (s.aclaraciones && s.aclaraciones.length > 0) {
            <div class="mt-2.5 space-y-1.5 border-t border-white/10 pt-2">
              @for (ac of s.aclaraciones; track ac.id) {
                <div class="bg-white/5 rounded-lg p-2 text-[11px] space-y-1">
                  <p class="text-amber-200">❓ Consulta ({{ ac.sender_role }}): {{ ac.question_text }}</p>
                  @if (ac.answer_text) {
                    <p class="text-emerald-300">✓ Respuesta: {{ ac.answer_text }}</p>
                  } @else {
                    <div class="flex gap-1.5">
                      <input #respInput placeholder="Responder en panel (sin teléfonos)…" class="campo-pago flex-1 min-h-[44px]" />
                      <button (click)="responderConsulta(s.id, ac.id, respInput.value); respInput.value = ''" class="min-h-[44px] px-2.5 rounded-lg bg-amber-400 text-stone-950 font-black cursor-pointer">Responder</button>
                    </div>
                  }
                </div>
              }
            </div>
          }

          <!-- Cotizaciones recibidas -->
          <div class="mt-3 space-y-1.5">
            @if (s.cotizaciones === undefined) {
              <p class="text-[11px] text-stone-600">Buscando cotizaciones…</p>
            } @else if (s.cotizaciones && s.cotizaciones.length > 0) {
              @for (c of s.cotizaciones; track c.id) {
                <div class="flex items-center justify-between gap-3 bg-white/5 border border-white/10 rounded-xl px-3 py-2">
                  <div class="flex items-center gap-3 min-w-0">
                    @if (c.item_photo_url) {
                      <div class="flex -space-x-3 overflow-hidden shrink-0">
                        @for (foto of fotosDeCotizacion(c.item_photo_url); track foto) {
                          <img [src]="foto" alt="Foto del repuesto real" loading="lazy" decoding="async" class="h-14 w-14 rounded-lg object-cover border-2 border-[#121110] shadow-md" />
                        }
                      </div>
                    }
                    <div class="min-w-0">
                      <p class="text-[11px] font-bold text-stone-200 truncate">
                        {{ c.part_brand || 'Repuesto' }}
                        @if (c.item_condition) { <span class="text-stone-500 font-normal">· {{ c.item_condition }}</span> }
                        @if (c.package_size === 'oversized') {
                          <span class="ml-1 px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300 text-[11px]">Bulto grande +$ {{ formato(c.oversized_surcharge || 0) }}</span>
                        }
                      </p>
                      <p class="text-[11px] text-stone-400 truncate">
                        {{ c.branch_city || 'Corredor Patagónico' }}
                        @if (c.notes) { <span class="text-stone-500"> · {{ c.notes }}</span> }
                      </p>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <div class="text-right">
                      <p class="text-[15px] font-black text-emerald-300">{{ c.currency }} $ {{ formato(c.total_amount) }}</p>
                      <p class="text-[11px] text-stone-500">vence {{ c.expires_at | date:'dd/MM HH:mm' }}</p>
                    </div>
                    @if (c.status === 'SUBMITTED') {
                      <button (click)="aceptar(c)" [disabled]="aceptandoId() === c.id"
                        class="min-h-[44px] px-3 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 text-stone-950 text-[11px] font-black transition cursor-pointer">
                        {{ aceptandoId() === c.id ? '…' : 'ACEPTAR' }}
                      </button>
                    }
                  </div>
                </div>
              }
            } @else {
              <p class="text-[11px] text-stone-600">⏳ Sin cotizaciones todavía — los repuesteros la ven al instante.</p>
            }
          </div>
        </div>
      }

      @if (solicitudes().length > PASO_LISTA) {
        <button type="button" (click)="todasLasSolicitudes.set(!todasLasSolicitudes())"
          [attr.aria-expanded]="todasLasSolicitudes()"
          class="w-full min-h-[44px] rounded-xl bg-white/[0.06] hover:bg-white/10 border border-white/15 text-[13px] font-bold text-stone-200 transition cursor-pointer">
          {{ todasLasSolicitudes() ? 'Mostrar menos' : 'Ver las ' + (solicitudes().length - PASO_LISTA) + ' solicitudes anteriores' }}
        </button>
      }
    </div>

    <!-- Aviso: los pedidos reales viven en la solapa Pedidos del menú inferior -->
    @if (pendientesPago() > 0) {
      <button type="button" (click)="irAPedidos.emit()" class="w-full min-h-[44px] rounded-xl bg-rose-400/10 hover:bg-rose-400/15 border border-rose-400/30 px-3 flex items-center justify-between gap-2 text-left transition cursor-pointer">
        <span class="text-[13px] font-bold text-rose-200">{{ pendientesPago() }} pedidos esperan comprobante</span>
        <span class="text-[11px] font-black text-rose-300 shrink-0">Ir a Pedidos →</span>
      </button>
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
      <button (click)="recargar()" class="inline-flex items-center gap-1.5 min-h-[44px] px-2 -my-1 text-[11px] font-bold text-amber-300 hover:text-amber-200 transition cursor-pointer shrink-0" aria-label="Actualizar pedidos">
        <svg aria-hidden="true" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>
        Actualizar
      </button>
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
      @for (p of pedidos(); track p.id) {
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
  `
})
export class CompradorRealComponent implements OnInit, OnDestroy {

  private readonly api = inject(DemoApiService);
  private readonly sb = inject(SupabaseService);
  private readonly router = inject(Router);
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

  /** Pedidos que todavía esperan que el comprador cargue (o recargue) el comprobante. */
  pendientesPago = computed(() =>
    this.pedidos().filter(p =>
      p.latest_proof_status !== 'pending' &&
      p.status !== 'paid' &&
      p.status !== 'delivered',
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

  /** Total a transferir: repuesto (sin arancel previo) + arancel de la ciudad elegida. */
  totalAPagar(p: PedidoBackend): number {
    const base = p.total_amount - (p.shipping_cost ?? 0);
    return Math.round((base + (this.arancelActual()?.total ?? 0)) * 100) / 100;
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

  verConstanciaInterna(p: PedidoBackend): void {
    const win = window.open('', '_blank', 'width=540,height=620');
    if (!win) return;
    win.document.write(`
      <html><head><title>Constancia Toolbox #${p.id.slice(0, 8)}</title></head>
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
