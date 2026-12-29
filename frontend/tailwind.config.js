/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,jsx,ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        olive: {
          50: '#f7f9f4',
          100: '#eef3e6',
          600: '#6b8e3d',
          700: '#4d6b2a',
          800: '#3f5922',
        },
      },
    },
  },
  plugins: [],
};
