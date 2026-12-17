import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { RolBadgeComponent } from '../rol-badge.component';
import { AdminPagosComponent } from './admin-pagos.component';
import { SupabaseService, type TiendaHabilitada } from '../../application/services/supabase.service';
import { DemoApiService, usuarioSesion } from '../../application/services/demo-api.service';
import * as L from 'leaflet';
import { HeatLayer } from 'leaflet.heat';

// ── Tipos ──
type Vista = 'dashboard' | 'demanda' | 'comercios' | 'cobertura' | 'incompatibilidades' | 'solicitudes' | 'facturacion' | 'usuarios' | 'logistica' | 'pagos';
type CiudadKey = 'trelew' | 'madryn' | 'comodoro' | 'rawson' | 'neuquen';

interface CiudadInfo { label: string; pill: string; radio: string; }
const CIUDADES: Record<CiudadKey, CiudadInfo> = {
  trelew:   { label: 'Trelew (Chubut)',            pill: 'bg-amber-400/20 text-amber-300',    radio: 'Radio 12 km' },
  madryn:   { label: 'Puerto Madryn (Chubut)',     pill: 'bg-cyan-400/20 text-cyan-300',      radio: 'Radio 15 km' },
  comodoro: { label: 'Comodoro Rivadavia (Chubut)',pill: 'bg-emerald-400/20 text-emerald-300',radio: 'Radio 20 km' },
  rawson:   { label: 'Rawson (Chubut)',            pill: 'bg-indigo-400/20 text-indigo-300',  radio: 'Radio 10 km' },
  neuquen:  { label: 'Neuquén Capital',            pill: 'bg-rose-400/20 text-rose-300',      radio: 'Radio 25 km' },
};

interface Comercio {
  id: number;
  nombre: string;
  direccion: string;
  titular: string;
  cuit: string;
  aliasCuenta: string;
  cbu: string;
  ciudad: CiudadKey;
  radio: string;
  estado: 'Activo · En Línea' | 'Activo' | 'Suspendido';
  tiempoRespuesta: string;
  winRate: string;
}

interface DemandaItem {
  repuesto: string;
  marcas: string;
  categoria: string;
  categoriaClase: string;
  vehiculo: string;
  tipo: 'Auto' | 'Camioneta';
  pedidos: number;
  precio: string;
}

// ── Datos iniciales (muestra) ──
const COMERCIOS_INICIALES: Comercio[] = [
  { id: 1, nombre: 'Repuestos Centro Trelew', direccion: 'San Martín 450', titular: 'Carlos M.', cuit: '30-68492019-3', aliasCuenta: 'repuestos.centro.trelew', cbu: '0110684930190043185201', ciudad: 'trelew', radio: '12 km (Motos locales)', estado: 'Activo · En Línea', tiempoRespuesta: '~3.5 min', winRate: '78% (38/52)' },
  { id: 2, nombre: 'Distribuidora Chubut Autopartes', direccion: 'Pellegrini 1100', titular: 'Marcos V.', cuit: '30-71234600-1', aliasCuenta: 'chubut.autopartes', cbu: '0110712346010023641502', ciudad: 'trelew', radio: '12 km (Zona Centro)', estado: 'Activo', tiempoRespuesta: '~6.8 min', winRate: '61% (22/36)' },
  { id: 3, nombre: 'Madryn Frenos & Embragues', direccion: 'Av. Gales 820', titular: 'Gustavo P.', cuit: '30-71284910-4', aliasCuenta: 'madryn.frenos', cbu: '0020712849104001255870', ciudad: 'madryn', radio: '15 km (Parque Ind. + Centro)', estado: 'Activo · En Línea', tiempoRespuesta: '~2.9 min', winRate: '84% (42/50)' },
  { id: 4, nombre: 'Comodoro Diésel & Camionetas 4x4', direccion: 'Av. Yrigoyen 2400', titular: 'Javier B.', cuit: '33-69812450-9', aliasCuenta: 'comodoro.diesel4x4', cbu: '0150698124509003489210', ciudad: 'comodoro', radio: '20 km (Zona Norte/Sur)', estado: 'Activo', tiempoRespuesta: '~4.2 min', winRate: '72% (31/43)' },
  { id: 5, nombre: 'Autopartes Rawson Costa', direccion: 'Mariano Moreno 310', titular: 'Esteban F.', cuit: '20-25418902-3', aliasCuenta: 'rawson.costa', cbu: '0110254189021001845560', ciudad: 'rawson', radio: '10 km (Conexión Playa Unión)', estado: 'Activo', tiempoRespuesta: '~3.8 min', winRate: '69% (18/26)' },
  { id: 6, nombre: 'Distribuidora Alto Valle Repuestos', direccion: 'Ruta 22 Km 1215', titular: 'Héctor R.', cuit: '30-65231940-2', aliasCuenta: 'altovalle.rep', cbu: '0110652319402002978310', ciudad: 'neuquen', radio: '25 km (Neuquén + Cipolletti)', estado: 'Activo', tiempoRespuesta: '~5.1 min', winRate: '75% (24/32)' },
];

