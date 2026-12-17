import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

export interface NotificationPreferences {
  inAppEnabled: boolean;
  bookingConfirmed: boolean;
  paymentSuccess: boolean;
  paymentFailed: boolean;
  tripStartingSoon: boolean;
  travellerUpdates: boolean;
  teamUpdates: boolean;
}

export type ThemeMode = 'dark' | 'light' | 'system';
export type DateFormatOption = 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
export type TimeFormatOption = '12h' | '24h';

export interface UserPreferences {
  theme: ThemeMode;
  accentColor: string;
  country: string;
  timezone: string;
  currency: string;
  dateFormat: DateFormatOption;
  timeFormat: TimeFormatOption;
  notifications: NotificationPreferences;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  theme: 'dark',
  accentColor: '#ff4500',
  country: 'India',
  timezone: 'Asia/Kolkata',
  currency: 'INR',
  dateFormat: 'DD/MM/YYYY',
  timeFormat: '12h',
  notifications: {
    inAppEnabled: true,
    bookingConfirmed: true,
    paymentSuccess: true,
    paymentFailed: true,
    tripStartingSoon: true,
    travellerUpdates: true,
    teamUpdates: true
  }
};

const CURRENCY_META: Record<string, { symbol: string; locale: string }> = {
  INR: { symbol: '₹', locale: 'en-IN' },
  USD: { symbol: '$', locale: 'en-US' },
  EUR: { symbol: '€', locale: 'de-DE' },
  GBP: { symbol: '£', locale: 'en-GB' },
  AED: { symbol: 'AED ', locale: 'en-AE' },
  SGD: { symbol: 'S$', locale: 'en-SG' }
};

