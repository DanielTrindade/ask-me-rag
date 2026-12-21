'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AppBrand } from '@/components/brand/app-brand';
import { LOCALE_STORAGE_KEY } from '@/lib/chat-session';
import { t, type Locale } from '@/lib/i18n';

type RouteStateProps = {
  kind: 'error' | 'loading' | 'not-found';
  reset?: () => void;
};

export function RouteState({ kind, reset }: RouteStateProps) {
  const [locale, setLocale] = useState<Locale>('pt');

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const savedLocale = window.localStorage.getItem(LOCALE_STORAGE_KEY);
        if (savedLocale === 'pt' || savedLocale === 'en') {
          setLocale(savedLocale);
          document.documentElement.lang = savedLocale === 'pt' ? 'pt-BR' : 'en';
        }
      } catch {
        // Keep the Portuguese fallback when storage is unavailable.
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, []);

  const loading = kind === 'loading';
  const isError = kind === 'error';

  return (
    <main className="route-state" aria-busy={loading}>
      <div className="route-panel">
        <AppBrand />
        {loading ? (
          <div className="route-loading" role="status">
            <span className="route-signal" aria-hidden="true" />
            {t(locale, 'route.loading')}
          </div>
        ) : (
          <>
            <h1>{!isError && <span>404</span>}{t(locale, isError ? 'route.errorTitle' : 'route.notFoundTitle')}</h1>
            <p>{t(locale, isError ? 'route.errorBody' : 'route.notFoundBody')}</p>
            <div className="route-actions">
              {isError && (
                <button type="button" onClick={reset}>{t(locale, 'route.retry')}</button>
              )}
              <Link href="/">{t(locale, isError ? 'route.home' : 'route.backToChat')}</Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
