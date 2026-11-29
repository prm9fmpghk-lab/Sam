import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { SupervisorUser, ViewRoute } from '../types';
import { PARTNER_LOGOS, toArabicDigits } from '../data/constants';
import { ResilientImage } from './ResilientImage';

interface HeaderProps {
  currentRoute: ViewRoute;
  onNavigate: (route: ViewRoute) => void;
  isAdminLoggedIn: boolean;
  currentSupervisor: SupervisorUser | null;
  onLogoutAdmin: () => void;
  memorizedCount: number;
  totalHadithsCount: number;
  themeMode: 'light' | 'dark';
  onToggleTheme: () => void;
}

const PARTNER_BADGES = [
  { key: 'rusookh', src: PARTNER_LOGOS.rusookh, alt: 'مجموعة الرسوخ', fallback: 'الرسوخ' },
  { key: 'ithra', src: PARTNER_LOGOS.ithra, alt: 'إثراء المعرفة', fallback: 'إثراء' },
  { key: 'taseel', src: PARTNER_LOGOS.taseel, alt: 'مركز تأصيل', fallback: 'تأصيل' },
] as const;

export function Header({
  currentRoute,
  onNavigate,
  isAdminLoggedIn,
  currentSupervisor,
  onLogoutAdmin,
  memorizedCount,
  totalHadithsCount,
  themeMode,
  onToggleTheme,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const navItems: Array<{ route: ViewRoute; label: string; icon?: string }> = [
    { route: 'portal-role-selection', label: 'بوابة الدخول' },
    { route: 'curriculum-overview', label: 'المنهج' },
    { route: 'institutional-partners', label: 'الجهات الراعية' },
    { route: 'system-verification', label: 'الشهادات' },
    ...(isAdminLoggedIn
      ? [{ route: 'admin-dashboard' as ViewRoute, label: 'لوحة الإشراف', icon: 'admin_panel_settings' }]
      : []),
  ];

  const handleNavClick = (route: ViewRoute) => {
    onNavigate(route);
    setMobileMenuOpen(false);
  };

  return (
    <header
      className={`fixed top-0 inset-x-0 w-full z-50 no-print transition-all duration-200 border-b ${
        isScrolled
          ? 'bg-surface/95 backdrop-blur-xl border-outline-variant/30 shadow-[0_4px_20px_rgba(0,0,0,0.06)]'
          : 'bg-surface/90 backdrop-blur-lg border-outline-variant/15'
      }`}
    >
      <div className="h-16 max-w-7xl mx-auto px-margin flex items-center justify-between gap-3">
        {/* Zone 1: Brand + Cleanly Organized Partner Logos */}
        <div className="flex items-center gap-3 shrink-0 min-w-0">
          <button
            type="button"
            onClick={() => handleNavClick('portal-role-selection')}
            className="flex items-center gap-2.5 text-right cursor-pointer group shrink-0"
          >
            <div className="w-9 h-9 rounded-full bg-primary-container flex items-center justify-center text-primary-fixed shadow-[0_2px_8px_rgba(11,80,60,0.18)] group-hover:scale-105 transition-transform shrink-0">
              <span className="material-symbols-outlined text-[19px]">menu_book</span>
            </div>
            <span className="font-headline-sm text-[15px] sm:text-base text-primary leading-none font-bold whitespace-nowrap">
              منصة أحاديث العقيدة
            </span>
          </button>

          {/* Uniform, neatly aligned Partner Logos (visible on xl+ with ample room; shown in animated drawer below xl) */}
          <div
            className="hidden xl:flex items-center gap-1.5 border-r border-outline-variant/35 pr-3 shrink-0"
            aria-label="الجهات الراعية"
          >
            {PARTNER_BADGES.map((partner) => (
              <div
                key={partner.key}
                title={partner.alt}
                className="h-8 w-10 rounded-md bg-surface-container-lowest dark:bg-[#f5f1e8] border border-outline-variant/25 flex items-center justify-center p-1 shrink-0 transition-transform duration-200 hover:-translate-y-0.5"
              >
                <ResilientImage
                  alt={partner.alt}
                  className="max-h-full max-w-full object-contain"
                  src={partner.src}
                  fallbackText={partner.fallback}
                />
              </div>
            ))}
          </div>
        </div>

        {/* Zone 2: Smooth Animated Navigation Bar */}
        <nav
          className="hidden lg:flex flex-1 min-w-0 justify-center px-2"
          aria-label="التنقل الرئيسي"
        >
          <div className="relative flex items-center gap-1 bg-surface-container-low/90 p-1 rounded-xl border border-outline-variant/20 max-w-full overflow-x-auto no-scrollbar">
            {navItems.map((item) => {
              const isActive = currentRoute === item.route;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => handleNavClick(item.route)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors flex items-center gap-1.5 z-10 ${
                    isActive
                      ? 'text-on-primary font-bold'
                      : 'text-on-surface-variant hover:text-primary'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="header-active-nav"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-lg bg-primary-container shadow-xs -z-10"
                    />
                  )}
                  {item.icon && (
                    <span className="material-symbols-outlined text-[15px]">{item.icon}</span>
                  )}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Zone 3: Compact Controls (Theme, User Profile, Logout, Mobile Menu) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-pressed={themeMode === 'dark'}
            title={themeMode === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
            aria-label={themeMode === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
            className="w-9 h-9 rounded-lg bg-surface-container-low hover:bg-surface-container-high border border-outline-variant/25 text-secondary flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[19px]">
              {themeMode === 'dark' ? 'light_mode' : 'dark_mode'}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              isAdminLoggedIn
                ? handleNavClick('admin-dashboard')
                : handleNavClick('curriculum-overview')
            }
            className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-surface-container-low transition-colors cursor-pointer shrink-0"
          >
            <div className="hidden sm:flex flex-col text-left max-w-[120px]">
              <span className="text-xs text-on-surface font-semibold truncate">
                {isAdminLoggedIn
                  ? currentSupervisor?.fullName || 'المشرف العلمي'
                  : 'بوابة الطالب'}
              </span>
              <span className="text-[11px] text-on-surface-variant truncate tabular-nums">
                {isAdminLoggedIn
                  ? currentSupervisor?.role === 'super_admin'
                    ? 'المشرف العام'
                    : 'مشرف معتمد'
                  : memorizedCount > 0
                  ? `${toArabicDigits(memorizedCount)} / ${toArabicDigits(totalHadithsCount)}`
                  : 'دخول مباشر'}
              </span>
            </div>
            <ResilientImage
              alt="الملف الشخصي"
              className="w-8 h-8 rounded-full object-cover border border-outline-variant/25 shrink-0"
              src={PARTNER_LOGOS.avatar}
              fallbackIcon="person"
            />
          </button>

          {isAdminLoggedIn && (
            <button
              type="button"
              onClick={onLogoutAdmin}
              title="تسجيل الخروج من الإشراف"
              aria-label="تسجيل الخروج من الإشراف"
              className="hidden sm:flex items-center justify-center w-9 h-9 rounded-lg bg-surface-container-low hover:bg-error-container text-on-surface-variant hover:text-on-error-container border border-outline-variant/20 transition-colors cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">logout</span>
            </button>
          )}

          {/* Animated Drawer Trigger (below lg) */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="lg:hidden w-9 h-9 rounded-lg bg-surface-container-low border border-outline-variant/25 flex items-center justify-center text-primary hover:bg-surface-container-high transition-colors cursor-pointer shrink-0"
            aria-label="قائمة التنقل"
            aria-expanded={mobileMenuOpen}
          >
            <span className="material-symbols-outlined text-xl">
              {mobileMenuOpen ? 'close' : 'menu'}
            </span>
          </button>
        </div>
      </div>

      {/* Animated Slide-Down Navigation & Organized Partner Logos Drawer (below lg) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="lg:hidden bg-surface-container-lowest border-t border-outline-variant/25 shadow-lg px-margin py-space-md space-y-3"
          >
            <div className="space-y-1.5">
              {navItems.map((item) => {
                const isActive = currentRoute === item.route;
                return (
                  <button
                    key={item.route}
                    type="button"
                    onClick={() => handleNavClick(item.route)}
                    className={`w-full text-right px-space-md py-2.5 rounded-xl font-label-md text-sm transition-colors flex items-center justify-between cursor-pointer ${
                      isActive
                        ? 'bg-primary-container text-on-primary font-bold'
                        : 'text-on-surface-variant hover:bg-surface-container-low'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      {item.icon && (
                        <span className="material-symbols-outlined text-base">{item.icon}</span>
                      )}
                      <span>{item.label}</span>
                    </span>
                    {isActive && <span className="material-symbols-outlined text-base">check</span>}
                  </button>
                );
              })}
            </div>

            {/* Organized Partner Logos Row inside Drawer */}
            <div className="pt-2.5 border-t border-outline-variant/20 space-y-2">
              <span className="text-[11px] font-semibold text-secondary block">
                الجهات الراعية والشريكة
              </span>
              <div className="grid grid-cols-3 gap-2">
                {PARTNER_BADGES.map((partner) => (
                  <div
                    key={partner.key}
                    className="flex flex-col items-center justify-center gap-1.5 py-2 px-2 rounded-xl bg-surface-container-low/80 border border-outline-variant/20"
                  >
                    <div className="h-9 w-12 rounded-md bg-surface-container-lowest dark:bg-[#f5f1e8] flex items-center justify-center p-1 border border-outline-variant/15">
                      <ResilientImage
                        alt={partner.alt}
                        className="max-h-full max-w-full object-contain"
                        src={partner.src}
                        fallbackText={partner.fallback}
                      />
                    </div>
                    <span className="text-[11px] font-semibold text-on-surface-variant text-center truncate w-full">
                      {partner.alt}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Drawer Bottom Controls */}
            <div className="pt-2 border-t border-outline-variant/20 flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleTheme}
                aria-pressed={themeMode === 'dark'}
                className="flex-1 text-right px-space-md py-2.5 rounded-xl font-label-md text-xs font-semibold text-primary bg-surface-container-low hover:bg-surface-container-high transition-colors flex items-center justify-between cursor-pointer"
              >
                <span>{themeMode === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}</span>
                <span className="material-symbols-outlined text-base text-secondary">
                  {themeMode === 'dark' ? 'light_mode' : 'dark_mode'}
                </span>
              </button>

              {isAdminLoggedIn && (
                <button
                  type="button"
                  onClick={() => {
                    onLogoutAdmin();
                    setMobileMenuOpen(false);
                  }}
                  className="px-space-md py-2.5 rounded-xl font-label-md text-xs font-semibold text-error bg-error-container/30 hover:bg-error-container/50 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span className="material-symbols-outlined text-base">logout</span>
                  <span>خروج</span>
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
