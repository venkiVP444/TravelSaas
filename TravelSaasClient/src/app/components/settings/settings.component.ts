import { ChangeDetectorRef, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import {
  DEFAULT_USER_PREFERENCES,
  PreferencesService,
  UserPreferences
} from '../../services/preferences.service';
import { ConfirmDialogComponent } from '../shared/confirm-dialog.component';
import { QrModalComponent } from '../shared/qr-modal.component';

type SettingsSection = 'organization' | 'preferences' | 'notifications' | 'security';

interface OrgProfileForm {
  name: string;
  displayName: string;
  logoUrl: string;
  businessEmail: string;
  contactPhone: string;
  website: string;
  address: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  primaryColor: string;
  description: string;
}

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, ConfirmDialogComponent, QrModalComponent],
  template: `
    <div class="settings-page">
      <!-- Page Header -->
      <header class="page-header">
        <div>
          <h1 class="page-title">Settings</h1>
          <p class="page-subtitle">Manage your organization, preferences and account.</p>
        </div>
      </header>

      <div class="settings-shell">
        <!-- Left Navigation Rail -->
        <aside class="settings-nav" aria-label="Settings sections">
          <button
            type="button"
            class="nav-item"
            [class.active]="activeSection === 'organization'"
            (click)="activeSection = 'organization'"
          >
            <span class="nav-dot"></span>
            <span>Organization Profile</span>
          </button>
          <button
            type="button"
            class="nav-item"
            [class.active]="activeSection === 'preferences'"
            (click)="activeSection = 'preferences'"
          >
            <span class="nav-dot"></span>
            <span>Preferences</span>
          </button>
          <button
            type="button"
            class="nav-item"
            [class.active]="activeSection === 'notifications'"
            (click)="activeSection = 'notifications'"
          >
            <span class="nav-dot"></span>
            <span>Notifications</span>
          </button>
          <button
            type="button"
            class="nav-item"
            [class.active]="activeSection === 'security'"
            (click)="activeSection = 'security'"
          >
            <span class="nav-dot"></span>
            <span>Account &amp; Security</span>
          </button>
        </aside>

        <!-- Right Content Area -->
        <main class="settings-content">
          <!-- 1. ORGANIZATION PROFILE -->
          <section *ngIf="activeSection === 'organization'" class="section-stack">
            <div class="settings-card">
              <div class="card-header-row">
                <div>
                  <h2 class="card-title">Organization Information</h2>
                  <p class="card-desc">Core agency contact details displayed across operations and customer communications.</p>
                </div>
                <span class="unsaved-pill" *ngIf="orgDirty">Unsaved changes</span>
              </div>

              <div *ngIf="orgLoading()" class="loading-banner">Loading organization profile...</div>

              <div *ngIf="!orgLoading()" class="form-grid-2">
                <div class="form-field">
                  <label for="orgName">Organization / Travel Agency Name <span class="req">*</span></label>
                  <input
                    id="orgName"
                    type="text"
                    [(ngModel)]="orgForm.name"
                    (ngModelChange)="markOrgDirty()"
                    [class.input-invalid]="!!orgErrors['name']"
                    placeholder="e.g. V4Journey Holidays"
                  />
                  <span class="err-text" *ngIf="orgErrors['name']">{{ orgErrors['name'] }}</span>
                </div>

                <div class="form-field">
                  <label for="orgEmail">Business Email</label>
                  <input
                    id="orgEmail"
                    type="email"
                    [(ngModel)]="orgForm.businessEmail"
                    (ngModelChange)="markOrgDirty()"
                    [class.input-invalid]="!!orgErrors['businessEmail']"
                    placeholder="bookings@youragency.com"
                  />
                  <span class="err-text" *ngIf="orgErrors['businessEmail']">{{ orgErrors['businessEmail'] }}</span>
                </div>

                <div class="form-field" style="grid-column: 1 / -1; margin-top: 6px; padding: 12px; background: var(--primary-light, rgba(255,69,0,0.08)); border: 1px solid color-mix(in srgb, var(--primary, #ff4500) 25%, transparent); border-radius: 10px;" *ngIf="publicCatalogUrl">
                  <label>Public Catalog Storefront URL (Share on Instagram / Google / WhatsApp)</label>
                  <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-top:4px;">
                    <input type="text" [value]="publicCatalogUrl" readonly style="flex:1; min-width:220px;" />
                    <button type="button" class="btn btn-secondary btn-sm" (click)="copyCatalogUrl()">Copy Link</button>
                    <button type="button" class="btn btn-secondary btn-sm" (click)="showQrModal.set(true)">QR Code</button>
                    <a [href]="publicCatalogUrl" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Open Storefront ↗</a>
                  </div>
                </div>

                <div class="form-field">
                  <label for="orgPhone">Contact Phone Number</label>
                  <input
                    id="orgPhone"
                    type="tel"
                    [(ngModel)]="orgForm.contactPhone"
                    (ngModelChange)="markOrgDirty()"
                    [class.input-invalid]="!!orgErrors['contactPhone']"
                    placeholder="+91 98765 43210"
                  />
                  <span class="err-text" *ngIf="orgErrors['contactPhone']">{{ orgErrors['contactPhone'] }}</span>
                </div>

                <div class="form-field">
                  <label for="orgWebsite">Website</label>
                  <input
                    id="orgWebsite"
                    type="url"
                    [(ngModel)]="orgForm.website"
                    (ngModelChange)="markOrgDirty()"
                    placeholder="https://youragency.com"
                  />
                </div>

                <div class="form-field full-span">
                  <label for="orgAddress">Business Address</label>
                  <input
                    id="orgAddress"
                    type="text"
                    [(ngModel)]="orgForm.address"
                    (ngModelChange)="markOrgDirty()"
                    placeholder="Street address, building, landmark"
                  />
                </div>

                <div class="form-field">
                  <label for="orgCity">City</label>
                  <input id="orgCity" type="text" [(ngModel)]="orgForm.city" (ngModelChange)="markOrgDirty()" placeholder="Tirunelveli" />
                </div>

                <div class="form-field">
                  <label for="orgState">State</label>
                  <input id="orgState" type="text" [(ngModel)]="orgForm.state" (ngModelChange)="markOrgDirty()" placeholder="Tamil Nadu" />
                </div>

                <div class="form-field">
                  <label for="orgCountry">Country</label>
                  <input id="orgCountry" type="text" [(ngModel)]="orgForm.country" (ngModelChange)="markOrgDirty()" placeholder="India" />
                </div>

                <div class="form-field">
                  <label for="orgPostal">Postal Code</label>
                  <input id="orgPostal" type="text" [(ngModel)]="orgForm.postalCode" (ngModelChange)="markOrgDirty()" placeholder="627001" />
                </div>
              </div>
            </div>

              <div class="settings-card" *ngIf="isOrganizationAdmin()">
                <div class="card-header-row">
                  <div>
                    <h2 class="card-title">Team Access</h2>
                    <p class="card-desc">Invite users and manage roles within this organization.</p>
                  </div>
                </div>

                <div class="form-grid-2">
                  <div class="form-field">
                    <label>Email</label>
                    <input type="email" [(ngModel)]="inviteEmail" placeholder="name@agency.com" />
                  </div>
                  <div class="form-field">
                    <label>Full Name</label>
                    <input type="text" [(ngModel)]="inviteFullName" placeholder="Team member name" />
                  </div>
                  <div class="form-field">
                    <label>Role</label>
                    <select [(ngModel)]="inviteRole">
                      <option value="Manager">Manager</option>
                      <option value="Staff">Staff</option>
                      <option value="Viewer">Viewer</option>
                      <option *ngIf="auth.currentUser()?.role === 'Owner'" value="Admin">Admin</option>
                    </select>
                  </div>
                  <div class="form-field" style="display:flex;align-items:end;">
                    <button type="button" class="btn btn-primary" (click)="inviteUser()">Invite User</button>
                  </div>
                </div>

                <div class="table-responsive" *ngIf="users().length > 0" style="margin-top:16px;">
                  <table class="payments-table">
                    <thead>
                      <tr><th>User</th><th>Role</th><th>Status</th><th>Action</th></tr>
                    </thead>
                    <tbody>
                      <tr *ngFor="let user of users()">
                        <td>{{ user.fullName }}<br /><small>{{ user.email }}</small></td>
                        <td>
                          <select [ngModel]="user.role" (ngModelChange)="changeUserRole(user, $event)">
                            <option value="Manager">Manager</option>
                            <option value="Staff">Staff</option>
                            <option value="Viewer">Viewer</option>
                            <option *ngIf="auth.currentUser()?.role === 'Owner'" value="Owner">Owner</option>
                            <option *ngIf="auth.currentUser()?.role === 'Owner'" value="Admin">Admin</option>
                          </select>
                        </td>
                        <td>{{ user.isActive ? 'Active' : 'Disabled' }}</td>
                        <td>
                          <button
                            type="button"
                            class="btn btn-secondary btn-sm"
                            *ngIf="user.id !== auth.currentUser()?.id"
                            (click)="setUserActive(user)">
                            {{ user.isActive ? 'Disable' : 'Reactivate' }}
                          </button>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

            <div class="settings-card">
              <div class="card-header-row">
                <div>
                  <h2 class="card-title">Business Branding</h2>
                  <p class="card-desc">Customize how your agency appears on trip pages and workspace headers.</p>
                </div>
              </div>

              <div class="branding-row">
                <div class="logo-preview-box">
                  <img *ngIf="effectiveLogoPreviewUrl" [src]="effectiveLogoPreviewUrl" (error)="logoLoadFailed = true" alt="Organization logo" />
                  <span *ngIf="!effectiveLogoPreviewUrl" class="logo-fallback">{{ getOrgInitial() }}</span>
                </div>
                <div class="logo-actions">
                  <label class="btn btn-secondary upload-label">
                    <input type="file" accept="image/*" (change)="onLogoSelected($event)" hidden />
                    {{ uploadingLogo() ? 'Uploading...' : 'Upload Logo' }}
                  </label>
                  <button
                    *ngIf="effectiveLogoPreviewUrl"
                    type="button"
                    class="btn btn-ghost-danger"
                    (click)="removeLogo()"
                  >
                    Remove Logo
                  </button>
                  <span class="hint-text">Recommended PNG or SVG, square aspect ratio, max 2 MB.</span>
                </div>
              </div>

              <div class="form-grid-2" style="margin-top: 18px;">
                <div class="form-field">
                  <label for="orgDisplayName">Organization Display Name</label>
                  <input
                    id="orgDisplayName"
                    type="text"
                    [(ngModel)]="orgForm.displayName"
                    (ngModelChange)="markOrgDirty()"
                    placeholder="Display name shown to travellers"
                  />
                </div>

                <div class="form-field">
                  <label for="orgColor">Brand Primary Color</label>
                  <div class="color-picker-row">
                    <input
                      id="orgColor"
                      type="color"
                      [(ngModel)]="orgForm.primaryColor"
                      (ngModelChange)="markOrgDirty()"
                      class="color-swatch-input"
                    />
                    <input
                      type="text"
                      [(ngModel)]="orgForm.primaryColor"
                      (ngModelChange)="markOrgDirty()"
                      placeholder="#ff4500"
                    />
                  </div>
                </div>

                <div class="form-field full-span">
                  <label for="orgDesc">Organization Description (Optional)</label>
                  <textarea
                    id="orgDesc"
                    rows="3"
                    [(ngModel)]="orgForm.description"
                    (ngModelChange)="markOrgDirty()"
                    placeholder="Brief introduction about your travel agency and specialties..."
                  ></textarea>
                </div>
              </div>

              <div class="card-footer-actions">
                <button
                  type="button"
                  class="btn btn-primary"
                  [disabled]="savingOrg()"
                  (click)="saveOrganization()"
                >
                  {{ savingOrg() ? 'Saving...' : 'Save Changes' }}
                </button>
              </div>
            </div>
          </section>

          <!-- 2. PREFERENCES -->
          <section *ngIf="activeSection === 'preferences'" class="section-stack">
            <div class="settings-card">
              <div class="card-header-row">
                <div>
                  <h2 class="card-title">Appearance</h2>
                  <p class="card-desc">Choose your workspace theme and accent color. Changes apply across the entire application.</p>
                </div>
                <span class="unsaved-pill" *ngIf="prefsDirty">Unsaved changes</span>
              </div>

              <div class="theme-options-grid">
                <button
                  type="button"
                  class="theme-card"
                  [class.selected]="prefsForm.theme === 'dark'"
                  (click)="setTheme('dark')"
                >
                  <span class="theme-preview dark-prev"></span>
                  <strong>Dark</strong>
                  <small>Default V4Journey workspace</small>
                </button>

                <button
                  type="button"
                  class="theme-card"
                  [class.selected]="prefsForm.theme === 'light'"
                  (click)="setTheme('light')"
                >
                  <span class="theme-preview light-prev"></span>
                  <strong>Light</strong>
                  <small>High-contrast daylight mode</small>
                </button>

                <button
                  type="button"
                  class="theme-card"
                  [class.selected]="prefsForm.theme === 'system'"
                  (click)="setTheme('system')"
                >
                  <span class="theme-preview system-prev"></span>
                  <strong>System</strong>
                  <small>Matches your OS setting</small>
                </button>
              </div>

              <div class="accent-row">
                <label>Accent Color</label>
                <div class="accent-swatches">
                  <button
                    *ngFor="let color of accentPresets"
                    type="button"
                    class="swatch-btn"
                    [style.background]="color"
                    [class.selected]="prefsForm.accentColor.toLowerCase() === color.toLowerCase()"
                    (click)="setAccentColor(color)"
                    [title]="color"
                  ></button>
                </div>
              </div>
            </div>

            <div class="settings-card">
              <div class="card-header-row">
                <div>
                  <h2 class="card-title">Regional Preferences</h2>
                  <p class="card-desc">Configure display formatting for currency, dates, and times without altering stored records.</p>
                </div>
              </div>

              <div class="form-grid-2">
                <div class="form-field">
                  <label for="prefCountry">Country</label>
                  <select id="prefCountry" [(ngModel)]="prefsForm.country" (ngModelChange)="markPrefsDirty()">
                    <option value="India">India</option>
                    <option value="United States">United States</option>
                    <option value="United Kingdom">United Kingdom</option>
                    <option value="United Arab Emirates">United Arab Emirates</option>
                    <option value="Singapore">Singapore</option>
                    <option value="Germany">Germany</option>
                  </select>
                </div>

                <div class="form-field">
                  <label for="prefTimezone">Timezone</label>
                  <select id="prefTimezone" [(ngModel)]="prefsForm.timezone" (ngModelChange)="onRegionalPreviewChange()">
                    <option value="Asia/Kolkata">Asia/Kolkata (IST, UTC+05:30)</option>
                    <option value="UTC">UTC (Coordinated Universal Time)</option>
                    <option value="Asia/Dubai">Asia/Dubai (GST, UTC+04:00)</option>
                    <option value="Asia/Singapore">Asia/Singapore (SGT, UTC+08:00)</option>
                    <option value="Europe/London">Europe/London (GMT/BST)</option>
                    <option value="America/New_York">America/New_York (EST/EDT)</option>
                  </select>
                </div>

                <div class="form-field">
                  <label for="prefCurrency">Currency (Display Format)</label>
                  <select id="prefCurrency" [(ngModel)]="prefsForm.currency" (ngModelChange)="onRegionalPreviewChange()">
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="AED">AED (AED)</option>
                    <option value="SGD">SGD (S$)</option>
                  </select>
                </div>

                <div class="form-field">
                  <label for="prefDateFmt">Date Format</label>
                  <select id="prefDateFmt" [(ngModel)]="prefsForm.dateFormat" (ngModelChange)="onRegionalPreviewChange()">
                    <option value="DD/MM/YYYY">DD/MM/YYYY (e.g. 04/12/2026)</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY (e.g. 12/04/2026)</option>
                    <option value="YYYY-MM-DD">YYYY-MM-DD (e.g. 2026-12-04)</option>
                  </select>
                </div>

                <div class="form-field">
                  <label for="prefTimeFmt">Time Format</label>
                  <select id="prefTimeFmt" [(ngModel)]="prefsForm.timeFormat" (ngModelChange)="onRegionalPreviewChange()">
                    <option value="12h">12-hour (e.g. 02:30 PM)</option>
                    <option value="24h">24-hour (e.g. 14:30)</option>
                  </select>
                </div>
              </div>

              <div class="regional-preview-bar">
                <span class="preview-chip">Date: <strong>{{ prefsService.formatDate(sampleDate) }}</strong></span>
                <span class="preview-chip">Time: <strong>{{ prefsService.formatTime(sampleDate) }}</strong></span>
                <span class="preview-chip">Amount: <strong>{{ prefsService.formatCurrency(15000) }}</strong></span>
              </div>

              <div class="card-footer-actions">
                <button
                  type="button"
                  class="btn btn-primary"
                  [disabled]="savingPrefs()"
                  (click)="savePreferences()"
                >
                  {{ savingPrefs() ? 'Saving...' : 'Save Changes' }}
                </button>
              </div>
            </div>
          </section>

          <!-- 3. NOTIFICATIONS -->
          <section *ngIf="activeSection === 'notifications'" class="section-stack">
            <div class="settings-card">
              <div class="card-header-row">
                <div>
                  <h2 class="card-title">In-App Notifications</h2>
                  <p class="card-desc">Control real-time toast and operational alerts shown inside V4Journey.</p>
                </div>
                <span class="unsaved-pill" *ngIf="prefsDirty">Unsaved changes</span>
              </div>

              <div class="notif-list">
                <label class="notif-row master-row">
                  <div>
                    <strong>Enable In-App Notifications</strong>
                    <small>Master switch for all operational alerts inside the app.</small>
                  </div>
                  <input type="checkbox" [(ngModel)]="prefsForm.notifications.inAppEnabled" (ngModelChange)="markPrefsDirty()" />
                </label>

                <label class="notif-row" [class.disabled-row]="!prefsForm.notifications.inAppEnabled">
                  <div>
                    <strong>New confirmed booking</strong>
                    <small>Alert when a traveller submits a booking from the public trip link.</small>
                  </div>
                  <input
                    type="checkbox"
                    [disabled]="!prefsForm.notifications.inAppEnabled"
                    [(ngModel)]="prefsForm.notifications.bookingConfirmed"
                    (ngModelChange)="markPrefsDirty()"
                  />
                </label>

                <label class="notif-row" [class.disabled-row]="!prefsForm.notifications.inAppEnabled">
                  <div>
                    <strong>Successful payment</strong>
                    <small>Alert when a traveller payment is recorded successfully.</small>
                  </div>
                  <input
                    type="checkbox"
                    [disabled]="!prefsForm.notifications.inAppEnabled"
                    [(ngModel)]="prefsForm.notifications.paymentSuccess"
                    (ngModelChange)="markPrefsDirty()"
                  />
                </label>

                <label class="notif-row" [class.disabled-row]="!prefsForm.notifications.inAppEnabled">
                  <div>
                    <strong>Failed payment</strong>
                    <small>Alert when a payment recording or validation fails.</small>
                  </div>
                  <input
                    type="checkbox"
                    [disabled]="!prefsForm.notifications.inAppEnabled"
                    [(ngModel)]="prefsForm.notifications.paymentFailed"
                    (ngModelChange)="markPrefsDirty()"
                  />
                </label>

                <label class="notif-row" [class.disabled-row]="!prefsForm.notifications.inAppEnabled">
                  <div>
                    <strong>Trip starting soon</strong>
                    <small>Highlight upcoming departures and readiness checks.</small>
                  </div>
                  <input
                    type="checkbox"
                    [disabled]="!prefsForm.notifications.inAppEnabled"
                    [(ngModel)]="prefsForm.notifications.tripStartingSoon"
                    (ngModelChange)="markPrefsDirty()"
                  />
                </label>

                <label class="notif-row" [class.disabled-row]="!prefsForm.notifications.inAppEnabled">
                  <div>
                    <strong>Traveller updates</strong>
                    <small>Alert when travellers are added, updated, or removed.</small>
                  </div>
                  <input
                    type="checkbox"
                    [disabled]="!prefsForm.notifications.inAppEnabled"
                    [(ngModel)]="prefsForm.notifications.travellerUpdates"
                    (ngModelChange)="markPrefsDirty()"
                  />
                </label>

                <label class="notif-row" [class.disabled-row]="!prefsForm.notifications.inAppEnabled">
                  <div>
                    <strong>Team-related updates</strong>
                    <small>Alert when team members are assigned or updated.</small>
                  </div>
                  <input
                    type="checkbox"
                    [disabled]="!prefsForm.notifications.inAppEnabled"
                    [(ngModel)]="prefsForm.notifications.teamUpdates"
                    (ngModelChange)="markPrefsDirty()"
                  />
                </label>
              </div>

              <div class="card-footer-actions">
                <button
                  type="button"
                  class="btn btn-primary"
                  [disabled]="savingPrefs()"
                  (click)="savePreferences()"
                >
                  {{ savingPrefs() ? 'Saving...' : 'Save Changes' }}
                </button>
              </div>
            </div>

            <div class="settings-card unavailable-card">
              <div class="card-header-row" style="margin-bottom: 0;">
                <div>
                  <h2 class="card-title">Email Notifications</h2>
                  <p class="card-desc">SMTP / outbound email delivery is not configured on this server. In-app notifications remain active.</p>
                </div>
                <span class="unavailable-pill">Unavailable</span>
              </div>
            </div>
          </section>

          <!-- 4. ACCOUNT & SECURITY -->
          <section *ngIf="activeSection === 'security'" class="section-stack">
            <div class="settings-card">
              <div class="card-header-row">
                <div>
                  <h2 class="card-title">Signed-In Account</h2>
                  <p class="card-desc">Your personal user account details.</p>
                </div>
                <span class="active-session-pill">Active Session</span>
              </div>

              <div class="account-summary">
                <div class="account-avatar">{{ getUserInitial() }}</div>
                <div class="account-meta">
                  <strong>{{ auth.currentUser()?.fullName }}</strong>
                  <span>{{ auth.currentUser()?.email }}</span>
                  <span class="role-badge">{{ auth.currentUser()?.role }}</span>
                </div>
              </div>
            </div>

            <div class="settings-card">
              <div class="card-header-row">
                <div>
                  <h2 class="card-title">Change Password</h2>
                  <p class="card-desc">Update your account password. Minimum 6 characters required.</p>
                </div>
              </div>

              <div class="form-grid-2">
                <div class="form-field full-span">
                  <label for="curPwd">Current Password <span class="req">*</span></label>
                  <div class="pwd-wrap">
                    <input
                      id="curPwd"
                      [type]="showCurPwd ? 'text' : 'password'"
                      [(ngModel)]="currentPassword"
                      placeholder="Enter current password"
                      autocomplete="current-password"
                    />
                    <button type="button" class="pwd-eye-btn" (click)="showCurPwd = !showCurPwd" [attr.aria-label]="showCurPwd ? 'Hide password' : 'Show password'">
                      <svg *ngIf="!showCurPwd" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                      <svg *ngIf="showCurPwd" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                    </button>
                  </div>
                </div>

                <div class="form-field">
                  <label for="newPwd">New Password <span class="req">*</span></label>
                  <div class="pwd-wrap">
                    <input
                      id="newPwd"
                      [type]="showNewPwd ? 'text' : 'password'"
                      [(ngModel)]="newPassword"
                      placeholder="At least 6 characters"
                      autocomplete="new-password"
                    />
                    <button type="button" class="pwd-eye-btn" (click)="showNewPwd = !showNewPwd" [attr.aria-label]="showNewPwd ? 'Hide password' : 'Show password'">
                      <svg *ngIf="!showNewPwd" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                      <svg *ngIf="showNewPwd" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                    </button>
                  </div>
                </div>

                <div class="form-field">
                  <label for="confirmPwd">Confirm New Password <span class="req">*</span></label>
                  <div class="pwd-wrap">
                    <input
                      id="confirmPwd"
                      [type]="showConfirmPwd ? 'text' : 'password'"
                      [(ngModel)]="confirmPassword"
                      placeholder="Re-enter new password"
                      autocomplete="new-password"
                    />
                    <button type="button" class="pwd-eye-btn" (click)="showConfirmPwd = !showConfirmPwd" [attr.aria-label]="showConfirmPwd ? 'Hide password' : 'Show password'">
                      <svg *ngIf="!showConfirmPwd" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                      <svg *ngIf="showConfirmPwd" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                    </button>
                  </div>
                </div>
              </div>

              <span class="err-text" *ngIf="passwordError">{{ passwordError }}</span>

              <div class="card-footer-actions">
                <button
                  type="button"
                  class="btn btn-primary"
                  [disabled]="changingPassword()"
                  (click)="submitChangePassword()"
                >
                  {{ changingPassword() ? 'Updating...' : 'Update Password' }}
                </button>
              </div>
            </div>

            <div class="settings-card" *ngIf="isOrganizationAdmin()">
              <div class="card-header-row">
                <div>
                  <h2 class="card-title">Recent Audit History</h2>
                  <p class="card-desc">Tenant-scoped security and operational activity.</p>
                </div>
              </div>
              <div *ngIf="auditLogs().length === 0" class="loading-banner">No audit activity recorded.</div>
              <div *ngFor="let log of auditLogs().slice(0, 20)" class="notification-row" style="border-bottom:1px solid var(--border-color);padding:10px 0;">
                <div>
                  <strong>{{ log.action }} — {{ log.entityType }}</strong>
                  <small>{{ log.description }}</small>
                </div>
                <small>{{ log.userName }} · {{ log.timestamp | date:'medium' }}</small>
              </div>
            </div>

            <div class="settings-card">
              <div class="card-header-row" style="margin-bottom: 0; align-items: center;">
                <div>
                  <h2 class="card-title">Session</h2>
                  <p class="card-desc">Sign out of your V4Journey session on this browser.</p>
                </div>
                <button type="button" class="btn btn-danger-outline" (click)="showSignOutConfirm = true">
                  Sign Out
                </button>
              </div>
            </div>
          </section>
        </main>
      </div>

      <app-qr-modal
        [isOpen]="showQrModal()"
        [title]="'Agency Public Catalog'"
        [subtitle]="'Scan to browse all published trips'"
        [url]="publicCatalogUrl"
        [agencyName]="orgForm.displayName || orgForm.name || 'V4Journey'"
        [logoUrl]="effectiveLogoPreviewUrl"
        [brandColor]="orgForm.primaryColor || '#ff4500'"
        [fileName]="(auth.currentTenant()?.slug || 'agency') + '-catalog-qr'"
        (closed)="showQrModal.set(false)"
      ></app-qr-modal>
      <app-confirm-dialog
        [open]="showSignOutConfirm"
        title="Sign Out"
        message="Are you sure you want to sign out of your V4Journey session?"
        confirmLabel="Sign Out"
        variant="danger"
        (confirm)="confirmSignOut()"
        (cancel)="showSignOutConfirm = false"
      />
    </div>
  `,
  styles: [`
    .settings-page {
      padding: 28px 32px;
      max-width: 1280px;
      margin: 0 auto;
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

    .page-header {
      margin-bottom: 24px;
    }

    .page-title {
      font-size: 1.6rem;
      font-weight: 800;
      color: var(--text-main);
    }

    .page-subtitle {
      font-size: 0.88rem;
      color: var(--text-muted);
      margin-top: 4px;
    }

    .settings-shell {
      display: grid;
      grid-template-columns: 240px 1fr;
      gap: 24px;
      align-items: start;
    }

    /* Left Navigation */
    .settings-nav {
      display: flex;
      flex-direction: column;
      gap: 6px;
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      padding: 10px;
      position: sticky;
      top: 84px;
    }

    .nav-item {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      text-align: left;
      padding: 10px 14px;
      border-radius: var(--radius-sm);
      font-size: 0.88rem;
      font-weight: 600;
      color: var(--text-muted);
      background: transparent;
      transition: all 0.15s ease;
    }

    .nav-item:hover {
      background: var(--bg-card-hover);
      color: var(--text-main);
    }

    .nav-item.active {
      background: var(--primary-light);
      color: var(--primary);
    }

    .nav-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: currentColor;
      opacity: 0.45;
      flex-shrink: 0;
    }

    .nav-item.active .nav-dot {
      opacity: 1;
    }

    /* Content Cards */
    .section-stack {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .settings-card {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      padding: 24px;
    }

    .card-header-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 14px;
      margin-bottom: 20px;
    }

    .card-title {
      font-size: 1.08rem;
      font-weight: 700;
      color: var(--text-main);
    }

    .card-desc {
      font-size: 0.83rem;
      color: var(--text-muted);
      margin-top: 4px;
    }

    .unsaved-pill {
      font-size: 0.74rem;
      font-weight: 700;
      color: #f59e0b;
      background: rgba(245, 158, 11, 0.14);
      border: 1px solid rgba(245, 158, 11, 0.35);
      padding: 4px 10px;
      border-radius: 999px;
      white-space: nowrap;
    }

    .loading-banner {
      padding: 18px;
      text-align: center;
      color: var(--text-muted);
      font-size: 0.86rem;
    }

    .form-grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
    }

    .form-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .form-field.full-span {
      grid-column: 1 / -1;
    }

    label {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--text-muted);
    }

    .req {
      color: var(--primary);
    }

    input:not([type="checkbox"]):not([type="color"]), select, textarea {
      width: 100%;
      background: var(--bg-input);
      border: 1px solid var(--bg-input-border);
      border-radius: var(--radius-sm);
      padding: 10px 12px;
      color: var(--text-main);
      font-size: 0.86rem;
    }

    input.input-invalid {
      border-color: var(--danger);
    }

    .err-text {
      color: var(--danger);
      font-size: 0.76rem;
      margin-top: 2px;
      display: block;
    }

    /* Branding */
    .branding-row {
      display: flex;
      align-items: center;
      gap: 18px;
      padding: 14px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border-color);
      background: var(--bg-input);
    }

    .logo-preview-box {
      width: 68px;
      height: 68px;
      border-radius: 12px;
      border: 1px solid var(--border-light);
      background: var(--bg-card);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      flex-shrink: 0;
    }

    .logo-preview-box img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .logo-fallback {
      font-size: 1.4rem;
      font-weight: 800;
      color: var(--primary);
    }

    .logo-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }

    .upload-label {
      cursor: pointer;
    }

    .hint-text {
      width: 100%;
      font-size: 0.76rem;
      color: var(--text-muted);
    }

    .color-picker-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .color-swatch-input {
      width: 44px;
      height: 38px;
      padding: 2px;
      border-radius: 6px;
      border: 1px solid var(--border-light);
      background: var(--bg-input);
      cursor: pointer;
      flex-shrink: 0;
    }

    /* Appearance Theme Cards */
    .theme-options-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 14px;
      margin-bottom: 18px;
    }

    .theme-card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      padding: 14px;
      border-radius: var(--radius-md);
      border: 1px solid var(--border-color);
      background: var(--bg-input);
      color: var(--text-main);
      text-align: left;
    }

    .theme-card.selected {
      border-color: var(--primary);
      background: var(--primary-light);
    }

    .theme-card small {
      font-size: 0.76rem;
      color: var(--text-muted);
    }

    .theme-preview {
      width: 100%;
      height: 36px;
      border-radius: 6px;
      border: 1px solid var(--border-light);
    }

    .dark-prev { background: linear-gradient(135deg, #0d0d12 60%, #1c1c28 60%); }
    .light-prev { background: linear-gradient(135deg, #f8fafc 60%, #e2e8f0 60%); }
    .system-prev { background: linear-gradient(135deg, #0d0d12 50%, #f8fafc 50%); }

    .accent-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-top: 8px;
    }

    .accent-swatches {
      display: flex;
      gap: 10px;
    }

    .swatch-btn {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: 2px solid transparent;
    }

    .swatch-btn.selected {
      border-color: #fff;
      box-shadow: 0 0 0 2px var(--primary);
    }

    .regional-preview-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 16px;
      padding: 12px 14px;
      border-radius: var(--radius-sm);
      background: var(--bg-input);
      border: 1px solid var(--border-color);
    }

    .preview-chip {
      font-size: 0.8rem;
      color: var(--text-muted);
      padding-right: 12px;
    }

    .preview-chip strong {
      color: var(--text-main);
    }

    /* Notifications */
    .notif-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .notif-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 12px 14px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border-color);
      background: var(--bg-input);
      cursor: pointer;
    }

    .notif-row.master-row {
      border-color: var(--border-light);
    }

    .notif-row.disabled-row {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .notif-row strong {
      display: block;
      font-size: 0.86rem;
      color: var(--text-main);
    }

    .notif-row small {
      display: block;
      font-size: 0.77rem;
      color: var(--text-muted);
      margin-top: 2px;
    }

    .notif-row input[type="checkbox"] {
      width: 18px;
      height: 18px;
      accent-color: var(--primary);
      flex-shrink: 0;
      cursor: pointer;
    }

    .unavailable-card {
      opacity: 0.85;
    }

    .unavailable-pill {
      font-size: 0.74rem;
      font-weight: 700;
      color: var(--text-muted);
      background: var(--bg-input);
      border: 1px solid var(--border-color);
      padding: 4px 10px;
      border-radius: 999px;
      white-space: nowrap;
    }

    /* Account & Security */
    .active-session-pill {
      font-size: 0.74rem;
      font-weight: 700;
      color: #10b981;
      background: rgba(16, 185, 129, 0.14);
      border: 1px solid rgba(16, 185, 129, 0.35);
      padding: 4px 10px;
      border-radius: 999px;
      white-space: nowrap;
    }

    .account-summary {
      display: flex;
      align-items: center;
      gap: 16px;
    }

    .account-avatar {
      width: 52px;
      height: 52px;
      border-radius: 50%;
      background: var(--primary);
      color: #fff;
      font-size: 1.25rem;
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .account-meta {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .account-meta strong {
      font-size: 1rem;
      color: var(--text-main);
    }

    .account-meta span {
      font-size: 0.82rem;
      color: var(--text-muted);
    }

    .role-badge {
      display: inline-block;
      align-self: flex-start;
      margin-top: 2px;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 0.72rem !important;
      font-weight: 700;
      color: var(--primary) !important;
      background: var(--primary-light);
    }

    /* Footer Buttons */
    .card-footer-actions {
      display: flex;
      justify-content: flex-end;
      margin-top: 20px;
      padding-top: 16px;
      border-top: 1px solid var(--border-color);
    }

    .btn {
      padding: 10px 18px;
      border-radius: var(--radius-sm);
      font-size: 0.86rem;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }

    .btn-primary {
      background: var(--primary);
      color: #fff;
    }

    .btn-primary:hover:not(:disabled) {
      filter: brightness(1.06);
    }

    .btn-primary:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .btn-secondary {
      background: var(--bg-card);
      border: 1px solid var(--border-light);
      color: var(--text-main);
    }

    .btn-ghost-danger {
      background: transparent;
      border: 1px solid rgba(239, 68, 68, 0.35);
      color: var(--danger);
    }

    .btn-danger-outline {
      background: transparent;
      border: 1px solid var(--danger);
      color: var(--danger);
    }

    .btn-danger-outline:hover {
      background: var(--danger-bg);
    }

    @media (max-width: 860px) {
      .settings-page {
        padding: 18px 16px;
      }
      .settings-shell {
        grid-template-columns: 1fr;
      }
      .settings-nav {
        position: static;
        flex-direction: row;
        overflow-x: auto;
      }
      .nav-item {
        width: auto;
        white-space: nowrap;
      }
      .form-grid-2, .theme-options-grid {
        grid-template-columns: 1fr;
      }
    }
  `]
})
export class SettingsComponent implements OnInit {
  private api = inject(ApiService);
  auth = inject(AuthService);
  private toast = inject(ToastService);
  prefsService = inject(PreferencesService);
  private cdr = inject(ChangeDetectorRef);

