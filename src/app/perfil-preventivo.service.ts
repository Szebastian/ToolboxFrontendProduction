import { Injectable, computed, inject, signal } from '@angular/core';
import { DemoApiService, usuarioSesion } from '../application/services/demo-api.service';

/**
 * Perfil preventivo del comprador.
 *
 * El anillo porcentual se mide en 4 bloques de 25%:
 *   1. Datos básicos + Cédula Verde ........ 25%  (ya viene del registro)
 *   2. Kilometraje actual (o rango) ......... 25%
 *   3. Último service / cambio de aceite .... 25%
 *   4. Uso habitual del vehículo ............. 25%
 *
 * Cada dato sirve para algo concreto: el kilometraje define el desgaste,
 * el último service la cuenta regresiva del próximo service y el uso (ciudad /
 * mixto / ruta) el desgaste de filtros, embrague y cubiertas en la Patagonia.
 *
 * Persistido en localStorage por comprador hasta que el backend tenga tabla propia.
 */
export type UsoVehiculo = 'Ciudad' | 'Mixto' | 'Ruta';
export type ServicePeriodo = 'menos3' | 'entre3y6' | 'mas6' | 'no-recuerdo';

/** Sistemas que el comprador puede seguir con datos propios. */
export type SistemaMantenimiento = 'aceite' | 'refrigerante' | 'distribucion' | 'frenos' | 'suspension';

export interface SistemaMantenimientoDef {
  id: SistemaMantenimiento;
  nombre: string;
  detalle: string;
  /** Intervalo de referencia; el mostrador confirma la pieza y el intervalo del motor. */
  intervaloKm: number;
}

export const SISTEMAS_MANTENIMIENTO: SistemaMantenimientoDef[] = [
  { id: 'aceite', nombre: 'Aceite y filtros', detalle: 'Motor, aire y habitáculo', intervaloKm: 10_000 },
  { id: 'refrigerante', nombre: 'Líquido refrigerante', detalle: 'Anticongelante y circuito de motor', intervaloKm: 20_000 },
  { id: 'distribucion', nombre: 'Distribución y bomba', detalle: 'Correa dentada, tensores y bomba de agua', intervaloKm: 60_000 },
  { id: 'frenos', nombre: 'Frenos', detalle: 'Pastillas, discos y líquido', intervaloKm: 15_000 },
  { id: 'suspension', nombre: 'Suspensión', detalle: 'Amortiguadores, bujes y extremos', intervaloKm: 40_000 },
];

export type EstadoSistema = 'sin-registro' | 'sin-km' | 'ok' | 'proximo' | 'vencido';

export interface SistemaEstado extends SistemaMantenimientoDef {
  ultimoKm: number | null;
  kmObjetivo: number | null;
  restante: number | null;
  usadoPct: number | null;
  estado: EstadoSistema;
}

export interface PerfilPreventivo {
  km: number | null;
  uso: UsoVehiculo | null;
  ultimoServiceKm: number | null;
  ultimoServicePeriodo: ServicePeriodo | null;
  /** Kilometraje en el que el comprador registró el último cambio de cada sistema. */
  ultimosCambios: Partial<Record<SistemaMantenimiento, number>>;
}

export interface PerfilDraft {
  km: number | string;
  uso: string;
  service: number | string;
  periodo: string;
}

const VACIO: PerfilPreventivo = {
  km: null,
  uso: null,
  ultimoServiceKm: null,
  ultimoServicePeriodo: null,
  ultimosCambios: {},
};

/** Rangos rápidos de kilometraje (valor representativo de cada rango). */
export const RANGOS_KM = [
  { etiqueta: '0 - 50k', km: 25000 },
  { etiqueta: '50 - 100k', km: 75000 },
  { etiqueta: '100 - 150k', km: 125000 },
  { etiqueta: '150k +', km: 200000 },
];

/** Opciones de último service por antigüedad. */
export const PERIODOS_SERVICE: { valor: ServicePeriodo; etiqueta: string }[] = [
  { valor: 'menos3', etiqueta: 'Menos de 3 meses' },
  { valor: 'entre3y6', etiqueta: 'Entre 3 y 6 meses' },
  { valor: 'mas6', etiqueta: 'Más de 6 meses' },
  { valor: 'no-recuerdo', etiqueta: 'No me acuerdo' },
];

/** Opciones de uso habitual. */
export const USOS: { valor: UsoVehiculo; etiqueta: string }[] = [
  { valor: 'Ciudad', etiqueta: 'Ciudad' },
  { valor: 'Mixto', etiqueta: 'Uso mixto' },
  { valor: 'Ruta', etiqueta: 'Ruta frecuente' },
];

