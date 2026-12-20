// Externalized boot script (zero dangerouslySetInnerHTML in layout.tsx, executed with per-request CSP nonce).
(function () {
  try {
    var html = document.documentElement;
    var defaultScheme = html.getAttribute('data-default-scheme') || 'dark';
    var themeKey = html.getAttribute('data-theme-key') || 'lunaris-theme';
    var savedScheme = localStorage.getItem('color-scheme');
    var meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.setAttribute('content', savedScheme || defaultScheme);
    }
    var savedTheme = localStorage.getItem(themeKey);
    if (savedTheme) {
      html.setAttribute('data-theme', savedTheme);
    }
  } catch (e) {
    // Ignore private-mode storage restrictions
  }

  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function (err) {
        console.log('SW registration skipped:', err);
      });
    });
  }
})();
