import { Component, HostListener, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { filter, firstValueFrom, map, tap } from 'rxjs';
import { CatalogoRepuestosService } from '../../application/services/catalogo-repuestos.angular.service';
import { DemoApiService } from '../../application/services/demo-api.service';
import { SearchQueryService } from '../../application/services/search-query.service';
import type { RepuestoCandidato } from '../../domain/models/repuesto';
import { SonidoService } from '../core/sonido.service';

/** Mismo límite que valida el backend en POST /uploads/photo. */
const MAX_FOTO_BYTES = 8 * 1024 * 1024;

/** Pantalla limpia de la lista del comprador: piezas reales elegidas + foto
 *  de muestra del comprador, sin grilla, filtros ni catálogo alrededor. */
@Component({
  selector: 'app-mi-lista',
  standalone: true,
  imports: [RouterLink],
  template: `
    <main class="ml-root">
      <div class="ml-wrap">
        @if (yaEnviada()) {
          <section class="ml-success" aria-live="polite" aria-label="Lista enviada">
            <div class="ml-success-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5"></path>
              </svg>
            </div>
            <h1 class="ml-success-title">Lista enviada.</h1>
            <p class="ml-success-copy">
              Los mostradores de Trelew ya tienen tu pedido. Te avisamos apenas respondan.
            </p>
            @if (confirmacion()) { <p class="ml-success-id">{{ confirmacion() }}</p> }

            <div class="ml-card ml-seguimiento">
              <div class="ml-seg-head">
                <span class="ml-ping" aria-hidden="true"><span></span></span>
                <span>Esperando respuesta de mostradores</span>
                <span class="ml-seg-estado">En curso</span>
              </div>
              <div class="ml-seg-items">
                @for (p of enviadas(); track p.id; let i = $index) {
                  <div class="ml-seg-item" [style.animation-delay.ms]="i * 70">
                    <img [src]="p.imagen || '/img/rep-filtro.jpg'" [alt]="p.nombre"
                         (error)="onImgError($event)" loading="lazy" />
                    <div class="ml-seg-copy">
                      <p class="ml-seg-name">{{ p.nombre }} <span>×1</span></p>
                      <p class="ml-seg-code">{{ p.numeroOem || (esConsulta(p) ? 'Consulta libre' : 'Sin código de referencia') }}</p>
                    </div>
                    @if (fotoEnviada()) {
                      <span class="ml-seg-foto">Con foto</span>
                    } @else {
                      <span class="ml-seg-sinfoto">Sin foto</span>
                    }
                  </div>
                }
              </div>
              <div class="ml-seg-foot">
                <a routerLink="/" class="ml-seg-link">Volver al inicio</a>
                <a routerLink="/cliente" [queryParams]="{ vista: 'solicitudes' }"
                   class="ml-primary ml-seg-cta">Ir al Panel Cliente →</a>
              </div>
            </div>
          </section>
        } @else {
        <a routerLink="/repuestos-sugeridos"
           [queryParams]="consulta() ? { q: consulta() } : {}"
           class="ml-back">← Volver a los repuestos</a>

        <header class="ml-head">
          <p class="ml-kicker">PASO FINAL</p>
          <h1>Tu lista de repuestos</h1>
          <p>
            Revisá las piezas elegidas y sumá la foto del comprador para que los
            mostradores vean la pieza a reemplazar.
          </p>
        </header>

        @if (!piezas().length) {
          <section class="ml-card ml-empty">
            <p class="ml-empty-icon" aria-hidden="true">＋</p>
            <h2>Todavía no elegiste repuestos</h2>
            <p>Volvé a la búsqueda y sumá al menos una pieza real de la lista.</p>
            <a routerLink="/repuestos-sugeridos" class="ml-primary ml-inline">Buscar repuestos</a>
          </section>
        } @else {
          <section class="ml-card" aria-label="Piezas elegidas">
            <div class="ml-card-head">
              <h2>Piezas elegidas</h2>
              <span class="ml-badge">{{ piezas().length }}</span>
            </div>

            @for (p of piezas(); track p.id) {
              <div class="ml-item">
                <img [src]="p.imagen || '/img/rep-filtro.jpg'" [alt]="p.nombre"
                     (error)="onImgError($event)" loading="lazy" />
                <div class="ml-item-copy">
                  <p class="ml-code">{{ p.numeroOem || (esConsulta(p) ? 'Consulta libre' : 'Sin código de referencia') }}</p>
                  <p class="ml-name">{{ p.nombre }}</p>
                  <p class="ml-source">{{ esConsulta(p) ? 'Descripción para el mostrador' : p.fuente }}</p>
                </div>
                <button type="button" class="ml-quitar" (click)="quitar(p)"
                        [attr.aria-label]="'Quitar ' + p.nombre">Quitar</button>
              </div>
            }
          </section>

          <section class="ml-card ml-drop" [class.ml-drop-activo]="arrastrando()"
                   aria-label="Foto del comprador"
                   (dragover)="onDragOver($event)" (dragleave)="onDragLeave($event)" (drop)="onDrop($event)">
            <div class="ml-card-head">
              <h2>Foto del comprador</h2>
              <span class="ml-opcional">OPCIONAL</span>
            </div>
            <p class="ml-help">
              Una foto de la pieza vieja o del lugar donde va. La foto es orientativa:
              no confirma compatibilidad con tu vehículo.
            </p>

            <input id="foto-comprador" class="ml-file" type="file" accept="image/*"
                   [disabled]="subiendoFoto()" (change)="onFoto($event)" />

            @if (subiendoFoto()) {
              <div class="ml-subida" role="status" aria-live="polite">
                <div class="ml-subida-head">
                  <span class="ml-subida-icono" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
                      <rect x="3" y="4" width="18" height="16" rx="3"></rect>
                      <circle cx="8.5" cy="9.5" r="1.6"></circle>
                      <path stroke-linecap="round" stroke-linejoin="round" d="M4 17l4.5-4.5a2 2 0 012.8 0L16 17"></path>
                    </svg>
                  </span>
                  <span class="ml-subida-copy">
                    <span class="ml-subida-name">{{ nombreFoto() }}</span>
                    <span class="ml-subida-meta">
                      {{ tamanoFoto() }}@if (segundosFoto() > 0) { · {{ segundosFoto() }} s }
                    </span>
                  </span>
                  <span class="ml-subida-pct">{{ textoProgreso() }}</span>
                </div>
                <div class="ml-progress-bar" [class.indeterminada]="progresoFoto() === null"
                     role="progressbar" aria-valuemin="0" aria-valuemax="100"
                     [attr.aria-valuenow]="progresoFoto()"
                     [attr.aria-label]="'Subiendo foto' + (progresoFoto() === null ? '' : ': ' + progresoFoto() + '%')">
                  <span [style.width.%]="progresoFoto() ?? 40"></span>
                </div>
                @if (progresoFoto() === 100) {
                  <p class="ml-subida-nota">
                    <span class="ml-pulso" aria-hidden="true"></span>
                    El servidor está revisando la imagen antes de adjuntarla.
                  </p>
                }
              </div>
            } @else if (foto()) {
              <div class="ml-adjunto">
                <img [src]="foto()!" alt="Foto del comprador adjunta" />
                <div class="ml-adjunto-copy">
                  <p class="ml-adjunto-name">
                    <span class="ml-dot" aria-hidden="true"></span>
                    <span class="ml-adjunto-file">{{ nombreAdjunto() || 'Foto adjunta' }}</span>
                  </p>
                  <p class="ml-adjunto-meta">
                    {{ pesoAdjunto() ? pesoAdjunto() + ' · ' : '' }}Lista para enviar a los mostradores
                  </p>
                </div>
                <div class="ml-adjunto-acciones">
                  <label class="ml-mini" for="foto-comprador" [class.ml-mini-off]="subiendoFoto()">Cambiar</label>
                  <button type="button" class="ml-mini ml-mini-quitar" (click)="quitarFoto()">Quitar</button>
                </div>
              </div>
              <p class="ml-drop-hint ml-solo-raton">
                Podés soltar otra foto en esta tarjeta o pegarla con <kbd>Ctrl</kbd>+<kbd>V</kbd>.
              </p>
            } @else {
              <label class="ml-dropzone" for="foto-comprador">
                <span class="ml-dz-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4">
                    <rect x="3" y="4.5" width="18" height="15" rx="3"></rect>
                    <circle cx="8.6" cy="10" r="1.7"></circle>
                    <path stroke-linecap="round" stroke-linejoin="round" d="M4 17.2l4.6-4.6a2 2 0 012.8 0L16.8 18"></path>
                  </svg>
                  <span class="ml-dz-plus">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6">
                      <path stroke-linecap="round" d="M12 5.5v13M5.5 12h13"></path>
                    </svg>
                  </span>
                </span>
                <span class="ml-dz-title ml-solo-raton">
                  Arrastrá la foto acá o <span class="ml-dz-link">buscala en tu compu</span>
                </span>
                <span class="ml-dz-title ml-solo-tactil">Tocá para elegir una foto</span>
                <span class="ml-dz-sub">Ideal si se ve el código grabado o la pieza completa</span>
                <span class="ml-dz-formatos">JPG, PNG, WebP o HEIC · hasta 8 MB</span>
                <span class="ml-dz-paste ml-solo-raton"><kbd>Ctrl</kbd>+<kbd>V</kbd> también funciona</span>
              </label>
            }

            @if (arrastrando()) {
              <div class="ml-drop-overlay" aria-hidden="true">
                <span class="ml-drop-overlay-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5"></path>
                    <path stroke-linecap="round" stroke-linejoin="round" d="M4 15v2.5A2.5 2.5 0 006.5 20h11a2.5 2.5 0 002.5-2.5V15"></path>
                  </svg>
                </span>
                <span>{{ foto() ? 'Soltá para reemplazar la foto' : 'Soltá la foto para adjuntarla' }}</span>
              </div>
            }
          </section>

          <section class="ml-enviar">
            @if (error()) { <p class="ml-error" role="alert">{{ error() }}</p> }
            <button type="button" class="ml-primary" (click)="enviar()"
                    [disabled]="enviando() || yaEnviada()">
              {{ enviando() ? 'Enviando…' : 'Enviar solicitud a mostradores' }}
            </button>
            <p class="ml-fine">
              Los precios los cargan los mostradores. No mostramos valores estimados.
            </p>
          </section>
        }
        }
      </div>
    </main>
    <footer class="ml-footer">
      <span>Hoy Repuestos · Trelew &amp; Valle</span>
      <span>Chasis verificado · Mostradores locales</span>
    </footer>
  `,
  styles: [],
})
export class MiListaComponent {
  private readonly q = inject(SearchQueryService);
  private readonly api = inject(DemoApiService);
  private readonly catalogo = inject(CatalogoRepuestosService);
  private readonly sonido = inject(SonidoService);

  readonly piezas = this.q.piezasSeleccionadas;
  readonly foto = this.q.fotoCliente;
  readonly consulta = this.q.query;
  readonly confianza = this.catalogo.confianza;

  readonly subiendoFoto = signal(false);
  readonly progresoFoto = signal<number | null>(null);
  readonly nombreFoto = signal('');
  readonly tamanoFoto = signal('');
  readonly segundosFoto = signal(0);
  readonly nombreAdjunto = signal('');
  readonly pesoAdjunto = signal('');
  readonly arrastrando = signal(false);
  readonly enviando = signal(false);
  readonly yaEnviada = signal(false);
  readonly enviadas = signal<RepuestoCandidato[]>([]);
  readonly fotoEnviada = signal(false);
  readonly confirmacion = signal('');
  readonly error = signal('');

  quitar(p: RepuestoCandidato): void {
    this.q.alternarPieza(p);
    this.confirmacion.set('');
    this.yaEnviada.set(false);
  }

  quitarFoto(): void {
    this.q.fotoCliente.set(null);
    this.nombreAdjunto.set('');
    this.pesoAdjunto.set('');
  }

  /** Consulta libre sin código: se envía la descripción tal cual al mostrador. */
  esConsulta(p: RepuestoCandidato): boolean {
    return p.id.startsWith('libre-');
  }

  async onFoto(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) await this.subirArchivo(file);
  }

  /** Pegar con Ctrl+V en cualquier parte de la pantalla. */
  @HostListener('window:paste', ['$event'])
  onPaste(event: ClipboardEvent): void {
    if (this.yaEnviada() || this.subiendoFoto()) return;
    const activo = document.activeElement as HTMLElement | null;
    if (activo && (activo.tagName === 'INPUT' || activo.tagName === 'TEXTAREA' || activo.isContentEditable)) return;
    const data = event.clipboardData;
    if (!data) return;
    const archivo = [...data.items].find(i => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile()
      ?? [...data.files].find(f => f.type.startsWith('image/'))
      ?? null;
    if (!archivo) return;
    event.preventDefault();
    void this.subirArchivo(archivo, 'Imagen pegada');
  }

  /** Evita que soltar una imagen fuera de la tarjeta abra el archivo en el navegador. */
  @HostListener('window:dragover', ['$event'])
  evitarArrastreGlobal(event: DragEvent): void {
    if (event.dataTransfer && !this.esCampoDeTexto(event.target)) event.preventDefault();
  }

  @HostListener('window:drop', ['$event'])
  evitarSoltarGlobal(event: DragEvent): void {
    if (event.dataTransfer && !this.esCampoDeTexto(event.target)) event.preventDefault();
    this.arrastrando.set(false);
  }

  private esCampoDeTexto(target: EventTarget | null): boolean {
    return target instanceof HTMLElement
      && !!target.closest('input, textarea, [contenteditable="true"]');
  }

  onDragOver(event: DragEvent): void {
    if (!event.dataTransfer) return;
    // Siempre evitamos el comportamiento del navegador (abrir el archivo)
    // aunque la tarjeta esté bloqueada por una subida en curso.
    event.preventDefault();
    if (this.subiendoFoto() || this.yaEnviada()) return;
    event.dataTransfer.dropEffect = 'copy';
    this.arrastrando.set(true);
  }

  onDragLeave(event: DragEvent): void {
    const contenedor = event.currentTarget as HTMLElement;
    if (contenedor.contains(event.relatedTarget as Node | null)) return;
    this.arrastrando.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.arrastrando.set(false);
    if (this.subiendoFoto() || this.yaEnviada()) return;
    const archivo = [...(event.dataTransfer?.files ?? [])].find(f => f.type.startsWith('image/'));
    if (!archivo) {
      this.error.set('El archivo tiene que ser una imagen (JPG, PNG, WebP o GIF).');
      return;
    }
    void this.subirArchivo(archivo);
  }

  textoProgreso(): string {
    const p = this.progresoFoto();
    if (p === null) return 'Subiendo…';
    return p >= 100 ? 'Procesando…' : `${p}%`;
  }

  private async subirArchivo(file: File, nombreAlternativo?: string): Promise<void> {
    if (this.subiendoFoto()) return;
    if (!file.type.startsWith('image/')) {
      this.error.set('El archivo tiene que ser una imagen (JPG, PNG, WebP o GIF).');
      return;
    }
    if (file.size > MAX_FOTO_BYTES) {
      this.error.set('La imagen supera los 8 MB. Probá con una más liviana.');
      return;
    }
    this.subiendoFoto.set(true);
    this.error.set('');
    this.progresoFoto.set(null);
    this.nombreFoto.set(nombreAlternativo ?? (file.name || 'Imagen'));
    this.tamanoFoto.set(this.formatearPeso(file.size));
    this.segundosFoto.set(0);
    const inicio = Date.now();
    const reloj = setInterval(() => {
      this.segundosFoto.set(Math.floor((Date.now() - inicio) / 1000));
    }, 500);
    try {
      const url = await firstValueFrom(this.api.subirFotoConProgreso(file).pipe(
        tap(ev => { if (ev.tipo === 'progreso') this.progresoFoto.set(ev.porcentaje); }),
        filter(ev => ev.tipo === 'listo'),
        map(ev => ev.tipo === 'listo' ? ev.url : ''),
      ));
      if (!url) throw new Error('La subida no devolvió una URL.');
      this.nombreAdjunto.set(nombreAlternativo ?? (file.name || 'Foto adjunta'));
      this.pesoAdjunto.set(this.formatearPeso(file.size));
      this.q.fotoCliente.set(url);
      this.q.fotosCliente.update(lista => [...lista, url].slice(0, 4));
    } catch {
      this.error.set('No se pudo subir la foto. Revisá tu conexión y probá de nuevo.');
    } finally {
      clearInterval(reloj);
      this.subiendoFoto.set(false);
      this.progresoFoto.set(null);
      this.segundosFoto.set(0);
      this.nombreFoto.set('');
      this.tamanoFoto.set('');
    }
  }

  private formatearPeso(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  async enviar(): Promise<void> {
    const piezas = this.piezas();
    if (!piezas.length || this.enviando() || this.yaEnviada()) return;
    this.enviando.set(true);
    this.error.set('');
    try {
      const garage = await firstValueFrom(this.api.garaje(this.api.idComprador));
      const vehicleId = garage[0]?.id ?? '';
      if (!vehicleId) throw new Error('No hay un vehículo registrado para la solicitud.');

      let samplePhotoUrl = this.foto() ?? undefined;
      if (samplePhotoUrl?.startsWith('data:')) samplePhotoUrl = await this.subirDataUrl(samplePhotoUrl);

      const estado = this.confianza()?.state;
      const solicitud = await firstValueFrom(this.api.crearSolicitud({
        customerId: this.api.idComprador,
        vehicleId,
        urgencyLevel: 'STANDARD',
        items: piezas.map(p => ({
          partName: p.nombre,
          partNumber: p.numeroOem,
          description: [
            this.consulta() ? `Búsqueda: ${this.consulta()}` : '',
            `Fuente: ${p.fuente}`,
            estado ? `Coincidencia: ${estado}` : '',
          ].filter(Boolean).join(' · '),
          quantity: 1,
          samplePhotoUrl,
        })),
      }));

      if (!solicitud?.id) throw new Error('El backend no confirmó la solicitud.');
      this.enviadas.set([...piezas]);
      this.fotoEnviada.set(Boolean(samplePhotoUrl));
      this.yaEnviada.set(true);
      this.confirmacion.set(`Solicitud ${solicitud.id.slice(0, 8)}`);
      this.sonido.reproducir('send-message');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo enviar la solicitud. Intentá de nuevo.');
    } finally {
      this.enviando.set(false);
    }
  }

  onImgError(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (!img.src.endsWith('/img/rep-filtro.jpg')) img.src = '/img/rep-filtro.jpg';
  }

  private async subirDataUrl(dataUrl: string): Promise<string> {
    const blob = await (await fetch(dataUrl)).blob();
    const mime = blob.type || 'image/jpeg';
    const extension = mime.split('/')[1] ?? 'jpg';
    return firstValueFrom(this.api.subirFoto(new File([blob], `foto-cliente.${extension}`, { type: mime })));
  }
}
