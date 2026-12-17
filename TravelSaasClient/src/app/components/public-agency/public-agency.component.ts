import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ApiService } from '../../services/api.service';
import { QrModalComponent } from '../shared/qr-modal.component';

@Component({
  selector: 'app-public-agency',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, QrModalComponent],
  template: `
    <div class="storefront" [style.--brand-color]="agency()?.primaryColor || '#ff4500'">
      <div *ngIf="loading()" class="state-screen">Loading travel catalog...</div>
      <div *ngIf="!loading() && error()" class="state-screen">
        <h2>Storefront Unavailable</h2>
        <p>{{ error() }}</p>
      </div>

      <ng-container *ngIf="!loading() && !error() && agency()">
        <!-- Branded Header -->
        <header class="sf-header">
          <div class="sf-header-inner">
            <div class="sf-brand">
              <img *ngIf="effectiveLogoUrl()" [src]="effectiveLogoUrl()" (error)="logoFailed.set(true)" alt="Logo" class="sf-logo" />
              <div *ngIf="!effectiveLogoUrl()" class="sf-logo-mark">{{ (agency().name || 'V').charAt(0).toUpperCase() }}</div>
              <div>
                <h1>{{ agency().name }}</h1>
                <p *ngIf="agency().description">{{ agency().description }}</p>
                <div class="sf-contact-pills">
                  <span *ngIf="agency().businessEmail">✉ {{ agency().businessEmail }}</span>
                  <span *ngIf="agency().contactPhone">📞 {{ agency().contactPhone }}</span>
                </div>
              </div>
            </div>

            <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
              <button type="button" class="btn-qr-sf" (click)="showQrModal.set(true)">QR Code</button>
              <a [href]="whatsappShareUrl()" target="_blank" rel="noopener noreferrer" class="btn-wa">
                Share Catalog on WhatsApp
              </a>
            </div>
          </div>
        </header>

        <!-- Search & Category Filter Bar -->
        <main class="sf-main">
          <div class="sf-toolbar">
            <input
              type="text"
              class="sf-search"
              placeholder="Search destination, trip name, or origin..."
              [ngModel]="searchTerm()"
              (ngModelChange)="searchTerm.set($event)"
            />
            <div class="cat-pills">
              <button
                class="cat-pill"
                [class.active]="selectedCategory() === 'All'"
                (click)="selectedCategory.set('All')"
              >
                All ({{ trips().length }})
              </button>
              <button
                *ngFor="let cat of categories()"
                class="cat-pill"
                [class.active]="selectedCategory() === cat"
                (click)="selectedCategory.set(cat)"
              >
                {{ cat }}
              </button>
            </div>
          </div>

          <div *ngIf="filteredTrips().length === 0" class="empty-catalog">
            <h3>No upcoming published trips found</h3>
            <p>Check back soon for new tour packages from {{ agency().name }}.</p>
          </div>

          <div class="trips-grid" *ngIf="filteredTrips().length > 0">
            <article class="trip-card" *ngFor="let t of filteredTrips()">
              <div class="card-thumb">
                <img *ngIf="t.thumbnailUrl" [src]="api.resolveAssetUrl(t.thumbnailUrl)" [alt]="t.name" />
                <div *ngIf="!t.thumbnailUrl" class="thumb-placeholder">✈ {{ t.destination }}</div>
                <span class="cat-tag">{{ t.category }}</span>
                <span class="token-tag" *ngIf="t.allowTokenPayment && t.tokenAmount > 0">
                  Book with ₹{{ t.tokenAmount | number }} Token
                </span>
              </div>

              <div class="card-body">
                <div class="route-line">{{ t.origin }} → {{ t.destination }}</div>
                <h2 class="trip-title">{{ t.name }}</h2>
                <div class="meta-row">
                  <span>📅 {{ t.startDateTime | date:'dd MMM yyyy' }} – {{ t.endDateTime | date:'dd MMM yyyy' }}</span>
                  <span>⏱ {{ t.duration }}</span>
                </div>
                <div class="seats-row">
                  <span>💺 {{ t.isUnlimitedSeats ? 'Unlimited seats' : (t.availableSeats + ' seats left') }}</span>
                </div>

                <div class="card-footer">
                  <div>
                    <span class="price-lbl">Starting from</span>
                    <strong class="price-val">₹{{ t.adultPrice | number }}</strong>
                  </div>
                  <a [routerLink]="['/public/trips', t.publicSlug]" class="btn-book">
                    View & Book →
                  </a>
                </div>
              </div>
            </article>
          </div>
        </main>

        <app-qr-modal
          [isOpen]="showQrModal()"
          [title]="agency().name + ' — Trip Catalog'"
          [subtitle]="'Scan to browse & book upcoming tours'"
          [url]="currentUrl()"
          [agencyName]="agency().name"
          [logoUrl]="effectiveLogoUrl()"
          [brandColor]="agency().primaryColor || '#ff4500'"
          [fileName]="(agency().slug || 'agency') + '-catalog-qr'"
          (closed)="showQrModal.set(false)"
        ></app-qr-modal>
      </ng-container>
    </div>
  `,
  styles: [`
    .storefront { min-height: 100vh; background: #0d0d12; color: #f4f4f8; --brand-color: #ff4500; }
    .state-screen { max-width: 540px; margin: 120px auto; text-align: center; padding: 24px; color: #9ca3af; }
    .sf-header { background: #13131b; border-bottom: 1px solid #222230; padding: 24px 20px; }
    .sf-header-inner { max-width: 1200px; margin: 0 auto; display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }
    .sf-brand { display: flex; align-items: center; gap: 16px; }
    .sf-logo { width: 56px; height: 56px; border-radius: 12px; object-fit: cover; border: 1px solid #2a2a38; }
    .sf-logo-mark { width: 56px; height: 56px; border-radius: 12px; background: var(--brand-color); color: #fff; font-size: 24px; font-weight: 700; display: flex; align-items: center; justify-content: center; }
    .sf-brand h1 { margin: 0; font-size: 22px; font-weight: 700; }
    .sf-brand p { margin: 4px 0 0; color: #9ca3af; font-size: 13px; max-width: 560px; }
    .sf-contact-pills { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 6px; font-size: 12px; color: #cbd5e1; }
    .btn-wa { background: #16a34a; color: #fff; text-decoration: none; padding: 10px 16px; border-radius: 9px; font-size: 13px; font-weight: 600; white-space: nowrap; }
    .btn-qr-sf { background: #1e1e2b; color: #f4f4f8; border: 1px solid #2e2e40; padding: 10px 14px; border-radius: 9px; font-size: 13px; font-weight: 600; cursor: pointer; }
    .sf-main { max-width: 1200px; margin: 0 auto; padding: 24px 20px 60px; }
    .sf-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 14px; flex-wrap: wrap; margin-bottom: 24px; }
    .sf-search { background: #14141c; border: 1px solid #272736; border-radius: 9px; padding: 10px 14px; color: #fff; min-width: 260px; flex: 1; max-width: 400px; }
    .cat-pills { display: flex; gap: 8px; flex-wrap: wrap; }
    .cat-pill { background: #16161f; border: 1px solid #282838; color: #cbd5e1; border-radius: 999px; padding: 7px 14px; font-size: 12px; cursor: pointer; }
    .cat-pill.active { background: var(--brand-color); border-color: var(--brand-color); color: #fff; font-weight: 600; }
    .trips-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 20px; }
    .trip-card { background: #14141c; border: 1px solid #222230; border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; }
    .card-thumb { position: relative; height: 185px; background: #1b1b26; }
    .card-thumb img { width: 100%; height: 100%; object-fit: cover; }
    .thumb-placeholder { height: 100%; display: flex; align-items: center; justify-content: center; color: #9ca3af; font-weight: 600; }
    .cat-tag { position: absolute; top: 12px; left: 12px; background: rgba(13,13,18,0.82); color: #fff; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 600; }
    .token-tag { position: absolute; bottom: 10px; left: 12px; background: var(--brand-color); color: #fff; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }
    .card-body { padding: 16px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
    .route-line { font-size: 12px; color: var(--brand-color); font-weight: 600; }
    .trip-title { margin: 0; font-size: 17px; font-weight: 700; }
    .meta-row, .seats-row { font-size: 12px; color: #9ca3af; display: flex; gap: 12px; flex-wrap: wrap; }
    .card-footer { margin-top: auto; padding-top: 12px; border-top: 1px solid #20202d; display: flex; justify-content: space-between; align-items: center; }
    .price-lbl { display: block; font-size: 11px; color: #9ca3af; }
    .price-val { font-size: 19px; font-weight: 700; color: #fff; }
    .btn-book { background: var(--brand-color); color: #fff; text-decoration: none; padding: 9px 14px; border-radius: 8px; font-size: 13px; font-weight: 600; }
    .empty-catalog { text-align: center; padding: 60px 20px; color: #9ca3af; }
  `]
})
export class PublicAgencyComponent implements OnInit {
  private route = inject(ActivatedRoute);
  api = inject(ApiService);

