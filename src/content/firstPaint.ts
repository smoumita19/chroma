const MAX_HOLD_MS = 100;

/**
 * Reading settings takes a few milliseconds, occasionally longer than the page
 * needs for its first frame. Holding that frame back avoids flashing the original
 * colours. Opacity, unlike visibility, does not disturb autofocus.
 */
export function holdFirstPaint(): () => void {
  if (document.readyState !== 'loading') return () => {};
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(':root{opacity:0!important}');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  const release = () => {
    clearTimeout(timer);
    if (document.adoptedStyleSheets.includes(sheet)) {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
    }
  };
  const timer = setTimeout(release, MAX_HOLD_MS);
  return release;
}
