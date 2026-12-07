import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CatalogoRepuestosService } from '../../application/services/catalogo-repuestos.angular.service';
import {
  DemoApiService, MecanicoBackend, usuarioSesion, VehiculoDecodificado,
} from '../../application/services/demo-api.service';
import { SearchQueryService } from '../../application/services/search-query.service';
import { ResultadosCatalogoComponent } from '../shared/resultados-catalogo.component';
import { IconoSistemaComponent } from '../shared/icono-sistema.component';
import { modeloBase, VehiculoActivoService } from '../../application/services/vehiculo-activo.service';
import { rolSesion } from '../sesion';
import type { RepuestoCandidato } from '../../domain/models/repuesto';
import { normalizarTexto } from '../../domain/models/repuesto';
import { chipsDeAnalisis, ChipSugerencia } from './analisis-view';
import { guiaParaSintoma, pareceSintoma, type VarianteSintoma } from './sintomas-guia';

// Autos del garage demo (mismos que el home): para re-filtrar los resultados
const AUTOS = [
  { corto: 'VW Passat', nombreLargo: 'Volkswagen Passat', resumen: '2006' },
  { corto: 'VW Vento', nombreLargo: 'Volkswagen Vento', resumen: '2006' },
  { corto: 'Toyota Hilux', nombreLargo: 'Toyota Hilux', resumen: '2018' },
  { corto: 'Ford Ranger', nombreLargo: 'Ford Ranger', resumen: '2015' },
];

const STOPWORDS = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas',
  'para', 'con', 'por', 'que', 'al', 'en', 'y', 'o', 'mi', 'tu', 'su', 'se',
]);

function datosVehiculo(nombreLargo: string): { marca: string; modelo: string } {
  const partes = nombreLargo.split(' ');
  const marcas = ['Volkswagen', 'Toyota', 'Ford', 'Chevrolet', 'Fiat', 'Renault', 'Peugeot'];
  const marca = partes.find(p => marcas.includes(p));
  const modelo = partes.filter(p => p !== marca).join(' ');
  return { marca: marca ?? '', modelo };
}

/** Tokens útiles para saber si una ficha externa realmente habla de lo que se
 *  buscó. Evita mostrar resultados de relleno cuando el catálogo no tiene la
 *  pieza: en ese caso es más honesto pedir cotización por descripción. */
function tokensSignificativos(consulta: string): string[] {
  return normalizarTexto(consulta)
    .split(/[^a-z0-9]+/)
    .filter(t => t.length >= 3 && !STOPWORDS.has(t));
}

function esResultadoRelevante(p: RepuestoCandidato, consulta: string): boolean {
  // El catálogo acumulado del backend ya respondió a la consulta exacta.
  if (p.fuente === 'toolbox-backend') return true;
  const tokens = tokensSignificativos(consulta);
  if (!tokens.length) return false;
  const texto = normalizarTexto([
    p.nombre, p.numeroOem, p.descripcionTecnica, p.marca,
    ...(p.compatibilidad ?? []),
  ].filter(Boolean).join(' '));
  return tokens.every(t => texto.includes(t));
}

// Búsqueda de repuestos con contexto de vehículo. Si la consulta describe un
// problema ("no arranca"), la pantalla no adivina el repuesto: ofrece triage
// por síntoma, delegación real a un mecánico y cotización por descripción.
@Component({
  selector: 'app-buscar',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ResultadosCatalogoComponent, IconoSistemaComponent],
  templateUrl: './buscar.component.html',
  styleUrl: './buscar.component.css',
})
export class BuscarComponent implements OnInit {

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly catalogo = inject(CatalogoRepuestosService);
  private readonly activoSvc = inject(VehiculoActivoService);
  private readonly api = inject(DemoApiService);
  private readonly q = inject(SearchQueryService);

  readonly rol = rolSesion;
  readonly autos = AUTOS;
  autoIdx = signal(0);
  texto = '';
  resultados = this.catalogo.resultados;
  cargando = this.catalogo.cargando;
  catalogoAmpliado = this.catalogo.catalogoAmpliado;
  /** true una vez que el usuario disparó una búsqueda (evita mostrar "Resultados para ''" al aterrizar) */
  buscado = signal(false);
  readonly sugerencias = ['pastillas de freno', 'discos 312', 'filtro de aceite', 'filtro de aire', 'bomba de agua', 'kit de distribución'];

