import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { defer, finalize, filter, from, map, Observable, of, share, switchMap, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { SupabaseService } from './supabase.service';

// Usuarios demo REALES: cada acceso rápido del home actúa como un usuario
// registrado en Supabase Auth (sus perfiles viven en public.profiles y sus
// IDs son los que espera el backend FastAPI en ownerId/customerId/vendorId).
// Las contraseñas de estos usuarios son aleatorias y no se usan: el flujo
// demo opera contra el backend con service_role.
const IDS_DEMO = {
  comprador: '3376af7d-d61d-4c09-96c8-b005b8c1c6b8',  // demo.customer@toolbox.dev
  repuestero: '7d05e82c-82e3-4162-bc18-5147d8a21e36', // demo.vendor@toolbox.dev
  repartidor: '59095a14-10a2-4954-acbd-4e934944f0b3', // demo.courier@toolbox.dev
  mecanico: 'eaeb8dac-3c5b-49d4-8d82-5a0c290d8354',   // demo.mechanic@toolbox.dev
} as const;

// ── Modelos (espejo de los DTOs del backend FastAPI) ─────────────────────────

/** Ficha mínima del vehículo que ve el vendedor al cotizar (sin patente ni VIN). */
export interface VehiculoFichaBackend {
  brand: string | null;
  model: string | null;
  year: number | null;
  engine_details: string | null;
}

export interface VehiculoBackend {
  id: string;
  owner_id: string;
  license_plate: string;
  brand: string;
  model: string;
  year: number;
  vin: string | null;
  engine_details: string | null;
}

export interface ItemSolicitudBackend {
  id: string;
  part_name: string;
  part_number: string | null;
  description: string | null;
  quantity: number;
  sample_photo_url: string | null;
  is_technical_specified: boolean;
  position_side?: string | null;
  variant_spec?: string | null;
  mounting_note?: string | null;
}

export interface SolicitudBackend {
  id: string;
  customer_id: string;
  vehicle_id: string;
  status: string;
  is_delegated: boolean;
  urgency_level: string;
  origin_city?: string | null;
  current_broadcast_wave?: number;
  mechanic_id?: string | null;
  payer_id?: string | null;
  receiver_id?: string | null;
  items: ItemSolicitudBackend[];
  created_at: string;
  item_photo_url?: string | null; // UI-side property for remote camera sync
}

export interface CotizacionBackend {
  id: string;
  parts_request_id: string;
  /** Proyección pública: el comprador nunca recibe la identidad del local. */
  total_amount: number;
  currency: string;
  validity_hours?: number;
  status: string;
  notes: string | null;
  item_photo_url: string | null;
  part_brand?: string | null;
  /** Nombre de la pieza cotizada (lo agrega el backend al listar las del local). */
  part_name?: string | null;
  item_condition?: string | null;
  package_size?: 'standard' | 'oversized';
  oversized_surcharge?: number;
  prep_confirmed_at?: string | null;
  stock_issue_reported_at?: string | null;
  is_expired?: boolean;
  branch_city?: string | null;
  expires_at: string;
  created_at: string;
}

export interface AclaracionBackend {
  id: string;
  parts_request_id: string;
  sender_role: 'buyer' | 'mechanic' | 'vendor';
  sender_id: string | null;
  question_code: string;
  question_text: string;
  answer_text: string | null;
  answer_photo_url: string | null;
  answered_at: string | null;
  created_at: string;
}

export interface ReembolsoBackend {
  id: string;
  order_id: string;
  buyer_id: string | null;
  resolution_type: 'refund_transfer' | 'store_credit';
  reason: 'stock_break' | 'no_offers' | 'overpayment' | 'discrepancy' | 'cancelled';
  amount: number;
  status: 'pending' | 'approved' | 'rejected' | 'completed';
  proof_url: string | null;
  notes: string | null;
  created_at: string;
}

export interface AutorizacionMecanicoBackend {
  id: string;
  vehicle_id: string;
  owner_id: string;
  mechanic_id: string;
  status: 'active' | 'revoked' | 'expired';
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface TramoEnvioBackend {
  id: string;
  order_id: string;
  batch_id: string | null;
  leg_number: 1 | 2 | 3;
  leg_type: 'origin_pickup' | 'intercity_transit' | 'destination_delivery';
  origin_city: string;
  destination_city: string;
  courier_id: string | null;
  status: 'pending' | 'in_progress' | 'blocked_discrepancy' | 'arrived_city' | 'delivered' | 'frozen' | 'rescheduled';
  origin_check_ok: boolean | null;
  origin_discrepancy_reason: string | null;
  door_arrived_at: string | null;
  door_wait_limit_minutes: number;
  delivery_photo_url: string | null;
  no_return_confirmed: boolean;
  delivered_at: string | null;
  orders?: {
    id: string;
    total_amount: number;
    delivery_city: string | null;
    authorized_receiver_name: string | null;
    authorized_receiver_dni: string | null;
    status: string;
  } | null;
}

export interface MetricasAdminBackend {
  requestsTotal: number;
  quotesTotal: number;
  ordersTotal: number;
  ordersPaidOrDelivered: number;
  gmvTotal: number;
  shippingTotal: number;
  estimatedCommission: number;
  oversizedQuotes: number;
  demandByCity: { city: string; count: number }[];
  topParts: { partName: string; count: number }[];
}

export interface ParametroAdminBackend {
  key: string;
  value_json: { value: unknown };
  description: string | null;
}

export interface LiquidacionAdminBackend {
  id: string;
  vendor_id: string;
  period_label: string;
  gross_amount: number;
  commission_amount: number;
  freight_deduction: number;
  net_amount: number;
  orders_count: number;
  status: 'pending' | 'paid';
  created_at: string;
}

export interface IncidenteRepartoBackend {
  id: string;
  leg_id: string | null;
  batch_id: string | null;
  order_id: string | null;
  incident_type: 'crash' | 'robbery' | 'breakdown' | 'door_absent' | 'store_closed';
  is_critical: boolean;
  notes: string | null;
  created_at: string;
}

export interface PedidoBackend {
  id: string;
  vendor_quote_id: string;
  parts_request_id: string;
  buyer_id: string;
  total_amount: number;
  shipping_cost?: number;
  status: string;
  paid_at: string | null;
  payment_verified_at?: string | null;
  delivery_city?: string | null;
  batch_id?: string | null;
  latest_proof_status?: 'pending' | 'verified' | 'rejected' | null;
  latest_proof_reason?: string | null;
  latest_proof_url?: string | null;
  latest_proof_at?: string | null;
  created_at: string | null;
}

export interface ComprobanteBackend {
  id: string;
  order_id: string;
  proof_url: string;
  amount: number;
  reference: string | null;
  transferred_at: string | null;
  status: 'pending' | 'verified' | 'rejected';
  rejection_reason: string | null;
  verified_at: string | null;
  created_at: string | null;
}

export interface PagoPendienteBackend extends ComprobanteBackend {
  orders?: {
    id: string;
    buyer_id: string;
    total_amount: number;
    status: string;
    delivery_city: string | null;
    delivery_window?: string | null;
    shipping_cost?: number | null;
    parts_request_id?: string | null;
    vendor_quote_id?: string | null;
    created_at: string | null;
  };
  buyer?: { id: string; full_name: string; email: string; phone: string | null } | null;
  /** Solicitud que originó el pedido: ítems (producto) + vehículo. */
  request?: {
    id: string;
    urgency_level?: string | null;
    vehicle?: { brand: string | null; model: string | null; year: number | null } | null;
    parts_request_items?: {
      part_name: string;
      part_number: string | null;
      quantity: number;
      description: string | null;
      sample_photo_url: string | null;
    }[];
  } | null;
  /** Cotización aceptada: precio, marca, condición, foto y local que cotizó. */
  quote?: {
    total_amount: number;
    currency?: string;
    part_brand?: string | null;
    item_condition?: string | null;
    package_size?: string | null;
    oversized_surcharge?: number | null;
    item_photo_url?: string | null;
    notes?: string | null;
    store?: { name: string; city: string | null } | null;
  } | null;
}

/** Notificación in-app del comprador (lee event_outbox vía el backend). */
export interface NotificacionBackend {
  id: string;
  topic: string;
  payload: {
    orderId?: string;
    amount?: number;
    city?: string;
    window?: 'morning' | 'afternoon';
    cutoffAt?: string;
    dispatchAt?: string;
    reason?: string;
    buyerId?: string;
  };
  created_at: string;
}

export interface EventoOrdenBackend {
  id: string;
  order_id: string;
  event_type: string;
  actor_type: string | null;
  detail: Record<string, unknown> | null;
  created_at: string;
}

export interface CorteBackend {
  city: string;
  window: 'morning' | 'afternoon';
  windowLabel: string;
  cutoffAt: string;
  dispatchAt: string;
  minutesRemaining: number;
}

export interface ArancelBackend {
  origin: string;
  destination: string;
  weightKg: number;
  baseFare: number;
  perKg: number;
  estimatedHours: number;
  total: number;
}

export interface TandaBackend {
  id: string;
  city: string;
  dispatch_date: string;
  dispatch_window: 'morning' | 'afternoon';
  cutoff_at: string;
  capacity: number;
  used: number;
  status: string;
}

// ── Taxonomía / catálogo inteligente / búsqueda híbrida ─────────────────────

export interface SubCategoriaTaxonomia {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  applies_to_engines: string[];
  position_required: boolean;
  position_options: string[];
  sort_order: number;
}

export interface CategoriaTaxonomia {
  slug: string;
  name: string;
  icon: string | null;
  sort_order: number;
  subcategories: SubCategoriaTaxonomia[];
}

export interface VehiculoDecodificado {
  vin: string;
  brand: string;
  model: string | null;
  year: number | null;
  engine: {
    prefix: string | null;
    family: string;
    timing: string;
    aspiration: string;
    label: string;
    displacement_cc: number | null;
  };
  fuel: string;
  source: 'decoded' | 'cache' | 'local' | 'nhtsa' | 'mixed';
  warnings?: string[];
}

export interface ResultadoBusqueda {
  title: string;
  source: 'vendor_catalog' | 'mercado_libre' | 'tiendanube' | 'woocommerce';
  image_url: string | null;
  oem: string | null;
  price: number | null;
  currency: string | null;
  compatible: 'yes' | 'no' | 'unknown';
  catalog_part_id: string | null;
  permalink: string | null;
  stock?: number | null;
}

export interface BusquedaHibridaRespuesta {
  query: string;
  total: number;
  vehicle: VehiculoDecodificado | null;
  results: ResultadoBusqueda[];
}

// ── Motor de reglas (endpoint adicional; el buscador clásico sigue intacto) ──

export interface AnalisisSinonimo {
  term: string;
  canonical: string;
  category: string | null;
  reason: string;
}

export interface AnalisisCategoria {
  slug: string;
  nombre: string;
  motivo: string;
}

export interface AnalisisBusqueda {
  original: string;
  normalized: string;
  tokens: string[];
  synonyms: AnalisisSinonimo[];
  categories: AnalisisCategoria[];
  oemCodes: string[];
  quantity: number | null;
  positions: string[];
  alternativeQueries: string[];
  isProblemDescription: boolean;
  notes: string[];
}

export interface ConfianzaBusqueda {
  state: 'exacta' | 'probable' | 'ambigua' | 'sin_resultados';
  mensaje: string;
  perResult: { indice: number; nivel: string; razones: string[] }[];
}

export interface SugerenciaIA {
  used: boolean;
  motivo: string;
  categorias: string[];
  terminos: string[];
  pregunta: string | null;
  modelo: string | null;
}

export interface ResultadoBusquedaInteligente extends ResultadoBusqueda {
  match_level?: 'exacta' | 'probable' | 'ambigua';
  match_reasons?: string[];
  query_variant?: string;
}

export interface BusquedaInteligenteRespuesta extends BusquedaHibridaRespuesta {
  analysis: AnalisisBusqueda | null;
  confidence: ConfianzaBusqueda | null;
  ai: SugerenciaIA | null;
  results: ResultadoBusquedaInteligente[];
}

export interface ParteCatalogoBackend {
  id: string;
  part_name: string;
  part_number: string | null;
  default_photo_url: string | null;
  last_quoted_price: number | null;
  currency: string;
  times_quoted: number;
}

export interface MecanicoBackend {
  id: string;
  full_name: string;
  business_name: string | null;
  phone: string | null;
  city: string | null;
}

export interface DelegacionBackend {
  tokenId: string;
  accessUrl: string;
  expiresAt: string;
  notificationChannel?: 'panel';
}

// El backend envuelve todo en { success: true, data: ... }
interface RespuestaBackend<T> { success: boolean; data: T; }

export interface AccesoComercioLogin {
  must_change_password: boolean;
  change_token?: string;
  store_access_token?: string;
  store_id?: string;
  expires_at: string;
}

export interface AccesoComercioSesion {
  store_id: string;
  admin_email: string;
  expires_at: string;
}

/** Respuesta de PUT /stores/{id}/bank-data (datos de transferencia de la tienda). */
export interface DatosTransferenciaBackend {
  id: string;
  name: string;
  bank_holder: string | null;
  bank_alias: string | null;
  bank_cbu: string | null;
  bank_updated_at: string | null;
}

/** Usuario real creado desde /registro (persistido en sessionStorage 'toolbox-usuario'). */
export interface UsuarioSesion {
  id: string;
  email: string;
  nombre: string;
}

/** Lee el usuario real de la sesión (o null si es una sesión demo por rol). */
export function usuarioSesion(): UsuarioSesion | null {
  // En el prerender (SSG) no hay storage: no hay sesión que restaurar.
  if (typeof sessionStorage === 'undefined') return null;
  const raw = sessionStorage.getItem('toolbox-usuario');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UsuarioSesion;
  } catch {
    return null;
  }
}

export function setUsuarioSesion(usuario: UsuarioSesion): void {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.setItem('toolbox-usuario', JSON.stringify(usuario));
}

/** Avance real de una subida de foto: byte a byte y luego espera del servidor. */
export type EventoSubidaFoto =
  | { tipo: 'progreso'; porcentaje: number | null }
  | { tipo: 'listo'; url: string };

/** Espejo del payload de POST /cedulas/extraer (backend FastAPI + OpenRouter visión). */
export interface CedulaExtraidaBackend {
  dominio: string | null;
  marca: string | null;
  modelo: string | null;
  modelo_detalle: string | null;
  tipo_carroceria: string | null;
  chasis: string | null;
  motor_codigo: string | null;
  motor_specs: string | null;
  compat: string[];
}

// ── Servicio ─────────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class DemoApiService {

  private readonly http = inject(HttpClient);
  private readonly supabase = inject(SupabaseService);
  private readonly base = environment.apiUrl;
  /** Un VIN registrado no cambia durante la sesión: evitar repetir la llamada
   *  al decodificador (tiene límite de 60 consultas/hora por IP). */
  private readonly vinCache = new Map<string, VehiculoDecodificado>();

  /** ID del comprador: el usuario real del registro si existe, si no el demo. */
  get idComprador(): string {
    return usuarioSesion()?.id ?? IDS_DEMO.comprador;
  }
  readonly idRepuestero = IDS_DEMO.repuestero;
  readonly idRepartidor = IDS_DEMO.repartidor;
  readonly idMecanico = IDS_DEMO.mecanico;

  /** Alta real del nuevo usuario (auth.users + profiles + vehículo de la cédula). */
  crearCuenta(dto: {
    email: string; password: string; nombre: string; apellido: string; whatsapp?: string;
    vehiculo?: {
      dominio?: string | null; marca?: string | null; modelo?: string | null; modelo_detalle?: string | null;
      tipo_carroceria?: string | null; chasis?: string | null; motor_codigo?: string | null;
    };
  }): Observable<UsuarioSesion & { phone: string | null; vehiculo: unknown }> {
    return this.http
      .post<RespuestaBackend<{ id: string; email: string; full_name: string; phone: string | null; vehiculo: unknown }>>(
        `${this.base}/auth/registro`, dto)
      .pipe(map(r => ({ id: r.data.id, email: r.data.email, nombre: r.data.full_name, phone: r.data.phone, vehiculo: r.data.vehiculo })));
  }

  solicitarPinAdminDemo(email: string): Observable<{ enviado: boolean }> {
    return this.http
      .post<RespuestaBackend<{ enviado: boolean }>>(`${this.base}/auth/admin-demo/solicitar-pin`, { email })
      .pipe(map(r => r.data));
  }

  verificarPinAdminDemo(email: string, pin: string): Observable<{ autorizado: boolean; email: string; admin_token: string }> {
    return this.http
      .post<RespuestaBackend<{ autorizado: boolean; email: string; admin_token: string }>>(`${this.base}/auth/admin-demo/verificar-pin`, { email, pin })
      .pipe(map(r => r.data));
  }

  actualizarMiStockHabilitado(storeId: string, enabled: boolean): Observable<{ inventory_enabled: boolean }> {
    return defer(() => from(this.supabase.client.auth.getSession())).pipe(
      switchMap(({ data }) => {
        const sharedDemoToken = localStorage.getItem('toolbox-admin-demo-token');
        const tabDemoToken = sessionStorage.getItem('toolbox-admin-demo-token');
        const demoToken = sharedDemoToken && sharedDemoToken !== 'undefined' && sharedDemoToken !== 'null'
          ? sharedDemoToken
          : tabDemoToken;
        const accessToken = data.session?.access_token;
        const demoTokenValido = !!demoToken && demoToken !== 'undefined' && demoToken !== 'null';
        if (sharedDemoToken && (sharedDemoToken === 'undefined' || sharedDemoToken === 'null')) {
          localStorage.removeItem('toolbox-admin-demo-token');
        }
        if (tabDemoToken && (tabDemoToken === 'undefined' || tabDemoToken === 'null')) {
          sessionStorage.removeItem('toolbox-admin-demo-token');
        }
        if (!demoTokenValido && !accessToken) {
          return throwError(() => new Error(
            'El panel muestra la sesión de administrador, pero su autorización venció. Volvé a autenticarte como administrador con el PIN enviado al correo.',
          ));
        }
        const headers: Record<string, string> = {};
        if (demoTokenValido) headers['X-Admin-Demo-Token'] = demoToken;
        if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
        return this.http
          .patch<RespuestaBackend<{ inventory_enabled: boolean }>>(
            `${this.base}/stores/${storeId}/inventory/enabled`,
            { enabled },
            { headers },
          );
      }),
      map(r => r.data),
    );
  }

  private encabezadosAdmin(): Observable<Record<string, string>> {
    return defer(() => from(this.supabase.client.auth.getSession())).pipe(
      switchMap(({ data }) => {
        const sharedDemoToken = localStorage.getItem('toolbox-admin-demo-token');
        const tabDemoToken = sessionStorage.getItem('toolbox-admin-demo-token');
        const demoToken = sharedDemoToken && sharedDemoToken !== 'undefined' && sharedDemoToken !== 'null'
          ? sharedDemoToken
          : tabDemoToken;
        const accessToken = data.session?.access_token;
        const validDemoToken = !!demoToken && demoToken !== 'undefined' && demoToken !== 'null';
        if (!validDemoToken && !accessToken) {
          return throwError(() => new Error(
            'La autorización de Administración venció. Volvé a ingresar con el PIN enviado al correo.',
          ));
        }
        const headers: Record<string, string> = {};
        if (validDemoToken) headers['X-Admin-Demo-Token'] = demoToken;
        if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
        return of(headers);
      }),
    );
  }

  generarClaveTemporalComercio(storeId: string): Observable<{
    admin_email: string;
    temporary_password: string;
    expires_at: string;
  }> {
    return this.encabezadosAdmin().pipe(
      switchMap(headers => this.http.post<RespuestaBackend<{
        admin_email: string;
        temporary_password: string;
        expires_at: string;
      }>>(`${this.base}/stores/${storeId}/access/temporary-password`, {}, { headers })),
      map(r => r.data),
    );
  }

  crearComercioAdmin(payload: {
    name: string;
    address: string;
    city: string;
    cuit: string;
    contact_name: string;
    phone: string;
    bank_alias?: string;
    bank_cbu?: string;
  }): Observable<{
    id: string;
    owner_id: string | null;
    name: string;
    address: string;
    city: string;
    status: string;
    bank_holder: string | null;
    bank_alias: string | null;
    bank_cbu: string | null;
    bank_updated_at: string | null;
    inventory_enabled: boolean;
  }> {
    return this.encabezadosAdmin().pipe(
      switchMap(headers => this.http.post<RespuestaBackend<{
        id: string;
        owner_id: string | null;
        name: string;
        address: string;
        city: string;
        status: string;
        bank_holder: string | null;
        bank_alias: string | null;
        bank_cbu: string | null;
        bank_updated_at: string | null;
        inventory_enabled: boolean;
      }>>(`${this.base}/stores`, payload, { headers })),
      map(r => r.data),
    );
  }

  ingresarComercio(storeId: string, email: string, password: string): Observable<AccesoComercioLogin> {
    return this.http.post<RespuestaBackend<AccesoComercioLogin>>(
      `${this.base}/stores/${storeId}/access/login`,
      { email, password },
    ).pipe(map(r => r.data));
  }

  cambiarClaveComercio(storeId: string, changeToken: string, newPassword: string): Observable<AccesoComercioLogin> {
    return this.http.post<RespuestaBackend<AccesoComercioLogin>>(
      `${this.base}/stores/${storeId}/access/change-password`,
      { change_token: changeToken, new_password: newPassword },
    ).pipe(map(r => r.data));
  }

  validarSesionComercio(storeId: string, token: string): Observable<AccesoComercioSesion> {
    return this.http.get<RespuestaBackend<AccesoComercioSesion>>(
      `${this.base}/stores/${storeId}/access/session`,
      { headers: { 'X-Store-Access-Token': token } },
    ).pipe(map(r => r.data));
  }

  // ── Garaje ──
  /** Último garaje real por comprador (5 s) y petición en vuelo compartida.
   *  Varias vistas piden el garaje al mismo tiempo; una sola llamada alcanza. */
  private readonly garajeCache = new Map<string, { at: number; valor: VehiculoBackend[] }>();
  private readonly garajePendiente = new Map<string, Observable<VehiculoBackend[]>>();

  garaje(ownerId: string): Observable<VehiculoBackend[]> {
    return defer(() => {
      const cache = this.garajeCache.get(ownerId);
      if (cache && Date.now() - cache.at < 5_000) return of(cache.valor);
      const pendiente = this.garajePendiente.get(ownerId);
      if (pendiente) return pendiente;
      const peticion = this.http.get<RespuestaBackend<VehiculoBackend[]>>(`${this.base}/vehicles/owner/${ownerId}`)
        .pipe(
          map(r => r.data),
          tap(v => this.garajeCache.set(ownerId, { at: Date.now(), valor: v })),
          finalize(() => this.garajePendiente.delete(ownerId)),
          share(),
        );
      this.garajePendiente.set(ownerId, peticion);
      return peticion;
    });
  }

  /** Ficha mínima del vehículo para cotizar: marca, modelo, año y motor.
   *  El backend nunca expone patente, VIN ni al dueño (no los necesita el vendedor). */
  vehiculoParaCotizar(vehicleId: string): Observable<VehiculoFichaBackend> {
    return this.http.get<RespuestaBackend<VehiculoFichaBackend>>(`${this.base}/vehicles/${vehicleId}`)
      .pipe(map(r => r.data));
  }

  altaVehiculo(dto: {
    ownerId: string; licensePlate: string; brand: string; model: string; year: number;
    vin?: string; engineDetails?: string;
  }): Observable<VehiculoBackend> {
    return this.http.post<RespuestaBackend<VehiculoBackend>>(`${this.base}/vehicles/`, dto)
      .pipe(
        map(r => r.data),
        tap(() => this.garajeCache.delete(dto.ownerId)),
      );
  }

  // ── Solicitudes de repuestos ──
  crearSolicitud(dto: {
    customerId: string; vehicleId: string; urgencyLevel?: string; isDelegated?: boolean;
    originCity?: string; mechanicId?: string; payerId?: string; receiverId?: string;
    requiresOwnerApproval?: boolean;
    items: {
      partName: string; partNumber?: string; description?: string; quantity?: number;
      samplePhotoUrl?: string; positionSide?: string; variantSpec?: string; mountingNote?: string;
    }[];
  }): Observable<SolicitudBackend> {
    return this.http.post<RespuestaBackend<SolicitudBackend>>(`${this.base}/parts-requests/`, dto)
      .pipe(map(r => r.data));
  }

  /** Todas las solicitudes OPEN_FOR_QUOTING (opcionalmente filtradas por ciudad / Ola 1-2). */
  solicitudesAbiertas(vendorCity?: string): Observable<SolicitudBackend[]> {
    const params: Record<string, string> = {};
    if (vendorCity) params['vendorCity'] = vendorCity;
    return this.http.get<RespuestaBackend<SolicitudBackend[]>>(`${this.base}/parts-requests/open`, { params })
      .pipe(map(r => r.data));
  }

  solicitudesComprador(customerId: string): Observable<SolicitudBackend[]> {
    return this.http.get<RespuestaBackend<SolicitudBackend[]>>(`${this.base}/parts-requests/customer/${customerId}`)
      .pipe(map(r => r.data));
  }

  expandirOlaSolicitud(requestId: string): Observable<SolicitudBackend> {
    return this.http.post<RespuestaBackend<SolicitudBackend>>(`${this.base}/parts-requests/${requestId}/expand-wave`, {})
      .pipe(map(r => r.data));
  }

  guardarBorradorSolicitud(requestId: string, draftPayload: Record<string, unknown>): Observable<unknown> {
    return this.http.patch<RespuestaBackend<unknown>>(`${this.base}/parts-requests/${requestId}/draft`, { draftPayload })
      .pipe(map(r => r.data));
  }

  aprobarListaMecanico(requestId: string, approved: boolean): Observable<{ id: string; status: string }> {
    return this.http.post<RespuestaBackend<{ id: string; status: string }>>(
      `${this.base}/parts-requests/${requestId}/owner-approval`, { approved })
      .pipe(map(r => r.data));
  }

  aclaraciones(requestId: string): Observable<AclaracionBackend[]> {
    return this.http.get<RespuestaBackend<AclaracionBackend[]>>(`${this.base}/parts-requests/${requestId}/clarifications`)
      .pipe(map(r => r.data));
  }

  crearAclaracion(requestId: string, dto: {
    senderRole: 'buyer' | 'mechanic' | 'vendor'; senderId?: string; questionCode: string; questionText: string;
  }): Observable<AclaracionBackend> {
    return this.http.post<RespuestaBackend<AclaracionBackend>>(`${this.base}/parts-requests/${requestId}/clarifications`, dto)
      .pipe(map(r => r.data));
  }

  responderAclaracion(clarificationId: string, dto: { answerText?: string; answerPhotoUrl?: string }): Observable<AclaracionBackend> {
    return this.http.post<RespuestaBackend<AclaracionBackend>>(
      `${this.base}/parts-requests/clarifications/${clarificationId}/answer`, dto)
      .pipe(map(r => r.data));
  }

  // ── Cotizaciones ──
  cotizacionesDeSolicitud(requestId: string): Observable<CotizacionBackend[]> {
    return this.http.get<RespuestaBackend<CotizacionBackend[]>>(`${this.base}/quotes/request/${requestId}`)
      .pipe(map(r => r.data));
  }

  /** Todas las cotizaciones del comprador en una sola consulta (refresco del panel). */
  cotizacionesDeComprador(customerId: string): Observable<CotizacionBackend[]> {
    return this.http.get<RespuestaBackend<CotizacionBackend[]>>(`${this.base}/quotes/customer/${customerId}`)
      .pipe(map(r => r.data));
  }

  misCotizaciones(vendorId: string): Observable<CotizacionBackend[]> {
    return this.http.get<RespuestaBackend<CotizacionBackend[]>>(`${this.base}/quotes/vendor/${vendorId}`)
      .pipe(map(r => r.data));
  }

  cotizar(dto: {
    partsRequestId: string; vendorId: string; totalAmount: number;
    currency?: string; validityHours?: number; notes?: string; itemPhotoUrl?: string;
    partBrand?: string; itemCondition?: string;
    packageSize?: 'standard' | 'oversized'; oversizedSurcharge?: number;
  }): Observable<CotizacionBackend> {
    return this.http.post<RespuestaBackend<CotizacionBackend>>(`${this.base}/quotes/`, dto)
      .pipe(map(r => r.data));
  }

  actualizarCotizacion(quoteId: string, dto: {
    totalAmount?: number; validityHours?: number; notes?: string;
    packageSize?: 'standard' | 'oversized'; oversizedSurcharge?: number;
  }): Observable<CotizacionBackend> {
    return this.http.patch<RespuestaBackend<CotizacionBackend>>(`${this.base}/quotes/${quoteId}`, dto)
      .pipe(map(r => r.data));
  }

  confirmarPreparacion(quoteId: string): Observable<CotizacionBackend> {
    return this.http.post<RespuestaBackend<CotizacionBackend>>(`${this.base}/quotes/${quoteId}/confirm-prep`, {})
      .pipe(map(r => r.data));
  }

  reportarQuiebreStock(quoteId: string, notes: string): Observable<CotizacionBackend> {
    return this.http.post<RespuestaBackend<CotizacionBackend>>(`${this.base}/quotes/${quoteId}/report-stock-issue`, { notes })
      .pipe(map(r => r.data));
  }

  // ── Catálogo (alimentado por las fotos de los vendedores) ──
  catalogo(q: string): Observable<ParteCatalogoBackend[]> {
    return this.http.get<RespuestaBackend<ParteCatalogoBackend[]>>(`${this.base}/catalog/`, { params: { q } })
      .pipe(map(r => r.data));
  }

  // ── Catálogo inteligente ──
  taxonomy(engineFamily?: string): Observable<CategoriaTaxonomia[]> {
    const params = engineFamily ? { engine_family: engineFamily } : undefined;
    return this.http.get<RespuestaBackend<CategoriaTaxonomia[]>>(`${this.base}/catalog/taxonomy`, { params })
      .pipe(map(r => r.data));
  }

  decodeVehiculo(vin: string, engineNumber?: string): Observable<VehiculoDecodificado> {
    const params: Record<string, string> = { vin };
    if (engineNumber) params['engine_number'] = engineNumber;
    return this.http.get<RespuestaBackend<VehiculoDecodificado>>(`${this.base}/catalog/decode`, { params })
      .pipe(map(r => r.data));
  }

  /** VIN -> vehículo: WMI Mercosur local + VPIC/NHTSA (oficial, gratuito, sin key). */
  decodeVin(vin: string, engineNumber?: string): Observable<VehiculoDecodificado> {
    const params: Record<string, string> = { vin };
    if (engineNumber) params['engine_number'] = engineNumber;
    const key = `${vin}|${engineNumber ?? ''}`;
    const cached = this.vinCache.get(key);
    if (cached) return of(cached);
    return this.http.get<RespuestaBackend<VehiculoDecodificado>>(`${this.base}/catalog/vin`, { params })
      .pipe(
        map(r => r.data),
        tap(data => this.vinCache.set(key, data)),
      );
  }

  buscarHibrido(q: string, opts: { vin?: string; engineNumber?: string; position?: string; limit?: number } = {}): Observable<BusquedaHibridaRespuesta> {
    const params: Record<string, string> = { q };
    if (opts.vin) params['vin'] = opts.vin;
    if (opts.engineNumber) params['engine_number'] = opts.engineNumber;
    if (opts.position) params['position'] = opts.position;
    if (opts.limit) params['limit'] = String(opts.limit);
    return this.http.get<RespuestaBackend<BusquedaHibridaRespuesta>>(`${this.base}/catalog/search`, { params })
      .pipe(map(r => r.data));
  }

  /** Motor de reglas: mismo buscador real, con análisis y variantes canónicas.
   *  Si el backend no tiene el endpoint, el servicio de catálogo cae al clásico. */
  buscarInteligente(q: string, opts: {
    vin?: string; engineNumber?: string; position?: string; limit?: number;
    brand?: string; model?: string; userType?: 'buyer' | 'mechanic';
  } = {}): Observable<BusquedaInteligenteRespuesta> {
    const params: Record<string, string> = { q };
    if (opts.vin) params['vin'] = opts.vin;
    if (opts.engineNumber) params['engine_number'] = opts.engineNumber;
    if (opts.position) params['position'] = opts.position;
    if (opts.brand) params['brand'] = opts.brand;
    if (opts.model) params['model'] = opts.model;
    if (opts.userType) params['user_type'] = opts.userType;
    if (opts.limit) params['limit'] = String(opts.limit);
    return this.http.get<RespuestaBackend<BusquedaInteligenteRespuesta>>(`${this.base}/catalog/smart-search`, { params })
      .pipe(map(r => r.data));
  }

  // ── Fotos (Supabase Storage vía backend) ──
  /** `kind=part`: foto pública (escaneada contra teléfonos/enlaces).
   *  `kind=proof`: comprobante privado (solo se limpian metadatos). */
  subirFoto(file: File, kind: 'part' | 'proof' = 'part'): Observable<string> {
    const form = new FormData();
    form.append('file', file);
    form.append('kind', kind);
    return this.http.post<RespuestaBackend<{ url: string; path: string }>>(`${this.base}/uploads/photo`, form)
      .pipe(
        map(r => r.data.url),
        tap({
          next: (url) => console.log(`[DemoApi] Foto subida exitosamente: ${url}`),
          error: (err) => {
            console.error('[DemoApi] Error al subir foto:', err);
            if (err.error instanceof ErrorEvent) {
              console.error('[DemoApi] Error del lado del cliente:', err.error.message);
            } else {
              console.error(`[DemoApi] Código de error del servidor: ${err.status}, body:`, err.error);
            }
          }
        })
      );
  }

  /** Igual que `subirFoto` pero informa el avance real de los bytes enviados.
   *  Usa XMLHttpRequest porque el backend HTTP de Angular 22 es fetch y no
   *  emite progreso de subida. El 100% significa "enviado": el backend todavía
   *  limpia metadatos y escanea la imagen antes de devolver la URL, por eso la
   *  pantalla muestra "Procesando…" hasta que llega la respuesta. */
  subirFotoConProgreso(file: File, kind: 'part' | 'proof' = 'part'): Observable<EventoSubidaFoto> {
    return new Observable<EventoSubidaFoto>(suscriptor => {
      const form = new FormData();
      form.append('file', file);
      form.append('kind', kind);

      let xhr: XMLHttpRequest | null = null;
      let cancelado = false;

      this.supabase.client.auth.getSession()
        .then(({ data }) => {
          if (cancelado) return;
          xhr = new XMLHttpRequest();
          xhr.open('POST', `${this.base}/uploads/photo`, true);
          const token = data.session?.access_token;
          if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

          xhr.upload.onprogress = e => {
            if (cancelado) return;
            const total = e.lengthComputable && e.total > 0 ? e.total : file.size + 512;
            const porcentaje = Math.max(0, Math.min(100, Math.round((e.loaded / total) * 100)));
            suscriptor.next({ tipo: 'progreso', porcentaje });
          };

          xhr.onload = () => {
            if (cancelado) return;
            let cuerpo: unknown = null;
            try { cuerpo = JSON.parse(xhr?.responseText || 'null'); } catch { cuerpo = null; }
            const url = (cuerpo as { data?: { url?: string } } | null)?.data?.url;
            if (xhr && xhr.status >= 200 && xhr.status < 300 && url) {
              suscriptor.next({ tipo: 'listo', url });
              suscriptor.complete();
              return;
            }
            suscriptor.error(new Error(this.mensajeErrorSubida(cuerpo, xhr?.status ?? 0)));
          };
          xhr.onerror = () => {
            if (!cancelado) suscriptor.error(new Error('No pudimos conectar con el servidor. Revisá tu conexión.'));
          };
          xhr.ontimeout = () => {
            if (!cancelado) suscriptor.error(new Error('La subida tardó demasiado. Probá de nuevo.'));
          };
          xhr.onabort = () => { if (!cancelado) suscriptor.complete(); };
          xhr.send(form);
        })
        .catch(err => {
          if (!cancelado) suscriptor.error(err instanceof Error ? err : new Error(String(err)));
        });

      return () => { cancelado = true; xhr?.abort(); };
    });
  }

  private mensajeErrorSubida(cuerpo: unknown, status: number): string {
    const detalle = (cuerpo as { detail?: unknown } | null)?.detail;
    if (typeof detalle === 'string' && detalle.trim()) return detalle;
    if (detalle && typeof detalle === 'object') {
      const mensaje = (detalle as { message?: string }).message;
      if (mensaje) return mensaje;
    }
    if (status === 401 || status === 403) return 'Tu sesión venció. Volvé a entrar e intentá de nuevo.';
    return status ? `No se pudo subir la foto (error ${status}).` : 'No se pudo subir la foto.';
  }

  // ── Órdenes (aceptar cotización → pedido → pago) ──
  aceptarCotizacion(quoteId: string, buyerId: string): Observable<PedidoBackend> {
    return this.http.post<RespuestaBackend<PedidoBackend>>(`${this.base}/orders/`, { quoteId, buyerId })
      .pipe(map(r => r.data));
  }

  // marcarPagado() eliminado: el pago solo lo aprueba el administrador
  // (POST /proofs/{id}/verify). /orders/{id}/mark-paid responde 403.

  pedidos(buyerId: string): Observable<PedidoBackend[]> {
    return this.http.get<RespuestaBackend<PedidoBackend[]>>(`${this.base}/orders/buyer/${buyerId}`)
      .pipe(map(r => r.data));
  }

  // ── Comprobantes, verificación y tanda ──
  subirComprobante(dto: {
    orderId: string; proofUrl: string; amount: number; reference?: string;
    deliveryCity?: string; uploadedBy?: string;
  }): Observable<ComprobanteBackend> {
    return this.http.post<RespuestaBackend<ComprobanteBackend>>(`${this.base}/payments/proofs`, dto)
      .pipe(map(r => r.data));
  }

  comprobantesPendientes(): Observable<PagoPendienteBackend[]> {
    return this.http.get<RespuestaBackend<PagoPendienteBackend[]>>(`${this.base}/payments/proofs/pending`)
      .pipe(map(r => r.data));
  }

  /** Notificaciones del comprador: pago acreditado (tanda mañana/tarde) y rechazos. */
  notificacionesComprador(buyerId: string): Observable<NotificacionBackend[]> {
    return this.http
      .get<RespuestaBackend<NotificacionBackend[]>>(`${this.base}/payments/notifications?buyerId=${encodeURIComponent(buyerId)}`)
      .pipe(map(r => r.data));
  }

  verificarComprobante(proofId: string, dto: { approved: boolean; reason?: string; adminId?: string }) {
    return this.http
      .post<RespuestaBackend<{ proof: ComprobanteBackend; batch: unknown }>>(
        `${this.base}/payments/proofs/${proofId}/verify`, dto)
      .pipe(map(r => r.data));
  }

  lineaDeTiempo(orderId: string): Observable<EventoOrdenBackend[]> {
    return this.http.get<RespuestaBackend<EventoOrdenBackend[]>>(`${this.base}/payments/orders/${orderId}/timeline`)
      .pipe(map(r => r.data));
  }

  proximoCorte(city: string): Observable<CorteBackend> {
    return this.http.get<RespuestaBackend<CorteBackend>>(`${this.base}/logistics/cutoff`, { params: { city } })
      .pipe(map(r => r.data));
  }

  /** Guarda titular / alias / CBU de la tienda (Liquidaciones) en public.stores. */
  guardarDatosTransferencia(
    storeId: string,
    datos: { holder: string; alias: string; cbu: string },
  ): Observable<DatosTransferenciaBackend> {
    return this.http
      .put<RespuestaBackend<DatosTransferenciaBackend>>(`${this.base}/stores/${storeId}/bank-data`, datos)
      .pipe(map(r => r.data));
  }

  arancel(origin: string, destination: string, weightKg = 1): Observable<ArancelBackend> {
    return this.http.get<RespuestaBackend<ArancelBackend>>(`${this.base}/logistics/tariff`, {
      params: { origin, destination, weightKg: String(weightKg) },
    }).pipe(map(r => r.data));
  }

  tandas(city?: string, date?: string): Observable<TandaBackend[]> {
    const params: Record<string, string> = {};
    if (city) params['city'] = city;
    if (date) params['date'] = date;
    return this.http.get<RespuestaBackend<TandaBackend[]>>(`${this.base}/logistics/batches`, { params })
      .pipe(map(r => r.data));
  }

  // ── Reparto: hoja de ruta, 3 tramos e incidentes ──
  hojaDeRuta(filtros: { courierId?: string; batchId?: string; status?: string } = {}): Observable<TramoEnvioBackend[]> {
    const params: Record<string, string> = {};
    if (filtros.courierId) params['courierId'] = filtros.courierId;
    if (filtros.batchId) params['batchId'] = filtros.batchId;
    if (filtros.status) params['status'] = filtros.status;
    return this.http.get<RespuestaBackend<TramoEnvioBackend[]>>(`${this.base}/logistics/routes`, { params })
      .pipe(map(r => r.data));
  }

  /** Tramos logísticos reales de un pedido (seguyimiento en vivo del comprador). */
  tramosDePedido(orderId: string): Observable<TramoEnvioBackend[]> {
    return this.http.get<RespuestaBackend<TramoEnvioBackend[]>>(`${this.base}/logistics/routes`, { params: { orderId } })
      .pipe(map(r => r.data));
  }

  /** Crea si no existen los tramos reales del pedido: retiro → interurbano → entrega. */
  asegurarTramos(dto: { orderId: string; originCity?: string; destinationCity: string }): Observable<TramoEnvioBackend[]> {
    return this.http.post<RespuestaBackend<TramoEnvioBackend[]>>(`${this.base}/logistics/legs/ensure`, {
      orderId: dto.orderId,
      originCity: dto.originCity ?? 'Trelew',
      destinationCity: dto.destinationCity,
    }).pipe(map(r => r.data));
  }

  chequeoOrigen(legId: string, dto: { ok: boolean; photoUrl?: string; discrepancyReason?: string }): Observable<TramoEnvioBackend> {
    return this.http.post<RespuestaBackend<TramoEnvioBackend>>(`${this.base}/logistics/legs/${legId}/origin-check`, dto)
      .pipe(map(r => r.data));
  }

  marcarArriboCiudad(legId: string): Observable<TramoEnvioBackend> {
    return this.http.post<RespuestaBackend<TramoEnvioBackend>>(`${this.base}/logistics/legs/${legId}/arrived-city`, {})
      .pipe(map(r => r.data));
  }

  marcarLlegadaPuerta(legId: string): Observable<TramoEnvioBackend> {
    return this.http.post<RespuestaBackend<TramoEnvioBackend>>(`${this.base}/logistics/legs/${legId}/door-arrived`, {})
      .pipe(map(r => r.data));
  }

  entregarSinDevolucion(legId: string, dto: { photoUrl: string; noReturnConfirmed: boolean; notes?: string }): Observable<TramoEnvioBackend> {
    return this.http.post<RespuestaBackend<TramoEnvioBackend>>(`${this.base}/logistics/legs/${legId}/deliver`, dto)
      .pipe(map(r => r.data));
  }

  reportarIncidente(dto: {
    legId?: string; batchId?: string; orderId?: string; courierId?: string;
    incidentType: 'crash' | 'robbery' | 'breakdown' | 'door_absent' | 'store_closed';
    photoUrl?: string; notes?: string;
  }): Observable<IncidenteRepartoBackend> {
    return this.http.post<RespuestaBackend<IncidenteRepartoBackend>>(`${this.base}/logistics/incidents`, dto)
      .pipe(map(r => r.data));
  }

  incidentesReparto(): Observable<IncidenteRepartoBackend[]> {
    return this.http.get<RespuestaBackend<IncidenteRepartoBackend[]>>(`${this.base}/logistics/incidents`)
      .pipe(map(r => r.data));
  }

  autorizarReceptor(orderId: string, dto: { name: string; dni: string }): Observable<unknown> {
    return this.http.post<RespuestaBackend<unknown>>(`${this.base}/logistics/orders/${orderId}/authorized-receiver`, dto)
      .pipe(map(r => r.data));
  }

  overrideTanda(batchId: string, dto: { status: 'open' | 'closed' | 'dispatched' | 'frozen'; reason: string }): Observable<TandaBackend> {
    return this.http.post<RespuestaBackend<TandaBackend>>(`${this.base}/logistics/batches/${batchId}/override`, dto)
      .pipe(map(r => r.data));
  }

  // ── Gobierno, parámetros dinámicos, auditoría y telemetría (#38, #50–#53) ──
  parametrosOperativos(): Observable<ParametroAdminBackend[]> {
    return this.http.get<RespuestaBackend<ParametroAdminBackend[]>>(`${this.base}/governance/settings`)
      .pipe(map(r => r.data));
  }

  guardarParametro(key: string, value: unknown): Observable<ParametroAdminBackend> {
    return this.http.put<RespuestaBackend<ParametroAdminBackend>>(`${this.base}/governance/settings/${key}`, {
      valueJson: { value },
    }).pipe(map(r => r.data));
  }

  arancelesAdmin(): Observable<{ id: string; origin_city: string; destination_city: string; base_fare: number; per_kg: number; estimated_hours: number }[]> {
    return this.http.get<RespuestaBackend<{ id: string; origin_city: string; destination_city: string; base_fare: number; per_kg: number; estimated_hours: number }[]>>(`${this.base}/governance/tariffs`)
      .pipe(map(r => r.data));
  }

  actualizarArancel(tariffId: string, dto: { baseFare: number; perKg: number; estimatedHours: number }): Observable<unknown> {
    return this.http.put<RespuestaBackend<unknown>>(`${this.base}/governance/tariffs/${tariffId}`, dto)
      .pipe(map(r => r.data));
  }

  auditoriaAdmin(): Observable<{ logs: unknown[]; incidents: IncidenteRepartoBackend[]; temporaryProfiles: unknown[] }> {
    return this.http.get<RespuestaBackend<{ logs: unknown[]; incidents: IncidenteRepartoBackend[]; temporaryProfiles: unknown[] }>>(`${this.base}/governance/audit`)
      .pipe(map(r => r.data));
  }

  registrarSancion(dto: { eventType: string; actorId?: string; actorRole?: string; severity: 'info' | 'warning' | 'critical'; detail: Record<string, unknown> }): Observable<unknown> {
    return this.http.post<RespuestaBackend<unknown>>(`${this.base}/governance/audit/sanctions`, dto)
      .pipe(map(r => r.data));
  }

  metricasAdmin(): Observable<MetricasAdminBackend> {
    return this.http.get<RespuestaBackend<MetricasAdminBackend>>(`${this.base}/governance/metrics`)
      .pipe(map(r => r.data));
  }

  liquidacionesAdmin(): Observable<LiquidacionAdminBackend[]> {
    return this.http.get<RespuestaBackend<LiquidacionAdminBackend[]>>(`${this.base}/governance/settlements`)
      .pipe(map(r => r.data));
  }

  generarLiquidacion(dto: { vendorId: string; periodLabel: string; commissionPct?: number }): Observable<LiquidacionAdminBackend> {
    return this.http.post<RespuestaBackend<LiquidacionAdminBackend>>(`${this.base}/governance/settlements/generate`, dto)
      .pipe(map(r => r.data));
  }

  // ── Reembolsos y saldos a favor ──
  crearReembolso(dto: {
    orderId: string; buyerId?: string; resolutionType: 'refund_transfer' | 'store_credit';
    reason: 'stock_break' | 'no_offers' | 'overpayment' | 'discrepancy' | 'cancelled';
    amount: number; notes?: string;
  }): Observable<ReembolsoBackend> {
    return this.http.post<RespuestaBackend<ReembolsoBackend>>(`${this.base}/payments/refunds`, dto)
      .pipe(map(r => r.data));
  }

  reembolsosPendientes(): Observable<ReembolsoBackend[]> {
    return this.http.get<RespuestaBackend<ReembolsoBackend[]>>(`${this.base}/payments/refunds/pending`)
      .pipe(map(r => r.data));
  }

  resolverReembolso(refundId: string, dto: {
    status: 'approved' | 'rejected' | 'completed'; proofUrl?: string; notes?: string;
  }): Observable<ReembolsoBackend> {
    return this.http.post<RespuestaBackend<ReembolsoBackend>>(`${this.base}/payments/refunds/${refundId}/resolve`, dto)
      .pipe(map(r => r.data));
  }

  // ── Mecánicos habilitados, permisos y alta temporal ──
  mecanicos(): Observable<MecanicoBackend[]> {
    return this.http.get<RespuestaBackend<MecanicoBackend[]>>(`${this.base}/mechanics/`)
      .pipe(map(r => r.data));
  }

  crearMecanico(dto: {
    email: string; password: string; fullName: string; businessName?: string; phone?: string; city?: string;
  }): Observable<MecanicoBackend> {
    return this.http.post<RespuestaBackend<MecanicoBackend>>(`${this.base}/mechanics/`, dto)
      .pipe(map(r => r.data));
  }

  autorizacionesMecanico(filtros: { ownerId?: string; mechanicId?: string; vehicleId?: string } = {}): Observable<AutorizacionMecanicoBackend[]> {
    const params: Record<string, string> = {};
    if (filtros.ownerId) params['ownerId'] = filtros.ownerId;
    if (filtros.mechanicId) params['mechanicId'] = filtros.mechanicId;
    if (filtros.vehicleId) params['vehicleId'] = filtros.vehicleId;
    return this.http.get<RespuestaBackend<AutorizacionMecanicoBackend[]>>(`${this.base}/mechanics/authorizations`, { params })
      .pipe(map(r => r.data));
  }

  otorgarAutorizacion(dto: { vehicleId: string; ownerId?: string; mechanicId: string; hours?: number }): Observable<AutorizacionMecanicoBackend> {
    return this.http.post<RespuestaBackend<AutorizacionMecanicoBackend>>(`${this.base}/mechanics/authorizations`, dto)
      .pipe(map(r => r.data));
  }

  revocarAutorizacion(authId: string, ownerId?: string): Observable<AutorizacionMecanicoBackend> {
    const params: Record<string, string> = ownerId ? { ownerId } : {};
    return this.http.post<RespuestaBackend<AutorizacionMecanicoBackend>>(`${this.base}/mechanics/authorizations/${authId}/revoke`, {}, { params })
      .pipe(map(r => r.data));
  }

  altaTemporalVehiculo(dto: {
    mechanicId?: string; ownerName: string; ownerPhone?: string; city?: string;
    licensePlate: string; brand: string; model: string; year: number;
    vin?: string; engineDetails?: string; greenCardUrl?: string; hours?: number;
  }): Observable<{ owner: unknown; vehicle: VehiculoBackend; authorization: AutorizacionMecanicoBackend }> {
    return this.http.post<RespuestaBackend<{ owner: unknown; vehicle: VehiculoBackend; authorization: AutorizacionMecanicoBackend }>>(
      `${this.base}/mechanics/temporary-vehicles`, dto)
      .pipe(map(r => r.data));
  }

  /** Crea un token de acceso de 48h y deja el aviso dentro del panel. */
  delegar(dto: {
    partsRequestId: string; mechanicName: string; mechanicPhone: string; durationHours?: number;
  }): Observable<DelegacionBackend> {
    return this.http.post<RespuestaBackend<DelegacionBackend>>(`${this.base}/delegations/delegate`, dto)
      .pipe(map(r => r.data));
  }

  /** Datos técnicos extraídos por visión (OpenRouter) desde la foto de la Cédula Verde DNRPA. */
  extraerCedula(file: File): Observable<CedulaExtraidaBackend & { warnings?: string[] }> {
    const form = new FormData();
    form.append('file', file);
    return this.http
      .post<RespuestaBackend<CedulaExtraidaBackend> & { warnings?: string[] }>(`${this.base}/cedulas/extraer`, form)
      .pipe(map(r => ({ ...r.data, warnings: r.warnings ?? [] })));
  }
}
