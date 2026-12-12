import { Injectable, signal, computed, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { RealtimeChannel } from '@supabase/supabase-js';

export interface CameraSessionState {
  online: boolean;
  lastActive?: string;
  currentRequestId?: string;
}

@Injectable({ providedIn: 'root' })
export class RemoteCameraService {
  private supabase = inject(SupabaseService);
  
  private channel: RealtimeChannel | null = null;
  
  // Estado del celular vinculado
  mobileConnected = signal<boolean>(false);
  currentRequestId = signal<string | null>(null);
  /** Cola exacta que está viendo la PC (la publica el panel con QUEUE_SYNC y
   *  el móvil la usa para mostrar la MISMA lista de solicitudes).
   *  null = todavía no llegó ninguna sincronización. */
  queueIds = signal<string[] | null>(null);
  /** El panel provee su cola actual para re-publicar cuando se conecta el móvil. */
  queueProvider: (() => string[] | null) | null = null;
  
  // Evento de fotos actualizadas
  private photosCallback: ((payload: { requestId: string; imageUrls: string[] }) => void) | null = null;

  initialize(vendorId: string, isMobile: boolean = false) {
    if (this.channel) {
      console.log('[RemoteCamera] Canal ya existe, no reinicializo.');
      return;
    }
    this.queueIds.set(null);

    console.log(`[RemoteCamera] Inicializando canal para vendedor: ${vendorId} (Móvil: ${isMobile})`);

    const channelName = `remote-camera:${vendorId}`;
    this.channel = this.supabase.client.channel(channelName, {
      config: {
        presence: {
          key: isMobile ? 'mobile' : 'pc',
        },
        broadcast: { ack: true, self: true }
      },
    });

    this.channel
      .on('presence', { event: 'sync' }, () => {
        const state = this.channel!.presenceState();
        console.log('[RemoteCamera] Presence Sync:', state);
        // El estado de conexión depende de si el "otro" está presente
        if (isMobile) {
          this.mobileConnected.set(!!state['pc']);
        } else {
          this.mobileConnected.set(!!state['mobile']);
          // El móvil entró (o ya estaba): mandarle la cola actual de la PC.
          if (state['mobile']) this.publicarCola();
        }
      })
      .on('presence', { event: 'join' }, ({ key, newPresences }) => {
        console.log(`[RemoteCamera] Presence Join: ${key}`, newPresences);
        if (isMobile && key === 'pc') this.mobileConnected.set(true);
        if (!isMobile && key === 'mobile') { this.mobileConnected.set(true); this.publicarCola(); }
      })
      .on('presence', { event: 'leave' }, ({ key, leftPresences }) => {
        console.log(`[RemoteCamera] Presence Leave: ${key}`, leftPresences);
        const state = this.channel!.presenceState();
        if (isMobile && key === 'pc') this.mobileConnected.set(!!state['pc']);
        if (!isMobile && key === 'mobile') this.mobileConnected.set(!!state['mobile']);
      })
      .on('broadcast', { event: 'SELECT_REQUEST' }, ({ payload }) => {
        console.log('[RemoteCamera] Broadcast Recibido SELECT_REQUEST:', payload);
        if (isMobile) {
          this.currentRequestId.set(payload.requestId);
        }
      })
      .on('broadcast', { event: 'PHOTOS_UPDATED' }, ({ payload }) => {
        console.log('[RemoteCamera] Broadcast Recibido PHOTOS_UPDATED:', payload);
        if (!isMobile && this.photosCallback) {
          this.photosCallback(payload);
        }
      })
      .on('broadcast', { event: 'QUEUE_SYNC' }, ({ payload }) => {
        console.log('[RemoteCamera] Broadcast Recibido QUEUE_SYNC:', payload?.ids?.length);
        if (isMobile && Array.isArray(payload?.ids)) {
          this.queueIds.set(payload.ids);
        }
      })
      .subscribe(async (status) => {
        console.log(`[RemoteCamera] Estado suscripción: ${status}`);
        if (status === 'SUBSCRIBED') {
          console.log('[RemoteCamera] Tracking presencia...');
          await this.channel!.track({
            online: true,
            isMobile,
            lastActive: new Date().toISOString(),
          });
        }
      });
  }

  /** Publica la cola visible de la PC: el móvil filtra su lista por estos ids
   *  para mostrar exactamente lo mismo que el escritorio. */
  publishQueue(ids: string[]): void {
    if (!this.channel) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'QUEUE_SYNC',
      payload: { ids },
    }).then(res => {
      console.log('[RemoteCamera] QUEUE_SYNC enviado:', ids.length, 'ids,', res);
    });
  }

  /** Re-publica la cola actual (la que provee el panel) al conectar el móvil. */
  private publicarCola(): void {
    const ids = this.queueProvider?.();
    if (ids) this.publishQueue(ids);
  }

  selectRequest(requestId: string) {
    if (this.channel) {
      console.log(`[RemoteCamera] Enviando SELECT_REQUEST: ${requestId}`);
      this.channel.send({
        type: 'broadcast',
        event: 'SELECT_REQUEST',
        payload: { requestId },
      }).then(res => {
        console.log(`[RemoteCamera] SELECT_REQUEST enviado, resultado: ${res}`);
      });
    } else {
      console.warn('[RemoteCamera] No se pudo enviar SELECT_REQUEST: canal no inicializado');
    }
  }

  notifyPhotosUpdated(requestId: string, imageUrls: string[]) {
    if (this.channel) {
      console.log(`[RemoteCamera] Enviando PHOTOS_UPDATED para ${requestId}:`, imageUrls);
      this.channel.send({
        type: 'broadcast',
        event: 'PHOTOS_UPDATED',
        payload: { requestId, imageUrls },
      }).then(res => {
        console.log(`[RemoteCamera] PHOTOS_UPDATED enviado, resultado: ${res}`);
      });
    }
  }

  onPhotosUpdated(callback: (payload: { requestId: string; imageUrls: string[] }) => void) {
    this.photosCallback = callback;
  }

  disconnect() {
    if (this.channel) {
      void this.supabase.client.removeChannel(this.channel);
      this.channel = null;
    }
  }
}
