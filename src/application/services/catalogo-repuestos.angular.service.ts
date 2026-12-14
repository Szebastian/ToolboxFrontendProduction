import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { RepuestoCandidato } from '../../domain/models/repuesto.js';
import { normalizarTexto } from '../../domain/models/repuesto.js';
import {
  AnalisisBusqueda, BusquedaHibridaRespuesta, ConfianzaBusqueda, DemoApiService,
  ParteCatalogoBackend, ResultadoBusqueda,
} from './demo-api.service.js';

// Modelos conocidos para saber si una pieza menciona OTRO auto
const MARCAS: Array<[string, string]> = [
  ['vw', 'volkswagen'], ['volkswagen', 'volkswagen'], ['toyota', 'toyota'], ['ford', 'ford'],
  ['chevrolet', 'chevrolet'], ['fiat', 'fiat'], ['renault', 'renault'], ['peugeot', 'peugeot'],
];
const MODELOS = ['passat', 'vento', 'gol', 'saveiro', 'polo', 'golf', 'bora', 'amarok', 'hilux', 'sw4', 'corolla', 'ranger', 'ecosport', 'corsa', 'agile', 'onix', 'crono', 'palio', 'argo', 'sandero', '208'];

@Injectable({ providedIn: 'root' })
export class CatalogoRepuestosService {
  private readonly api = inject(DemoApiService);
  resultados = signal<RepuestoCandidato[]>([]);
  cargando = signal(false);
  /** True cuando se sumó el catálogo real completo del auto activo. */
  catalogoAmpliado = signal(false);
  /** Salida del motor de reglas (null si el endpoint no está disponible). */
  analisis = signal<AnalisisBusqueda | null>(null);
  confianza = signal<ConfianzaBusqueda | null>(null);

  async buscar(
    consulta: string,
    vehiculo?: { marca?: string; modelo?: string; anio?: number; motorCodigo?: string },
    ctx: { vin?: string; engineNumber?: string; userType?: 'buyer' | 'mechanic' } = {},
  ): Promise<void> {
    const q = consulta.trim();
    if (!q) {
      this.resultados.set([]);
      this.analisis.set(null);
      this.confianza.set(null);
      this.catalogoAmpliado.set(false);
      return;
    }
    this.cargando.set(true);
    try {
      // Solo fuentes reales: catálogo acumulado (backend → Supabase) y
      // publicaciones PROPIAS del vendedor en ML (con stock). Sin referencias OEM.
      // El motor de reglas envuelve al buscador actual; si no responde, seguimos
      // con el buscador clásico. Nunca se muestran resultados inventados.
      const [delBackend, inteligente] = await Promise.all([
        firstValueFrom(this.api.catalogo(q)).catch(() => [] as ParteCatalogoBackend[]),
        firstValueFrom(this.api.buscarInteligente(q, {
          limit: 20,
          vin: ctx.vin,
          engineNumber: ctx.engineNumber,
          brand: vehiculo?.marca,
          model: vehiculo?.modelo,
          userType: ctx.userType ?? 'buyer',
        })).catch(() => null),
      ]);
      this.analisis.set(inteligente?.analysis ?? null);
      this.confianza.set(inteligente?.confidence ?? null);

      let hibrido: BusquedaHibridaRespuesta | null = inteligente;
      if (!hibrido) {
        hibrido = await firstValueFrom(this.api.buscarHibrido(q, {
          limit: 20,
          vin: ctx.vin,
          engineNumber: ctx.engineNumber,
        })).catch(() => null);
      }

      const mapeados: RepuestoCandidato[] = delBackend.map(p => ({
        id: 'tb-' + p.id,
        nombre: titular(p.part_name),
        descripcionTecnica: p.times_quoted === 1
          ? 'Cotizado 1 vez en la red Hoy Repuestos'
          : `Cotizado ${p.times_quoted} veces en la red Hoy Repuestos`,
        marca: 'Red Hoy Repuestos',
        numeroOem: p.part_number ?? undefined,
        compatibilidad: [],
        stockLocal: p.last_quoted_price != null,
        precioRango: p.last_quoted_price != null ? `desde $ ${p.last_quoted_price.toLocaleString('es-AR')}` : 'A cotizar',
        fuente: 'toolbox-backend',
        imagen: p.default_photo_url ?? undefined,
      }));

      // Publicaciones propias en ML y catálogos libres: todos son datos reales
      // devueltos por el backend (foto, precio, stock y link a la fuente).
      const externos = (hibrido?.results ?? [])
        .map((p, i) => this.mapearResultado(p, consulta, i))
        .filter((p): p is RepuestoCandidato => p !== null);

      // Compatibilidad con el auto registrado: una pieza que menciona otro
      // auto ("...vw gol", "...toyota") queda fuera del auto activo.
      const todos = [...mapeados, ...externos].filter(p => this.esCompatible(p, vehiculo));

      // Solo si la búsqueda NO encontró ninguna coincidencia mostramos el
      // catálogo real del auto activo. Si la palabra sí encontró resultados
      // (ej. "parrilla" → 4 parrillas), se respeta exactamente ese resultado.
      // Se consulta sin VIN para no perder publicaciones de nombre genérico y
      // después se filtra por compatibilidad con el auto activo.
      const modelo = (vehiculo?.modelo || '').trim();
      const qNorm = normalizarTexto(consulta);
      const mNorm = normalizarTexto(modelo);
      this.catalogoAmpliado.set(false);
      if (modelo && todos.length === 0 && !qNorm.includes(mNorm)) {
        const completo = await firstValueFrom(
          this.api.buscarHibrido(modelo, { limit: 50 }),
        ).catch(() => null);
        const vistos = new Set(
          todos.map(p => (p.permalink || p.numeroOem || p.nombre).toLowerCase()),
        );
        (completo?.results ?? []).forEach((p, i) => {
          if (!p.image_url) return; // el buscador solo muestra fichas con foto real
          const candidato = this.mapearResultado(p, modelo, i);
          if (!candidato) return;
          const clave = (p.permalink || p.oem || p.title || '').toLowerCase();
          if (!clave || vistos.has(clave)) return;
          if (!this.esCompatible(candidato, vehiculo)) return;
          vistos.add(clave);
          todos.push(candidato);
          this.catalogoAmpliado.set(true);
        });
      }
      this.resultados.set(todos);
    } finally {
      this.cargando.set(false);
    }
  }

