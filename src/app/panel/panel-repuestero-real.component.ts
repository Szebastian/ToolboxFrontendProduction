import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  AclaracionBackend,
  CotizacionBackend,
  DemoApiService,
  SolicitudBackend,
} from '../../application/services/demo-api.service';
import { SupabaseService } from '../../application/services/supabase.service';

// Sección REAL del panel repuestero: solicitudes abiertas (Ola 1 Local → Ola 2 Corredor),
// cotización anónima con foto, TTL, bulto especial, consultas estructuradas y confirmación de stock.
@Component({
  selector: 'app-repuestero-real',
  standalone: true,
  imports: [CommonModule, FormsModule],
  styles: [`
    .console-real{background:rgba(10,12,14,.92);border:1px solid rgba(245,158,11,.3);border-radius:28px;box-shadow:0 25px 60px -20px rgba(0,0,0,.7)}
    .queue-item{background:rgba(14,12,10,.55);border:1px solid rgba(255,255,255,.08);transition:all .2s ease;cursor:pointer}
    .queue-item:hover{border-color:rgba(245,158,11,.45)}
    .queue-item.active{background:rgba(245,158,11,.1);border-color:rgba(245,158,11,.7)}
  `],
  template: `
  <div class="console-real p-5 sm:p-6 space-y-5 text-white">

    <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
      <div class="flex items-center gap-2.5">
        <span class="px-2 py-0.5 rounded-full text-[10px] font-mono font-black tracking-wider bg-amber-400/15 border border-amber-400/45 text-amber-300">⚡ REAL · BACKEND v2</span>
        <h3 class="text-sm font-extrabold tracking-tight">Solicitudes Abiertas (Ola 1 / Ola 2)</h3>
      </div>
      <div class="flex items-center gap-2">
        <select [(ngModel)]="ciudadMostrador" (ngModelChange)="cargar()" aria-label="Ciudad del mostrador"
          class="min-h-[40px] bg-black/50 border border-white/15 rounded-xl px-2.5 text-[11px] font-mono text-stone-200 outline-none cursor-pointer">
          <option value="">Todas (Corredor)</option>
          <option value="Trelew">Mostrador Trelew</option>
          <option value="Puerto Madryn">Mostrador Puerto Madryn</option>
          <option value="Comodoro Rivadavia">Mostrador Comodoro</option>
          <option value="Rawson">Mostrador Rawson</option>
          <option value="Gaiman">Mostrador Gaiman</option>
        </select>
        <button (click)="cargar()" class="min-h-[40px] px-2 text-[11px] font-mono text-amber-300 hover:text-amber-200 transition cursor-pointer">↻ actualizar</button>
      </div>
    </div>

    @if (cargando()) {
      <p class="text-xs text-stone-500 font-mono">Cargando solicitudes abiertas…</p>
    } @else if (solicitudes().length === 0) {
      <p class="text-xs text-stone-500 font-mono">No hay solicitudes abiertas ahora mismo para esta zona.</p>
    }

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <!-- Cola de solicitudes -->
      <div class="space-y-2.5">
        @for (s of solicitudes(); track s.id) {
          <div (click)="elegir(s)" [class]="'queue-item rounded-2xl p-3.5 ' + (elegida()?.id === s.id ? 'active' : '')">
            <div class="flex items-center justify-between gap-2 mb-1 flex-wrap">
              <div class="flex items-center gap-1.5">
                <span class="px-1.5 py-0.5 rounded bg-amber-400 text-stone-950 text-[9px] font-mono font-black uppercase">OPEN</span>
                <span class="px-1.5 py-0.5 rounded bg-cyan-400/15 text-cyan-300 border border-cyan-400/30 text-[9px] font-mono font-bold">
                  {{ (s.current_broadcast_wave ?? 1) >= 2 ? 'OLA 2 · CORREDOR' : 'OLA 1 · ' + (s.origin_city || 'LOCAL') }}
                </span>
              </div>
              <span class="text-[10px] font-mono text-stone-500">{{ s.created_at | date:'dd/MM HH:mm' }}</span>
            </div>
            @for (it of s.items; track it.id) {
              <div class="flex items-center gap-2.5 mt-1">
                @if (it.sample_photo_url) {
                  <img [src]="it.sample_photo_url" alt="Foto del cliente" class="h-10 w-10 rounded-lg object-cover border border-white/15 shrink-0" />
                }
                <div class="min-w-0">
                  <p class="text-xs font-bold text-stone-100">{{ it.part_name }} <span class="text-stone-500 font-normal">× {{ it.quantity }}</span></p>
                  @if (it.position_side || it.variant_spec || it.mounting_note) {
                    <p class="text-[10px] font-mono text-stone-400 truncate">
                      {{ it.position_side || '' }} {{ it.variant_spec || '' }} {{ it.mounting_note ? '· ' + it.mounting_note : '' }}
                    </p>
                  }
                </div>
              </div>
            }
            @if (s.urgency_level === 'URGENT') {
              <span class="inline-block mt-1 text-[9px] font-mono font-black text-rose-300">🚨 URGENTE</span>
            }
          </div>
        }
      </div>

      <!-- Formulario de cotización + consultas -->
      <div class="bg-black/40 border border-white/10 rounded-2xl p-4 space-y-3">
        @if (!elegida()) {
          <p class="text-xs text-stone-500 font-mono">← Elegí una solicitud de la cola para cotizar.</p>
        } @else {
          <div class="space-y-3">
            <div>
              <span class="text-[10px] font-mono text-amber-400 uppercase tracking-wider">Cotizando</span>
              <p class="text-sm font-bold text-white">{{ primeraParte() }}</p>
            </div>

            @if (fotoCliente()) {
              <div>
                <span class="text-[10px] font-mono text-stone-400 uppercase tracking-wider">Foto del cliente</span>
                <img [src]="fotoCliente()!" alt="Foto del cliente" class="mt-1 h-24 rounded-xl object-cover border border-white/15" />
              </div>
            }

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label class="block">
                <span class="text-[10px] font-mono text-stone-400 uppercase tracking-wider">Precio total (ARS)</span>
                <input [(ngModel)]="monto" type="number" min="1" placeholder="21500" class="mt-1 w-full min-h-[44px] bg-black/50 border border-white/15 rounded-xl px-3 py-2 text-sm text-stone-100 placeholder:text-stone-600 focus:border-amber-400/60 outline-none" />
              </label>
              <label class="block">
                <span class="text-[10px] font-mono text-stone-400 uppercase tracking-wider">Vigencia (TTL)</span>
                <select [(ngModel)]="ttlHoras" class="mt-1 w-full min-h-[44px] bg-black/50 border border-white/15 rounded-xl px-3 py-2 text-xs text-stone-200 focus:border-amber-400/60 outline-none cursor-pointer">
                  <option [ngValue]="6">6 horas</option>
                  <option [ngValue]="12">12 horas</option>
                  <option [ngValue]="24">24 horas</option>
                  <option [ngValue]="48">48 horas</option>
                </select>
              </label>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label class="block">
                <span class="text-[10px] font-mono text-stone-400 uppercase tracking-wider">Marca del repuesto</span>
                <input [(ngModel)]="marcaRepuesto" placeholder="Ej: Fras-le" class="mt-1 w-full min-h-[44px] bg-black/50 border border-white/15 rounded-xl px-3 py-2 text-xs text-stone-200 placeholder:text-stone-600 focus:border-amber-400/60 outline-none" />
              </label>
              <label class="block">
                <span class="text-[10px] font-mono text-stone-400 uppercase tracking-wider">Condición</span>
                <select [(ngModel)]="condicion" class="mt-1 w-full min-h-[44px] bg-black/50 border border-white/15 rounded-xl px-3 py-2 text-xs text-stone-200 focus:border-amber-400/60 outline-none cursor-pointer">
                  <option value="nuevo">Nuevo</option>
                  <option value="usado">Usado</option>
                  <option value="reacondicionado">Reacondicionado</option>
                </select>
              </label>
            </div>

            <!-- Bulto estándar vs grande/pesado (#37) -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label class="block">
                <span class="text-[10px] font-mono text-stone-400 uppercase tracking-wider">Tipo de bulto</span>
                <select [(ngModel)]="bulto" class="mt-1 w-full min-h-[44px] bg-black/50 border border-white/15 rounded-xl px-3 py-2 text-xs text-stone-200 focus:border-amber-400/60 outline-none cursor-pointer">
                  <option value="standard">Estándar (arancel normal)</option>
                  <option value="oversized">Grande / Pesado / Delicado</option>
                </select>
              </label>
              @if (bulto === 'oversized') {
                <label class="block">
                  <span class="text-[10px] font-mono text-amber-300 uppercase tracking-wider">Recargo bulto (ARS)</span>
                  <input [(ngModel)]="recargoBulto" type="number" min="0" placeholder="4500" class="mt-1 w-full min-h-[44px] bg-black/50 border border-amber-400/40 rounded-xl px-3 py-2 text-xs text-stone-100 outline-none" />
                </label>
              }
            </div>

            <label class="block">
              <span class="text-[10px] font-mono text-stone-400 uppercase tracking-wider">Nota para el cliente (sin teléfonos ni direcciones)</span>
              <input [(ngModel)]="notas" placeholder="Ej: Fras-le en stock · listo para despacho" class="mt-1 w-full min-h-[44px] bg-black/50 border border-white/15 rounded-xl px-3 py-2 text-xs text-stone-200 placeholder:text-stone-600 focus:border-amber-400/60 outline-none" />
            </label>

            <div>
              <span class="text-[10px] font-mono text-amber-400 uppercase tracking-wider">Foto del repuesto real (obligatoria)</span>
              <p class="text-[9px] font-mono text-stone-500 mb-1">Confirmá con la foto de tu estante — alimenta el catálogo del marketplace.</p>
              <input type="file" accept="image/*" class="hidden" (change)="elegirFoto($event)" #fotoInput />
              <div class="flex items-center gap-2">
                <button type="button" (click)="fotoInput.click()" class="min-h-[44px] px-3 py-2 rounded-xl border border-white/15 bg-black/50 text-[11px] font-mono hover:border-amber-400/60 transition cursor-pointer">
                  {{ fotoPreview() ? '📷 cambiar foto' : '📷 adjuntar foto' }}
                </button>
                @if (fotoPreview()) {
                  <img [src]="fotoPreview()!" alt="Foto del repuesto" class="h-12 w-12 rounded-lg object-cover border border-amber-400/40" />
                  <button type="button" (click)="quitarFoto()" class="min-h-[44px] min-w-[44px] text-[11px] font-mono text-stone-400 hover:text-red-300 transition cursor-pointer">✕</button>
                }
              </div>
            </div>

            <button (click)="cotizar()" [disabled]="enviando() || !monto || !fotoArchivo()" class="w-full min-h-[44px] py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed text-stone-950 text-xs font-black transition cursor-pointer">
              {{ enviando() ? 'ENVIANDO…' : 'ENVIAR COTIZACIÓN →' }}
            </button>

            <!-- Consultas estructuradas sin WhatsApp (#33) -->
            <div class="pt-3 border-t border-white/10 space-y-2">
              <span class="text-[10px] font-mono text-cyan-300 uppercase tracking-wider">Consulta rápida al comprador/mecánico</span>
              <div class="flex gap-2">
                <input [(ngModel)]="preguntaRapida" placeholder="Ej: ¿Tiene sensor de desgaste o es sin cable?" class="flex-1 min-h-[40px] bg-black/50 border border-white/15 rounded-xl px-3 text-[11px] text-stone-200 outline-none" />
                <button type="button" (click)="enviarPregunta()" [disabled]="!preguntaRapida.trim()" class="min-h-[40px] px-3 rounded-xl bg-cyan-400/20 border border-cyan-400/40 text-cyan-300 text-[10px] font-mono font-bold disabled:opacity-40 cursor-pointer">Preguntar</button>
              </div>
              @for (ac of aclaraciones(); track ac.id) {
                <div class="text-[10px] font-mono bg-white/5 rounded-lg p-2">
                  <p class="text-stone-300">❓ {{ ac.question_text }}</p>
                  @if (ac.answer_text) {
                    <p class="text-emerald-300 mt-0.5">↳ {{ ac.answer_text }}</p>
                  } @else {
                    <p class="text-stone-500 mt-0.5">Esperando respuesta en panel…</p>
                  }
                </div>
              }
            </div>

            @if (mensaje()) {
              <p class="text-[11px] font-mono" [class.text-emerald-300]="exito()" [class.text-rose-300]="!exito()">{{ mensaje() }}</p>
            }
          </div>
        }
      </div>
    </div>

    <!-- Mis cotizaciones enviadas: actualizar precio/TTL o confirmar preparación (#34, #36) -->
    @if (misCotizaciones().length > 0) {
      <div class="pt-3 border-t border-white/10 space-y-2">
        <h4 class="text-[11px] font-mono font-black text-stone-300 uppercase tracking-wider">Mis cotizaciones enviadas</h4>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
          @for (c of misCotizaciones().slice(0, 6); track c.id) {
            <div class="bg-white/5 border border-white/10 rounded-xl p-3 flex items-center justify-between gap-2">
              <div class="min-w-0">
                <p class="text-xs font-bold text-white truncate">{{ c.part_brand || 'Repuesto' }} · $ {{ c.total_amount.toLocaleString('es-AR') }}</p>
                <p class="text-[10px] font-mono text-stone-400">
                  {{ c.status }} · {{ c.package_size === 'oversized' ? 'Bulto grande' : 'Estándar' }}
                  @if (c.prep_confirmed_at) { · <span class="text-emerald-300">✓ Bulto listo</span> }
                  @if (c.stock_issue_reported_at) { · <span class="text-rose-300">⚠ Sin stock</span> }
                </p>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                @if (c.status === 'SUBMITTED') {
                  <button type="button" (click)="reajustarMonto(c)" class="min-h-[36px] px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-[10px] font-mono text-amber-300 cursor-pointer">Ajustar</button>
                } @else if (c.status === 'ACCEPTED' && !c.prep_confirmed_at && !c.stock_issue_reported_at) {
                  <button type="button" (click)="confirmarPrep(c)" class="min-h-[36px] px-2.5 rounded-lg bg-emerald-400 text-stone-950 text-[10px] font-black cursor-pointer">Confirmar bulto</button>
                  <button type="button" (click)="informarQuiebre(c)" class="min-h-[36px] px-2 rounded-lg bg-rose-500/20 text-rose-200 border border-rose-500/40 text-[10px] font-mono cursor-pointer">Sin stock</button>
                }
              </div>
            </div>
          }
        </div>
      </div>
    }
  </div>
  `
})
export class RepuesteroRealComponent implements OnInit, OnDestroy {

