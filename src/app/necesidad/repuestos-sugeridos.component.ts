import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CatalogoRepuestosService } from '../../application/services/catalogo-repuestos.angular.service';
import {
  CategoriaTaxonomia, DemoApiService, ParteCatalogoBackend, SubCategoriaTaxonomia, usuarioSesion,
} from '../../application/services/demo-api.service';
import { SearchQueryService } from '../../application/services/search-query.service';
import { IconoSistemaComponent } from '../shared/icono-sistema.component';
import { IlustracionRepuestoComponent } from '../shared/ilustracion-repuesto.component';
import { VehiculoActivoService } from '../../application/services/vehiculo-activo.service';
import { normalizarTexto, type RepuestoCandidato } from '../../domain/models/repuesto';
import { rolSesion } from '../sesion';

/** Sinónimos reales del diccionario del motor de búsqueda. Se usan sólo para
 *  interpretar la taxonomía y consultar el catálogo; nunca inventan referencias. */
const ALIAS_SUBCATEGORIAS: Record<string, string[]> = {
  'pastillas-freno': ['pastillas de freno', 'balatas'],
  'discos-freno': ['discos de freno'],
  'liquido-frenos': ['liquido de frenos'],
  'mordaza-cilindro': ['mordaza', 'caliper', 'cilindro de rueda'],
  'freno-mano': ['freno de mano'],
  'tambores': ['tambor de freno'],
  'filtro-aceite': ['filtro de aceite'],
  'filtro-aire': ['filtro de aire'],
  'bujias': ['bujias', 'bujia'],
  'bobinas': ['bobina de encendido'],
  'correa-distribucion': ['distribucion', 'correa'],
  'cadena-distribucion': ['cadena de distribucion'],
  'tensor-rodamiento': ['tensor', 'rodamiento de distribucion'],
  'inyectores': ['inyector'],
  'kit-embrague': ['embrague'],
  'soporte-motor': ['soporte de motor'],
  'rodamiento-rueda': ['rodamiento de rueda'],
  'tripode': ['tripode', 'semieje'],
  'amortiguadores': ['amortiguador'],
  'rotula': ['rotula'],
  'extremo-cremallera': ['extremo de direccion', 'terminal de direccion'],
  'bujes-brazo': ['buje de tijera', 'buje de brazo'],
  'barra-estabilizadora': ['bieleta', 'estabilizadora'],
  'resortes': ['resorte', 'ballesta'],
  'alternador': ['alternador'],
  'motor-arranque': ['motor de arranque'],
  'bateria': ['bateria'],
  'regulador': ['regulador de voltaje'],
  'fusibles': ['fusible', 'rele'],
  'ecu': ['ecu', 'modulo de control'],
  'sensor-map': ['sensor map', 'sensor maf'],
  'sensor-lambda': ['sonda lambda', 'sensor de oxigeno'],
  'sensor-velocidad': ['sensor de velocidad', 'sensor abs'],
  'radiador': ['radiador'],
  'bomba-agua': ['bomba de agua'],
  'termostato': ['termostato'],
  'mangueras': ['manguera de refrigeracion'],
  'compresor-ac': ['compresor de aire acondicionado', 'compresor de climatizacion'],
  'condensador': ['condensador de aire acondicionado'],
  'electroventilador': ['electroventilador'],
  'catalizador': ['catalizador'],
  'sonda-oxigeno': ['sonda de oxigeno', 'sonda lambda'],
  'valvula-egr-dpf': ['valvula egr', 'valvula dpf'],
  'bomba-combustible': ['bomba de combustible', 'bomba de nafta', 'bomba de gasoil'],
  'filtro-combustible': ['filtro de combustible', 'filtro de nafta', 'filtro de gasoil'],
  'turbo': ['turbo'],
  'cuerpo-mariposa': ['cuerpo de mariposa', 'carburador'],
  'filtro-habitaculo': ['filtro de habitaculo'],
  'filtro-cabina': ['filtro de cabina'],
  'filtro-aceite-aro': ['filtro de aceite'],
  'aceite-motor': ['aceite de motor'],
  'aceite-caja': ['aceite de caja'],
  'refrigerante': ['refrigerante', 'anticongelante'],
  'grasa': ['grasa', 'lubricante'],
  'neumaticos': ['neumatico'],
  'llantas': ['llanta'],
  'paragolpes': ['paragolpes', 'defensa'],
  'vidrio': ['vidrio', 'parabrisas'],
  'optica': ['optica', 'faro'],
  'espejo': ['espejo'],
};

