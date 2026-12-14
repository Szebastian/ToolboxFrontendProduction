import { describe, expect, it } from 'vitest';
import type { RepuestoCandidato } from '../../domain/models/repuesto';
import { categoriaDe, filtrarYOrdenar, precioDe, proveedorDe } from './resultados-view';

function pieza(id: string, nombre: string, precio: string, marca = 'Red Hoy Repuestos'): RepuestoCandidato {
  return {
    id, nombre, descripcionTecnica: 'Cotizado en la red Hoy Repuestos', marca, numeroOem: undefined,
    compatibilidad: [], stockLocal: true, precioRango: precio, fuente: 'toolbox-backend',
  };
}

const resultados = [
  pieza('1', 'Pastillas de freno Bosch', '$ 27.500 ARS'),
  pieza('2', 'Filtro de aceite Mann', 'desde $ 16.500'),
  pieza('3', 'Amortiguador delantero', '$ 95.000', 'Mercado Libre'),
];

describe('resultados-view', () => {
  it('deriva categoría y proveedor del dato real', () => {
    expect(categoriaDe(resultados[0])).toBe('Frenos');
    expect(categoriaDe(resultados[1])).toBe('Filtros');
    expect(proveedorDe(resultados[2])).toBe('Mercado Libre');
  });

  it('lee el importe del texto de precio', () => {
    expect(precioDe(resultados[0])).toBe(27500);
    expect(precioDe(resultados[1])).toBe(16500);
  });

  it('filtra por categoría, proveedor y rango', () => {
    const filtros = { categorias: ['Frenos'], proveedores: [], min: null, max: null };
    expect(filtrarYOrdenar(resultados, filtros, 'relevancia').map(p => p.id)).toEqual(['1']);

    const porProveedor = { categorias: [], proveedores: ['Mercado Libre'], min: null, max: null };
    expect(filtrarYOrdenar(resultados, porProveedor, 'relevancia').map(p => p.id)).toEqual(['3']);

    const porPrecio = { categorias: [], proveedores: [], min: 20000, max: 30000 };
    expect(filtrarYOrdenar(resultados, porPrecio, 'relevancia').map(p => p.id)).toEqual(['1']);
  });

  it('ordena por precio sin perder relevancia por defecto', () => {
    const vacios = { categorias: [], proveedores: [], min: null, max: null };
    expect(filtrarYOrdenar(resultados, vacios, 'relevancia').map(p => p.id)).toEqual(['1', '2', '3']);
    expect(filtrarYOrdenar(resultados, vacios, 'precio-asc').map(p => p.id)).toEqual(['2', '1', '3']);
    expect(filtrarYOrdenar(resultados, vacios, 'precio-desc').map(p => p.id)).toEqual(['3', '1', '2']);
  });
});
