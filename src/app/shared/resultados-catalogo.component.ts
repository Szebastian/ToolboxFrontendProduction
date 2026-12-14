import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, computed, signal } from '@angular/core';
import type { RepuestoCandidato } from '../../domain/models/repuesto';
import { IlustracionRepuestoComponent } from './ilustracion-repuesto.component';
import {
  conteos, filtrarYOrdenar, proveedorDe,
  type FiltrosResultados,
} from './resultados-view';

/** Grilla de resultados con filtros, inspirada en el formato de búsqueda de
 *  catálogos de repuestos. Todos los datos son los reales del catálogo propio
 *  y publicaciones de ML; no se consulta ni se copia de sitios terceros. */
@Component({
  selector: 'app-resultados-catalogo',
  standalone: true,
  imports: [CommonModule, IlustracionRepuestoComponent],
  template: `
    <section class="rc-root">
      <div class="rc-bar">
        <div class="flex items-center gap-3 flex-wrap">
          <span class="rc-eyebrow">Resultados</span>
          <strong class="rc-count">{{ visibles().length }}</strong>
          @if (consulta) { <span class="rc-sub">para «{{ consulta }}»</span> }
        </div>
        @if (mensajeConfianza) {
          <span class="rc-conf">{{ etiquetaConfianza }} · {{ mensajeConfianza }}</span>
        }
      </div>

      <div class="rc-layout">
        @if (mostrarFiltros) {
        <aside class="rc-side">
          <div class="rc-panel">
            <div class="rc-panel-head">
              <h3>Refinar</h3>
              <button type="button" class="rc-link" (click)="limpiar()">Limpiar todo</button>
            </div>

            @if (hayFiltros()) {
              <div class="rc-selected">
                @for (c of filtros().categorias; track c) {
                  <button type="button" class="rc-chip-on" (click)="toggleCategoria(c)">{{ c }} ✕</button>
                }
                @for (c of filtros().proveedores; track c) {
                  <button type="button" class="rc-chip-on" (click)="toggleProveedor(c)">{{ c }} ✕</button>
                }
              </div>
            }

            <div class="rc-group">
              <h4>Categoría</h4>
              @for (c of categorias(); track c.etiqueta) {
                <button type="button" class="rc-option"
                        [class.rc-option-on]="filtros().categorias.includes(c.etiqueta)"
                        [attr.aria-pressed]="filtros().categorias.includes(c.etiqueta)"
                        (click)="toggleCategoria(c.etiqueta)">
                  <span>{{ c.etiqueta }}</span><span class="rc-num">{{ c.total }}</span>
                </button>
              }
            </div>

            <div class="rc-group">
              <h4>Proveedor</h4>
              @for (c of proveedores(); track c.etiqueta) {
                <button type="button" class="rc-option"
                        [class.rc-option-on]="filtros().proveedores.includes(c.etiqueta)"
                        [attr.aria-pressed]="filtros().proveedores.includes(c.etiqueta)"
                        (click)="toggleProveedor(c.etiqueta)">
                  <span>{{ c.etiqueta }}</span><span class="rc-num">{{ c.total }}</span>
                </button>
              }
            </div>
          </div>
        </aside>
        }

        <div class="rc-main">
          @if (mostrarFiltros) {
          <div class="rc-movil">
            <div class="rc-movil-head">
              <span>Refinar</span>
              <button type="button" class="rc-link" (click)="limpiar()">Limpiar</button>
            </div>
            <div class="rc-movil-chips">
              @for (c of categorias(); track c.etiqueta) {
                <button type="button" class="rc-chip"
                        [class.rc-chip-on]="filtros().categorias.includes(c.etiqueta)"
                        (click)="toggleCategoria(c.etiqueta)">{{ c.etiqueta }} · {{ c.total }}</button>
              }
              @for (c of proveedores(); track c.etiqueta) {
                <button type="button" class="rc-chip"
                        [class.rc-chip-on]="filtros().proveedores.includes(c.etiqueta)"
                        (click)="toggleProveedor(c.etiqueta)">{{ c.etiqueta }} · {{ c.total }}</button>
              }
            </div>
          </div>
          }

          <div class="rc-orden">
            <span class="rc-orden-label">Ordenados por relevancia</span>
          </div>

          @if (cargando) {
            <p class="rc-estado">Buscando en el catálogo…</p>
          } @else if (!visibles().length) {
            <div class="rc-vacio">
              <p class="rc-vacio-titulo">Sin resultados con estos filtros</p>
              <p>{{ mensajeVacio }}</p>
              <button type="button" class="rc-accion rc-accion-clara" (click)="limpiar()">Limpiar filtros</button>
            </div>
          } @else {
            <div [class.rc-grid]="presentacion === 'grid'" [class.rc-lista]="presentacion === 'lista'">
              @for (p of visibles(); track p.id) {
                <article class="rc-card">
                  <div class="rc-media">
                    <img [src]="p.imagen || '/img/rep-filtro.jpg'" [alt]="p.nombre"
                         (error)="onImgError($event)" loading="lazy" />
                  </div>
                  <div class="rc-diagrama">
                    <app-ilustracion-repuesto [nombre]="p.nombre" [tamano]="presentacion === 'lista' ? 48 : 76"
                                              class="rc-diagrama-img" />
                    <div class="rc-diagrama-copy">
                      <p class="rc-diagrama-titulo">Ilustración Hoy Repuestos</p>
                      <p class="rc-diagrama-nota">Vista orientativa · no confirma compatibilidad con tu vehículo</p>
                    </div>
                  </div>
                  <div class="rc-body">
                    <p class="rc-code">{{ p.numeroOem || 'Sin código de referencia' }}</p>
                    <h3 class="rc-title">{{ p.nombre }}</h3>
                    <p class="rc-desc">{{ p.descripcionTecnica }}</p>
                    <div class="rc-meta">
                      <span class="rc-source">{{ proveedorDe(p) }}</span>
                    </div>
                    @if (p.permalink) {
                      <a class="rc-fuente" [href]="p.permalink" target="_blank" rel="noopener noreferrer">Ver en la fuente ↗</a>
                    }
                    @if (modoLista) {
                      <button type="button" class="rc-accion"
                              [class.rc-accion-on]="estaSeleccionada(p)"
                              [attr.aria-pressed]="estaSeleccionada(p)"
                              (click)="alternar.emit(p)">
                        {{ estaSeleccionada(p) ? 'En lista ✓' : '+ Sumar a lista' }}
                      </button>
                    } @else {
                      <button type="button" class="rc-accion" (click)="elegir.emit(p)">
                        Elegir y pedir cotización →
                      </button>
                    }
                  </div>
                </article>
              }
            </div>
          }
        </div>
      </div>
    </section>
  `,
})
export class ResultadosCatalogoComponent {
  private readonly resultadosInternos = signal<RepuestoCandidato[]>([]);

