import { computed, Injectable, signal } from '@angular/core';
import {
  MAPA_SONIDOS,
  SONIDOS_TRANSVERSALES,
  sonidosDeRol,
  type DefinicionSonido,
  type SonidoEvento,
  type SonidoRol,
} from './sonidos.config';

/**
 * Reproduce el catálogo de `sonidos.config.ts`.
 *
 * Reglas de producto:
 *   1. Nada suena antes de que la persona interactúe con la página.
 *   2. Hay un silencio global (encabezado) y un silencio por aviso: callar el
 *      aviso actual no apaga el resto ni borra la notificación visual.
 *   3. Los avisos repetitivos (mostrador, calle) insisten cada N segundos
 *      hasta que alguien los atiende o los silencia.
 *   4. La precarga se hace por rol: transversales + el rol activo.
 *   5. Un fallo de audio nunca rompe la acción del usuario.
 */

export interface AlertaSonora {
  evento: SonidoEvento;
  etiqueta: string;
  descripcion: string;
  repetir: boolean;
  /** El aviso ya insiste en silencio: queda la notificación visual. */
  silenciada: boolean;
  /** Cantidad de veces que sonó desde que empezó. */
  reproducciones: number;
}

const CLAVE_SILENCIO = 'hoy.sonido.silenciado';
const CLAVE_VOLUMEN = 'hoy.sonido.volumen';
const ANTI_REBOTE_MS = 60;

@Injectable({ providedIn: 'root' })
export class SonidoService {
  /** true = no se emite ningún sonido. */
  readonly silenciado = signal(this.leerSilencio());
  /** Volumen maestro 0..1. */
  readonly volumen = signal(this.leerVolumen());
  /** Aviso repetitivo en curso (para el banner con "Silenciar aviso"). */
  readonly alertaActiva = signal<AlertaSonora | null>(null);
  /** Aviso puntual reciente (se muestra unos segundos). */
  readonly notificacionReciente = signal<AlertaSonora | null>(null);
  /** ¿El aviso actual ya está callado pero sigue visible? */
  readonly alertaSilenciada = computed(() => this.alertaActiva()?.silenciada === true);

  private ctx: AudioContext | null = null;
  private readonly buffers = new Map<SonidoEvento, Promise<AudioBuffer | null>>();
  private readonly ultimo = new Map<SonidoEvento, number>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private notifTimer: ReturnType<typeof setTimeout> | null = null;
  private escuchando = false;
  private precargados = new Set<SonidoRol>();

  constructor() {
    if (typeof window === 'undefined') return;
    this.escucharPrimerGesto();
  }

  // ── Reproducción puntual ────────────────────────────────────────────────

  /** Un sonido, una vez. Respeta el silencio global y evita ametralladoras. */
  reproducir(evento: SonidoEvento): void {
    this.sonar(evento);

    const def = MAPA_SONIDOS[evento];
    if (!def) return;

    // Si hay una alerta activa (repetitiva), no la pisamos con el aviso visual puntual.
    if (this.alertaActiva()) return;

    if (this.notifTimer) clearTimeout(this.notifTimer);
    this.notificacionReciente.set({
      evento,
      etiqueta: def.etiqueta,
      descripcion: def.descripcion,
      repetir: false,
      silenciada: false,
      reproducciones: 1,
    });

    this.notifTimer = setTimeout(() => {
      this.notificacionReciente.set(null);
      this.notifTimer = null;
    }, 4500);
  }

  // ── Avisos repetitivos ──────────────────────────────────────────────────

  /**
   * Arranca un aviso que insiste hasta que se atienda o se silencie.
   * El banner visual aparece aunque el sonido esté apagado.
   */
  iniciarAlerta(evento: SonidoEvento): void {
    const def = MAPA_SONIDOS[evento];
    if (!def) return;
    if (this.alertaActiva()?.evento === evento && !this.alertaActiva()?.silenciada) return;

    if (this.notifTimer) {
      clearTimeout(this.notifTimer);
      this.notifTimer = null;
      this.notificacionReciente.set(null);
    }

    this.detenerAlerta();
    this.alertaActiva.set({
      evento,
      etiqueta: def.etiqueta,
      descripcion: def.descripcion,
      repetir: def.repetir,
      silenciada: false,
      reproducciones: 0,
    });

    this.sonar(evento);
    this.contarReproduccion();

    if (def.repetir && def.intervaloMs > 0) this.programarRepeticion(def);
  }

