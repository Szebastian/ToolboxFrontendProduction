import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DemoApiService, usuarioSesion } from '../../application/services/demo-api.service';
import { modeloBase, VehiculoActivoService } from '../../application/services/vehiculo-activo.service';
import { IMAGENES_EJEMPLO } from '../home/home.component';
import { rolSesion } from '../sesion';

interface AutoConfirmacion {
  id: string;
  corto: string;
  nombreLargo: string;
  resumen: string;
  vin: string;
  patente: string;
  motor: string;
  img: string;
}

@Component({
  selector: 'app-camino-comprador',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './camino-comprador.component.html',
  styleUrl: './camino-comprador.component.css',
})
export class CaminoCompradorComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(DemoApiService);
  private readonly activoSvc = inject(VehiculoActivoService);

  readonly rol = rolSesion;
  readonly consulta = this.route.snapshot.queryParamMap.get('q')?.trim() ?? '';
  readonly autos = signal<AutoConfirmacion[]>([]);
  readonly indice = signal(0);
  readonly cargando = signal(true);
  readonly error = signal('');
  readonly auto = computed(() => this.autos()[this.indice()] ?? null);

  private readonly sesion = usuarioSesion();
  readonly nombreUsuario = this.sesion?.nombre ?? 'Modo demo';
  readonly iniciales = (this.sesion?.nombre ?? 'TB')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0]?.toUpperCase() ?? '')
    .join('') || 'TB';

  constructor() {
    this.cargarGaraje();
  }

  private cargarGaraje(): void {
    // Usuario real: su garaje. Sin sesión: el garage demo del backend, nunca datos inventados.
    const ownerId = this.sesion?.id ?? this.api.idComprador;
    this.api.garaje(ownerId).subscribe({
      next: vehiculos => {
        this.autos.set(vehiculos.map((v, i) => {
          const modelo = modeloBase(v.model);
          const nombre = `${v.brand} ${modelo}`.trim() || v.brand;
          return {
            id: v.id,
            corto: nombre,
            nombreLargo: nombre,
            resumen: [v.year, v.engine_details?.split(' · ')[0]].filter(Boolean).join(' · '),
            vin: v.vin?.trim() || 'SIN VIN',
            patente: v.license_plate?.trim() || 'SIN PATENTE',
            motor: v.engine_details?.trim() || 'NO ESPECIFICADO',
            img: [IMAGENES_EJEMPLO.URL_PASSAT_SEDAN, IMAGENES_EJEMPLO.URL_RANGER][i % 2],
          };
        }));
        this.cargando.set(false);
        if (this.autos().length) this.seleccionar(0);
      },
      error: () => {
        this.error.set('No se pudo recuperar tu garaje. Podés continuar igual y elegirlo en el buscador.');
        this.cargando.set(false);
      },
    });
  }

  seleccionar(i: number): void {
    const a = this.autos()[i];
    if (!a) return;
    this.indice.set(i);
    this.activoSvc.set({
      nombre: a.corto,
      nombreLargo: a.nombreLargo,
      resumen: a.resumen,
      vin: a.vin,
      patente: a.patente,
      img: a.img,
    });
  }

  continuar(): void {
    if (this.auto()) this.seleccionar(this.indice());
    this.router.navigate(['/que-necesitas'], {
      queryParams: this.consulta ? { q: this.consulta } : {},
    });
  }

  volver(): void {
    this.router.navigate(['/']);
  }
}
