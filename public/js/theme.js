// Se carga en <head> para aplicar el tema antes de pintar la página.
(function () {
  var t = null;
  try { t = localStorage.getItem('foropayos.theme'); } catch (e) {}
  if (!t) t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
})();
