import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DemoApiService, PagoPendienteBackend, ReembolsoBackend, TandaBackend } from '../../application/services/demo-api.service';
import { SupabaseService } from '../../application/services/supabase.service';
import { AdminGobiernoComponent } from './admin-gobierno.component';

// Bandeja REAL de verificación de transferencias (feature #41).
// Vive dentro del panel admin; reemplaza el toast de muestra por datos del
// backend: comprobante, monto, referencia, ciudad y orden.
@Component({
  selector: 'app-admin-pagos',
  standalone: true,
  imports: [CommonModule, AdminGobiernoComponent],
  styles: [`
    .pago-card{background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.12);border-radius:1rem}
    .pago-thumb{border:1px solid rgba(34,211,238,.35);border-radius:.75rem;object-fit:cover}
  `],
  template: `
  <div class="space-y-4">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <span class="text-[10px] font-mono text-cyan-400 font-bold uppercase tracking-wider">Circuito de pago</span>
        <h1 class="text-xl sm:text-2xl font-black text-white tracking-tight">Verificación de transferencias</h1>
        <p class="text-[11px] font-mono text-stone-400 mt-1">
          Al aprobar se acredita el pago y el pedido entra en la próxima salida (media mañana / media tarde).
        </p>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <span class="px-2.5 py-1 rounded-full bg-cyan-400/15 text-cyan-300 border border-cyan-400/40 text-[10px] font-mono font-black">
          {{ pagos().length }} pendiente{{ pagos().length === 1 ? '' : 's' }}
        </span>
        <button (click)="recargar()" [disabled]="cargando()"
          class="inline-flex items-center min-h-[44px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] font-mono text-cyan-300 disabled:opacity-40 transition cursor-pointer">
          ↻ actualizar
        </button>
      </div>
    </div>

    @if (mensaje()) {
      <p class="text-[11px] font-mono text-cyan-300">{{ mensaje() }}</p>
    }

    @if (cargando()) {
      <p class="text-xs font-mono text-stone-500">Cargando comprobantes…</p>
    } @else if (pagos().length === 0) {
      <div class="pago-card p-6 text-center">
        <p class="text-sm font-bold text-stone-300">No hay comprobantes pendientes.</p>
        <p class="text-[11px] font-mono text-stone-500 mt-1">Los pagos cargados por los compradores aparecen acá para acreditar.</p>
      </div>
    } @else {
      <div class="space-y-3">
        @for (p of pagos(); track p.id) {
          <div class="pago-card p-4">
            <div class="flex flex-col md:flex-row md:items-center gap-4">
              <a [href]="p.proof_url" target="_blank" rel="noopener" class="shrink-0" aria-label="Abrir comprobante">
                <img [src]="p.proof_url" alt="Comprobante de transferencia" class="pago-thumb h-20 w-20" />
              </a>

              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <p class="text-sm font-black text-white">Pedido #{{ p.order_id.slice(0, 8) }}</p>
                  <span class="px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 text-[9px] font-mono font-black border border-amber-400/40">PENDIENTE</span>
                  @if (p.orders?.delivery_city) {
                    <span class="px-2 py-0.5 rounded-full bg-white/10 text-stone-300 text-[9px] font-mono border border-white/15">{{ p.orders!.delivery_city }}</span>
                  }
                </div>
                <p class="text-[11px] text-stone-300 truncate">
                  {{ p.buyer?.full_name || 'Comprador' }}
                  <span class="text-stone-500">· {{ p.buyer?.email || 'sin email' }}</span>
                </p>
                <p class="text-[10px] font-mono text-stone-400">
                  $ {{ formato(p.amount) }} · {{ p.reference || 'sin referencia' }} ·
                  {{ p.transferred_at | date:'dd/MM HH:mm' }}
                </p>
              </div>

              <div class="flex flex-wrap items-center gap-2 shrink-0">
                <button (click)="aprobar(p)" [disabled]="procesandoId() === p.id"
                  class="min-h-[44px] px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 text-stone-950 text-[10px] font-black transition cursor-pointer">
                  {{ procesandoId() === p.id ? '…' : 'ACREDITAR' }}
                </button>
                <button (click)="rechazar(p)" [disabled]="procesandoId() === p.id"
                  class="min-h-[44px] px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-40 text-rose-200 border border-rose-500/40 text-[10px] font-black transition cursor-pointer">
                  RECHAZAR
                </button>
              </div>
            </div>
          </div>
        }
      </div>
    }

    <!-- Salidas y cupos (feature #43) -->
    @if (tandasVisibles().length) {
      <div class="pt-2 space-y-2">
        <h2 class="text-[11px] font-mono font-black text-stone-300 uppercase tracking-wider">Salidas y cupos</h2>
        <div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
          @for (t of tandasVisibles(); track t.id) {
            <div class="pago-card p-3">
              <div class="flex items-center justify-between gap-2">
                <p class="text-[11px] font-black text-white">{{ t.city }}</p>
                <span class="px-2 py-0.5 rounded-full bg-white/10 text-stone-300 text-[9px] font-mono border border-white/15">
                  {{ t.dispatch_window === 'morning' ? 'Media mañana' : 'Media tarde' }}
                </span>
              </div>
              <p class="text-[10px] font-mono text-stone-400 mt-0.5">corte {{ t.cutoff_at | date:'dd/MM HH:mm' }}</p>
              <div class="flex items-center justify-between gap-2 mt-1">
                <p class="text-[10px] font-mono text-stone-300">{{ t.used }} / {{ t.capacity }} pedidos · {{ t.status }}</p>
                @if (t.status === 'frozen') {
                  <button (click)="liberarTanda(t)" class="px-2 py-0.5 rounded bg-amber-400 text-stone-950 text-[9px] font-black cursor-pointer">Override</button>
                }
              </div>
            </div>
          }
        </div>
      </div>
    }

    <!-- Bandeja de reembolsos y saldos a favor (feature #46, #54) -->
    <div class="pt-3 space-y-2">
      <h2 class="text-[11px] font-mono font-black text-rose-300 uppercase tracking-wider">
        Reembolsos y saldos a favor ({{ reembolsos().length }})
      </h2>
      @if (reembolsos().length === 0) {
        <div class="pago-card p-4 text-[11px] font-mono text-stone-500">
          Sin reembolsos o saldos a favor pendientes.
        </div>
      } @else {
        <div class="space-y-2">
          @for (r of reembolsos(); track r.id) {
            <div class="pago-card p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div class="min-w-0">
                <p class="text-xs font-black text-white">
                  Pedido #{{ r.order_id.slice(0, 8) }} · $ {{ formato(r.amount) }}
                </p>
                <p class="text-[10px] font-mono text-stone-400">
                  {{ r.resolution_type === 'store_credit' ? 'Saldo a favor' : 'Devolución transferencia' }} · Motivo: {{ r.reason }}
                  @if (r.notes) { · {{ r.notes }} }
                </p>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <button (click)="resolverReembolso(r, 'completed')" [disabled]="procesandoId() === r.id"
                  class="min-h-[40px] px-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-stone-950 text-[10px] font-black cursor-pointer">
                  COMPLETAR
                </button>
                <button (click)="resolverReembolso(r, 'rejected')" [disabled]="procesandoId() === r.id"
                  class="min-h-[40px] px-3 rounded-xl bg-rose-500/20 text-rose-200 border border-rose-500/40 text-[10px] font-black cursor-pointer">
                  RECHAZAR
                </button>
              </div>
            </div>
          }
        </div>
      }
    </div>

    <app-admin-gobierno />
  </div>
  `
})
export class AdminPagosComponent implements OnInit, OnDestroy {

