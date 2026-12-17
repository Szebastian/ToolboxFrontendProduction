/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/index.html', './src/**/*.{html,ts,scss,css}'],
  darkMode: 'class',
  theme: {
    extend: {
      // ── Tema del proyecto (previamente cargado por el CDN de Tailwind) ──
      colors: {
        // ── Roles M3 (Material 3) mapeados a la marca ──
        // Espejo de src/styles.css → :root «Roles M3». Las pantallas usan
        // estas utilidades (bg-surface-container, text-ink, ring-highlight…)
        // en lugar de hex sueltos: un valor, un nombre, un rol.
        primary: '#F59E0B',                    // ámbar marca (--accent-primary)
        'on-primary': '#171412',
        'primary-container': '#92400E',
        'on-primary-container': '#FDE68A',
        secondary: '#34D399',                  // verde de éxito
        'on-secondary': '#064E3B',
        surface: '#121110',                    // base oscura (docks, barras)
        'surface-dim': '#0C0A09',
        'on-surface': '#F5F5F4',               // texto principal sobre oscuro
        'on-surface-variant': '#A8A29E',       // texto secundario sobre oscuro
        'surface-container-low': '#14110F',
        'surface-container': '#171412',        // paneles y tarjetas
        'surface-container-high': '#1F1B18',   // inputs y estados hover
        'surface-container-highest': '#241F1C',
        outline: '#6E6E73',
        'outline-variant': '#1D1916',
        success: '#34D399',
        error: '#FB7185',
        ink: '#171412',                        // texto oscuro sobre claro/cálido
        highlight: '#F5C542',                  // acento y foco sobre oscuro
        highlightHover: '#FFD35C',
        emphasis: '#FCD34D',                   // texto y bordes de énfasis sobre oscuro
        primaryBright: '#FBBF24',              // ámbar brillante: hover del CTA y estados activos
        highlightDark: '#1C1917',
        highlightDim: '#E5B842',               // ámbar apagado: hover de botones y bordes suaves
        surfaceNeutral: '#181818',             // gris neutro (panel móvil del comprador)
        surfaceDeep: '#100D0B',                // superficie más profunda (panel del taller)
        textMuted: '#9CA3AF',                  // texto atenuado frío (flujo de cotización)
        // ── Paleta de marca (fondos cálidos, glass, toasts) ──
        primaryBg: '#E2A774',
        accent1: '#E57D68',
        accent2: '#D96552',
        lightAccent: '#F5D3B3',
        midTone: '#E8B98C',
        darkAccent: '#C98850',
        darkerAccent: '#B8733B',
        overlayDark: 'rgba(23,20,18,0.85)',
        glassDark: 'rgba(18,15,13,0.7)',
        glassLight: 'rgba(255,255,255,0.03)',
        glassLightHover: 'rgba(255,255,255,0.08)',
        toastBg: 'rgba(22,19,17,0.88)',
        toastBorder: 'rgba(255,255,255,0.18)',
        textLight: '#E7E5E4',
      },
      borderRadius: {
        'sm': '8px',
        DEFAULT: '12px',
        'md': '16px',
        'lg': '20px',
        'xl': '28px',
        'full': '9999px',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
        display: ['Inter', 'sans-serif'],
        headline: ['Inter', 'sans-serif'],
        body: ['Inter', 'sans-serif'],
        label: ['Inter', 'sans-serif'],
      },
      fontSize: {
        'display-lg': ['48px', { lineHeight: '54px', letterSpacing: '-1.2px', fontWeight: '700' }],
        'display-lg-mobile': ['32px', { lineHeight: '38px', letterSpacing: '-0.6px', fontWeight: '700' }],
        'headline-lg': ['36px', { lineHeight: '42px', letterSpacing: '-0.8px', fontWeight: '700' }],
        'body-lg': ['17px', { lineHeight: '26px', fontWeight: '400' }],
        'body-md': ['14px', { lineHeight: '21px', fontWeight: '400' }],
        'label-lg': ['15px', { lineHeight: '20px', letterSpacing: '-0.1px', fontWeight: '600' }],
      },
    },
  },
  plugins: [],
};
