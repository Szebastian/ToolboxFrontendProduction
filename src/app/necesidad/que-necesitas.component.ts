import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { SearchQueryService } from '../../application/services/search-query.service';
import { VehiculoActivoService } from '../../application/services/vehiculo-activo.service';
import { usuarioSesion } from '../../application/services/demo-api.service';
import { rolSesion } from '../sesion';

@Component({
  selector: 'app-que-necesitas',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './que-necesitas.component.html',
  styleUrl: './que-necesitas.component.css',
})
export class QueNecesitasComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly q = inject(SearchQueryService);
  private readonly activoSvc = inject(VehiculoActivoService);

  readonly rol = rolSesion;
  readonly auto = this.activoSvc.activo;
  readonly consulta = this.route.snapshot.queryParamMap.get('q')?.trim() ?? '';
  readonly destino = this.route.snapshot.queryParamMap.get('destino') ?? '';

  readonly fotoError = signal('');
  readonly procesandoFoto = signal(false);

  private readonly sesion = usuarioSesion();
  readonly nombreUsuario = this.sesion?.nombre ?? 'Modo demo';
  readonly iniciales = (this.sesion?.nombre ?? 'TB')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0]?.toUpperCase() ?? '')
    .join('') || 'TB';

  /** Opción 1: pantalla "Sé qué repuesto necesito" con buscador y piezas reales. */
  irASugerencias(): void {
    this.router.navigate(['/repuestos-sugeridos']);
  }

  volver(): void {
    this.router.navigate(['/camino-comprador'], {
      queryParams: this.consulta ? { q: this.consulta } : {},
    });
  }

  /** El problema se identifica en su propia pantalla, con texto libre y árbol por sistema (ruta real). */
  abrirGuia(): void {
    this.router.navigate(['/identificacion-necesidad'], {
      queryParams: {
        ...(this.consulta ? { q: this.consulta } : {}),
        ...(this.destino ? { destino: this.destino } : {}),
      },
    });
  }

  /** La foto se adjunta a la solicitud real; no se usa para confirmar identificación. */
  async onFoto(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const archivos = Array.from(input.files ?? []);
    if (!archivos.length) return;
    this.fotoError.set('');
    this.procesandoFoto.set(true);
    try {
      const imagenes = await Promise.all(archivos.map(a => this.leerComoDataUrl(a)));
      this.q.fotosCliente.update(lista => [...lista, ...imagenes].slice(0, 4));
      if (!this.q.fotoCliente()) this.q.fotoCliente.set(imagenes[0] ?? null);
      this.q.set('Repuesto identificado por foto', 'foto');
      this.router.navigate(['/cotizacion']);
    } catch {
      this.fotoError.set('No se pudo leer la foto. Probá con otra imagen.');
    } finally {
      this.procesandoFoto.set(false);
      input.value = '';
    }
  }

  private leerComoDataUrl(archivo: File): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!archivo.type.startsWith('image/')) {
        reject(new Error('Archivo no imagen'));
        return;
      }
      const lector = new FileReader();
      lector.onload = () => resolve(String(lector.result ?? ''));
      lector.onerror = () => reject(new Error('Error de lectura'));
      lector.readAsDataURL(archivo);
    });
  }
}