  /** Corta la repetición del aviso actual sin tocar el silencio global. */
  silenciarAlertaActual(): void {
    const actual = this.alertaActiva();
    if (!actual) return;
    this.limpiarTimer();
    this.alertaActiva.set({ ...actual, silenciada: true });
  }

  /** Cierra el aviso (cuando ya se atendió). */
  detenerAlerta(evento?: SonidoEvento): void {
    const actual = this.alertaActiva();
    if (!actual) return;
    if (evento && actual.evento !== evento) return;
    this.limpiarTimer();
    this.alertaActiva.set(null);
  }

  /** Limpia la notificación visual puntual. */
  limpiarNotificacionReciente(): void {
    if (this.notifTimer) {
      clearTimeout(this.notifTimer);
      this.notifTimer = null;
    }
    this.notificacionReciente.set(null);
  }

  // ── Preferencias ────────────────────────────────────────────────────────

  alternarSilencio(): void {
    const nuevo = !this.silenciado();
    this.silenciado.set(nuevo);
    this.guardar(CLAVE_SILENCIO, nuevo ? '1' : '0');
    if (nuevo) {
      this.limpiarTimer();
      const actual = this.alertaActiva();
      if (actual) this.alertaActiva.set({ ...actual, silenciada: true });
    } else {
      this.reproducir('action-success');
    }
  }

  setVolumen(valor: number): void {
    const v = Math.max(0, Math.min(1, Number.isFinite(valor) ? valor : 0.8));
    this.volumen.set(v);
    this.guardar(CLAVE_VOLUMEN, String(v));
  }

  // ── Precarga por rol ────────────────────────────────────────────────────

  /** Carga transversales + sonidos del rol indicado (una vez por rol). */
  precargarRol(rol: SonidoRol): void {
    if (this.precargados.has(rol)) return;
    this.precargados.add(rol);
    for (const def of sonidosDeRol(rol)) void this.buffer(def.evento);
  }

  /** Carga todo el catálogo (útil en paneles donde se puede recibir de todo). */
  precargarTodo(): void {
    for (const evento of Object.keys(MAPA_SONIDOS) as SonidoEvento[]) void this.buffer(evento);
  }