  private readonly api = inject(DemoApiService);
  private readonly sb = inject(SupabaseService);
  private desuscribir?: () => void;

  pagos = signal<PagoPendienteBackend[]>([]);
  tandas = signal<TandaBackend[]>([]);
  reembolsos = signal<ReembolsoBackend[]>([]);
  cargando = signal(false);
  procesandoId = signal<string | null>(null);
  mensaje = signal<string | null>(null);

  ngOnInit(): void {
    this.recargar();
    this.desuscribir = this.sb.suscribirTablas(
      'rt-admin-pagos',
      ['payment_proofs', 'dispatch_batches', 'refund_requests'],
      () => this.recargar(),
    );
  }

  ngOnDestroy(): void {
    this.desuscribir?.();
  }

  recargar(): void {
    this.cargando.set(true);
    this.mensaje.set(null);
    this.api.comprobantesPendientes().subscribe({
      next: pagos => {
        this.pagos.set(pagos);
        this.cargando.set(false);
      },
      error: () => {
        this.pagos.set([]);
        this.cargando.set(false);
        this.mensaje.set('⚠ No se pudo cargar la bandeja — revisá el backend en :10000.');
      },
    });

    this.api.tandas().subscribe({
      next: tandas => this.tandas.set(tandas),
      error: () => this.tandas.set([]),
    });

    this.api.reembolsosPendientes().subscribe({
      next: list => this.reembolsos.set(list),
      error: () => this.reembolsos.set([]),
    });
  }

