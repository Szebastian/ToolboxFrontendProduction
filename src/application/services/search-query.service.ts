import { Injectable, signal } from '@angular/core';
import type { RepuestoCandidato } from '../../domain/models/repuesto';

@Injectable({ providedIn: 'root' })
export class SearchQueryService {
  constructor() {
    this.cargar();
  }

  query = signal('');
  activeTag = signal('');
  openFlow = signal(false);
  fotoCliente = signal<string | null>(null);
  fotosCliente = signal<string[]>([]);
  /** Piezas reales elegidas por el comprador en la pantalla de sugerencias. */
  piezasSeleccionadas = signal<RepuestoCandidato[]>([]);

  private cargar(): void {
    // En el prerender (SSG) no hay storage: el borrador se carga al hidratar.
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem('toolbox-search-draft');
      if (raw) {
        const data = JSON.parse(raw);
        if (data.query) this.query.set(data.query);
        if (data.activeTag) this.activeTag.set(data.activeTag);
        if (data.piezasSeleccionadas) this.piezasSeleccionadas.set(data.piezasSeleccionadas);
      }
    } catch (e) {
      console.error('Error cargando borrador', e);
    }
  }

  private persistir(): void {
    localStorage.setItem('toolbox-search-draft', JSON.stringify({
      query: this.query(),
      activeTag: this.activeTag(),
      piezasSeleccionadas: this.piezasSeleccionadas(),
    }));
  }

  set(q: string, tag = ''): void {
    this.query.set(q);
    this.activeTag.set(tag);
    this.persistir();
  }
  requestFlow(): void { this.openFlow.set(true); }

  setPiezas(piezas: RepuestoCandidato[]): void {
    this.piezasSeleccionadas.set(piezas);
    this.persistir();
  }

  alternarPieza(pieza: RepuestoCandidato): void {
    this.piezasSeleccionadas.update(lista => {
      const existe = lista.some(p => p.id === pieza.id);
      const nueva = existe ? lista.filter(p => p.id !== pieza.id) : [...lista, pieza];
      return nueva;
    });
    this.persistir();
  }

  limpiarPiezas(): void {
    this.piezasSeleccionadas.set([]);
    this.persistir();
  }
}
