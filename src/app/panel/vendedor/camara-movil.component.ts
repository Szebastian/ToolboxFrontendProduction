import { Component, OnInit, OnDestroy, inject, signal, computed, effect, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { RemoteCameraService } from '../../../application/services/remote-camera.service';
import { DemoApiService, SolicitudBackend, VehiculoFichaBackend, CotizacionBackend } from '../../../application/services/demo-api.service';
import { SonidoService } from '../../core/sonido.service';

@Component({
  selector: 'app-camara-movil',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="min-h-screen antialiased selection:bg-amber-400 selection:text-black flex flex-col max-w-[390px] mx-auto overflow-x-hidden" style="background-color: var(--m3-surface-container-low);">
      
      <!-- CABECERA POST-QR: CONFIRMACIÓN DE VÍNCULO INMEDIATA -->
      <header class="px-4 pt-4 pb-3.5 border-b border-white/10 space-y-3 bg-surface-container-low/95 sticky top-0 z-20">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-xl bg-surface-container-highest p-1 border border-white/15 flex items-center justify-center shrink-0">
              <img src="/hoy-mark.png" alt="Hoy Repuestos" class="w-full h-full object-contain rounded-md">
            </div>
            <div class="min-w-0">
              <div class="text-sm font-extrabold text-white truncate leading-tight">Casa Fontana Repuestos</div>
              <div class="text-[11px] font-mono text-emerald-300 font-semibold truncate">
                {{ camera.mobileConnected() ? '✓ Vinculado por QR a PC Mostrador' : 'Esperando conexión...' }}
              </div>
            </div>
          </div>

          <span class="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[10px] font-mono font-bold flex items-center gap-1.5 shrink-0">
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-400" [class.animate-pulse]="camera.mobileConnected()"></span>
            En vivo
          </span>
        </div>
      </header>

      <main class="flex-1 px-4 py-4 space-y-5">
        
        <!-- TARJETA DESTACADA: PEDIDO ABIERTO EN LA PC AHORA -->
        @if (solicitudElegida()) {
          <section class="space-y-2">
            <div class="flex items-center justify-between px-1">
              <span class="text-[11px] font-mono uppercase tracking-wider text-amber-300 font-bold">Abierto en tu PC ahora</span>
              <span class="font-mono text-xs font-extrabold text-amber-300">#TB-{{ solicitudElegida()?.id?.slice(0,6)?.toUpperCase() }}</span>
            </div>

            <div class="trigger-card rounded-3xl p-4 border border-amber-400/40 space-y-4">
              <div class="flex items-start gap-3.5">
                <img [src]="solicitudElegida()?.items?.[0]?.sample_photo_url || 'https://core-normal.traeapi.us/api/ide/v1/text_to_image?prompt=placeholder+spare+part+photo&image_size=square'" 
                     alt="Muestra" class="w-14 h-14 rounded-2xl object-cover border border-white/15 shrink-0">
                <div class="min-w-0 flex-1">
                  <span class="inline-block px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-bold">
                    {{ solicitudElegida()?.urgency_level === 'high' ? 'Urgencia alta' : 'Prioridad normal' }} · {{ formatTime(solicitudElegida()?.created_at) }}
                  </span>
                  <h1 class="text-lg font-extrabold text-white leading-snug mt-1">{{ tituloSolicitud(solicitudElegida()!) }}</h1>
                  <div class="text-xs text-stone-300 mt-0.5">{{ detalleSolicitud(solicitudElegida()!) }}</div>
                  <div class="text-[11px] font-mono text-stone-400 mt-1">OEM {{ solicitudElegida()?.items?.[0]?.part_number || 'N/A' }}</div>
                </div>
              </div>

              <button type="button" (click)="openCameraOverlay(solicitudElegida()!)" 
                      class="w-full py-4 px-5 rounded-2xl bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-ink font-extrabold text-base flex items-center justify-center gap-2.5 cursor-pointer shadow-lg shadow-amber-500/15 transition">
                <svg class="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4"><path stroke-linecap="round" stroke-linejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"></path><path stroke-linecap="round" stroke-linejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
                <span class="status-pill">Abrir cámara directa</span>
              </button>
            </div>
          </section>
        } @else {
          <div class="bg-white/[0.03] border border-dashed border-white/10 rounded-3xl p-8 text-center space-y-3">
            <div class="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mx-auto">
              <div class="w-2 h-2 rounded-full bg-amber-400/50 animate-ping"></div>
            </div>
            <p class="text-stone-400 text-sm font-medium">Esperando pedido activo en PC...</p>
          </div>
        }

        <!-- RESTO DE LA COLA EN DEPÓSITO -->
        <section class="space-y-2.5">
          <div class="flex items-center justify-between px-1">
            <span class="text-[11px] font-mono uppercase tracking-wider text-stone-400 font-bold">Otros pendientes hoy</span>
            <span class="px-2 py-0.5 rounded-full bg-white/10 text-stone-200 font-mono text-[11px] font-bold">
              {{ otrosPendientes().length }}
            </span>
          </div>

          @for (item of otrosPendientes(); track item.id) {
            <button type="button" (click)="openCameraOverlay(item)" 
                    class="trigger-card w-full text-left rounded-2xl p-3.5 active:scale-[0.99] transition cursor-pointer flex items-center justify-between gap-3">
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2">
                  <span class="font-mono text-[11px] font-extrabold text-amber-300">#TB-{{ item.id.slice(0,6).toUpperCase() }}</span>
                  <span class="px-2 py-0.5 rounded-full bg-white/10 text-stone-300 text-[10px] font-bold">{{ formatTime(item.created_at) }}</span>
                </div>
                <div class="text-sm font-extrabold text-white mt-1 truncate">{{ tituloSolicitud(item) }}</div>
                <div class="text-xs text-stone-400 truncate">{{ detalleSolicitud(item) }}</div>
              </div>
              <span class="status-pill w-11 h-11 rounded-2xl bg-white/10 border border-white/15 text-amber-300 flex items-center justify-center shrink-0">
                <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"></path><path stroke-linecap="round" stroke-linejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
              </span>
            </button>
          }
        </section>
      </main>

      <!-- VISOR DE CÁMARA DIRECTA (VIDEO EN VIVO) -->
      @if (overlayVisible()) {
        <div class="fixed inset-0 z-50 bg-surface-dim flex flex-col justify-between max-w-[390px] mx-auto p-4">
          <div class="flex items-center justify-between gap-2">
            <div>
              <div class="text-[10px] font-mono uppercase tracking-wider text-emerald-300 font-bold">Visor en vivo · Realtime</div>
              <div class="text-sm font-extrabold text-white leading-tight mt-0.5">
                #TB-{{ solicitudParaFoto()?.id?.slice(0,6)?.toUpperCase() }} · {{ tituloSolicitud(solicitudParaFoto()!) }}
              </div>
            </div>
            <button type="button" (click)="closeCameraOverlay()" class="min-h-11 inline-flex items-center px-4 rounded-full bg-white/10 text-xs font-bold text-stone-200 cursor-pointer">Cerrar</button>
          </div>

          <div class="relative flex-1 my-4 rounded-3xl overflow-hidden border border-white/20 bg-black flex flex-col">
            <!-- Video en vivo -->
            <div class="relative flex-1 overflow-hidden flex items-center justify-center">
              <video #videoPlayer autoplay playsinline muted class="w-full h-full object-cover"></video>
              
              <!-- Retícula de encuadre -->
              <div class="absolute inset-8 border-2 border-amber-400/50 rounded-2xl pointer-events-none"></div>

              <!-- Sello de agua automático en el visor -->
              <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent p-4 flex items-center justify-between">
                <div>
                  <div class="text-[10px] font-mono uppercase text-stone-400">Sello automático activo</div>
                  <div class="font-mono text-xs font-extrabold text-amber-300 mt-0.5">
                    {{ timestamp() }} · #TB-{{ solicitudParaFoto()?.id?.slice(0,6)?.toUpperCase() }}
                  </div>
                </div>
                <span class="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 font-mono text-[10px] font-bold">Hoy Live</span>
              </div>
            </div>

            <!-- VISTA PREVIA: la foto recién tomada, antes de enviarla -->
            @if (previewFoto()) {
              <img [src]="previewFoto()" alt="Vista previa de la foto capturada"
                   class="absolute inset-0 z-10 w-full h-full object-contain bg-black" />
            }

            <!-- Lista de previsualizaciones (Miniaturas) -->
            @if (fotosCapturadas().length > 0) {
              <div class="bg-surface-container-low border-t border-white/10 p-3 flex gap-3 overflow-x-auto min-h-[90px] items-center">
                @for (foto of fotosCapturadas(); track foto; let i = $index) {
                  <div class="relative shrink-0 group">
                    <img [src]="foto" alt="Captura" class="w-16 h-16 rounded-xl object-cover border border-white/20 shadow-lg">
                    <button type="button" (click)="eliminarFoto(i)" aria-label="Eliminar foto"
                            class="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-lg active:scale-90 transition-transform after:absolute after:-inset-3 after:content-['']">
                      <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"></path></svg>
                    </button>
                    <div class="absolute bottom-1 right-1 bg-black/60 px-1 rounded text-[8px] font-mono text-white">{{ i + 1 }}</div>
                  </div>
                }
              </div>
            }
          </div>

          <!-- Gatillo de captura / acciones de la vista previa -->
          @if (previewFoto()) {
            <!-- FOTO TOMADA: se revisa y se envía de a una -->
            <div class="space-y-2 pb-2">
              <div class="flex items-center justify-between px-1 mb-1">
                <span class="text-[11px] font-mono uppercase font-bold text-amber-300">Vista previa</span>
                <span class="text-[11px] font-mono text-stone-400">Revisá la foto antes de enviar</span>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <button type="button" (click)="descartarPreview()" [disabled]="subiendo()"
                  class="min-h-12 px-4 rounded-2xl bg-white/10 hover:bg-white/15 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition">
                  ↺ Repetir
                </button>
                <button type="button" (click)="enviarPreview()" [disabled]="subiendo()"
                  class="min-h-12 px-4 rounded-2xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-ink font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition">
                  @if (subiendo()) {
                    <span class="w-4 h-4 border-2 border-black/20 border-t-black rounded-full animate-spin"></span>
                    <span>Enviando...</span>
                  } @else {
                    <span>✓ Enviar foto</span>
                  }
                </button>
              </div>
              <div class="text-center text-xs font-mono" [class.text-emerald-300]="successMessage()" [class.text-stone-400]="!successMessage()">
                {{ successMessage() || 'Se envía a la PC al tocar Enviar · ya tiene el sello' }}
              </div>
            </div>
          } @else {
            <!-- EN VIVO: una foto a la vez, sin cupo -->
            <div class="space-y-2 pb-2">
              <div class="flex items-center justify-between px-1 mb-1">
                <span class="text-[11px] font-mono uppercase font-bold text-stone-400">Fotos enviadas</span>
                <span class="font-mono text-xs font-bold text-amber-300">
                  {{ fotosCapturadas().length }} en la PC
                </span>
              </div>

              <button type="button" (click)="captureSnapshot()" [disabled]="subiendo()"
                      class="w-full min-h-12 py-4 px-5 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 disabled:bg-stone-700 disabled:text-stone-400 text-ink font-extrabold text-base flex items-center justify-center gap-2.5 cursor-pointer shadow-lg active:scale-[0.98] transition-transform">
                @if (subiendo()) {
                  <span class="w-4 h-4 border-2 border-black/20 border-t-black rounded-full animate-spin"></span>
                  <span>Preparando foto...</span>
                } @else {
                  <span class="w-3.5 h-3.5 rounded-full bg-surface-container"></span>
                  <span>Sacar foto</span>
                }
              </button>
              <div class="text-center text-xs font-mono" [class.text-emerald-300]="successMessage()" [class.text-stone-400]="!successMessage()">
                {{ successMessage() || 'Sacá una, revisala y enviá. Sin cupo: de a una.' }}
              </div>
            </div>
          }
        </div>
      }

      <!-- PIE CON ESTADO DE CONEXIÓN -->
      <footer class="px-4 py-3 border-t border-white/10 bg-surface-container-low flex items-center justify-between text-[11px] font-mono text-stone-400">
        <span>QR vinculado · Realtime</span>
        <span>Sello automático activo</span>
      </footer>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .trigger-card {
      background: linear-gradient(180deg, var(--m3-surface-container-high) 0%, var(--m3-surface-container) 100%);
      border: 1px solid rgba(255, 255, 255, 0.12);
      box-shadow: 0 12px 30px -10px rgba(0, 0, 0, 0.55);
    }
    video {
      transform: scaleX(1); /* No espejar para cámara trasera */
    }
  `]
})
export class CamaraMovilComponent implements OnInit, OnDestroy {
  @ViewChild('videoPlayer') videoPlayer!: ElementRef<HTMLVideoElement>;
  private stream: MediaStream | null = null;
  
  private route = inject(ActivatedRoute);
  private camera = inject(RemoteCameraService);
  private readonly sonido = inject(SonidoService);
  private api = inject(DemoApiService);

  conectado = signal(false);
  subiendo = signal(false);
  overlayVisible = signal(false);
  successMessage = signal<string | null>(null);
  
  fotosCapturadas = signal<string[]>([]);
  /** Vista previa de la foto recién tomada (blob local) antes de enviarla. */
  previewFoto = signal<string | null>(null);
  private previewBlob: Blob | null = null;
  private previewUrl: string | null = null;
  
  solicitudesOpen = signal<SolicitudBackend[]>([]);
  cargando = signal(false);
  /** Ids pedidos por la cola de la PC que ya se intentó cargar sin éxito
   *  (evita reintentos en bucle si la solicitud ya no está abierta). */
  private idsPorCargar = new Set<string>();
  vehiculosMap = signal<Record<string, VehiculoFichaBackend>>({});
  currentRequestId = this.camera.currentRequestId;
  
  solicitudParaFoto = signal<SolicitudBackend | null>(null);
  timestamp = signal<string>('');

  /** MISMA lista que el escritorio: si la PC publicó su cola (QUEUE_SYNC)
   *  se filtra por esos ids; sin PC, se usa el mismo criterio del escritorio
   *  (ciudad de la tienda + cotizaciones propias ya hechas). */
  solicitudesVisibles = computed(() => {
    const ids = this.camera.queueIds();
    const base = this.solicitudesOpen();
    if (!ids) return base;
    const set = new Set(ids);
    return base.filter(s => set.has(s.id));
  });

  solicitudElegida = computed(() => 
    this.solicitudesVisibles().find(s => s.id === this.currentRequestId())
  );

  otrosPendientes = computed(() => 
    this.solicitudesVisibles().filter(s => s.id !== this.currentRequestId())
  );

  constructor() {
    // La PC publicó una cola con pedidos que todavía no cargamos (llegó una
    // solicitud nueva): recargar para poder mostrarlos.
    effect(() => {
      const ids = this.camera.queueIds();
      if (!ids || !ids.length || this.cargando()) return;
      const base = this.solicitudesOpen();
      const faltan = ids.filter(id => !base.some(s => s.id === id));
      if (!faltan.length || faltan.every(id => this.idsPorCargar.has(id))) return;
      faltan.forEach(id => this.idsPorCargar.add(id));
      this.refreshSolicitudes();
    });
  }

  ngOnInit() {
    this.updateTimestamp();
    const vendorId = this.route.snapshot.queryParamMap.get('v');
    if (vendorId) {
      this.camera.initialize(vendorId, true);
      this.conectado.set(true);
    }
    // Siempre cargar la cola (con la ciudad `c` si el link la trae): era el
    // motivo de no ver las mismas solicitudes que el escritorio.
    this.refreshSolicitudes();
  }

  ngOnDestroy() {
    this.stopCamera();
    this.camera.disconnect();
  }

  refreshSolicitudes() {
    if (this.cargando()) return;
    this.cargando.set(true);
    const params = this.route.snapshot.queryParamMap;
    const vendor = params.get('v') ?? '';
    const ciudad = params.get('c') ?? undefined;
    // Igual que el escritorio: cola de la ciudad de la tienda y sin las
    // solicitudes que este local ya cotizó (evita el 500 con id no-uuid).
    const uuidOk = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vendor);
    forkJoin({
      solicitudes: this.api.solicitudesAbiertas(ciudad),
      cotizadas: uuidOk ? this.api.misCotizaciones(vendor) : of([] as CotizacionBackend[]),
    }).subscribe({
      next: ({ solicitudes, cotizadas }) => {
        const cotizadasIds = new Set(cotizadas.map(c => c.parts_request_id));
        const lista = solicitudes.filter(s => !cotizadasIds.has(s.id));
        this.solicitudesOpen.set(lista);
        lista.forEach(s => this.cargarVehiculo(s.vehicle_id));
        this.cargando.set(false);
      },
      error: (err) => {
        console.error('[CamaraMovil] Error:', err);
        this.cargando.set(false);
      }
    });
  }

  private cargarVehiculo(vehicleId: string) {
    if (this.vehiculosMap()[vehicleId]) return;
    this.api.vehiculoParaCotizar(vehicleId).subscribe({
      next: (v) => {
        this.vehiculosMap.update(map => ({ ...map, [vehicleId]: v }));
      }
    });
  }

  async openCameraOverlay(solicitud: SolicitudBackend) {
    this.solicitudParaFoto.set(solicitud);
    this.overlayVisible.set(true);
    this.successMessage.set(null);
    this.limpiarPreview();
    this.fotosCapturadas.set([]); // Resetear para el nuevo pedido
    this.updateTimestamp();

    // Iniciar flujo de video
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { 
          facingMode: 'environment', // Usar cámara trasera
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        },
        audio: false
      });
      
      // Esperar a que el elemento video esté en el DOM y asignarle el stream
      setTimeout(() => {
        if (this.videoPlayer) {
          const video = this.videoPlayer.nativeElement;
          video.srcObject = this.stream;
          video.onloadedmetadata = () => {
            console.log(`[CamaraMovil] Video listo: ${video.videoWidth}x${video.videoHeight}`);
            void video.play();
          };
        }
      }, 100);
    } catch (err) {
      console.error('Error al abrir la cámara:', err);
      let msg = 'No se pudo acceder a la cámara.';
      if (location.protocol !== 'https:' && location.hostname !== 'localhost') {
        msg += ' Recordá que la cámara requiere HTTPS en producción.';
      } else {
        msg += ' Por favor, verificá los permisos en tu navegador.';
      }
      alert(msg);
      this.closeCameraOverlay();
    }
  }

  closeCameraOverlay() {
    this.stopCamera();
    this.limpiarPreview();
    this.overlayVisible.set(false);
    this.solicitudParaFoto.set(null);
  }

  private stopCamera() {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
  }

  async captureSnapshot() {
    console.log('[CamaraMovil] Intentando capturar snapshot...');
    if (!this.videoPlayer || !this.solicitudParaFoto() || this.subiendo()) {
      console.warn('[CamaraMovil] Captura cancelada: falta videoPlayer, solicitud o ya está subiendo.');
      return;
    }

    this.subiendo.set(true);
    const video = this.videoPlayer.nativeElement;
    
    // Asegurar que el video tenga datos listos
    if (video.readyState < 2) {
      console.warn('[CamaraMovil] El video no está listo para captura (readyState < 2).');
      this.subiendo.set(false);
      alert('La cámara se está iniciando. Por favor, esperá un segundo e intentá de nuevo.');
      return;
    }

    try {
      // Crear canvas con dimensiones optimizadas
      const canvas = document.createElement('canvas');
      let width = video.videoWidth;
      let height = video.videoHeight;
      const MAX_DIMENSION = 1280;

      if (width > height && width > MAX_DIMENSION) {
        height = (height * MAX_DIMENSION) / width;
        width = MAX_DIMENSION;
      } else if (height > MAX_DIMENSION) {
        width = (width * MAX_DIMENSION) / height;
        height = MAX_DIMENSION;
      }

      canvas.width = width;
      canvas.height = height;
      
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(video, 0, 0, width, height);

      // Estampar Sello de Agua
      this.applyWatermark(canvas);

      console.log('[CamaraMovil] Generando blob...');
      canvas.toBlob((blob) => {
        if (!blob) {
          console.error('[CamaraMovil] Error: No se pudo generar el blob de la imagen.');
          this.subiendo.set(false);
          return;
        }

        // La foto NO se envía sola: queda en vista previa para que el
        // depositario la revise y decida enviarla (una a la vez).
        console.log('[CamaraMovil] Blob generado, mostrando vista previa...', blob.size, 'bytes');
        this.limpiarPreview();
        this.previewBlob = blob;
        this.previewUrl = URL.createObjectURL(blob);
        this.previewFoto.set(this.previewUrl);
        this.subiendo.set(false);
      }, 'image/jpeg', 0.8);
    } catch (err) {
      console.error('[CamaraMovil] Error inesperado en captureSnapshot:', err);
      this.subiendo.set(false);
    }
  }

  /** Envía la foto de la vista previa a la PC (de a una, por cada envío). */
  enviarPreview(): void {
    const blob = this.previewBlob;
    const solicitudId = this.solicitudParaFoto()?.id;
    if (!blob || !solicitudId || this.subiendo()) return;
    this.subiendo.set(true);
    const file = new File([blob], `capture_${Date.now()}.jpg`, { type: 'image/jpeg' });

    this.api.subirFoto(file).subscribe({
      next: (url) => {
        console.log('[CamaraMovil] Foto subida exitosamente:', url);
        if (url) {
          this.fotosCapturadas.update(list => {
            const newList = [...list, url];
            this.camera.notifyPhotosUpdated(solicitudId, newList);
            return newList;
          });
          this.successMessage.set(`✓ Foto ${this.fotosCapturadas().length} enviada a la PC`);
          this.sonido.reproducir('send-message');
          setTimeout(() => this.successMessage.set(null), 2500);
        } else {
          console.error('[CamaraMovil] La URL de la foto subida es nula.');
          this.successMessage.set('No se pudo guardar la foto. Probá de nuevo.');
        }
        this.limpiarPreview();
        this.subiendo.set(false);
      },
      error: (err) => {
        console.error('[CamaraMovil] Error al subir la foto al servidor:', err);
        this.subiendo.set(false);
        alert('Error al subir la foto. Por favor, intentá de nuevo.');
      }
    });
  }

  /** Descarta la vista previa y vuelve al visor en vivo. */
  descartarPreview(): void {
    this.limpiarPreview();
    this.successMessage.set(null);
  }

  private limpiarPreview(): void {
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.previewUrl = null;
    this.previewBlob = null;
    this.previewFoto.set(null);
  }

  eliminarFoto(index: number) {
    this.fotosCapturadas.update(list => {
      const newList = list.filter((_, i) => i !== index);
      this.camera.notifyPhotosUpdated(this.solicitudParaFoto()!.id, newList);
      return newList;
    });
    this.successMessage.set('✓ Foto eliminada');
    setTimeout(() => this.successMessage.set(null), 2000);
  }

  private applyWatermark(canvas: HTMLCanvasElement) {
    try {
      const ctx = canvas.getContext('2d')!;
      const w = canvas.width;
      const h = canvas.height;
      
      // Franja oscura inferior
      ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.fillRect(0, h - 100, w, 100);
      
      // Texto del sello (Timestamp + ID)
      ctx.fillStyle = '#fbbf24'; // amber-400
      ctx.font = 'bold 36px monospace';
      const id = this.solicitudParaFoto()?.id || 'XXXX';
      const shortId = id.length > 6 ? id.slice(0,6).toUpperCase() : id;
      const text = `${this.timestamp()} · #TB-${shortId}`;
      ctx.fillText(text, 40, h - 40);

      // Marca de agua Hoy Repuestos
      ctx.fillStyle = '#34d399'; // emerald-400
      ctx.font = 'bold 28px monospace';
      ctx.fillText('TOOLBOX LIVE', w - 280, h - 40);
    } catch (err) {
      console.error('[CamaraMovil] Error al aplicar sello de agua:', err);
      // No bloqueamos la captura si el sello falla
    }
  }

  updateTimestamp() {
    const now = new Date();
    const date = now.toLocaleDateString('es-AR');
    const time = now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
    this.timestamp.set(`${date} ${time}`);
  }

  formatTime(dateStr?: string): string {
    if (!dateStr) return '00:00';
    const date = new Date(dateStr);
    return date.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  }

  tituloSolicitud(s: SolicitudBackend): string {
    if (!s.items.length) return 'Solicitud de repuesto';
    const first = s.items[0];
    return s.items.length > 1 ? `${first.part_name} (+${s.items.length - 1})` : first.part_name;
  }

  detalleSolicitud(s: SolicitudBackend): string {
    const v = this.vehiculosMap()[s.vehicle_id];
    if (!v) return 'Cargando detalles...';
    
    const parts = [
      v.brand,
      v.model,
      v.year ? String(v.year) : '',
      v.engine_details ? `Motor ${v.engine_details}` : ''
    ].filter(Boolean);
    
    return parts.join(' ') || 'Vehículo no especificado';
  }
}