  /** VIN aplicado automáticamente (garaje del usuario o link con ?vin=). */
  vin = '';
  motorVin = '';
  modeloVin = '';
  vehiculoVin = signal<VehiculoDecodificado | null>(null);

  // ── Motor de reglas / confianza ──
  analisis = this.catalogo.analisis;
  confianza = this.catalogo.confianza;
  chipsSugeridos = signal<ChipSugerencia[]>([]);
  modoMecanico = signal(false);
  vehiculoId = '';

  // ── Triage por síntoma ──
  sintomaOriginal = signal('');
  varianteActiva = signal<VarianteSintoma | null>(null);
  readonly esSintoma = computed(() =>
    !!this.sintomaOriginal() || !!this.analisis()?.isProblemDescription);
  readonly guia = computed(() =>
    guiaParaSintoma(this.sintomaOriginal() || this.analisis()?.original || ''));
  readonly preguntaGuia = computed(() => {
    const g = this.guia();
    return g ? g.pregunta.replace('{auto}', this.nombreCorto()) : '';
  });
  readonly consultaMostrador = computed(() => {
    const base = this.sintomaOriginal() || this.texto.trim();
    const v = this.varianteActiva();
    return v ? `${base} · ${v.etiqueta}` : base;
  });
  /** Sólo fichas que realmente coinciden con la consulta. Para un síntoma sin
   *  variante elegida no se muestra ningún repuesto: no hay forma de adivinar. */
  readonly resultadosVisibles = computed(() => {
    if (this.esSintoma() && !this.varianteActiva()) return [];
    const consulta = this.varianteActiva()?.consulta || this.texto;
    if (!consulta.trim()) return [];
    return this.resultados().filter(p => esResultadoRelevante(p, consulta));
  });

  seleccionado = signal<RepuestoCandidato | null>(null);
  resumenAbierto = signal(false);
  enviando = signal(false);
  confirmacion = signal('');
  errorSolicitud = signal('');
  destino = signal<'comprador' | 'mecanico'>('comprador');
  mecanicos = signal<MecanicoBackend[]>([]);
  mecanicoId = signal('');
  fotoArchivo: File | null = null;
  fotoPreview = signal('');
  fotoError = signal('');

  // ── Delegación a mecánico desde el triage ──
  mecanicosAbierto = signal(false);
  mecanicosCargando = signal(false);
  delegando = signal(false);
  delegarError = signal('');
  delegacionHecha = signal<{ nombre: string; link: string; vence: string } | null>(null);

