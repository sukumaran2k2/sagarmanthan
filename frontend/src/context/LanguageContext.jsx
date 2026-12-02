import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import translations from '../i18n/translations';
import { translatePage, initGoogleTranslate } from '../utils/googleTranslate';

const LanguageContext = createContext();

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(() => {
    try {
      return localStorage.getItem('lang') || 'EN';
    } catch {
      return 'EN';
    }
  });

  useEffect(() => {
    initGoogleTranslate();
    if (lang === 'HI') {
      translatePage('HI');
    }
  }, []);

  const switchLanguage = useCallback((newLang) => {
    setLang(newLang);
    try { localStorage.setItem('lang', newLang); } catch { /* noop */ }
    document.documentElement.lang = newLang === 'HI' ? 'hi' : 'en';
    translatePage(newLang);
  }, []);

  const t = useCallback((key) => {
    if (lang === 'EN') return key;
    return translations[key] || key;
  }, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, switchLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}
