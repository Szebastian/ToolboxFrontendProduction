import { Component, inject, input } from '@angular/core';
import { SonidoService } from '../core/sonido.service';

/**
 * Control global de sonido: un botón de 44×44 que silencia o reactiva
 * toda la interfaz. Se usa en los encabezados.
 *
 * `variante="oscuro"` para fondos terracota/negros, `"claro"` para paneles
 * de fondo claro.
 */
@Component({
  selector: 'app-boton-sonido',
  standalone: true,
  template: `
    <button
      type="button"
      (click)="sonido.alternarSilencio()"
      [attr.aria-pressed]="!sonido.silenciado()"
      [attr.aria-label]="sonido.silenciado() ? 'Activar sonidos' : 'Silenciar sonidos'"
      [title]="sonido.silenciado() ? 'Activar sonidos' : 'Silenciar sonidos'"
      class="w-11 h-11 shrink-0 flex items-center justify-center rounded-full border transition-colors cursor-pointer"
      [class]="clases"
    >
      @if (sonido.silenciado()) {
        <svg class="w-[18px] h-[18px]" fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M11 5L6 9H3v6h3l5 4V5z" />
          <path d="M22 9l-6 6M16 9l6 6" />
        </svg>
      } @else {
        <svg class="w-[18px] h-[18px]" fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M11 5L6 9H3v6h3l5 4V5z" />
          <path d="M15.5 8.5a5 5 0 010 7" />
          <path d="M18.5 5.5a9 9 0 010 13" />
        </svg>
      }
    </button>
  `,
})
export class BotonSonidoComponent {
  readonly sonido = inject(SonidoService);
  readonly variante = input<'oscuro' | 'claro' | 'solido'>('oscuro');

  get clases(): string {
    if (this.variante() === 'claro') return 'border-stone-900/15 bg-white/70 text-stone-700 hover:bg-white';
    if (this.variante() === 'solido') return 'border-white/15 bg-surface-container text-amber-300 hover:bg-surface-container-highest';
    return 'border-white/20 bg-white/10 text-amber-300 hover:bg-white/20';
  }
}
