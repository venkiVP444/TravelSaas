import { Component, EventEmitter, HostListener, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="modal-backdrop" *ngIf="open" (click)="onCancel()">
      <div
        class="modal-content"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="'confirm-dialog-title'"
        (click)="$event.stopPropagation()"
      >
        <div class="modal-header">
          <h3 id="confirm-dialog-title">{{ title }}</h3>
          <button type="button" class="close-x" aria-label="Close" (click)="onCancel()">✕</button>
        </div>

        <div class="modal-body">
          <p class="confirm-message">{{ message }}</p>
          <p class="warning-text" *ngIf="warningText">{{ warningText }}</p>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" (click)="onCancel()">
            {{ cancelLabel }}
          </button>
          <button
            type="button"
            class="btn"
            [ngClass]="variant === 'danger' ? 'btn-danger' : 'btn-primary'"
            (click)="onConfirm()"
          >
            {{ confirmLabel }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.72);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1100;
      backdrop-filter: blur(4px);
      padding: 16px;
    }

    .modal-content {
      background: var(--bg-modal, #181822);
      border: 1px solid var(--border-light, #323245);
      border-radius: var(--radius-lg, 14px);
      width: 100%;
      max-width: 440px;
      padding: 20px 22px;
      box-shadow: var(--shadow-lg, 0 10px 30px rgba(0, 0, 0, 0.65));
    }

    .modal-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }

    .modal-header h3 {
      font-size: 1.05rem;
      font-weight: 700;
      color: var(--text-main, #f3f3f8);
      margin: 0;
    }

    .close-x {
      background: transparent;
      border: none;
      color: var(--text-muted, #9c9cb2);
      font-size: 1.1rem;
      cursor: pointer;
      padding: 4px;
      line-height: 1;
      border-radius: 6px;
    }

    .close-x:hover {
      color: var(--text-main, #f3f3f8);
      background: rgba(255, 255, 255, 0.06);
    }

    .modal-body {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .confirm-message {
      font-size: 0.9rem;
      color: var(--text-muted, #9c9cb2);
      line-height: 1.5;
    }

    .warning-text {
      color: var(--warning, #f59e0b);
      font-size: 0.82rem;
      background: var(--warning-bg, rgba(245, 158, 11, 0.12));
      padding: 10px 12px;
      border-radius: var(--radius-sm, 6px);
      border-left: 3px solid var(--warning, #f59e0b);
      line-height: 1.45;
    }

    .modal-footer {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      margin-top: 20px;
    }

    .btn {
      padding: 8px 16px;
      border-radius: var(--radius-sm, 6px);
      font-weight: 600;
      font-size: 0.85rem;
      cursor: pointer;
      border: none;
      transition: background 0.15s ease, border-color 0.15s ease;
    }

    .btn-secondary {
      background: #242436;
      color: var(--text-main, #f3f3f8);
      border: 1px solid var(--border-light, #323245);
    }

    .btn-secondary:hover {
      background: #2e2e44;
    }

    .btn-danger {
      background: var(--danger, #ef4444);
      color: #fff;
    }

    .btn-danger:hover {
      background: #dc2626;
    }

    .btn-primary {
      background: var(--primary, #ff4500);
      color: #fff;
    }

    .btn-primary:hover {
      background: var(--primary-hover, #e03d00);
    }
  `]
})
export class ConfirmDialogComponent {
  @Input() open = false;
  @Input() title = 'Confirm Action';
  @Input() message = 'Are you sure you want to proceed?';
  @Input() warningText?: string;
  @Input() confirmLabel = 'Confirm';
  @Input() cancelLabel = 'Cancel';
  @Input() variant: 'danger' | 'warning' | 'primary' = 'danger';

  @Output() confirm = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.open) {
      this.onCancel();
    }
  }

  onConfirm() {
    this.confirm.emit();
  }

  onCancel() {
    this.cancel.emit();
  }
}