const DEMANDA_INICIAL: DemandaItem[] = [
  { repuesto: 'Kit de Embrague (Placa, Disco y Crapodina)', marcas: 'Marcas más buscadas: Valeo / Luk', categoria: 'Transmisión', categoriaClase: 'bg-cyan-400/20 text-cyan-300', vehiculo: 'Toyota Hilux 2.8 / 3.0 D-4D', tipo: 'Camioneta', pedidos: 54, precio: '$ 168.000' },
  { repuesto: 'Pastillas de Freno Delanteras (Pinza Teves)', marcas: 'Marcas más buscadas: Fras-le / Bosch', categoria: 'Frenos', categoriaClase: 'bg-emerald-400/20 text-emerald-300', vehiculo: 'Volkswagen Gol Trend / Power 1.6', tipo: 'Auto', pedidos: 48, precio: '$ 19.500' },
  { repuesto: 'Amortiguadores Delanteros Reforzados', marcas: 'Marcas más buscadas: Monroe / Fric-Rot', categoria: 'Suspensión', categoriaClase: 'bg-purple-400/20 text-purple-300', vehiculo: 'Ford Ranger 2.2 / 3.2 TDCi', tipo: 'Camioneta', pedidos: 42, precio: '$ 88.000' },
  { repuesto: 'Bomba de Agua con turbina metálica', marcas: 'Marcas más buscadas: Dolz / SKF', categoria: 'Motor', categoriaClase: 'bg-rose-400/20 text-rose-300', vehiculo: 'VW Passat Sedán / Vento 2.0 TDI', tipo: 'Auto', pedidos: 36, precio: '$ 34.000' },
  { repuesto: 'Kit de Distribución con Bomba y Tensores', marcas: 'Marcas más buscadas: Gates / Continental', categoria: 'Motor', categoriaClase: 'bg-rose-400/20 text-rose-300', vehiculo: 'Volkswagen Amarok 2.0 BiTDI', tipo: 'Camioneta', pedidos: 31, precio: '$ 124.000' },
  { repuesto: 'Kit de Filtros (Aceite, Aire y Habitáculo)', marcas: 'Marcas más buscadas: Mann Filter / Wega', categoria: 'Service', categoriaClase: 'bg-amber-400/20 text-amber-300', vehiculo: 'Peugeot 208 1.6 16V / 1.2', tipo: 'Auto', pedidos: 29, precio: '$ 28.500' },
];

@Component({
  selector: 'app-panel-admin',
  standalone: true,
  imports: [FormsModule, RolBadgeComponent, AdminPagosComponent],
  templateUrl: './panel-admin.component.html',
  styleUrl: './panel-admin.component.css',
})
export class PanelAdminComponent implements OnDestroy {

  private readonly router = inject(Router);
  private readonly sb = inject(SupabaseService);
  private readonly api = inject(DemoApiService);

  // ── Datos de transferencia REALES (public.stores): los carga cada vendedor
  //    desde su panel y el admin los usa para transferir / comprar repuestos ──
  tiendasReales = signal<TiendaHabilitada[]>([]);
  tiendasCargando = signal(true);
  tiendaCopiada = signal<string | null>(null);
  stockHabilitando = signal<string | null>(null);
  tiendaAcceso = signal<TiendaHabilitada | null>(null);
  accesoModalAbierto = signal(false);
  accesoPaso = signal<'emitir' | 'ingresar' | 'cambiar'>('ingresar');
  accesoCargando = signal(false);
  accesoError = signal('');
  claveTemporal = signal('');
  claveTemporalVence = signal('');
  correoAdministrador = signal('');
  credencialesTemporales = signal<Record<string, { email: string; password: string; expiresAt: string }>>({});
  accesoEmail = '';
  accesoPassword = '';
  nuevaClave = '';
  confirmarNuevaClave = '';
  private tokenCambioClave = '';

  constructor() {
    const lsEmail = typeof window !== 'undefined'
      ? (localStorage.getItem('toolbox-admin-demo-email') || sessionStorage.getItem('toolbox-admin-demo-email') || '')
      : '';
    this.correoAdministrador.set(
      usuarioSesion()?.email
      || lsEmail,
    );
    if (!this.correoAdministrador()) {
      void this.sb.usuarioActual().then(user => {
        if (user?.email) this.correoAdministrador.set(user.email);
      }).catch(() => {
        this.accesoError.set('No se pudo obtener el correo de Administración.');
      });
    }
    this.sb.tiendasAprobadas()
      .then(lista => { this.tiendasReales.set(lista); this.tiendasCargando.set(false); })
      .catch(() => { this.tiendasCargando.set(false); });
  }

  /** Copia titular + alias + CBU de una tienda REAL al portapapeles. */
  async copiarTiendaReal(t: TiendaHabilitada): Promise<void> {
    if (!t.bank_alias && !t.bank_cbu) {
      this.mostrarToast(`"${t.name}" todavía no cargó sus datos de transferencia (los carga el vendedor en Liquidaciones).`);
      return;
    }
    const texto = `Tienda: ${t.name} (${t.city})\nTitular: ${t.bank_holder || '—'}\nAlias: ${t.bank_alias || '—'}\nCBU: ${t.bank_cbu || '—'}`;
    try {
      await navigator.clipboard.writeText(texto);
      this.tiendaCopiada.set(t.id);
      setTimeout(() => this.tiendaCopiada.set(null), 2000);
      this.mostrarToast(`Datos de transferencia de "${t.name}" copiados (alias + CBU).`);
    } catch {
      this.mostrarToast(`No pude acceder al portapapeles. Alias: ${t.bank_alias ?? '—'} · CBU: ${t.bank_cbu ?? '—'}`);
    }
  }

  alternarMiStock(t: TiendaHabilitada): void {
    if (this.stockHabilitando()) return;
    this.stockHabilitando.set(t.id);
    const enabled = !t.inventory_enabled;
    this.api.actualizarMiStockHabilitado(t.id, enabled).subscribe({
      next: () => {
        this.tiendasReales.update(stores => stores.map(store =>
          store.id === t.id ? { ...store, inventory_enabled: enabled } : store,
        ));
        this.mostrarToast(
          enabled ? `Mi Stock habilitado para "${t.name}".` : `Mi Stock deshabilitado para "${t.name}".`,
        );
        this.stockHabilitando.set(null);
      },
      error: err => {
        this.mostrarToast(err?.error?.detail ?? err?.message ?? 'No se pudo actualizar Mi Stock. Volvé a ingresar como administrador e intentá otra vez.');
        this.stockHabilitando.set(null);
      },
    });
  }