  /** Habilita el audio dentro del gesto del usuario. */
  desbloquear(): void {
    const ctx = this.contexto();
    if (!ctx) return;
    const iniciarSilencio = () => {
      try {
        const silencio = ctx.createBuffer(1, 1, ctx.sampleRate);
        const fuente = ctx.createBufferSource();
        fuente.buffer = silencio;
        fuente.connect(ctx.destination);
        fuente.start(0);
      } catch {
        // Contexto limitado: se ignora.
      }
    };
    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => iniciarSilencio()).catch(() => undefined);
    } else {
      iniciarSilencio();
    }
    // Los transversales son los que más se usan: quedan listos sin latencia.
    this.precargarRol('shared');
  }

  // ── Internos ────────────────────────────────────────────────────────────

  private sonar(evento: SonidoEvento): void {
    if (this.silenciado() || this.volumen() <= 0.02) return;
    const def = MAPA_SONIDOS[evento];
    if (!def) return;

    const ahora = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (ahora - (this.ultimo.get(evento) ?? 0) < ANTI_REBOTE_MS) return;
    this.ultimo.set(evento, ahora);

    const gain = Math.max(0, Math.min(1, def.volumen * this.volumen()));
    const ctx = this.contexto();
    if (!ctx || ctx.state !== 'running') {
      if (ctx?.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
      this.reproducirHtmlAudio(def.archivo, gain);
      return;
    }

    void this.buffer(evento).then(buffer => {
      if (this.silenciado()) return;
      if (!buffer) {
        this.reproducirHtmlAudio(def.archivo, gain);
        return;
      }
      try {
        const fuente = ctx.createBufferSource();
        fuente.buffer = buffer;
        const ganancia = ctx.createGain();
        ganancia.gain.value = gain;
        fuente.connect(ganancia).connect(ctx.destination);
        fuente.start();
      } catch {
        this.reproducirHtmlAudio(def.archivo, gain);
      }
    });
  }

  private reproducirHtmlAudio(archivo: string, gain: number): void {
    if (typeof Audio === 'undefined' || this.silenciado()) return;
    try {
      const audio = new Audio(archivo);
      audio.volume = gain;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => undefined);
      }
    } catch {
      // Autoplay bloqueado antes del primer gesto o entorno sin Audio: se ignora sin ensuciar consola.
    }
  }

  private programarRepeticion(def: DefinicionSonido): void {
    this.limpiarTimer();
    this.timer = setTimeout(() => {
      const actual = this.alertaActiva();
      if (!actual || actual.evento !== def.evento || actual.silenciada) return;
      if (def.limiteRepeticiones > 0 && actual.reproducciones >= def.limiteRepeticiones) {
        this.detenerAlerta(def.evento);
        return;
      }
      this.sonar(def.evento);
      this.contarReproduccion();
      this.programarRepeticion(def);
    }, def.intervaloMs);
  }

  private contarReproduccion(): void {
    const actual = this.alertaActiva();
    if (!actual) return;
    this.alertaActiva.set({ ...actual, reproducciones: actual.reproducciones + 1 });
  }

  private limpiarTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private contexto(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  private buffer(evento: SonidoEvento): Promise<AudioBuffer | null> {
    const enCache = this.buffers.get(evento);
    if (enCache) return enCache;

    const def = MAPA_SONIDOS[evento];
    const ctx = this.contexto();
    
    // Si no hay contexto (ej. antes de interacción), no cacheamos el fallo
    // para permitir reintentar cuando el contexto esté listo.
    if (!def || !ctx) return Promise.resolve(null);

    const carga = fetch(def.archivo)
      .then(r => {
        if (!r.ok) throw new Error(`Fallo al cargar sonido: ${r.status}`);
        return r.arrayBuffer();
      })
      .then(datos => {
        // Compatibilidad con la API antigua de decodeAudioData (callbacks) 
        // y la moderna (Promesa).
        return new Promise<AudioBuffer>((resolve, reject) => {
          const res = ctx.decodeAudioData(datos, resolve, reject);
          if (res instanceof Promise) {
            res.then(resolve).catch(reject);
          }
        });
      })
      .catch(() => {
        // Si falló la carga, eliminamos del mapa para permitir reintento y usar fallback HTMLAudioElement
        this.buffers.delete(evento);
        return null;
      });

    this.buffers.set(evento, carga);
    return carga;
  }

  private escucharPrimerGesto(): void {
    if (this.escuchando) return;
    this.escuchando = true;
    const quitar = () => {
      window.removeEventListener('pointerdown', gesto);
      window.removeEventListener('click', gesto);
      window.removeEventListener('keydown', gesto);
      window.removeEventListener('touchstart', gesto);
    };
    const gesto = () => {
      this.desbloquear();
      const ctx = this.contexto();
      if (!ctx || ctx.state === 'running') {
        quitar();
      } else {
        void ctx.resume().then(() => {
          if (ctx.state === 'running') quitar();
        }).catch(() => undefined);
      }
    };
    window.addEventListener('pointerdown', gesto, { passive: true });
    window.addEventListener('click', gesto, { passive: true });
    window.addEventListener('keydown', gesto);
    window.addEventListener('touchstart', gesto, { passive: true });
  }

  private leerSilencio(): boolean {
    try {
      return localStorage.getItem(CLAVE_SILENCIO) === '1';
    } catch {
      return false;
    }
  }

  private leerVolumen(): number {
    try {
      const guardado = Number(localStorage.getItem(CLAVE_VOLUMEN));
      return Number.isFinite(guardado) && guardado > 0 ? Math.min(1, guardado) : 0.8;
    } catch {
      return 0.8;
    }
  }

  private guardar(clave: string, valor: string): void {
    try {
      localStorage.setItem(clave, valor);
    } catch {
      // Modo privado: la preferencia vive sólo en memoria.
    }
  }
}

export { MAPA_SONIDOS, SONIDOS_TRANSVERSALES, sonidosDeRol };
export type { DefinicionSonido, SonidoEvento, SonidoRol };
