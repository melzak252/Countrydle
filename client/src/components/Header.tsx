import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuthStore } from '../stores/authStore';
import {
  ArrowRight,
  ChevronDown,
  Menu,
  X,
  LogOut,
  Archive,
  Cpu,
  BookOpen,
  Car,
  Sparkles,
  ShieldCheck,
  Info,
  HelpCircle,
  Mail,
  FileText,
  Moon,
  Sun,
  Compass,
  Flag,
  MapPin,
  Users,
  Grid,
  Newspaper,
  Contrast,
} from 'lucide-react';
import { useThemeStore } from '../stores/themeStore';
import { useUserMessagesStore } from '../stores/userMessagesStore';
import { useTranslation } from 'react-i18next';
import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import CountdownTimer from './CountdownTimer';
import CountrydleLogo from './CountrydleLogo';
import { PrivacySettingsButton } from './PrivacySettingsButton';
import { isPrerenderCapture } from '../lib/pageMetadata';
import { primaryGames } from '../lib/gameCatalog';
import { MAP_QUIZ_PATHS } from '../lib/mapGameMode';

const MOBILE_QUICK_GAMES = [
  { path: '/flagdle', label: 'Flagdle', icon: Flag },
  { path: '/flag-shades', label: 'Flag Shades', icon: Contrast },
  { path: MAP_QUIZ_PATHS.powiaty, label: 'Powiat Map', icon: MapPin },
  { path: '/friends', label: 'Duel a friend', icon: Users },
];

