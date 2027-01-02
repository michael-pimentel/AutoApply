import type { Config } from "tailwindcss";

const config: Config = {
    content: [
        "./pages/**/*.{js,ts,jsx,tsx,mdx}",
        "./components/**/*.{js,ts,jsx,tsx,mdx}",
        "./app/**/*.{js,ts,jsx,tsx,mdx}",
    ],
    darkMode: "class",
    theme: {
        extend: {
            colors: {
                background: "var(--background)",
                foreground: "var(--foreground)",
                // Workbench (components/workbench): flat dark panels, one blue accent.
                wb: {
                    editor: '#1f1f1f', side: '#181818', line: '#2b2b2b', hover: '#2a2d2e', select: '#04395e',
                    input: '#313131', edge: '#3c3c3c', accent: '#0078d4', link: '#4daafc',
                    text: '#cccccc', dim: '#a0a0a0', faint: '#8a8a8a',
                },
                surface: "#111113",
                "surface-2": "#17171a",
                gold: {
                    50:  '#fdf8ee',
                    100: '#f9edcc',
                    200: '#f2d98a',
                    300: '#eac04a',
                    400: '#e4a820',
                    500: '#c98d10',
                    600: '#a96e0c',
                    700: '#85520d',
                    800: '#6e4212',
                    900: '#5c3713',
                },
                // Keeping 'primary' as alias to gold for existing component compatibility
                primary: {
                    50:  '#fdf8ee',
                    100: '#f9edcc',
                    200: '#f2d98a',
                    300: '#eac04a',
                    400: '#e4a820',
                    500: '#c98d10',
                    600: '#e4a820',
                    700: '#c98d10',
                    800: '#a96e0c',
                    900: '#85520d',
                },
                gray: {
                    50:  '#fafafa',
                    100: '#f4f4f5',
                    200: '#e4e4e7',
                    300: '#d4d4d8',
                    400: '#a1a1aa',
                    500: '#71717a',
                    600: '#52525b',
                    700: '#3f3f46',
                    750: '#2c2c31',
                    800: '#27272a',
                    850: '#1c1c1f',
                    900: '#111113',
                    950: '#09090b',
                },
            },
            fontFamily: {
                // Windows' own UI font: crisp, and nothing to download (the app works offline).
                sans: ['"Segoe UI Variable Text"', '"Segoe UI"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
            },
            backgroundImage: {
                'grid-pattern': "url(\"data:image/svg+xml,%3Csvg width='40' height='40' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M 40 0 L 0 0 0 40' fill='none' stroke='%23ffffff06' stroke-width='1'/%3E%3C/svg%3E\")",
            },
            animation: {
                'fade-in':  'fadeIn 0.4s ease-out',
                'slide-up': 'slideUp 0.4s ease-out',
                'slide-down': 'slideDown 0.3s ease-out',
            },
            keyframes: {
                fadeIn: {
                    '0%':   { opacity: '0' },
                    '100%': { opacity: '1' },
                },
                slideUp: {
                    '0%':   { transform: 'translateY(16px)', opacity: '0' },
                    '100%': { transform: 'translateY(0)',    opacity: '1' },
                },
                slideDown: {
                    '0%':   { transform: 'translateY(-10px)', opacity: '0' },
                    '100%': { transform: 'translateY(0)',      opacity: '1' },
                },
            },
        },
    },
    plugins: [],
};

export default config;
