/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Space Grotesk"', '"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        obsidian: '#09090d',
        surface: '#111118',
        vibe: {
          lime: '#b4ff39',
          cyan: '#22d3ee',
          lavender: '#c084fc',
          coral: '#fb7185',
          amber: '#fb923c',
        },
      },
      backdropBlur: {
        xs: '2px',
      },
      boxShadow: {
        pill: '0 20px 60px -12px rgba(0,0,0,0.85), inset 0 1px 0 0 rgba(255,255,255,0.12)',
      },
    },
  },
  plugins: [],
};
