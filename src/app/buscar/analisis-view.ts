import type { AnalisisBusqueda } from '../../application/services/demo-api.service';

export interface ChipSugerencia {
  etiqueta: string;
  consulta: string;
  tipo: 'sinonimo' | 'categoria' | 'alternativa';
}

/** Convierte el análisis del backend en chips accionables, sin duplicados. */
export function chipsDeAnalisis(analisis: AnalisisBusqueda | null): ChipSugerencia[] {
  if (!analisis) return [];
  const chips: ChipSugerencia[] = [];
  const vistos = new Set<string>();
  const push = (chip: ChipSugerencia) => {
    const clave = chip.consulta.trim().toLowerCase();
    if (!clave || vistos.has(clave)) return;
    vistos.add(clave);
    chips.push(chip);
  };

  analisis.synonyms.slice(0, 2).forEach(s => push({
    etiqueta: s.canonical,
    consulta: s.canonical,
    tipo: 'sinonimo',
  }));
  analisis.categories.slice(0, 2).forEach(c => push({
    etiqueta: c.nombre,
    consulta: c.nombre,
    tipo: 'categoria',
  }));
  const original = analisis.original.trim().toLowerCase();
  analisis.alternativeQueries
    .filter(q => q.trim().toLowerCase() !== original)
    .slice(0, 4)
    .forEach(q => push({
      etiqueta: q,
      consulta: q,
      tipo: 'alternativa',
    }));
  return chips.slice(0, 6);
}

/** Pregunta corta, estilo typeform, para una descripción libre de problema. */
export function preguntaGuiada(analisis: AnalisisBusqueda | null): string | null {
  if (!analisis?.isProblemDescription) return null;
  const categoria = analisis.categories[0]?.nombre;
  return categoria
    ? `Por lo que describiste, ¿estás buscando repuestos de ${categoria.toLowerCase()}?`
    : '¿Podés nombrar la pieza o adjuntar una foto?';
}
