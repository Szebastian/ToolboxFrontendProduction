import { normalizarTexto } from '../../domain/models/repuesto';

/** Una variante observable de un síntoma. `consulta` es una búsqueda real
 *  contra el catálogo: nunca inventa un repuesto ni un código. */
export interface VarianteSintoma {
  clave: string;
  contexto: string;
  etiqueta: string;
  detalle: string;
  consulta: string;
  icono: string;
}

export interface GuiaSintoma {
  clave: string;
  claves: string[];
  /** `{auto}` se reemplaza por el modelo activo del garaje. */
  pregunta: string;
  nota: string;
  variantes: VarianteSintoma[];
}

/**
 * Triage por lo que el auto hace, no por el nombre del repuesto. Es una guía
 * de orientación: cada tarjeta dispara una búsqueda real y, si el catálogo no
 * tiene la pieza, la descripción viaja igual al mostrador.
 */
export const GUIA_SINTOMAS: GuiaSintoma[] = [
  {
    clave: 'arranque',
    claves: ['no arranca', 'no enciende', 'no prende', 'no da arranque', 'arranca mal'],
    pregunta: '¿Qué hace tu {auto} al dar llave?',
    nota: 'Tocá el síntoma que coincida. Buscamos sólo repuestos reales del catálogo; si no hay coincidencia, la consulta viaja al mostrador con esta descripción.',
    variantes: [
      {
        clave: 'no-gira',
        contexto: 'Al dar llave · Sonido',
        etiqueta: 'No gira o hace «clic»',
        detalle: 'Las luces del tablero bajan o el motor no llega a girar.',
        consulta: 'batería',
        icono: 'circuit',
      },
      {
        clave: 'gira-no-enciende',
        contexto: 'Al dar llave · Motor',
        etiqueta: 'Gira pero no enciende',
        detalle: 'El motor gira con fuerza pero no logra ponerse en marcha.',
        consulta: 'bujías',
        icono: 'bolt',
      },
      {
        clave: 'se-apago',
        contexto: 'Falla previa',
        etiqueta: 'Se apagó andando',
        detalle: 'Tironeó o se detuvo en marcha y no volvió a arrancar.',
        consulta: 'sensor cigüeñal',
        icono: 'engine',
      },
    ],
  },
  {
    clave: 'frenos',
    claves: ['chillido al frenar', 'ruido al frenar', 'vibra al frenar', 'vibración al frenar', 'frena mal'],
    pregunta: '¿Qué notás en los frenos de tu {auto}?',
    nota: 'Elegí lo que más se parezca. La búsqueda se hace sobre el catálogo real y el mostrador confirma la pieza final.',
    variantes: [
      {
        clave: 'chillido',
        contexto: 'Al frenar · Ruido',
        etiqueta: 'Chillido al frenar',
        detalle: 'Ruido agudo constante al pisar el freno.',
        consulta: 'pastillas de freno',
        icono: 'brake_disc',
      },
      {
        clave: 'vibracion',
        contexto: 'Al frenar · Vibración',
        etiqueta: 'Vibra al frenar',
        detalle: 'Vibración o pulso en el pedal, sobre todo a alta velocidad.',
        consulta: 'discos de freno',
        icono: 'brake_disc',
      },
      {
        clave: 'pedal-blando',
        contexto: 'Al frenar · Pedal',
        etiqueta: 'El pedal está blando',
        detalle: 'El pedal se hunde más de lo normal antes de frenar.',
        consulta: 'líquido de frenos',
        icono: 'oil',
      },
    ],
  },
  {
    clave: 'direccion',
    claves: ['ruido al doblar', 'volante duro', 'dirección dura', 'direccion dura'],
    pregunta: '¿Qué notás en la dirección de tu {auto}?',
    nota: 'Si el ruido aparece sólo al girar, elegí la opción que más se parezca. No es un diagnóstico: es una forma de acotar la consulta.',
    variantes: [
      {
        clave: 'ruido-doblar',
        contexto: 'Al girar · Ruido',
        etiqueta: 'Ruido al doblar',
        detalle: 'Chasquido o golpeteo al girar el volante.',
        consulta: 'homocinética',
        icono: 'steering',
      },
      {
        clave: 'volante-duro',
        contexto: 'Al girar · Esfuerzo',
        etiqueta: 'Volante duro',
        detalle: 'Cuesta girar, sobre todo en maniobras lentas.',
        consulta: 'bomba de dirección',
        icono: 'steering',
      },
      {
        clave: 'vibracion-volante',
        contexto: 'Andando · Vibración',
        etiqueta: 'Vibración en el volante',
        detalle: 'Vibra a velocidad constante, sin frenar.',
        consulta: 'rótula',
        icono: 'wheel',
      },
    ],
  },
  {
    clave: 'suspension',
    claves: ['golpes en pozos', 'golpes suspensión', 'golpes suspension', 'rebote', 'rebota'],
    pregunta: '¿Cómo se siente la suspensión de tu {auto}?',
    nota: 'Los golpes y el rebote orientan la búsqueda, pero la compatibilidad final la confirma el mostrador.',
    variantes: [
      {
        clave: 'golpes',
        contexto: 'En pozos · Golpe',
        etiqueta: 'Golpes en pozos',
        detalle: 'Se siente un golpe seco al pasar lomas o baches.',
        consulta: 'amortiguadores',
        icono: 'suspension',
      },
      {
        clave: 'rebote',
        contexto: 'Después del bache',
        etiqueta: 'Rebota mucho',
        detalle: 'El auto sigue oscilando después de un bache.',
        consulta: 'amortiguadores',
        icono: 'suspension',
      },
      {
        clave: 'ruido-girar',
        contexto: 'En curvas · Ruido',
        etiqueta: 'Ruido al girar',
        detalle: 'Clic o crujido en curvas, especialmente en frío.',
        consulta: 'rótula',
        icono: 'wheel',
      },
    ],
  },
  {
    clave: 'recalentamiento',
    claves: ['se recalienta', 'recalienta', 'sube la temperatura', 'calentamiento'],
    pregunta: '¿Qué notás cuando se calienta tu {auto}?',
    nota: 'No manejes con el motor caliente. Acotá lo que ves y pedí cotización con esa descripción.',
    variantes: [
      {
        clave: 'pierde-liquido',
        contexto: 'Bajo el motor',
        etiqueta: 'Pierde líquido',
        detalle: 'Manchas o pérdida visible debajo del motor.',
        consulta: 'radiador',
        icono: 'oil',
      },
      {
        clave: 'sube-temperatura',
        contexto: 'En marcha · Aguja',
        etiqueta: 'Sube la temperatura',
        detalle: 'La aguja sube en subidas o con el aire acondicionado.',
        consulta: 'termostato',
        icono: 'engine',
      },
      {
        clave: 'ventilador',
        contexto: 'En tránsito lento',
        etiqueta: 'El ventilador no enciende',
        detalle: 'La temperatura sube cuando el auto está detenido.',
        consulta: 'electroventilador',
        icono: 'circuit',
      },
    ],
  },
  {
    clave: 'potencia',
    claves: ['pérdida de potencia', 'perdida de potencia', 'tironea', 'no acelera'],
    pregunta: '¿Cómo falla la potencia de tu {auto}?',
    nota: 'Los tirones y el humo orientan la búsqueda. La causa exacta la confirma un mecánico.',
    variantes: [
      {
        clave: 'tironea',
        contexto: 'Al acelerar · Tirón',
        etiqueta: 'Tironea',
        detalle: 'Tirones o fallas al acelerar.',
        consulta: 'inyectores',
        icono: 'fuel',
      },
      {
        clave: 'humo-negro',
        contexto: 'Por el escape',
        etiqueta: 'Humo negro',
        detalle: 'Humo oscuro por el escape al acelerar.',
        consulta: 'filtro de combustible',
        icono: 'exhaust',
      },
      {
        clave: 'no-acelera',
        contexto: 'En marcha · Motor',
        etiqueta: 'No acelera',
        detalle: 'El motor no sube de vueltas con normalidad.',
        consulta: 'turbo',
        icono: 'engine',
      },
    ],
  },
];

/** Devuelve la guía sólo cuando la consulta es claramente un síntoma. */
export function guiaParaSintoma(consulta: string): GuiaSintoma | null {
  const q = normalizarTexto(consulta);
  if (!q) return null;
  return GUIA_SINTOMAS.find(g =>
    g.claves.some(clave => q.includes(normalizarTexto(clave))),
  ) ?? null;
}

/** Heurística local de respaldo: si el motor de reglas no marca la consulta
 *  como problema, igual evitamos mostrar repuestos de relleno cuando la frase
 *  describe una falla observable. No diagnostica: sólo decide qué pantalla
 *  mostrar. */
const PATRON_SINTOMA = /\b(no arranca|no enciende|no prende|se apaga|se apago|se paro|tironea|tironeo|pierde|ruidos?|chillidos?|vibra|vibracion|golpes|golpea|humo|calienta|recalienta|recalentamiento|no frena|frena mal|no acelera|volante duro)\b/;

export function pareceSintoma(consulta: string): boolean {
  const q = normalizarTexto(consulta);
  return !!q && PATRON_SINTOMA.test(q);
}
