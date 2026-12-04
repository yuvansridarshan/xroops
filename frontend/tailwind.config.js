/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: '#060A11',
          900: '#0B111C',
          850: '#101827',
          800: '#152033',
          700: '#1E2D45',
        },
        neon: {
          400: '#6BFF4E',
          500: '#39FF14',
          600: '#24CC0A',
        },
        court: {
          green: '#0D5C3E',
          line: '#E8FFF2',
        },
      },
      boxShadow: {
        neon: '0 0 24px rgba(57, 255, 20, 0.25)',
        'neon-strong': '0 0 36px rgba(57, 255, 20, 0.42)',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
};
