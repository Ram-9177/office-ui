// Batch 21: a file of our own, so the page needs no inline script and the browser can refuse every
// script that is not the app's own (Content-Security-Policy). Since 6 December the office is light
// only (Sri's ruling); this clears a night choice an earlier version kept on this device.
/* global localStorage, document */
(function () {
  try {
    localStorage.removeItem('office-theme');
  } catch {
    // Storage refused (a private window): nothing was kept, so nothing to clear.
  }
  document.documentElement.dataset.theme = 'light';
})();