  activeSection: SettingsSection = 'organization';
  sampleDate = new Date();
  accentPresets = ['#ff4500', '#2563eb', '#059669', '#9333ea', '#e11d48'];

  orgLoading = signal(true);
  showQrModal = signal(false);
  publicCatalogUrl = '';
  savingOrg = signal(false);
  uploadingLogo = signal(false);
  savingPrefs = signal(false);
  changingPassword = signal(false);
  users = signal<any[]>([]);
  auditLogs = signal<any[]>([]);

  inviteEmail = '';
  inviteFullName = '';
  inviteRole = 'Staff';

  orgDirty = false;
  prefsDirty = false;
  showSignOutConfirm = false;
  showCurPwd = false;
  showNewPwd = false;
  showConfirmPwd = false;

  orgForm: OrgProfileForm = {
    name: '',
    displayName: '',
    logoUrl: '',
    businessEmail: '',
    contactPhone: '',
    website: '',
    address: '',
    city: '',
    state: '',
    country: 'India',
    postalCode: '',
    primaryColor: '#ff4500',
    description: ''
  };
  orgErrors: Record<string, string> = {};

  prefsForm: UserPreferences = structuredClone(DEFAULT_USER_PREFERENCES);

  currentPassword = '';
  newPassword = '';
  confirmPassword = '';
  passwordError = '';

