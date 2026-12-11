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
  
  // Evento de fotos actualizadas
  private photosCallback: ((payload: { requestId: string; imageUrls: string[] }) => void) | null = null;

  initialize(vendorId: string, isMobile: boolean = false) {
    if (this.channel) {
      console.log('[RemoteCamera] Canal ya existe, no reinicializo.');
      return;
    }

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
        }
      })
      .on('presence', { event: 'join' }, ({ key, newPresences }) => {
        console.log(`[RemoteCamera] Presence Join: ${key}`, newPresences);
        if (isMobile && key === 'pc') this.mobileConnected.set(true);
        if (!isMobile && key === 'mobile') this.mobileConnected.set(true);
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
