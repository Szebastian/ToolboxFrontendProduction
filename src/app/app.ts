import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AvisoSonoroComponent } from './shared/aviso-sonoro.component';

// Shell mínimo: solo el outlet de rutas + el aviso de sonidos repetitivos.
// La pantalla de inicio vive en ./home/home.component.ts (ruta '/')
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, AvisoSonoroComponent],
  template: '<router-outlet /><app-aviso-sonoro />',
})
export class App {}