@Injectable({ providedIn: 'root' })
export class PerfilPreventivoService {
  private readonly api = inject(DemoApiService);

  /** Bloque 1: la cédula verde ya está cargada (registro) o el garaje tiene vehículo real. */
  baseCedula = signal(false);

  /** Perfil guardado. */
  perfil = signal<PerfilPreventivo>(VACIO);

  /** Modal de cuestionario abierto. */
  abierto = signal(false);

  /** Borrador en vivo (lo que el usuario está completando ahora). */
  draft = signal<PerfilDraft>({ km: '', uso: '', service: '', periodo: '' });

  constructor() {
    // Un usuario registrado en /registro ya completó los datos básicos + cédula.
    if (usuarioSesion()) this.baseCedula.set(true);
    this.cargar();
  }

  // ── Persistencia ───────────────────────────────────────────────────────────

  private clave(): string {
    return 'tb_perfil_preventivo_' + (this.api.idComprador || 'demo');
  }

  private cargar(): void {
    try {
      const crudo = localStorage.getItem(this.clave());
      if (!crudo) return;
      const p = JSON.parse(crudo);
      if (p && typeof p === 'object') {
        this.perfil.set({
          km: p.km ?? null,
          uso: p.uso ?? null,
          ultimoServiceKm: p.ultimoServiceKm ?? null,
          ultimoServicePeriodo: p.ultimoServicePeriodo ?? null,
          ultimosCambios: p.ultimosCambios && typeof p.ultimosCambios === 'object' ? p.ultimosCambios : {},
        });
      }
    } catch { /* almacenamiento no disponible */ }
  }

  /**
   * Vuelve a leer el perfil del comprador activo. Evita que, al cambiar de
   * sesión en el mismo navegador, queden visibles los datos del comprador anterior.
   */
  sincronizar(): void {
    this.perfil.set(VACIO);
    this.cargar();
  }

  private persistir(): void {
    try {
      localStorage.setItem(this.clave(), JSON.stringify(this.perfil()));
    } catch { /* almacenamiento no disponible */ }
  }

  // ── Bloques (25% cada uno) ─────────────────────────────────────────────────

  private numerico(v: unknown): boolean {
    return v !== '' && v !== null && v !== undefined && !isNaN(Number(v)) && Number(v) >= 0;
  }

  /** Estado de los 4 bloques del perfil guardado. */
  bloques = computed(() => {
    const p = this.perfil();
    return {
      cedula: this.baseCedula(),
      km: this.numerico(p.km),
      service: this.numerico(p.ultimoServiceKm) || !!p.ultimoServicePeriodo,
      uso: !!p.uso,
    };
  });

  /** Estado de los 4 bloques con el borrador en vivo (para animar el anillo). */
  bloquesDraft = computed(() => {
    const d = this.draft();
    return {
      cedula: this.baseCedula(),
      km: this.numerico(d.km),
      service: this.numerico(d.service) || !!d.periodo,
      uso: !!d.uso,
    };
  });

  private contar(b: Record<string, boolean>): number {
    return Object.values(b).filter(Boolean).length;
  }

  /** % del perfil guardado (0 / 25 / 50 / 75 / 100). */
  completitud = computed(() => this.contar(this.bloques()) * 25);

  /** % en vivo del borrador. */
  completitudDraft = computed(() => this.contar(this.bloquesDraft()) * 25);

  /** Cuántos datos faltan (de los 4 bloques). */
  faltantes = computed(() => 4 - this.contar(this.bloques()));

  /** Cuántos datos faltan del borrador. */
  faltantesDraft = computed(() => 4 - this.contar(this.bloquesDraft()));

  /** Los 3 datos que el usuario completa (la cédula ya está). */
  listo = computed(() => this.faltantes() === 0);

  /** Copy para la invitación: qué falta exactamente. */
  etiquetaFaltante = computed(() => {
    const b = this.bloques();
    const faltan: string[] = [];
    if (!b.km) faltan.push('kilometraje');
    if (!b.service) faltan.push('último service');
    if (!b.uso) faltan.push('uso del auto');
    return faltan;
  });

  // ── Acciones ───────────────────────────────────────────────────────────────

  /** Marca que la cédula verde ya está cargada (garaje con vehículo real). */
  setBaseCedula(v: boolean): void {
    if (this.baseCedula() !== v) this.baseCedula.set(v);
  }