  ngOnInit() {
    this.loadOrganizationProfile();
    this.prefsForm = structuredClone(this.prefsService.preferences());
    this.prefsService.loadFromServer();
    if (this.isOrganizationAdmin()) {
      this.loadUsers();
      this.loadAuditLogs();
    }
  }

  loadAuditLogs() {
    this.api.getAuditLogs().subscribe({
      next: logs => this.auditLogs.set(logs),
      error: () => this.auditLogs.set([])
    });
  }

  isOrganizationAdmin(): boolean {
    const role = this.auth.currentUser()?.role;
    return role === 'Owner' || role === 'Admin';
  }

  loadUsers() {
    this.api.getUsers().subscribe({
      next: users => this.users.set(users),
      error: () => this.users.set([])
    });
  }

  inviteUser() {
    if (!this.inviteEmail.trim() || !this.inviteFullName.trim()) {
      this.toast.error('Email and full name are required.');
      return;
    }
    this.api.inviteUser({
      email: this.inviteEmail.trim(),
      fullName: this.inviteFullName.trim(),
      role: this.inviteRole
    }).subscribe({
      next: () => {
        this.toast.success('Invitation created.');
        this.inviteEmail = '';
        this.inviteFullName = '';
        this.inviteRole = 'Staff';
        this.loadUsers();
      }
    });
  }

