import { Component, computed, inject } from '@angular/core';
import { SonidoService } from '../core/sonido.service';

/**
 * Aviso visual de los sonidos de la aplicación.
 *
 * Muestra tanto las alertas repetitivas (mostrador y calle) como los
 * avisos puntuales (mensajes, éxitos, errores) de forma global.
 */
@Component({
  selector: 'app-aviso-sonoro',
  standalone: true,
  template: `
    @if (avisoVisible(); as alerta) {
      <div class="fixed inset-x-0 top-0 z-[999] flex justify-center px-3 pt-3 pointer-events-none">
        <div
          role="status"
          aria-live="polite"
          class="pointer-events-auto w-full sm:w-auto sm:max-w-md flex items-center gap-3 rounded-2xl border border-amber-400/40 bg-surface-container/95 px-3 py-2.5 shadow-[0_18px_50px_rgba(0,0,0,0.45)] backdrop-blur"
          [class.animate-in]="true"
          [class.fade-in]="true"
          [class.slide-in-from-top-2]="true"
        >
          <span class="relative flex w-2.5 h-2.5 shrink-0">
            @if (!alerta.silenciada && alerta.repetir) {
              <span class="absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-70 animate-ping"></span>
            }
            <span class="relative inline-flex w-2.5 h-2.5 rounded-full"
                  [class.bg-amber-400]="!alerta.silenciada"
                  [class.bg-stone-500]="alerta.silenciada"></span>
          </span>

          <div class="min-w-0 flex-1">
            <p class="text-[13px] font-bold text-white leading-tight truncate">{{ alerta.etiqueta }}</p>
            <p class="text-[11px] text-stone-400 font-mono leading-tight truncate">
              {{ alerta.silenciada ? 'Aviso silenciado · sigue en pantalla' : alerta.descripcion }}
            </p>
          </div>

          @if (!alerta.silenciada && alerta.repetir) {
            <button type="button" (click)="sonido.silenciarAlertaActual()"
                    class="min-h-11 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-stone-200 text-[11px] font-bold whitespace-nowrap transition cursor-pointer">
              Silenciar aviso
            </button>
          }

          <button type="button" (click)="cerrar(alerta.evento)" aria-label="Cerrar aviso"
                  class="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-stone-400 hover:text-white hover:bg-white/10 transition cursor-pointer">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2"
                 stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
    }
  `,
})
export class AvisoSonoroComponent {
  readonly sonido = inject(SonidoService);

  readonly avisoVisible = computed(() => this.sonido.alertaActiva() ?? this.sonido.notificacionReciente());

  cerrar(evento: any): void {
     if (this.sonido.alertaActiva()) {
       this.sonido.detenerAlerta();
     } else {
       this.sonido.limpiarNotificacionReciente();
     }
   }
}
