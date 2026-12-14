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
    `:host {
      background-color: #1C1B18;
      background-image: radial-gradient(ellipse 90% 80% at 50% 10%, #24221E 0%, #1C1B18 55%, #151412 100%);
      color: #F5F5F7;
      min-height: 100vh;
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
