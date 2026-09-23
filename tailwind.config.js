/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './views/**/*.ejs',
    './public/**/*.js',
    './src/**/*.js',
  ],
  theme: {
    extend: {},
  },
  plugins: [require('daisyui')],
  daisyui: {
    themes: ['dim', 'dracula'],
    darkTheme: 'dracula',
    base: true,
    utils: true,
    logs: false,
  },
};
