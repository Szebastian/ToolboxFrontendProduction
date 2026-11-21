import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CatalogoRepuestosService } from '../../application/services/catalogo-repuestos.angular.service';
import {
  DemoApiService, MecanicoBackend, usuarioSesion, VehiculoDecodificado,
} from '../../application/services/demo-api.service';
import { ResultadosCatalogoComponent } from '../shared/resultados-catalogo.component';
import { modeloBase, VehiculoActivoService } from '../../application/services/vehiculo-activo.service';
import type { RepuestoCandidato } from '../../domain/models/repuesto';
import { chipsDeAnalisis, preguntaGuiada, ChipSugerencia } from './analisis-view';

// Autos del garage demo (mismos que el home): para re-filtrar los resultados
const AUTOS = [
  { corto: 'VW Passat', nombreLargo: 'Volkswagen Passat', resumen: '2006' },
  { corto: 'VW Vento', nombreLargo: 'Volkswagen Vento', resumen: '2006' },
  { corto: 'Toyota Hilux', nombreLargo: 'Toyota Hilux', resumen: '2018' },
  { corto: 'Ford Ranger', nombreLargo: 'Ford Ranger', resumen: '2015' },
];

function datosVehiculo(nombreLargo: string): { marca: string; modelo: string } {
  const partes = nombreLargo.split(' ');
  const marcas = ['Volkswagen', 'Toyota', 'Ford', 'Chevrolet', 'Fiat', 'Renault', 'Peugeot'];
  const marca = partes.find(p => marcas.includes(p));
  const modelo = partes.filter(p => p !== marca).join(' ');
  return { marca: marca ?? '', modelo };
}

