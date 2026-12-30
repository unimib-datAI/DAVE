const { fontFamily } = require('tailwindcss/defaultTheme');
const { heroui } = require('@heroui/react');

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ['class'],
  content: [
    './pages/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './modules/**/*.{ts,tsx}',
    // Direct symlink path (works if Tailwind follows the symlink)
    './node_modules/@heroui/theme/dist/**/*.{js,ts,jsx,tsx}',
    // Explicit pnpm .pnpm path — necessary because Tailwind v3 doesn't follow
    // nested pnpm symlinks; this glob bypasses the symlink entirely
    './node_modules/.pnpm/@heroui+theme@*/node_modules/@heroui/theme/dist/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: {
        '2xl': '1400px',
      },
    },
    extend: {
      backgroundImage: {
        'gradient-colors':
          'linear-gradient(to right, rgba(245,192,112,.4), rgba(245,112,112,.4), rgba(112,130,245,.4))',
      },
      colors: {
        border: 'var(--border)',
        input: 'var(--input)',
        ring: 'var(--ring)',
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        primary: {
          DEFAULT: 'var(--primary)',
          foreground: 'var(--primary-foreground)',
        },
        secondary: {
          DEFAULT: 'var(--secondary)',
          foreground: 'var(--secondary-foreground)',
        },
        destructive: {
          DEFAULT: 'var(--destructive)',
          foreground: 'var(--destructive-foreground)',
        },
        success: {
          DEFAULT: 'var(--success)',
          foreground: 'var(--success-foreground)',
        },
        muted: {
          DEFAULT: 'var(--muted)',
          foreground: 'var(--muted-foreground)',
        },
        accent: {
          DEFAULT: 'var(--accent)',
          foreground: 'var(--accent-foreground)',
        },
        popover: {
          DEFAULT: 'var(--popover)',
          foreground: 'var(--popover-foreground)',
        },
        card: {
          DEFAULT: 'var(--card)',
          foreground: 'var(--card-foreground)',
        },
      },
      borderRadius: {
        lg: `var(--radius)`,
        md: `calc(var(--radius) - 2px)`,
        sm: 'calc(var(--radius) - 4px)',
      },
      fontFamily: {
        sans: ['var(--font-sans)', ...fontFamily.sans],
      },
      keyframes: {
        'accordion-down': {
          from: { height: 0 },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: 0 },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  plugins: [
    require('tailwindcss-animate'),
    heroui({
      themes: {
        light: {
          colors: {
            focus: {
              DEFAULT: '#7C8FA8',
            },
            primary: {
              50: '#F1F5F9',
              100: '#E2E8F0',
              200: '#C7D2E0',
              300: '#A5B4C8',
              400: '#7C8FA8',
              500: '#52687F',
              600: '#3E5270',
              700: '#304057',
              800: '#243247',
              900: '#182536',
              DEFAULT: '#304057',
              foreground: '#ffffff',
            },
            secondary: {
              50: '#F8FAFC',
              100: '#F1F5F9',
              200: '#E2E8F0',
              300: '#CBD5E1',
              400: '#94A3B8',
              500: '#64748B',
              600: '#475569',
              700: '#334155',
              800: '#1E293B',
              900: '#0F172A',
              DEFAULT: '#F1F5F9',
              foreground: '#304057',
            },
            success: {
              50: '#EAFBF5',
              100: '#D2F7E9',
              200: '#A6EFD3',
              300: '#6FE4B7',
              400: '#45E0A6',
              500: '#2EDD9A',
              600: '#1FC283',
              700: '#1A9D6B',
              800: '#167D56',
              900: '#126345',
              DEFAULT: '#2EDD9A',
              foreground: '#0F2A20',
            },
            warning: {
              50: '#FFFBEB',
              100: '#FEF3C7',
              200: '#FDE68A',
              300: '#FCD34D',
              400: '#FBBF24',
              500: '#F59E0B',
              600: '#D97706',
              700: '#B45309',
              800: '#92400E',
              900: '#78350F',
              DEFAULT: '#F59E0B',
              foreground: '#0F172A',
            },
            danger: {
              50: '#FEF2F2',
              100: '#FDE4E4',
              200: '#FBC8C8',
              300: '#F7A3A3',
              400: '#F27C7C',
              500: '#ED5F5F',
              600: '#D94A4A',
              700: '#B93A3A',
              800: '#962F2F',
              900: '#742727',
              DEFAULT: '#ED5F5F',
              foreground: '#ffffff',
            },
          },
        },
        dark: {
          colors: {
            focus: {
              DEFAULT: '#7C8FA8',
            },
            primary: {
              50: '#F1F5F9',
              100: '#E2E8F0',
              200: '#C7D2E0',
              300: '#A5B4C8',
              400: '#7C8FA8',
              500: '#52687F',
              600: '#3E5270',
              700: '#304057',
              800: '#243247',
              900: '#182536',
              DEFAULT: '#7C8FA8',
              foreground: '#0F172A',
            },
            secondary: {
              50: '#F8FAFC',
              100: '#F1F5F9',
              200: '#E2E8F0',
              300: '#CBD5E1',
              400: '#94A3B8',
              500: '#64748B',
              600: '#475569',
              700: '#334155',
              800: '#1E293B',
              900: '#0F172A',
              DEFAULT: '#334155',
              foreground: '#F1F5F9',
            },
            success: {
              50: '#EAFBF5',
              100: '#D2F7E9',
              200: '#A6EFD3',
              300: '#6FE4B7',
              400: '#45E0A6',
              500: '#2EDD9A',
              600: '#1FC283',
              700: '#1A9D6B',
              800: '#167D56',
              900: '#126345',
              DEFAULT: '#2EDD9A',
              foreground: '#0F2A20',
            },
            warning: {
              50: '#FFFBEB',
              100: '#FEF3C7',
              200: '#FDE68A',
              300: '#FCD34D',
              400: '#FBBF24',
              500: '#F59E0B',
              600: '#D97706',
              700: '#B45309',
              800: '#92400E',
              900: '#78350F',
              DEFAULT: '#F59E0B',
              foreground: '#0F172A',
            },
            danger: {
              50: '#FEF2F2',
              100: '#FDE4E4',
              200: '#FBC8C8',
              300: '#F7A3A3',
              400: '#F27C7C',
              500: '#ED5F5F',
              600: '#D94A4A',
              700: '#B93A3A',
              800: '#962F2F',
              900: '#742727',
              DEFAULT: '#ED5F5F',
              foreground: '#ffffff',
            },
          },
        },
      },
    }),
  ],
};