  changeUserRole(user: any, role: string) {
    this.api.changeUserRole(user.id, role).subscribe({
      next: () => {
        user.role = role;
        this.toast.success('User role updated.');
      }
    });
  }

  setUserActive(user: any) {
    this.api.setUserActive(user.id, !user.isActive).subscribe({
      next: res => {
        user.isActive = res.isActive;
        this.toast.success(res.message);
      }
    });
  }

  private loadOrganizationProfile() {
    this.orgLoading.set(true);
    this.api.getOrganizationProfile().subscribe({
      next: res => {
        this.orgForm = {
          name: res.name || '',
          displayName: res.displayName || res.name || '',
          logoUrl: res.logoUrl || '',
          businessEmail: res.businessEmail || '',
          contactPhone: res.contactPhone || '',
          website: res.website || '',
          address: res.address || '',
          city: res.city || '',
          state: res.state || '',
          country: res.country || 'India',
          postalCode: res.postalCode || '',
          primaryColor: res.primaryColor || '#ff4500',
          description: res.description || ''
        };
        this.orgDirty = false;
        this.orgLoading.set(false);
        const slug = (res as any).slug || this.auth.currentTenant()?.slug;
        if (slug) {
          this.publicCatalogUrl = `${window.location.origin}/public/${slug}`;
        }
        if (res.primaryColor) {
          this.prefsService.applyBrandColor(res.primaryColor);
          const currentTenant = this.auth.currentTenant();
          if (currentTenant && currentTenant.primaryColor !== res.primaryColor) {
            this.auth.switchTenant({ ...currentTenant, primaryColor: res.primaryColor });
          }
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.orgForm.name = this.auth.currentTenant()?.name || '';
        this.orgForm.displayName = this.orgForm.name;
        this.orgForm.logoUrl = this.auth.currentTenant()?.logoUrl || '';
        this.orgLoading.set(false);
        const slug = this.auth.currentTenant()?.slug;
        if (slug) {
          this.publicCatalogUrl = `${window.location.origin}/public/${slug}`;
        }
        this.cdr.markForCheck();
      }
    });
  }

  markOrgDirty() {
    this.orgDirty = true;
    this.orgErrors = {};
  }

  markPrefsDirty() {
    this.prefsDirty = true;
  }

  setTheme(theme: 'dark' | 'light' | 'system') {
    this.prefsForm.theme = theme;
    this.prefsDirty = true;
    this.prefsService.applyTheme(this.prefsForm);
  }

  setAccentColor(color: string) {
    this.prefsForm.accentColor = color;
    this.prefsDirty = true;
    this.prefsService.applyTheme(this.prefsForm);
  }

  onRegionalPreviewChange() {
    this.prefsDirty = true;
    this.prefsService.preferences.set(structuredClone(this.prefsForm));
  }

  onLogoSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.uploadingLogo.set(true);
    this.api.uploadFile(file, 'logos').subscribe({
      next: res => {
        this.orgForm.logoUrl = res.fileUrl;
        this.logoLoadFailed = false;
        this.orgDirty = true;
        this.uploadingLogo.set(false);
        this.toast.success('Organization logo uploaded.');
        this.cdr.markForCheck();
      },
      error: err => {
        this.uploadingLogo.set(false);
        this.toast.error(err?.error?.message || 'Failed to upload logo.');
        this.cdr.markForCheck();
      }
    });
  }

