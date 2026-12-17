import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-super-admin',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="sa-page">
      <div class="sa-header">
        <div>
          <span class="sa-eyebrow">PLATFORM CONSOLE</span>
          <h1>SuperAdmin Agency Management</h1>
          <p class="sa-sub">Onboard, monitor, suspend, and manage paying travel agencies on V4Journey</p>
        </div>
        <button class="btn-primary" (click)="openCreateModal()">+ Onboard Agency</button>
      </div>

      <!-- Platform Overview KPIs -->
      <div class="kpi-grid" *ngIf="overview()">
        <div class="kpi-card">
          <span class="kpi-label">Total Agencies</span>
          <strong class="kpi-val">{{ overview().totalAgencies }}</strong>
          <span class="kpi-meta">{{ overview().activeAgencies }} Active · {{ overview().trialAgencies }} Trial · {{ overview().suspendedAgencies }} Suspended</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Total Trips</span>
          <strong class="kpi-val">{{ overview().totalTrips }}</strong>
          <span class="kpi-meta">Across all agencies</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Total Travellers</span>
          <strong class="kpi-val">{{ overview().totalTravellers }}</strong>
          <span class="kpi-meta">{{ overview().totalUsers }} agency users</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Platform Collections</span>
          <strong class="kpi-val text-success">₹{{ overview().totalCollectedRevenue | number:'1.0-0' }}</strong>
          <span class="kpi-meta">Verified traveller payments</span>
        </div>
      </div>

      <!-- Agencies Table -->
      <div class="table-card">
        <div class="table-toolbar">
          <h2>Travel Agencies ({{ agencies().length }})</h2>
          <input
            type="text"
            class="search-input"
            placeholder="Search agency name, slug, or owner email..."
            [ngModel]="searchTerm()"
            (ngModelChange)="searchTerm.set($event)"
          />
        </div>

        <div *ngIf="loading()" class="state-box">Loading agencies...</div>
        <div *ngIf="!loading() && filteredAgencies().length === 0" class="state-box">No agencies found.</div>

        <div class="table-scroll" *ngIf="!loading() && filteredAgencies().length > 0">
          <table class="sa-table">
            <thead>
              <tr>
                <th>Agency</th>
                <th>Plan & Billing</th>
                <th>Status</th>
                <th>Primary Owner</th>
                <th>Usage</th>
                <th>Collected</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let a of filteredAgencies()">
                <td>
                  <div class="agency-name">{{ a.name }}</div>
                  <div class="agency-slug">{{ a.slug }}</div>
                </td>
                <td>
                  <span class="plan-pill">{{ a.planName }}</span>
                  <div class="billing-note" *ngIf="a.billingNotes">{{ a.billingNotes }}</div>
                </td>
                <td>
                  <span class="status-badge" [ngClass]="'st-' + a.status.toLowerCase()">{{ a.status }}</span>
                </td>
                <td>
                  <div>{{ a.ownerName || '—' }}</div>
                  <div class="agency-slug">{{ a.ownerEmail || a.businessEmail || '—' }}</div>
                </td>
                <td>
                  <span class="usage-text">{{ a.tripCount }} trips · {{ a.travellerCount }} pax · {{ a.userCount }} users</span>
                </td>
                <td class="text-success">₹{{ a.collectedRevenue | number:'1.0-0' }}</td>
                <td>
                  <div class="action-row">
                    <button class="btn-sm" (click)="openUsersModal(a)">Users</button>
                    <button class="btn-sm" (click)="openEditModal(a)">Edit</button>
                    <button
                      class="btn-sm btn-impersonate"
                      [disabled]="!a.isActive || a.userCount === 0"
                      (click)="impersonate(a)"
                      title="Switch into agency workspace as Owner"
                    >
                      Impersonate
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Onboard Agency Modal -->
      <div class="modal-backdrop" *ngIf="showCreateModal()">
        <div class="modal-card">
          <div class="modal-header">
            <h3>Onboard New Travel Agency</h3>
            <button class="close-btn" (click)="showCreateModal.set(false)">✕</button>
          </div>
          <div class="modal-body">
            <div class="form-grid">
              <div class="form-group">
                <label>Agency Name *</label>
                <input type="text" [(ngModel)]="createForm.name" placeholder="e.g. Horizon Trails Pvt Ltd" />
              </div>
              <div class="form-group">
                <label>Workspace Slug</label>
                <input type="text" [(ngModel)]="createForm.slug" placeholder="auto-generated if blank" />
              </div>
              <div class="form-group">
                <label>Status</label>
                <select [(ngModel)]="createForm.status">
                  <option value="Active">Active</option>
                  <option value="Trial">Trial</option>
                  <option value="Suspended">Suspended</option>
                </select>
              </div>
              <div class="form-group">
                <label>Plan</label>
                <select [(ngModel)]="createForm.planName">
                  <option value="Starter">Starter</option>
                  <option value="Standard">Standard</option>
                  <option value="Pro">Pro</option>
                  <option value="Enterprise">Enterprise</option>
                </select>
              </div>
              <div class="form-group">
                <label>Owner Full Name *</label>
                <input type="text" [(ngModel)]="createForm.ownerName" placeholder="e.g. Arjun Nair" />
              </div>
              <div class="form-group">
                <label>Owner Login Email *</label>
                <input type="email" [(ngModel)]="createForm.ownerEmail" placeholder="owner@agency.com" />
              </div>
              <div class="form-group">
                <label>Initial Owner Password *</label>
                <input type="password" [(ngModel)]="createForm.ownerPassword" placeholder="Minimum 8 characters" />
              </div>
              <div class="form-group">
                <label>Contact Phone</label>
                <input type="text" [(ngModel)]="createForm.contactPhone" placeholder="+91 ..." />
              </div>
            </div>
            <div class="form-group full">
              <label>Billing / Onboarding Notes</label>
              <input type="text" [(ngModel)]="createForm.billingNotes" placeholder="e.g. ₹4,999/mo paid via UPI" />
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn-secondary" (click)="showCreateModal.set(false)">Cancel</button>
            <button class="btn-primary" [disabled]="saving()" (click)="submitCreateAgency()">
              {{ saving() ? 'Creating...' : 'Create Agency' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Edit Agency Modal -->
      <div class="modal-backdrop" *ngIf="showEditModal()">
        <div class="modal-card">
          <div class="modal-header">
            <h3>Edit Agency — {{ editingAgency()?.name }}</h3>
            <button class="close-btn" (click)="showEditModal.set(false)">✕</button>
          </div>
          <div class="modal-body">
            <div class="form-grid">
              <div class="form-group">
                <label>Agency Name</label>
                <input type="text" [(ngModel)]="editForm.name" />
              </div>
              <div class="form-group">
                <label>Account Status</label>
                <select [(ngModel)]="editForm.status">
                  <option value="Active">Active</option>
                  <option value="Trial">Trial</option>
                  <option value="Suspended">Suspended (Blocks Login & API)</option>
                </select>
              </div>
              <div class="form-group">
                <label>Plan</label>
                <select [(ngModel)]="editForm.planName">
                  <option value="Starter">Starter</option>
                  <option value="Standard">Standard</option>
                  <option value="Pro">Pro</option>
                  <option value="Enterprise">Enterprise</option>
                </select>
              </div>
              <div class="form-group">
                <label>Business Email</label>
                <input type="email" [(ngModel)]="editForm.businessEmail" />
              </div>
              <div class="form-group">
                <label>Contact Phone</label>
                <input type="text" [(ngModel)]="editForm.contactPhone" />
              </div>
              <div class="form-group">
                <label>Billing Notes</label>
                <input type="text" [(ngModel)]="editForm.billingNotes" />
              </div>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn-secondary" (click)="showEditModal.set(false)">Cancel</button>
            <button class="btn-primary" [disabled]="saving()" (click)="submitEditAgency()">
              {{ saving() ? 'Saving...' : 'Save Changes' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Agency Users Modal -->
      <div class="modal-backdrop" *ngIf="showUsersModal()">
        <div class="modal-card modal-lg">
          <div class="modal-header">
            <h3>Users — {{ selectedAgency()?.name }}</h3>
            <button class="close-btn" (click)="showUsersModal.set(false)">✕</button>
          </div>
          <div class="modal-body">
            <div class="users-list">
              <div class="user-row" *ngFor="let u of agencyUsers()">
                <div>
                  <strong>{{ u.fullName }}</strong>
                  <div class="agency-slug">{{ u.email }} · <span class="plan-pill">{{ u.role }}</span></div>
                </div>
                <div class="action-row">
                  <span class="status-badge" [ngClass]="u.isActive ? 'st-active' : 'st-suspended'">
                    {{ u.isActive ? 'Active' : 'Disabled' }}
                  </span>
                  <button class="btn-sm" (click)="toggleUserActive(u)">
                    {{ u.isActive ? 'Disable' : 'Enable' }}
                  </button>
                  <button class="btn-sm" (click)="startPasswordReset(u)">Reset Password</button>
                </div>
              </div>
            </div>

            <div class="reset-box" *ngIf="resetTargetUser()">
              <h4>Reset Password for {{ resetTargetUser().email }}</h4>
              <div class="action-row">
                <input type="password" [(ngModel)]="resetPasswordValue" placeholder="New password (min 8 chars)" />
                <button class="btn-primary" (click)="submitPasswordReset()">Update Password</button>
                <button class="btn-secondary" (click)="resetTargetUser.set(null)">Cancel</button>
              </div>
            </div>

            <div class="add-user-box">
              <h4>Add User to {{ selectedAgency()?.name }}</h4>
              <div class="form-grid">
                <input type="text" [(ngModel)]="newUserForm.fullName" placeholder="Full Name" />
                <input type="email" [(ngModel)]="newUserForm.email" placeholder="Email" />
                <select [(ngModel)]="newUserForm.role">
                  <option value="Owner">Owner</option>
                  <option value="Admin">Admin</option>
                  <option value="Manager">Manager</option>
                  <option value="Staff">Staff</option>
                  <option value="Viewer">Viewer</option>
                </select>
                <input type="password" [(ngModel)]="newUserForm.password" placeholder="Password (min 8 chars)" />
              </div>
              <button class="btn-primary" style="margin-top:10px" (click)="submitAddAgencyUser()">+ Add User</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .sa-page { max-width: 1360px; margin: 0 auto; padding: 28px 24px; color: #f4f4f8; }
    .sa-header { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; margin-bottom: 24px; flex-wrap: wrap; }
    .sa-eyebrow { font-size: 11px; letter-spacing: 0.12em; color: var(--primary, #ff4500); font-weight: 700; }
    .sa-header h1 { margin: 4px 0; font-size: 26px; font-weight: 700; }
    .sa-sub { margin: 0; color: #9ca3af; font-size: 14px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .kpi-card { background: #14141c; border: 1px solid #1f1f2a; border-radius: 12px; padding: 18px; display: flex; flex-direction: column; gap: 6px; }
    .kpi-label { font-size: 12px; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.06em; }
    .kpi-val { font-size: 28px; font-weight: 700; }
    .kpi-meta { font-size: 12px; color: #8b8fa3; }
    .text-success { color: #22c55e; }
    .table-card { background: #14141c; border: 1px solid #1f1f2a; border-radius: 12px; padding: 20px; }
    .table-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }
    .table-toolbar h2 { margin: 0; font-size: 16px; }
    .search-input { background: #0d0d12; border: 1px solid #262635; border-radius: 8px; padding: 9px 12px; color: #fff; min-width: 260px; }
    .table-scroll { overflow-x: auto; }
    .sa-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .sa-table th { text-align: left; padding: 10px 12px; color: #9ca3af; font-weight: 600; border-bottom: 1px solid #232332; }
    .sa-table td { padding: 12px; border-bottom: 1px solid #1c1c27; vertical-align: middle; }
    .agency-name { font-weight: 600; color: #fff; }
    .agency-slug { font-size: 12px; color: #8b8fa3; }
    .billing-note { font-size: 11px; color: #9ca3af; margin-top: 4px; }
    .plan-pill { background: var(--primary-light, rgba(255, 69, 0, 0.14)); color: var(--primary, #ff4500); padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; }
    .status-badge { padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 600; }
    .st-active { background: rgba(34, 197, 94, 0.15); color: #4ade80; }
    .st-trial { background: rgba(59, 130, 246, 0.15); color: #60a5fa; }
    .st-suspended { background: rgba(239, 68, 68, 0.15); color: #f87171; }
    .action-row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
    .btn-primary { background: var(--primary, #ff4500); color: #fff; border: none; border-radius: 8px; padding: 9px 16px; font-weight: 600; cursor: pointer; }
    .btn-secondary { background: #232332; color: #e5e7eb; border: 1px solid #323246; border-radius: 8px; padding: 8px 14px; cursor: pointer; }
    .btn-sm { background: #1e1e2b; color: #e5e7eb; border: 1px solid #2e2e40; border-radius: 6px; padding: 5px 10px; font-size: 12px; cursor: pointer; }
    .btn-impersonate { background: var(--primary-light, rgba(255, 69, 0, 0.15)); border-color: color-mix(in srgb, var(--primary, #ff4500) 40%, transparent); color: var(--primary, #ff4500); }
    .btn-sm:disabled { opacity: 0.4; cursor: not-allowed; }
    .state-box { padding: 28px; text-align: center; color: #9ca3af; }
    .modal-backdrop { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.72); display: flex; align-items: center; justify-content: center; z-index: 900; padding: 16px; }
    .modal-card { background: #14141c; border: 1px solid #262635; border-radius: 14px; width: 100%; max-width: 620px; max-height: 90vh; overflow-y: auto; }
    .modal-card.modal-lg { max-width: 720px; }
    .modal-header { display: flex; justify-content: space-between; align-items: center; padding: 16px 20px; border-bottom: 1px solid #222230; }
    .modal-header h3 { margin: 0; font-size: 17px; }
    .close-btn { background: none; border: none; color: #9ca3af; font-size: 18px; cursor: pointer; }
    .modal-body { padding: 18px 20px; }
    .modal-footer { display: flex; justify-content: flex-end; gap: 10px; padding: 14px 20px; border-top: 1px solid #222230; }
    .form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .form-group { display: flex; flex-direction: column; gap: 6px; }
    .form-group.full { margin-top: 12px; }
    .form-group label { font-size: 12px; color: #9ca3af; }
    input, select { background: #0d0d12; border: 1px solid #282838; border-radius: 8px; padding: 9px 10px; color: #fff; font-size: 13px; }
    .users-list { display: flex; flex-direction: column; gap: 10px; margin-bottom: 16px; }
    .user-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; background: #0d0d12; padding: 10px 12px; border-radius: 8px; border: 1px solid #222230; flex-wrap: wrap; }
    .reset-box, .add-user-box { background: #0d0d12; border: 1px solid #252536; border-radius: 10px; padding: 14px; margin-top: 12px; }
    .reset-box h4, .add-user-box h4 { margin: 0 0 10px; font-size: 14px; }
    @media (max-width: 640px) { .form-grid { grid-template-columns: 1fr; } }
  `]
})
export class SuperAdminComponent implements OnInit {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private toast = inject(ToastService);
  private router = inject(Router);

  overview = signal<any>(null);
  agencies = signal<any[]>([]);
  loading = signal(true);
  saving = signal(false);
  searchTerm = signal('');

  showCreateModal = signal(false);
  showEditModal = signal(false);
  showUsersModal = signal(false);
  editingAgency = signal<any>(null);
  selectedAgency = signal<any>(null);
  agencyUsers = signal<any[]>([]);
  resetTargetUser = signal<any>(null);
  resetPasswordValue = '';

  createForm = {
    name: '',
    slug: '',
    status: 'Active',
    planName: 'Standard',
    billingNotes: '',
    businessEmail: '',
    contactPhone: '',
    ownerName: '',
    ownerEmail: '',
    ownerPassword: ''
  };

  editForm = {
    name: '',
    status: 'Active',
    planName: 'Standard',
    billingNotes: '',
    businessEmail: '',
    contactPhone: ''
  };

  newUserForm = {
    fullName: '',
    email: '',
    role: 'Manager',
    password: ''
  };

  ngOnInit() {
    this.loadData();
  }

  loadData() {
    this.loading.set(true);
    this.api.getSuperAdminOverview().subscribe({
      next: res => this.overview.set(res),
      error: () => {}
    });
    this.api.getSuperAdminAgencies().subscribe({
      next: res => {
        this.agencies.set(res || []);
        this.loading.set(false);
      },
      error: err => {
        this.loading.set(false);
        this.toast.error(err?.error?.message || 'Failed to load agencies.');
      }
    });
  }

  filteredAgencies() {
    const q = this.searchTerm().trim().toLowerCase();
    if (!q) return this.agencies();
    return this.agencies().filter(a =>
      (a.name || '').toLowerCase().includes(q) ||
      (a.slug || '').toLowerCase().includes(q) ||
      (a.ownerEmail || '').toLowerCase().includes(q)
    );
  }

  openCreateModal() {
    this.createForm = {
      name: '', slug: '', status: 'Active', planName: 'Standard',
      billingNotes: '', businessEmail: '', contactPhone: '',
      ownerName: '', ownerEmail: '', ownerPassword: ''
    };
    this.showCreateModal.set(true);
  }

  submitCreateAgency() {
    this.saving.set(true);
    this.api.createSuperAdminAgency(this.createForm).subscribe({
      next: () => {
        this.saving.set(false);
        this.showCreateModal.set(false);
        this.toast.success('Agency onboarded successfully.');
        this.loadData();
      },
      error: err => {
        this.saving.set(false);
        this.toast.error(err?.error?.message || 'Failed to onboard agency.');
      }
    });
  }

  openEditModal(a: any) {
    this.editingAgency.set(a);
    this.editForm = {
      name: a.name || '',
      status: a.status || 'Active',
      planName: a.planName || 'Standard',
      billingNotes: a.billingNotes || '',
      businessEmail: a.businessEmail || '',
      contactPhone: a.contactPhone || ''
    };
    this.showEditModal.set(true);
  }

  submitEditAgency() {
    const a = this.editingAgency();
    if (!a) return;
    this.saving.set(true);
    this.api.updateSuperAdminAgency(a.id, this.editForm).subscribe({
      next: () => {
        this.saving.set(false);
        this.showEditModal.set(false);
        this.toast.success('Agency updated.');
        this.loadData();
      },
      error: err => {
        this.saving.set(false);
        this.toast.error(err?.error?.message || 'Failed to update agency.');
      }
    });
  }

  openUsersModal(a: any) {
    this.selectedAgency.set(a);
    this.resetTargetUser.set(null);
    this.newUserForm = { fullName: '', email: '', role: 'Manager', password: '' };
    this.showUsersModal.set(true);
    this.loadAgencyUsers(a.id);
  }

  loadAgencyUsers(agencyId: string) {
    this.api.getSuperAdminAgencyUsers(agencyId).subscribe({
      next: users => this.agencyUsers.set(users || []),
      error: () => this.toast.error('Failed to load agency users.')
    });
  }

  toggleUserActive(u: any) {
    const a = this.selectedAgency();
    if (!a) return;
    this.api.upsertSuperAdminAgencyUser(a.id, { userId: u.id, isActive: !u.isActive }).subscribe({
      next: () => {
        this.toast.success('User status updated.');
        this.loadAgencyUsers(a.id);
      },
      error: err => this.toast.error(err?.error?.message || 'Failed to update user.')
    });
  }

  startPasswordReset(u: any) {
    this.resetTargetUser.set(u);
    this.resetPasswordValue = '';
  }

  submitPasswordReset() {
    const a = this.selectedAgency();
    const u = this.resetTargetUser();
    if (!a || !u) return;
    this.api.upsertSuperAdminAgencyUser(a.id, { userId: u.id, password: this.resetPasswordValue }).subscribe({
      next: () => {
        this.toast.success(`Password updated for ${u.email}.`);
        this.resetTargetUser.set(null);
      },
      error: err => this.toast.error(err?.error?.message || 'Failed to reset password.')
    });
  }

  submitAddAgencyUser() {
    const a = this.selectedAgency();
    if (!a) return;
    this.api.upsertSuperAdminAgencyUser(a.id, this.newUserForm).subscribe({
      next: () => {
        this.toast.success('User added to agency.');
        this.newUserForm = { fullName: '', email: '', role: 'Manager', password: '' };
        this.loadAgencyUsers(a.id);
        this.loadData();
      },
      error: err => this.toast.error(err?.error?.message || 'Failed to add user.')
    });
  }

  impersonate(a: any) {
    this.api.impersonateAgency(a.id).subscribe({
      next: res => {
        this.auth.startImpersonation(res);
        this.toast.success(`Switched into ${a.name} (${res.user?.role}).`);
        this.router.navigate(['/dashboard']);
      },
      error: err => this.toast.error(err?.error?.message || 'Unable to impersonate agency.')
    });
  }
}