export default function Header() {
  const { user, logout, isAuthenticated } = useAuthStore();
  const { unreadCount, openInbox } = useUserMessagesStore();
  const { theme, toggleTheme } = useThemeStore();
  const { t } = useTranslation();
  const location = useLocation();

  const showAccount = isAuthenticated && !isPrerenderCapture();
  const [menuLocation, setMenuLocation] = useState<typeof location | null>(null);
  const isMenuOpen = menuLocation === location;
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const desktopNavRef = useRef<HTMLElement>(null);
  const mobileGamesRef = useRef<HTMLDetailsElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const homeLinkRef = useRef<HTMLAnchorElement>(null);
  const restoreMenuFocusRef = useRef(true);
  const skipMenuFocusRef = useRef(false);

  const guideItems = [
    { path: '/guides', name: 'Geography Essays', icon: BookOpen },
    { path: '/world-plates/atlas', name: 'World Plates Atlas', icon: Car },
    { path: '/how-it-works', name: t('header.howItWorks', 'How Questions Work'), icon: Cpu },
    { path: '/archive', name: t('header.archive', 'Archive'), icon: Archive },
    { path: '/patch-notes', name: t('header.patchNotes', 'Patch notes'), icon: Sparkles },
    ...(showAccount && user?.is_admin ? [{ path: '/admin', name: 'Admin Dashboard', icon: ShieldCheck }] : []),
  ];

  const mobileInfoItems = [
    { path: '/guides', name: 'Geography Essays', icon: BookOpen },
    { path: '/world-plates/atlas', name: 'World Plates Atlas', icon: Car },
    { path: '/how-it-works', name: t('header.howItWorks', 'How Questions Work'), icon: Cpu },
    ...(showAccount && user?.is_admin ? [{ path: '/admin', name: 'Admin Dashboard', icon: ShieldCheck }] : []),
  ];

  const helpItems = [
    { path: '/about', name: t('header.about', 'About'), icon: Info },
    { path: '/faq', name: t('header.faq', 'FAQ'), icon: HelpCircle },
    { path: '/contact', name: t('header.suggestions', 'Suggestions'), icon: Mail },
  ];

  const legalItems = [
    { path: '/privacy-policy', name: t('footer.privacyPolicy', 'Privacy Policy'), icon: ShieldCheck },
    { path: '/terms', name: t('footer.termsOfService', 'Terms of Service'), icon: FileText },
  ];

  const closeMenu = (restoreFocus = true) => {
    restoreMenuFocusRef.current = restoreFocus;
    setMenuLocation(null);
  };

  const handleLogout = async () => {
    closeMenu();
    await logout();
  };

  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const desktopMenu = target?.closest('details');
      desktopNavRef.current?.querySelectorAll('details[open]').forEach((details) => {
        if (details !== desktopMenu) details.removeAttribute('open');
      });
      if (mobileGamesRef.current && !mobileGamesRef.current.contains(target)) {
        mobileGamesRef.current.open = false;
      }
    };
    document.addEventListener('click', handleDocumentClick);
    return () => document.removeEventListener('click', handleDocumentClick);
  }, []);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1280px)');
    const handleDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) {
        restoreMenuFocusRef.current = false;
        setMenuLocation(null);
      } else {
        const nav = desktopNavRef.current;
        const hadFocus = nav?.contains(document.activeElement);
        nav?.querySelectorAll('details[open]').forEach((details) => details.removeAttribute('open'));
        if (hadFocus) menuButtonRef.current?.focus();
      }
    };
    desktop.addEventListener('change', handleDesktop);
    return () => desktop.removeEventListener('change', handleDesktop);
  }, []);

  useEffect(() => {
    if (!isMenuOpen) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const menuButton = menuButtonRef.current;
    const homeLink = homeLinkRef.current;
    if (window.matchMedia('(min-width: 1280px)').matches) {
      homeLink?.focus();
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    closeButtonRef.current?.focus();

    return () => {
      dialog.close();
      dialog.querySelectorAll('details[open]').forEach((details) => details.removeAttribute('open'));
      document.body.style.overflow = previousOverflow;
      const focusTarget = restoreMenuFocusRef.current ? menuButton : homeLink;
      if (!skipMenuFocusRef.current && focusTarget?.isConnected) focusTarget.focus();
      skipMenuFocusRef.current = false;
    };
  }, [isMenuOpen]);

  const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-10 w-full min-w-0 items-center gap-2.5 rounded-sm px-3 py-2 text-left text-sm leading-snug [overflow-wrap:anywhere] transition-colors ${
      isActive ? 'bg-app-accent/12 font-semibold text-app-accent' : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
    }`;

  const desktopDropdownSummary =
    'flex cursor-pointer list-none items-center gap-1 rounded-sm px-2.5 py-2 text-sm font-medium text-app-text-secondary transition-colors hover:bg-app-surface-muted hover:text-app-text [&::-webkit-details-marker]:hidden';

  return (
    <header className="sticky top-0 z-[1001] shrink-0 border-b border-app-border/15 bg-app-surface text-app-text">
      <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 md:h-14 xl:h-[4.25rem]">
        {/* Brand */}
        <Link ref={homeLinkRef} to="/" onClick={() => closeMenu()} className="flex min-h-11 shrink-0 items-center gap-2" aria-label="Countrydle">
          <CountrydleLogo size={28} />
          <span className="font-serif text-lg font-semibold tracking-tight text-app-text md:text-xl">
            Countrydle<span className="text-app-accent">.</span>
          </span>
        </Link>

        {/* Desktop navigation */}
        <nav ref={desktopNavRef} aria-label="Main navigation" className="hidden items-center gap-1.5 xl:flex">
          <div className="mr-1.5 flex items-stretch rounded-sm bg-app-accent text-white shadow-sm">
            <NavLink to="/game" className="flex items-center rounded-l-sm px-4 py-2 text-sm font-semibold transition-colors hover:bg-app-accent-hover">
              Play
            </NavLink>
            <details
              name="desktop-navigation"
              className="group relative"
              onKeyDown={(event) => {
                if (event.key === 'Escape' && event.currentTarget.open) {
                  event.preventDefault();
                  event.stopPropagation();
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector('summary')?.focus();
                }
              }}
            >
              <summary
                aria-label="Choose a game"
                className="flex h-full cursor-pointer list-none items-center rounded-r-sm border-l border-white/20 px-2.5 transition-colors hover:bg-app-accent-hover [&::-webkit-details-marker]:hidden"
              >
                <ChevronDown size={15} className="transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div
                className="absolute left-0 top-full z-50 mt-1.5 max-h-[calc(100dvh-6rem)] w-[25rem] overflow-y-auto rounded-sm border border-app-border/35 bg-app-surface-raised p-2.5 text-app-text shadow-xl"
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest('a')) event.currentTarget.closest('details')?.removeAttribute('open');
                }}
              >
                <p className="px-2 pb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-app-text-muted">
                  Quick Play
                </p>
                <div className="grid grid-cols-2 gap-0.5">
                  {primaryGames.map((game) => (
                    <NavLink
                      key={game.path}
                      to={game.path}
                      className={({ isActive }) =>
                        `block rounded-sm px-2.5 py-2 text-sm transition-colors ${
                          isActive ? 'bg-app-accent/12 font-semibold text-app-accent' : 'text-app-text hover:bg-app-surface-muted'
                        }`
                      }
                    >
                      {game.name}
                    </NavLink>
                  ))}
                  <NavLink
                    to="/atlas-link"
                    className={({ isActive }) =>
                      `block rounded-sm px-2.5 py-2 text-sm transition-colors ${
                        isActive ? 'bg-app-accent/12 font-semibold text-app-accent' : 'text-app-text hover:bg-app-surface-muted'
                      }`
                    }
                  >
                    Atlas Link
                  </NavLink>
                  <NavLink
                    to="/world-plates"
                    className={({ isActive }) =>
                      `block rounded-sm px-2.5 py-2 text-sm transition-colors ${
                        isActive ? 'bg-app-accent/12 font-semibold text-app-accent' : 'text-app-text hover:bg-app-surface-muted'
                      }`
                    }
                  >
                    World Plates
                  </NavLink>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-app-border/20 pt-2">
                  <NavLink
                    to="/friends"
                    className="inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1.5 text-sm font-medium text-app-text transition-colors hover:bg-app-surface-muted hover:text-app-accent"
                  >
                    <Users size={14} className="text-app-accent" aria-hidden="true" />
                    <span>Play with a friend</span>
                  </NavLink>
                  <Link
                    to="/explore"
                    className="inline-flex items-center gap-1 rounded-sm bg-app-accent/10 px-3 py-1.5 text-sm font-semibold text-app-accent transition-colors hover:bg-app-accent/15"
                  >
                    <span>Explore more</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </details>
          </div>

          <NavLink
            to="/explore"
            className={({ isActive }) =>
              `rounded-sm px-2.5 py-2 text-sm font-medium transition-colors ${
                isActive ? 'bg-app-accent/10 text-app-accent' : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
              }`
            }
          >
            All Modes
          </NavLink>

          <details
            name="desktop-navigation"
            className="group relative"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && event.currentTarget.open) {
                event.preventDefault();
                event.stopPropagation();
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }
            }}
          >
            <summary className={desktopDropdownSummary}>
              <span>Guides</span>
              <ChevronDown size={13} className="transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div
              className="absolute left-0 top-full z-50 mt-1.5 max-h-[calc(100dvh-6rem)] w-56 overflow-y-auto rounded-sm border border-app-border/35 bg-app-surface-raised p-1.5 shadow-xl"
              onClick={(event) => {
                if ((event.target as HTMLElement).closest('a, button')) event.currentTarget.closest('details')?.removeAttribute('open');
              }}
            >
              {guideItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm transition-colors ${
                        isActive ? 'bg-app-accent/12 font-semibold text-app-accent' : 'text-app-text hover:bg-app-surface-muted'
                      }`
                    }
                  >
                    <Icon size={14} className="shrink-0 text-app-text-muted" aria-hidden="true" />
                    <span>{item.name}</span>
                  </NavLink>
                );
              })}
            </div>
          </details>

          <NavLink
            to="/blog"
            className={({ isActive }) =>
              `rounded-sm px-2.5 py-2 text-sm font-medium transition-colors ${
                isActive ? 'bg-app-accent/10 text-app-accent' : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
              }`
            }
          >
            {t('header.blog', 'Blog')}
          </NavLink>

          <details
            name="desktop-navigation"
            className="group relative"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && event.currentTarget.open) {
                event.preventDefault();
                event.stopPropagation();
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }
            }}
          >
            <summary className={desktopDropdownSummary}>
              <span>Help</span>
              <ChevronDown size={13} className="transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div
              className="absolute right-0 top-full z-50 mt-1.5 max-h-[calc(100dvh-6rem)] w-56 overflow-y-auto rounded-sm border border-app-border/35 bg-app-surface-raised p-1.5 shadow-xl"
              onClick={(event) => {
                if ((event.target as HTMLElement).closest('a, button')) event.currentTarget.closest('details')?.removeAttribute('open');
              }}
            >
              {helpItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm transition-colors ${
                        isActive ? 'bg-app-accent/12 font-semibold text-app-accent' : 'text-app-text hover:bg-app-surface-muted'
                      }`
                    }
                  >
                    <Icon size={14} className="shrink-0 text-app-text-muted" aria-hidden="true" />
                    <span>{item.name}</span>
                  </NavLink>
                );
              })}
              <div className="mt-1 border-t border-app-border/20 pt-1">
                {legalItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-xs transition-colors ${
                          isActive ? 'bg-app-accent/12 font-semibold text-app-accent' : 'text-app-text-secondary hover:bg-app-surface-muted hover:text-app-text'
                        }`
                      }
                    >
                      <Icon size={13} className="shrink-0 text-app-text-muted" aria-hidden="true" />
                      <span>{item.name}</span>
                    </NavLink>
                  );
                })}
                <PrivacySettingsButton className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-left text-xs text-app-text-secondary transition-colors hover:bg-app-surface-muted hover:text-app-text" />
              </div>
            </div>
          </details>
        </nav>

        {/* Right Section: Clock & Auth Controls (Desktop) */}
        <div className="hidden shrink-0 items-center gap-2 xl:flex">
          <CountdownTimer />

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex h-8 w-8 items-center justify-center rounded-sm border border-app-border/25 text-app-text-secondary transition-colors hover:bg-app-surface-muted hover:text-app-text cursor-pointer"
          >
            {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
          </button>

          {showAccount ? (
            <div className="flex items-center gap-2 border-l border-app-border/15 pl-2">
              <button
                type="button"
                onClick={openInbox}
                aria-label={unreadCount > 0 ? `Messages (${unreadCount} unread)` : 'Messages'}
                title={unreadCount > 0 ? `Messages (${unreadCount} unread)` : 'Messages'}
                className="relative flex h-8 w-8 items-center justify-center rounded-sm border border-app-border/25 text-app-text-secondary transition-colors hover:bg-app-surface-muted hover:text-app-text cursor-pointer"
              >
                <Mail size={15} aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-app-accent px-1 font-mono text-[10px] font-bold leading-none text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
              <Link
                to={`/profile/${user?.username}`}
                className="max-w-28 truncate text-sm text-app-text-secondary transition-colors hover:text-app-accent"
                title={t('header.viewProfile', 'View Profile')}
              >
                {user?.username}
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                aria-label={t('header.logout', 'Logout')}
                className="p-1.5 text-app-text-muted transition-colors hover:text-app-text cursor-pointer"
                title={t('header.logout', 'Logout')}
              >
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 border-l border-app-border/15 pl-2">
              <Link
                to="/login"
                className="px-2 py-1.5 text-sm text-app-text-secondary transition-colors hover:text-app-text"
              >
                {t('header.login', 'Login')}
              </Link>
              <Link
                to="/register"
                className="rounded-sm border border-app-border/35 bg-app-surface-raised px-3 py-1.5 text-sm font-medium text-app-text transition-colors hover:border-app-accent hover:bg-app-surface-muted"
              >
                {t('header.signUp', 'Sign Up')}
              </Link>
            </div>
          )}
        </div>

        {/* Compact mobile header */}
        <div className="flex shrink-0 items-center gap-1 xl:hidden">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-app-text-secondary transition-colors hover:bg-app-surface-muted"
          >
            {theme === 'dark' ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
          </button>
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => {
              if (window.matchMedia('(min-width: 1280px)').matches) return;
              restoreMenuFocusRef.current = true;
              setMenuLocation(location);
            }}
            aria-expanded={isMenuOpen}
            aria-controls="mobile-navigation"
            aria-haspopup="dialog"
            aria-label="Navigation menu"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-app-text-secondary transition-colors hover:bg-app-surface-muted"
          >
            <Menu size={22} aria-hidden="true" />
          </button>
        </div>
      </div>

      {createPortal(
        <dialog
          ref={dialogRef}
          id="mobile-navigation"
          aria-labelledby="mobile-navigation-title"
          className="fixed bottom-0 left-auto right-0 top-0 m-0 h-[100dvh] max-h-none w-full max-w-sm flex-col border-0 border-l border-app-border/25 bg-app-surface p-0 text-app-text shadow-2xl open:flex backdrop:bg-black/40"
          onCancel={(event) => {
            event.preventDefault();
            closeMenu();
          }}
          onClose={() => {
            if (!dialogRef.current?.open) setMenuLocation(null);
          }}
          onClick={(event) => {
            if (event.target !== event.currentTarget) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
              closeMenu();
            }
          }}
        >
          {/* Drawer Header */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-app-border/15 px-4 pb-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))]">
            <div className="min-w-0">
              <h2 id="mobile-navigation-title" className="font-serif text-lg font-semibold leading-tight">
                Menu
              </h2>
              <div className="mt-0.5 text-[11px] text-app-text-muted">
                <CountdownTimer label="Next reset" />
              </div>
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={() => closeMenu()}
              aria-label="Close menu"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-app-border/25 text-app-text-secondary transition-colors hover:bg-app-surface-muted hover:text-app-text"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          {/* Drawer Body */}
          <nav
            aria-label="Mobile navigation"
            className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest('a')) closeMenu();
            }}
          >
            {/* Primary Play Section */}
            <section className="space-y-2.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-app-text-muted">
                Play
              </p>
              <NavLink
                to="/game"
                className="flex min-h-12 w-full items-center justify-between gap-2 rounded-sm bg-app-accent px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-app-accent-hover"
              >
                <span className="inline-flex items-center gap-2">
                  <Compass size={17} aria-hidden="true" />
                  <span>Play today’s country</span>
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </NavLink>

              <div className="grid grid-cols-2 gap-2">
                {MOBILE_QUICK_GAMES.map(({ path, label, icon: Icon }) => (
                  <NavLink
                    key={path}
                    to={path}
                    className={({ isActive }) =>
                      `flex min-h-11 items-center gap-2 rounded-sm border px-3 py-2 text-xs font-semibold transition-colors ${
                        isActive
                          ? 'border-app-accent/60 bg-app-accent/12 text-app-accent'
                          : 'border-app-border/30 bg-app-surface-raised text-app-text hover:border-app-accent/50 hover:bg-app-surface-muted'
                      }`
                    }
                  >
                    <Icon size={14} className="shrink-0 text-app-accent" aria-hidden="true" />
                    <span className="truncate">{label}</span>
                  </NavLink>
                ))}
              </div>

              <details
                ref={mobileGamesRef}
                className="group rounded-sm border border-app-border/25 bg-app-surface-raised"
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && event.currentTarget.open) {
                    event.preventDefault();
                    event.stopPropagation();
                    event.currentTarget.open = false;
                    event.currentTarget.querySelector('summary')?.focus();
                  }
                }}
              >
                <summary
                  aria-label="Choose a game"
                  className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-medium text-app-text [&::-webkit-details-marker]:hidden"
                >
                  <span>More daily games</span>
                  <ChevronDown size={16} className="shrink-0 text-app-text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="space-y-0.5 border-t border-app-border/15 p-1.5">
                  {primaryGames.map((game) => (
                    <NavLink key={game.path} to={game.path} className={mobileLinkClass}>
                      {game.name}
                    </NavLink>
                  ))}
                  <NavLink to="/atlas-link" className={mobileLinkClass}>
                    Atlas Link
                  </NavLink>
                  <Link
                    to="/explore"
                    onClick={() => {
                      skipMenuFocusRef.current = true;
                      dialogRef.current?.close();
                    }}
                    className="mt-1 flex min-h-10 items-center justify-between rounded-sm border-t border-app-border/15 px-3 py-2 text-sm font-semibold text-app-accent hover:bg-app-surface-muted"
                  >
                    <span>Explore more modes</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </details>
            </section>

            {/* Browse Section */}
            <section className="space-y-1.5 border-t border-app-border/15 pt-4">
              <p className="px-1 font-mono text-[10px] uppercase tracking-[0.16em] text-app-text-muted">
                Browse
              </p>
              <NavLink to="/explore" className={mobileLinkClass}>
                <Grid size={15} className="shrink-0 text-app-text-muted" aria-hidden="true" />
                <span>All Modes</span>
              </NavLink>
              <NavLink to="/blog" className={mobileLinkClass}>
                <Newspaper size={15} className="shrink-0 text-app-text-muted" aria-hidden="true" />
                <span>{t('header.blog', 'Blog')}</span>
              </NavLink>
              <NavLink to="/archive" className={mobileLinkClass}>
                <Archive size={15} className="shrink-0 text-app-text-muted" aria-hidden="true" />
                <span>{t('header.archive', 'Archive')}</span>
              </NavLink>
              <NavLink to="/patch-notes" className={mobileLinkClass}>
                <Sparkles size={15} className="shrink-0 text-app-text-muted" aria-hidden="true" />
                <span>{t('header.patchNotes', 'Patch notes')}</span>
              </NavLink>
            </section>

            {/* Collapsible Guides & Help */}
            <div className="divide-y divide-app-border/15 border-y border-app-border/15">
              <details className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
                  <span>Guides &amp; tools</span>
                  <ChevronDown size={16} className="shrink-0 text-app-text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="space-y-0.5 pb-2.5">
                  {mobileInfoItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink key={item.path} to={item.path} className={mobileLinkClass}>
                        <Icon size={15} className="shrink-0 text-app-text-muted" aria-hidden="true" />
                        <span>{item.name}</span>
                      </NavLink>
                    );
                  })}
                </div>
              </details>
              <details className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
                  <span>Help &amp; legal</span>
                  <ChevronDown size={16} className="shrink-0 text-app-text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="space-y-0.5 pb-2.5">
                  {[...helpItems, ...legalItems].map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink key={item.path} to={item.path} className={mobileLinkClass}>
                        <Icon size={15} className="shrink-0 text-app-text-muted" aria-hidden="true" />
                        <span>{item.name}</span>
                      </NavLink>
                    );
                  })}
                  <div
                    onClickCapture={() => {
                      dialogRef.current?.close();
                      closeMenu();
                    }}
                  >
                    <PrivacySettingsButton className="flex min-h-10 w-full items-center gap-2.5 rounded-sm px-3 py-2 text-left text-sm leading-snug text-app-text-secondary transition-colors hover:bg-app-surface-muted [overflow-wrap:anywhere]" />
                  </div>
                </div>
              </details>
            </div>
          </nav>

          {/* Pinned Account Footer */}
          <div className="shrink-0 border-t border-app-border/15 bg-app-surface-raised px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
            {showAccount ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Link
                    to={`/profile/${user?.username}`}
                    onClick={() => closeMenu()}
                    className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-sm border border-app-border/25 bg-app-surface px-3 text-sm font-medium text-app-accent transition-colors hover:border-app-accent"
                  >
                    <span className="truncate">{user?.username}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      closeMenu(false);
                      openInbox();
                    }}
                    aria-label={unreadCount > 0 ? `Messages (${unreadCount} unread)` : 'Messages'}
                    className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-app-border/25 bg-app-surface text-app-text-secondary hover:bg-app-surface-muted"
                  >
                    <Mail size={16} aria-hidden="true" />
                    {unreadCount > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-app-accent px-1 font-mono text-[10px] font-bold leading-none text-white">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    aria-label={t('header.logout', 'Logout')}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-app-border/25 bg-app-surface text-app-text-secondary hover:bg-app-surface-muted"
                  >
                    <LogOut size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link
                  to="/login"
                  onClick={() => closeMenu()}
                  className="flex min-h-11 items-center justify-center rounded-sm border border-app-border/35 bg-app-surface px-3 text-sm font-semibold text-app-text transition-colors hover:bg-app-surface-muted"
                >
                  {t('header.login', 'Login')}
                </Link>
                <Link
                  to="/register"
                  onClick={() => closeMenu()}
                  className="flex min-h-11 items-center justify-center rounded-sm bg-app-accent px-3 text-sm font-semibold text-white transition-colors hover:bg-app-accent-hover"
                >
                  {t('header.signUp', 'Sign Up')}
                </Link>
              </div>
            )}
          </div>
        </dialog>,
        document.body,
      )}
    </header>
  );
}