  private readonly api = inject(DemoApiService);
  private readonly sb = inject(SupabaseService);
  private desuscribir?: () => void;

  solicitudes = signal<SolicitudBackend[]>([]);
  misCotizaciones = signal<CotizacionBackend[]>([]);
  aclaraciones = signal<AclaracionBackend[]>([]);
  elegida = signal<SolicitudBackend | null>(null);

  ciudadMostrador = '';
  monto: number | null = null;
  ttlHoras = 24;
  marcaRepuesto = '';
  condicion = 'nuevo';
  bulto: 'standard' | 'oversized' = 'standard';
  recargoBulto = 0;
  notas = '';
  preguntaRapida = '';

  fotoArchivo = signal<File | null>(null);
  fotoPreview = signal<string | null>(null);
  cargando = signal(false);
  enviando = signal(false);
  mensaje = signal<string | null>(null);
  exito = signal(false);

  ngOnInit(): void {
    this.cargar();
    this.desuscribir = this.sb.suscribirTablas(
      'rt-repuestero',
      ['parts_requests', 'vendor_quotes', 'request_clarifications'],
      () => this.cargar(),
    );
  }

  ngOnDestroy(): void {
    this.desuscribir?.();
  }

  cargar(): void {
    this.cargando.set(true);
    this.api.solicitudesAbiertas(this.ciudadMostrador || undefined).subscribe({
      next: lista => {
        this.solicitudes.set(lista);
        this.cargando.set(false);
      },
      error: () => {
        this.cargando.set(false);
        this.mensaje.set('⚠ Backend no disponible — ¿está corriendo en :10000?');
        this.exito.set(false);
      },
    });
    this.api.misCotizaciones(this.api.idRepuestero).subscribe({
      next: list => this.misCotizaciones.set(list),
      error: () => this.misCotizaciones.set([]),
    });
  }

