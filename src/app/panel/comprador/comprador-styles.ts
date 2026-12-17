// Estilos compartidos por los subcomponentes del panel comprador
// (extraídos de panel-comprador.component.ts; la regla :host vive en el componente raíz)
export const COMPRADOR_STYLES = [`
    .font-mono, .font-mono *{font-family:'JetBrains Mono',monospace}
    .sidebar-panel {
      background: linear-gradient(180deg, var(--m3-surface-deep) 0%, var(--m3-surface-dim) 100%);
      border-right: 1px solid rgba(255, 255, 255, 0.08);
    }
    .appliance-card {
      background: linear-gradient(180deg, var(--m3-surface-container) 0%, var(--m3-surface-deep) 100%);
      border: 1px solid rgba(255, 255, 255, 0.10);
      box-shadow: 0 24px 55px -16px rgba(24, 14, 6, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.08);
    }
    .notif-popover {
      background: rgba(20, 20, 22, 0.90);
      backdrop-filter: blur(28px) saturate(180%);
      -webkit-backdrop-filter: blur(28px) saturate(180%);
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 36px 80px -16px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.12);
    }
    .quote-row {
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .quote-row:hover {
      transform: scale(1.01);
    }
    .dark-console{background:rgba(14,15,18,.94);backdrop-filter:blur(32px);-webkit-backdrop-filter:blur(32px);border:1px solid rgba(255,255,255,.12);box-shadow:0 30px 70px -15px rgba(0,0,0,.8),0 0 0 1px rgba(0,0,0,.4)}
    .card-technical{background:linear-gradient(180deg,var(--m3-surface-container) 0%,var(--m3-surface-deep) 100%);backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.10);transition:all .3s cubic-bezier(.16,1,.3,1);border-radius:24px}
    .card-technical:hover{border-color:rgba(245,197,66,.45);background:linear-gradient(180deg,var(--m3-surface-container-high) 0%,var(--m3-surface-container-low) 100%);transform:translateY(-2px);box-shadow:0 12px 40px -10px rgba(0,0,0,.6)}
    .card-best{background:linear-gradient(180deg,rgba(6,182,212,.15) 0%,rgba(24,26,31,.95) 100%);border:2px solid #06B6D4;box-shadow:0 0 35px rgba(6,182,212,.25);border-radius:24px}
    .nav-link.active{background:linear-gradient(90deg,rgba(6,182,212,.18) 0%,rgba(6,182,212,.02) 100%);border-left:3px solid #06B6D4;color:#38BDF8}
    .vin-badge{font-family:'JetBrains Mono',monospace;letter-spacing:.08em;background:rgba(0,0,0,.7);border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:2px 6px}
    .plate-badge{font-family:'JetBrains Mono',monospace;letter-spacing:.12em;background:#000;color:#fff;border:1.5px solid rgba(255,255,255,.3);box-shadow:inset 0 0 8px rgba(255,255,255,.15);border-radius:4px;padding:2px 6px}
    .animate-fadeIn{animation:fadeIn .35s cubic-bezier(.16,1,.3,1) both}
    @keyframes fadeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
    .toast-in{animation:toastIn .5s cubic-bezier(.16,1,.3,1) both}
    @keyframes toastIn{from{opacity:0;transform:translateY(-20px) scale(.95)}to{opacity:1;transform:none}}
    .glass-capsule{background:rgba(23,20,18,.9);backdrop-filter:blur(40px);-webkit-backdrop-filter:blur(40px);border:1px solid rgba(255,255,255,.16);box-shadow:0 40px 80px -15px rgba(0,0,0,.7),0 0 0 1px rgba(0,0,0,.35);border-radius:28px}
    .payment-card{background:rgba(18,15,13,.75);border:1px solid rgba(255,255,255,.08);transition:all .3s cubic-bezier(.16,1,.3,1);border-radius:22px}
    .payment-card:hover{border-color:rgba(245,158,11,.5);background:rgba(25,21,18,.94);transform:translateY(-1px)}
    .btn-apple-cta{background:#FFFFFF;color:#000000;transition:all .25s cubic-bezier(.16,1,.3,1);border-radius:14px;font-weight:700}
    .btn-apple-cta:hover{background:#F2F2F7;transform:translateY(-2px);box-shadow:0 15px 35px rgba(0,0,0,.45)}
    .btn-apple-cta:active{transform:scale(.98)}
    .dest-card{background:rgba(18,15,13,.82);border:1px solid rgba(255,255,255,.12);transition:all .3s cubic-bezier(.16,1,.3,1);border-radius:24px}
    .dest-card:hover{border-color:rgba(245,158,11,.5);background:rgba(25,21,18,.96);transform:translateY(-3px);box-shadow:0 15px 45px -12px rgba(0,0,0,.5)}
    .dest-card.active{background:linear-gradient(180deg,rgba(6,182,212,.22) 0%,rgba(18,15,13,.95) 100%);border:2.5px solid #22D3EE;box-shadow:0 12px 40px -10px rgba(34,211,238,.4)}
    @keyframes dashMove{to{stroke-dashoffset:-40}}
    .route-animated{stroke-dasharray:6 6;animation:dashMove 2s linear infinite}
    .leaflet-tooltip.tip-map{background:rgba(0,0,0,.85);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.2);color:#FAFAFA;font-family:'JetBrains Mono',monospace;font-size:11px;padding:4px 10px;border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,.6)}
    .leaflet-tooltip.tip-map::before{display:none}
    .leaflet-tile{filter:grayscale(.85) brightness(.45) contrast(1.1) invert(1) hue-rotate(180deg) opacity(.8)}
    .shimmer{background:linear-gradient(90deg,rgba(255,255,255,0) 0%,rgba(255,255,255,.05) 50%,rgba(255,255,255,0) 100%);background-size:200% 100%;animation:shimmer 2s infinite}
    @keyframes shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}

`];