  logoLoadFailed = false;

  get effectiveLogoPreviewUrl(): string {
    const raw = (this.orgForm.logoUrl || '').trim();
    if (!raw || raw === '/assets/v4journey-logo.png' || this.logoLoadFailed) {
      return '';
    }
    return this.resolveAssetUrl(raw);
  }

  removeLogo() {
    this.orgForm.logoUrl = '';
    this.logoLoadFailed = false;
    this.orgDirty = true;
  }

  resolveAssetUrl(url?: string): string {
    return this.api.resolveAssetUrl(url);
  }

  getOrgInitial(): string {
    return (this.orgForm.name || 'V').charAt(0).toUpperCase();
  }

  getUserInitial(): string {
    return (this.auth.currentUser()?.fullName || 'U').charAt(0).toUpperCase();
  }

  copyCatalogUrl() {
    if (!this.publicCatalogUrl) return;
    navigator.clipboard.writeText(this.publicCatalogUrl);
    this.toast.success('Public catalog URL copied to clipboard.');
  }

  saveOrganization() {
    const errors: Record<string, string> = {};
    if (!this.orgForm.name.trim()) {
      errors['name'] = 'Organization / Travel Agency Name is required.';
    }
    if (this.orgForm.businessEmail.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(this.orgForm.businessEmail.trim())) {
      errors['businessEmail'] = 'Please enter a valid business email address.';
    }
    if (this.orgForm.contactPhone.trim() && !/^[\+\d][\d\s\-\(\)]{6,20}$/.test(this.orgForm.contactPhone.trim())) {
      errors['contactPhone'] = 'Please enter a valid contact phone number.';
    }
    this.orgErrors = errors;
    if (Object.keys(errors).length > 0) {
      this.toast.error(Object.values(errors)[0]);
      return;
    }

    this.savingOrg.set(true);
    this.api.updateOrganizationProfile(this.orgForm).subscribe({
      next: res => {
        this.orgDirty = false;
        this.savingOrg.set(false);
        if (res?.tenant) {
          this.auth.switchTenant({
            ...res.tenant,
            primaryColor: res.tenant.primaryColor || this.orgForm.primaryColor
          });
        }
        this.prefsService.applyBrandColor(this.orgForm.primaryColor);
        this.prefsForm.accentColor = this.orgForm.primaryColor;
        this.toast.success('Organization profile saved.');
        this.cdr.markForCheck();
      },
      error: err => {
        this.savingOrg.set(false);
        this.toast.error(err?.error?.message || 'Failed to save organization profile.');
        this.cdr.markForCheck();
      }
    });
  }