  private readonly sesion = usuarioSesion();
  readonly nombreUsuario = this.sesion?.nombre ?? 'Modo demo';
  readonly iniciales = (this.sesion?.nombre ?? 'TB')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0]?.toUpperCase() ?? '')
    .join('') || 'TB';

  ngOnInit(): void {
    // La query viene del home: /buscar?q=discos+312 (o de un link con ?vin=…)
    const q = this.route.snapshot.queryParamMap.get('q') ?? '';
    const vin = this.route.snapshot.queryParamMap.get('vin') ?? '';
    // El auto activo global manda si es uno del garage
    const activo = this.activoSvc.activo();
    const idx = this.autos.findIndex(a => a.nombreLargo === activo.nombreLargo);
    if (idx >= 0) this.autoIdx.set(idx);

    if (q) this.texto = q;

    if (vin) {
      this.vin = this.limpiarVin(vin);
      // El VIN del link manda, pero el modelo del garaje se rescata igual: el
      // decodificador de este chasis solo devuelve la marca y, sin modelo, el
      // filtro de compatibilidad dejaría la búsqueda vacía.
      if (usuarioSesion()) {
        void this.cargarVehiculoRegistrado(q, false);
      } else {
        if (q) void this.buscarAhora();
      }
      return;
    }

    // Usuario registrado: su VIN ya está en el garaje. Lo traemos y buscamos
    // con él, sin pedirle que lo escriba.
    if (usuarioSesion()) {
      void this.cargarVehiculoRegistrado(q);
      return;
    }
    if (q) this.buscarAhora();
  }

  /** Toma el primer vehículo con VIN válido del garaje del usuario y dispara
   *  la búsqueda por chasis. Si no hay VIN usable, cae al modo texto. */
  private async cargarVehiculoRegistrado(q: string, usarVinDelGaraje = true): Promise<void> {
    try {
      const vehiculos = await firstValueFrom(this.api.garaje(this.api.idComprador));
      const v = vehiculos.find(item => this.limpiarVin(item.vin ?? '').length === 17);
      if (!v) {
        if (q && !this.buscado()) this.buscarAhora();
        return;
      }
      if (usarVinDelGaraje) this.vin = this.limpiarVin(v.vin ?? '');
      this.vehiculoId = v.id;
      this.motorVin = v.engine_details ?? '';
      this.modeloVin = modeloBase(v.model) || this.activoSvc.activo().nombreLargo;
      if (q) await this.buscarAhora();
    } catch {
      // Si el garaje no responde, se mantiene el modo texto de siempre.
      if (q && !this.buscado()) this.buscarAhora();
    }
  }

  autoActual() { return this.autos[this.autoIdx()]; }

  limpiarVin(valor: string): string {
    return (valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17);
  }

  etiquetaVehiculo(): string {
    const v = this.vehiculoVin();
    if (v) {
      return `${v.brand ?? ''} ${this.modeloVin || v.model || ''}`.trim() || 'tu vehículo';
    }
    return `${this.autoActual().nombreLargo} ${this.autoActual().resumen}`.trim();
  }

  /** "Volkswagen Passat 2006" → "Passat 2006", para títulos humanos. */
  nombreCorto(): string {
    return this.etiquetaVehiculo().replace(/^(Volkswagen|VW)\s+/i, '').trim() || this.etiquetaVehiculo();
  }

  etiquetaConfianza(): string {
    switch (this.confianza()?.state) {
      case 'exacta': return 'Coincidencia exacta';
      case 'probable': return 'Coincidencia probable';
      case 'ambigua': return 'Coincidencia ambigua';
      case 'sin_resultados': return 'Sin coincidencias';
      default: return 'Repuestos sugeridos';
    }
  }

  /** Link al listado público real de ML para la pieza + auto activo (se abre en otra pestaña). */
  mercadoLibreUrl(): string {
    const q = (this.texto || '').trim();
    if (!q || this.esSintoma()) return '';
    const normalizar = (s: string) => s.toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const pieza = normalizar(q)
      .replace(/[^a-z0-9\s]/g, '')
      .trim().replace(/\s+/g, '-')
      // ML usa "parilla" (una sola r) en el slug de esta búsqueda.
      .replace(/\bparrilla\b/g, 'parilla');
    const modelo = this.vehiculoVin()
      ? normalizar(this.modeloVin || this.vehiculoVin()?.model || '').split(/\s+/).pop() || ''
      : normalizar(this.autoActual().nombreLargo).split(/\s+/).pop() || '';
    if (!pieza || !modelo) return '';
    const sufijo = `${pieza}-${modelo}`;
    return `https://listado.mercadolibre.com.ar/${sufijo}#D[A:${encodeURIComponent(`${pieza} ${modelo}`)}]`;
  }

  /** Con el buscador vacío no se muestra ningún resultado: volvemos al estado
   *  inicial y limpiamos la query de la URL para no dejar búsquedas huérfanas. */
  onTextoChange(valor: string): void {
    this.texto = valor;
    const norm = normalizarTexto(valor.trim());
    const original = normalizarTexto(this.sintomaOriginal());
    const variante = this.varianteActiva() ? normalizarTexto(this.varianteActiva()!.consulta) : '';
    if (this.sintomaOriginal() && norm !== original && norm !== variante) {
      this.sintomaOriginal.set('');
      this.varianteActiva.set(null);
    }
    if (valor.trim()) return;
    this.limpiarEstado();
    this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  limpiar(input?: HTMLInputElement): void {
    this.onTextoChange('');
    input?.focus();
  }

  private limpiarEstado(): void {
    this.buscado.set(false);
    this.resultados.set([]);
    this.catalogoAmpliado.set(false);
    this.analisis.set(null);
    this.confianza.set(null);
    this.chipsSugeridos.set([]);
    this.seleccionado.set(null);
    this.resumenAbierto.set(false);
    this.confirmacion.set('');
    this.errorSolicitud.set('');
    this.sintomaOriginal.set('');
    this.varianteActiva.set(null);
    this.mecanicosAbierto.set(false);
    this.delegacionHecha.set(null);
  }

  /** Un único buscador: si hay VIN del garaje se aplica por detrás; si no,
   *  se usa el auto activo. El usuario nunca ve ni tipea el VIN. */
  buscarAhora(): void {
    const q = this.texto.trim();
    if (!q) return;

    // Si la consulta describe un síntoma, la guía se activa y no se muestran
    // repuestos adivinados. Si es una pieza concreta, se limpia la guía.
    const guia = guiaParaSintoma(q);
    const variante = this.varianteActiva();
    if (guia || pareceSintoma(q)) {
      this.sintomaOriginal.set(q);
      if (!variante || normalizarTexto(q) !== normalizarTexto(variante.consulta)) {
        this.varianteActiva.set(null);
      }
    } else if (!variante || normalizarTexto(q) !== normalizarTexto(variante.consulta)) {
      this.sintomaOriginal.set('');
      this.varianteActiva.set(null);
    }

    this.buscado.set(true);
    if (this.vin.length === 17) {
      void this.buscarConVin(q);
      return;
    }
    this.vehiculoVin.set(null);
    this.router.navigate([], { queryParams: { q }, replaceUrl: true });
    void this.catalogo.buscar(
      q,
      datosVehiculo(this.autoActual().nombreLargo),
      { userType: this.modoMecanico() ? 'mechanic' : 'buyer' },
    ).then(() => this.actualizarAnalisis());
  }

  buscarSugerencia(s: string): void {
    this.texto = s;
    this.buscarAhora();
  }

  /** Decodificación interna del VIN ya registrado: filtra por ese vehículo. */
  private async buscarConVin(pieza: string): Promise<void> {
    const motor = this.motorVin.trim() || undefined;
    this.cargando.set(true);
    try {
      const dec = await firstValueFrom(this.api.decodeVin(this.vin, motor));
      this.vehiculoVin.set(dec);
      if (!this.modeloVin.trim() && dec.model) this.modeloVin = dec.model;
      await this.catalogo.buscar(pieza, {
        marca: dec.brand,
        modelo: this.modeloVin.trim() || dec.model || undefined,
        anio: dec.year ?? undefined,
        motorCodigo: dec.engine?.prefix ?? undefined,
      }, { vin: this.vin, engineNumber: motor, userType: this.modoMecanico() ? 'mechanic' : 'buyer' });
      this.actualizarAnalisis();
      this.router.navigate([], { queryParams: { q: pieza, vin: this.vin }, replaceUrl: true });
    } catch {
      // Si falla la decodificación, la búsqueda libre sigue funcionando.
      // Se espera a que termine: si no, el indicador de carga se apaga antes
      // de que lleguen los resultados y la pantalla queda vacía un instante.
      this.vehiculoVin.set(null);
      await this.catalogo.buscar(
        pieza,
        datosVehiculo(this.autoActual().nombreLargo),
        { userType: this.modoMecanico() ? 'mechanic' : 'buyer' },
      );
      this.actualizarAnalisis();
      this.router.navigate([], { queryParams: { q: pieza }, replaceUrl: true });
    } finally {
      this.cargando.set(false);
    }
  }

  cambiarAuto(i: string | number): void {
    const idx = Number(i);
    this.autoIdx.set(idx);
    const a = this.autos[idx];
    this.activoSvc.set({ nombre: a.corto, nombreLargo: a.nombreLargo, resumen: a.resumen, vin: 'DEMO', img: '' });
    // Cambiar el auto descarta el VIN: es una decisión manual del usuario.
    this.vin = '';
    this.vehiculoVin.set(null);
    if (this.texto.trim()) this.buscarAhora();
  }

  private actualizarAnalisis(): void {
    this.chipsSugeridos.set(chipsDeAnalisis(this.analisis()));
    this.confirmacion.set('');
    this.errorSolicitud.set('');
  }

  usarChip(chip: ChipSugerencia): void {
    this.texto = chip.consulta;
    this.buscarAhora();
  }

  toggleModoMecanico(modo: boolean): void {
    if (this.modoMecanico() === modo) return;
    this.modoMecanico.set(modo);
    if (this.texto.trim()) this.buscarAhora();
  }

  /** El comprador acota el síntoma con lo que observa. Se dispara la búsqueda
   *  real de esa variante y se conserva el síntoma original para la consulta. */
  elegirVariante(v: VarianteSintoma): void {
    this.varianteActiva.set(v);
    this.texto = v.consulta;
    this.buscarAhora();
    setTimeout(() => {
      document.querySelector('.variant-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
  }

  quitarVariante(): void {
    const original = this.sintomaOriginal();
    this.varianteActiva.set(null);
    this.texto = original || this.texto;
    this.buscarAhora();
  }

  /** Sin coincidencias reales, la descripción igual viaja al mostrador. */
  pedirConDescripcion(): void {
    const texto = this.consultaMostrador().trim();
    if (!texto) return;
    const pieza: RepuestoCandidato = {
      id: 'libre-' + normalizarTexto(texto).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
      nombre: texto,
      descripcionTecnica: 'Consulta libre · el mostrador interpreta la descripción',
      marca: '',
      compatibilidad: [],
      stockLocal: false,
      precioRango: 'A cotizar',
      fuente: 'toolbox-backend',
    };
    this.q.set(texto, 'buscar');
    this.q.setPiezas([pieza]);
    const foto = this.fotoPreview();
    if (foto) {
      this.q.fotoCliente.set(foto);
      this.q.fotosCliente.set([foto]);
    }
    void this.router.navigate(['/mi-lista']);
  }

  elegir(p: RepuestoCandidato): void {
    this.seleccionado.set(p);
    this.confirmacion.set('');
    this.errorSolicitud.set('');
    this.resumenAbierto.set(true);
  }

  cerrarResumen(): void {
    this.resumenAbierto.set(false);
  }

  async cambiarDestino(destino: 'comprador' | 'mecanico'): Promise<void> {
    this.destino.set(destino);
    if (destino === 'mecanico' && !this.mecanicos().length) {
      await this.cargarMecanicos();
    }
  }

  private async cargarMecanicos(): Promise<void> {
    this.mecanicosCargando.set(true);
    try {
      const lista = await firstValueFrom(this.api.mecanicos());
      this.mecanicos.set(lista);
      if (lista.length) this.mecanicoId.set(lista[0].id);
    } catch {
      this.mecanicos.set([]);
      this.delegarError.set('No se pudo cargar la lista de mecánicos.');
    } finally {
      this.mecanicosCargando.set(false);
    }
  }

  abrirMecanicos(): void {
    this.mecanicosAbierto.set(true);
    this.delegarError.set('');
    if (!this.mecanicos().length) void this.cargarMecanicos();
  }

  cerrarMecanicos(): void {
    this.mecanicosAbierto.set(false);
    this.delegacionHecha.set(null);
    this.delegarError.set('');
  }

  inicialesDe(m: MecanicoBackend): string {
    const nombre = (m.business_name || m.full_name || 'TB').trim();
    return nombre.split(/\s+/).filter(Boolean).slice(0, 2)
      .map(p => p[0]?.toUpperCase() ?? '').join('') || 'TB';
  }

  /** Delegación real: crea la solicitud con la descripción del síntoma y el
   *  vehículo del garaje, y genera el acceso del mecánico. */
  async delegarA(m: MecanicoBackend): Promise<void> {
    if (this.delegando()) return;
    if (!m.phone) {
      this.delegarError.set(`${m.full_name} no tiene teléfono cargado.`);
      return;
    }
    this.delegando.set(true);
    this.delegarError.set('');
    try {
      const garage = await firstValueFrom(this.api.garaje(this.api.idComprador));
      const vehiculo = garage[0];
      if (!vehiculo) throw new Error('No hay un vehículo registrado en tu garaje.');
      const descripcion = this.consultaMostrador().trim();
      if (!descripcion) throw new Error('Escribí o elegí un síntoma antes de delegar.');

      let fotoUrl: string | undefined;
      if (this.fotoArchivo) {
        fotoUrl = await firstValueFrom(this.api.subirFoto(this.fotoArchivo));
      }

      const solicitud = await firstValueFrom(this.api.crearSolicitud({
        customerId: this.api.idComprador,
        vehicleId: vehiculo.id,
        isDelegated: true,
        urgencyLevel: 'STANDARD',
        items: [{
          partName: descripcion.slice(0, 120),
          description: `Diagnóstico asistido: ${descripcion}`,
          quantity: 1,
          samplePhotoUrl: fotoUrl,
        }],
      }));

      const delegacion = await firstValueFrom(this.api.delegar({
        partsRequestId: solicitud.id,
        mechanicName: m.business_name || m.full_name,
        mechanicPhone: m.phone,
      }));

      this.delegacionHecha.set({
        nombre: m.business_name || m.full_name,
        link: delegacion.accessUrl,
        vence: delegacion.expiresAt,
      });
    } catch (e) {
      this.delegarError.set(
        e instanceof Error ? e.message : 'No se pudo enviar la consulta al mecánico.',
      );
    } finally {
      this.delegando.set(false);
    }
  }

  onFoto(event: Event): void {
    const input = event.target as HTMLInputElement;
    const archivo = input.files?.[0] ?? null;
    input.value = '';
    if (!archivo) return;
    if (!archivo.type.startsWith('image/')) {
      this.fotoError.set('Elegí una imagen para adjuntar.');
      return;
    }
    if (archivo.size > 10 * 1024 * 1024) {
      this.fotoError.set('La foto supera 10 MB. Elegí una más chica.');
      return;
    }
    this.fotoArchivo = archivo;
    this.fotoError.set('');
    const reader = new FileReader();
    reader.onload = () => this.fotoPreview.set(String(reader.result ?? ''));
    reader.readAsDataURL(archivo);
  }

  quitarFoto(): void {
    this.fotoArchivo = null;
    this.fotoPreview.set('');
    this.fotoError.set('');
  }

  onFotoPieza(event: Event): void {
    const input = event.target as HTMLInputElement;
    const archivo = input.files?.[0] ?? null;
    if (!archivo) {
      this.fotoArchivo = null;
      this.fotoPreview.set('');
      return;
    }
    if (archivo.size > 10 * 1024 * 1024) {
      this.errorSolicitud.set('La foto supera 10 MB. Elegí una más chica.');
      input.value = '';
      return;
    }
    this.fotoArchivo = archivo;
    const reader = new FileReader();
    reader.onload = () => this.fotoPreview.set(String(reader.result ?? ''));
    reader.readAsDataURL(archivo);
  }

  /** Nada se envía sin el resumen confirmado. Reutiliza los endpoints reales
   *  de solicitudes, subida de fotos y delegación ya existentes. */
  async confirmarSolicitud(): Promise<void> {
    const pieza = this.seleccionado();
    if (!pieza) {
      this.cerrarResumen();
      return;
    }
    this.enviando.set(true);
    this.errorSolicitud.set('');
    try {
      let vehiculoId = this.vehiculoId;
      if (!vehiculoId) {
        const garage = await firstValueFrom(this.api.garaje(this.api.idComprador));
        vehiculoId = garage[0]?.id ?? '';
      }
      if (!vehiculoId) throw new Error('No hay un vehículo registrado para la solicitud.');

      const fotoUrl = this.fotoArchivo
        ? await firstValueFrom(this.api.subirFoto(this.fotoArchivo))
        : undefined;
      const descripcion = [
        this.analisis()?.normalized ? `Interpretación: ${this.analisis()!.normalized}` : '',
        this.confianza()?.state ? `Coincidencia: ${this.confianza()!.state}` : '',
        `Fuente: ${pieza.fuente}`,
      ].filter(Boolean).join(' · ');

      const solicitud = await firstValueFrom(this.api.crearSolicitud({
        customerId: this.api.idComprador,
        vehicleId: vehiculoId,
        isDelegated: this.destino() === 'mecanico',
        urgencyLevel: 'STANDARD',
        items: [{
          partName: pieza.nombre,
          partNumber: pieza.numeroOem,
          description: descripcion,
          quantity: this.analisis()?.quantity ?? 1,
          samplePhotoUrl: fotoUrl,
        }],
      }));

      if (this.destino() === 'mecanico') {
        const mecanico = this.mecanicos().find(m => m.id === this.mecanicoId()) ?? this.mecanicos()[0];
        if (!mecanico) throw new Error('Elegí un mecánico para delegar la solicitud.');
        await firstValueFrom(this.api.delegar({
          partsRequestId: solicitud.id,
          mechanicName: mecanico.business_name || mecanico.full_name,
          mechanicPhone: mecanico.phone ?? '',
        }));
      }

      this.confirmacion.set(this.destino() === 'mecanico'
        ? 'Solicitud enviada a tu mecánico. Te compartimos el link de acceso.'
        : 'Solicitud enviada. Los repuesteros van a cotizarte con foto y precio.');
      this.resumenAbierto.set(false);
      this.fotoArchivo = null;
      this.fotoPreview.set('');
    } catch (e) {
      this.errorSolicitud.set(
        e instanceof Error ? e.message : 'No se pudo enviar la solicitud. Intentá de nuevo.',
      );
    } finally {
      this.enviando.set(false);
    }
  }

  /** Fallback cuando la foto no carga: muestra un placeholder genérico en lugar de ocultar el elemento. */
  onImgError(event: Event): void {
    const img = event.target as HTMLImageElement;
    // Evitar bucle infinito si el placeholder también falla
    if (!img.src.endsWith('/img/rep-filtro.jpg')) {
      img.src = '/img/rep-filtro.jpg';
    } else {
      img.style.opacity = '0.3';
    }
  }
}
