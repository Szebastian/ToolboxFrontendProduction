import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  DemoApiService,
  IncidenteRepartoBackend,
  LiquidacionAdminBackend,
  MetricasAdminBackend,
  ParametroAdminBackend,
} from '../../application/services/demo-api.service';

@Component({
  selector: 'app-admin-gobierno',
  standalone: true,
  imports: [CommonModule, FormsModule],
  styles: [`
    .gov-card{background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.12);border-radius:1rem}
    .gov-input{background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.15);border-radius:.75rem;padding:.45rem .7rem;color:var(--text-light);font-size:11px;outline:none}
  `],
  template: `
  <div class="space-y-5 pt-4 border-t border-white/10">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <span class="text-[10px] font-mono text-amber-400 font-bold uppercase tracking-wider">Bloque 4 · Gobierno y Telemetría</span>
        <h2 class="text-lg font-black text-white">Parámetros, Auditoría, Mecánicos y Métricas Reales</h2>
      </div>
      <button (click)="cargar()" class="min-h-[38px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] font-mono text-amber-300 cursor-pointer">
        ↻ actualizar métricas
      </button>
    </div>

    @if (mensaje()) {
      <p class="text-[11px] font-mono text-emerald-300">{{ mensaje() }}</p>
    }

    <!-- Métricas reales (#52, #53) -->
    @if (metricas()) {
      <div class="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <div class="gov-card p-3">
          <p class="text-[9px] font-mono text-stone-400 uppercase">Solicitudes / Ofertas</p>
          <p class="text-lg font-black text-white">{{ metricas()!.requestsTotal }} / {{ metricas()!.quotesTotal }}</p>
        </div>
        <div class="gov-card p-3">
          <p class="text-[9px] font-mono text-stone-400 uppercase">Pedidos Pagos/Entreg.</p>
          <p class="text-lg font-black text-emerald-300">{{ metricas()!.ordersPaidOrDelivered }} / {{ metricas()!.ordersTotal }}</p>
        </div>
        <div class="gov-card p-3">
          <p class="text-[9px] font-mono text-stone-400 uppercase">GMV Total</p>
          <p class="text-lg font-black text-white">$ {{ metricas()!.gmvTotal.toLocaleString('es-AR') }}</p>
        </div>
        <div class="gov-card p-3">
          <p class="text-[9px] font-mono text-stone-400 uppercase">Comisión 3% Est.</p>
          <p class="text-lg font-black text-amber-300">$ {{ metricas()!.estimatedCommission.toLocaleString('es-AR') }}</p>
        </div>
      </div>

      @if (metricas()!.demandByCity.length || metricas()!.topParts.length) {
        <div class="grid md:grid-cols-2 gap-3">
          <div class="gov-card p-3.5 space-y-1.5">
            <p class="text-[10px] font-mono font-black text-cyan-300 uppercase">Demanda por ciudad</p>
            @for (c of metricas()!.demandByCity; track c.city) {
              <div class="flex justify-between text-xs">
                <span class="text-stone-300">{{ c.city }}</span>
                <span class="font-mono font-bold text-white">{{ c.count }}</span>
              </div>
            }
          </div>
          <div class="gov-card p-3.5 space-y-1.5">
            <p class="text-[10px] font-mono font-black text-amber-300 uppercase">Repuestos más pedidos</p>
            @for (p of metricas()!.topParts.slice(0, 5); track p.partName) {
              <div class="flex justify-between gap-2 text-xs">
                <span class="text-stone-300 truncate">{{ p.partName }}</span>
                <span class="font-mono font-bold text-white shrink-0">{{ p.count }}</span>
              </div>
            }
          </div>
        </div>
      }
    }

    <!-- Parámetros operativos sin código (#51) -->
    @if (parametros().length) {
      <div class="gov-card p-4 space-y-2.5">
        <p class="text-[11px] font-mono font-black text-stone-200 uppercase">Parámetros operativos dinámicos</p>
        <div class="grid sm:grid-cols-2 gap-2.5">
          @for (p of parametros(); track p.key) {
            <div class="bg-black/40 border border-white/10 rounded-xl p-2.5 flex items-center justify-between gap-2">
              <div class="min-w-0">
                <p class="text-[11px] font-bold text-white truncate">{{ p.key }}</p>
                <p class="text-[9px] font-mono text-stone-400 truncate">{{ p.description }}</p>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <input #valInput [value]="p.value_json.value" class="gov-input w-20 text-right font-mono" />
                <button (click)="guardarParam(p.key, valInput.value)" class="min-h-[34px] px-2.5 rounded-lg bg-amber-400 text-stone-950 text-[10px] font-black cursor-pointer">
                  Guardar
                </button>
              </div>
            </div>
          }
        </div>
      </div>
    }

    <!-- Alta directa de mecánico (#49) + Incidentes de ruta (#50) -->
    <div class="grid md:grid-cols-2 gap-3">
      <div class="gov-card p-4 space-y-2.5">
        <p class="text-[11px] font-mono font-black text-emerald-300 uppercase">Alta directa de mecánico (KYC interno)</p>
        <div class="grid grid-cols-2 gap-2">
          <input [(ngModel)]="mecNombre" placeholder="Nombre completo" class="gov-input" />
          <input [(ngModel)]="mecTaller" placeholder="Nombre taller" class="gov-input" />
          <input [(ngModel)]="mecEmail" placeholder="Email" class="gov-input" />
          <input [(ngModel)]="mecPass" type="password" placeholder="Contraseña (6+)" class="gov-input" />
        </div>
        <button (click)="altaMecanico()" [disabled]="!mecNombre.trim() || !mecEmail.trim() || mecPass.length < 6"
          class="min-h-[38px] px-4 rounded-xl bg-emerald-400 disabled:opacity-40 text-stone-950 text-[11px] font-black cursor-pointer">
          Habilitar mecánico →
        </button>
      </div>

      <div class="gov-card p-4 space-y-2">
        <p class="text-[11px] font-mono font-black text-rose-300 uppercase">Auditoría · Incidentes en ruta ({{ incidentes().length }})</p>
        @if (incidentes().length === 0) {
          <p class="text-[11px] font-mono text-stone-500">Sin incidentes reportados.</p>
        } @else {
          @for (inc of incidentes().slice(0, 4); track inc.id) {
            <div class="text-[10px] font-mono bg-white/5 rounded-lg p-2">
              <span class="font-bold" [class.text-rose-300]="inc.is_critical" [class.text-amber-300]="!inc.is_critical">
                {{ inc.incident_type.toUpperCase() }}
              </span>
              · {{ inc.notes || 'Sin detalle' }}
            </div>
          }
        }
      </div>
    </div>

    <!-- Tarifario interurbano editable (#51) y Liquidaciones (#38) -->
    <div class="grid md:grid-cols-2 gap-3">
      <div class="gov-card p-4 space-y-2.5">
        <p class="text-[11px] font-mono font-black text-cyan-300 uppercase">Aranceles por tramo interurbano</p>
        @for (a of aranceles(); track a.id) {
          <div class="bg-black/40 border border-white/10 rounded-xl p-2.5 flex items-center justify-between gap-2 text-[11px]">
            <div class="min-w-0">
              <p class="font-bold text-white truncate">{{ a.origin_city }} → {{ a.destination_city }}</p>
              <p class="text-[10px] font-mono text-stone-400">Base $ {{ a.base_fare }} · $ {{ a.per_kg }}/kg · {{ a.estimated_hours }}h</p>
            </div>
            <button (click)="editarArancel(a)" class="min-h-[34px] px-2.5 rounded-lg bg-cyan-400/20 text-cyan-300 border border-cyan-400/40 text-[10px] font-mono font-bold cursor-pointer shrink-0">
              Editar
            </button>
          </div>
        }
      </div>

      <div class="gov-card p-4 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <p class="text-[11px] font-mono font-black text-amber-300 uppercase">Liquidaciones de pedidos conformados</p>
          <button (click)="generarLiquidacionDemo()" class="min-h-[34px] px-2.5 rounded-lg bg-amber-400 text-stone-950 text-[10px] font-black cursor-pointer">
            + Liquidar
          </button>
        </div>
        @if (liquidaciones().length === 0) {
          <p class="text-[11px] font-mono text-stone-500">Sin liquidaciones generadas aún.</p>
        } @else {
          @for (l of liquidaciones().slice(0, 5); track l.id) {
            <div class="bg-black/40 border border-white/10 rounded-xl p-2.5 text-[10px] font-mono flex items-center justify-between gap-2">
              <div class="min-w-0">
                <p class="text-white font-bold truncate">{{ l.period_label }} · {{ l.orders_count }} pedidos</p>
                <p class="text-stone-400">Bruto $ {{ l.gross_amount }} · Comis. -$ {{ l.commission_amount }} · Neto $ {{ l.net_amount }}</p>
              </div>
              <span class="px-2 py-0.5 rounded bg-emerald-400/15 text-emerald-300 shrink-0">{{ l.status.toUpperCase() }}</span>
            </div>
          }
        }
      </div>
    </div>
  </div>
  `,
})
export class AdminGobiernoComponent implements OnInit {
  private readonly api = inject(DemoApiService);

