# Sonidos de interfaz

Los sonidos de Material Design indicados en la tabla pertenecen al pack oficial
**Material Product Sounds** de Google y se usan bajo la licencia **Creative
Commons Attribution 4.0 (CC BY 4.0)**. `shared/send-message.mp3` fue provisto
por el usuario y no forma parte de ese pack.

- Fuente oficial: <https://material.io/design/sound/sound-resources.html>
  (original: `https://storage.googleapis.com/material-design/downloads/material_product_sounds.zip`)
- Licencia: <https://creativecommons.org/licenses/by/4.0/>
- Atribución exigida: **"Material Product Sounds — Google, Material Design (CC BY 4.0)"**

## Organización

Del pack original (80 sonidos en `caf`, `ogg` y `wav`) se tomaron 12 y se
convirtieron a MP3 mono 44.1 kHz / 96 kbps (176 KB en total). No se alteró el
audio: sólo cambió el contenedor y el códec. El catálogo incluye además el
sonido de envío proporcionado por el usuario.

Las carpetas separan lo transversal de lo que es de cada rol. Ningún componente
escribe rutas de `.mp3`: todas viven en el catálogo único
`src/app/core/sonidos.config.ts` (`MAPA_SONIDOS`), que además define volumen
base, repetición y cada cuántos segundos insiste cada aviso.

| Archivo local                     | Evento del producto                               | Archivo original del pack                      |
| --------------------------------- | ------------------------------------------------- | ---------------------------------------------- |
| `shared/chat-message.mp3`         | Mensaje/consulta nueva en el panel                | `notification_simple-01`                       |
| `shared/send-message.mp3`        | Solicitud, consulta o archivo enviado con éxito   | Audio provisto por el usuario                  |
| `shared/action-success.mp3`       | Guardar vehículo, km, permisos o datos            | `state-change_confirm-up`                      |
| `shared/validation-error.mp3`     | Campo faltante o error de acción                  | `alert_error-02`                               |
| `buyer/quote-received.mp3`        | Llega una cotización de un mostrador              | `notification_decorative-01`                   |
| `buyer/payment-confirmed.mp3`     | Pago acreditado y pedido confirmado               | `hero_simple-celebration-01`                   |
| `buyer/delivery-on-way.mp3`       | El cadete salió con el repuesto                   | `navigation_forward-selection`                 |
| `seller/new-quote-request.mp3`    | Entra un pedido nuevo para cotizar (insiste)      | `notification_high-intensity`                  |
| `seller/order-sold.mp3`           | El cliente aceptó: hay que preparar el envío      | `navigation_selection-complete-celebration`    |
| `workshop/task-assigned.mp3`      | El cliente delega la carga de repuestos           | `notification_simple-02`                       |
| `workshop/part-arriving.mp3`      | Repuesto por llegar / en puerta                   | `alert_simple`                                 |
| `courier/trip-assigned.mp3`       | Nuevo retiro o envío asignado (insiste)           | `alert_high-intensity`                         |
| `courier/delivery-completed.mp3`  | Entrega confirmada y cerrada                      | `state-change_confirm-down`                    |

## Cómo se reproducen

`src/app/core/sonido.service.ts` (Web Audio API, sin librerías):

1. Nada suena antes de que la persona interactúe con la página (política de
   autoplay de los navegadores).
2. Precarga por rol: transversales + el rol activo (`precargarRol`).
3. Silencio global persistido en `localStorage` (`hoy.sonido.silenciado`) y
   volumen maestro (`hoy.sonido.volumen`).
4. Los avisos repetitivos (mostrador y calle) insisten con un tope hasta que se
   atienden; el cartel visual permite **Silenciar aviso** sin apagar el resto.
5. Un fallo de audio nunca rompe la acción del usuario.
