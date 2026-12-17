import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { User, Tenant, LoginResponse } from '../models/models';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  private readonly TOKEN_KEY = 'v4journey_token';
  private readonly USER_KEY = 'v4journey_user';
  private readonly TENANT_KEY = 'v4journey_tenant';
  private readonly IMPERSONATE_RESTORE_KEY = 'v4journey_superadmin_restore';

  currentUser = signal<User | null>(this.getStoredUser());
  currentTenant = signal<Tenant | null>(this.getStoredTenant());
  isImpersonating = signal<boolean>(!!localStorage.getItem('v4journey_superadmin_restore'));

  private readonly authUrl = `${environment.apiUrl}/auth`;

  constructor() {
    // Check if session exists in storage
    const storedUser = this.getStoredUser();
    const storedTenant = this.getStoredTenant();
    if (storedUser && storedTenant) {
      this.currentUser.set(storedUser);
      this.currentTenant.set(storedTenant);
    }
  }

  isAuthenticated(): boolean {
    const token = this.getToken();
    if (!token) {
      return false;
    }

    try {
      const payloadSegment = token.split('.')[1];
      if (!payloadSegment) {
        return false;
      }

      const base64 = payloadSegment.replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(atob(base64));
      const expiresAtSeconds = Number(payload.exp);

      if (!Number.isFinite(expiresAtSeconds)) {
        return false;
      }

      return expiresAtSeconds * 1000 > Date.now();
    } catch {
      return false;
    }
  }

  login(credentials: { email: string; password: string }): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.authUrl}/login`, credentials).pipe(
      tap(res => {
        this.setSession(res.token, res.user, res.tenant);
      })
    );
  }

  setSession(token: string, user: User, tenant: Tenant) {
    localStorage.setItem(this.TOKEN_KEY, token);
    localStorage.setItem(this.USER_KEY, JSON.stringify(user));
    localStorage.setItem(this.TENANT_KEY, JSON.stringify(tenant));
    this.currentUser.set(user);
    this.currentTenant.set(tenant);
  }

  getToken(): string | null {
    return localStorage.getItem(this.TOKEN_KEY);
  }

  getTenantId(): string {
    return this.currentTenant()?.id || '11111111-1111-1111-1111-111111111111';
  }

  switchTenant(tenant: Tenant) {
    this.currentTenant.set(tenant);
    localStorage.setItem(this.TENANT_KEY, JSON.stringify(tenant));
  }

  setTenant(tenant: Tenant) {
    this.switchTenant(tenant);
  }

  changePassword(payload: { currentPassword: string; newPassword: string }): Observable<{ message: string }> {
    const token = this.getToken();
    return this.http.post<{ message: string }>(`${this.authUrl}/change-password`, payload, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
  }

  requestPasswordReset(email: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.authUrl}/password-reset/request`, { email });
  }

  confirmPasswordReset(payload: { token: string; newPassword: string }): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.authUrl}/password-reset/confirm`, payload);
  }

  registerOrganization(payload: {
    organizationName: string;
    gstNumber?: string;
    email: string;
    contactNo?: string;
    companySize?: string;
    fullName: string;
    password: string;
  }): Observable<{ registrationId: string; email: string; expiresAt: string; message: string; devOtpPreview?: string | null }> {
    return this.http.post<{ registrationId: string; email: string; expiresAt: string; message: string; devOtpPreview?: string | null }>(
      `${this.authUrl}/register`,
      payload
    );
  }

  verifyRegistrationOtp(payload: { registrationId: string; otpCode: string }): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.authUrl}/register/verify-otp`, payload).pipe(
      tap(res => {
        this.setSession(res.token, res.user, res.tenant);
      })
    );
  }

  resendRegistrationOtp(registrationId: string): Observable<{ registrationId: string; email: string; expiresAt: string; message: string; devOtpPreview?: string | null }> {
    return this.http.post<{ registrationId: string; email: string; expiresAt: string; message: string; devOtpPreview?: string | null }>(
      `${this.authUrl}/register/resend-otp`,
      { registrationId }
    );
  }

  userRole(): string {
    return (this.currentUser()?.role || '').trim();
  }

  isSuperAdmin(): boolean {
    const role = this.userRole().toLowerCase();
    return role === 'superadmin' || role === 'platformadmin';
  }

  canWrite(): boolean {
    const role = this.userRole().toLowerCase();
    return ['owner', 'admin', 'manager', 'staff', 'superadmin', 'platformadmin'].includes(role);
  }

  canManage(): boolean {
    const role = this.userRole().toLowerCase();
    return ['owner', 'admin', 'manager', 'superadmin', 'platformadmin'].includes(role);
  }

  canAccessSettings(): boolean {
    const role = this.userRole().toLowerCase();
    return ['owner', 'admin', 'superadmin', 'platformadmin'].includes(role);
  }

  startImpersonation(res: LoginResponse) {
    const currentToken = this.getToken();
    const currentUser = this.currentUser();
    const currentTenant = this.currentTenant();
    if (currentToken && currentUser && currentTenant && !localStorage.getItem(this.IMPERSONATE_RESTORE_KEY)) {
      localStorage.setItem(this.IMPERSONATE_RESTORE_KEY, JSON.stringify({
        token: currentToken,
        user: currentUser,
        tenant: currentTenant
      }));
    }
    this.isImpersonating.set(true);
    this.setSession(res.token, res.user, res.tenant);
  }

  exitImpersonation() {
    const raw = localStorage.getItem(this.IMPERSONATE_RESTORE_KEY);
    if (!raw) {
      this.logout();
      return;
    }
    try {
      const saved = JSON.parse(raw);
      localStorage.removeItem(this.IMPERSONATE_RESTORE_KEY);
      this.isImpersonating.set(false);
      this.setSession(saved.token, saved.user, saved.tenant);
      this.router.navigate(['/superadmin']);
    } catch {
      this.logout();
    }
  }

  logout() {
    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.USER_KEY);
    localStorage.removeItem(this.TENANT_KEY);
    localStorage.removeItem(this.IMPERSONATE_RESTORE_KEY);
    this.isImpersonating.set(false);
    this.currentUser.set(null);
    this.currentTenant.set(null);
    this.router.navigate(['/login']);
  }

  private getStoredUser(): User | null {
    try {
      const raw = localStorage.getItem(this.USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  private getStoredTenant(): Tenant | null {
    try {
      const raw = localStorage.getItem(this.TENANT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
}
