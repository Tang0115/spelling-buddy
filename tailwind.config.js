/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        coral: {
          50: '#FAECE7',
          100: '#F5C4B3',
          200: '#F0997B',
          400: '#D85A30',
          600: '#993C1D',
          800: '#712B13',
          900: '#4A1B0C',
        },
        amber: {
          50: '#FAEEDA',
          200: '#EF9F27',
          400: '#BA7517',
          800: '#633806',
        },
        cream: '#FFF6EC',
      },
      fontFamily: {
        // The system face already ships optical sizing, tracking tables and
        // legibility tuning — start there, override only with a reason.
        sans: [
          'system-ui',
          '-apple-system',
          'SF Pro Text',
          'Segoe UI Variable Text',
          'Segoe UI',
          'sans-serif',
        ],
      },
      letterSpacing: {
        // Tracking is size-specific: large text reads too loose as it grows,
        // small text needs a touch more air.
        display: '-0.022em',
        title: '-0.014em',
        body: '0em',
        caption: '0.008em',
        micro: '0.02em',
      },
      borderRadius: {
        xl: '16px',
        '2xl': '20px',
        '3xl': '28px',
      },
      boxShadow: {
        // Bigger surfaces read as thicker: more blur, more depth.
        chip: '0 1px 2px rgba(74, 27, 12, 0.06)',
        card: '0 1px 3px rgba(74, 27, 12, 0.05), 0 8px 24px -12px rgba(74, 27, 12, 0.14)',
        sheet: '0 8px 20px -6px rgba(74, 27, 12, 0.16), 0 32px 64px -24px rgba(74, 27, 12, 0.34)',
        raised: '0 1px 2px rgba(74, 27, 12, 0.08), 0 6px 16px -8px rgba(216, 90, 48, 0.45)',
      },
    },
  },
  plugins: [],
}