// Página limpia de resultados: buscás y los repuestos compatibles con el auto
// registrado aparecen acá, en cards con todo el detalle técnico (código PR,
// motor, medida, cáliper), lejos del ruido de la pantalla de inicio.
@Component({
  selector: 'app-buscar',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ResultadosCatalogoComponent],
  styles: [`
    :host{display:block;min-height:100vh;min-height:100svh;background:radial-gradient(120% 90% at 50% -10%, #2A231D 0%, #17130F 50%, #0B0908 100%);font-family:'Plus Jakarta Sans',sans-serif;color:#fff}
    .shell{max-width:none;margin:0 auto;padding:0}
    .btn-volver{position:fixed;top:14px;left:14px;z-index:50;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:8px 16px;border-radius:999px;background:rgba(14,15,18,.75);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);color:#F3F4F6;border:1px solid rgba(255,255,255,.14);font-weight:600;font-size:12px;font-family:'JetBrains Mono',monospace;cursor:pointer;transition:all .2s ease;text-decoration:none}
    .btn-volver:hover{background:rgba(14,15,18,.95)}
    .console{margin:0;background:transparent;border:0;border-radius:0;box-shadow:none;color:#fff;padding:76px clamp(16px,4vw,72px) 80px}
    .search-row{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.15);border-radius:18px;padding:12px 16px}
    .search-row input{flex:1;background:transparent;border:0;outline:0;color:#fff;font-size:15px;font-weight:500;min-width:0;min-height:44px}
    .search-row input::placeholder{color:#78716C}
    .btn-buscar{min-height:44px;padding:9px 18px;border-radius:14px;background:#FBBF24;color:#1C1917;font-weight:800;font-size:12px;cursor:pointer;border:0;transition:all .2s ease}
    .btn-buscar:hover{background:#FCD34D}
    .filtros{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:14px}
    .chip-auto{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border-radius:999px;background:rgba(251,191,36,.12);border:1px solid rgba(251,191,36,.4);color:#FBBF24;font-family:'JetBrains Mono',monospace;font-size:10.5px;font-weight:700;letter-spacing:.06em}
    .chip-auto select{background:transparent;border:0;color:#FBBF24;font:inherit;cursor:pointer;outline:0;min-height:44px}
    .chip-auto option{background:#1C1917;color:#FDE68A}
    .encabezado{margin-top:20px}
    .titulo{font-size:22px;font-weight:800;letter-spacing:-.01em}
    .titulo q{color:#FCD34D}
    .sub{margin-top:6px;font-family:'JetBrains Mono',monospace;font-size:11px;color:#A8A29E;letter-spacing:.05em}
    .ml-link{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;margin-top:12px;padding:10px 16px;border-radius:14px;background:rgba(251,191,36,.12);border:1px solid rgba(251,191,36,.4);color:#FCD34D;font-family:'JetBrains Mono',monospace;font-size:11.5px;font-weight:700;text-decoration:none;letter-spacing:.04em;transition:all .2s ease}
    .ml-link:hover{background:rgba(251,191,36,.2);border-color:rgba(251,191,36,.65)}
    .grid{margin-top:20px;display:flex;flex-direction:column;gap:12px}
    .fila{display:flex;align-items:stretch;gap:18px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08);border-radius:18px;padding:16px 20px;transition:all .22s cubic-bezier(.16,1,.3,1)}
    .fila:hover{border-color:rgba(251,191,36,.5);background:rgba(255,255,255,.07);transform:translateX(3px)}
    .fila img{width:150px;height:104px;object-fit:cover;border-radius:14px;background:#292524;flex-shrink:0;align-self:center}
    .fila-info{min-width:0;display:flex;flex-direction:column;gap:8px;justify-content:center}
    .fila .nombre{font-size:16px;font-weight:700;line-height:1.3;letter-spacing:-.01em}
    .chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
    .chip{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);font-family:'JetBrains Mono',monospace;font-size:10.5px;font-weight:700;color:#D6D3D1;letter-spacing:.04em}
    .chip-marca{background:rgba(251,191,36,.12);border-color:rgba(251,191,36,.35);color:#FCD34D}
    .chip-stock{background:rgba(103,232,249,.09);border-color:rgba(103,232,249,.3);color:#7DD3FC}
    .fila .tecnico{font-size:12px;color:#9C968E;line-height:1.45}
    .head{display:flex;align-items:flex-start;gap:10px;justify-content:space-between}
    .source{display:inline-flex;align-items:center;gap:5px;flex-shrink:0;padding:3px 9px;border-radius:999px;font-family:'JetBrains Mono',monospace;font-size:9.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;border:1px solid transparent}
    .source svg{width:11px;height:11px}
    .source-toolbox{background:rgba(251,191,36,.14);color:#FCD34D;border-color:rgba(251,191,36,.35)}
    .source-oem{background:rgba(255,255,255,.05);color:#A8A29E;border-color:rgba(255,255,255,.14)}
    .precio{font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:700;color:#FCD34D;margin-top:2px}
    .compat{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
    .compat .etiqueta{font-family:'JetBrains Mono',monospace;font-size:10px;color:#78716C;letter-spacing:.1em;text-transform:uppercase}
    .pill{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;background:rgba(103,232,249,.09);border:1px solid rgba(103,232,249,.3);color:#7DD3FC;font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:700;letter-spacing:.04em}
    .vacio{margin-top:26px;padding:22px;border:1px dashed rgba(255,255,255,.2);border-radius:18px;text-align:center;color:#D6D3D1;font-size:13px;line-height:1.5}
    .cta{display:inline-block;margin-top:12px;padding:10px 18px;border-radius:14px;background:#67E8F9;color:#082F49;font-weight:800;font-size:12px;cursor:pointer;border:0}
    .cargando{margin-top:26px;color:#A8A29E;font-family:'JetBrains Mono',monospace;font-size:12px}
    .idle{margin-top:30px;text-align:center;padding:8px 12px 18px}
    .idle-kicker{font-family:'JetBrains Mono',monospace;font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#78716C}
    .idle-title{margin-top:10px;font-size:clamp(20px,5.2vw,26px);font-weight:800;letter-spacing:-.02em;line-height:1.25}
    .idle-sub{margin:12px auto 0;max-width:46ch;font-size:13px;color:#A8A29E;line-height:1.55}
    .idle-chips{margin-top:18px;display:flex;flex-wrap:wrap;gap:10px;justify-content:center}
    .idle-chip{min-height:44px;padding:12px 16px;border-radius:999px;background:rgba(251,191,36,.09);border:1px solid rgba(251,191,36,.3);color:#FDE68A;font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:700;cursor:pointer;transition:all .18s}
    .idle-chip:hover{background:rgba(251,191,36,.16);border-color:rgba(251,191,36,.5)}
    /* Estilos de la interpretación typeform y del resumen: styles.css (global) */
    /* ── MENÚ INFERIOR MÓVIL: idéntico al panel del comprador (mismo ícono activo: Solicitudes) ── */
    .mobile-bar{position:fixed;left:0;right:0;bottom:0;z-index:60;display:flex;align-items:stretch;justify-content:space-between;gap:4px;padding:.5rem .5rem calc(.5rem + env(safe-area-inset-bottom));background:linear-gradient(to top,#14110E 0%,rgba(20,17,14,.96) 80%,rgba(20,17,14,0) 100%);border-top:1px solid rgba(255,255,255,.08)}
    .mb-item{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.15rem;min-width:0;min-height:52px;color:#A8A29E;text-decoration:none;border-radius:.8rem;transition:all .15s}
    .mb-item svg{width:22px;height:22px}
    .mb-label{font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:700;letter-spacing:.02em}
    .mb-item:hover,.mb-item:focus-visible{color:#fff}
    .mb-activo{color:#FBBF24;background:rgba(251,191,36,.08)}
    .mb-activo svg{color:#FBBF24}
    .mb-solicitud{gap:.1rem}
    .mb-plus{display:flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:.85rem;background:linear-gradient(to bottom,#FDE68A,#F59E0B);color:#1C1917;box-shadow:0 2px 10px rgba(245,158,11,.45)}
    .mb-plus svg{width:20px;height:20px}
    .mb-solicitud-label{color:#FBBF24}

    @media (max-width:767px){
      .console{padding:76px .75rem calc(96px + env(safe-area-inset-bottom))}
      .fila{flex-direction:column;gap:10px;padding:14px}
      .fila img{width:100%;height:160px;border-radius:14px;align-self:auto}
      .search-row{flex-direction:column;gap:10px;padding:10px 12px;border-radius:16px}
      .search-row input{font-size:15px;width:100%}
      .btn-buscar{width:100%;text-align:center;padding:12px}
    }
    @media (min-width:768px){
      .mobile-bar{display:none}
    }
    /* ── Pantallas grandes: más ancho útil, tipografía y cards escaladas ── */
    @media (min-width:1024px){
      .console{padding:88px 72px 96px}
      .search-row{padding:16px 22px;border-radius:20px}
      .search-row input{font-size:17px}
      .btn-buscar{padding:11px 26px;font-size:13px}
      .titulo{font-size:clamp(26px, 2.6vw, 38px)}
      .sub{font-size:12.5px;line-height:1.6}
      .grid{margin-top:26px;gap:14px}
      .fila{padding:20px 24px;border-radius:20px;gap:22px}
      .fila img{width:190px;height:126px;border-radius:16px}
      .fila .nombre{font-size:18.5px}
      .fila .tecnico{font-size:13px}
      .chip{font-size:11.5px}
      .pill{font-size:11px}
      .vacio{padding:36px;font-size:15px}
    }
  `],
  template: `
  <div class="shell">

    <a routerLink="/" class="btn-volver">← Inicio</a>

    <div class="console">

      <!-- Un solo buscador. El VIN del garaje se aplica por detrás, sin pedirlo
           ni mostrarlo: la app decide el contexto del vehículo automáticamente. -->
      <div class="search-row">
        <svg style="width:18px;height:18px;color:#FBBF24;flex-shrink:0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
        <input #input type="text" [(ngModel)]="texto" (ngModelChange)="onTextoChange($event)" (keyup.enter)="buscarAhora()" placeholder="Repuesto + código o medida (pastillas TRW, discos 312, kit BKC, bimasa LuK)..." autocomplete="off" />
        <button class="btn-buscar" (click)="buscarAhora()">Buscar</button>
      </div>

      <!-- Mismo motor para comprador y mecánico: cambia el lenguaje, no la búsqueda. -->
      <div class="tipo-row" role="group" aria-label="Tipo de búsqueda">
        <button type="button" class="tipo-btn" [class.tipo-activo]="!modoMecanico()" (click)="toggleModoMecanico(false)">Busco yo</button>
        <button type="button" class="tipo-btn" [class.tipo-activo]="modoMecanico()" (click)="toggleModoMecanico(true)">Soy mecánico</button>
      </div>

      <!-- Sin VIN aplicado, el auto activo define la compatibilidad. Con VIN del
           garaje no se muestra nada: el chasis ya determina el vehículo. -->
      @if (!vin) {
        <div class="filtros">
          <span class="chip-auto">
            <span style="width:7px;height:7px;border-radius:999px;background:#FBBF24"></span>
            Compatibilidad:
            <select [ngModel]="autoIdx()" (ngModelChange)="cambiarAuto($event)">
              @for (a of autos; track a.corto; let i = $index) {
                <option [value]="i">{{ a.nombreLargo }} {{ a.resumen }}</option>
              }
            </select>
          </span>
        </div>
      }

      <!-- Idle: aún no se buscó nada (ej. al entrar desde "Solicitar") -->
      @if (!buscado()) {
        <div class="idle">
          <p class="idle-kicker">Catálogo Toolbox · 14 rubros</p>
          <p class="idle-title">¿Qué repuesto llevará tu<br /><span style="color:#FCD34D">{{ autoActual().nombreLargo }} {{ autoActual().resumen }}</span>?</p>
          <p class="idle-sub">Escribí arriba por pieza, código OEM o medida (ej: <em>pastillas TRW</em>, <em>discos 312</em>) — o tocá una búsqueda frecuente:</p>
          <div class="idle-chips">
            @for (s of sugerencias; track s) {
              <button class="idle-chip" type="button" (click)="buscarSugerencia(s)">{{ s }}</button>
            }
          </div>
        </div>
      }

      <!-- Encabezado de resultados -->
      @if (buscado() && !cargando()) {
        <div class="encabezado">
          <h1 class="titulo">Resultados para “<span style="color:#FCD34D">{{ texto }}</span>”</h1>
          @if (resultados().length) {
            @if (catalogoAmpliado()) {
              <p class="sub">Sin coincidencias para “{{ texto }}”. Mostramos tu catálogo real para {{ etiquetaVehiculo() }} — foto, precio y stock.</p>
            } @else {
              <p class="sub">✓ {{ resultados().length }} resultado{{ resultados().length === 1 ? '' : 's' }} del catálogo real para {{ etiquetaVehiculo() }} — foto, precio y stock de fuentes verificables</p>
            }
          }
          @if (mercadoLibreUrl()) {
            <a class="ml-link" [href]="mercadoLibreUrl()" target="_blank" rel="noopener noreferrer"
               title="Abre el listado público de Mercado Libre para esta búsqueda y este auto">
              Ver listado completo en Mercado Libre ↗
            </a>
          }
          @if (resultados().length) {
            <p class="tf-nota">Cada dibujo es una ilustración orientativa creada por Toolbox. No confirma compatibilidad.</p>
          }
        </div>
      }

      <!-- Interpretación: el motor de reglas explica qué entendió y ofrece
           alternativas. Una sola pregunta, como en typeform; se puede corregir. -->
      @if (buscado() && !cargando() && analisis()) {
        <section class="interpretacion" aria-label="Interpretación de la búsqueda">
          <p class="tf-paso">Paso 1 · Así lo interpreté</p>
          @if (pregunta()) {
            <p class="tf-pregunta">{{ pregunta() }}</p>
          } @else {
            <p class="tf-pregunta">¿Buscás <span class="tf-normal">{{ analisis()!.normalized }}</span>?</p>
          }
          @if (analisis()!.notes.length) {
            <p class="tf-nota">{{ analisis()!.notes[0] }}</p>
          }
          @if (chipsSugeridos().length) {
            <div class="tf-chips">
              @for (chip of chipsSugeridos(); track chip.consulta) {
                <button type="button" class="tf-chip" (click)="usarChip(chip)">
                  <span>{{ chip.tipo }}</span>{{ chip.etiqueta }}
                </button>
              }
            </div>
          }
          @if (confianza()?.mensaje) {
            <span class="tf-estado">{{ confianza()!.mensaje }}</span>
          }
        </section>
      }

      <!-- Grilla de resultados con filtros: datos reales del catálogo -->
      @if (buscado()) {
        <app-resultados-catalogo
          [resultados]="resultados()"
          [cargando]="cargando()"
          [consulta]="texto"
          [etiquetaConfianza]="etiquetaConfianza()"
          [mensajeConfianza]="confianza()?.mensaje || ''"
          mensajeVacio="Sin repuestos compatibles con tu búsqueda. Podés pedir cotización por descripción y foto: el catálogo crece con cada cotización."
          (elegir)="elegir($event)" />
      }

    </div>

    @if (confirmacion()) {
      <div class="aviso-ok" role="status">{{ confirmacion() }}</div>
    }
    @if (errorSolicitud()) {
      <div class="aviso-error" role="alert">{{ errorSolicitud() }}</div>
    }

    <!-- Resumen confirmable: nada se envía hasta que el comprador lo apruebe. -->
    @if (resumenAbierto()) {
      <div class="sheet-backdrop" (click)="cerrarResumen()">
        <section class="sheet" role="dialog" aria-modal="true" aria-label="Resumen de la solicitud" (click)="$event.stopPropagation()">
          <p class="tf-paso">Paso 2 · Confirmá antes de enviar</p>
          <h2>¿Es este el repuesto?</h2>
          <div class="sheet-resumen">
            <p><strong>{{ seleccionado()?.nombre }}</strong></p>
            @if (seleccionado()?.numeroOem) { <p>Código: {{ seleccionado()?.numeroOem }}</p> }
            <p>Auto: {{ etiquetaVehiculo() }}</p>
            <p>Cantidad: {{ analisis()?.quantity ?? 1 }}</p>
            <p>Interpretación: {{ analisis()?.normalized || texto }}</p>
            @if (fotoPreview()) { <img class="mini-foto" [src]="fotoPreview()" alt="Foto de muestra adjunta" /> }
          </div>

          <label class="tf-nota" for="foto-muestra">Adjuntá una foto de muestra (opcional)</label>
          <input id="foto-muestra" type="file" accept="image/*" (change)="onFotoPieza($event)" />

          <p class="tf-nota">¿Quién la busca?</p>
          <div class="tipo-row">
            <button type="button" class="tipo-btn" [class.tipo-activo]="destino() === 'comprador'" (click)="destino.set('comprador')">Yo</button>
            <button type="button" class="tipo-btn" [class.tipo-activo]="destino() === 'mecanico'" (click)="cambiarDestino('mecanico')">Mi mecánico</button>
          </div>
          @if (destino() === 'mecanico') {
            <select aria-label="Elegí el mecánico" [ngModel]="mecanicoId()" (ngModelChange)="mecanicoId.set($event)">
              @for (m of mecanicos(); track m.id) {
                <option [value]="m.id">{{ m.business_name || m.full_name }}</option>
              }
            </select>
            @if (!mecanicos().length) { <p class="tf-nota">No hay mecánicos disponibles en este momento.</p> }
          }

          <button type="button" class="sheet-accion" [disabled]="enviando()" (click)="confirmarSolicitud()">
            {{ enviando() ? 'Enviando…' : 'Confirmar y enviar solicitud' }}
          </button>
          <button type="button" class="sheet-secundaria" (click)="cerrarResumen()">Volver a corregir</button>
        </section>
      </div>
    }

    <!-- MENÚ INFERIOR MÓVIL (coincide con el panel del comprador; icono activo = Solicitudes) -->
    <nav class="mobile-bar" aria-label="Navegación del comprador">
      <a routerLink="/cliente" class="mb-item" aria-label="Inicio">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12l9-9 9 9M5 10v10h4v-6h6v6h4V10"></path></svg>
        <span class="mb-label">Inicio</span>
      </a>
      <a routerLink="/cliente" [queryParams]="{ vista: 'garaje' }" class="mb-item" aria-label="Garaje">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9L2 12v4c0 .6.4 1 1 1h2m14 0a2 2 0 100 4 2 2 0 000-4zm-14 0a2 2 0 100 4 2 2 0 000-4z"></path></svg>
        <span class="mb-label">Garaje</span>
      </a>
      <a routerLink="/cliente" class="mb-item mb-solicitud" aria-label="Solicitar repuestos">
        <span class="mb-plus">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16m8-8H4"></path></svg>
        </span>
        <span class="mb-label mb-solicitud-label">Solicitar</span>
      </a>
      <a routerLink="/cliente" [queryParams]="{ vista: 'solicitudes' }" class="mb-item mb-activo" aria-label="Solicitudes" aria-current="page">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"></path></svg>
        <span class="mb-label">Solicitudes</span>
      </a>
      <a routerLink="/cliente" [queryParams]="{ vista: 'pedidos' }" class="mb-item" aria-label="Pedidos">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"></path></svg>
        <span class="mb-label">Pedidos</span>
      </a>
    </nav>
  </div>
  `
})
export class BuscarComponent implements OnInit {

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly catalogo = inject(CatalogoRepuestosService);
  private readonly activoSvc = inject(VehiculoActivoService);
  private readonly api = inject(DemoApiService);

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

