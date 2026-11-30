/* Apply persisted theme before CSS paints; external script preserves CSP. */
(() => {
  let theme = 'light';
  try { if (localStorage.getItem('queuewise_theme') === 'dark') theme = 'dark'; } catch {}
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#101916' : '#155c38';
})();
