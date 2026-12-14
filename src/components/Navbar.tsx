import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Search, Heart, Bell, User, LogOut, ChevronDown } from 'lucide-react';
import { useAuth, type AuthUser } from '../contexts/AuthContext';
import { looksLikeShoppingUrl, normalizeShoppingUrl } from '../lib/api';
import { openCommandPalette } from '../lib/commandPalette';
import Logo from './Logo';

function UserAvatar({ user, light }: { user: AuthUser; light?: boolean }) {
  if (user.avatar) {
    return (
      <img
        src={user.avatar}
        alt={user.name || user.email}
        referrerPolicy="no-referrer"
        className="h-6 w-6 rounded-full object-cover border border-slate-200"
      />
    );
  }
  return (
    <div
      className={
        light
          ? 'bg-emerald-50 border border-emerald-200 p-1.5 rounded-full'
          : 'bg-primary/20 border border-primary/30 p-1.5 rounded-full'
      }
    >
      <User className={light ? 'w-4 h-4 text-emerald-700' : 'w-4 h-4 text-primary'} />
    </div>
  );
}

function UserMenu({
  user,
  onLogout,
  light = false,
}: {
  user: AuthUser;
  onLogout: () => Promise<void>;
  light?: boolean;
}) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleLogout = async () => {
    setDropdownOpen(false);
    await onLogout();
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setDropdownOpen((v) => !v)}
        className={
          light
            ? 'flex items-center gap-2 rounded-full border border-slate-200 bg-white py-1.5 pl-1.5 pr-3 text-slate-800 shadow-sm transition-colors hover:border-slate-300'
            : 'flex items-center gap-2 p-1.5 pr-3 text-text-secondary hover:text-text-primary hover:bg-background rounded-full transition-colors border border-transparent hover:border-border'
        }
      >
        <UserAvatar user={user} light={light} />
        <span className="text-sm font-medium hidden sm:block max-w-[110px] truncate">
          {user.name || user.email.split('@')[0]}
        </span>
        <ChevronDown
          className={`w-3 h-3 hidden sm:block transition-transform duration-200 ${dropdownOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {dropdownOpen && (
        <div
          className={
            light
              ? 'absolute right-0 top-full mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden z-50 animate-in fade-in slide-in-from-top-2 duration-150'
              : 'absolute right-0 top-full mt-2 w-56 bg-surface border border-border rounded-xl shadow-xl overflow-hidden z-50 animate-in fade-in slide-in-from-top-2 duration-150'
          }
        >
          <div className={light ? 'px-4 py-3 border-b border-slate-100' : 'px-4 py-3 border-b border-border'}>
            <p className={light ? 'text-sm font-semibold text-slate-900 truncate' : 'text-sm font-semibold text-text-primary truncate'}>
              {user.name || 'Compario User'}
            </p>
            <p className={light ? 'text-xs text-slate-500 truncate mt-0.5' : 'text-xs text-text-secondary truncate mt-0.5'}>
              {user.email}
            </p>
          </div>
          <div className="py-1">
            <Link
              to="/dashboard"
              onClick={() => setDropdownOpen(false)}
              className={
                light
                  ? 'flex items-center gap-3 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors'
                  : 'flex items-center gap-3 px-4 py-2.5 text-sm text-text-secondary hover:text-text-primary hover:bg-background transition-colors'
              }
            >
              <Bell className="w-4 h-4" />
              Dashboard
            </Link>
            <Link
              to="/alerts"
              onClick={() => setDropdownOpen(false)}
              className={
                light
                  ? 'flex items-center gap-3 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors'
                  : 'flex items-center gap-3 px-4 py-2.5 text-sm text-text-secondary hover:text-text-primary hover:bg-background transition-colors'
              }
            >
              <Bell className="w-4 h-4 text-emerald-700" />
              Alerts &amp; Channels
            </Link>
            <Link
              to="/wishlist"
              onClick={() => setDropdownOpen(false)}
              className={
                light
                  ? 'flex items-center gap-3 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors'
                  : 'flex items-center gap-3 px-4 py-2.5 text-sm text-text-secondary hover:text-text-primary hover:bg-background transition-colors'
              }
            >
              <Heart className="w-4 h-4" />
              Wishlist
            </Link>
          </div>
          <div className={light ? 'border-t border-slate-100 py-1' : 'border-t border-border py-1'}>
            <button
              onClick={handleLogout}
              className={
                light
                  ? 'w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors'
                  : 'w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-400 hover:text-red-300 hover:bg-red-500/5 transition-colors'
              }
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Navbar() {
  const [searchTerm, setSearchTerm] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading, logout } = useAuth();
  const isHome = location.pathname === '/';
  const searchShortcut =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform)
      ? '⌘K'
      : 'Ctrl K';

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = searchTerm.trim();
    if (!raw) {
      navigate('/search');
      return;
    }
    if (looksLikeShoppingUrl(raw)) {
      navigate(`/search?trackUrl=${encodeURIComponent(normalizeShoppingUrl(raw))}`);
      return;
    }
    navigate(`/search?q=${encodeURIComponent(raw)}`);
  };

  if (isHome) {
    return (
      <nav className="w-full bg-[#f7fbfa]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8">
          <div className="flex h-20 items-center justify-between gap-5">
            <Logo />

            <div className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
              <a href="#features" className="hover:text-slate-950 transition-colors">Features</a>
              <a href="#categories" className="hover:text-slate-950 transition-colors">Categories</a>
              <Link to="/compare" className="hover:text-slate-950 transition-colors">Compare</Link>
              <Link to="/drops" className="hover:text-slate-950 transition-colors">Price Drops</Link>
              <Link to="/search" className="hover:text-slate-950 transition-colors">Browse</Link>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {user ? (
                <UserMenu user={user} onLogout={logout} light />
              ) : !loading ? (
                <button
                  onClick={() => navigate('/login')}
                  className="hidden rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-white sm:block"
                >
                  Log in
                </button>
              ) : null}
              <Link to="/search" className="rounded-full bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800 sm:px-5">
                Get Started
              </Link>
            </div>
          </div>
        </div>
      </nav>
    );
  }

  return (
    <nav className="sticky top-0 z-50 w-full bg-surface border-b border-border shadow-sm">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 sm:h-20">
          {/* Logo */}
          <Logo />

          {/* Search Bar */}
          <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-xl mx-8 relative group">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-5 w-5 text-text-secondary group-focus-within:text-primary transition-colors" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Paste product URL or search live products..."
              className="block w-full pl-10 pr-28 py-2.5 bg-background border border-transparent rounded-xl text-sm placeholder-text-secondary focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary outline-none transition-all duration-200"
            />
            <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openCommandPalette()}
                title="Open Quick Search Palette (Ctrl+K / Cmd+K)"
                className="hidden sm:inline-flex items-center text-[10px] font-semibold text-slate-500 hover:text-emerald-700 bg-white border border-border rounded px-1.5 py-0.5 shadow-sm transition-colors cursor-pointer"
              >
                {searchShortcut}
              </button>
              <button
                type="submit"
                className="hidden sm:flex items-center gap-1 text-[10px] font-semibold text-text-secondary hover:text-primary bg-surface border border-border rounded px-1.5 py-0.5 shadow-sm transition-colors cursor-pointer"
              >
                <span>Search</span>
              </button>
            </div>
          </form>

          {/* Navigation Links */}
          <div className="hidden lg:flex items-center gap-6">
            <Link to="/categories" className="text-sm font-medium text-text-secondary hover:text-text-primary transition-colors">Categories</Link>
            <Link to="/compare" className="text-sm font-medium text-text-secondary hover:text-text-primary transition-colors">Compare</Link>
            <Link to="/drops" className="text-sm font-medium text-text-secondary hover:text-text-primary transition-colors">Price Drops</Link>
          </div>

          {/* Action Icons */}
          <div className="flex items-center gap-2 sm:gap-4 ml-4 lg:ml-8">
            <Link to="/wishlist" className="p-2 text-text-secondary hover:text-primary hover:bg-primary/5 rounded-full transition-colors hidden sm:block" title="Wishlist">
              <Heart className="w-5 h-5" />
            </Link>
            <Link
              to="/alerts"
              className={`p-2 rounded-full transition-colors ${
                location.pathname === '/alerts'
                  ? 'text-emerald-700 bg-emerald-50'
                  : 'text-text-secondary hover:text-emerald-700 hover:bg-emerald-50'
              }`}
              title="Alerts & Notifications"
            >
              <Bell className="w-5 h-5" />
            </Link>
            <div className="h-6 w-px bg-border hidden sm:block mx-1" />

            {/* Auth area */}
            {loading ? (
              <div className="w-8 h-8 rounded-full bg-border animate-pulse" />
            ) : user ? (
              <UserMenu user={user} onLogout={logout} />
            ) : (
              /* Not logged in — navigate to login page */
              <button
                id="navbar-signin-btn"
                onClick={() => navigate('/login')}
                className="flex items-center gap-2 p-1.5 pr-4 text-text-secondary hover:text-text-primary hover:bg-background rounded-full transition-colors border border-transparent hover:border-border"
              >
                <div className="bg-background border border-border p-1.5 rounded-full">
                  <User className="w-4 h-4 text-text-secondary" />
                </div>
                <span className="text-sm font-medium hidden sm:block">Sign in</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}
