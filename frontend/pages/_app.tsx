import { App as AntdApp, ConfigProvider } from 'antd';
import {
  setupPermissionInterceptor,
  setShowMessageFn,
} from '@/lib/permissionInterceptor';
import { Global } from '@emotion/react';
import styled from '@emotion/styled';
import type { AppProps } from 'next/app';
import GlobalStyles from '../styles/globalStyles';
import NextNProgress from 'nextjs-progressbar';
import { withTRPC } from '@trpc/next';
import { httpLink } from '@trpc/client/links/httpLink';
import { AppRouter } from '@/server/routers/_app';
import { HeroUIProvider, ToastProvider } from '@heroui/react';
import { NextPage } from 'next';
import { ReactElement, ReactNode, useEffect, useState, useRef } from 'react';
import {
  SessionProvider,
  useSession,
  signOut,
  getSession,
} from 'next-auth/react';
import { isPermanentTrpcError, useQuery } from '@/utils/trpc';
import { useRouter } from 'next/router';
import { hashQueryKey } from 'react-query';
import { useAtom } from 'jotai';
import { loadLLMSettingsAtom } from '@/atoms/llmSettings';

import { TranslationProvider } from '@/components';
import TaxonomyProvider from '@/modules/taxonomy/TaxonomyProvider';
import { UploadProgressIndicator } from '@/components/UploadProgressIndicator';
import { UploadNotificationCenter } from '@/components/UploadNotificationCenter';
import { UploadJobsWatcher } from '@/components/UploadJobsWatcher';
import { getBrowserId } from '@/utils/browserId';
import { isAuthEnabled, getSignInUrl } from '@/utils/auth';
import '@/styles/globals.css';

export type NextPageWithLayout<P = {}, IP = P> = NextPage<P, IP> & {
  getLayout?: (page: ReactElement) => ReactNode;
};

type AppPropsWithLayout = AppProps & {
  Component: NextPageWithLayout;
};

const Layout = styled.div`
  min-height: 100vh;
  background: #ffffff;
`;

