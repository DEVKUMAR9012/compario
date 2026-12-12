/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
      },
      colors: {
        background: '#F7F8FA',
        surface: '#FFFFFF',
        border: '#E5E7EB',
        primary: {
          DEFAULT: '#059669',
          light: '#10B981',
          dark: '#047857',
        },
        secondary: {
          DEFAULT: '#64748B',
          light: '#94A3B8',
          dark: '#334155',
        },
        text: {
          primary: '#111318',
          secondary: '#6B7280',
        },
        success: '#16A34A',
        warning: '#D97706',
        danger: '#DC2626',
      },
    },
  },
  plugins: [],
}