  loading = signal(true);
  error = signal('');
  agency = signal<any>(null);
  trips = signal<any[]>([]);
  searchTerm = signal('');
  selectedCategory = signal('All');
  showQrModal = signal(false);
  logoFailed = signal(false);

  effectiveLogoUrl(): string {
    const raw = (this.agency()?.logoUrl || '').trim();
    if (this.logoFailed() || !raw || raw === '/assets/v4journey-logo.png') {
      return '';
    }
    return this.api.resolveAssetUrl(raw);
  }

  currentUrl(): string {
    return window.location.href;
  }

  categories = computed(() => {
    const set = new Set<string>();
    this.trips().forEach(t => { if (t.category) set.add(t.category); });
    return Array.from(set);
  });

  filteredTrips = computed(() => {
    const q = this.searchTerm().trim().toLowerCase();
    const cat = this.selectedCategory();
    return this.trips().filter(t => {
      if (!Number.isFinite(Date.parse(t.startDateTime)) || Date.parse(t.startDateTime) <= Date.now()) return false;
      if (cat !== 'All' && t.category !== cat) return false;
      if (!q) return true;
      return (t.name || '').toLowerCase().includes(q) ||
             (t.destination || '').toLowerCase().includes(q) ||
             (t.origin || '').toLowerCase().includes(q);
    });
  });

  ngOnInit() {
    const slug = this.route.snapshot.paramMap.get('agencySlug') || '';
    this.api.getPublicAgencyCatalog(slug).subscribe({
      next: res => {
        this.agency.set(res.agency);
        this.trips.set(res.trips || []);
        this.loading.set(false);
      },
      error: err => {
        this.error.set(err?.error?.message || 'Unable to load agency catalog.');
        this.loading.set(false);
      }
    });
  }

  whatsappShareUrl(): string {
    const url = window.location.href;
    const text = `Check out upcoming tour packages from ${this.agency()?.name || 'V4Journey'}: ${url}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }
}
