import { useEffect, useState } from 'react';

function readIsDarkDocument(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    return document.documentElement.classList.contains('dark');
  } catch {
    return false;
  }
}

export function useDarkModeClass(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() => readIsDarkDocument());

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
      return;
    }
    const root = document.documentElement;
    setIsDark(root.classList.contains('dark'));

    const observer = new MutationObserver(() => {
      setIsDark(root.classList.contains('dark'));
    });
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}
