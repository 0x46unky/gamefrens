// Womit wird gemessen? Handy oder PC, Vorschlag für den Gerätenamen, Browser, Zahl der Kerne.
const Device = (() => {
  const ua = navigator.userAgent, data = navigator.userAgentData;
  // iPads geben sich als Mac aus, haben aber einen Touchscreen; Windows-Laptops mit Touchscreen bleiben PCs
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const mobile = !!(data && data.mobile) || ipad || /Android|iPhone|iPod|Mobile/.test(ua);

  const threads = Math.min(64, Math.max(1, navigator.hardwareConcurrency || 4));

  function browser() {
    const find = (re, name) => { const m = re.exec(ua); return m && `${name} ${m[1]}`; };
    return find(/(?:Edg|EdgA|EdgiOS)\/(\d+)/, 'Edge') || find(/OPR\/(\d+)/, 'Opera') || find(/SamsungBrowser\/(\d+)/, 'Samsung')
      || find(/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox') || find(/(?:Chrome|CriOS)\/(\d+)/, 'Chrome')
      || find(/Version\/(\d+).*Safari/, 'Safari') || 'Browser';
  }

  /** Vorschlag für den Gerätenamen; Android verrät das Modell, alle anderen nur die Art. */
  async function label() {
    if (ipad) return 'iPad';
    if (/iPhone/.test(ua)) return 'iPhone';
    if (/Android/.test(ua)) {
      try { const m = (await data.getHighEntropyValues(['model'])).model; if (m) return m.slice(0, 30); } catch (_) { /* Firefox o. Ä. */ }
      return 'Android';
    }
    return /Windows/.test(ua) ? 'Windows-PC' : /Macintosh/.test(ua) ? 'Mac' : 'Linux-PC';
  }

  return { kind: mobile ? 'mobile' : 'pc', threads, browser: browser(), label };
})();