@Injectable({
  providedIn: 'root'
})
export class PreferencesService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);

  private readonly STORAGE_KEY = 'v4journey_user_preferences';
  private readonly settingsUrl = `${environment.apiUrl}/settings`;
  private mediaQuery = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: light)')
    : null;

  preferences = signal<UserPreferences>(this.loadFromStorage());

  constructor() {
    this.applyTheme(this.preferences());
    if (this.mediaQuery) {
      this.mediaQuery.addEventListener('change', () => {
        if (this.preferences().theme === 'system') {
          this.applyTheme(this.preferences());
        }
      });
    }
  }

  private getStorageKey(): string {
    return `${this.STORAGE_KEY}_${this.auth.getTenantId()}`;
  }

  private getHeaders(): HttpHeaders {
    let headers = new HttpHeaders();
    const token = this.auth.getToken();
    if (token) headers = headers.set('Authorization', `Bearer ${token}`);
    const tenantId = this.auth.getTenantId();
    if (tenantId) headers = headers.set('X-Tenant-Id', tenantId);
    return headers;
  }

  private loadFromStorage(): UserPreferences {
    try {
      const raw = localStorage.getItem(this.getStorageKey());
      if (!raw) return structuredClone(DEFAULT_USER_PREFERENCES);
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_USER_PREFERENCES,
        ...parsed,
        notifications: {
          ...DEFAULT_USER_PREFERENCES.notifications,
          ...(parsed.notifications || {})
        }
      };
    } catch {
      return structuredClone(DEFAULT_USER_PREFERENCES);
    }
  }

  private saveToStorage(prefs: UserPreferences) {
    localStorage.setItem(this.getStorageKey(), JSON.stringify(prefs));
  }

  loadFromServer(): void {
    const cached = this.loadFromStorage();
    this.preferences.set(cached);
    this.applyTheme(cached);
    if (!this.auth.isAuthenticated()) return;
    this.http.get<UserPreferences>(`${this.settingsUrl}/preferences`, { headers: this.getHeaders() }).subscribe({
      next: prefs => {
        const merged: UserPreferences = {
          ...DEFAULT_USER_PREFERENCES,
          ...prefs,
          notifications: {
            ...DEFAULT_USER_PREFERENCES.notifications,
            ...(prefs.notifications || {})
          }
        };
        this.preferences.set(merged);
        this.saveToStorage(merged);
        this.applyTheme(merged);
      },
      error: () => {
        // Fallback to locally stored preferences cleanly
      }
    });
  }

  savePreferences(next: UserPreferences): Observable<UserPreferences> {
    this.preferences.set(next);
    this.saveToStorage(next);
    this.applyTheme(next);
    return this.http.put<UserPreferences>(`${this.settingsUrl}/preferences`, next, { headers: this.getHeaders() }).pipe(
      tap(saved => {
        this.preferences.set(saved);
        this.saveToStorage(saved);
        this.applyTheme(saved);
      })
    );
  }

  applyTheme(prefs: UserPreferences) {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    let resolved: 'dark' | 'light' = 'dark';
    if (prefs.theme === 'light') resolved = 'light';
    else if (prefs.theme === 'system') {
      resolved = this.mediaQuery?.matches ? 'light' : 'dark';
    }
    root.setAttribute('data-theme', resolved);

    const accent = this.auth.currentTenant()?.primaryColor || prefs.accentColor || '#ff4500';
    this.applyBrandColor(accent);
  }

  applyBrandColor(hex?: string | null) {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const accent = (hex || '#ff4500').trim() || '#ff4500';
    const rgb = this.hexToRgb(accent);
    root.style.setProperty('--primary', accent);
    root.style.setProperty('--brand-color', accent);
    if (rgb) {
      const darker = `rgb(${Math.max(0, Math.round(rgb.r * 0.84))}, ${Math.max(0, Math.round(rgb.g * 0.84))}, ${Math.max(0, Math.round(rgb.b * 0.84))})`;
      root.style.setProperty('--primary-hover', darker);
      root.style.setProperty('--primary-light', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.14)`);
      root.style.setProperty('--primary-glow', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.32)`);
    } else {
      root.style.setProperty('--primary-hover', accent);
    }
  }

  private hexToRgb(hex: string): { r: number; g: number; b: number } | null {
    const clean = hex.replace('#', '').trim();
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16)
    };
  }

  getCurrencySymbol(): string {
    const code = this.preferences().currency || 'INR';
    return CURRENCY_META[code]?.symbol || '₹';
  }

  formatCurrency(amount: number | null | undefined): string {
    const val = Number(amount || 0);
    const code = this.preferences().currency || 'INR';
    const meta = CURRENCY_META[code] || CURRENCY_META['INR'];
    return `${meta.symbol}${val.toLocaleString(meta.locale, { maximumFractionDigits: 0 })}`;
  }

  formatDate(input: string | Date | null | undefined): string {
    if (!input) return '-';
    const d = typeof input === 'string' ? new Date(input) : input;
    if (isNaN(d.getTime())) return '-';

    const prefs = this.preferences();
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: prefs.timezone || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(d);

    const day = parts.find(p => p.type === 'day')?.value || '01';
    const month = parts.find(p => p.type === 'month')?.value || '01';
    const year = parts.find(p => p.type === 'year')?.value || '2026';

    if (prefs.dateFormat === 'MM/DD/YYYY') return `${month}/${day}/${year}`;
    if (prefs.dateFormat === 'YYYY-MM-DD') return `${year}-${month}-${day}`;
    return `${day}/${month}/${year}`;
  }

  formatTime(input: string | Date | null | undefined): string {
    if (!input) return '-';
    const d = typeof input === 'string' ? new Date(input) : input;
    if (isNaN(d.getTime())) return '-';
    const prefs = this.preferences();
    return new Intl.DateTimeFormat('en-US', {
      timeZone: prefs.timezone || 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: prefs.timeFormat !== '24h'
    }).format(d);
  }

  shouldShowNotification(category: keyof NotificationPreferences): boolean {
    const n = this.preferences().notifications;
    if (!n.inAppEnabled) return false;
    return n[category] !== false;
  }
}