  elegir(s: SolicitudBackend): void {
    this.elegida.set(s);
    this.monto = null;
    this.notas = '';
    this.bulto = 'standard';
    this.recargoBulto = 0;
    this.quitarFoto();
    this.mensaje.set(null);
    this.api.aclaraciones(s.id).subscribe({
      next: list => this.aclaraciones.set(list),
      error: () => this.aclaraciones.set([]),
    });
  }

  fotoCliente(): string | null {
    const s = this.elegida();
    return s?.items?.find(it => it.sample_photo_url)?.sample_photo_url ?? null;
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

  primeraParte(): string {
    const s = this.elegida();
    return s && s.items.length > 0 ? s.items[0].part_name : '';
  }

  cotizar(): void {
    const s = this.elegida();
    if (!s || !this.monto || this.monto <= 0 || !this.fotoArchivo() || this.enviando()) return;
    this.enviando.set(true);

    this.api.subirFoto(this.fotoArchivo()!).subscribe({
      next: url => {
        this.api.cotizar({
          partsRequestId: s.id,
          vendorId: this.api.idRepuestero,
          totalAmount: this.monto!,
          validityHours: this.ttlHoras,
          notes: this.notas.trim() || undefined,
          itemPhotoUrl: url,
          partBrand: this.marcaRepuesto.trim() || undefined,
          itemCondition: this.condicion,
          packageSize: this.bulto,
          oversizedSurcharge: this.bulto === 'oversized' ? Number(this.recargoBulto || 0) : 0,
        }).subscribe({
          next: () => {
            this.enviando.set(false);
            this.mensaje.set('✓ Cotización enviada — el cliente la ve al instante en su panel.');
            this.exito.set(true);
            this.elegida.set(null);
            this.monto = null;
            this.marcaRepuesto = '';
            this.condicion = 'nuevo';
            this.notas = '';
            this.quitarFoto();
            this.cargar();
          },
          error: err => {
            this.enviando.set(false);
            this.mensaje.set(err?.error?.detail ? `⚠ ${err.error.detail}` : '⚠ Error enviando la cotización.');
            this.exito.set(false);
          },
        });
      },
      error: err => {
        this.enviando.set(false);
        this.mensaje.set(err?.error?.detail ? `⚠ ${err.error.detail}` : '⚠ No se pudo subir la foto.');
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
      senderId: this.api.idRepuestero,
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
    const nuevo = window.prompt('Nuevo precio en ARS:', String(c.total_amount));
    if (!nuevo) return;
    const num = Number(nuevo);
    if (!num || num <= 0) return;
    this.api.actualizarCotizacion(c.id, { totalAmount: num }).subscribe({
      next: () => {
        this.mensaje.set('✓ Precio actualizado.');
        this.exito.set(true);
        this.cargar();
      },
      error: err => {
        this.mensaje.set(`⚠ ${err?.error?.detail ?? 'No se pudo actualizar.'}`);
        this.exito.set(false);
      },
    });
  }

  confirmarPrep(c: CotizacionBackend): void {
    this.api.confirmarPreparacion(c.id).subscribe({
      next: () => {
        this.mensaje.set('✓ Bulto confirmado listo para retiro.');
        this.exito.set(true);
        this.cargar();
      },
    });
  }

  informarQuiebre(c: CotizacionBackend): void {
    const motivo = window.prompt('Motivo del quiebre de stock (pasa a reembolso/reposición):');
    if (!motivo || !motivo.trim()) return;
    this.api.reportarQuiebreStock(c.id, motivo.trim()).subscribe({
      next: () => {
        this.mensaje.set('Quiebre de stock informado a Administración.');
        this.exito.set(false);
        this.cargar();
      },
    });
  }
}