const PALABRAS_VACIAS = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'y', 'o', 'un', 'una', 'para', 'con', 'en',
  'sistema', 'repuesto', 'repuestos', 'pieza', 'piezas', 'kit', 'y', 'a',
]);

/** "Sé qué repuesto necesito": buscador directo + piezas frecuentes reales.
 *  Al elegir una pieza o buscar, se muestran los resultados del catálogo con
 *  selección real que alimenta POST /parts-requests/. */
@Component({
  selector: 'app-repuestos-sugeridos',
  standalone: true,
  imports: [RouterLink, IlustracionRepuestoComponent, IconoSistemaComponent],
  templateUrl: './repuestos-sugeridos.component.html',
  styleUrl: './repuestos-sugeridos.component.css',
})
export class RepuestosSugeridosComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly catalogo = inject(CatalogoRepuestosService);
  private readonly api = inject(DemoApiService);
  private readonly q = inject(SearchQueryService);
  private readonly activoSvc = inject(VehiculoActivoService);

  readonly rol = rolSesion;
  readonly auto = this.activoSvc.activo;
  readonly consultaInicial = this.route.snapshot.queryParamMap.get('q')?.trim() ?? '';

  readonly descripcion = signal(this.consultaInicial);
  readonly filtro = signal('');
  readonly buscado = signal(false);
  readonly error = signal('');
  readonly cargando = this.catalogo.cargando;
  readonly analisis = this.catalogo.analisis;
  readonly confianza = this.catalogo.confianza;
  readonly resultados = this.catalogo.resultados;

  readonly seleccionadas = this.q.piezasSeleccionadas;

  /** Foto de muestra que adjuntó el cliente en el flujo de necesidad. */
  readonly fotoCliente = this.q.fotoCliente;

  /** Catálogo real de la red: base del flujo progresivo por categorías. */
  readonly frecuentes = signal<RepuestoCandidato[]>([]);
  readonly cargandoFrecuentes = signal(true);

  /** Taxonomía real del backend: 14 sistemas y sus subcategorías activas. */
  readonly taxonomia = signal<CategoriaTaxonomia[]>([]);
  readonly cargandoTaxonomia = signal(true);

  /** Paso del asistente: 0 sistema · 1 repuesto · 2 confirmación. */
  readonly paso = signal(0);
  readonly sistemaSeleccionado = signal<CategoriaTaxonomia | null>(null);
  readonly subcategoriaSeleccionada = signal<SubCategoriaTaxonomia | null>(null);
  readonly piezaSeleccionada = signal<RepuestoCandidato | null>(null);
  readonly consultaLibre = signal<string | null>(null);
  readonly filtroOpciones = signal('');
  readonly piezasSugeridas = signal<RepuestoCandidato[]>([]);
  readonly cargandoPiezasSugeridas = signal(false);
  readonly mostrarTodosSistemas = signal(false);

  readonly totalCoincidencias = computed(() => this.catalogo.resultados().length);

  readonly arbol = computed(() => this.taxonomia().length ? this.taxonomia() : this.taxonomiaFallback());

  readonly sistemas = computed(() => {
    const texto = normalizarTexto(this.filtroOpciones());
    if (!texto) return this.arbol();
    return this.arbol().filter(c =>
      normalizarTexto(c.name).includes(texto)
      || c.subcategories.some(s => normalizarTexto(s.name).includes(texto)));
  });

  /** Progresivo: 6 sistemas principales; el filtro siempre muestra todas las coincidencias. */
  readonly sistemasVisibles = computed(() => {
    if (this.filtroOpciones().trim() || this.mostrarTodosSistemas()) return this.sistemas();
    return this.sistemas().slice(0, 6);
  });

  readonly etiquetaVerSistemas = computed(() =>
    this.mostrarTodosSistemas() ? 'Ver menos ↑' : `Ver las ${this.arbol().length} ↓`);

  readonly subcategorias = computed(() => {
    const sistema = this.sistemaSeleccionado();
    if (!sistema) return [];
    const texto = normalizarTexto(this.filtroOpciones());
    return texto
      ? sistema.subcategories.filter(s => normalizarTexto(s.name).includes(texto))
      : sistema.subcategories;
  });

  readonly totalPorSistema = computed(() => {
    const conteo = new Map<string, number>();
    for (const p of this.frecuentes()) {
      for (const c of this.arbol()) {
        if (c.subcategories.some(s => this.coincideSubcategoria(s, p))) {
          conteo.set(c.slug, (conteo.get(c.slug) ?? 0) + 1);
        }
      }
    }
    return conteo;
  });

  readonly totalPorSubcategoria = computed(() => {
    const conteo = new Map<string, number>();
    for (const p of this.frecuentes()) {
      for (const s of this.sistemaSeleccionado()?.subcategories ?? []) {
        if (this.coincideSubcategoria(s, p)) {
          conteo.set(s.slug, (conteo.get(s.slug) ?? 0) + 1);
        }
      }
    }
    return conteo;
  });

  readonly cargandoOpciones = computed(() => this.cargandoFrecuentes() || this.cargandoTaxonomia());

  readonly categoria = computed(() =>
    this.analisis()?.categories?.[0]?.nombre
    || this.analisis()?.normalized
    || 'Repuestos sugeridos');

  readonly etiquetaConfianza = computed(() => {
    switch (this.confianza()?.state) {
      case 'exacta': return 'Coincidencia exacta';
      case 'probable': return 'Coincidencia probable';
      case 'ambigua': return 'Coincidencia ambigua';
      case 'sin_resultados': return 'Sin coincidencias';
      default: return 'Repuestos sugeridos';
    }
  });

  private readonly sesion = usuarioSesion();
  readonly nombreUsuario = this.sesion?.nombre ?? 'Modo demo';
  readonly iniciales = (this.sesion?.nombre ?? 'TB')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0]?.toUpperCase() ?? '')
    .join('') || 'TB';

  ngOnInit(): void {
    void this.cargarFrecuentes();
    void this.cargarTaxonomia();
    if (this.consultaInicial) void this.buscar(this.consultaInicial);
  }

  /** El buscador filtra la grilla en vivo; "Continuar" lanza la búsqueda real. */
  onFiltro(event: Event): void {
    this.filtro.set((event.target as HTMLInputElement).value);
  }

  continuar(event?: Event): void {
    event?.preventDefault();
    void this.buscar(this.filtro());
  }

  /** Tocar una pieza frecuente carga sus resultados reales para pedir precios. */
  elegirFrecuente(p: RepuestoCandidato): void {
    this.filtro.set('');
    void this.buscar(p.numeroOem || p.nombre);
  }

  onFiltroOpciones(event: Event): void {
    this.filtroOpciones.set((event.target as HTMLInputElement).value);
  }

  toggleSistemas(): void {
    this.mostrarTodosSistemas.update(v => !v);
  }

  /** Subtítulo derivado de la taxonomía real: nunca inventamos descripciones. */
  resumenSistema(sistema: CategoriaTaxonomia): string {
    const nombres = sistema.subcategories.slice(0, 3).map(s => s.name);
    return nombres.length ? nombres.join(' · ') : 'Sin subcategorías disponibles';
  }

  verMiLista(): void {
    void this.router.navigate(['/mi-lista']);
  }

  elegirSistema(sistema: CategoriaTaxonomia): void {
    this.sistemaSeleccionado.set(sistema);
    this.subcategoriaSeleccionada.set(null);
    this.piezaSeleccionada.set(null);
    this.consultaLibre.set(null);
    this.piezasSugeridas.set([]);
    this.filtroOpciones.set('');
    this.paso.set(1);
  }

  elegirSubcategoria(subcategoria: SubCategoriaTaxonomia): void {
    this.subcategoriaSeleccionada.set(subcategoria);
    this.piezaSeleccionada.set(null);
    this.consultaLibre.set(null);
    this.filtroOpciones.set('');
    void this.cargarPiezasSugeridas(subcategoria);
  }

  elegirPieza(p: RepuestoCandidato): void {
    this.piezaSeleccionada.set(p);
    this.consultaLibre.set(null);
    this.paso.set(2);
  }

  /** Cuando la taxonomía no tiene coincidencias conectadas, se consulta igual
   *  con el término real de la categoría. No se inventa ninguna pieza. */
  continuarConsulta(): void {
    const subcategoria = this.subcategoriaSeleccionada();
    if (!subcategoria) return;
    this.piezaSeleccionada.set(null);
    this.consultaLibre.set(subcategoria.name);
    this.paso.set(2);
  }

  volverPaso(): void {
    if (this.paso() === 2) {
      this.piezaSeleccionada.set(null);
      this.consultaLibre.set(null);
      this.paso.set(1);
    } else if (this.paso() === 1) {
      this.sistemaSeleccionado.set(null);
      this.subcategoriaSeleccionada.set(null);
      this.piezaSeleccionada.set(null);
      this.consultaLibre.set(null);
      this.piezasSugeridas.set([]);
      this.filtroOpciones.set('');
      this.paso.set(0);
    }
  }

  confirmarPieza(): void {
    const consulta = this.piezaSeleccionada()?.numeroOem
      || this.piezaSeleccionada()?.nombre
      || this.consultaLibre();
    if (consulta) void this.buscar(consulta);
  }

  reiniciarFlujo(): void {
    this.paso.set(0);
    this.sistemaSeleccionado.set(null);
    this.subcategoriaSeleccionada.set(null);
    this.piezaSeleccionada.set(null);
    this.consultaLibre.set(null);
    this.piezasSugeridas.set([]);
    this.filtroOpciones.set('');
  }

  async volverAlBuscador(): Promise<void> {
    this.reiniciarFlujo();
    this.buscado.set(false);
    this.descripcion.set('');
    this.filtro.set('');
    this.error.set('');
    this.q.limpiarPiezas();
    void this.catalogo.buscar('');
    await this.router.navigate(['/repuestos-sugeridos']);
    void this.cargarFrecuentes();
  }

  /** Texto vacío = 0 resultados: no se muestra ninguna pieza inventada. */
  async buscar(texto?: string): Promise<void> {
    const consulta = (texto ?? this.filtro()).trim();
    this.descripcion.set(consulta);
    this.q.limpiarPiezas();

    if (!consulta) {
      this.error.set('Escribí el nombre del repuesto o el código para ver sugerencias.');
      this.buscado.set(false);
      void this.catalogo.buscar('');
      return;
    }

    this.error.set('');
    this.buscado.set(true);
    this.q.set(consulta, 'sugeridos');
    const { vehiculo, ctx } = this.contextoVehiculo();
    await this.catalogo.buscar(consulta, vehiculo, ctx);

    // Igual que el prototipo: la primera sugerencia arranca en la lista.
    const primera = this.catalogo.resultados()[0];
    if (primera) this.q.setPiezas([primera]);

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { q: consulta },
      replaceUrl: true,
    });
  }

  alternar(pieza: RepuestoCandidato): void {
    this.q.alternarPieza(pieza);
  }

  estaSeleccionada(pieza: RepuestoCandidato): boolean {
    return this.q.piezasSeleccionadas().some(p => p.id === pieza.id);
  }

  /** Etiqueta "Más probable" sólo sobre el primer resultado y sólo cuando el
   *  motor de búsqueda informó una coincidencia exacta o probable. */
  esMasProbable(indice: number): boolean {
    if (indice !== 0) return false;
    const estado = this.confianza()?.state;
    return estado === 'exacta' || estado === 'probable';
  }

  verLista(): void {
    if (!this.seleccionadas().length) return;
    void this.router.navigate(['/mi-lista']);
  }

  /** Sin coincidencias de catálogo, la descripción libre igual se envía al
   *  mostrador: no hace falta un código para pedir cotización. */
  pedirConDescripcion(): void {
    const texto = this.descripcion().trim();
    if (!texto) return;
    const pieza: RepuestoCandidato = {
      id: 'libre-' + normalizarTexto(texto).replace(/\s+/g, '-'),
      nombre: texto,
      descripcionTecnica: 'Consulta libre · el mostrador interpreta la descripción',
      marca: '',
      compatibilidad: [],
      stockLocal: false,
      precioRango: 'A cotizar',
      fuente: 'toolbox-backend',
    };
    this.q.set(texto, 'sugeridos');
    this.q.setPiezas([pieza]);
    void this.router.navigate(['/mi-lista']);
  }

  abrirIdentificacion(): void {
    void this.router.navigate(['/identificacion-necesidad'], {
      queryParams: {
        q: this.descripcion(),
        destino: 'sugeridos',
      },
    });
  }

  volver(): void {
    void this.router.navigate(['/camino-comprador'], {
      queryParams: this.descripcion() ? { q: this.descripcion() } : {},
    });
  }

  onImgError(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (!img.src.endsWith('/img/rep-filtro.jpg')) img.src = '/img/rep-filtro.jpg';
  }

  /** Si la foto de muestra del cliente no carga, se deja sólo el texto. */
  onFotoClienteError(event: Event): void {
    (event.target as HTMLImageElement).style.display = 'none';
  }

  private async cargarTaxonomia(): Promise<void> {
    this.cargandoTaxonomia.set(true);
    try {
      this.taxonomia.set(await firstValueFrom(this.api.taxonomy()));
    } catch {
      this.taxonomia.set([]);
    } finally {
      this.cargandoTaxonomia.set(false);
    }
  }

  private async cargarPiezasSugeridas(subcategoria: SubCategoriaTaxonomia): Promise<void> {
    this.cargandoPiezasSugeridas.set(true);
    this.piezasSugeridas.set([]);
    try {
      const partes = await firstValueFrom(this.api.catalogo(this.consultaDeSubcategoria(subcategoria)));
      const { vehiculo } = this.contextoVehiculo();
      const piezas = partes
        .map(p => this.mapearFrecuente(p))
        .filter(p => this.coincideSubcategoria(subcategoria, p) && this.catalogo.esCompatible(p, vehiculo));
      this.piezasSugeridas.set(piezas.slice(0, 12));
    } catch {
      this.piezasSugeridas.set([]);
    } finally {
      this.cargandoPiezasSugeridas.set(false);
    }
  }

  /** Consulta corta y real: usa el sinónimo del motor o las palabras clave de
   *  la subcategoría. Nunca agrega códigos de referencia inventados. */
  private consultaDeSubcategoria(subcategoria: SubCategoriaTaxonomia): string {
    return ALIAS_SUBCATEGORIAS[subcategoria.slug]?.[0]
      || this.terminos(subcategoria.name).slice(0, 2).join(' ')
      || subcategoria.name;
  }

  private coincideSubcategoria(subcategoria: SubCategoriaTaxonomia, pieza: RepuestoCandidato): boolean {
    const texto = normalizarTexto(`${pieza.nombre} ${pieza.descripcionTecnica}`);
    const alias = ALIAS_SUBCATEGORIAS[subcategoria.slug] ?? [];
    if (alias.some(a => texto.includes(normalizarTexto(a)))) return true;

    const terminos = this.terminos(subcategoria.name)
      .filter(t => t.length > 2 && !PALABRAS_VACIAS.has(t));
    if (!terminos.length) return false;
    const encontrados = terminos.filter(t => texto.includes(t)).length;
    return encontrados >= Math.min(2, terminos.length);
  }

  private terminos(texto: string): string[] {
    return normalizarTexto(texto)
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .map(t => {
        if (t.length > 5 && t.endsWith('es')) return t.slice(0, -2);
        if (t.length > 4 && t.endsWith('s')) return t.slice(0, -1);
        return t;
      });
  }

  /** Si la taxonomía del backend no responde, se usa una árbol mínimo armado
   *  con los nombres reales del catálogo conectado. */
  private taxonomiaFallback(): CategoriaTaxonomia[] {
    const grupos = new Map<string, RepuestoCandidato[]>();
    for (const p of this.frecuentes()) {
      const nombre = this.categoriaDe(p);
      const lista = grupos.get(nombre) ?? [];
      lista.push(p);
      grupos.set(nombre, lista);
    }
    return [...grupos.entries()].map(([nombre, piezas], i) => {
      const slug = normalizarTexto(nombre).replace(/\s+/g, '-');
      return {
        slug,
        name: nombre,
        icon: null,
        sort_order: i + 1,
        subcategories: [{
          id: `fallback-${slug}`,
          slug,
          name: nombre,
          icon: null,
          applies_to_engines: [],
          position_required: false,
          position_options: [],
          sort_order: 10,
        }],
      };
    });
  }

  private async cargarFrecuentes(): Promise<void> {
    this.cargandoFrecuentes.set(true);
    try {
      const partes = await firstValueFrom(this.api.catalogo(''));
      const { vehiculo } = this.contextoVehiculo();
      const piezas = partes
        .map(p => this.mapearFrecuente(p))
        .filter(p => this.catalogo.esCompatible(p, vehiculo))
        .slice(0, 60);
      this.frecuentes.set(piezas);
    } catch {
      this.frecuentes.set([]);
    } finally {
      this.cargandoFrecuentes.set(false);
    }
  }

  /** Categoría orientativa derivada del nombre real publicado en el catálogo. */
  private categoriaDe(p: RepuestoCandidato): string {
    const texto = normalizarTexto(`${p.nombre} ${p.descripcionTecnica}`);
    if (/freno|pastilla|balata|disco|pinza|caliper/.test(texto)) return 'Frenos';
    if (/filtro/.test(texto)) return 'Filtros';
    if (/amortigu|suspension|resorte|muelle|shock/.test(texto)) return 'Suspensión';
    if (/bujia|encendido|chispa|ignicion|vela/.test(texto)) return 'Encendido';
    if (/distribucion|correa|banda|tensor|bomba de agua/.test(texto)) return 'Distribución';
    return 'Otros repuestos';
  }

  private mapearFrecuente(p: ParteCatalogoBackend): RepuestoCandidato {
    return {
      id: 'tb-' + p.id,
      nombre: p.part_name.charAt(0).toUpperCase() + p.part_name.slice(1),
      descripcionTecnica: p.times_quoted === 1
        ? 'Cotizado 1 vez en la red Hoy Repuestos'
        : `Cotizado ${p.times_quoted} veces en la red Hoy Repuestos`,
      marca: 'Red Hoy Repuestos',
      numeroOem: p.part_number ?? undefined,
      compatibilidad: [],
      stockLocal: p.last_quoted_price != null,
      precioRango: p.last_quoted_price != null
        ? `desde $ ${p.last_quoted_price.toLocaleString('es-AR')}` : 'A cotizar',
      fuente: 'toolbox-backend',
      imagen: p.default_photo_url ?? undefined,
    };
  }

  private contextoVehiculo(): {
    vehiculo: { marca: string; modelo: string };
    ctx: { vin?: string; userType: 'buyer' };
  } {
    const nombre = this.auto().nombreLargo || this.auto().nombre || '';
    const marcas = ['Volkswagen', 'Toyota', 'Ford', 'Chevrolet', 'Fiat', 'Renault', 'Peugeot'];
    const partes = nombre.split(/\s+/);
    const marca = partes.find(p => marcas.includes(p)) ?? '';
    const modelo = partes.filter(p => p !== marca).join(' ').trim();
    const vin = this.auto().vin || '';
    return {
      vehiculo: { marca, modelo },
      // El VIN del garaje recién se aplica si es un chasis real de 17 caracteres.
      ctx: { vin: vin.length === 17 ? vin : undefined, userType: 'buyer' },
    };
  }
}
