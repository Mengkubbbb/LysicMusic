/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif']
      },
      colors: {
        ink: {
          950: '#080a0f',
          900: '#0b0d12',
          850: '#10131b',
          800: '#141821',
          700: '#1c2230',
          600: '#283044',
          500: '#3b455e'
        },
        accent: {
          DEFAULT: '#8b5cf6',
          soft: '#a78bfa',
          cyan: '#22d3ee',
          pink: '#f472b6',
          lime: '#a3e635'
        }
      },
      boxShadow: {
        glow: '0 0 24px rgba(139, 92, 246, 0.35)',
        panel: '0 12px 40px rgba(0, 0, 0, 0.35)'
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'slide-up': { from: { opacity: '0', transform: 'translateY(14px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        'pop-in': { from: { opacity: '0', transform: 'scale(.96)' }, to: { opacity: '1', transform: 'scale(1)' } },
        shimmer: { '0%': { backgroundPosition: '-200% 0' }, '100%': { backgroundPosition: '200% 0' } }
      },
      animation: {
        'fade-in': 'fade-in .2s ease-out',
        'slide-up': 'slide-up .25s cubic-bezier(.2,.8,.2,1)',
        'pop-in': 'pop-in .18s cubic-bezier(.2,.8,.2,1)'
      }
    }
  },
  plugins: []
};
