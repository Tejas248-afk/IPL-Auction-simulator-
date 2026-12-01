/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'], display: ['"Barlow Condensed"', 'Inter', 'sans-serif'] },
      colors: {
        ink: { 950: '#05070d', 900: '#0a0e1a', 850: '#0e1322', 800: '#131a2c', 700: '#1c2540', 600: '#2a3556' },
        gold: { 300: '#f5d98b', 400: '#e8c25a', 500: '#d4a72c' },
      },
      boxShadow: { glow: '0 0 0 1px rgba(255,255,255,0.06), 0 10px 40px -10px rgba(0,0,0,0.6)' },
    },
  },
  plugins: [],
};
