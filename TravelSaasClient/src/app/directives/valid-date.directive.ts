import { Directive, ElementRef, HostListener, Input, OnDestroy, Renderer2, inject } from '@angular/core';
import { validateDateValue } from '../utils/date.util';

@Directive({
  selector: 'input[appValidDate]',
  standalone: true
})
export class ValidDateDirective implements OnDestroy {
  private el = inject(ElementRef<HTMLInputElement>);
  private renderer = inject(Renderer2);

  @Input() dateLabel = 'date';
  @Input() dateRequired = false;
  @Input() dateNotInFuture = false;
  @Input() dateNotInPast = false;
  @Input() dateMin = '';
  @Input() dateMax = '';
  @Input() set dateExternalError(val: string) {
    this._externalError = val || '';
    if (this._externalError || this.interacted) {
      this.evaluate(!!this._externalError);
    }
  }

  private _externalError = '';
  private interacted = false;
  private errorEl: HTMLElement | null = null;

  @HostListener('input')
  onInput() {
    this.interacted = true;
    this.evaluate();
  }

  @HostListener('change')
  onChange() {
    this.interacted = true;
    this.evaluate();
  }

  @HostListener('blur')
  onBlur() {
    this.interacted = true;
    this.evaluate();
  }

  public evaluate(forceShow = false): string | null {
    const input = this.el.nativeElement;
    if (!this.interacted && !forceShow) return null;

    let err: string | null = null;
    if (input.validity?.badInput) {
      err = `Please enter a valid calendar ${this.dateLabel}.`;
    } else {
      const isDateTime = input.type === 'datetime-local';
      err = validateDateValue(input.value, {
        required: this.dateRequired,
        isDateTime,
        notInFuture: this.dateNotInFuture,
        notInPast: this.dateNotInPast,
        minIso: this.dateMin ? this.dateMin.slice(0, 10) : undefined,
        maxIso: this.dateMax ? this.dateMax.slice(0, 10) : undefined,
        label: this.dateLabel
      });
    }
    if (!err && this._externalError) {
      err = this._externalError;
    }

    if (err) {
      this.renderer.addClass(input, 'global-date-invalid');
      this.showError(err);
    } else {
      this.renderer.removeClass(input, 'global-date-invalid');
      this.clearError();
    }
    return err;
  }

  private showError(msg: string) {
    const parent = this.el.nativeElement.parentElement;
    if (!parent) return;
    if (!this.errorEl) {
      this.errorEl = this.renderer.createElement('span');
      this.renderer.addClass(this.errorEl, 'global-date-error');
      this.renderer.insertBefore(parent, this.errorEl, this.el.nativeElement.nextSibling);
    }
    this.errorEl!.textContent = msg;
  }

  private clearError() {
    if (this.errorEl && this.errorEl.parentElement) {
      this.renderer.removeChild(this.errorEl.parentElement, this.errorEl);
    }
    this.errorEl = null;
  }

  ngOnDestroy() {
    this.clearError();
  }
}