  generarClaveTemporalComercio(t: TiendaHabilitada): void {
    const confirmado = window.confirm(
      `¿Emitir una nueva contraseña temporal para "${t.name}"? La contraseña anterior dejará de funcionar y se cerrarán las sesiones activas de este comercio.`,
    );
    if (!confirmado || this.accesoCargando()) return;
    this.accesoCargando.set(true);
    this.accesoError.set('');
    this.api.generarClaveTemporalComercio(t.id).subscribe({
      next: result => {
        this.correoAdministrador.set(result.admin_email);
        this.credencialesTemporales.update(credentials => ({
          ...credentials,
          [t.id]: {
            email: result.admin_email,
            password: result.temporary_password,
            expiresAt: result.expires_at,
          },
        }));
        this.tiendaAcceso.set(t);
        this.accesoEmail = result.admin_email;
        this.claveTemporal.set(result.temporary_password);
        this.claveTemporalVence.set(result.expires_at);
        this.accesoPaso.set('emitir');
        this.accesoModalAbierto.set(true);
        this.accesoCargando.set(false);
      },
      error: error => {
        this.mostrarToast(error?.error?.detail ?? error?.message ?? 'No se pudo emitir la contraseña temporal.');
        this.accesoCargando.set(false);
      },
    });
  }

  async copiarClaveTemporalTienda(storeId: string): Promise<void> {
    const credential = this.credencialesTemporales()[storeId];
    if (!credential) return;
    try {
      await navigator.clipboard.writeText(credential.password);
      this.mostrarToast('Contraseña temporal copiada.');
    } catch {
      this.mostrarToast('No se pudo copiar. Seleccioná la contraseña en la tabla y guardala.');
    }
  }

  abrirIngresoComercio(t: TiendaHabilitada): void {
    this.tiendaAcceso.set(t);
    this.accesoEmail = this.credencialesTemporales()[t.id]?.email
      || this.correoAdministrador()
      || usuarioSesion()?.email
      || localStorage.getItem('toolbox-admin-demo-email')
      || sessionStorage.getItem('toolbox-admin-demo-email')
      || '';
    this.accesoPassword = '';
    this.nuevaClave = '';
    this.confirmarNuevaClave = '';
    this.accesoError.set('');
    this.accesoPaso.set('ingresar');
    this.accesoModalAbierto.set(true);
    if (!this.accesoEmail) {
      void this.sb.usuarioActual().then(user => {
        if (user?.email) {
          this.correoAdministrador.set(user.email);
          if (this.accesoModalAbierto()) this.accesoEmail = user.email;
        }
      }).catch(() => {
        this.accesoError.set('No se pudo obtener el correo de la sesión. Ingresalo manualmente.');
      });
    }
  }

  enviarIngresoComercio(): void {
    const tienda = this.tiendaAcceso();
    if (!tienda || this.accesoCargando()) return;
    this.accesoCargando.set(true);
    this.accesoError.set('');
    this.api.ingresarComercio(tienda.id, this.accesoEmail.trim(), this.accesoPassword).subscribe({
      next: result => {
        this.accesoCargando.set(false);
        if (result.must_change_password) {
          this.tokenCambioClave = result.change_token ?? '';
          if (!this.tokenCambioClave) {
            this.accesoError.set('El servidor no inició el cambio obligatorio de contraseña.');
            return;
          }
          this.accesoPaso.set('cambiar');
          this.accesoPassword = '';
          return;
        }
        this.entrarAlPanelComercio(result.store_id, result.store_access_token);
      },
      error: error => {
        this.accesoError.set(error?.error?.detail ?? error?.message ?? 'No se pudo iniciar sesión en el comercio.');
        this.accesoCargando.set(false);
      },
    });
  }

  guardarNuevaClaveComercio(): void {
    const tienda = this.tiendaAcceso();
    if (!tienda || this.accesoCargando()) return;
    if (this.nuevaClave.length < 12) {
      this.accesoError.set('La nueva contraseña debe tener al menos 12 caracteres.');
      return;
    }
    if (this.nuevaClave !== this.confirmarNuevaClave) {
      this.accesoError.set('Las contraseñas no coinciden.');
      return;
    }
    this.accesoCargando.set(true);
    this.accesoError.set('');
    this.api.cambiarClaveComercio(tienda.id, this.tokenCambioClave, this.nuevaClave).subscribe({
      next: result => {
        this.accesoCargando.set(false);
        this.entrarAlPanelComercio(result.store_id, result.store_access_token);
      },
      error: error => {
        this.accesoError.set(error?.error?.detail ?? error?.message ?? 'No se pudo guardar la nueva contraseña.');
        this.accesoCargando.set(false);
      },
    });
  }

  cerrarModalAccesoComercio(): void {
    this.accesoModalAbierto.set(false);
    this.claveTemporal.set('');
    this.claveTemporalVence.set('');
    this.accesoPassword = '';
    this.nuevaClave = '';
    this.confirmarNuevaClave = '';
    this.tokenCambioClave = '';
    this.accesoError.set('');
  }

  async copiarClaveTemporal(): Promise<void> {
    const clave = this.claveTemporal();
    if (!clave) return;
    try {
      await navigator.clipboard.writeText(clave);
      this.mostrarToast('Contraseña temporal copiada. Guardala ahora: solo se muestra una vez.');
    } catch {
      this.mostrarToast('No se pudo copiar. Seleccioná la contraseña y guardala antes de cerrar.');
    }
  }

  private entrarAlPanelComercio(storeId?: string, token?: string): void {
    if (!storeId || !token) {
      this.accesoError.set('El servidor no devolvió una sesión válida para el comercio.');
      return;
    }
    sessionStorage.setItem('toolbox-store-access-token', token);
    this.cerrarModalAccesoComercio();
    void this.router.navigate(['/mostrador'], { queryParams: { store: storeId, storeAccess: '1' } });
  }