  @Input({ required: true })
  set resultados(valor: RepuestoCandidato[]) {
    this.resultadosInternos.set(valor ?? []);
  }

  @Input() cargando = false;
  @Input() consulta = '';
  @Input() etiquetaConfianza = '';
  @Input() mensajeConfianza = '';
  @Input() mensajeVacio = 'Probá con otra categoría, otro proveedor o limpiá los filtros.';
  /** `lista` muestra una fila por resultado (requisito de `/buscar`). */
  @Input() presentacion: 'grid' | 'lista' = 'grid';
  /** Cambia el CTA a «+ Sumar a lista» y emite `alternar`. */
  @Input() modoLista = false;
  /** `/repuestos-sugeridos` muestra la lista directa, sin panel de refinamiento. */
  @Input() mostrarFiltros = true;
  @Input() seleccionadas: string[] = [];

  @Output() readonly elegir = new EventEmitter<RepuestoCandidato>();
  @Output() readonly alternar = new EventEmitter<RepuestoCandidato>();

  readonly filtros = signal<FiltrosResultados>({
    categorias: [], proveedores: [], min: null, max: null,
  });

  readonly categorias = computed(() => conteos(this.resultadosInternos(), 'categoria'));
  readonly proveedores = computed(() => conteos(this.resultadosInternos(), 'proveedor'));
  readonly visibles = computed(() =>
    filtrarYOrdenar(this.resultadosInternos(), this.filtros(), 'relevancia'));
  readonly hayFiltros = computed(() => {
    const f = this.filtros();
    return f.categorias.length > 0 || f.proveedores.length > 0;
  });

  proveedorDe = proveedorDe;

  toggleCategoria(etiqueta: string): void {
    this.filtros.update(f => ({
      ...f,
      categorias: alternarValor(f.categorias, etiqueta),
    }));
  }

  toggleProveedor(etiqueta: string): void {
    this.filtros.update(f => ({
      ...f,
      proveedores: alternarValor(f.proveedores, etiqueta),
    }));
  }

  limpiar(): void {
    this.filtros.set({ categorias: [], proveedores: [], min: null, max: null });
  }

  estaSeleccionada(p: RepuestoCandidato): boolean {
    return this.seleccionadas.includes(p.id);
  }

  onImgError(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (!img.src.endsWith('/img/rep-filtro.jpg')) img.src = '/img/rep-filtro.jpg';
  }
}

function alternarValor(valores: string[], valor: string): string[] {
  return valores.includes(valor) ? valores.filter(v => v !== valor) : [...valores, valor];
}
