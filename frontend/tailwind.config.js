/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#eef2f7',
          100: '#d9e1ec',
          200: '#b3c3d9',
          300: '#7f97bd',
          400: '#4a6896',
          500: '#2b4a7a',
          600: '#1f3a63',
          700: '#172c4d', // primary deep navy
          800: '#112139',
          900: '#0a1628',
          950: '#060d18',
        },
        steel: {
          50: '#f1f5f8',
          100: '#e0e9f0',
          200: '#c2d3e1',
          300: '#94b3ca',
          400: '#5e8aae',
          500: '#3e6f95', // secondary steel blue
          600: '#2f5a7c',
          700: '#284e6a',
          800: '#24445c',
          900: '#213b51',
        },
        teal: {
          50: '#eefbf9',
          100: '#d3f5ef',
          200: '#a8ebdf',
          300: '#6ddac9',
          400: '#3bbfae',
          500: '#1fa494', // accent teal
          600: '#178377',
          700: '#15685f',
          800: '#15534d',
          900: '#154640',
        },
        ink: {
          50: '#f7f9fb',
          100: '#eef2f6', // app background (very light grey)
          200: '#e2e8ef',
          300: '#cbd5e0',
          400: '#94a3b8',
          500: '#64748b',
          600: '#475569',
          700: '#334155',
          800: '#1e293b',
          900: '#0f172a',
        },
        success: {
          50: '#ecfdf3',
          100: '#d1fadf',
          500: '#12b76a',
          600: '#039855',
          700: '#027a48',
        },
        warning: {
          50: '#fffaeb',
          100: '#fef0c7',
          500: '#f79009',
          600: '#dc6803',
          700: '#b54708',
        },
        danger: {
          50: '#fef3f2',
          100: '#fee4e2',
          500: '#f04438',
          600: '#d92d20',
          700: '#b42318',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Manrope', 'system-ui', 'sans-serif'],
        revue: ['Revue', 'serif'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
      borderRadius: {
        DEFAULT: '16px',
        xl: '20px',
        '2xl': '24px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(15,23,42,0.04), 0 4px 16px rgba(15,23,42,0.06)',
        'card-hover': '0 2px 4px rgba(15,23,42,0.06), 0 12px 32px rgba(15,23,42,0.10)',
        nav: '0 1px 0 rgba(15,23,42,0.06), 0 8px 24px rgba(15,23,42,0.10)',
        focus: '0 0 0 4px rgba(31,164,148,0.18)',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in-right': {
          from: { opacity: '0', transform: 'translateX(24px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        'scale-in': {
          from: { opacity: '0', transform: 'scale(0.96)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        ripple: {
          to: { transform: 'scale(4)', opacity: '0' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.35s ease-out both',
        'slide-in-right': 'slide-in-right 0.3s ease-out both',
        'scale-in': 'scale-in 0.2s ease-out both',
        shimmer: 'shimmer 1.6s infinite',
        ripple: 'ripple 0.6s ease-out',
      },
    },
  },
  plugins: [],
};