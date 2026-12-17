import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterModule } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { PreferencesService } from '../../services/preferences.service';
import { ToastService } from '../../services/toast.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="login-wrapper">
      <div class="login-card">
        <!-- Logo -->
        <div class="brand-header">
          <div class="logo-mark">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
              <path d="M12 2L2 7L12 12L22 7L12 2Z" stroke="#FF4500" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M2 17L12 22L22 17" stroke="#FF4500" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M2 12L12 17L22 12" stroke="#FF4500" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
          <h1 class="brand-title">V4Journey</h1>
          <p class="brand-subtitle">Every mile brings a smile! — Travel SaaS Platform</p>
        </div>

        <!-- Login Form -->
        <form *ngIf="mode() === 'login'" (ngSubmit)="onLogin()" class="login-form">
          <div class="form-title">Sign In to Your Workspace</div>

          <div *ngIf="errorMessage()" class="alert-box">
            {{ errorMessage() }}
          </div>

          <div class="field-group">
            <label>Work Email</label>
            <input
              type="email"
              [(ngModel)]="email"
              (ngModelChange)="errorMessage.set(null)"
              name="email"
              placeholder="e.g. admin@v4journey.com"
              required
              autocomplete="email"
            />
          </div>

          <div class="field-group">
            <label>Password</label>
            <div class="pwd-wrap">
              <input
                [type]="showLoginPassword() ? 'text' : 'password'"
                [(ngModel)]="password"
                (ngModelChange)="errorMessage.set(null)"
                name="password"
                placeholder="••••••••"
                required
                autocomplete="current-password"
              />
              <button type="button" class="pwd-eye-btn" (click)="showLoginPassword.set(!showLoginPassword())" [attr.aria-label]="showLoginPassword() ? 'Hide password' : 'Show password'">
                <svg *ngIf="!showLoginPassword()" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                <svg *ngIf="showLoginPassword()" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
              </button>
            </div>
            <button type="button" class="forgot-link" (click)="requestPasswordReset()">Forgot password?</button>
          </div>

          <button type="submit" class="btn btn-primary" [disabled]="loading()">
            <span *ngIf="!loading()">Sign In →</span>
            <span *ngIf="loading()">Authenticating...</span>
          </button>

          <button type="button" class="mode-switch-btn" (click)="switchMode('register')">
            New agency? <strong>Register Organization</strong>
          </button>
        </form>

        <!-- Register Organization Form (FigJam: Register) -->
        <form *ngIf="mode() === 'register'" (ngSubmit)="onRegister()" class="login-form">
          <div class="form-title">Register Your Organization</div>

          <div *ngIf="errorMessage()" class="alert-box">
            {{ errorMessage() }}
          </div>

          <div class="field-group">
            <label>Organization Name *</label>
            <input type="text" [(ngModel)]="regOrgName" name="regOrgName" placeholder="e.g. Horizon Travels Pvt Ltd" required />
          </div>

          <div class="two-col-fields">
            <div class="field-group">
              <label>GST No.</label>
              <input type="text" [(ngModel)]="regGst" name="regGst" placeholder="e.g. 33ABCDE1234F1Z5" />
            </div>
            <div class="field-group">
              <label>Company Size</label>
              <select [(ngModel)]="regCompanySize" name="regCompanySize">
                <option value="1-10">1-10</option>
                <option value="11-50">11-50</option>
                <option value="51-200">51-200</option>
                <option value="200+">200+</option>
              </select>
            </div>
          </div>

          <div class="field-group">
            <label>Your Full Name *</label>
            <input type="text" [(ngModel)]="regFullName" name="regFullName" placeholder="e.g. Arun Kumar" required />
          </div>

          <div class="field-group">
            <label>Work Email *</label>
            <input type="email" [(ngModel)]="regEmail" name="regEmail" placeholder="e.g. owner@agency.com" required />
          </div>

          <div class="two-col-fields">
            <div class="field-group">
              <label>Contact No.</label>
              <input type="tel" [(ngModel)]="regContact" name="regContact" placeholder="+91 9876543210" />
            </div>
            <div class="field-group">
              <label>Password *</label>
              <div class="pwd-wrap">
                <input [type]="showRegPassword() ? 'text' : 'password'" [(ngModel)]="regPassword" name="regPassword" placeholder="Min 8 characters" required />
                <button type="button" class="pwd-eye-btn" (click)="showRegPassword.set(!showRegPassword())" [attr.aria-label]="showRegPassword() ? 'Hide password' : 'Show password'">
                  <svg *ngIf="!showRegPassword()" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  <svg *ngIf="showRegPassword()" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                </button>
              </div>
            </div>
          </div>

          <button type="submit" class="btn btn-primary" [disabled]="loading()">
            <span *ngIf="!loading()">Send OTP Verification →</span>
            <span *ngIf="loading()">Submitting...</span>
          </button>

          <button type="button" class="mode-switch-btn" (click)="switchMode('login')">
            Already registered? <strong>Sign In</strong>
          </button>
        </form>

        <!-- OTP Verification Form (FigJam: OTP Verification) -->
        <form *ngIf="mode() === 'verify-otp'" (ngSubmit)="onVerifyOtp()" class="login-form">
          <div class="form-title">Verify Email OTP</div>
          <p class="otp-hint">Enter the 6-digit verification code sent to <strong>{{ pendingEmail() }}</strong></p>

          <div *ngIf="devOtpPreview()" class="dev-otp-box">
            Development OTP Preview: <strong>{{ devOtpPreview() }}</strong>
          </div>

          <div *ngIf="errorMessage()" class="alert-box">
            {{ errorMessage() }}
          </div>

          <div class="field-group">
            <label>6-Digit OTP Code *</label>
            <input
              type="text"
              [(ngModel)]="otpCode"
              name="otpCode"
              maxlength="6"
              inputmode="numeric"
              placeholder="123456"
              class="otp-input"
              required
            />
          </div>

          <button type="submit" class="btn btn-primary" [disabled]="loading()">
            <span *ngIf="!loading()">Verify &amp; Enter Workspace →</span>
            <span *ngIf="loading()">Verifying...</span>
          </button>

          <div class="otp-actions">
            <button type="button" class="forgot-link" (click)="onResendOtp()" [disabled]="loading()">Resend OTP</button>
            <button type="button" class="forgot-link" (click)="switchMode('register')">Edit Details</button>
          </div>
        </form>

        <!-- Quick Demo Profiles for Instant Evaluation (Dev only) -->
        <div class="quick-profiles" *ngIf="!isProduction && mode() === 'login'">
          <span class="quick-lbl">Quick Demo Accounts:</span>
          <div class="profiles-row">
            <button class="btn-profile" (click)="fillCredentials('admin@v4journey.com', 'Admin@123')">
              <strong>V4Journey Director</strong>
              <span>admin&#64;v4journey.com</span>
            </button>
            <button class="btn-profile" (click)="fillCredentials('operator@skyway.com', 'SkyWay@123')">
              <strong>SkyWay Holidays</strong>
              <span>operator&#64;skyway.com</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .login-wrapper {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background-color: var(--bg-app);
      padding: 24px;
    }

    .login-card {
      width: 100%;
      max-width: 440px;
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-xl);
      padding: 36px 32px;
      box-shadow: var(--shadow-lg);
    }

    .brand-header {
      text-align: center;
      margin-bottom: 28px;
    }

    .logo-mark {
      margin-bottom: 12px;
    }

    .brand-title {
      font-size: 24px;
      font-weight: 700;
      color: #fff;
      letter-spacing: -0.5px;
    }

    .brand-subtitle {
      font-size: 13px;
      color: var(--text-muted);
      margin-top: 4px;
    }

    .login-form {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .form-title {
      font-size: 16px;
      font-weight: 600;
      color: var(--text-main);
      margin-bottom: 4px;
    }

    .alert-box {
      background: var(--danger-bg);
      border: 1px solid var(--danger);
      color: var(--danger);
      font-weight: 500;
      padding: 10px 14px;
      border-radius: var(--radius-md);
      font-size: 13px;
    }

    .field-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .field-group label {
      font-size: 12px;
      font-weight: 500;
      color: var(--text-muted);
    }

    .field-group input {
      height: 44px;
      padding: 0 14px;
      background: var(--bg-input);
      border: 1px solid var(--bg-input-border);
      border-radius: var(--radius-md);
      color: #fff;
      font-size: 14px;
      outline: none;
      transition: border-color 0.2s;
    }

    .field-group input:focus {
      border-color: var(--primary);
    }

    .btn-primary {
      height: 46px;
      margin-top: 8px;
      font-size: 14px;
      font-weight: 600;
      justify-content: center;
    }

    .quick-profiles {
      margin-top: 28px;
      padding-top: 20px;
      border-top: 1px solid var(--border-color);
    }

    .quick-lbl {
      display: block;
      font-size: 12px;
      color: var(--text-dim);
      margin-bottom: 10px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .profiles-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }

    .btn-profile {
      background: #191924;
      border: 1px solid var(--border-light);
      border-radius: var(--radius-md);
      padding: 10px 12px;
      text-align: left;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 3px;
      transition: all 0.2s;
    }

    .btn-profile:hover {
      border-color: var(--primary);
      background: #20202e;
    }

    .btn-profile strong {
      font-size: 12px;
      color: #fff;
    }

    .btn-profile span {
      font-size: 11px;
      color: var(--text-muted);
    }

    .forgot-link {
      margin-top: 6px;
      border: 0;
      background: transparent;
      color: var(--primary);
      font-size: 12px;
      cursor: pointer;
      padding: 0;
      align-self: flex-end;
    }

    .mode-switch-btn {
      border: 0;
      background: transparent;
      color: var(--text-muted);
      font-size: 12px;
      cursor: pointer;
      padding: 4px 0 0;
      text-align: center;
    }

    .mode-switch-btn strong {
      color: var(--primary);
    }

    .two-col-fields {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }

    .field-group select {
      height: 44px;
      padding: 0 12px;
      background: var(--bg-input);
      border: 1px solid var(--bg-input-border);
      border-radius: var(--radius-md);
      color: #fff;
      font-size: 13px;
      outline: none;
    }

    .otp-hint {
      font-size: 13px;
      color: var(--text-muted);
      margin: -8px 0 4px;
      line-height: 1.4;
    }

    .dev-otp-box {
      background: var(--primary-light, rgba(255, 69, 0, 0.1));
      border: 1px dashed var(--primary);
      color: #ffb199;
      padding: 8px 12px;
      border-radius: var(--radius-sm);
      font-size: 12px;
      text-align: center;
    }

    .otp-input {
      text-align: center;
      font-size: 20px !important;
      letter-spacing: 0.35em;
      font-weight: 700;
    }

    .otp-actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .pwd-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }

    .pwd-wrap input {
      padding-right: 40px;
    }

    .pwd-eye-btn {
      position: absolute;
      right: 10px;
      background: transparent;
      border: none;
      color: var(--text-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 4px;
      cursor: pointer;
    }

    .pwd-eye-btn:hover {
      color: var(--primary);
    }
  `]
})
export class LoginComponent implements OnInit {
  private auth = inject(AuthService);
  private prefs = inject(PreferencesService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private toast = inject(ToastService);

  isProduction = environment.production;
  mode = signal<'login' | 'register' | 'verify-otp'>('login');
  showLoginPassword = signal(false);
  showRegPassword = signal(false);
  email = environment.production ? '' : 'admin@v4journey.com';
  password = environment.production ? '' : 'Admin@123';
  loading = signal(false);
  errorMessage = signal<string | null>(null);

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      if (params['mode'] === 'register') {
        this.switchMode('register');
      } else if (params['mode'] === 'login') {
        this.switchMode('login');
      }
    });
  }

  // Register & OTP fields
  regOrgName = '';
  regGst = '';
  regCompanySize = '1-10';
  regFullName = '';
  regEmail = '';
  regContact = '';
  regPassword = '';
  otpCode = '';
  pendingRegistrationId = signal<string | null>(null);
  pendingEmail = signal<string>('');
  devOtpPreview = signal<string | null>(null);

  switchMode(next: 'login' | 'register' | 'verify-otp') {
    this.mode.set(next);
    this.errorMessage.set(null);
  }

  onRegister() {
    if (!this.regOrgName.trim() || !this.regFullName.trim() || !this.regEmail.trim() || this.regPassword.length < 8) {
      this.errorMessage.set('Enter organization name, full name, valid email, and password (min 8 chars).');
      return;
    }
    this.loading.set(true);
    this.errorMessage.set(null);
    this.auth.registerOrganization({
      organizationName: this.regOrgName.trim(),
      gstNumber: this.regGst.trim() || undefined,
      companySize: this.regCompanySize,
      fullName: this.regFullName.trim(),
      email: this.regEmail.trim(),
      contactNo: this.regContact.trim() || undefined,
      password: this.regPassword
    }).subscribe({
      next: res => {
        this.loading.set(false);
        this.pendingRegistrationId.set(res.registrationId);
        this.pendingEmail.set(res.email);
        this.devOtpPreview.set(res.devOtpPreview || null);
        this.otpCode = '';
        this.mode.set('verify-otp');
        this.toast.success(res.message);
      },
      error: err => {
        this.loading.set(false);
        this.errorMessage.set(err.error?.message || 'Registration failed. Please check your details.');
      }
    });
  }

  onVerifyOtp() {
    const regId = this.pendingRegistrationId();
    if (!regId || this.otpCode.trim().length !== 6) {
      this.errorMessage.set('Please enter the 6-digit OTP code.');
      return;
    }
    this.loading.set(true);
    this.errorMessage.set(null);
    this.auth.verifyRegistrationOtp({ registrationId: regId, otpCode: this.otpCode.trim() }).subscribe({
      next: res => {
        this.loading.set(false);
        this.prefs.loadFromServer();
        this.toast.success(`Welcome to V4Journey, ${res.user.fullName}!`);
        this.router.navigateByUrl('/dashboard');
      },
      error: err => {
        this.loading.set(false);
        this.errorMessage.set(err.error?.message || 'Invalid or expired OTP.');
      }
    });
  }

  onResendOtp() {
    const regId = this.pendingRegistrationId();
    if (!regId) return;
    this.loading.set(true);
    this.errorMessage.set(null);
    this.auth.resendRegistrationOtp(regId).subscribe({
      next: res => {
        this.loading.set(false);
        this.devOtpPreview.set(res.devOtpPreview || null);
        this.toast.success(res.message);
      },
      error: err => {
        this.loading.set(false);
        this.errorMessage.set(err.error?.message || 'Could not resend OTP.');
      }
    });
  }

  fillCredentials(e: string, p: string) {
    this.email = e;
    this.password = p;
    this.errorMessage.set(null);
  }

  onLogin() {
    const trimmedEmail = this.email.trim();
    if (!trimmedEmail || !this.password) {
      const msg = 'Please enter both email and password.';
      this.errorMessage.set(msg);
      this.toast.error(msg);
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    this.auth.login({ email: trimmedEmail, password: this.password }).subscribe({
      next: res => {
        this.loading.set(false);
        this.prefs.loadFromServer();
        this.toast.success(`Welcome back, ${res.user.fullName}!`);
        const returnUrl = this.route.snapshot.queryParams['returnUrl'] || '/dashboard';
        this.router.navigateByUrl(returnUrl);
      },
      error: err => {
        this.loading.set(false);
        let msg = err.error?.message;
        if (!msg && err.error?.errors) {
          const firstKey = Object.keys(err.error.errors)[0];
          if (firstKey && Array.isArray(err.error.errors[firstKey]) && err.error.errors[firstKey].length > 0) {
            msg = err.error.errors[firstKey][0];
          }
        }
        if (!msg) {
          if (err.status === 0) {
            msg = 'Unable to reach server. Please check your connection and try again.';
          } else if (err.status === 429) {
            msg = 'Too many login attempts. Please wait a minute and try again.';
          } else if (err.status >= 500) {
            msg = 'Server or database error during sign-in. Please ensure the database is running and try again.';
          } else {
            msg = 'Invalid email or password. Please try again.';
          }
        }
        this.errorMessage.set(msg);
        this.toast.error(msg);
      }
    });
  }

  requestPasswordReset() {
    if (!this.email.trim()) {
      this.errorMessage.set('Enter your work email first.');
      return;
    }
    this.auth.requestPasswordReset(this.email.trim()).subscribe({
      next: res => this.toast.success(res.message),
      error: () => this.errorMessage.set('Password reset request could not be submitted.')
    });
  }
}

