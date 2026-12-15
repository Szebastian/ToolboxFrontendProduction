/**
 * Catálogo único de sonidos de la interfaz.
 *
 * Ningún componente escribe rutas de .mp3: todo pasa por `MAPA_SONIDOS`.
 * Cada entrada define su archivo, volumen base y política de repetición.
 *
 * Las fuentes y licencias de los archivos están documentadas en
 * `public/sounds/SOURCES.md`.
 */

export type SonidoRol = 'shared' | 'buyer' | 'seller' | 'workshop' | 'courier';

export type SonidoEvento =
  // Transversales
  | 'chat-message'
  | 'send-message'
  | 'action-success'
  | 'validation-error'
  // Comprador
  | 'quote-received'
  | 'payment-confirmed'
  | 'delivery-on-way'
  // Vendedor / mostrador
  | 'new-quote-request'
  | 'order-sold'
  // Taller
  | 'task-assigned'
  | 'part-arriving'
  // Repartidor
  | 'trip-assigned'
  | 'delivery-completed';

export interface DefinicionSonido {
  evento: SonidoEvento;
  rol: SonidoRol;
  /** Ruta pública del archivo. */
  archivo: string;
  /** Ganancia base 0..1. Los sonidos brillantes van más bajos. */
  volumen: number;
  /** Si insiste solo hasta que alguien lo atienda o lo silencie. */
  repetir: boolean;
  /** Cada cuánto vuelve a sonar mientras nadie lo atienda. */
  intervaloMs: number;
  /** Tope duro de repeticiones (0 = sin tope). */
  limiteRepeticiones: number;
  /** Título corto para el aviso visual. */
  etiqueta: string;
  /** Qué evento del producto representa. */
  descripcion: string;
}

export const MAPA_SONIDOS: Record<SonidoEvento, DefinicionSonido> = {
  // ── Transversales ──────────────────────────────────────────────────────
  'chat-message': {
    evento: 'chat-message',
    rol: 'shared',
    archivo: '/sounds/shared/chat-message.mp3',
    volumen: 0.55,
    repetir: false,
    intervaloMs: 0,
    limiteRepeticiones: 0,
    etiqueta: 'Mensaje nuevo',
    descripcion: 'Nuevo mensaje interno en el panel.',
  },
  'send-message': {
    evento: 'send-message',
    rol: 'shared',
    archivo: '/sounds/shared/send-message.mp3',
    volumen: 0.55,
    repetir: false,
    intervaloMs: 0,
    limiteRepeticiones: 0,
    etiqueta: 'Envío confirmado',
    descripcion: 'Se envió correctamente una solicitud, consulta o archivo.',
  },
  'action-success': {
    evento: 'action-success',
    rol: 'shared',
    archivo: '/sounds/shared/action-success.mp3',
    volumen: 0.50,
    repetir: false,
    intervaloMs: 0,
    limiteRepeticiones: 0,
    etiqueta: 'Guardado',
    descripcion: 'Guardar vehículo, actualizar km o permisos.',
  },
  'validation-error': {
    evento: 'validation-error',
    rol: 'shared',
    archivo: '/sounds/shared/validation-error.mp3',
    volumen: 0.42,
    repetir: false,
    intervaloMs: 0,
    limiteRepeticiones: 0,
    etiqueta: 'Revisá los datos',
    descripcion: 'Campo obligatorio faltante o error de acción.',
  },

  // ── Comprador ──────────────────────────────────────────────────────────
  'quote-received': {
    evento: 'quote-received',
    rol: 'buyer',
    archivo: '/sounds/buyer/quote-received.mp3',
    volumen: 0.50,
    repetir: false,
    intervaloMs: 0,
    limiteRepeticiones: 0,
    etiqueta: 'Cotización recibida',
    descripcion: 'Llega una cotización de un mostrador.',
  },
  'payment-confirmed': {
    evento: 'payment-confirmed',
    rol: 'buyer',
    archivo: '/sounds/buyer/payment-confirmed.mp3',
    volumen: 0.50,
    repetir: false,
    intervaloMs: 0,
    limiteRepeticiones: 0,
    etiqueta: 'Pago aprobado',
    descripcion: 'Pago aprobado y pedido confirmado.',
  },
  'delivery-on-way': {
    evento: 'delivery-on-way',
    rol: 'buyer',
    archivo: '/sounds/buyer/delivery-on-way.mp3',
    volumen: 0.45,
    repetir: false,
    intervaloMs: 0,
    limiteRepeticiones: 0,
    etiqueta: 'En camino',
    descripcion: 'El cadete salió con el repuesto.',
  },

  // ── Vendedor / mostrador ───────────────────────────────────────────────
  'new-quote-request': {
    evento: 'new-quote-request',
    rol: 'seller',
    archivo: '/sounds/seller/new-quote-request.mp3',
    volumen: 0.38,
    repetir: true,
    intervaloMs: 8_000,
    limiteRepeticiones: 12,
    etiqueta: 'Solicitud nueva',
    descripcion: 'Entra un pedido nuevo para cotizar en el mostrador.',
  },
  'order-sold': {
    evento: 'order-sold',
    rol: 'seller',
    archivo: '/sounds/seller/order-sold.mp3',
    volumen: 0.50,
    repetir: false,
    intervaloMs: 0,
    limiteRepeticiones: 0,
    etiqueta: 'Venta cerrada',
    descripcion: 'El cliente compró y hay que preparar el envío.',
  },

  // ── Taller ─────────────────────────────────────────────────────────────
  'task-assigned': {
    evento: 'task-assigned',
    rol: 'workshop',
    archivo: '/sounds/workshop/task-assigned.mp3',
    volumen: 0.48,
    repetir: false,
    intervaloMs: 0,
    limiteRepeticiones: 0,
    etiqueta: 'Tarea asignada',
    descripcion: 'El cliente delega la carga de repuestos al taller.',
  },
  'part-arriving': {
    evento: 'part-arriving',
    rol: 'workshop',
    archivo: '/sounds/workshop/part-arriving.mp3',
    volumen: 0.48,
    repetir: false,
    intervaloMs: 0,
    limiteRepeticiones: 0,
    etiqueta: 'Repuesto por llegar',
    descripcion: 'El repuesto está por llegar o ya está en puerta.',
  },

  // ── Repartidor ─────────────────────────────────────────────────────────
  'trip-assigned': {
    evento: 'trip-assigned',
    rol: 'courier',
    archivo: '/sounds/courier/trip-assigned.mp3',
    volumen: 0.34,
    repetir: true,
    intervaloMs: 15_000,
    limiteRepeticiones: 20,
    etiqueta: 'Viaje asignado',
    descripcion: 'Nuevo retiro o envío asignado en la calle.',
  },
  'delivery-completed': {
    evento: 'delivery-completed',
    rol: 'courier',
    archivo: '/sounds/courier/delivery-completed.mp3',
    volumen: 0.50,
    repetir: false,
    intervaloMs: 0,
    limiteRepeticiones: 0,
    etiqueta: 'Entrega cerrada',
    descripcion: 'Entrega confirmada y cerrada.',
  },
};

/** Sonidos de un rol, incluyendo siempre los transversales. */
export function sonidosDeRol(rol: SonidoRol): DefinicionSonido[] {
  return Object.values(MAPA_SONIDOS).filter(s => s.rol === 'shared' || s.rol === rol);
}

export const SONIDOS_TRANSVERSALES: SonidoEvento[] = ['chat-message', 'send-message', 'action-success', 'validation-error'];
