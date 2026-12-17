import { Component, OnInit, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../services/api.service';
import { PaymentItem } from '../../models/models';

@Component({
  selector: 'app-payments',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="payments-container">
      <div class="page-header">
        <div>
          <h1 class="page-title">Payments & Financial Ledger</h1>
          <p class="page-subtitle">Unified ledger of traveller collections and team member payouts</p>
        </div>
        <div class="header-actions">
          <div class="filter-pills">
            <button
              class="pill-btn"
              [class.active]="selectedType() === ''"
              (click)="setTypeFilter('')"
            >
              All Transactions
            </button>
            <button
              class="pill-btn"
              [class.active]="selectedType() === 'TravellerPayment'"
              (click)="setTypeFilter('TravellerPayment')"
            >
              Traveller Payments
            </button>
            <button
              class="pill-btn"
              [class.active]="selectedType() === 'TeamPayout'"
              (click)="setTypeFilter('TeamPayout')"
            >
              Team Payouts
            </button>
          </div>
        </div>
      </div>

      <!-- Summary KPI Strip -->
      <div class="summary-grid">
        <div class="summary-card">
          <div class="summary-label">Traveller Collections</div>
          <div class="summary-value text-success">₹{{ totalTravellerCollected() | number:'1.0-0' }}</div>
        </div>
        <div class="summary-card">
          <div class="summary-label">Team Payouts Disbursed</div>
          <div class="summary-value text-primary">₹{{ totalTeamPayouts() | number:'1.0-0' }}</div>
        </div>
        <div class="summary-card">
          <div class="summary-label">Total Transactions</div>
          <div class="summary-value">{{ filteredPayments().length }}</div>
        </div>
      </div>

      <!-- Search -->
      <div class="toolbar">
        <input
          type="text"
          class="search-input"
          placeholder="Search by receipt #, trip, traveller, member, or payment mode..."
          [ngModel]="searchTerm()"
          (ngModelChange)="searchTerm.set($event)"
        />
      </div>

      <!-- Loading / Error / Empty / Table -->
      <div class="table-card">
        <div *ngIf="loading()" class="state-box">Loading payments ledger...</div>
        <div *ngIf="!loading() && error()" class="state-box error">{{ error() }}</div>
        <div *ngIf="!loading() && !error() && filteredPayments().length === 0" class="state-box">
          No payment transactions found matching your filter.
        </div>

        <div class="table-responsive" *ngIf="!loading() && !error() && filteredPayments().length > 0">
          <table class="payments-table">
            <thead>
              <tr>
                <th>Receipt #</th>
                <th>Type</th>
                <th>Trip</th>
                <th>Person</th>
                <th>Mode</th>
                <th>Amount</th>
                <th>Balance</th>
                <th>Status</th>
                <th>Date</th>
                <th>Receipt</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let p of filteredPayments()">
                <td class="mono">{{ p.receiptNumber || '—' }}</td>
                <td>
                  <span
                    class="type-badge"
                    [class.traveller]="p.paymentType === 'TravellerPayment'"
                    [class.team]="p.paymentType !== 'TravellerPayment'"
                  >
                    {{ p.paymentType === 'TravellerPayment' ? 'Traveller Payment' : 'Team Payout' }}
                  </span>
                </td>
                <td>
                  <a *ngIf="p.tripId" [routerLink]="['/trips', p.tripId]" class="trip-link">
                    {{ p.tripName || p.tripCode || 'View Trip' }}
                  </a>
                  <span *ngIf="!p.tripId">—</span>
                </td>
                <td>
                  <ng-container *ngIf="p.paymentType === 'TravellerPayment'">
                    {{ p.travellerName || 'Traveller' }}
                  </ng-container>
                  <ng-container *ngIf="p.paymentType !== 'TravellerPayment'">
                    <a *ngIf="p.memberId" [routerLink]="['/team', p.memberId]" class="trip-link">
                      {{ p.memberName || 'Team Member' }}
                    </a>
                    <span *ngIf="!p.memberId">{{ p.memberName || 'Team Member' }}</span>
                  </ng-container>
                </td>
                <td>{{ p.paymentMode }}</td>
                <td class="amount-cell">₹{{ p.amount | number:'1.0-0' }}</td>
                <td>₹{{ p.balance | number:'1.0-0' }}</td>
                <td>
                  <span class="status-badge" [ngClass]="p.balance > 0 ? 'partial' : p.status.toLowerCase()">
                    {{ p.balance > 0 ? 'Partial / Token' : p.status }}
                  </span>
                </td>
                <td>{{ p.paymentDate | date:'mediumDate' }}</td>
                <td>
                  <button class="btn-receipt" (click)="downloadReceipt(p)" title="Download Receipt PDF">
                    PDF
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .payments-container { max-width: 1400px; margin: 0 auto; padding: 28px 24px; }
    .page-header { display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 16px; margin-bottom: 24px; }
    .page-title { font-size: 1.75rem; font-weight: 800; color: #fff; margin: 0 0 6px; }
    .page-subtitle { color: var(--text-dim, #94a3b8); font-size: 0.9rem; margin: 0; }
    .filter-pills { display: flex; gap: 8px; flex-wrap: wrap; }
    .pill-btn { background: #14141d; border: 1px solid var(--border-color, #272738); color: #cbd5e1; padding: 8px 16px; border-radius: 999px; cursor: pointer; font-weight: 600; font-size: 0.85rem; transition: all 0.15s; }
    .pill-btn:hover { border-color: var(--primary, #6366f1); color: #fff; }
    .pill-btn.active { background: var(--primary, #6366f1); border-color: var(--primary, #6366f1); color: #fff; }
    .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 20px; }
    .summary-card { background: #14141d; border: 1px solid var(--border-color, #272738); border-radius: 12px; padding: 18px 20px; }
    .summary-label { font-size: 0.8rem; color: var(--text-dim, #94a3b8); margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.04em; }
    .summary-value { font-size: 1.65rem; font-weight: 800; color: #fff; }
    .text-success { color: #34d399; }
    .text-primary { color: #818cf8; }
    .toolbar { margin-bottom: 16px; }
    .search-input { width: 100%; max-width: 460px; background: #14141d; border: 1px solid var(--border-color, #272738); border-radius: 8px; padding: 10px 14px; color: #fff; font-size: 0.9rem; }
    .table-card { background: #14141d; border: 1px solid var(--border-color, #272738); border-radius: 14px; overflow: hidden; }
    .table-responsive { overflow-x: auto; }
    .payments-table { width: 100%; border-collapse: collapse; text-align: left; }
    .payments-table th { padding: 14px 16px; font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-dim, #94a3b8); border-bottom: 1px solid var(--border-color, #272738); background: #111119; }
    .payments-table td { padding: 14px 16px; border-bottom: 1px solid #1e1e2b; font-size: 0.88rem; color: #e2e8f0; }
    .payments-table tr:hover td { background: rgba(99, 102, 241, 0.04); }
    .mono { font-family: monospace; font-size: 0.83rem; color: #cbd5e1; }
    .amount-cell { font-weight: 700; color: #fff; }
    .trip-link { color: #818cf8; text-decoration: none; font-weight: 600; }
    .trip-link:hover { text-decoration: underline; }
    .type-badge { padding: 4px 10px; border-radius: 999px; font-size: 0.75rem; font-weight: 600; }
    .type-badge.traveller { background: rgba(16, 185, 129, 0.15); color: #34d399; }
    .type-badge.team { background: rgba(99, 102, 241, 0.15); color: #818cf8; }
    .status-badge { padding: 3px 9px; border-radius: 6px; font-size: 0.75rem; font-weight: 600; background: #1e293b; color: #cbd5e1; }
    .status-badge.paid, .status-badge.completed { background: rgba(16, 185, 129, 0.15); color: #34d399; }
    .status-badge.partial, .status-badge.pending { background: rgba(245, 158, 11, 0.15); color: #fbbf24; }
    .state-box { padding: 48px 20px; text-align: center; color: var(--text-dim, #94a3b8); }
    .state-box.error { color: #f87171; }
    .status-badge.partial { background: rgba(245, 158, 11, 0.16); color: #fbbf24; }
    .btn-receipt { background: #1e1e2b; color: #e5e7eb; border: 1px solid #2e2e40; border-radius: 6px; padding: 4px 10px; font-size: 11px; cursor: pointer; }
  `]
})
export class PaymentsComponent implements OnInit {
  payments = signal<PaymentItem[]>([]);
  loading = signal<boolean>(true);
  error = signal<string>('');
  selectedType = signal<string>('');
  searchTerm = signal<string>('');

  filteredPayments = computed(() => {
    const q = this.searchTerm().trim().toLowerCase();
    const type = this.selectedType();
    return this.payments().filter(p => {
      if (type && (p.paymentType || 'TeamPayout') !== type) return false;
      if (!q) return true;
      return (
        (p.receiptNumber || '').toLowerCase().includes(q) ||
        (p.tripName || '').toLowerCase().includes(q) ||
        (p.tripCode || '').toLowerCase().includes(q) ||
        (p.travellerName || '').toLowerCase().includes(q) ||
        (p.memberName || '').toLowerCase().includes(q) ||
        (p.paymentMode || '').toLowerCase().includes(q)
      );
    });
  });

  totalTravellerCollected = computed(() =>
    this.payments()
      .filter(p => p.paymentType === 'TravellerPayment')
      .reduce((acc, p) => acc + (p.amount || 0), 0)
  );

  totalTeamPayouts = computed(() =>
    this.payments()
      .filter(p => p.paymentType !== 'TravellerPayment')
      .reduce((acc, p) => acc + (p.amount || 0), 0)
  );

  constructor(private api: ApiService) {}

  ngOnInit() {
    this.loadPayments();
  }

  setTypeFilter(type: string) {
    this.selectedType.set(type);
  }

  loadPayments() {
    this.loading.set(true);
    this.error.set('');
    this.api.getPayments().subscribe({
      next: (data) => {
        this.payments.set(data || []);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.message || 'Failed to load payments ledger');
        this.loading.set(false);
      }
    });
  }

  downloadReceipt(p: PaymentItem) {
    this.api.downloadPaymentReceipt(p.id).subscribe({
      next: (blob: Blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${p.receiptNumber || 'receipt'}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
      }
    });
  }
}
