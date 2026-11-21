export interface OpcionArbol {
  etiqueta: string;
  detalle: string;
  rama?: string;
  query?: string;
}

export interface NivelArbol {
  titulo: string;
  nota: string;
  opciones: OpcionArbol[];
}

/** Árbol único de orientación por síntomas: lo usan el home y la identificación de la necesidad. */
export const ARBOL_NECESIDAD: Record<string, NivelArbol[]> = {
  inicio: [{
    titulo: 'Árbol de decisiones por sistema',
    nota: 'Si tenés un problema y no sabés el nombre del repuesto, elegí el área.',
    opciones: [
      { etiqueta: 'Motor', detalle: 'Pérdidas, correas, temperatura.', rama: 'motor' },
      { etiqueta: 'Frenos', detalle: 'Chillido, vibración, pastillas.', rama: 'frenos' },
      { etiqueta: 'Suspensión', detalle: 'Golpes en pozos, rebote.', rama: 'suspension' },
      { etiqueta: 'Dirección', detalle: 'Ruido al doblar, volante duro.', rama: 'direccion' },
      { etiqueta: 'Transmisión', detalle: 'Embrague, homocinética.', rama: 'transmision' },
      { etiqueta: 'Service / Otros', detalle: 'Batería, filtros, bujías.', rama: 'service' },
    ],
  }],
  motor: [{
    titulo: '¿Qué le pasa al motor?',
    nota: 'Si no encontrás coincidencia exacta, podés pedir cotización por descripción.',
    opciones: [
      { etiqueta: 'No arranca', detalle: 'Búsqueda por síntoma', query: 'no arranca' },
      { etiqueta: 'Pérdida de potencia', detalle: 'Búsqueda por síntoma', query: 'pérdida de potencia' },
      { etiqueta: 'Se recalienta', detalle: 'Búsqueda por síntoma', query: 'se recalienta' },
      { etiqueta: 'Kit de distribución', detalle: 'Búsqueda por repuesto', query: 'kit distribución' },
    ],
  }],
  frenos: [{
    titulo: '¿Qué notás en los frenos?',
    nota: 'El buscador interpreta la búsqueda con el catálogo y las reglas ya existentes.',
    opciones: [
      { etiqueta: 'Hace ruido al frenar', detalle: 'Búsqueda por síntoma', query: 'ruido al frenar' },
      { etiqueta: 'Vibración al frenar', detalle: 'Búsqueda por síntoma', query: 'vibración al frenar' },
      { etiqueta: 'Cambiar pastillas', detalle: 'Búsqueda por repuesto', query: 'pastillas de freno' },
      { etiqueta: 'Cambiar discos', detalle: 'Búsqueda por repuesto', query: 'discos de freno' },
    ],
  }],
  suspension: [{
    titulo: '¿Qué notás en la suspensión?',
    nota: 'Las coincidencias se filtran por el vehículo activo de tu garaje.',
    opciones: [
      { etiqueta: 'Golpes al pasar baches', detalle: 'Búsqueda por síntoma', query: 'golpes suspensión' },
      { etiqueta: 'Rebote al andar', detalle: 'Búsqueda por síntoma', query: 'rebote suspensión' },
      { etiqueta: 'Cambiar amortiguadores', detalle: 'Búsqueda por repuesto', query: 'amortiguadores' },
      { etiqueta: 'Ruidos al girar', detalle: 'Búsqueda por síntoma', query: 'ruido al girar' },
    ],
  }],
  direccion: [{
    titulo: '¿Qué notás en la dirección?',
    nota: 'La búsqueda usa el catálogo y las reglas del buscador inteligente.',
    opciones: [
      { etiqueta: 'Ruido al doblar', detalle: 'Búsqueda por síntoma', query: 'ruido al doblar' },
      { etiqueta: 'Volante duro', detalle: 'Búsqueda por síntoma', query: 'volante duro' },
      { etiqueta: 'Holgura en la dirección', detalle: 'Búsqueda por síntoma', query: 'holgura dirección' },
    ],
  }],
  transmision: [{
    titulo: '¿Qué notás en la transmisión?',
    nota: 'Si no hay coincidencia exacta, podés pedir cotización por descripción.',
    opciones: [
      { etiqueta: 'Embrague patina', detalle: 'Búsqueda por síntoma', query: 'embrague patina' },
      { etiqueta: 'Ruido al cambiar marchas', detalle: 'Búsqueda por síntoma', query: 'ruido al cambiar marchas' },
      { etiqueta: 'Homocinética', detalle: 'Búsqueda por repuesto', query: 'homocinética' },
    ],
  }],
  service: [{
    titulo: '¿Qué necesitás del service?',
    nota: 'Elegí el repuesto o describilo con tus palabras en el cuadro de texto.',
    opciones: [
      { etiqueta: 'Batería', detalle: 'Búsqueda por repuesto', query: 'batería' },
      { etiqueta: 'Filtros', detalle: 'Búsqueda por repuesto', query: 'filtro' },
      { etiqueta: 'Bujías', detalle: 'Búsqueda por repuesto', query: 'bujías' },
    ],
  }],
};
