import { Injectable, signal } from '@angular/core';
import type { RepuestoCandidato } from '../../domain/models/repuesto';

@Injectable({ providedIn: 'root' })
export class SearchQueryService {
  query = signal('');
  activeTag = signal('');
  openFlow = signal(false);
  fotoCliente = signal<string | null>(null);
  fotosCliente = signal<string[]>([]);
  /** Piezas reales elegidas por el comprador en la pantalla de sugerencias. */
  piezasSeleccionadas = signal<RepuestoCandidato[]>([]);

  set(q: string, tag = ''): void {
    this.query.set(q);
    this.activeTag.set(tag);
  }
  requestFlow(): void { this.openFlow.set(true); }

  setPiezas(piezas: RepuestoCandidato[]): void {
    this.piezasSeleccionadas.set(piezas);
  }

  alternarPieza(pieza: RepuestoCandidato): void {
    this.piezasSeleccionadas.update(lista => {
      const existe = lista.some(p => p.id === pieza.id);
      return existe ? lista.filter(p => p.id !== pieza.id) : [...lista, pieza];
    });
  }

  limpiarPiezas(): void {
    this.piezasSeleccionadas.set([]);
  }
}
