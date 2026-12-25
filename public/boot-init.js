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
    var legacyThemes = {
      'obsidian-dark': 'midnight-slate',
      'obsidian-oled': 'eclipse-oled'
    };
    var savedTheme = localStorage.getItem(themeKey);
    if (savedTheme) {
      if (legacyThemes[savedTheme]) {
        savedTheme = legacyThemes[savedTheme];
        try {
          localStorage.setItem(themeKey, savedTheme);
        } catch (e2) {
          // Ignore write restrictions
        }
      }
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