  // ── Motor de reglas / experiencia typeform ──
  analisis = this.catalogo.analisis;
  confianza = this.catalogo.confianza;
  chipsSugeridos = signal<ChipSugerencia[]>([]);
  pregunta = signal<string | null>(null);
  modoMecanico = signal(false);
  vehiculoId = '';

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
    if (!q) return '';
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
    if (valor.trim()) return;
    this.buscado.set(false);
    this.resultados.set([]);
    this.catalogoAmpliado.set(false);
    this.analisis.set(null);
    this.confianza.set(null);
    this.chipsSugeridos.set([]);
    this.pregunta.set(null);
    this.seleccionado.set(null);
    this.resumenAbierto.set(false);
    this.confirmacion.set('');
    this.errorSolicitud.set('');
    this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  /** Un único buscador: si hay VIN del garaje se aplica por detrás; si no,
   *  se usa el auto activo. El usuario nunca ve ni tipea el VIN. */
  buscarAhora(): void {
    const q = this.texto.trim();
    if (!q) return;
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
    this.pregunta.set(preguntaGuiada(this.analisis()));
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
      try {
        const lista = await firstValueFrom(this.api.mecanicos());
        this.mecanicos.set(lista);
        if (lista.length) this.mecanicoId.set(lista[0].id);
      } catch {
        this.mecanicos.set([]);
      }
    }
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
