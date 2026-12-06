// Batch 21: the theme before the first paint, as a file of our own, so the page needs no inline script
// and the browser can refuse every script that is not the app's own (Content-Security-Policy).
// The Desk's theme before the first paint: the person's choice on this device, or light from
// 7 am to 7 pm and dark after. Only the choice is kept here, nothing about the person.
/* global localStorage, document */
(function () {
  var m = 'auto';
  try {
    m = localStorage.getItem('office-theme') || 'auto';
  } catch {
    // Storage refused (a private window): keep the clock's choice.
  }
  var h = new Date().getHours();
  document.documentElement.dataset.theme =
    m === 'light' || m === 'dark' ? m : h >= 7 && h < 19 ? 'light' : 'dark';
})();
