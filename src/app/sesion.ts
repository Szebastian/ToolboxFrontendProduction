import { signal } from '@angular/core';

// Estado global de sesión por rol. Se comparte entre home y paneles y
// se persiste en sessionStorage para sobrevivir la navegación entre rutas.
export type RolSesion = 'comprador' | 'repuestero' | 'repartidor' | 'admin' | 'mecanico' | null;

const CLAVE = 'toolbox-rol';

// En el servidor (prerender/SSG) no existe sessionStorage: la sesión arranca
// vacía y el cliente la hidrata desde el storage.
const guardado: RolSesion | null =
  typeof sessionStorage === 'undefined'
    ? null
    : (sessionStorage.getItem(CLAVE) as RolSesion | null);

export const rolSesion = signal<RolSesion>(guardado);

export function setRolSesion(rol: RolSesion): void {
  rolSesion.set(rol);
  if (typeof sessionStorage === 'undefined') return; // servidor (prerender)
  if (rol) sessionStorage.setItem(CLAVE, rol);
  else sessionStorage.removeItem(CLAVE);
}
