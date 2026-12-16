import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface ArticuloInventario {
  id: string;
  store_id: string;
  part_name: string;
  brand: string | null;
  part_number: string | null;
  vehicle: string | null;
  price: number;
  quantity: number;
  photo_url: string | null;
  source: 'shared' | 'basic';
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ArticuloInventarioInput {
  part_name: string;
  brand: string | null;
  part_number: string | null;
  vehicle: string | null;
  price: number;
  quantity: number;
  source: 'shared' | 'basic';
  photo_url?: string | null;
}

interface ApiResponse<T> {
  success: boolean;
  data: T;
}

@Injectable({ providedIn: 'root' })
export class InventarioTiendaService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  async listar(storeId: string): Promise<ArticuloInventario[]> {
    const response = await firstValueFrom(
      this.http.get<ApiResponse<ArticuloInventario[]>>(
        `${this.base}/stores/${storeId}/inventory`,
      ),
    );
    return response.data;
  }

  async actualizarAutoGuardado(storeId: string, enabled: boolean): Promise<void> {
    await firstValueFrom(
      this.http.patch<ApiResponse<{ inventory_auto_save: boolean }>>(
        `${this.base}/stores/${storeId}/inventory/auto-save`,
        { enabled },
      ),
    );
  }

  async guardar(storeId: string, input: ArticuloInventarioInput, id?: string): Promise<ArticuloInventario> {
    const url = `${this.base}/stores/${storeId}/inventory${id ? `/${id}` : ''}`;
    const request = id
      ? this.http.put<ApiResponse<ArticuloInventario>>(url, input)
      : this.http.post<ApiResponse<ArticuloInventario>>(url, input);
    const response = await firstValueFrom(request);
    return response.data;
  }

  async borrar(storeId: string, id: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<ApiResponse<{ deleted: boolean }>>(
        `${this.base}/stores/${storeId}/inventory/${id}`,
      ),
    );
  }

  async actualizarEstado(storeId: string, id: string, isActive: boolean): Promise<ArticuloInventario> {
    const params = new HttpParams().set('is_active', String(isActive));
    const response = await firstValueFrom(
      this.http.patch<ApiResponse<ArticuloInventario>>(
        `${this.base}/stores/${storeId}/inventory/${id}/status`,
        null,
        { params },
      ),
    );
    return response.data;
  }

  async importar(storeId: string, items: ArticuloInventarioInput[]): Promise<ArticuloInventario[]> {
    const response = await firstValueFrom(
      this.http.post<ApiResponse<ArticuloInventario[]>>(
        `${this.base}/stores/${storeId}/inventory/import`,
        items,
      ),
    );
    return response.data;
  }

  async guardarCotizacion(storeId: string, item: ArticuloInventarioInput): Promise<ArticuloInventario> {
    const items = await this.listar(storeId);
    const code = item.part_number?.trim() ?? '';
    const existing = items.find(current =>
      current.part_name.trim().toLocaleLowerCase('es-AR') === item.part_name.trim().toLocaleLowerCase('es-AR') &&
      (current.part_number?.trim() ?? '') === code,
    );
    const input = {
      ...item,
      photo_url: item.photo_url ?? existing?.photo_url ?? null,
    };
    return this.guardar(storeId, input, existing?.id);
  }

}
