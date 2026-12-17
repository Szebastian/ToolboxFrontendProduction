import { Component, HostBinding, Input, computed, signal } from '@angular/core';
import { tipoIlustracion } from './ilustracion-view';

/** Dibujo vectorial propio, generado en la app. No reproduce ni enlaza
 *  ilustraciones de catálogos de terceros. Es orientativo: no acredita
 *  compatibilidad ni reemplaza la ficha técnica del repuesto. */
@Component({
  selector: 'app-ilustracion-repuesto',
  standalone: true,
  template: `
    <svg viewBox="0 0 120 120" role="img" [attr.aria-label]="etiqueta">
      @switch (tipo()) {
        @case ('frenos') {
          <g class="trazo">
            <circle cx="60" cy="60" r="33" />
            <circle cx="60" cy="60" r="21" class="detalle" />
            <circle cx="60" cy="60" r="7" class="relleno" />
            <path d="M60 27v10M60 83v10M27 60h10M83 60h10" class="detalle" />
            <circle cx="60" cy="36" r="1.8" class="relleno" />
            <circle cx="60" cy="84" r="1.8" class="relleno" />
            <circle cx="36" cy="60" r="1.8" class="relleno" />
            <circle cx="84" cy="60" r="1.8" class="relleno" />
            <rect x="12" y="42" width="16" height="36" rx="5" class="relleno" />
            <rect x="92" y="42" width="16" height="36" rx="5" class="relleno" />
            <path d="M17 51h6M17 69h6M97 51h6M97 69h6" class="detalle" />
          </g>
        }
        @case ('filtros') {
          <g class="trazo">
            <ellipse cx="60" cy="28" rx="26" ry="9" class="relleno" />
            <path d="M34 28v56c0 6 12 10 26 10s26-4 26-10V28" />
            <path d="M34 44h52M34 58h52M34 72h52" class="detalle" />
            <ellipse cx="60" cy="28" rx="14" ry="5" class="detalle" />
          </g>
        }
        @case ('suspension') {
          <g class="trazo">
            <path d="M60 10v12M44 22h32" />
            <path d="M46 24l30 8-30 8 30 8-30 8 30 8-30 8 30 8" class="detalle" />
            <path d="M54 24v60M66 24v60" />
            <rect x="47" y="84" width="26" height="24" rx="6" class="relleno" />
            <path d="M54 91v10M66 91v10" class="detalle" />
          </g>
        }
        @case ('encendido') {
          <g class="trazo">
            <path d="M60 12v18" />
            <rect x="48" y="30" width="24" height="15" rx="3" class="relleno" />
            <path d="M46 45h28l-4 16H50z" class="relleno" />
            <path d="M52 61h16v24H52z" />
            <path d="M56 85h8v15h-8z" class="relleno" />
            <path d="M60 100v10M52 110h16M52 110l4-6" />
          </g>
        }
        @case ('distribucion') {
          <g class="trazo">
            <circle cx="38" cy="60" r="22" class="relleno" />
            <circle cx="82" cy="60" r="14" class="relleno" />
            <path d="M38 38h44M38 82h44" />
            <circle cx="38" cy="60" r="7" />
            <circle cx="82" cy="60" r="5" />
            <path d="M38 47v26M25 60h26M82 52v16M75 60h14" class="detalle" />
          </g>
        }
        @default {
          <g class="trazo">
            <circle cx="60" cy="60" r="26" />
            <circle cx="60" cy="60" r="10" class="relleno" />
            <path d="M60 22v12M60 86v12M22 60h12M86 60h12" />
            <path d="M33 33l9 9M78 78l9 9M87 33l-9 9M42 78l-9 9" class="detalle" />
          </g>
        }
      }
    </svg>
  `,
  styles: [`
    :host { display: inline-flex; width: 56px; height: 56px; color: var(--m3-emphasis); }
    svg { width: 100%; height: 100%; overflow: visible; }
    .trazo { fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
    .relleno { fill: rgba(251,191,36,.12); stroke: currentColor; stroke-width: 3; stroke-linejoin: round; }
    .detalle { fill: none; stroke: currentColor; stroke-width: 1.8; opacity: .7; stroke-linecap: round; stroke-linejoin: round; }
  `],
})
export class IlustracionRepuestoComponent {
  private readonly nombreActual = signal('');

  /** Tamaño del dibujo en px. Las tarjetas de resultados usan 76 px para que
   *  la ilustración se vea sin ampliar la foto del producto. */
  @Input() tamano = 56;

  @HostBinding('style.width.px') get ancho(): number { return this.tamano; }
  @HostBinding('style.height.px') get alto(): number { return this.tamano; }

  @Input({ required: true })
  set nombre(valor: string) {
    this.nombreActual.set(valor ?? '');
  }

  readonly tipo = computed(() => tipoIlustracion(this.nombreActual()));
  get etiqueta(): string {
    return `Ilustración orientativa de ${this.nombreActual()}`;
  }
}
