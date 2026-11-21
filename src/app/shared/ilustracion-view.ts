import { normalizarTexto } from '../../domain/models/repuesto';

export type TipoIlustracion =
  | 'frenos'
  | 'filtros'
  | 'suspension'
  | 'encendido'
  | 'distribucion'
  | 'generico';

/** Clasifica el nombre real de la pieza para elegir un dibujo propio.
 *  No usa catálogos de terceros: sólo las palabras del nombre publicado. */
export function tipoIlustracion(nombre: string): TipoIlustracion {
  const texto = normalizarTexto(nombre);

  if (/freno|pastilla|balata|disco|pinza|caliper/.test(texto)) return 'frenos';
  if (/filtro|aceite|combustible|habitaculo/.test(texto)) return 'filtros';
  if (/amortigu|suspension|resorte|muelle|shock/.test(texto)) return 'suspension';
  if (/bujia|encendido|chispa|ignicion|vela/.test(texto)) return 'encendido';
  if (/distribucion|correa|banda|tensor|bomba de agua/.test(texto)) return 'distribucion';

  return 'generico';
}
