import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { CompradorEstadoService } from './comprador/comprador-estado.service';
import { CompradorDestinoComponent } from './comprador/comprador-destino.component';
import { CompradorPasarelaComponent } from './comprador/comprador-pasarela.component';
import { CompradorRutaComponent } from './comprador/comprador-ruta.component';
import { CompradorPanelComponent } from './comprador/comprador-panel.component';
import { COMPRADOR_STYLES } from './comprador/comprador-styles';

// Panel del comprador unificado (Desktop y Mobile comparten exactamente los mismos datos reales).
@Component({
  selector: 'app-panel-comprador',
  standalone: true,
  imports: [
    CompradorDestinoComponent,
    CompradorPasarelaComponent,
    CompradorRutaComponent,
    CompradorPanelComponent,
  ],
  providers: [CompradorEstadoService],
  styles: [
    `:host{display:block;min-height:100vh;font-family:'Plus Jakarta Sans',sans-serif}`,
    `@media (min-width: 768px) {
      :host {
        background-color: var(--bg-canvas-warm, #A67652);
        background-image: radial-gradient(ellipse 95% 85% at 50% -10%, #B4825C 0%, #9E6E4B 50%, #895D3E 100%);
        color: var(--text-on-warm, #171412);
        min-height: 100vh;
      }
    }`,
    `@media (max-width: 767px) {
      :host {
        background: var(--bg-canvas-dark, #121110);
      }
    }`,
    ...COMPRADOR_STYLES,
  ],
  template: `
    <!-- PANEL UNIFICADO RESPONSIVE (Desktop >= 768px y Mobile < 768px con los mismos datos reales) -->
    <div>
      <app-comprador-panel />
      <app-comprador-destino />
      <app-comprador-pasarela />
      <app-comprador-ruta />
    </div>
  `,
})
export class PanelCompradorComponent {
  private readonly router = inject(Router);
  volver(): void { this.router.navigate(['/']); }
}