const getTRPCUrl = () => {
  // return process.env.NEXT_PUBLIC_VERCEL_URL
  //   ? `https://${process.env.NEXT_PUBLIC_VERCEL_URL}/api/trpc`
  //   : 'http://localhost:3000/api/trpc';
  if (typeof window !== 'undefined') {
    return `${process.env.NEXT_PUBLIC_BASE_PATH}/api/trpc`;
  }

  const url = process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}/api/trpc`
    : `${process.env.NEXT_PUBLIC_FULL_PATH}/api/trpc`;

  return url;
};

/** A tRPC query key ([path, input]) with `token` removed from the input. */
function withoutToken(key: unknown): unknown {
  if (!Array.isArray(key)) return key;
  return key.map((part) => {
    if (!part || typeof part !== 'object' || Array.isArray(part)) return part;
    const { token: _token, ...rest } = part as Record<string, unknown>;
    return rest;
  });
}

const getTRPCHeaders = () => {
  if (typeof window === 'undefined') return {};
  if (process.env.NEXT_PUBLIC_USE_AUTH === 'false') {
    return {
      'X-Browser-ID': getBrowserId(),
    };
  }
  return {};
};

/**
 * Wires the antd App.useApp() message API to the permission interceptor.
 * Must be rendered inside <AntdApp> so that useApp() has context.
 * This is the correct antd v5 / React 19 pattern — the static message()
 * API is unreliable outside React's rendering pipeline.
 */
function PermissionMessageWirer() {
  const { message } = AntdApp.useApp();
  const wired = useRef(false);
  useEffect(() => {
    if (!wired.current) {
      setShowMessageFn((msg) => message.error(msg));
      wired.current = true;
    }
  }, [message]);
  return null;
}

function MyApp({
  Component,
  pageProps: { session, locale, ...pageProps },
  router,
}: AppPropsWithLayout) {
  // Use the layout defined at the page level, if available
  const getLayout = Component.getLayout ?? ((page) => page);

  // A simple version counter used to force a remount of the TranslationProvider subtree
  // whenever the selected locale changes. This provides a straightforward way to ensure
  // all components re-render with the newly loaded translations.
  const [localeVersion, setLocaleVersion] = useState<number>(0);

  // Install the global permission-denied interceptor once on mount.
  // It patches window.fetch to catch 401/403 errors from tRPC calls and
  // shows an Ant Design notification. See lib/permissionInterceptor.ts for details.
  useEffect(() => setupPermissionInterceptor(), []);

  // Listen for locale changes (both storage events from other tabs and a custom event)
  // and bump the version to force remount.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const bump = () => setLocaleVersion((v) => v + 1);
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'locale') bump();
    };
    const onLocaleChange = (_e: Event) => bump();

    window.addEventListener('storage', onStorage);
    window.addEventListener('localeChange', onLocaleChange as EventListener);

    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(
        'localeChange',
        onLocaleChange as EventListener
      );
    };
  }, []);

  // An internal component that watches the NextAuth session and:
  // - signs the user out if a refresh failure occurred
  // - fetches collections in the background once logged in and on route changes
  // - proactively refreshes the NextAuth session shortly before the access token expires
  // It must be rendered as a descendant of SessionProvider so that useSession() has access to the session context.
  const AuthWatcher = () => {
    const authEnabled = isAuthEnabled();

    // useSession is safe to call here because AuthWatcher will be rendered inside SessionProvider
    const { data: currentSession, update } = useSession();
    const router = useRouter();
    const [, loadLLMSettings] = useAtom(loadLLMSettingsAtom);

    // Log user ID whenever session changes
    useEffect(() => {
      if (currentSession?.user) {
      } else {
      }
    }, [currentSession]);

    // Setup a tRPC query to fetch collections. The query is enabled only when a valid token is present.
    // We use the token stored in the session (session.accessToken). The query runs in background when enabled.
    // When auth is disabled, token will be undefined but the query should still run
    const token = (currentSession as any)?.accessToken;
    const collectionsQuery = useQuery(['collection.getAll', { token }], {
      enabled: authEnabled ? Boolean(token) : true,
      // run in background, avoid refetch on window focus automatically unless desired
      refetchOnWindowFocus: false,
      retry: false,
    });

    // When we detect a refresh failure, sign the user out and redirect to the sign-in page.
    useEffect(() => {
      if (!authEnabled) return;

      try {
        if ((currentSession as any)?.error === 'RefreshAccessTokenError') {
          // sign out and redirect to sign-in page
          signOut({
            callbackUrl: getSignInUrl(),
          });
        }
      } catch (e) {
        // Silent error handling
      }
    }, [currentSession, authEnabled]);

    // When session token becomes available, trigger background fetch of collections.
    useEffect(() => {
      try {
        if (token) {
          // trigger a background refetch
          collectionsQuery.refetch().catch(() => {
            // Silent error handling
          });
        }
      } catch (e) {
        // Silent error handling
      }
      // We intentionally depend on token and the refetch function
    }, [token, collectionsQuery.refetch]);

    // Proactively refresh the session before token expires
    useEffect(() => {
      if (!authEnabled || !token) return;

      let timeoutId: NodeJS.Timeout;
      let intervalId: NodeJS.Timeout;

      const scheduleRefresh = () => {
        try {
          const parts = token.split('.');
          if (parts.length < 2) {
            console.warn('AuthWatcher: Invalid token format');
            return;
          }

          const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
          const jsonPayload = decodeURIComponent(
            Array.prototype.map
              .call(atob(payload), (c: string) => {
                return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
              })
              .join('')
          );
          const parsed = JSON.parse(jsonPayload);

          if (parsed?.exp) {
            const expiresAt = parsed.exp * 1000;
            const now = Date.now();
            const timeUntilExpiry = expiresAt - now;

            // If already expired, refresh immediately
            if (timeUntilExpiry <= 0) {
              update().catch((err) => {
                console.error('AuthWatcher: immediate refresh failed', err);
                signOut({
                  callbackUrl: getSignInUrl(),
                });
              });
              return;
            }

            // Refresh 60 seconds before expiry (or halfway through if token is very short-lived)
            const refreshBuffer = Math.min(60 * 1000, timeUntilExpiry / 2);
            const refreshIn = timeUntilExpiry - refreshBuffer;


            timeoutId = setTimeout(async () => {
              try {
                await update();
              } catch (err) {
                console.error('AuthWatcher: scheduled refresh failed', err);
                signOut({
                  callbackUrl: getSignInUrl(),
                });
              }
            }, refreshIn);
          } else {
            // Fallback: if we can't read expiry, refresh every 2 minutes
            console.warn(
              'AuthWatcher: no expiry in token, using fallback interval'
            );
            intervalId = setInterval(async () => {
              try {
                await update();
              } catch (err) {
                console.error('AuthWatcher: fallback refresh failed', err);
                signOut({
                  callbackUrl: getSignInUrl(),
                });
              }
            }, 120 * 1000);
          }
        } catch (err) {
          console.error(
            'AuthWatcher: error parsing token, using fallback interval',
            err
          );
          // Fallback interval if token parsing fails
          intervalId = setInterval(async () => {
            try {
              await update();
            } catch (err) {
              console.error('AuthWatcher: fallback refresh failed', err);
              signOut({
                callbackUrl: getSignInUrl(),
              });
            }
          }, 120 * 1000);
        }
      };

      scheduleRefresh();

      return () => {
        if (timeoutId) clearTimeout(timeoutId);
        if (intervalId) clearInterval(intervalId);
      };
    }, [token, update, authEnabled]);

    // Also refetch collections on every route change (background only if token is defined or auth is disabled)
    useEffect(() => {
      const handleRouteChange = () => {
        if (authEnabled && !token) return;
        collectionsQuery.refetch().catch(() => {
          // Silent error handling
        });
      };

      router.events.on('routeChangeComplete', handleRouteChange);
      return () => {
        router.events.off('routeChangeComplete', handleRouteChange);
      };
    }, [router.events, token, collectionsQuery.refetch, authEnabled]);

    // Remember the page we are leaving so Settings can tell whether the
    // previous page was another settings page or a normal app page.
    useEffect(() => {
      if (typeof window === 'undefined') return;
      const handleRouteChangeStart = () => {
        try {
          window.sessionStorage.setItem(
            'dave_previous_pathname',
            router.pathname
          );
        } catch {
          // ignore storage errors
        }
      };

      router.events.on('routeChangeStart', handleRouteChangeStart);
      return () => {
        router.events.off('routeChangeStart', handleRouteChangeStart);
      };
    }, [router.events, router.pathname]);

    // Load LLM settings on mount
    useEffect(() => {
      loadLLMSettings().catch(() => {
        // Silent error handling - will use defaults
      });
    }, [loadLLMSettings]);

    return null;
  };

  const authEnabled = isAuthEnabled();

  return (
    <SessionProvider
      session={session}
      basePath={`${process.env.NEXT_PUBLIC_BASE_PATH}/api/auth`}
    >
      {/* AuthWatcher runs always: handles LLM settings, collection prefetch, and route-change refetch.
          Auth-specific operations (token refresh, sign-out on error) are guarded internally. */}
      <AuthWatcher />

      <Global styles={GlobalStyles} />
      <TranslationProvider key={localeVersion} locale={locale}>
        <TaxonomyProvider>
          <ConfigProvider
            theme={{ token: { fontFamily: 'var(--font-sans)' } }}
          >
            <AntdApp>
              <PermissionMessageWirer />
              <HeroUIProvider>
                <ToastProvider placement="bottom-left" />
                <Layout>
                  <NextNProgress color="rgb(75 85 99)" showOnShallow={false} />
                  {getLayout(<Component {...pageProps} />)}
                  <UploadJobsWatcher />
                  <UploadProgressIndicator />
                  <UploadNotificationCenter />
                </Layout>
              </HeroUIProvider>
            </AntdApp>
          </ConfigProvider>
        </TaxonomyProvider>
      </TranslationProvider>
    </SessionProvider>
  );
}

export default withTRPC<AppRouter>({
  config({ ctx }) {
    /**
     * If you want to use SSR, you need to use the server's full URL
     * @link https://trpc.io/docs/ssr
     */
    const url = getTRPCUrl();
    const headers = getTRPCHeaders();

    return {
      url,
      headers,
      // Provide fetch at the TOP-LEVEL config so createTRPCClient picks it up via
      // getFetch(opts.fetch).  If fetch is omitted here, tRPC does
      // `window.fetch.bind(window)` at client-creation time (inside useState), which
      // permanently captures the pre-patch reference and makes window.fetch patching
      // (used by permissionInterceptor) invisible to tRPC requests.
      // By passing a plain arrow function that references the free variable `fetch`,
      // the lookup is deferred to call-time, so any window.fetch patch applied later
      // (e.g. in a useEffect) IS picked up on every subsequent request.
      fetch: (input: RequestInfo | URL, init?: RequestInit) =>
        fetch(input, { ...(init || {}), credentials: 'omit' }),
      // httpLink uses POST for all operations, avoiding 431 errors from large JWT
      // tokens that would appear in GET query strings.
      links: [
        httpLink({
          url,
        }),
      ],
      /**
       * @link https://react-query.tanstack.com/reference/QueryClient
       */
      queryClientConfig: {
        defaultOptions: {
          queries: {
            // Retrying a forbidden/not-found/invalid request can't succeed -
            // it only multiplies the error (and its toast) by four.
            retry: (failureCount: number, error: unknown) =>
              !isPermanentTrpcError(error) && failureCount < 3,
            // Queries carry the access token in their input ({ id, token }).
            // Leave it out of the cache key: otherwise every token refresh
            // turns every query into a new, empty one and the whole page
            // drops back to its loading spinners. The latest token is still
            // what gets sent, since the query function is always current.
            queryKeyHashFn: (key: unknown) => hashQueryKey(withoutToken(key) as any),
          },
        },
      },
    };
  },
  /**
   * @link https://trpc.io/docs/ssr
   */
  ssr: false,
})(MyApp);
