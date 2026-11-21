import { describe, expect, it } from 'vitest';
import type { AnalisisBusqueda } from '../../application/services/demo-api.service';
import { chipsDeAnalisis, preguntaGuiada } from './analisis-view';

const analisis: AnalisisBusqueda = {
  original: 'balatas',
  normalized: 'balatas',
  tokens: ['balatas'],
  synonyms: [{ term: 'balatas', canonical: 'pastillas de freno', category: 'frenos', reason: 'termino_equivalente' }],
  categories: [{ slug: 'frenos', nombre: 'Frenos', motivo: 'sinonimo_reconocido' }],
  oemCodes: [],
  quantity: null,
  positions: [],
  alternativeQueries: ['balatas', 'pastillas de freno', 'frenos'],
  isProblemDescription: false,
  notes: [],
};

describe('chipsDeAnalisis', () => {
  it('propone el término reconocido y quita duplicados', () => {
    const chips = chipsDeAnalisis(analisis);
    expect(chips.map(c => c.consulta)).toEqual(['pastillas de freno', 'Frenos']);
    expect(chips.some(c => c.consulta === 'balatas')).toBe(false);
  });

  it('devuelve nada cuando no hay análisis', () => {
    expect(chipsDeAnalisis(null)).toEqual([]);
  });
});

describe('preguntaGuiada', () => {
  it('solo aparece ante descripciones de problema', () => {
    expect(preguntaGuiada(analisis)).toBeNull();
    expect(preguntaGuiada({ ...analisis, isProblemDescription: true }))
      .toBe('Por lo que describiste, ¿estás buscando repuestos de frenos?');
  });
});