  private mapearResultado(p: ResultadoBusqueda, consulta: string, i: number): RepuestoCandidato | null {
    const precio = p.price != null
      ? `$ ${p.price.toLocaleString('es-AR')}${p.source === 'mercado_libre' ? '' : ' ' + (p.currency ?? '')}`.trim()
      : 'A cotizar';
    const base = {
      nombre: titular(p.title || consulta),
      numeroOem: p.oem ?? undefined,
      compatibilidad: [] as string[],
      stockLocal: true,
      stockDisponible: p.stock ?? undefined,
      precioRango: precio,
      imagen: p.image_url ?? undefined,
      permalink: p.permalink ?? undefined,
    };
    switch (p.source) {
      case 'mercado_libre':
        return { ...base, id: 'ml-' + (p.permalink ?? i),
          descripcionTecnica: p.stock != null
            ? `${p.stock} unidad(es) disponibles en tu publicación de Mercado Libre`
            : 'Tu publicación de Mercado Libre',
          marca: 'Mercado Libre', fuente: 'mercado_libre' };
      case 'tiendanube':
        return { ...base, id: 'tn-' + (p.permalink ?? i),
          descripcionTecnica: p.stock != null
            ? `${p.stock} unidad(es) disponibles en la tienda`
            : 'Disponibilidad informada por la tienda',
          marca: 'Tiendanube', fuente: 'tiendanube' };
      case 'woocommerce':
        return { ...base, id: 'wc-' + (p.permalink ?? i),
          descripcionTecnica: p.stock != null
            ? `${p.stock} unidad(es) disponibles en la tienda`
            : 'Disponibilidad informada por la tienda',
          marca: 'Tienda', fuente: 'woocommerce' };
      default:
        return null; // vendor_catalog ya se mapea desde /catalog
    }
  }

  /** Filtro de compatibilidad compartido con la grilla de piezas frecuentes. */
  esCompatible(p: RepuestoCandidato, veh?: { marca?: string; modelo?: string; anio?: number }): boolean {
    if (!veh) return true;
    // 1) Ficha explícita de compatibilidad (catálogo de referencia OEM)
    if (p.compatibilidad.length) {
      const marcaActiva = normalizarTexto(veh.marca ?? '');
      const modelosActivos = normalizarTexto(veh.modelo ?? '').split(/\s+/);
      return p.compatibilidad.some(c => {
        const ficha = normalizarTexto(c);
        return (marcaActiva.length > 2 && ficha.includes(marcaActiva)) || modelosActivos.some(m => m.length > 2 && ficha.includes(m));
      });
    }
    // 2) Sin ficha: heurística sobre el nombre (catálogo acumulado del backend)
    const tokens = normalizarTexto(p.nombre + ' ' + p.descripcionTecnica).split(/\s+/);
    const marcaActiva = normalizarTexto(veh.marca ?? '');
    const modelosActivos = normalizarTexto(veh.modelo ?? '').split(/\s+/);
    const marcaParte = MARCAS.find(([clave]) => tokens.includes(clave))?.[1];
    const modelosParte = tokens.filter(t => MODELOS.includes(t));
    if (modelosParte.length && modelosActivos.some(m => m.length > 2)) {
      // Menciona un modelo y sabemos cuál es el auto activo: solo ese modelo.
      // Si el VIN no reveló modelo, no descartamos por ese criterio.
      return modelosParte.some(m => modelosActivos.includes(m));
    }
    if (marcaParte) return marcaParte === marcaActiva;
    return true; // pieza genérica: sirve para cualquier auto
  }
}

function titular(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
