import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { ApiService } from '../../services/api.service';
import { DashboardStats } from '../../models/models';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    <div class="dashboard-page">
      <!-- Welcome Header -->
      <div class="page-header">
        <div>
          <h1 class="page-title">Executive Dashboard</h1>
          <p class="page-subtitle">Real-time overview of your fleet, bookings, revenue, and travel operations</p>
        </div>
        <div class="header-actions">
          <a routerLink="/trips/create" class="btn btn-primary">+ Create New Trip</a>
        </div>
      </div>

      <!-- 4 Core Metric KPI Cards -->
      <div class="kpi-grid">
        <!-- Total Trips Card -->
        <div class="kpi-card clickable" (click)="navigateToTrips('all')">
          <div class="kpi-header">
            <span class="kpi-label">Total Trips</span>
            <span class="kpi-icon trips-icon" aria-hidden="true">✈</span>
          </div>
          <div class="kpi-value">{{ stats()?.totalTrips ?? 0 }}</div>
          <div class="kpi-footer">
            <span class="kpi-trend positive">Active &amp; completed tours</span>
            <span class="kpi-link">View all →</span>
          </div>
        </div>

        <!-- Upcoming Trips Card -->
        <div class="kpi-card highlight-card clickable" (click)="navigateToTrips('Upcoming')">
          <div class="kpi-header">
            <span class="kpi-label">Upcoming Trips</span>
            <span class="kpi-icon upcoming-icon" aria-hidden="true">📅</span>
          </div>
          <div class="kpi-value text-primary">{{ stats()?.upcomingTrips ?? 0 }}</div>
          <div class="kpi-footer">
            <span class="kpi-trend">Scheduled departures</span>
            <span class="kpi-link">Filter list →</span>
          </div>
        </div>

        <!-- Revenue Card (read-only) -->
        <div class="kpi-card">
          <div class="kpi-header">
            <span class="kpi-label">Booking Value Estimate</span>
            <span class="kpi-icon revenue-icon" aria-hidden="true">₹</span>
          </div>
          <div class="kpi-value text-success">
            ₹{{ (stats()?.totalRevenue ?? 0) | number:'1.0-0' }}
          </div>
          <div class="kpi-footer">
            <span class="kpi-trend positive">Estimated from seats × listed price; not collections</span>
          </div>
        </div>

        <!-- Total Travellers Card -->
        <div class="kpi-card clickable" (click)="navigateToTrips('Active')">
          <div class="kpi-header">
            <span class="kpi-label">Active Travellers</span>
            <span class="kpi-icon traveller-icon" aria-hidden="true">👥</span>
          </div>
          <div class="kpi-value">{{ stats()?.totalTravellers ?? 0 }}</div>
          <div class="kpi-footer">
            <span class="kpi-trend">Booked passenger seats</span>
            <span class="kpi-link">View trips →</span>
          </div>
        </div>
      </div>

      <!-- Secondary Operational Metrics Grid -->
      <div class="secondary-section-header">
        <h2 class="section-heading">Operational Metrics</h2>
      </div>
      <div class="secondary-grid">
        <a class="stat-box" routerLink="/trips">
          <div class="stat-box-top">
            <span class="stat-badge" aria-hidden="true">🛣</span>
            <span class="stat-title">Active / In-Progress Trips</span>
            <span class="stat-arrow" aria-hidden="true">→</span>
          </div>
          <div class="stat-number">{{ stats()?.activeTrips ?? 0 }}</div>
          <div class="stat-caption">Currently executing on the road</div>
        </a>

        <a class="stat-box" routerLink="/trips">
          <div class="stat-box-top">
            <span class="stat-badge" aria-hidden="true">⏳</span>
            <span class="stat-title">Pending Booking Requests</span>
            <span class="stat-arrow" aria-hidden="true">→</span>
          </div>
          <div class="stat-number" [class.text-primary]="(stats()?.pendingBookingRequests ?? 0) > 0">{{ stats()?.pendingBookingRequests ?? 0 }}</div>
          <div class="stat-caption">Public bookings awaiting payment confirmation</div>
        </a>

        <a class="stat-box" routerLink="/payments">
          <div class="stat-box-top">
            <span class="stat-badge warn" aria-hidden="true">₹</span>
            <span class="stat-title">Outstanding Traveller Balances</span>
            <span class="stat-arrow" aria-hidden="true">→</span>
          </div>
          <div class="stat-number text-warning">₹{{ (stats()?.outstandingTravellerBalances ?? 0) | number:'1.0-0' }}</div>
          <div class="stat-caption">Receivables due from confirmed travellers</div>
        </a>

        <a class="stat-box" routerLink="/payments">
          <div class="stat-box-top">
            <span class="stat-badge success" aria-hidden="true">✓</span>
            <span class="stat-title">Actual Collected Revenue</span>
            <span class="stat-arrow" aria-hidden="true">→</span>
          </div>
          <div class="stat-number text-success">₹{{ (stats()?.actualCollected ?? 0) | number:'1.0-0' }}</div>
          <div class="stat-caption">Successful payment records only</div>
        </a>

        <a class="stat-box" routerLink="/payments">
          <div class="stat-box-top">
            <span class="stat-badge" aria-hidden="true">📉</span>
            <span class="stat-title">Actual Trip Expenses</span>
            <span class="stat-arrow" aria-hidden="true">→</span>
          </div>
          <div class="stat-number">₹{{ (stats()?.actualExpenses ?? 0) | number:'1.0-0' }}</div>
          <div class="stat-caption">Recorded operational costs</div>
        </a>

        <a class="stat-box" routerLink="/resources">
          <div class="stat-box-top">
            <span class="stat-badge" aria-hidden="true">🚗</span>
            <span class="stat-title">Active Resources &amp; Partners</span>
            <span class="stat-arrow" aria-hidden="true">→</span>
          </div>
          <div class="stat-number">{{ stats()?.activeResources ?? 0 }}</div>
          <div class="stat-caption">Vehicles, Hotels, Restaurants &amp; Lodges</div>
        </a>

        <a class="stat-box" routerLink="/team">
          <div class="stat-box-top">
            <span class="stat-badge" aria-hidden="true">👥</span>
            <span class="stat-title">Team Members</span>
            <span class="stat-arrow" aria-hidden="true">→</span>
          </div>
          <div class="stat-number">{{ stats()?.totalTeamMembers ?? 0 }}</div>
          <div class="stat-caption">Drivers, Guiders, Helpers &amp; Staff</div>
        </a>
      </div>

      <!-- Operations & Activity Feeds -->
      <div class="bottom-grid">
        <!-- Recent Activity Feed -->
        <div class="content-card">
          <div class="card-header">
            <h2 class="card-title">Live Operational Audit Feed</h2>
            <span class="live-pill">● Real-time</span>
          </div>
          <div class="activity-list">
            <div *ngFor="let log of stats()?.recentActivities" class="activity-item">
              <div class="activity-icon" [ngClass]="log.action.toLowerCase()">
                {{ log.action === 'Create' ? '✚' : log.action === 'Publish' ? '🌐' : '✎' }}
              </div>
              <div class="activity-details">
                <p class="activity-desc">{{ log.description }}</p>
                <div class="activity-meta">
                  <span>{{ log.userName }}</span>
                  <span>•</span>
                  <span>{{ log.timestamp | date:'short' }}</span>
                </div>
              </div>
            </div>
            <div *ngIf="!stats()?.recentActivities?.length" class="empty-state">
              No recent audit activity found.
            </div>
          </div>
        </div>

        <!-- Quick Access Shortcuts -->
        <div class="content-card">
          <div class="card-header">
            <h2 class="card-title">Quick Actions</h2>
          </div>
          <div class="shortcuts-list">
            <a routerLink="/trips/create" class="shortcut-item">
              <div class="shortcut-icon">🚀</div>
              <div>
                <div class="shortcut-title">Create New Trip</div>
                <div class="shortcut-subtitle">Plan itinerary, configure seats, set margins & publish</div>
              </div>
            </a>

            <a routerLink="/resources" class="shortcut-item">
              <div class="shortcut-icon">🚗</div>
              <div>
                <div class="shortcut-title">Own & Partners Resource Hub</div>
                <div class="shortcut-subtitle">Manage Vehicles, Hotels, Restaurants, and partner terms</div>
              </div>
            </a>

            <a routerLink="/team" class="shortcut-item">
              <div class="shortcut-icon">👥</div>
              <div>
                <div class="shortcut-title">Team Rosters & Payroll</div>
                <div class="shortcut-subtitle">Manage Guiders, Drivers, and track trip payouts</div>
              </div>
            </a>

            <a routerLink="/payments" class="shortcut-item">
              <div class="shortcut-icon">💳</div>
              <div>
                <div class="shortcut-title">Payments & Financial Ledger</div>
                <div class="shortcut-subtitle">Track traveller payments, balances & team payouts</div>
              </div>
            </a>

            <a routerLink="/settings" class="shortcut-item">
              <div class="shortcut-icon">⚙️</div>
              <div>
                <div class="shortcut-title">Dynamic Custom Fields</div>
                <div class="shortcut-subtitle">Configure passport, emergency contacts, or new resource schemas</div>
              </div>
            </a>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .dashboard-page {
      padding: 28px 32px 40px;
      max-width: 1440px;
      margin: 0 auto;
    }

    .page-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 24px;
      flex-wrap: wrap;
    }

    .page-title {
      font-size: 1.6rem;
      font-weight: 800;
      color: var(--text-main, #fff);
      line-height: 1.25;
      margin: 0;
    }

    .page-subtitle {
      font-size: 0.88rem;
      color: var(--text-muted);
      margin: 6px 0 0;
      line-height: 1.45;
    }

    .header-actions {
      display: flex;
      align-items: center;
      flex-shrink: 0;
    }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 18px;
      margin-bottom: 28px;
    }

    .kpi-card {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      padding: 20px 22px;
      transition: background 0.2s ease, border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-width: 0;
      height: 100%;
    }

    .kpi-card.clickable {
      cursor: pointer;
    }

    .kpi-card.clickable:hover {
      background: var(--bg-card-hover);
      border-color: var(--border-light);
      transform: translateY(-2px);
      box-shadow: var(--shadow-md);
    }

    .highlight-card {
      border-left: 3px solid var(--primary);
    }

    .kpi-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }

    .kpi-label {
      font-size: 0.78rem;
      font-weight: 700;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .kpi-icon {
      font-size: 1rem;
      width: 34px;
      height: 34px;
      border-radius: var(--radius-sm);
      display: flex;
      align-items: center;
      justify-content: center;
      background: #1e1e2b;
      flex-shrink: 0;
    }

    .kpi-value {
      font-size: clamp(1.65rem, 2.2vw, 2.05rem);
      font-weight: 800;
      color: var(--text-main, #fff);
      margin-bottom: 16px;
      letter-spacing: -0.02em;
      line-height: 1.15;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .text-primary {
      color: var(--primary) !important;
    }

    .text-success {
      color: var(--success) !important;
    }

    .text-warning {
      color: #f59e0b !important;
    }

    .kpi-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 0.78rem;
      border-top: 1px solid var(--border-color, #1f1f2d);
      padding-top: 12px;
      margin-top: auto;
    }

    .kpi-trend {
      color: var(--text-dim);
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .kpi-trend.positive {
      color: #34d399;
    }

    .kpi-link {
      color: var(--primary);
      font-weight: 600;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .secondary-section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 14px;
    }

    .section-heading {
      font-size: 0.96rem;
      font-weight: 700;
      color: var(--text-main, #fff);
      letter-spacing: -0.01em;
      margin: 0;
    }

    .secondary-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
      margin-bottom: 28px;
    }

    .stat-box {
      background: var(--bg-card, #14141d);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 10px;
      min-width: 0;
      height: 100%;
      text-decoration: none;
      color: inherit;
      cursor: pointer;
      transition: background 0.2s ease, border-color 0.2s ease, transform 0.2s ease;
    }

    .stat-box:hover {
      background: var(--bg-card-hover);
      border-color: var(--border-light);
      transform: translateY(-2px);
    }

    .stat-box-top {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .stat-badge {
      width: 32px;
      height: 32px;
      border-radius: var(--radius-sm);
      background: #20202e;
      color: #d4d4e2;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 0.92rem;
      font-weight: 700;
      flex-shrink: 0;
    }

    .stat-badge.success {
      background: rgba(16, 185, 129, 0.14);
      color: #34d399;
    }

    .stat-badge.warn {
      background: rgba(245, 158, 11, 0.14);
      color: #fbbf24;
    }

    .stat-title {
      flex: 1;
      min-width: 0;
      font-size: 0.88rem;
      font-weight: 600;
      color: var(--text-main, #f1f1f7);
      line-height: 1.3;
    }

    .stat-arrow {
      color: var(--primary);
      font-size: 1rem;
      font-weight: 700;
      flex-shrink: 0;
      transition: transform 0.15s ease;
    }

    .stat-box:hover .stat-arrow {
      transform: translateX(3px);
    }

    .stat-number {
      font-size: clamp(1.35rem, 1.9vw, 1.65rem);
      font-weight: 800;
      color: var(--text-main, #fff);
      line-height: 1.2;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .stat-caption {
      font-size: 0.78rem;
      color: var(--text-muted);
      line-height: 1.4;
      margin-top: auto;
    }

    .bottom-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.8fr);
      gap: 20px;
    }

    @media (max-width: 1180px) {
      .kpi-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    @media (max-width: 1024px) {
      .secondary-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .bottom-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    @media (max-width: 640px) {
      .dashboard-page {
        padding: 18px 14px 28px;
      }
      .page-header {
        flex-direction: column;
        align-items: flex-start;
      }
      .kpi-grid,
      .secondary-grid {
        grid-template-columns: minmax(0, 1fr);
        gap: 12px;
      }
      .kpi-card,
      .stat-box {
        padding: 16px;
      }
    }

    .content-card {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-md);
      padding: 22px 24px;
    }

    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 18px;
      border-bottom: 1px solid #1f1f2e;
      padding-bottom: 12px;
    }

    .card-title {
      font-size: 1.05rem;
      font-weight: 700;
      color: #fff;
    }

    .live-pill {
      font-size: 0.72rem;
      color: var(--success);
      background: var(--success-bg);
      padding: 2px 8px;
      border-radius: var(--radius-full);
      font-weight: 600;
    }

    .activity-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .activity-item {
      display: flex;
      align-items: flex-start;
      gap: 14px;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      background: #171722;
      border: 1px solid #20202d;
    }

    .activity-icon {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.85rem;
      background: #252538;
      color: #fff;
      flex-shrink: 0;
    }

    .activity-icon.create {
      background: rgba(16, 185, 129, 0.2);
      color: var(--success);
    }

    .activity-icon.publish {
      background: rgba(59, 130, 246, 0.2);
      color: var(--info);
    }

    .activity-desc {
      font-size: 0.84rem;
      color: #e2e2ec;
      font-weight: 500;
    }

    .activity-meta {
      font-size: 0.74rem;
      color: var(--text-dim);
      margin-top: 4px;
      display: flex;
      gap: 6px;
    }

    .shortcuts-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .shortcut-item {
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 14px;
      border-radius: var(--radius-sm);
      background: #171722;
      border: 1px solid #20202d;
      transition: all 0.15s ease;
    }

    .shortcut-item:hover {
      background: #1e1e2d;
      border-color: var(--border-light);
    }

    .shortcut-icon {
      font-size: 1.4rem;
    }

    .shortcut-title {
      font-size: 0.9rem;
      font-weight: 600;
      color: #fff;
    }

    .shortcut-subtitle {
      font-size: 0.78rem;
      color: var(--text-muted);
      margin-top: 2px;
    }

    .empty-state {
      padding: 30px;
      text-align: center;
      color: var(--text-dim);
      font-size: 0.86rem;
    }
  `]
})
export class DashboardComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);

  stats = signal<DashboardStats | null>(null);

  ngOnInit() {
    this.api.getDashboardStats().subscribe({
      next: data => this.stats.set(data),
      error: () => {}
    });
  }

  navigateToTrips(status: string) {
    if (status === 'all') {
      this.router.navigate(['/trips']);
    } else {
      this.router.navigate(['/trips'], { queryParams: { status } });
    }
  }
}
