import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { RemoteCameraService } from '../../../application/services/remote-camera.service';
import { DemoApiService, SolicitudBackend, VehiculoFichaBackend } from '../../../application/services/demo-api.service';

@Component({
  selector: 'app-camara-movil',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="min-h-screen antialiased selection:bg-amber-400 selection:text-black flex flex-col max-w-[390px] mx-auto overflow-x-hidden" style="background-color: #14110F;">
      
      <!-- CABECERA POST-QR: CONFIRMACIÓN DE VÍNCULO INMEDIATA -->
      <header class="px-4 pt-4 pb-3.5 border-b border-white/10 space-y-3 bg-[#14110F]/95 sticky top-0 z-20">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-xl bg-[#241F1B] p-1 border border-white/15 flex items-center justify-center shrink-0">
              <img src="https://core-normal.traeapi.us/api/ide/v1/text_to_image?prompt=simple+minimalist+toolbox+box+logo+white+on+dark+background&image_size=square" alt="Toolbox" class="w-full h-full object-contain rounded-md mix-blend-screen brightness-110">
            </div>
            <div class="min-w-0">
              <div class="text-sm font-extrabold text-white truncate leading-tight">Casa Fontana Repuestos</div>
              <div class="text-[11px] font-mono text-emerald-300 font-semibold truncate">
                {{ conectado() ? '✓ Vinculado por QR a PC Mostrador' : 'Esperando conexión...' }}
              </div>
            </div>
          </div>

          <span class="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[10px] font-mono font-bold flex items-center gap-1.5 shrink-0">
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-400" [class.animate-pulse]="conectado()"></span>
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
                      class="w-full py-4 px-5 rounded-2xl bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-[#171412] font-extrabold text-base flex items-center justify-center gap-2.5 cursor-pointer shadow-lg shadow-amber-500/15 transition">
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

      <!-- VISOR DE CÁMARA DIRECTA (SIN GALERÍA) + SELLO DE AGUA AUTOMÁTICO -->
      @if (overlayVisible()) {
        <div class="fixed inset-0 z-50 bg-[#0A0908] flex flex-col justify-between max-w-[390px] mx-auto p-4">
          <div class="flex items-center justify-between gap-2">
            <div>
              <div class="text-[10px] font-mono uppercase tracking-wider text-emerald-300 font-bold">Cámara directa · Sin galería</div>
              <div class="text-sm font-extrabold text-white leading-tight mt-0.5">
                #TB-{{ solicitudParaFoto()?.id?.slice(0,6)?.toUpperCase() }} · {{ tituloSolicitud(solicitudParaFoto()!) }}
              </div>
            </div>
            <button type="button" (click)="closeCameraOverlay()" class="px-3 py-1.5 rounded-full bg-white/10 text-xs font-bold text-stone-200">Cerrar</button>
          </div>

          <div class="relative flex-1 my-4 rounded-3xl overflow-hidden border border-white/20 bg-black flex items-center justify-center">
            @if (previewUrl()) {
              <img [src]="previewUrl()" alt="Vista previa" class="w-full h-full object-cover">
            } @else {
              <div class="text-stone-700 font-mono text-xs uppercase tracking-widest">Esperando obturador...</div>
            }
            
            <!-- Retícula de encuadre -->
            <div class="absolute inset-8 border-2 border-amber-400/50 rounded-2xl pointer-events-none"></div>

            <!-- Sello de agua automático estampado -->
            <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent p-4 flex items-center justify-between">
              <div>
                <div class="text-[10px] font-mono uppercase text-stone-400">Sello automático de respaldo</div>
                <div class="font-mono text-xs font-extrabold text-amber-300 mt-0.5">
                  {{ timestamp() }} · #TB-{{ solicitudParaFoto()?.id?.slice(0,6)?.toUpperCase() }}
                </div>
              </div>
              <span class="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 font-mono text-[10px] font-bold">WS Realtime</span>
            </div>
          </div>

          <div class="space-y-2 pb-2">
            <label class="block w-full">
              <input type="file" accept="image/*" capture="environment" class="hidden" (change)="onFileSelected($event)" [disabled]="subiendo()">
              <div class="w-full py-4 px-5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-[#171412] font-extrabold text-base flex items-center justify-center gap-2.5 cursor-pointer shadow-lg active:scale-[0.98] transition-transform">
                @if (subiendo()) {
                  <span class="w-4 h-4 border-2 border-black/20 border-t-black rounded-full animate-spin"></span>
                  <span>Enviando a PC...</span>
                } @else {
                  <span class="w-3.5 h-3.5 rounded-full bg-[#171412]"></span>
                  <span>Sacar foto y enviar a PC</span>
                }
              </div>
            </label>
            <div class="text-center text-xs font-mono" [class.text-emerald-300]="successMessage()" [class.text-stone-400]="!successMessage()">
              {{ successMessage() || 'Sincronización instantánea con PC Mostrador' }}
            </div>
          </div>
        </div>
      }

      <!-- PIE CON ESTADO DE CONEXIÓN -->
      <footer class="px-4 py-3 border-t border-white/10 bg-[#14110F] flex items-center justify-between text-[11px] font-mono text-stone-400">
        <span>QR vinculado · Realtime</span>
        <span>Sello automático activo</span>
      </footer>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .trigger-card {
      background: linear-gradient(180deg, #211C18 0%, #171412 100%);
      border: 1px solid rgba(255, 255, 255, 0.12);
      box-shadow: 0 12px 30px -10px rgba(0, 0, 0, 0.55);
    }
  `]
})
export class CamaraMovilComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private camera = inject(RemoteCameraService);
  private api = inject(DemoApiService);

  conectado = signal(false);
  subiendo = signal(false);
  previewUrl = signal<string | null>(null);
  overlayVisible = signal(false);
  successMessage = signal<string | null>(null);
  
  solicitudesOpen = signal<SolicitudBackend[]>([]);
  vehiculosMap = signal<Record<string, VehiculoFichaBackend>>({});
  currentRequestId = this.camera.currentRequestId;
  
  solicitudParaFoto = signal<SolicitudBackend | null>(null);
  timestamp = signal<string>('');

  solicitudElegida = computed(() => 
    this.solicitudesOpen().find(s => s.id === this.currentRequestId())
  );

  otrosPendientes = computed(() => 
    this.solicitudesOpen().filter(s => s.id !== this.currentRequestId())
  );

  ngOnInit() {
    this.updateTimestamp();
    const vendorId = this.route.snapshot.queryParamMap.get('v');
    if (vendorId) {
      this.camera.initialize(vendorId, true);
      this.conectado.set(true);
      this.refreshSolicitudes();
    }
  }

  ngOnDestroy() {
    this.camera.disconnect();
  }

  refreshSolicitudes() {
    this.api.solicitudesAbiertas().subscribe({
      next: (list) => {
        this.solicitudesOpen.set(list);
        // Cargar vehículos para cada solicitud
        list.forEach(s => this.cargarVehiculo(s.vehicle_id));
      },
      error: (err) => console.error('[CamaraMovil] Error:', err)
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

  openCameraOverlay(solicitud: SolicitudBackend) {
    this.solicitudParaFoto.set(solicitud);
    this.overlayVisible.set(true);
    this.previewUrl.set(null);
    this.successMessage.set(null);
    this.updateTimestamp();
  }

  closeCameraOverlay() {
    this.overlayVisible.set(false);
    this.solicitudParaFoto.set(null);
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

  async onFileSelected(event: any) {
    const file = event.target.files[0];
    if (!file || !this.solicitudParaFoto()) return;

    this.subiendo.set(true);
    try {
      // 1. Mostrar preview inmediato
      const reader = new FileReader();
      reader.onload = (e) => this.previewUrl.set(e.target?.result as string);
      reader.readAsDataURL(file);

      // 2. Estampar sello de agua y comprimir
      const stampedFile = await this.processImage(file);

      // 3. Subir
      this.api.subirFoto(stampedFile).subscribe({
        next: (url) => {
          if (url) {
            this.camera.notifyPhotoUploaded(this.solicitudParaFoto()!.id, url);
            this.successMessage.set(`✓ Foto enviada en vivo a PC`);
            setTimeout(() => this.closeCameraOverlay(), 1200);
          }
          this.subiendo.set(false);
        },
        error: (err) => {
          console.error('Error al subir:', err);
          this.subiendo.set(false);
        }
      });
    } catch (err) {
      console.error('Error procesando:', err);
      this.subiendo.set(false);
    }
  }

  private processImage(file: File): Promise<File> {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target?.result as string;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          const max = 1200;

          if (width > height && width > max) {
            height = (height * max) / width;
            width = max;
          } else if (height > max) {
            width = (width * max) / height;
            height = max;
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(img, 0, 0, width, height);
          
          // Estampar Sello de Agua
          ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
          ctx.fillRect(0, height - 60, width, 60);
          
          ctx.fillStyle = '#fbbf24'; // amber-400
          ctx.font = 'bold 20px "JetBrains Mono", monospace';
          const text = `${this.timestamp()} · #TB-${this.solicitudParaFoto()?.id.slice(0,6).toUpperCase()}`;
          ctx.fillText(text, 20, height - 25);

          ctx.fillStyle = '#34d399'; // emerald-400
          ctx.font = 'bold 16px monospace';
          ctx.fillText('TOOLBOX REALTIME', width - 180, height - 25);
          
          canvas.toBlob((blob) => {
            resolve(new File([blob!], `capture_${Date.now()}.jpg`, { type: 'image/jpeg' }));
          }, 'image/jpeg', 0.8);
        };
      };
    });
  }
}

