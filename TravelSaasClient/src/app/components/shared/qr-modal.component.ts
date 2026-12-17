import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import * as QRCode from 'qrcode';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-qr-modal',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="qr-backdrop" *ngIf="isOpen" (click)="close()">
      <div class="qr-dialog" (click)="$event.stopPropagation()">
        <div class="qr-dialog-header">
          <div>
            <h3>{{ title || 'Share QR Code' }}</h3>
            <p *ngIf="subtitle">{{ subtitle }}</p>
          </div>
          <button type="button" class="qr-close" (click)="close()">✕</button>
        </div>

        <div class="qr-printable-card" [style.borderColor]="brandColor || '#ff4500'">
          <div class="qr-brand-row">
            <img *ngIf="validLogoUrl()" [src]="validLogoUrl()" alt="Logo" class="qr-logo" (error)="logoFailed.set(true)" />
            <div *ngIf="!validLogoUrl()" class="qr-logo-fallback" [style.background]="brandColor || '#ff4500'">
              {{ (agencyName || 'V').charAt(0).toUpperCase() }}
            </div>
            <div class="qr-brand-info">
              <strong class="qr-agency-name">{{ agencyName || 'V4Journey' }}</strong>
              <span class="qr-card-sub">{{ title || 'Scan to View & Book' }}</span>
            </div>
          </div>

          <div class="qr-image-wrap">
            <img *ngIf="qrDataUrl()" [src]="qrDataUrl()" alt="QR Code" class="qr-img" />
            <div *ngIf="!qrDataUrl()" class="qr-loading">Generating QR...</div>
          </div>

          <div class="qr-url-caption">{{ url }}</div>
        </div>

        <div class="qr-actions">
          <button type="button" class="btn-qr-secondary" (click)="copyLink()">Copy Link</button>
          <button type="button" class="btn-qr-primary" [disabled]="!qrDataUrl()" (click)="downloadPng()">
            Download PNG (512×512)
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .qr-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.75); display: flex; align-items: center; justify-content: center; z-index: 1200; padding: 16px; }
    .qr-dialog { background: #14141c; border: 1px solid #262635; border-radius: 14px; width: 100%; max-width: 420px; padding: 20px; color: #f4f4f8; }
    .qr-dialog-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
    .qr-dialog-header h3 { margin: 0; font-size: 17px; }
    .qr-dialog-header p { margin: 4px 0 0; font-size: 12px; color: #9ca3af; }
    .qr-close { background: none; border: none; color: #9ca3af; font-size: 18px; cursor: pointer; }
    .qr-printable-card { background: #ffffff; color: #0d0d12; border-radius: 12px; border: 3px solid var(--primary, #ff4500); padding: 18px; text-align: center; }
    .qr-brand-row { display: flex; align-items: center; justify-content: center; gap: 10px; margin-bottom: 12px; }
    .qr-logo { width: 38px; height: 38px; border-radius: 8px; object-fit: cover; border: 1px solid #e5e7eb; }
    .qr-logo-fallback { width: 38px; height: 38px; border-radius: 8px; color: #fff; font-weight: 700; font-size: 18px; display: flex; align-items: center; justify-content: center; }
    .qr-brand-info { text-align: left; }
    .qr-agency-name { display: block; font-size: 15px; color: #0d0d12; }
    .qr-card-sub { display: block; font-size: 11px; color: #4b5563; }
    .qr-image-wrap { display: flex; justify-content: center; align-items: center; min-height: 240px; }
    .qr-img { width: 240px; height: 240px; display: block; }
    .qr-loading { color: #6b7280; font-size: 13px; }
    .qr-url-caption { margin-top: 10px; font-size: 10px; color: #4b5563; word-break: break-all; }
    .qr-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; }
    .btn-qr-secondary { background: #232332; color: #e5e7eb; border: 1px solid #323246; border-radius: 8px; padding: 9px 14px; font-size: 13px; font-weight: 600; cursor: pointer; }
    .btn-qr-primary { background: var(--primary, #ff4500); color: #fff; border: none; border-radius: 8px; padding: 9px 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
    .btn-qr-primary:disabled { opacity: 0.5; cursor: not-allowed; }
  `]
})
export class QrModalComponent implements OnChanges {
  private toast = inject(ToastService);

  @Input() isOpen = false;
  @Input() title = '';
  @Input() subtitle = '';
  @Input() url = '';
  @Input() agencyName = 'V4Journey';
  @Input() logoUrl = '';
  @Input() brandColor = '#ff4500';
  @Input() fileName = 'v4journey-qr';

  @Output() closed = new EventEmitter<void>();

  qrDataUrl = signal('');
  logoFailed = signal(false);

  validLogoUrl(): string {
    if (this.logoFailed() || !this.logoUrl || this.logoUrl === '/assets/v4journey-logo.png') {
      return '';
    }
    return this.logoUrl;
  }

  ngOnChanges(changes: SimpleChanges) {
    if ((changes['isOpen'] || changes['url']) && this.isOpen && this.url) {
      this.logoFailed.set(false);
      this.generateQr();
    }
  }

  private async generateQr() {
    try {
      const dataUrl = await QRCode.toDataURL(this.url, {
        width: 512,
        margin: 2,
        color: { dark: '#0d0d12', light: '#ffffff' }
      });
      this.qrDataUrl.set(dataUrl);
    } catch {
      this.toast.error('Failed to generate QR code.');
    }
  }

  copyLink() {
    if (!this.url) return;
    navigator.clipboard.writeText(this.url);
    this.toast.success('Link copied to clipboard.');
  }

  downloadPng() {
    const dataUrl = this.qrDataUrl();
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${this.fileName || 'v4journey-qr'}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    this.toast.success('QR code PNG downloaded.');
  }

  close() {
    this.closed.emit();
  }
}