  metricas = signal<MetricasAdminBackend | null>(null);
  parametros = signal<ParametroAdminBackend[]>([]);
  incidentes = signal<IncidenteRepartoBackend[]>([]);
  aranceles = signal<{ id: string; origin_city: string; destination_city: string; base_fare: number; per_kg: number; estimated_hours: number }[]>([]);
  liquidaciones = signal<LiquidacionAdminBackend[]>([]);
  mensaje = signal<string | null>(null);

  mecNombre = '';
  mecTaller = '';
  mecEmail = '';
  mecPass = '';

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.api.metricasAdmin().subscribe({
      next: m => this.metricas.set(m),
      error: () => {},
    });
    this.api.parametrosOperativos().subscribe({
      next: p => this.parametros.set(p),
      error: () => {},
    });
    this.api.auditoriaAdmin().subscribe({
      next: a => this.incidentes.set(a.incidents ?? []),
      error: () => {},
    });
    this.api.arancelesAdmin().subscribe({
      next: list => this.aranceles.set(list),
      error: () => {},
    });
    this.api.liquidacionesAdmin().subscribe({
      next: list => this.liquidaciones.set(list),
      error: () => {},
    });
  }

  guardarParam(key: string, rawVal: string): void {
    const num = Number(rawVal);
    const val = Number.isFinite(num) && rawVal.trim() !== '' ? num : rawVal;
    this.api.guardarParametro(key, val).subscribe({
      next: () => {
        this.mensaje.set(`✓ Parámetro ${key} actualizado.`);
        this.cargar();
      },
      error: err => this.mensaje.set(`⚠ ${err?.error?.detail ?? 'No se pudo actualizar.'}`),
    });
  }

  editarArancel(a: { id: string; origin_city: string; destination_city: string; base_fare: number; per_kg: number; estimated_hours: number }): void {
    const baseStr = window.prompt(`Nueva tarifa base para ${a.origin_city} → ${a.destination_city}:`, String(a.base_fare));
    if (!baseStr) return;
    const baseFare = Number(baseStr);
    if (!Number.isFinite(baseFare) || baseFare < 0) return;
    this.api.actualizarArancel(a.id, {
      baseFare,
      perKg: a.per_kg,
      estimatedHours: a.estimated_hours,
    }).subscribe({
      next: () => {
        this.mensaje.set(`✓ Arancel ${a.origin_city} → ${a.destination_city} actualizado.`);
        this.cargar();
      },
      error: err => this.mensaje.set(`⚠ ${err?.error?.detail ?? 'Error actualizando arancel.'}`),
    });
  }

  generarLiquidacionDemo(): void {
    const periodo = window.prompt('Etiqueta del período a liquidar:', 'Semana actual');
    if (!periodo || !periodo.trim()) return;
    this.api.generarLiquidacion({ vendorId: this.api.idRepuestero, periodLabel: periodo.trim() }).subscribe({
      next: () => {
        this.mensaje.set('✓ Liquidación generada sobre pedidos conformados.');
        this.cargar();
      },
      error: err => this.mensaje.set(`⚠ ${err?.error?.detail ?? 'Error generando liquidación.'}`),
    });
  }

  altaMecanico(): void {
    this.api.crearMecanico({
      fullName: this.mecNombre.trim(),
      businessName: this.mecTaller.trim() || undefined,
      email: this.mecEmail.trim(),
      password: this.mecPass,
      city: 'Trelew',
    }).subscribe({
      next: () => {
        this.mensaje.set(`✓ Mecánico ${this.mecNombre} habilitado para operar.`);
        this.mecNombre = '';
        this.mecTaller = '';
        this.mecEmail = '';
        this.mecPass = '';
      },
      error: err => this.mensaje.set(`⚠ ${err?.error?.detail ?? 'Error al habilitar mecánico.'}`),
    });
  }
}