  abrir(): void {
    const p = this.perfil();
    // El último cambio registrado manda sobre el service declarado en la entrevista.
    const aceiteKm = p.ultimosCambios?.aceite ?? p.ultimoServiceKm;
    this.draft.set({
      km: p.km != null ? String(p.km) : '',
      uso: p.uso ?? '',
      service: aceiteKm != null ? String(aceiteKm) : '',
      periodo: p.ultimoServicePeriodo ?? '',
    });
    this.abierto.set(true);
  }

  cerrar(): void { this.abierto.set(false); }

  setKm(v: number | string): void { this.draft.update(d => ({ ...d, km: v })); }
  setUso(v: string): void { this.draft.update(d => ({ ...d, uso: v })); }
  setService(v: number | string): void { this.draft.update(d => ({ ...d, service: v })); }
  setPeriodo(v: string): void { this.draft.update(d => ({ ...d, periodo: v })); }

  /** ¿El borrador está completo (los 3 datos del usuario)? */
  draftValido = computed(() => this.contar(this.bloquesDraft()) === 4);

  /** Guarda el perfil (persiste en localStorage). */
  guardar(): void {
    if (!this.draftValido()) return;
    const d = this.draft();
    const serviceKm = d.service === '' ? null : Number(d.service);
    const cambios = { ...this.perfil().ultimosCambios };
    if (serviceKm != null && Number.isFinite(serviceKm)) cambios.aceite = serviceKm;
    this.perfil.set({
      km: d.km === '' ? null : Number(d.km),
      uso: (d.uso || null) as UsoVehiculo | null,
      ultimoServiceKm: serviceKm,
      ultimoServicePeriodo: (d.periodo || null) as ServicePeriodo | null,
      ultimosCambios: cambios,
    });
    this.persistir();
    this.abierto.set(false);
  }

  // ── Odómetro y cambios reales ────────────────────────────────────────────

  /** Actualiza el kilometraje actual sin tocar el resto del perfil. */
  actualizarKm(km: number): void {
    if (!Number.isFinite(km) || km < 0) return;
    this.perfil.update(p => ({ ...p, km }));
    this.persistir();
  }

  /** Registra el último cambio de un sistema en un kilometraje concreto. */
  registrarCambio(sistema: SistemaMantenimiento, km: number): void {
    if (!Number.isFinite(km) || km < 0) return;
    this.perfil.update(p => ({
      ...p,
      km: Math.max(p.km ?? 0, km),
      ultimosCambios: { ...p.ultimosCambios, [sistema]: km },
    }));
    this.persistir();
  }

  /** Estado real por sistema: sólo se calcula con datos que cargó el comprador. */
  sistemas = computed<SistemaEstado[]>(() => {
    const p = this.perfil();
    return SISTEMAS_MANTENIMIENTO.map(def => {
      let ultimo = p.ultimosCambios?.[def.id] ?? null;
      // Compatibilidad: el service de la entrevista inicial es el cambio de aceite.
      if (def.id === 'aceite' && ultimo == null && p.ultimoServiceKm != null) {
        ultimo = p.ultimoServiceKm;
      }

      if (ultimo == null) {
        return { ...def, ultimoKm: null, kmObjetivo: null, restante: null, usadoPct: null, estado: 'sin-registro' as EstadoSistema };
      }
      if (p.km == null) {
        return { ...def, ultimoKm: ultimo, kmObjetivo: ultimo + def.intervaloKm, restante: null, usadoPct: null, estado: 'sin-km' as EstadoSistema };
      }

      const restante = ultimo + def.intervaloKm - p.km;
      const usado = Math.max(0, p.km - ultimo);
      const usadoPct = Math.min(100, Math.round((usado / def.intervaloKm) * 100));
      const estado: EstadoSistema = restante <= 0 ? 'vencido' : restante <= 1_000 ? 'proximo' : 'ok';
      return {
        ...def,
        ultimoKm: ultimo,
        kmObjetivo: ultimo + def.intervaloKm,
        restante,
        usadoPct,
        estado,
      };
    });
  });

  /** Sistemas con algún registro cargado (no cuentan los que están vacíos). */
  sistemasConRegistro = computed(() => this.sistemas().filter(s => s.ultimoKm != null).length);

  /** Services vencidos o a menos de 1.000 km, para el punto del sidebar. */
  alertas = computed(() => this.sistemas().filter(s => s.estado === 'vencido' || s.estado === 'proximo').length);
}
