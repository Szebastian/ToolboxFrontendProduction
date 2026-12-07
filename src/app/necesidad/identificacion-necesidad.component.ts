import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { SearchQueryService } from '../../application/services/search-query.service';
import { VehiculoActivoService } from '../../application/services/vehiculo-activo.service';
import { usuarioSesion } from '../../application/services/demo-api.service';
import { rolSesion } from '../sesion';
import { IconoSistemaComponent } from '../shared/icono-sistema.component';
import { ARBOL_NECESIDAD, type NivelArbol, type OpcionArbol } from './arbol-necesidad';

@Component({
  selector: 'app-identificacion-necesidad',
  standalone: true,
  imports: [RouterLink, IconoSistemaComponent],
  templateUrl: './identificacion-necesidad.component.html',
  styleUrl: './identificacion-necesidad.component.css',
})
export class IdentificacionNecesidadComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly q = inject(SearchQueryService);
  private readonly activoSvc = inject(VehiculoActivoService);

  readonly rol = rolSesion;
  readonly auto = this.activoSvc.activo;
  readonly consulta = this.route.snapshot.queryParamMap.get('q')?.trim() ?? '';
  /** "sugeridos" vuelve a la pantalla de piezas sugeridas; por defecto, al buscador. */
  readonly destino = this.route.snapshot.queryParamMap.get('destino') ?? '';

  readonly descripcion = signal(this.consulta);
  readonly fotoUrl = signal<string | null>(null);
  readonly fotos = signal<string[]>([]);
  readonly error = signal('');
  readonly procesandoFoto = signal(false);

  readonly arbolRaiz: NivelArbol = ARBOL_NECESIDAD['inicio'][0];
  readonly arbolRama = signal('inicio');
  readonly arbolPaso = signal(0);
  readonly arbolHistorial = signal<{ rama: string; paso: number }[]>([]);

  /** Para el título humano: "VW Passat" → "Passat". */
  readonly nombreCorto = computed(() =>
    this.auto().nombre.replace(/^(Volkswagen|VW)\s+/i, '').trim() || this.auto().nombre);

  private readonly iconosSistema: Record<string, string> = {
    'Motor': 'engine',
    'Frenos': 'brake_disc',
    'Suspensión': 'suspension',
    'Dirección': 'steering',
    'Transmisión': 'transmission',
    'Service / Otros': 'bolt',
  };

  iconoDe(etiqueta: string): string {
    return this.iconosSistema[etiqueta] ?? 'generico';
  }

  readonly nivelActual = computed<NivelArbol | null>(() =>
    this.arbolRama() === 'inicio'
      ? null
      : ARBOL_NECESIDAD[this.arbolRama()]?.[this.arbolPaso()] ?? null);

  private readonly sesion = usuarioSesion();
  readonly nombreUsuario = this.sesion?.nombre ?? 'Modo demo';
  readonly iniciales = (this.sesion?.nombre ?? 'TB')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0]?.toUpperCase() ?? '')
    .join('') || 'TB';

  volver(): void {
    this.router.navigate(['/que-necesitas'], {
      queryParams: {
        ...(this.consulta ? { q: this.consulta } : {}),
        ...(this.destino ? { destino: this.destino } : {}),
      },
    });
  }

  private rutaResultados(): string {
    return this.destino === 'sugeridos' ? '/repuestos-sugeridos' : '/buscar';
  }

  irABuscar(query?: string): void {
    const destino = (query ?? '').trim();
    this.q.set(destino, this.destino === 'sugeridos' ? 'sugeridos' : destino);
    this.router.navigate([this.rutaResultados()], {
      queryParams: destino ? { q: destino } : {},
    });
  }

  /** Descripción libre → buscador inteligente. Con foto, el destino es la solicitud real. */
  continuar(): void {
    const texto = this.descripcion().trim();
    if (!texto) {
      this.error.set('Contanos qué pieza buscás o qué problema tiene el auto.');
      return;
    }
    this.error.set('');
    this.q.set(texto, this.fotoUrl() ? 'foto' : '');
    if (this.fotoUrl()) {
      this.q.fotosCliente.set(this.fotos());
      this.q.fotoCliente.set(this.fotoUrl());
      this.router.navigate(['/cotizacion']);
      return;
    }
    this.router.navigate([this.rutaResultados()], { queryParams: { q: texto } });
  }

  /** Atajos de síntomas: completan el campo y dejan el foco listo para buscar. */
  usarSintoma(texto: string): void {
    this.descripcion.set(texto);
    this.error.set('');
    queueMicrotask(() => {
      const input = document.getElementById('needInput') as HTMLInputElement | null;
      input?.focus();
    });
  }

  seleccionarOpcion(op: OpcionArbol): void {
    if (op.query !== undefined) {
      this.irABuscar(op.query);
      return;
    }
    if (!op.rama) return;
    this.arbolHistorial.update(h => [...h, { rama: this.arbolRama(), paso: this.arbolPaso() }]);
    this.arbolRama.set(op.rama);
    this.arbolPaso.set(0);
    // En móvil el subpaso queda debajo de la grilla: lo acercamos sin saltear el contexto.
    setTimeout(() => {
      const panel = document.querySelector('.sys-subpanel');
      if (!panel) return;
      const r = panel.getBoundingClientRect();
      if (r.top > window.innerHeight - 80) {
        panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
  }

  volverArbol(): void {
    const historial = this.arbolHistorial();
    const anterior = historial[historial.length - 1];
    if (!anterior) {
      this.arbolRama.set('inicio');
      this.arbolPaso.set(0);
      return;
    }
    this.arbolRama.set(anterior.rama);
    this.arbolPaso.set(anterior.paso);
    this.arbolHistorial.set(historial.slice(0, -1));
  }

  /** La foto se adjunta a la solicitud; no se usa para confirmar identificación. */
  async onFoto(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const archivos = Array.from(input.files ?? []);
    if (!archivos.length) return;
    this.error.set('');
    this.procesandoFoto.set(true);
    try {
      const imagenes = await Promise.all(archivos.map(a => this.leerComoDataUrl(a)));
      this.fotos.update(lista => [...lista, ...imagenes].slice(0, 4));
      if (!this.fotoUrl()) this.fotoUrl.set(imagenes[0] ?? null);
    } catch {
      this.error.set('No se pudo leer la foto. Probá con otra imagen.');
    } finally {
      this.procesandoFoto.set(false);
      input.value = '';
    }
  }

  quitarFoto(): void {
    this.fotoUrl.set(null);
    this.fotos.set([]);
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
