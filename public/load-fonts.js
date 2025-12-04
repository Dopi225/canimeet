// Script pour charger les polices Google Fonts de manière asynchrone
// Compatible avec CSP strict (pas de inline handlers)
(function() {
  var link = document.getElementById('fonts-stylesheet');
  if (link) {
    link.addEventListener('load', function() {
      this.media = 'all';
    });
    // Fallback si l'événement load ne se déclenche pas
    setTimeout(function() {
      if (link.media === 'print') {
        link.media = 'all';
      }
    }, 100);
  }
})();

