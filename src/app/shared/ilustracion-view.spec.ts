import { describe, expect, it } from 'vitest';
import { tipoIlustracion } from './ilustracion-view';

describe('tipoIlustracion', () => {
  it('elige el dibujo según el nombre real de la pieza', () => {
    expect(tipoIlustracion('Pastillas de freno delanteras Bosch')).toBe('frenos');
    expect(tipoIlustracion('Filtro de aceite Mann Filter')).toBe('filtros');
    expect(tipoIlustracion('Amortiguadores delanteros Fric-Rot')).toBe('suspension');
    expect(tipoIlustracion('Bujías NGK Iridium')).toBe('encendido');
    expect(tipoIlustracion('Kit distribución SKF con bomba de agua')).toBe('distribucion');
  });

  it('usa un dibujo genérico cuando no reconoce la categoría', () => {
    expect(tipoIlustracion('Parrilla frontal')).toBe('generico');
    expect(tipoIlustracion('')).toBe('generico');
  });
});
