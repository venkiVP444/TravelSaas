import { Injectable, inject, signal } from '@angular/core';
import { NotificationPreferences, PreferencesService } from './preferences.service';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

@Injectable({
  providedIn: 'root'
})
export class ToastService {
  private prefs = inject(PreferencesService);
  toasts = signal<ToastMessage[]>([]);
  private counter = 0;

  show(type: 'success' | 'error' | 'info', message: string, durationMs = 3500, category?: keyof NotificationPreferences) {
    if (category && !this.prefs.shouldShowNotification(category)) {
      return;
    }
    if (type !== 'error' && !this.prefs.preferences().notifications.inAppEnabled) {
      return;
    }
    const id = ++this.counter;
    this.toasts.update(current => [...current, { id, type, message }]);

    setTimeout(() => {
      this.dismiss(id);
    }, durationMs);
  }

  success(message: string) {
    this.show('success', message);
  }

  error(message: string) {
    this.show('error', message);
  }

  info(message: string) {
    this.show('info', message);
  }

  dismiss(id: number) {
    this.toasts.update(current => current.filter(t => t.id !== id));
  }
}

