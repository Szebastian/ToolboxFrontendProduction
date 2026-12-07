import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CatalogoRepuestosService } from '../../application/services/catalogo-repuestos.angular.service';
import { DemoApiService } from '../../application/services/demo-api.service';
import { SearchQueryService } from '../../application/services/search-query.service';
import type { RepuestoCandidato } from '../../domain/models/repuesto';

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

          <section class="ml-card" aria-label="Foto del comprador">
            <div class="ml-card-head">
              <h2>Foto del comprador</h2>
              <span class="ml-opcional">OPCIONAL</span>
            </div>
            <p class="ml-help">
              Una foto de la pieza vieja o del lugar donde va. La foto es orientativa:
              no confirma compatibilidad con tu vehículo.
            </p>

            <label class="ml-upload" for="foto-comprador">
              <span class="ml-cam" aria-hidden="true">📷</span>
              <span>{{ foto() ? 'Cambiar foto' : 'Cargar foto' }}</span>
            </label>
            <input id="foto-comprador" class="ml-file" type="file" accept="image/*"
                   (change)="onFoto($event)" />

            @if (subiendoFoto()) { <p class="ml-estado">Subiendo foto…</p> }

            @if (foto()) {
              <div class="ml-preview">
                <img [src]="foto()!" alt="Foto del comprador adjunta" />
                <div>
                  <p class="ml-preview-ok">Foto adjunta ✓</p>
                  <button type="button" class="ml-quitar" (click)="quitarFoto()">Quitar foto</button>
                </div>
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
      <span>Toolbox Patagonia · Trelew &amp; Valle</span>
      <span>Chasis verificado · Mostradores locales</span>
    </footer>
  `,
  styles: [],
})
export class MiListaComponent {
  private readonly q = inject(SearchQueryService);
  private readonly api = inject(DemoApiService);
  private readonly catalogo = inject(CatalogoRepuestosService);

  readonly piezas = this.q.piezasSeleccionadas;
  readonly foto = this.q.fotoCliente;
  readonly consulta = this.q.query;
  readonly confianza = this.catalogo.confianza;

  readonly subiendoFoto = signal(false);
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
  }

  /** Consulta libre sin código: se envía la descripción tal cual al mostrador. */
  esConsulta(p: RepuestoCandidato): boolean {
    return p.id.startsWith('libre-');
  }

  async onFoto(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.subiendoFoto.set(true);
    this.error.set('');
    try {
      const url = await firstValueFrom(this.api.subirFoto(file));
      this.q.fotoCliente.set(url);
      this.q.fotosCliente.update(lista => [...lista, url].slice(0, 4));
    } catch {
      this.error.set('No se pudo subir la foto. Podés seguir sin ella o intentar de nuevo.');
    } finally {
      this.subiendoFoto.set(false);
      input.value = '';
    }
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
