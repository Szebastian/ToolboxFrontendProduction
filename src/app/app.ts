import { DOCUMENT } from '@angular/common';
import { Component, inject } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AvisoSonoroComponent } from './shared/aviso-sonoro.component';

// Shell mínimo: solo el outlet de rutas + el aviso de sonidos repetitivos.
// La pantalla de inicio vive en ./home/home.component.ts (ruta '/')
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, AvisoSonoroComponent],
  template: '<router-outlet /><app-aviso-sonoro />',
})
export class App {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  constructor() {
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(event => {
        const path = event.urlAfterRedirects.split(/[?#]/, 1)[0] || '/';
        const isLanding = path === '/';
        const robots = this.document.querySelector<HTMLMetaElement>('meta[name="robots"]');
        robots?.setAttribute('content', isLanding ? 'index, follow, max-image-preview:large' : 'noindex, nofollow');

        const canonical = this.document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
        canonical?.setAttribute('href', `https://hoyrepuestos.com${path}`);
      });
  }
}