  savePreferences() {
    this.savingPrefs.set(true);
    this.prefsService.savePreferences(structuredClone(this.prefsForm)).subscribe({
      next: saved => {
        this.prefsForm = structuredClone(saved);
        this.prefsDirty = false;
        this.savingPrefs.set(false);
        this.toast.success('Preferences saved.');
        this.cdr.markForCheck();
      },
      error: err => {
        this.savingPrefs.set(false);
        this.toast.error(err?.error?.message || 'Failed to save preferences.');
        this.cdr.markForCheck();
      }
    });
  }

  submitChangePassword() {
    this.passwordError = '';
    if (!this.currentPassword || !this.newPassword || !this.confirmPassword) {
      this.passwordError = 'Please fill in all password fields.';
      return;
    }
    if (this.newPassword.length < 6) {
      this.passwordError = 'New password must be at least 6 characters long.';
      return;
    }
    if (this.newPassword !== this.confirmPassword) {
      this.passwordError = 'New password and confirmation do not match.';
      return;
    }

    this.changingPassword.set(true);
    this.auth.changePassword({
      currentPassword: this.currentPassword,
      newPassword: this.newPassword
    }).subscribe({
      next: () => {
        this.changingPassword.set(false);
        this.currentPassword = '';
        this.newPassword = '';
        this.confirmPassword = '';
        this.toast.success('Password updated successfully.');
        this.cdr.markForCheck();
      },
      error: err => {
        this.changingPassword.set(false);
        this.passwordError = err?.error?.message || 'Failed to update password.';
        this.toast.error(this.passwordError);
        this.cdr.markForCheck();
      }
    });
  }

  confirmSignOut() {
    this.showSignOutConfirm = false;
    this.auth.logout();
  }
}
