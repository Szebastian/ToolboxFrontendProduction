import type { RepuestoCandidato } from '../../domain/models/repuesto';
import { normalizarTexto } from '../../domain/models/repuesto';
import { tipoIlustracion } from './ilustracion-view';

export interface FiltrosResultados {
  categorias: string[];
  proveedores: string[];
  min: number | null;
  max: number | null;
}

export type OrdenResultados = 'relevancia' | 'precio-asc' | 'precio-desc';

export const filtrosVacios: FiltrosResultados = {
  categorias: [],
  proveedores: [],
  min: null,
  max: null,
};

const ETIQUETAS: Record<ReturnType<typeof tipoIlustracion>, string> = {
  frenos: 'Frenos',
  filtros: 'Filtros',
  suspension: 'Suspensión',
  encendido: 'Encendido',
  distribucion: 'Distribución',
  generico: 'Otros',
};

/** Categoria orientativa derivada del nombre real publicado. */
export function categoriaDe(p: RepuestoCandidato): string {
  const texto = normalizarTexto(`${p.nombre} ${p.numeroOem ?? ''}`);
  if (/parrilla|parachoques|farol|farola|espejo|puerta|ventana/.test(texto)) return 'Carrocería';
  return ETIQUETAS[tipoIlustracion(p.nombre)];
}

export function proveedorDe(p: RepuestoCandidato): string {
  return p.marca || p.fuente || 'Fuente no informada';
}

/** Primer importe del texto real de precio (`$ 27.500 ARS`, `desde $ 16.500`). */
export function precioDe(p: RepuestoCandidato): number | null {
  const match = (p.precioRango || '').match(/[\d.]+/);
  if (!match) return null;
  const numero = Number(match[0].replace(/\./g, ''));
  return Number.isFinite(numero) ? numero : null;
}

export function conteos(
  resultados: RepuestoCandidato[],
  campo: 'categoria' | 'proveedor',
): { etiqueta: string; total: number }[] {
  const clave = campo === 'categoria' ? categoriaDe : proveedorDe;
  const mapa = new Map<string, number>();
  for (const p of resultados) {
    const etiqueta = clave(p);
    mapa.set(etiqueta, (mapa.get(etiqueta) ?? 0) + 1);
  }
  return [...mapa.entries()]
    .map(([etiqueta, total]) => ({ etiqueta, total }))
    .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es'));
}

export function filtrarYOrdenar(
  resultados: RepuestoCandidato[],
  filtros: FiltrosResultados,
  orden: OrdenResultados,
): RepuestoCandidato[] {
  const filtrados = resultados.filter(p => {
    if (filtros.categorias.length && !filtros.categorias.includes(categoriaDe(p))) return false;
    if (filtros.proveedores.length && !filtros.proveedores.includes(proveedorDe(p))) return false;

    const precio = precioDe(p);
    if (filtros.min != null && (precio == null || precio < filtros.min)) return false;
    if (filtros.max != null && (precio == null || precio > filtros.max)) return false;

    return true;
  });

  if (orden === 'relevancia') return filtrados;

  return [...filtrados].sort((a, b) => {
    const pa = precioDe(a);
    const pb = precioDe(b);
    if (pa == null) return 1;
    if (pb == null) return -1;
    return orden === 'precio-asc' ? pa - pb : pb - pa;
  });
}
