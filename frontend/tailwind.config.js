/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        background: '#F3F8F5',
        surface: {
          DEFAULT: '#FFFFFF',
          elevated: '#F8FCF9',
          hover: '#EBF4EE',
        },
        primary: {
          DEFAULT: '#10855B',
          hover: '#0C6B49',
          muted: 'rgba(16, 133, 91, 0.12)',
        },
        secondary: {
          DEFAULT: '#0D9488',
          hover: '#0F766E',
          muted: 'rgba(13, 148, 136, 0.12)',
        },
        text: {
          primary: '#0F2419',
          muted: '#4B6858',
        },
        border: {
          subtle: '#D3E4D9',
          strong: '#B8D4C2',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        heading: ['Space Grotesk', 'system-ui', '-apple-system', 'sans-serif'],
      },
      borderRadius: {
        card: '1rem',
      },
      boxShadow: {
        card: '0 10px 28px -12px rgba(15, 36, 25, 0.08), 0 1px 3px rgba(15, 36, 25, 0.05), 0 0 0 1px rgba(16, 133, 91, 0.08)',
        'glow-purple': '0 8px 24px -6px rgba(16, 133, 91, 0.28)',
        'glow-cyan': '0 8px 24px -6px rgba(13, 148, 136, 0.24)',
      },
    },
  },
  plugins: [],
}
