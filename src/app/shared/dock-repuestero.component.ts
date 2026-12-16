import { NgClass } from '@angular/common';
import { Component, input, output } from '@angular/core';

export type TabDockRepuestero = 'cotizar' | 'stock' | 'retirados' | 'historial' | 'liquidaciones';

interface SeccionDock {
  tab: TabDockRepuestero;
  label: string;
  shortLabel: string;
  d: string;
}

/**
 * Dock inferior del repuestero.
 *
 * Es el ÚNICO menú de la tienda: se monta igual en `/inicio-vendedor` y en
 * `/mostrador` para que al entrar a una sección el menú no cambie de forma,
 * orden ni iconos. Las secciones vivas del mostrador son suyas (tabs
 * `cotizar` / `retirados` / `historial` / `liquidaciones`).
 *
 * Lo usan las dos pantallas con los mismos inputs; el padre decide qué hace
 * cada acción (navegar, abrir alertas o abrir el menú del comercio).
 */
@Component({
  selector: 'app-dock-repuestero',
  standalone: true,
  imports: [NgClass],
  template: `
    <div class="md:hidden fixed inset-x-0 bottom-0 z-40 px-2.5 max-[359px]:px-1 pb-2 dock-wrap">
      <div class="flex items-center gap-1.5 max-w-md mx-auto max-[359px]:flex-col max-[359px]:items-stretch">
        <!-- Píldora principal con las secciones disponibles -->
        <nav class="flex-1 min-w-0 max-[359px]:w-full max-[359px]:flex-none jobs-dock rounded-full px-1.5 max-[359px]:px-0 py-1 flex items-center justify-between gap-0.5 text-white"
             aria-label="Navegación del repuestero">
          @for (seccion of seccionesBase; track seccion.tab) {
            <button type="button" (click)="navegar.emit(seccion.tab)"
                    [attr.aria-current]="activo() === seccion.tab ? 'page' : null"
                    [ngClass]="clasesBoton(seccion.tab)"
                    class="flex-1 min-w-0 px-0.5 flex flex-col items-center justify-center gap-[3px] min-h-[48px] rounded-full cursor-pointer transition-all active:scale-90">
              <span class="relative inline-flex">
                <svg aria-hidden="true" class="w-4 h-4 min-[380px]:w-[18px] min-[380px]:h-[18px]" fill="none" stroke="currentColor"
                     viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path [attr.d]="seccion.d"></path>
                </svg>
                @if (seccion.tab === 'cotizar' && pendientes() > 0) {
                  <span class="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-amber-400 text-[#171412] text-[9px] font-black leading-[15px] text-center ring-2 ring-[#121110]">{{ pendientes() > 99 ? '99+' : pendientes() }}</span>
                }
                @if (seccion.tab === 'retirados' && retiros()) {
                  <span class="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-emerald-400 text-[#171412] text-[9px] font-black leading-[15px] text-center ring-2 ring-[#121110]"
                        [title]="retirosTitulo()">{{ retiros() }}</span>
                }
              </span>
              <span class="text-[8px] min-[380px]:text-[9px] sm:text-[10px] font-semibold leading-tight tracking-tight text-center">{{ seccion.shortLabel }}</span>
            </button>
          }
        </nav>

        <!-- Cápsula derecha: campana de alertas + avatar del comercio -->
        @if (!accionesArriba()) {
        <div class="shrink-0 jobs-dock rounded-full p-1 flex items-center gap-1 text-white">
          <button type="button" (click)="alertas.emit()"
                  class="relative w-11 h-11 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-stone-200 cursor-pointer transition active:scale-90"
                  aria-label="Alertas del mostrador">
            <svg aria-hidden="true" class="w-[18px] h-[18px]" fill="none" stroke="currentColor"
                 viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 00-4-5.7V5a2 2 0 10-4 0v.3A6 6 0 006 11v3.2c0 .5-.2 1-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1"></path>
            </svg>
            @if (hayAlertas()) {
              <span class="w-2 h-2 rounded-full bg-amber-400 ring-2 ring-[#121110] absolute top-1 right-1"></span>
            }
          </button>
          <button type="button" (click)="avatar.emit()"
                  class="w-11 h-11 rounded-full bg-amber-400 text-[#171412] font-extrabold text-[13px] flex items-center justify-center shadow-sm cursor-pointer transition active:scale-90"
                  [title]="avatarTitulo()"
                  [attr.aria-label]="avatarEtiqueta()">
            {{ iniciales() }}
          </button>
        </div>
        }
      </div>
    </div>

    @if (accionesArriba()) {
      <div class="md:hidden fixed z-50 dock-actions-top jobs-dock rounded-full p-1 flex items-center gap-1 text-white">
        @if (estadoMostrador() !== null) {
          <button type="button" (click)="alternarEstado.emit()"
                  class="w-11 h-11 rounded-full bg-white/[0.06] flex items-center justify-center cursor-pointer transition active:scale-90"
                  [class.text-emerald-300]="estadoMostrador()"
                  [class.text-amber-300]="!estadoMostrador()"
                  [attr.aria-label]="estadoMostrador() ? 'Mostrador en línea. Pausar cotizaciones' : 'Mostrador pausado. Reanudar cotizaciones'"
                  [attr.title]="estadoMostrador() ? 'En línea · Tocar para pausar' : 'Pausado · Tocar para reanudar'">
            <span class="w-3 h-3 rounded-full ring-4 ring-current/15"
                  [class.bg-emerald-400]="estadoMostrador()"
                  [class.bg-amber-400]="!estadoMostrador()"></span>
          </button>
        }
        <button type="button" (click)="alertas.emit()"
                class="relative w-11 h-11 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-stone-200 cursor-pointer transition active:scale-90"
                aria-label="Alertas del mostrador">
          <svg aria-hidden="true" class="w-[18px] h-[18px]" fill="none" stroke="currentColor"
               viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 00-4-5.7V5a2 2 0 10-4 0v.3A6 6 0 006 11v3.2c0 .5-.2 1-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1"></path>
          </svg>
          @if (hayAlertas()) {
            <span class="w-2 h-2 rounded-full bg-amber-400 ring-2 ring-[#121110] absolute top-1 right-1"></span>
          }
        </button>
        <button type="button" (click)="avatar.emit()"
                class="w-11 h-11 rounded-full bg-amber-400 text-[#171412] font-extrabold text-[13px] flex items-center justify-center shadow-sm cursor-pointer transition active:scale-90"
                [title]="avatarTitulo()"
                [attr.aria-label]="avatarEtiqueta()">
          {{ iniciales() }}
        </button>
      </div>
    }
  `,
  styles: [`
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
      /* Tapa el contenido que asoma por debajo del dock redondeado */
      background: linear-gradient(to top, var(--surface-base, #121110) 0%, var(--surface-base, #121110) 72%, rgba(18, 17, 16, 0.94) 88%, rgba(18, 17, 16, 0) 100%);
    }
    .dock-actions-top {
      top: max(0.75rem, env(safe-area-inset-top));
      right: 0.75rem;
    }
  `],
})
export class DockRepuesteroComponent {
  /** Sección activa; `null` cuando la pantalla no es una sección del mostrador. */
  readonly activo = input<TabDockRepuestero | null>(null);
  readonly accionesArriba = input(false);
  readonly estadoMostrador = input<boolean | null>(null);
  /** Pedidos nuevos en la cola del mostrador. */
  readonly pendientes = input(0);
  /** Contador de retiros ya formateado ("3" o "1/8"); vacío = sin badge. */
  readonly retiros = input('');
  readonly retirosTitulo = input('');
  /** Punto de la campana: hay algo para atender. */
  readonly hayAlertas = input(false);
  readonly iniciales = input('—');
  readonly avatarTitulo = input('');
  readonly avatarEtiqueta = input('Menú del comercio');

  readonly navegar = output<TabDockRepuestero>();
  readonly alertas = output<void>();
  readonly avatar = output<void>();
  readonly alternarEstado = output<void>();

  protected readonly seccionesBase: SeccionDock[] = [
    {
      tab: 'cotizar',
      label: 'Mostrador',
      shortLabel: 'Mostrador',
      d: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
    },
    {
      tab: 'retirados',
      label: 'Retiros confirmados',
      shortLabel: 'Retiros',
      d: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
    },
    {
      tab: 'historial',
      label: 'Seguimiento',
      shortLabel: 'Seguimiento',
      d: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
    },
    {
      tab: 'liquidaciones',
      label: 'Caja y Liquidaciones',
      shortLabel: 'Caja',
      d: 'M3 10h18M7 15h2m4 0h2M5 6h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2z',
    },
  ];

  clasesBoton(tab: TabDockRepuestero): string {
    return this.activo() === tab
      ? 'text-amber-400 font-bold bg-white/[0.08]'
      : 'text-stone-300 hover:text-white';
  }
}
