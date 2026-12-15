import { SonidoService } from './sonido.service';
import type { SolicitudBackend } from '../../application/services/demo-api.service';

/**
 * Detecta solicitudes nuevas en la cola del vendedor.
 *
 * Se comparte por la home del vendedor y el panel del mostrador para que el
 * aviso (`new-quote-request`) no diverja entre pantallas. La primera carga
 * jamás suena: sólo una solicitud cuyo id no estaba en la lista conocida
 * después de la primera carga hace sonar el aviso.
 */
export class DeteccionSolicitudes {
  private conocidas: Set<string> | null = null;

  constructor(
    private readonly sonido: SonidoService,
    private readonly activoOnline: () => boolean,
  ) {}

  procesar(lista: SolicitudBackend[]): void {
    const primeraVez = this.conocidas === null;
    const conocidas = this.conocidas ?? new Set<string>();
    const nueva = lista.some(s => !conocidas.has(s.id));
    lista.forEach(s => conocidas.add(s.id));
    this.conocidas = conocidas;
    if (!primeraVez && nueva && this.activoOnline()) {
      this.sonido.iniciarAlerta('new-quote-request');
    }
  }
}
