import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { DashboardData } from './types/presensi';
import { fetchDashboardData } from './services/presensiApi';
import { updateDocumentFavicon } from './utils/device';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ParticipantView } from './components/ParticipantView';
import { ProjectorDashboard } from './components/ProjectorDashboard';
import { AdminPage } from './components/AdminPage';
import { ScrambleSplashLoader } from './components/ScrambleSplashLoader';
import { SMOOTH_EASE } from './components/SmoothLoader';

type AppRoute = 'participant' | 'admin' | 'projector';

function detectRouteFromWindow(): AppRoute {
  if (typeof window === 'undefined') return 'participant';
  const params = new URLSearchParams(window.location.search);
  const cleanPath = window.location.pathname.replace(/\/+$/, '');
  const hashClean = window.location.hash.replace(/^#\/?/, '').toLowerCase();

  if (
    /\/layar$/i.test(cleanPath) ||
    params.get('p')?.toLowerCase() === 'layar' ||
    params.get('mode')?.toLowerCase() === 'layar' ||
    hashClean === 'layar'
  ) {
    return 'projector';
  }
  if (
    /\/admin$/i.test(cleanPath) ||
    params.get('p')?.toLowerCase() === 'admin' ||
    hashClean === 'admin'
  ) {
    return 'admin';
  }
  return 'participant';
}

function getAppBasePath(): string {
  if (typeof window === 'undefined') return '/';
  const withoutSubroute = window.location.pathname.replace(/\/(admin|layar)\/?$/i, '/');
  return withoutSubroute.endsWith('/') ? withoutSubroute : `${withoutSubroute}/`;
}

function PresensiAppShell() {
  const [route, setRoute] = useState<AppRoute>(detectRouteFromWindow);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [splashDecoded, setSplashDecoded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cacheVersion, setCacheVersion] = useState(0);
  const lastNonProjectorRouteRef = useRef<'participant' | 'admin'>('participant');

  const handleSplashDecodeComplete = useCallback(() => {
    setSplashDecoded(true);
  }, []);

  const loadDashboard = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchDashboardData();
      setDashboard(data);
    } catch {
      setLoadError('Informasi kegiatan belum dapat dimuat. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(true);
  }, [loadDashboard]);

  // Dengarkan tombol Back/Forward browser
  useEffect(() => {
    const onPop = () => setRoute(detectRouteFromWindow());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Jika masuk dari fallback GitHub Pages (?p=admin atau ?p=layar), rapikan URL
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const pParam = url.searchParams.get('p')?.toLowerCase();
      if (pParam === 'admin' || pParam === 'layar') {
        const base = getAppBasePath();
        url.pathname = `${base}${pParam}`;
        url.searchParams.delete('p');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // Abaikan jika history API dibatasi
    }
  }, []);

  // Pembaruan ringan setiap 15 detik di halaman peserta
  useEffect(() => {
    if (route !== 'participant') return;
    const timer = window.setInterval(() => {
      void loadDashboard(false);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [route, loadDashboard]);

  // Sinkronisasi title halaman & favicon (terpisah dari gambar preview link WA)
  useEffect(() => {
    if (!dashboard) return;
    const { nama_kegiatan, logo_url } = dashboard.config;
    if (route === 'admin') {
      document.title = `Admin — ${nama_kegiatan}`;
    } else if (route === 'projector') {
      document.title = `Layar Live — ${nama_kegiatan}`;
    } else {
      document.title = `Daftar Hadir — ${nama_kegiatan}`;
    }
    updateDocumentFavicon(logo_url);
  }, [dashboard, route]);

  const navigateTo = useCallback(
    (nextRoute: AppRoute) => {
      if (route !== 'projector') {
        lastNonProjectorRouteRef.current = route;
      }
      if (nextRoute === 'projector' && typeof document !== 'undefined') {
        // Picu fullscreen langsung dari klik pengguna agar tidak diblokir browser
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          void document.documentElement.requestFullscreen().catch(() => {
            // Akan ditangani fallback di ProjectorDashboard
          });
        }
      }

      setRoute(nextRoute);
      try {
        const url = new URL(window.location.href);
        const base = getAppBasePath();
        url.searchParams.delete('p');
        url.searchParams.delete('mode');
        url.hash = '';

        if (nextRoute === 'admin') {
          url.pathname = `${base}admin`;
        } else if (nextRoute === 'projector') {
          url.pathname = `${base}layar`;
        } else {
          url.pathname = base;
        }
        window.history.pushState({}, '', url.toString());
      } catch {
        // Abaikan jika history API dibatasi
      }
    },
    [route]
  );

  const showSplash = !splashDecoded || (loading && !dashboard && !loadError);

  return (
    <>
      <AnimatePresence>
        {showSplash ? (
          <ScrambleSplashLoader
            logoUrl={dashboard?.config.logo_url}
            onDecodeComplete={handleSplashDecodeComplete}
            stillLoadingData={loading && !dashboard}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence mode="wait">
        {loadError && !dashboard ? (
          <motion.div
            key="error-screen"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.36, ease: SMOOTH_EASE }}
            className="min-h-screen flex items-center justify-center p-6"
          >
            <div className="bento-card-elevated rounded-2xl max-w-md w-full p-6 text-center space-y-4">
              <h1 className="text-base font-extrabold text-[#0F2C35]">Halaman Belum Dapat Dimuat</h1>
              <p className="text-xs text-[#567682] leading-relaxed">{loadError}</p>
              <button
                type="button"
                onClick={() => void loadDashboard(true)}
                className="w-full min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-[#0F7B8E] to-[#10B981] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 shrink-0" />
                <span>Coba Muat Ulang</span>
              </button>
            </div>
          </motion.div>
        ) : dashboard ? (
          <motion.div
            key={`route-${route}`}
            initial={{ opacity: 0, y: route === 'projector' ? 0 : 10, scale: route === 'projector' ? 0.99 : 1 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: route === 'projector' ? 0 : -8 }}
            transition={{ duration: 0.38, ease: SMOOTH_EASE }}
          >
            {route === 'admin' ? (
              <AdminPage
                dashboard={dashboard}
                onDashboardUpdate={setDashboard}
                onGoPublic={() => navigateTo('participant')}
                onOpenProjector={() => navigateTo('projector')}
                onLocalCacheCleared={() => setCacheVersion((v) => v + 1)}
              />
            ) : route === 'projector' ? (
              <ProjectorDashboard
                dashboard={dashboard}
                onDashboardUpdate={setDashboard}
                onExitProjector={() => navigateTo(lastNonProjectorRouteRef.current)}
              />
            ) : (
              <ParticipantView
                dashboard={dashboard}
                onDashboardUpdate={setDashboard}
                cacheVersion={cacheVersion}
              />
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PresensiAppShell />
    </ErrorBoundary>
  );
}
