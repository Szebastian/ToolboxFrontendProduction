import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  CotizacionBackend,
  CorteBackend,
  DemoApiService,
  SolicitudBackend,
  usuarioSesion,
} from '../../application/services/demo-api.service';
import { SupabaseService, type TiendaHabilitada } from '../../application/services/supabase.service';
import { rolSesion, setRolSesion } from '../sesion';

/**
 * Home del REPUESTERO (rol `repuestero`).
 *
 * El vendedor no es comprador: acá no hay buscador de repuestos. Esta pantalla
 * resume SU tienda: cola de cotizaciones, estado, próximo retiro, neto a
 * liquidar y los datos de transferencia que necesita el administrador.
 * Es el destino del botón "Inicio" del dock y de "Volver al inicio" del panel.
 */
@Component({
  selector: 'app-home-vendedor',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="min-h-screen w-full bg-[var(--surface-card,#171412)] text-stone-100 flex flex-col">
      <!-- TOPBAR -->
      <header class="border-b border-white/[0.08] bg-[var(--surface-base,#121110)]/95 backdrop-blur">
        <div class="max-w-4xl w-full mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-xl bg-[#1F1B18] p-1 border border-white/15 flex items-center justify-center overflow-hidden shrink-0">
              <img src="/toolboxLogo.webp" alt="Toolbox Logo" class="w-full h-full object-contain rounded-lg mix-blend-screen contrast-125 brightness-110" />
            </div>
            <div class="min-w-0">
              <div class="text-[15px] font-extrabold tracking-tight text-white leading-none">Toolbox</div>
              <div class="text-[11px] font-bold text-amber-300 truncate mt-0.5">Panel del repuestero</div>
            </div>
          </div>
          <button type="button" (click)="cerrarSesion()"
            class="min-h-[44px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[13px] font-bold text-stone-200 cursor-pointer transition">
            Cerrar sesión
          </button>
        </div>
      </header>

      <main class="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-5">

        @if (error()) {
          <div class="rounded-2xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-[13px] text-rose-200 font-semibold">
            {{ error() }}
          </div>
        }

        <!-- IDENTIDAD DE LA TIENDA -->
        <section>
          <p class="text-[11px] font-bold uppercase tracking-wider text-amber-300/80">
            Tu mostrador @if (ciudad()) { · {{ ciudad() }} }
          </p>
          <h1 class="text-[28px] font-black tracking-tight text-white leading-tight mt-1 break-words">
            {{ nombreTienda() }}
          </h1>
          <p class="text-[13px] text-stone-400 mt-1.5 leading-relaxed max-w-2xl">
            Tu función es responder al comprador con <strong class="text-stone-200">precio, stock y foto real</strong> del repuesto.
            Acá ves el estado de tu tienda y lo que tenés que atender hoy.
          </p>
        </section>

        <!-- ESTADO + PRÓXIMO RETIRO -->
        <section class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="rounded-2xl border border-white/[0.1] bg-[#1F1B18] p-4">
            <div class="text-[11px] font-bold uppercase tracking-wider text-stone-400">Estado de la tienda</div>
            <div class="flex items-center gap-2 mt-2">
              <span class="w-2.5 h-2.5 rounded-full" [class.bg-emerald-400]="habilitada()" [class.bg-stone-500]="!habilitada()"></span>
              <span class="text-[15px] font-extrabold" [class.text-emerald-300]="habilitada()" [class.text-stone-300]="!habilitada()">
                {{ habilitada() ? 'Habilitada para cotizar' : 'Sin habilitar' }}
              </span>
            </div>
            <p class="text-[13px] text-stone-400 mt-2 leading-snug">{{ direccion() }}</p>
          </div>

          <div class="rounded-2xl border border-amber-400/25 bg-amber-400/[0.08] p-4 flex flex-col justify-between">
            <div class="text-[11px] font-bold uppercase tracking-wider text-amber-300/80">Próximo retiro en mostrador</div>
            <div class="text-[28px] font-black font-mono text-amber-300 leading-none mt-2">{{ horaProximoRetiro() }}</div>
            <button type="button" (click)="irA('retiros')"
              class="min-h-[44px] mt-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#171412] text-[13px] font-extrabold cursor-pointer transition self-start">
              Ver horarios de retiro
            </button>
          </div>
        </section>

        <!-- RESUMEN -->
        <section class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="rounded-2xl border border-white/[0.1] bg-[#1F1B18] p-4">
            <div class="text-[11px] font-bold uppercase tracking-wider text-stone-400">Para cotizar</div>
            <div class="text-[28px] font-black font-mono text-amber-300 leading-none mt-1.5">{{ paraCotizar() }}</div>
            <div class="text-[11px] text-stone-500 mt-1">solicitudes en tu cola</div>
          </div>
          <div class="rounded-2xl border border-white/[0.1] bg-[#1F1B18] p-4">
            <div class="text-[11px] font-bold uppercase tracking-wider text-stone-400">Cotizaciones aceptadas</div>
            <div class="text-[28px] font-black font-mono text-emerald-300 leading-none mt-1.5">{{ aceptadas() }}</div>
            <div class="text-[11px] text-stone-500 mt-1">pedidos confirmados</div>
          </div>
          <div class="rounded-2xl border border-white/[0.1] bg-[#1F1B18] p-4">
            <div class="text-[11px] font-bold uppercase tracking-wider text-stone-400">Neto a cobrar</div>
            <div class="text-[28px] font-black font-mono text-white leading-none mt-1.5">$&nbsp;{{ neto().toLocaleString('es-AR') }}</div>
            <div class="text-[11px] text-stone-500 mt-1">después de comisión 3%</div>
          </div>
        </section>

        <!-- ACCESOS DIRECTOS -->
        <section class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button type="button" (click)="irA('cotizar')"
            class="min-h-[44px] rounded-2xl bg-amber-400 hover:bg-amber-300 text-[#171412] px-4 py-3.5 text-left cursor-pointer transition">
            <span class="block text-[15px] font-extrabold">Atender la cola</span>
            <span class="block text-[11px] font-bold opacity-80 mt-0.5">{{ paraCotizar() }} esperando respuesta</span>
          </button>
          <button type="button" (click)="irA('liquidaciones')"
            class="min-h-[44px] rounded-2xl border border-white/[0.12] bg-[#1F1B18] hover:bg-[#241F1C] text-white px-4 py-3.5 text-left cursor-pointer transition">
            <span class="block text-[15px] font-extrabold">Liquidaciones y transferencia</span>
            <span class="block text-[11px] font-bold text-stone-400 mt-0.5">
              {{ tieneDatos() ? 'Datos bancarios cargados ✓' : 'Cargá tu alias y CBU' }}
            </span>
          </button>
          <button type="button" (click)="irA('retirados')"
            class="min-h-[44px] rounded-2xl border border-white/[0.12] bg-[#1F1B18] hover:bg-[#241F1C] text-white px-4 py-3.5 text-left cursor-pointer transition">
            <span class="block text-[15px] font-extrabold">Retirados</span>
            <span class="block text-[11px] font-bold text-stone-400 mt-0.5">{{ aceptadas() }} pedidos listos</span>
          </button>
        </section>

        <!-- COLA RECIENTE -->
        <section class="rounded-3xl border border-white/[0.1] bg-[#1F1B18] overflow-hidden">
          <div class="px-4 sm:px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
            <h2 class="text-[15px] font-extrabold text-white">Esperando tu precio</h2>
            <button type="button" (click)="irA('cotizar')"
              class="min-h-[44px] px-3 text-[13px] font-bold text-amber-300 hover:text-amber-200 cursor-pointer">
              Ver cola completa →
            </button>
          </div>

          @if (cargando()) {
            <div class="px-5 py-6 text-[13px] font-mono text-stone-400">Cargando solicitudes reales…</div>
          } @else if (preview().length === 0) {
            <div class="px-5 py-6 text-[13px] text-stone-400">
              No hay solicitudes abiertas en tu ciudad ahora. Cuando un comprador pida un repuesto, aparece acá al instante.
            </div>
          } @else {
            <ul class="divide-y divide-white/[0.06]">
              @for (s of preview(); track s.id) {
                <li>
                  <button type="button" (click)="irA('cotizar')"
                    class="w-full min-h-[44px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] cursor-pointer transition">
                    <span class="min-w-0">
                      <span class="block text-[15px] font-bold text-white truncate">{{ tituloItem(s) }}</span>
                      <span class="block text-[11px] font-mono text-stone-400 mt-0.5">
                        {{ s.items.length }} ítem(s) · {{ relativo(s.created_at) }}
                      </span>
                    </span>
                    @if (s.urgency_level === 'URGENT') {
                      <span class="shrink-0 px-2 py-1 rounded-full bg-rose-400/15 text-rose-300 text-[11px] font-extrabold">URGENTE</span>
                    } @else {
                      <span class="shrink-0 text-[11px] font-bold text-stone-500">Responder →</span>
                    }
                  </button>
                </li>
              }
            </ul>
          }
        </section>

        <!-- DATOS DE TRANSFERENCIA -->
        <section class="rounded-3xl border p-4 sm:p-5"
          [class]="tieneDatos() ? 'border-emerald-400/30 bg-emerald-400/[0.07]' : 'border-amber-400/30 bg-amber-400/[0.07]'">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[15px] font-extrabold text-white">Datos para la transferencia</h2>
              <p class="text-[13px] text-stone-400 mt-1 leading-snug max-w-xl">
                El administrador usa estos datos para pagarte el neto y comprarte los repuestos al por mayor.
                @if (!tieneDatos()) { Todavía no los cargaste. }
              </p>
              @if (tieneDatos()) {
                <dl class="mt-3 space-y-1 font-mono text-[13px]">
                  <div class="flex flex-wrap gap-x-2"><dt class="text-stone-500">Titular:</dt><dd class="text-white break-all">{{ tienda()?.bank_holder || '—' }}</dd></div>
                  <div class="flex flex-wrap gap-x-2"><dt class="text-stone-500">Alias:</dt><dd class="text-white break-all">{{ tienda()?.bank_alias || '—' }}</dd></div>
                  <div class="flex flex-wrap gap-x-2"><dt class="text-stone-500">CBU:</dt><dd class="text-white break-all">{{ tienda()?.bank_cbu || '—' }}</dd></div>
                </dl>
              }
            </div>
            <div class="flex flex-col gap-2 shrink-0">
              <button type="button" (click)="irA('liquidaciones')"
                class="min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#171412] text-[13px] font-extrabold cursor-pointer transition">
                {{ tieneDatos() ? 'Editar datos' : 'Cargar datos' }}
              </button>
              @if (tieneDatos()) {
                <button type="button" (click)="copiarDatos()"
                  class="min-h-[44px] px-4 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-[13px] font-bold text-stone-200 cursor-pointer transition">
                  {{ copiado() ? 'Copiado ✓' : 'Copiar' }}
                </button>
              }
            </div>
          </div>
        </section>

        <p class="text-[11px] font-mono text-stone-600 text-center pt-2">
          Datos reales de tu tienda en Supabase · sin buscador de comprador desde el panel del vendedor.
        </p>

        <!-- ESPACIADOR: deja scrollear el contenido por debajo del dock fijo (sólo móvil) -->
        <div class="h-24 md:hidden" aria-hidden="true"></div>
      </main>

      <!-- DOCK INFERIOR MÓVIL: mismas 5 secciones que el mostrador (sólo < md) -->
      <div class="md:hidden fixed inset-x-0 bottom-0 z-40 px-3 dock-wrap">
        <div class="jobs-dock rounded-3xl overflow-hidden text-white">
          <nav class="flex items-stretch justify-between px-1 py-0.5" aria-label="Navegación del repuestero">

            <button type="button" (click)="irA('cotizar')"
                    class="flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[46px] text-stone-400 hover:text-white cursor-pointer transition-all active:scale-90"
                    aria-label="Para cotizar">
              <span class="relative">
                <svg aria-hidden="true" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"></path></svg>
                @if (paraCotizar()) {
                  <span class="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-[#171412] text-[11px] font-black leading-4 text-center">{{ paraCotizar() > 99 ? '99+' : paraCotizar() }}</span>
                }
              </span>
              <span class="text-[11px] font-semibold tracking-tight">Cotizar</span>
            </button>

            <button type="button" (click)="irA('retirados')"
                    class="flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[46px] text-stone-400 hover:text-white cursor-pointer transition-all active:scale-90"
                    aria-label="Retirados">
              <span class="relative">
                <svg aria-hidden="true" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                @if (aceptadas()) {
                  <span class="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-400 text-[#171412] text-[11px] font-black leading-4 text-center">{{ aceptadas() > 99 ? '99+' : aceptadas() }}</span>
                }
              </span>
              <span class="text-[11px] font-semibold tracking-tight">Retirados</span>
            </button>

            <button type="button" (click)="irA('retiros')"
                    class="flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[46px] text-stone-400 hover:text-white cursor-pointer transition-all active:scale-90"
                    aria-label="Horarios de retiro">
              <svg aria-hidden="true" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
              <span class="text-[11px] font-semibold tracking-tight">Horarios</span>
            </button>

            <button type="button" (click)="irA('liquidaciones')"
                    class="flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[46px] text-stone-400 hover:text-white cursor-pointer transition-all active:scale-90"
                    aria-label="Liquidaciones">
              <svg aria-hidden="true" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h18M7 15h2m4 0h2M5 6h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2z"></path></svg>
              <span class="text-[11px] font-semibold tracking-tight">Liquidar</span>
            </button>

            <button type="button" (click)="irArriba()" aria-current="page"
                    class="flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[46px] text-amber-400 font-bold cursor-pointer transition-all active:scale-90"
                    aria-label="Inicio">
              <svg aria-hidden="true" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12l9-9 9 9M5 10v10h4v-6h6v6h4V10"></path></svg>
              <span class="text-[11px] font-bold tracking-tight">Inicio</span>
            </button>
          </nav>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; width: 100%; min-height: 100vh; background-color: var(--bg-canvas-dark, #121110); }
    /* Dock inferior móvil: mismo estilo que el del mostrador */
    .jobs-dock {
      background: var(--surface-base, #121110);
      border: 1px solid rgba(255, 255, 255, 0.16);
      box-shadow:
        0 25px 50px -10px rgba(50, 20, 10, 0.55),
        0 10px 25px -5px rgba(0, 0, 0, 0.6),
        0 0 0 1px rgba(255, 255, 255, 0.1);
    }
    .dock-wrap {
      padding-bottom: max(0.6rem, env(safe-area-inset-bottom));
      background: linear-gradient(to top, var(--surface-base, #121110) 0%, var(--surface-base, #121110) 72%, rgba(18, 17, 16, 0.94) 88%, rgba(18, 17, 16, 0) 100%);
    }
    button:focus-visible { outline: 2px solid var(--accent-focus, #F5C342); outline-offset: 2px; }
  `],
})
export class HomeVendedorComponent implements OnInit {
  private readonly sb = inject(SupabaseService);
  private readonly api = inject(DemoApiService);
  private readonly router = inject(Router);

  tienda = signal<TiendaHabilitada | null>(null);
  cola = signal<SolicitudBackend[]>([]);
  cotizaciones = signal<CotizacionBackend[]>([]);
  corte = signal<CorteBackend | null>(null);
  cargando = signal(true);
  error = signal('');
  copiado = signal(false);

  nombreTienda = computed(() => this.tienda()?.name ?? 'Tu tienda');
  ciudad = computed(() => this.tienda()?.city ?? '');
  direccion = computed(() => {
    const t = this.tienda();
    if (!t) return 'Sin dirección cargada';
    return t.address.includes(t.city) ? t.address : `${t.address} · ${t.city}`;
  });
  habilitada = computed(() => this.tienda()?.status === 'approved');
  tieneDatos = computed(() => {
    const t = this.tienda();
    return !!(t && (t.bank_cbu || t.bank_alias));
  });

  paraCotizar = computed(() => this.cola().length);
  aceptadas = computed(() => this.cotizaciones().filter(c => c.status === 'ACCEPTED').length);
  neto = computed(() => {
    const bruto = this.cotizaciones()
      .filter(c => c.status === 'ACCEPTED')
      .reduce((acc, c) => acc + (c.total_amount || 0), 0);
    return Math.max(0, Math.round(bruto - bruto * 0.03));
  });
  preview = computed(() => this.cola().slice(0, 3));
  horaProximoRetiro = computed(() => {
    const c = this.corte();
    if (!c) return '—:—';
    return c.window === 'morning' ? '10:30' : '16:30';
  });

  async ngOnInit(): Promise<void> {
    await this.cargarTienda();
    const ciudad = this.ciudad() || undefined;
    const vendorId = this.vendorId();

    this.api.solicitudesAbiertas(ciudad).subscribe({
      next: lista => { this.cola.set(lista); this.cargando.set(false); },
      error: () => {
        this.cargando.set(false);
        this.error.set('El backend (:10000) no está disponible. Las cifras se mostrarán en 0 hasta que arranque.');
      },
    });
    this.api.misCotizaciones(vendorId).subscribe({
      next: list => this.cotizaciones.set(list),
      error: () => {},
    });
    this.api.proximoCorte(ciudad || 'Trelew').subscribe({
      next: c => this.corte.set(c),
      error: () => {},
    });
  }

  private async cargarTienda(): Promise<void> {
    try {
      const lista = await this.sb.tiendasAprobadas();
      if (!lista.length) return;
      const guardada = sessionStorage.getItem('toolbox-tienda-id');
      const duenio = usuarioSesion()?.id ?? (rolSesion() === 'repuestero' ? this.api.idRepuestero : null);
      const propia = duenio ? lista.find(t => t.owner_id === duenio) : undefined;
      this.tienda.set(lista.find(t => t.id === guardada) ?? propia ?? lista[0] ?? null);
    } catch {
      this.error.set('No pude leer tu tienda en Supabase (¿corriste la migración 12 en el SQL Editor?).');
    }
  }

  private vendorId(): string {
    return this.tienda()?.owner_id || usuarioSesion()?.id || this.api.idRepuestero;
  }

  tituloItem(s: SolicitudBackend): string {
    return s.items[0]?.part_name || 'Repuesto solicitado';
  }

  relativo(iso: string): string {
    const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (min < 1) return 'recién';
    if (min < 60) return `hace ${min} min`;
    const h = Math.round(min / 60);
    return h < 24 ? `hace ${h} h` : `hace ${Math.round(h / 24)} d`;
  }

  /** El "Inicio" del vendedor NO abre el buscador del comprador. */
  irA(tab: 'cotizar' | 'retirados' | 'retiros' | 'liquidaciones'): void {
    this.router.navigate(['/mostrador'], { queryParams: { tab } });
  }

  /** En este home ya estás en Inicio: solo vuelve arriba. */
  irArriba(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async copiarDatos(): Promise<void> {
    const t = this.tienda();
    if (!t) return;
    const texto = `Titular: ${t.bank_holder || '—'}\nAlias: ${t.bank_alias || '—'}\nCBU: ${t.bank_cbu || '—'}\nTienda: ${t.name}`;
    try {
      await navigator.clipboard.writeText(texto);
      this.copiado.set(true);
      setTimeout(() => this.copiado.set(false), 2000);
    } catch {
      this.error.set('No pude acceder al portapapeles. Seleccioná los datos y copialos a mano.');
    }
  }

  cerrarSesion(): void {
    setRolSesion(null);
    sessionStorage.removeItem('toolbox-usuario');
    sessionStorage.removeItem('toolbox-tienda-id');
    this.sb.cerrarSesion().catch(() => {});
    this.router.navigate(['/']);
  }
}