  /** "12/12/26 15:40" sin pipes (el panel no importa DatePipe). */
  fechaCorta(iso?: string | null): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  ngOnDestroy(): void {
    this.mapa?.remove();
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  volver(): void { this.router.navigate(['/']); }

  // ── Navegación de vistas ──
  vista = signal<Vista>('dashboard');
  readonly vistasSidebar: { id: Vista; titulo: string; sub: string; subClase: string; iconoClase: string }[] = [
    { id: 'dashboard', titulo: 'Dashboard', sub: 'KPIs de la red', subClase: 'text-stone-400', iconoClase: '' },
    { id: 'demanda', titulo: 'Demanda', sub: 'Autos y camionetas top', subClase: 'text-amber-300', iconoClase: 'text-amber-400' },
    { id: 'comercios', titulo: 'Comercios', sub: 'Registro manual y CUIT', subClase: 'text-stone-400', iconoClase: '' },
    { id: 'cobertura', titulo: 'Mapa de Calor', sub: 'Cobertura regional', subClase: 'text-cyan-300', iconoClase: 'text-cyan-400' },
    { id: 'incompatibilidades', titulo: 'Incompatibilidades', sub: 'Disputas de calce', subClase: 'text-rose-300', iconoClase: 'text-rose-400' },
    { id: 'solicitudes', titulo: 'Auditoría', sub: 'VINs, tokens y calce', subClase: 'text-stone-400', iconoClase: '' },
    { id: 'pagos', titulo: 'Pagos', sub: 'Comprobantes y tandas', subClase: 'text-cyan-300', iconoClase: 'text-cyan-400' },
    { id: 'facturacion', titulo: 'Facturación', sub: 'Comisión 3% y CBU', subClase: 'text-stone-400', iconoClase: '' },
    { id: 'usuarios', titulo: 'Usuarios', sub: 'Cédulas verdes y reclamos', subClase: 'text-stone-400', iconoClase: '' },
    { id: 'logistica', titulo: 'Flota de Motos', sub: 'Cadetería en ruta', subClase: 'text-stone-400', iconoClase: '' },
  ];

  mostrarVista(v: Vista): void {
    this.vista.set(v);
    if (v === 'incompatibilidades') { this.incompatVisto.set(true); }
    if (v === 'comercios') { this.comerciosVisto.set(true); }
    if (v === 'cobertura') { setTimeout(() => this.armarMapa(), 60); }
  }

  // Badge de notificaciones: reclamos abiertos sin revisar (desaparece al ver el módulo)
  incompatVisto = signal(false);
  // Badge de notificaciones: comercios habilitados sin revisar (desaparece al ver el módulo)
  comerciosVisto = signal(false);

  // ── Flota de Motos: requisitos, documentación y cadetes (mock; se reemplaza por backend) ──
  readonly REQUISITOS_CADETE: { titulo: string; detalle: string }[] = [
    { titulo: 'Mayor de 18 años', detalle: 'Edad mínima para reparto remunerado.' },
    { titulo: 'DNI vigente', detalle: 'O residencia precaria en caso de ser extranjero.' },
    { titulo: 'CUIL / CUIT activo', detalle: 'Situación fiscal regularizada en AFIP.' },
    { titulo: 'Antecedentes penales', detalle: 'Certificado vigente al momento del alta.' },
    { titulo: 'CBU / CVU a tu nombre', detalle: 'Cuenta bancaria o billetera virtual para recibir el pago semanal.' },
    { titulo: 'Android con datos móviles', detalle: 'Celular con la app de cadetería y datos activos en cada viaje.' },
  ];

  readonly DOCS_MOTO: { titulo: string; detalle: string }[] = [
    { titulo: 'Licencia de conducir vigente', detalle: 'Acorde a la categoría de motovehículos.' },
    { titulo: 'Cédula verde o azul', detalle: 'La azul si la moto no está a nombre del cadete.' },
    { titulo: 'Seguro obligatorio al día', detalle: 'Póliza de la moto vigente y cargada en la app.' },
  ];

  // Requisitos extra según jurisdicción (varían por ciudad; el ejemplo oficial es CABA)
  readonly ZONAS_LOGISTICA: { key: CiudadKey; requisito: string; extra: boolean }[] = [
    { key: 'trelew', requisito: 'Sin requisitos locales extra. Solo la documentación base del cadete y de la moto.', extra: false },
    { key: 'rawson', requisito: 'Sin requisitos locales extra. Solo la documentación base del cadete y de la moto.', extra: false },
    { key: 'madryn', requisito: 'Sin requisitos locales extra. Solo la documentación base del cadete y de la moto.', extra: false },
    { key: 'comodoro', requisito: 'Sin requisitos locales extra. Solo la documentación base del cadete y de la moto.', extra: false },
    { key: 'neuquen', requisito: 'Registro local de mensajería + curso de seguridad vial obligatorio, además de la documentación base.', extra: true },
  ];

  // Zona logística seleccionada (Trelew por defecto)
  zonaLogistica = signal<CiudadKey>('trelew');

  seleccionarZonaLogistica(key: CiudadKey): void {
    this.zonaLogistica.set(key);
  }

  zonaLogisticaPillClase(key: CiudadKey): string {
    const activo = this.zonaLogistica() === key;
    const base = activo
      ? 'bg-rose-500/30 text-rose-200 border-rose-400 shadow-[0_0_12px_rgba(244,63,94,0.25)]'
      : 'bg-white/5 text-stone-400 border-white/10 hover:text-stone-200';
    return `flex items-center justify-center gap-2 px-3 py-1.5 rounded-xl border cursor-pointer transition text-center ${base}`;
  }

  zonaLogisticaActual(): { key: CiudadKey; requisito: string; extra: boolean } {
    return this.ZONAS_LOGISTICA.find(z => z.key === this.zonaLogistica()) || this.ZONAS_LOGISTICA[0];
  }

  cadetesDeZona(key: CiudadKey): typeof this.CADETES[number][] {
    return this.CADETES.filter(c => c.ciudad === key);
  }

  readonly CADETES: {
    id: number; nombre: string; ciudad: CiudadKey; moto: string;
    docs: { personales: boolean; licencia: boolean; cedula: boolean; seguro: boolean };
    pagoSemanal: string;
  }[] = [
    { id: 1, nombre: 'Matías Ojeda', ciudad: 'trelew', moto: 'ABC 123 · Honda Wave 110', docs: { personales: true, licencia: true, cedula: true, seguro: true }, pagoSemanal: '$ 38.500' },
    { id: 2, nombre: 'Sofía Nahuelquir', ciudad: 'trelew', moto: 'DEF 456 · Yamaha Crypton', docs: { personales: true, licencia: true, cedula: true, seguro: false }, pagoSemanal: '$ 41.200' },
    { id: 3, nombre: 'Ramiro Alvarez', ciudad: 'rawson', moto: 'GHI 789 · Gilera Smash', docs: { personales: true, licencia: true, cedula: true, seguro: true }, pagoSemanal: '$ 22.800' },
    { id: 4, nombre: 'Camila Sosa', ciudad: 'madryn', moto: 'JKL 012 · Honda CG 150', docs: { personales: false, licencia: true, cedula: true, seguro: true }, pagoSemanal: '$ 47.900' },
    { id: 5, nombre: 'Nicolás Pérez', ciudad: 'comodoro', moto: 'MNO 345 · Zanella ZB 110', docs: { personales: true, licencia: false, cedula: true, seguro: true }, pagoSemanal: '$ 52.300' },
  ];

  docsCadeteEstado(c: typeof this.CADETES[number]): { label: string; clase: string } {
    const faltantes = [
      !c.docs.personales && 'Requisitos personales',
      !c.docs.licencia && 'Licencia',
      !c.docs.cedula && 'Cédula',
      !c.docs.seguro && 'Seguro',
    ].filter(Boolean) as string[];
    if (!faltantes.length) return { label: 'Habilitado', clase: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' };
    return { label: 'Falta: ' + faltantes.join(', '), clase: 'bg-rose-500/20 text-rose-300 border border-rose-500/40' };
  }

  cadetesHabilitados(): number {
    return this.CADETES.filter(c => !this.docsCadeteEstado(c).label.startsWith('Falta')).length;
  }

  // ── Mapa real de cobertura + calor de demanda (Leaflet + OSM) ──
  private mapa: L.Map | null = null;

  readonly CIUDAD_MAPA: Record<CiudadKey, { coords: [number, number]; radioKm: number; color: string }> = {
    trelew:   { coords: [-43.248, -65.305], radioKm: 12, color: '#FBBF24' },
    rawson:   { coords: [-43.300, -65.102], radioKm: 8,  color: '#22D3EE' },
    madryn:   { coords: [-42.769, -65.036], radioKm: 15, color: '#34D399' },
    comodoro: { coords: [-45.867, -67.490], radioKm: 20, color: '#6EE7B7' },
    neuquen:  { coords: [-38.951, -68.045], radioKm: 25, color: '#FB7185' },
  };

  // Zonas de venta por ciudad (compras del último mes) — bases para el mapa de calor
  readonly ZONAS_DEMANDA: Record<CiudadKey, { zona: string; compras: number; coords: [number, number] }[]> = {
    trelew: [
      { zona: 'Centro (San Martín y Belgrano)', compras: 128, coords: [-43.246, -65.302] },
      { zona: 'Zona Norte (Av. Fontana)', compras: 94, coords: [-43.235, -65.295] },
      { zona: 'Ferroviaria (Hendré)', compras: 61, coords: [-43.255, -65.312] },
      { zona: 'Industrial (RP 1)', compras: 47, coords: [-43.230, -65.320] },
      { zona: 'Sur (25 de Mayo)', compras: 38, coords: [-43.262, -65.298] },
    ],
    rawson: [
      { zona: 'Centro (Moreno)', compras: 72, coords: [-43.299, -65.100] },
      { zona: 'Playa Unión', compras: 58, coords: [-43.315, -65.045] },
      { zona: 'Puerto y Zona Costera', compras: 41, coords: [-43.290, -65.095] },
      { zona: 'Villa Dodge', compras: 27, coords: [-43.290, -65.130] },
    ],
    madryn: [
      { zona: 'Centro (Güemes)', compras: 96, coords: [-42.767, -65.034] },
      { zona: 'Parque Industrial', compras: 63, coords: [-42.755, -65.055] },
      { zona: 'Golfo San Jorge', compras: 35, coords: [-42.780, -65.020] },
    ],
    comodoro: [
      { zona: 'Centro (San Martín)', compras: 88, coords: [-45.865, -67.488] },
      { zona: 'Km 5 (Comercial)', compras: 52, coords: [-45.845, -67.510] },
      { zona: 'Zona Norte (Barrio Militar)', compras: 44, coords: [-45.830, -67.470] },
    ],
    neuquen: [
      { zona: 'Centro (Alto Comahue)', compras: 75, coords: [-38.950, -68.043] },
      { zona: 'Cipolletti (Ruta 22)', compras: 49, coords: [-38.938, -68.000] },
    ],
  };

  // Ciudad seleccionada para el mapa de calor (solo una a la vez; Trelew al iniciar)
  ciudadesHeat = signal<Set<CiudadKey>>(new Set<CiudadKey>(['trelew']));

  toggleHeat(c: CiudadKey): void {
    const actual = this.ciudadesHeat();
    if (actual.has(c) && actual.size === 1) return; // ya es la única seleccionada
    this.ciudadesHeat.set(new Set<CiudadKey>([c]));
    if (this.vista() === 'cobertura') { this.armarMapa(); }
  }

  heatBtnClase(c: CiudadKey): string {
    return this.ciudadesHeat().has(c)
      ? 'px-3 py-1.5 rounded-xl bg-amber-400 text-stone-950 font-bold shrink-0'
      : 'px-3 py-1.5 rounded-xl bg-black/40 border border-white/10 text-stone-300 hover:text-white shrink-0';
  }

  totalCompras(c: CiudadKey): number {
    return this.ZONAS_DEMANDA[c].reduce((acc, z) => acc + z.compras, 0);
  }

  heatCiudades(): { key: CiudadKey; label: string; compras: number }[] {
    return (Object.keys(this.ZONAS_DEMANDA) as CiudadKey[]).map(k => ({
      key: k, label: CIUDADES[k].label, compras: this.totalCompras(k),
    }));
  }

  private armarMapa(): void {
    const el = document.getElementById('mapaCobertura');
    if (!el) return;
    this.mapa?.remove();
    this.mapa = null;

    const map = L.map(el, { zoomControl: true, attributionControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const seleccion = this.ciudadesHeat();

    // ── Capa de densidad (heatmap real): puntos difuminados por zona ──
    const zonas = Array.from(seleccion).flatMap(key => this.ZONAS_DEMANDA[key]);
    const max = Math.max(...zonas.map(z => z.compras), 1);
    const puntosCalor: [number, number, number][] = [];
    for (const z of zonas) {
      for (const [lat, lng, w] of this.semillaCalor(z, max)) {
        puntosCalor.push([lat, lng, w]);
      }
    }
    new HeatLayer(puntosCalor, {
      radius: 36,          // radio de influencia de cada punto (px)
      blur: 24,            // difuminado: bordes sin definición
      minOpacity: 0.28,    // las zonas frías apenas se insinúan
      max: 1,
      gradient: {
        0.10: '#0E7490',   // azul/verde agua: demanda baja
        0.30: '#22D3EE',
        0.48: '#FACC15',   // amarillo brillante: demanda media
        0.66: '#F59E0B',   // naranja
        0.84: '#EF4444',   // rojo puro: demanda alta
        1.00: '#F43F5E',   // magenta neón: pico máximo
      },
    }).addTo(map);

    // ── Áreas invisibles de hover: datos solo al pasar el mouse ──
    for (const z of zonas) {
      L.circleMarker(z.coords, {
        radius: Math.max(150, z.compras * 7),
        stroke: false, fillOpacity: 0, fill: true,
      })
        .bindTooltip(`${z.zona} · ${z.compras} compras/mes`, {
          direction: 'top', className: 'tt-admin-tip', sticky: true,
        })
        .addTo(map);
    }

    // Encuadre de las zonas filtradas
    if (seleccion.size === 1) {
      const unica = [...seleccion][0];
      map.setView(this.CIUDAD_MAPA[unica].coords, 12);
    } else if (zonas.length) {
      const todos = zonas.flatMap(z => this.semillaCalor(z, max).map(s => [s[0], s[1]] as L.LatLngTuple));
      map.fitBounds(L.latLngBounds(todos).pad(0.2));
    }
    setTimeout(() => map.invalidateSize(), 200);
    this.mapa = map;
  }

  /**
   * Semilla de calor para una zona: punto central + anillo satélite,
   * con intensidad relativa al máximo global (0..1).
   */
  private semillaCalor(z: { coords: [number, number]; compras: number }, max: number): [number, number, number][] {
    const [lat, lng] = z.coords;
    const spread = Math.max(0.005, z.compras * 0.00009); // dispersión del foco (grados)
    const val = z.compras / max;
    const satelites: [number, number, number][] = [
      [1, 0, 0.62], [-1, 0, 0.55], [0, 1, 0.6], [0, -1, 0.52],
      [0.7, 0.7, 0.48], [-0.7, 0.7, 0.5], [0.7, -0.7, 0.45], [-0.7, -0.7, 0.42],
    ];
    return [
      [lat, lng, val],
      ...satelites.map(([ox, oy, f]) => [lat + oy * spread * f, lng + ox * spread * 1.3 * f, val * f] as [number, number, number]),
    ];
  }

  pillClase(v: Vista): string {
    return this.vista() === v
      ? 'px-3 py-1.5 rounded-xl bg-amber-400 text-stone-950 font-bold shrink-0 transition'
      : 'px-3 py-1.5 rounded-xl text-stone-300 hover:text-white shrink-0 transition flex items-center gap-1.5';
  }

  navClase(v: Vista): string {
    return 'nav-admin-link w-full p-3 rounded-2xl flex items-center gap-3 text-left' + (this.vista() === v ? ' active' : '');
  }

  // ── Comercios ──
  comercios = signal<Comercio[]>(COMERCIOS_INICIALES.map(c => ({ ...c })));
  totalComercios = computed(() => this.comercios().length);
  // Filtro de comercios: Trelew seleccionado por defecto
  ciudadFiltro = signal<'all' | CiudadKey>('trelew');

  porCiudad = computed(() => {
    const out: Record<CiudadKey, number> = { trelew: 0, madryn: 0, comodoro: 0, rawson: 0, neuquen: 0 };
    for (const c of this.comercios()) out[c.ciudad]++;
    return out;
  });

  comerciosFiltrados = computed(() => {
    const f = this.ciudadFiltro();
    return f === 'all' ? this.comercios() : this.comercios().filter(c => c.ciudad === f);
  });

  // Tabla resumen del dashboard: primeros 5 locales
  comerciosResumen = computed(() => this.comercios().slice(0, 5));

  ciudadPill(key: CiudadKey): string { return CIUDADES[key].pill; }
  ciudadLabel(key: CiudadKey): string { return CIUDADES[key].label; }

  ciudadBtnClase(c: 'all' | CiudadKey): string {
    return this.ciudadFiltro() === c
      ? 'px-3 py-1.5 rounded-xl bg-amber-400 text-stone-950 font-bold shrink-0'
      : 'px-3 py-1.5 rounded-xl bg-black/40 border border-white/10 text-stone-300 hover:text-white shrink-0';
  }

  ciudadPillDashboard(): { key: 'all' | CiudadKey; texto: string }[] {
    const p = this.porCiudad();
    return [
      { key: 'all', texto: `Todas las Plazas (${this.totalComercios()})` },
      { key: 'trelew', texto: `Trelew (${p.trelew})` },
      { key: 'madryn', texto: `Puerto Madryn (${p.madryn})` },
      { key: 'comodoro', texto: `Comodoro Rivadavia (${p.comodoro})` },
      { key: 'rawson', texto: `Rawson (${p.rawson})` },
      { key: 'neuquen', texto: `Neuquén Capital (${p.neuquen})` },
    ];
  }

  suspender(c: Comercio): void {
    const nuevoEstado: Comercio['estado'] = c.estado === 'Suspendido' ? 'Activo' : 'Suspendido';
    this.comercios.update(list => list.map(x => x.id === c.id ? { ...x, estado: nuevoEstado } : x));
    this.mostrarToast(`Comercio "${c.nombre}" marcado como ${nuevoEstado.toUpperCase()} en base de datos.`);
  }

  reenviarAcceso(c: Comercio): void {
    this.mostrarToast(`Credenciales y enlace seguro reenviados a ${c.nombre}.`);
  }

  // ── Demanda ──
  demanda = signal<DemandaItem[]>(DEMANDA_INICIAL.map(d => ({ ...d })));
  filtroDemanda = signal<'all' | 'trucks' | 'cars'>('all');
  demandaFiltrada = computed(() => {
    const f = this.filtroDemanda();
    return f === 'all' ? this.demanda() : this.demanda().filter(d => f === 'trucks' ? d.tipo === 'Camioneta' : d.tipo === 'Auto');
  });

  demandaBtnClase(f: 'all' | 'trucks' | 'cars'): string {
    return this.filtroDemanda() === f
      ? 'px-3 py-1.5 rounded-lg bg-amber-400 text-stone-950 font-bold'
      : 'px-3 py-1.5 rounded-lg text-stone-400 hover:text-white';
  }

  // ── Modal de Alta Manual ──
  modalAltaAbierto = signal(false);
  altaNombre = '';
  altaCuit = '';
  altaTitular = '';
  altaDireccion = '';
  altaCiudad: CiudadKey = 'trelew';
  altaWhatsapp = '';
  altaAlias = '';
  altaCbu = '';
  altaGuardando = signal(false);
  altaError = signal('');
  altaRequiereRenovarSesion = signal(false);
  altaSesionFormatoAnterior = signal(false);
  renovacionPinEnviado = signal(false);
  renovacionPinCargando = signal(false);
  renovacionPinCodigo = '';
  renovacionPinError = signal('');

  abrirModalAlta(): void {
    this.altaError.set('');
    this.altaRequiereRenovarSesion.set(false);
    this.altaSesionFormatoAnterior.set(false);
    this.renovacionPinEnviado.set(false);
    this.renovacionPinError.set('');
    this.modalAltaAbierto.set(true);
  }

  cerrarModalAlta(): void {
    this.modalAltaAbierto.set(false);
  }

  /** Copia los datos de transferencia (alias + CBU) de un comercio al portapapeles. */
  async copiarCuenta(c: Comercio): Promise<void> {
    const texto = `Alias: ${c.aliasCuenta}\nCBU: ${c.cbu}\nTitular: ${c.titular} · ${c.nombre}`;
    try {
      await navigator.clipboard.writeText(texto);
      this.mostrarToast(`Datos de transferencia de "${c.nombre}" copiados (alias + CBU).`);
    } catch {
      this.mostrarToast(`No pude acceder al portapapeles. Alias: ${c.aliasCuenta} · CBU: ${c.cbu}`);
    }
  }

  confirmarAlta(): void {
    if (this.altaGuardando()) return;
    if (!this.altaNombre.trim() || !this.altaCuit.trim() || !this.altaTitular.trim() || !this.altaDireccion.trim()) {
      this.altaError.set('Completá nombre, CUIT, responsable y dirección para confirmar el alta.');
      return;
    }
    const ciudadSupabase: Record<CiudadKey, string> = {
      trelew: 'Trelew',
      madryn: 'Puerto Madryn',
      comodoro: 'Comodoro Rivadavia',
      rawson: 'Rawson',
      neuquen: 'Neuquén',
    };
    const cuit = this.altaCuit.replace(/\D/g, '');
    if (cuit.length !== 11) {
      this.altaError.set('El CUIT debe tener 11 dígitos.');
      return;
    }
    const cbu = this.altaCbu.trim();
    if (cbu && !/^\d{22}$/.test(cbu)) {
      this.altaError.set('El CBU debe contener exactamente 22 dígitos.');
      return;
    }
    this.altaGuardando.set(true);
    this.altaError.set('');
    this.api.crearComercioAdmin({
      name: this.altaNombre.trim(),
      address: this.altaDireccion.trim(),
      city: ciudadSupabase[this.altaCiudad],
      cuit,
      contact_name: this.altaTitular.trim(),
      phone: this.altaWhatsapp.trim(),
      bank_alias: this.altaAlias.trim() || undefined,
      bank_cbu: cbu || undefined,
    }).subscribe({
      next: store => {
        this.tiendasReales.update(stores => [...stores, store].sort((a, b) => a.name.localeCompare(b.name)));
        this.modalAltaAbierto.set(false);
        this.mostrarToast(`"${store.name}" se creó y aprobó en Supabase. Ya aparece en la tabla de comercios reales.`);
        this.altaNombre = '';
        this.altaCuit = '';
        this.altaTitular = '';
        this.altaDireccion = '';
        this.altaWhatsapp = '';
        this.altaAlias = '';
        this.altaCbu = '';
        this.altaGuardando.set(false);
      },
      error: error => {
        const detalle = error?.error?.detail ?? error?.message ?? 'No se pudo crear el comercio en Supabase.';
        this.altaError.set(detalle);
        const token = localStorage.getItem('toolbox-admin-demo-token')
          || sessionStorage.getItem('toolbox-admin-demo-token');
        this.altaSesionFormatoAnterior.set(!!token && token.split('.').length !== 2);
        this.altaRequiereRenovarSesion.set(error?.status === 401);
        this.altaGuardando.set(false);
      },
    });
  }

  solicitarRenovacionPin(): void {
    if (this.renovacionPinCargando()) return;
    const email = this.correoAdministrador().trim();
    if (!email) {
      this.renovacionPinError.set('No se encontró el correo administrador. Volvé a ingresar desde la pantalla de acceso.');
      return;
    }

    this.renovacionPinCargando.set(true);
    this.renovacionPinError.set('');
    this.api.solicitarPinAdminDemo(email).subscribe({
      next: () => {
        this.renovacionPinEnviado.set(true);
        this.renovacionPinCodigo = '';
        this.renovacionPinCargando.set(false);
      },
      error: error => {
        this.renovacionPinError.set(error?.error?.detail ?? error?.message ?? 'No se pudo enviar el PIN.');
        this.renovacionPinCargando.set(false);
      },
    });
  }

  verificarRenovacionPin(): void {
    if (this.renovacionPinCargando()) return;
    const email = this.correoAdministrador().trim();
    const pin = this.renovacionPinCodigo.trim();
    if (!pin) {
      this.renovacionPinError.set('Ingresá el PIN recibido por correo.');
      return;
    }

    this.renovacionPinCargando.set(true);
    this.renovacionPinError.set('');
    this.api.verificarPinAdminDemo(email, pin).subscribe({
      next: sesion => {
        if (sesion.admin_token.split('.').length !== 2) {
          this.renovacionPinError.set(
            'El backend todavía está usando el formato anterior de sesión. Reiniciá toolbox-backend y solicitá un PIN nuevo.',
          );
          this.renovacionPinCargando.set(false);
          return;
        }
        localStorage.setItem('toolbox-admin-demo-token', sesion.admin_token);
        sessionStorage.setItem('toolbox-admin-demo-token', sesion.admin_token);
        localStorage.setItem('toolbox-admin-demo', '1');
        sessionStorage.setItem('toolbox-admin-demo', '1');
        localStorage.setItem('toolbox-admin-demo-email', sesion.email);
        sessionStorage.setItem('toolbox-admin-demo-email', sesion.email);
        this.correoAdministrador.set(sesion.email);
        this.renovacionPinCodigo = '';
        this.renovacionPinEnviado.set(false);
        this.renovacionPinCargando.set(false);
        this.altaRequiereRenovarSesion.set(false);
        this.altaSesionFormatoAnterior.set(false);
        this.altaError.set('');
        this.mostrarToast('Sesión de administrador renovada. Ya podés reintentar el alta.');
      },
      error: error => {
        this.renovacionPinError.set(error?.error?.detail ?? error?.message ?? 'No se pudo validar el PIN.');
        this.renovacionPinCargando.set(false);
      },
    });
  }

  // ── Incompatibilidades ──
  disputaResuelta = signal<'pendiente' | 'reembolso' | 'cambio'>('pendiente');

  // Reclamos por ciudad (mock; se reemplaza por datos del backend)
  readonly RECLAMOS_POR_CIUDAD: { key: CiudadKey; abiertos: number; resueltos: number }[] = [
    { key: 'trelew', abiertos: 2, resueltos: 3 },
    { key: 'rawson', abiertos: 1, resueltos: 1 },
    { key: 'madryn', abiertos: 1, resueltos: 2 },
    { key: 'comodoro', abiertos: 0, resueltos: 1 },
    { key: 'neuquen', abiertos: 0, resueltos: 0 },
  ];

  totalReclamos(tipo: 'abiertos' | 'resueltos'): number {
    return this.RECLAMOS_POR_CIUDAD.reduce((acc, r) => acc + r[tipo], 0);
  }

  // Ciudad seleccionada en el monitor de reclamos (Trelew por defecto)
  reclamoCiudad = signal<CiudadKey>('trelew');

  seleccionarReclamoCiudad(key: CiudadKey): void {
    this.reclamoCiudad.set(key);
  }

  reclamoPillClase(r: { abiertos: number; key: CiudadKey }): string {
    const activo = this.reclamoCiudad() === r.key;
    const base = activo
      ? 'bg-rose-500/30 text-rose-200 border-rose-400 shadow-[0_0_12px_rgba(244,63,94,0.25)]'
      : 'bg-white/5 text-stone-400 border-white/10';
    return `flex items-center gap-2 px-3 py-1.5 rounded-xl border cursor-pointer transition ${base}`;
  }

  readonly CASOS_RECLAMOS: {
    id: string; ciudad: CiudadKey; titulo: string; partes: string;
    monto: string; estado: string; detallado?: boolean;
  }[] = [
    { id: 'DISP-1082', ciudad: 'trelew', titulo: 'Pastilla de freno con ranura incorrecta', partes: 'Cliente: Lucas R. (Taller Don Bosco) vs. Repuestos Don Bosco SRL', monto: '$ 26.800 ARS', estado: 'En auditoría', detallado: true },
    { id: 'DISP-1090', ciudad: 'trelew', titulo: 'Amortiguador trasero de modelo distinto', partes: 'Cliente: Verónica S. vs. Repuestos Centro Trelew', monto: '$ 41.250 ARS', estado: 'Esperando muestra del cliente' },
    { id: 'DISP-1079', ciudad: 'rawson', titulo: 'Batería 12V con terminales invertidos', partes: 'Cliente: Taller Puerto vs. Autopartes Rawson Costa', monto: '$ 18.700 ARS', estado: 'En auditoría' },
    { id: 'DISP-1071', ciudad: 'rawson', titulo: 'Filtro de aceite con rosca incorrecta', partes: 'Cliente: Taller del Valle vs. Autopartes Rawson Costa', monto: '$ 12.900 ARS', estado: 'Resuelto: reposición' },
    { id: 'DISP-1055', ciudad: 'madryn', titulo: 'Correa dentada con dientes desgastados', partes: 'Cliente: Rodrigo M. vs. Madryn Frenos & Embragues', monto: '$ 33.400 ARS', estado: 'En auditoría' },
  ];

  casosDeCiudad() {
    return this.CASOS_RECLAMOS.filter(c => c.ciudad === this.reclamoCiudad());
  }

  estadoClase(estado: string): string {
    if (estado.startsWith('Resuelto')) return 'bg-emerald-500/20 text-emerald-300';
    return 'bg-amber-500/20 text-amber-300';
  }

  resolverDisputa(accion: 'reembolso' | 'cambio'): void {
    this.disputaResuelta.set(accion);
    this.mostrarToast(accion === 'reembolso'
      ? 'Reembolso de $26.800 emitido hacia la cuenta del comprador.'
      : 'Orden de retiro y reposición prioritaria emitida a la moto.');
  }

  // ── Tokens ──
  tokenRevocado = signal(false);
  revocarToken(): void {
    this.tokenRevocado.set(true);
    this.mostrarToast('Token trw-fxn892-passat revocado inmediatamente por seguridad.');
  }

  // ── Toast ──
  toastVisible = signal(false);
  toastMensaje = signal('');
  private toastTimer?: ReturnType<typeof setTimeout>;

  mostrarToast(msg: string): void {
    this.toastMensaje.set(msg);
    this.toastVisible.set(true);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastVisible.set(false), 3500);
  }
}
