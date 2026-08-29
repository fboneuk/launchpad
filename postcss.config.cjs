// .cjs so it stays CommonJS: the package is CommonJS by default because the
// Electron main process uses require(), and Vite otherwise warns on reparsing.
module.exports = {
  plugins: { tailwindcss: {}, autoprefixer: {} },
};
