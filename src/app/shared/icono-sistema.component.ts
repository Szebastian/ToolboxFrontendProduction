import { Component, Input } from '@angular/core';

/** Íconos vectoriales propios para las 14 ramas de la taxonomía real del
 *  catálogo. No son logos de terceros ni ilustraciones de catálogos externos. */
@Component({
  selector: 'app-icono-sistema',
  standalone: true,
  template: `
    <svg [attr.width]="tamano" [attr.height]="tamano" viewBox="0 0 24 24" fill="none"
         stroke="currentColor" stroke-width="1.6" stroke-linecap="round"
         stroke-linejoin="round" aria-hidden="true">
      @switch (nombre) {
        @case ('engine') {
          <path d="M4 9h3l2-2h6l2 2h3v7h-3l-2 2H9l-2-2H4z" />
          <circle cx="9" cy="12.5" r="1.8" /><circle cx="15" cy="12.5" r="1.8" />
          <path d="M6 6v3M18 6v3M12 6V4" />
        }
        @case ('transmission') {
          <circle cx="12" cy="12" r="3.2" />
          <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
        }
        @case ('brake_disc') {
          <circle cx="12" cy="12" r="7.5" /><circle cx="12" cy="12" r="3" />
          <path d="M4 9h3v6H4M20 9h-3v6h3" />
        }
        @case ('steering') {
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="2.2" />
          <path d="M12 3v6.8M4.4 16.5l6-3.3M19.6 16.5l-6-3.3" />
        }
        @case ('suspension') {
          <path d="M12 3v3M8 6h8M9 8l6 2-6 2 6 2-6 2 6 2-6 2h6M12 21v-1" />
        }
        @case ('bolt') {
          <path d="M13 2L5 14h6l-1 8 8-12h-6z" />
        }
        @case ('circuit') {
          <rect x="6" y="6" width="12" height="12" rx="2" />
          <path d="M9 9h6v6H9zM3 9h3M3 15h3M18 9h3M18 15h3M9 3v3M15 3v3M9 18v3M15 18v3" />
        }
        @case ('ac_unit') {
          <path d="M12 2v20M4 7l16 10M20 7L4 17M12 6l-2-2M12 6l2-2M12 18l-2 2M12 18l2 2M6 9l-3 .5M6 9L5 6M18 15l3-.5M18 15l1 3M6 15l-3-.5M6 15l-1 3M18 9l3 .5M18 9l1-3" />
        }
        @case ('exhaust') {
          <path d="M4 8h10a4 4 0 014 4v4h2M4 8v8M8 8v8M14 16h2" />
          <path d="M18 5c1.5 0 1.5 2 3 2M18 9c1.5 0 1.5 2 3 2" />
        }
        @case ('fuel') {
          <path d="M5 20V5a2 2 0 012-2h6a2 2 0 012 2v15M4 20h10M6 8h8M15 8l3 3v7a2 2 0 004 0v-6l-2-3" />
        }
        @case ('air_filter') {
          <rect x="3" y="7" width="18" height="10" rx="2" />
          <path d="M7 7v10M11 7v10M15 7v10M19 7v10" />
        }
        @case ('wrench') {
          <path d="M20 6a5 5 0 01-6.5 6.5L6 20a2 2 0 01-2-2l7.5-7.5A5 5 0 0118 4l-3 3 2 2z" />
        }
        @case ('oil') {
          <path d="M12 3c3 4 6 7 6 11a6 6 0 11-12 0c0-4 3-7 6-11z" />
          <path d="M9 14a3 3 0 003 3" />
        }
        @case ('wheel') {
          <circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" />
          <path d="M12 3v5M12 16v5M3 12h5M16 12h5M5.6 5.6l3.4 3.4M15 15l3.4 3.4M18.4 5.6L15 9M9 15l-3.4 3.4" />
        }
        @case ('car_body') {
          <path d="M3 13l2-6h14l2 6v5h-3v-2H6v2H3z" />
          <path d="M5 13h14M7 10h2M15 10h2" />
        }
        @default {
          <circle cx="12" cy="12" r="8" /><path d="M9 12h6M12 9v6" />
        }
      }
    </svg>
  `,
  styles: [`:host { display: inline-flex; color: var(--m3-emphasis); }`],
})
export class IconoSistemaComponent {
  @Input() nombre = 'generico';
  @Input() tamano = 24;
}
