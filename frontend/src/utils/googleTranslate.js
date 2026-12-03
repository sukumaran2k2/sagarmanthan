let scriptLoaded = false;
let initCalled = false;

function loadScript() {
  if (scriptLoaded) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src*="translate.google.com"]');
    if (existing) { scriptLoaded = true; resolve(); return; }

    window.googleTranslateElementInit = () => {
      new window.google.translate.TranslateElement(
        { pageLanguage: 'en', autoDisplay: false },
        'google_translate_element'
      );
      initCalled = true;
    };

    const script = document.createElement('script');
    script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
    script.async = true;
    script.onerror = reject;
    script.onload = () => { scriptLoaded = true; resolve(); };
    document.head.appendChild(script);
  });
}

function setGoogleTranslateCookie(langCode) {
  const value = langCode === 'en' ? '' : `/en/${langCode}`;
  document.cookie = `googtrans=${value};path=/;`;
  document.cookie = `googtrans=${value};path=/;domain=${window.location.hostname}`;
}

function triggerSelectChange(langCode) {
  const maxAttempts = 30;
  let attempt = 0;

  const trySelect = () => {
    const frame = document.querySelector('.goog-te-menu-frame');
    let selectEl = document.querySelector('.goog-te-combo');

    if (!selectEl && frame && frame.contentDocument) {
      selectEl = frame.contentDocument.querySelector('.goog-te-combo');
    }

    if (selectEl) {
      selectEl.value = langCode;
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }

    attempt++;
    if (attempt < maxAttempts) {
      setTimeout(trySelect, 200);
    }
  };

  trySelect();
}

export async function translatePage(targetLang) {
  if (targetLang === 'EN') {
    setGoogleTranslateCookie('en');

    const frame = document.querySelector('iframe.goog-te-banner-frame');
    if (frame && frame.contentDocument) {
      const restoreBtn = frame.contentDocument.querySelector('.goog-close-link') ||
                         frame.contentDocument.querySelector('[id=":1.close"]') ||
                         frame.contentDocument.querySelector('button');
      if (restoreBtn) { restoreBtn.click(); return; }
    }

    const selectEl = document.querySelector('.goog-te-combo');
    if (selectEl) {
      selectEl.value = 'en';
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }

    window.location.reload();
    return;
  }

  const langMap = { HI: 'hi' };
  const code = langMap[targetLang] || 'hi';

  setGoogleTranslateCookie(code);
  await loadScript();

  setTimeout(() => triggerSelectChange(code), 500);
}

export function initGoogleTranslate() {
  const container = document.getElementById('google_translate_element');
  if (!container) {
    const div = document.createElement('div');
    div.id = 'google_translate_element';
    div.style.display = 'none';
    document.body.appendChild(div);
  }
}