  /** Sólo salidas futuras, máximo 6, para no llenar la bandeja. */
  tandasVisibles(): TandaBackend[] {
    const ahora = Date.now();
    return this.tandas()
      .filter(t => new Date(t.cutoff_at).getTime() >= ahora)
      .slice(0, 6);
  }

  aprobar(p: PagoPendienteBackend): void {
    if (!window.confirm(`¿Acreditar la transferencia de $ ${this.formato(p.amount)} del pedido #${p.order_id.slice(0, 8)}?`)) {
      return;
    }
    this.procesandoId.set(p.id);
    this.api.verificarComprobante(p.id, { approved: true }).subscribe({
      next: () => {
        this.procesandoId.set(null);
        this.mensaje.set('✅ Transferencia acreditada — el pedido fue asignado a la próxima tanda.');
        this.recargar();
      },
      error: err => {
        this.procesandoId.set(null);
        this.mensaje.set(`⚠ No se pudo acreditar: ${err?.error?.detail ?? 'error del backend'}`);
      },
    });
  }

  rechazar(p: PagoPendienteBackend): void {
    const motivo = window.prompt('Motivo del rechazo (queda auditado):');
    if (!motivo || !motivo.trim()) return;
    this.procesandoId.set(p.id);
    this.api.verificarComprobante(p.id, { approved: false, reason: motivo.trim() }).subscribe({
      next: () => {
        this.procesandoId.set(null);
        this.mensaje.set('Comprobante rechazado — el comprador puede volver a cargarlo.');
        this.recargar();
      },
      error: err => {
        this.procesandoId.set(null);
        this.mensaje.set(`⚠ No se pudo rechazar: ${err?.error?.detail ?? 'error del backend'}`);
      },
    });
  }

  resolverReembolso(r: ReembolsoBackend, status: 'completed' | 'rejected'): void {
    const nota = status === 'rejected'
      ? (window.prompt('Motivo del rechazo:') || '').trim()
      : 'Resuelto desde Administración';
    if (status === 'rejected' && !nota) return;
    this.procesandoId.set(r.id);
    this.api.resolverReembolso(r.id, { status, notes: nota }).subscribe({
      next: () => {
        this.procesandoId.set(null);
        this.mensaje.set(status === 'completed' ? '✅ Reembolso / saldo a favor completado.' : 'Reembolso rechazado.');
        this.recargar();
      },
      error: err => {
        this.procesandoId.set(null);
        this.mensaje.set(`⚠ ${err?.error?.detail ?? 'Error resolviendo reembolso'}`);
      },
    });
  }

  liberarTanda(t: TandaBackend): void {
    const motivo = window.prompt('Motivo del override manual para reabrir la tanda:');
    if (!motivo || !motivo.trim()) return;
    this.api.overrideTanda(t.id, { status: 'open', reason: motivo.trim() }).subscribe({
      next: () => {
        this.mensaje.set('✅ Tanda liberada por override administrativo.');
        this.recargar();
      },
      error: err => this.mensaje.set(`⚠ ${err?.error?.detail ?? 'Error ejecutando override.'}`),
    });
  }

  formato(n: number): string {
    return n.toLocaleString('es-AR');
  }
}
