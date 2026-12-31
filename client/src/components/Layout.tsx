import { useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../stores/authStore';
import { useAdvertisingPolicy } from '../advertising';
import Header from './Header';
import Footer from './Footer';
import VersionDisplay from './VersionDisplay';
import UserMessagesInbox from './UserMessagesInbox';
import { MAP_QUIZ_PATHS } from '../lib/mapGameMode';

export default function Layout() {
  useAdvertisingPolicy();
  const { user, isAuthenticated } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (
      isAuthenticated &&
      user &&
      (!user.username || user.email_update_required) &&
      location.pathname !== '/setup-profile'
    ) {
      navigate('/setup-profile');
    }
  }, [isAuthenticated, user, navigate, location.pathname]);

  useEffect(() => {
    const viewport = window.visualViewport;
    const updateAppHeight = () => {
      const height = viewport ? Math.round(viewport.height) : window.innerHeight;
      if (window.matchMedia('(max-width: 767px)').matches) {
        document.documentElement.style.setProperty('--app-height', `${height}px`);
      } else {
        document.documentElement.style.removeProperty('--app-height');
      }
    };
    updateAppHeight();
    viewport?.addEventListener('resize', updateAppHeight);
    window.addEventListener('resize', updateAppHeight);
    return () => {
      viewport?.removeEventListener('resize', updateAppHeight);
      window.removeEventListener('resize', updateAppHeight);
      document.documentElement.style.removeProperty('--app-height');
    };
  }, []);

  const isGameFullscreen = [
    '/game',
    '/world-challenge',
    '/atlas-link',
    '/europe',
    '/asia',
    '/africa',
    '/americas',
    '/us-states',
    '/wojewodztwa',
    '/countydle',
    '/map-quiz',
    MAP_QUIZ_PATHS.powiaty,
    MAP_QUIZ_PATHS.us_states,
    '/map-border-hop',
    '/quiz-tablic',
    '/license-plates-quiz',
    '/powiaty',
    '/friends',
    '/duel',
  ].some((path) => location.pathname === path || location.pathname.startsWith(`${path}/`));

  useEffect(() => {
    if (!location.hash) {
      window.scrollTo(0, 0);
    }
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (!isGameFullscreen) return;
    const root = document.documentElement;
    root.dataset.fullscreenGame = 'true';
    window.scrollTo(0, 0);
    return () => {
      delete root.dataset.fullscreenGame;
    };
  }, [isGameFullscreen]);

  return (
    <div className={`flex min-h-screen flex-col bg-app-canvas font-sans text-app-text ${isGameFullscreen ? 'max-md:min-h-0 max-md:h-[var(--app-height,100dvh)] md:h-screen overflow-hidden overscroll-none' : ''}`}>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[2000] focus:bg-app-accent focus:px-4 focus:py-3 focus:text-white">Skip to content</a>
      <Header />
      <main id="main-content" className={isGameFullscreen ? "relative flex min-h-0 w-full flex-1 flex-col overflow-hidden p-0" : location.pathname === '/admin' ? "mx-auto min-w-0 w-full max-w-[1600px] flex-1 px-4 py-4 lg:px-6" : "mx-auto min-w-0 w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 md:py-10"}>
        <Outlet />
      </main>
      {!isGameFullscreen && <Footer />}
      <VersionDisplay />
      <UserMessagesInbox />
    </div>
  );
}
