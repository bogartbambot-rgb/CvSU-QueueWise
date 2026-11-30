'use strict';
/* Synchronous pre-paint theme bootstrap (CSP-compliant external script: script-src 'self'). */
(function () {
  var theme = 'light';
  try {
    var stored = localStorage.getItem('queuewise_theme');
    if (stored === 'dark' || stored === 'light') {
      theme = stored;
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      theme = 'dark';
    }
  } catch (e) {}
  document.documentElement.dataset.theme = theme;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'dark' ? '#0c1411' : '#155c38');
  }
})();
