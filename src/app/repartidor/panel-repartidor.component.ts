import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { RolBadgeComponent } from '../rol-badge.component';
import {
  CorteBackend,
  DemoApiService,
  IncidenteRepartoBackend,
  TramoEnvioBackend,
} from '../../application/services/demo-api.service';
import { SupabaseService } from '../../application/services/supabase.service';
import { SonidoService } from '../core/sonido.service';
import { BotonSonidoComponent } from '../shared/boton-sonido.component';

// Consola real de Repartidor (Bloque 3): hoja de ruta multi-tarea, filtro en origen,
// trazabilidad por 3 tramos, espera en puerta, cierre con foto sin devolución e incidentes críticos.
@Component({
  selector: 'app-panel-repartidor',
  standalone: true,
  imports: [CommonModule, FormsModule, RolBadgeComponent, BotonSonidoComponent],
  styles: [`
    :host{display:block;min-height:100vh;min-height:100svh;background:radial-gradient(120% 90% at 50% -10%, #8B4527 0%, #6B3418 30%, #3A1B0D 65%, var(--m3-surface-deep) 100%);color:var(--m3-on-surface);font-family:'Plus Jakarta Sans',sans-serif}
    .dark-console{background:rgba(18,17,16,.92);backdrop-filter:blur(32px);-webkit-backdrop-filter:blur(32px);border:1px solid rgba(255,255,255,.12);box-shadow:0 30px 70px -15px rgba(0,0,0,.8),0 0 0 1px rgba(0,0,0,.4)}
    .metric{background:var(--surface-elevated,var(--m3-surface-container-high));border:1px solid rgba(255,255,255,.08);transition:all .22s cubic-bezier(.16,1,.3,1)}
    .leg-card{background:var(--surface-card,var(--m3-surface-container));border:1px solid rgba(255,255,255,.1);border-radius:1rem}
  `],
  template: `
  <button (click)="volver()" style="position:fixed;bottom:14px;left:14px;z-index:40;margin:0;background:rgba(14,15,18,.65);color:var(--text-secondary);border:1px solid rgba(255,255,255,.14);padding:7px 14px;border-radius:999px;font-weight:600;font-size:12px;font-family:'JetBrains Mono',monospace;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);cursor:pointer;transition:all .2s ease">← Volver</button>

  <div class="max-w-6xl mx-auto px-4 sm:px-6 py-8 pb-24">
    <!-- HEADER -->
    <header class="flex flex-wrap items-center justify-between gap-4 mb-8">
      <a href="#" (click)="volver(); $event.preventDefault()" class="flex items-center gap-3 group">
        <img src="/hoy-mark.png" alt="Hoy Repuestos" class="w-12 h-12 rounded-2xl object-contain group-hover:scale-105 transition-transform duration-300" />
        <div>
          <div class="text-base font-extrabold tracking-tight leading-none">HOY <span class="font-mono text-amber-400">REPUESTOS</span></div>
          <div class="text-[10px] text-stone-400 font-mono tracking-wider mt-1">Panel de Repartidor · 2 Ventanas &amp; 3 Tramos</div>
        </div>
      </a>
      <div class="flex items-center gap-2">
        <app-boton-sonido />
        <app-rol-badge />
      </div>
    </header>

    <!-- CONSOLA -->
    <section class="dark-console rounded-3xl p-5 sm:p-8 space-y-6">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 class="text-2xl font-extrabold tracking-tight">Hoja de Ruta Interurbana</h1>
          <p class="text-sm text-stone-400 mt-1">
            @if (corte()) {
              Próxima salida: <span class="text-amber-300 font-bold">{{ corte()!.windowLabel }}</span> · cierra en {{ corte()!.minutesRemaining }} min
            } @else {
              Corredor Trelew · Rawson · Gaiman · Puerto Madryn · Comodoro
            }
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button (click)="recargar()" [disabled]="cargando()" class="min-h-[40px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-mono text-cyan-300 cursor-pointer">
            ↻ actualizar
          </button>
          <button (click)="reportarCritico()" class="min-h-[40px] px-3.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-200 text-xs font-black cursor-pointer">
            🚨 INCIDENTE CRÍTICO
          </button>
        </div>
      </div>

      <!-- Métricas reales -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div class="metric rounded-2xl p-4">
          <div class="text-[10px] font-mono text-stone-400 tracking-widest mb-1">TRAMOS ACTIVOS</div>
          <div class="text-2xl font-extrabold text-white">{{ activosCount() }}</div>
        </div>
        <div class="metric rounded-2xl p-4">
          <div class="text-[10px] font-mono text-stone-400 tracking-widest mb-1">ENTREGADOS</div>
          <div class="text-2xl font-extrabold text-emerald-400">{{ entregadosCount() }}</div>
        </div>
        <div class="metric rounded-2xl p-4">
          <div class="text-[10px] font-mono text-stone-400 tracking-widest mb-1">BLOQUEADOS / CONGELADOS</div>
          <div class="text-2xl font-extrabold text-rose-400">{{ bloqueadosCount() }}</div>
        </div>
        <div class="metric rounded-2xl p-4">
          <div class="text-[10px] font-mono text-stone-400 tracking-widest mb-1">INCIDENTES</div>
          <div class="text-2xl font-extrabold text-amber-300">{{ incidentes().length }}</div>
        </div>
      </div>

      @if (mensaje()) {
        <p class="text-xs font-mono text-cyan-300">{{ mensaje() }}</p>
      }

      <!-- Filtros por tramo -->
      <div class="flex flex-wrap gap-2">
        @for (f of filtros; track f.key) {
          <button (click)="filtroTramo.set(f.key)"
            [class]="'min-h-[38px] px-3 rounded-xl text-xs font-mono cursor-pointer transition ' + (filtroTramo() === f.key ? 'bg-amber-400 text-stone-950 font-black' : 'bg-white/5 text-stone-300 border border-white/10')">
            {{ f.label }}
          </button>
        }
      </div>

      <!-- Lista de tramos -->
      @if (cargando()) {
        <p class="text-xs font-mono text-stone-400">Cargando hoja de ruta…</p>
      } @else if (tramosFiltrados().length === 0) {
        <div class="leg-card p-6 text-center text-xs font-mono text-stone-400">
          No hay tramos asignados en esta vista. Cuando Administración acredita un comprobante, los tramos aparecen acá automáticamente.
        </div>
      } @else {
        <div class="space-y-3">
          @for (leg of tramosFiltrados(); track leg.id) {
            <div class="leg-card p-4 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30 text-[10px] font-mono font-black">
                    TRAMO {{ leg.leg_number }} · {{ etiquetaTramo(leg.leg_type) }}
                  </span>
                  <span class="text-xs font-bold text-white">{{ leg.origin_city }} → {{ leg.destination_city }}</span>
                  <span class="text-[10px] font-mono text-stone-400">Pedido #{{ leg.order_id.slice(0, 8) }}</span>
                </div>
                <span class="px-2 py-0.5 rounded-full bg-white/10 text-stone-200 text-[10px] font-mono font-bold uppercase">{{ leg.status }}</span>
              </div>

              @if (leg.orders?.authorized_receiver_name) {
                <p class="text-[11px] font-mono text-cyan-300">
                  Recepción delegada autorizada: {{ leg.orders!.authorized_receiver_name }} (DNI {{ leg.orders!.authorized_receiver_dni }})
                </p>
              }

              @if (leg.origin_discrepancy_reason) {
                <p class="text-[11px] font-mono text-rose-300">⚠ Discrepancia en origen: {{ leg.origin_discrepancy_reason }}</p>
              }

              <!-- Acciones según tipo de tramo -->
              <div class="flex flex-wrap items-center gap-2">
                @if (leg.leg_type === 'origin_pickup' && leg.status === 'pending') {
                  <button (click)="aprobarOrigen(leg)" class="min-h-[40px] px-3 rounded-xl bg-emerald-400 text-stone-950 text-[11px] font-black cursor-pointer">
                    ✓ Filtro origen OK (Retirar)
                  </button>
                  <button (click)="bloquearOrigen(leg)" class="min-h-[40px] px-3 rounded-xl bg-rose-500/20 text-rose-200 border border-rose-500/40 text-[11px] font-bold cursor-pointer">
                    ✕ Bloquear discrepancia
                  </button>
                }

                @if (leg.leg_type === 'intercity_transit' && leg.status !== 'arrived_city' && leg.status !== 'frozen') {
                  <button (click)="arribarCiudad(leg)" class="min-h-[40px] px-3 rounded-xl bg-cyan-400 text-stone-950 text-[11px] font-black cursor-pointer">
                    📍 Registrar arribo a {{ leg.destination_city }}
                  </button>
                }

                @if (leg.leg_type === 'destination_delivery' && leg.status !== 'delivered' && leg.status !== 'frozen') {
                  @if (!leg.door_arrived_at) {
                    <button (click)="llegarPuerta(leg)" class="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-stone-100 text-[11px] font-bold cursor-pointer">
                      ⏱ Llegué a puerta (espera {{ leg.door_wait_limit_minutes }} min)
                    </button>
                  }
                  <button (click)="abrirCierre(leg)" class="min-h-[40px] px-3 rounded-xl bg-emerald-400 text-stone-950 text-[11px] font-black cursor-pointer">
                    📷 Cerrar con foto (sin devolución)
                  </button>
                  <button (click)="incidenciaPuerta(leg)" class="min-h-[40px] px-3 rounded-xl bg-amber-400/20 text-amber-200 border border-amber-400/40 text-[11px] font-bold cursor-pointer">
                    Ausente / Reprogramar
                  </button>
                }
              </div>

              <!-- Modal inline de cierre con foto y conformidad sin devolución (#17, #43) -->
              @if (cerrandoLegId() === leg.id) {
                <div class="p-3 rounded-xl bg-black/50 border border-emerald-400/30 space-y-2.5">
                  <p class="text-[11px] font-mono text-emerald-300 font-bold">Regla: Chequeo presencial en entrega = sin devolución</p>
                  <input type="file" accept="image/*" (change)="onFotoEntrega($event)" class="block w-full text-[11px] text-stone-300" />
                  <label class="flex items-center gap-2 text-xs text-stone-200 cursor-pointer">
                    <input type="checkbox" [(ngModel)]="conformidadSinDevolucion" />
                    <span>El titular o receptor autorizado revisó la pieza y confirma conformidad sin devolución.</span>
                  </label>
                  <div class="flex gap-2">
                    <button (click)="confirmarEntrega(leg)" [disabled]="!fotoEntrega() || !conformidadSinDevolucion || enviando()"
                      class="min-h-[40px] px-4 rounded-xl bg-emerald-400 disabled:opacity-40 text-stone-950 text-xs font-black cursor-pointer">
                      {{ enviando() ? 'GUARDANDO…' : 'CONFIRMAR ENTREGA DEFINITIVA' }}
                    </button>
                    <button (click)="cerrandoLegId.set(null)" class="min-h-[40px] px-3 rounded-xl bg-white/10 text-stone-300 text-xs cursor-pointer">Cancelar</button>
                  </div>
                </div>
              }
            </div>
          }
        </div>
      }
    </section>
  </div>
  `,
})
export class PanelRepartidorComponent implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly api = inject(DemoApiService);
  private readonly sb = inject(SupabaseService);
  public readonly sonido = inject(SonidoService);
  private desuscribir?: () => void;
  /** Tramos ya vistos: un id nuevo significa un viaje recién asignado. */
  private tramosConocidos: Set<string> | null = null;

  tramos = signal<TramoEnvioBackend[]>([]);
  incidentes = signal<IncidenteRepartoBackend[]>([]);
  corte = signal<CorteBackend | null>(null);
  cargando = signal(false);
  enviando = signal(false);
  mensaje = signal<string | null>(null);

  filtroTramo = signal<'all' | 'origin_pickup' | 'intercity_transit' | 'destination_delivery'>('all');
  readonly filtros: { key: 'all' | 'origin_pickup' | 'intercity_transit' | 'destination_delivery'; label: string }[] = [
    { key: 'all', label: 'Todos los tramos' },
    { key: 'origin_pickup', label: '1. Retiro en origen' },
    { key: 'intercity_transit', label: '2. Tránsito interurbano' },
    { key: 'destination_delivery', label: '3. Entrega en destino' },
  ];

  cerrandoLegId = signal<string | null>(null);
  fotoEntrega = signal<File | null>(null);
  conformidadSinDevolucion = false;

  tramosFiltrados = computed(() => {
    const f = this.filtroTramo();
    return f === 'all' ? this.tramos() : this.tramos().filter(t => t.leg_type === f);
  });

  activosCount = computed(() => this.tramos().filter(t => !['delivered', 'frozen', 'blocked_discrepancy'].includes(t.status)).length);
  entregadosCount = computed(() => this.tramos().filter(t => t.status === 'delivered').length);
  bloqueadosCount = computed(() => this.tramos().filter(t => ['frozen', 'blocked_discrepancy'].includes(t.status)).length);

  ngOnInit(): void {
    this.sonido.precargarRol('courier');
    this.recargar();
    this.desuscribir = this.sb.suscribirTablas(
      'rt-repartidor',
      ['shipment_legs', 'delivery_incidents', 'dispatch_batches'],
      () => this.recargar(),
    );
  }

  ngOnDestroy(): void {
    this.desuscribir?.();
    this.sonido.detenerAlerta('trip-assigned');
  }

  volver(): void { this.router.navigate(['/']); }

  recargar(): void {
    this.cargando.set(true);
    this.api.hojaDeRuta().subscribe({
      next: list => {
        this.detectarViajeNuevo(list);
        this.tramos.set(list);
        this.cargando.set(false);
      },
      error: () => {
        this.cargando.set(false);
        this.mensaje.set('⚠ No se pudo cargar la hoja de ruta — revisá el backend y la migración 10.');
      },
    });
    this.api.incidentesReparto().subscribe({
      next: list => this.incidentes.set(list),
      error: () => this.incidentes.set([]),
    });
    this.api.proximoCorte('Trelew').subscribe({
      next: c => this.corte.set(c),
      error: () => {},
    });
  }

  /**
   * La hoja de ruta llega completa en cada refresco (polling + realtime), así que
   * comparamos ids: un tramo activo que no estaba antes es un viaje recién
   * asignado y suena hasta que el repartidor lo abre o acepta.
   */
  private detectarViajeNuevo(list: TramoEnvioBackend[]): void {
    const activos = list.filter(t => !['delivered', 'frozen', 'blocked_discrepancy'].includes(t.status));
    const ids = new Set(activos.map(t => t.id));
    if (this.tramosConocidos) {
      const nuevo = activos.some(t => !this.tramosConocidos!.has(t.id));
      if (nuevo) this.sonido.iniciarAlerta('trip-assigned');
    }
    this.tramosConocidos = ids;
  }

  etiquetaTramo(tipo: TramoEnvioBackend['leg_type']): string {
    switch (tipo) {
      case 'origin_pickup': return 'Retiro origen';
      case 'intercity_transit': return 'Tránsito';
      case 'destination_delivery': return 'Entrega destino';
    }
  }

  aprobarOrigen(leg: TramoEnvioBackend): void {
    this.sonido.detenerAlerta('trip-assigned');
    this.api.chequeoOrigen(leg.id, { ok: true }).subscribe({
      next: () => {
        this.mensaje.set('✓ Filtro de origen aprobado — listo para despacho.');
        this.sonido.reproducir('action-success');
        this.recargar();
      },
    });
  }

  bloquearOrigen(leg: TramoEnvioBackend): void {
    const motivo = window.prompt('Motivo de discrepancia en el local (frena el retiro):');
    if (!motivo || !motivo.trim()) return;
    this.api.chequeoOrigen(leg.id, { ok: false, discrepancyReason: motivo.trim() }).subscribe({
      next: () => {
        this.mensaje.set('⛔ Retiro bloqueado por discrepancia — Administración notificada.');
        this.recargar();
      },
    });
  }

  arribarCiudad(leg: TramoEnvioBackend): void {
    this.api.marcarArriboCiudad(leg.id).subscribe({
      next: () => {
        this.mensaje.set(`📍 Arribo a ${leg.destination_city} registrado.`);
        this.recargar();
      },
    });
  }

  llegarPuerta(leg: TramoEnvioBackend): void {
    this.api.marcarLlegadaPuerta(leg.id).subscribe({
      next: () => {
        this.mensaje.set('⏱ Reloj de espera en puerta iniciado.');
        this.recargar();
      },
    });
  }

  abrirCierre(leg: TramoEnvioBackend): void {
    this.sonido.detenerAlerta('trip-assigned');
    this.cerrandoLegId.set(leg.id);
    this.fotoEntrega.set(null);
    this.conformidadSinDevolucion = false;
  }

  onFotoEntrega(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    this.fotoEntrega.set(input.files?.[0] ?? null);
  }

  confirmarEntrega(leg: TramoEnvioBackend): void {
    const file = this.fotoEntrega();
    if (!file || !this.conformidadSinDevolucion) return;
    this.enviando.set(true);
    this.api.subirFoto(file, 'part').subscribe({
      next: url => {
        this.api.entregarSinDevolucion(leg.id, { photoUrl: url, noReturnConfirmed: true }).subscribe({
          next: () => {
            this.enviando.set(false);
            this.cerrandoLegId.set(null);
            this.mensaje.set('✅ Entrega cerrada con foto y conformidad sin devolución.');
            this.sonido.reproducir('delivery-completed');
            this.recargar();
          },
          error: err => {
            this.enviando.set(false);
            this.mensaje.set(`⚠ ${err?.error?.detail ?? 'Error al cerrar entrega.'}`);
            this.sonido.reproducir('validation-error');
          },
        });
      },
      error: () => {
        this.enviando.set(false);
        this.mensaje.set('⚠ No se pudo subir la foto de entrega.');
      },
    });
  }

  incidenciaPuerta(leg: TramoEnvioBackend): void {
    const nota = window.prompt('Detalle de espera / reprogramación (ej: destinatario ausente):', 'Destinatario ausente');
    if (!nota) return;
    this.api.reportarIncidente({
      legId: leg.id,
      batchId: leg.batch_id ?? undefined,
      orderId: leg.order_id,
      courierId: this.api.idRepartidor,
      incidentType: 'door_absent',
      notes: nota,
    }).subscribe({
      next: () => {
        this.mensaje.set('Entrega reprogramada a la próxima ventana.');
        this.recargar();
      },
    });
  }

  reportarCritico(): void {
    const tipo = window.prompt('Tipo de incidente crítico (crash / robbery / breakdown):', 'breakdown');
    if (!tipo || !['crash', 'robbery', 'breakdown'].includes(tipo.trim())) return;
    const nota = window.prompt('Detalle breve para Administración:') || '';
    const primerTramo = this.tramos().find(t => t.batch_id);
    this.api.reportarIncidente({
      legId: primerTramo?.id,
      batchId: primerTramo?.batch_id ?? undefined,
      orderId: primerTramo?.order_id,
      courierId: this.api.idRepartidor,
      incidentType: tipo.trim() as 'crash' | 'robbery' | 'breakdown',
      notes: nota,
    }).subscribe({
      next: () => {
        this.mensaje.set('🚨 Incidente crítico reportado: tanda congelada hasta intervención de Administración.');
        this.recargar();
      },
    });
  }
}
