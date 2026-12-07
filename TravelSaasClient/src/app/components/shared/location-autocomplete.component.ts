import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  Output,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { PlaceSuggestion } from '../../models/models';
import { extractOriginCity, isPlaceInsideOrigin } from '../../utils/location.util';

@Component({
  selector: 'app-location-autocomplete',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="loc-ac-wrap">
      <div *ngIf="selectedChip" class="loc-chip">
        <div class="loc-chip-text">
          <strong>📍 {{ selectedChip.placeName }}</strong>
          <small>{{ selectedChip.formattedAddress }}</small>
        </div>
        <button type="button" class="loc-chip-clear" (click)="clearSelection()" title="Clear location">✕</button>
      </div>

      <ng-container *ngIf="!selectedChip">
        <input
          [id]="inputId || null"
          type="text"
          [ngModel]="value"
          (ngModelChange)="onTextChange($event)"
          (focus)="onFocus()"
          (blur)="onBlur()"
          [placeholder]="placeholder"
          [class.global-date-invalid]="!!errorMsg"
          autocomplete="off"
        />
        <div
          class="loc-ac-dropdown"
          *ngIf="dropdownOpen && (loading || searchError || suggestions.length > 0 || (value.trim().length >= 2 && searched))"
        >
          <div class="loc-ac-state" *ngIf="loading">Searching live locations...</div>
          <div class="loc-ac-state error" *ngIf="!loading && searchError">{{ searchError }}</div>
          <div class="loc-ac-state" *ngIf="!loading && !searchError && suggestions.length === 0 && searched">
            {{ restrictToOrigin ? ('No locations found inside ' + originCityLabel() + '.') : 'No matching places found.' }}
          </div>
          <button
            type="button"
            class="loc-ac-item"
            [class.outside-origin]="restrictToOrigin && !isInside(s)"
            *ngFor="let s of suggestions"
            (mousedown)="$event.preventDefault(); selectSuggestion(s)"
          >
            <div class="loc-item-head">
              <strong>{{ s.placeName }}</strong>
              <span class="outside-tag" *ngIf="restrictToOrigin && !isInside(s)">Outside {{ originCityLabel() }}</span>
            </div>
            <small>{{ s.formattedAddress }}</small>
          </button>
        </div>
      </ng-container>

      <span class="global-date-error" *ngIf="errorMsg">{{ errorMsg }}</span>
    </div>
  `,
  styles: [`
    .loc-ac-wrap {
      position: relative;
      display: flex;
      flex-direction: column;
      width: 100%;
    }
    .loc-ac-wrap input {
      width: 100%;
    }
    .loc-ac-dropdown {
      position: absolute;
      top: calc(100% + 4px);
      left: 0;
      right: 0;
      z-index: 1200;
      background: #1a1b26;
      border: 1px solid #32344a;
      border-radius: 10px;
      max-height: 220px;
      overflow-y: auto;
      box-shadow: 0 12px 28px rgba(0, 0, 0, 0.55);
    }
    .loc-ac-state {
      padding: 10px 12px;
      font-size: 0.8rem;
      color: #9ca3af;
    }
    .loc-ac-state.error {
      color: #f87171;
    }
    .loc-ac-item {
      width: 100%;
      text-align: left;
      background: transparent;
      border: none;
      border-bottom: 1px solid #262738;
      padding: 9px 12px;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 2px;
      color: #f3f4f6;
    }
    .loc-ac-item:last-child {
      border-bottom: none;
    }
    .loc-ac-item:hover {
      background: rgba(255, 115, 0, 0.12);
    }
    .loc-ac-item.outside-origin {
      opacity: 0.65;
    }
    .loc-item-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .loc-ac-item strong {
      font-size: 0.84rem;
      font-weight: 600;
      color: #f3f4f6;
    }
    .loc-ac-item small {
      font-size: 0.74rem;
      color: #9ca3af;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .outside-tag {
      font-size: 0.68rem;
      color: #fca5a5;
      background: rgba(239, 68, 68, 0.15);
      border: 1px solid rgba(239, 68, 68, 0.35);
      border-radius: 999px;
      padding: 1px 6px;
      flex-shrink: 0;
    }
    .loc-chip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      background: rgba(255, 115, 0, 0.08);
      border: 1px solid rgba(255, 115, 0, 0.35);
    }
    .loc-chip-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .loc-chip-text strong {
      font-size: 0.84rem;
      color: #f3f4f6;
    }
    .loc-chip-text small {
      font-size: 0.73rem;
      color: #9ca3af;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .loc-chip-clear {
      background: transparent;
      border: none;
      color: #9ca3af;
      cursor: pointer;
      font-size: 0.85rem;
      padding: 2px 6px;
      border-radius: 6px;
    }
    .loc-chip-clear:hover {
      color: #fff;
      background: rgba(255, 255, 255, 0.1);
    }
  `]
})
export class LocationAutocompleteComponent implements OnDestroy {
  private api = inject(ApiService);
  private cdr = inject(ChangeDetectorRef);
  private hostEl = inject(ElementRef<HTMLElement>);

  @Input() inputId = '';
  @Input() placeholder = 'Type city, station, landmark...';
  @Input() value = '';
  @Input() bias = '';
  @Input() restrictToOrigin = '';
  @Input() showChipOnSelect = false;

  @Output() valueChange = new EventEmitter<string>();
  @Output() placeSelected = new EventEmitter<PlaceSuggestion | null>();
  @Output() validChange = new EventEmitter<boolean>();

  suggestions: PlaceSuggestion[] = [];
  selectedChip: PlaceSuggestion | null = null;
  loading = false;
  searched = false;
  dropdownOpen = false;
  searchError = '';
  errorMsg = '';

  private timer: any;

  originCityLabel(): string {
    return extractOriginCity(this.restrictToOrigin) || 'origin';
  }

  isInside(s: PlaceSuggestion): boolean {
    return isPlaceInsideOrigin(s, this.restrictToOrigin);
  }

  @HostListener('document:click', ['$event'])
  onDocClick(event: MouseEvent) {
    if (!this.hostEl.nativeElement.contains(event.target as Node)) {
      this.dropdownOpen = false;
      this.cdr.markForCheck();
    }
  }

  onFocus() {
    if (this.suggestions.length > 0 || this.searched) {
      this.dropdownOpen = true;
    }
  }

  onBlur() {
    setTimeout(() => {
      if (this.restrictToOrigin && this.value.trim() && !isPlaceInsideOrigin(this.value, this.restrictToOrigin)) {
        this.errorMsg = `Location must be inside ${this.originCityLabel()}. Outside locations are not allowed.`;
        this.validChange.emit(false);
        this.cdr.markForCheck();
      }
    }, 150);
  }

  onTextChange(next: string) {
    this.value = next;
    this.valueChange.emit(next);
    this.errorMsg = '';
    this.searchError = '';
    this.validChange.emit(true);

    clearTimeout(this.timer);
    const trimmed = (next || '').trim();
    if (trimmed.length < 2) {
      this.suggestions = [];
      this.searched = false;
      this.dropdownOpen = false;
      this.loading = false;
      this.cdr.markForCheck();
      return;
    }

    this.dropdownOpen = true;
    this.loading = true;
    this.cdr.markForCheck();

    this.timer = setTimeout(() => {
      const biasVal = (this.restrictToOrigin || this.bias || '').trim();
      const q = biasVal && !trimmed.toLowerCase().includes(biasVal.split(',')[0].trim().toLowerCase())
        ? `${trimmed} ${biasVal.split(',')[0].trim()}`
        : trimmed;
      this.api.autocompletePlaces(q).subscribe({
        next: res => {
          this.suggestions = res?.suggestions || [];
          this.searched = true;
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.suggestions = [];
          this.searched = true;
          this.loading = false;
          this.searchError = 'Unable to fetch live locations right now.';
          this.cdr.markForCheck();
        }
      });
    }, 250);
  }

  selectSuggestion(s: PlaceSuggestion) {
    const apply = (resolved: PlaceSuggestion) => {
      if (this.restrictToOrigin && !isPlaceInsideOrigin(resolved, this.restrictToOrigin)) {
        this.errorMsg = `Location must be inside ${this.originCityLabel()}. Outside locations are not allowed.`;
        this.validChange.emit(false);
        this.dropdownOpen = false;
        this.cdr.markForCheck();
        return;
      }

      const displayVal = resolved.placeName || resolved.formattedAddress;
      this.value = this.showChipOnSelect ? (resolved.formattedAddress || resolved.placeName) : displayVal;
      if (this.showChipOnSelect) {
        this.selectedChip = resolved;
      }
      this.errorMsg = '';
      this.dropdownOpen = false;
      this.suggestions = [];
      this.valueChange.emit(this.value);
      this.placeSelected.emit(resolved);
      this.validChange.emit(true);
      this.cdr.markForCheck();
    };

    if ((s.latitude === null || s.latitude === undefined) && s.placeId) {
      this.api.getPlaceDetails(s.placeId).subscribe({
        next: res => apply(res.place || s),
        error: () => apply(s)
      });
    } else {
      apply(s);
    }
  }

  clearSelection() {
    this.selectedChip = null;
    this.value = '';
    this.errorMsg = '';
    this.suggestions = [];
    this.searched = false;
    this.valueChange.emit('');
    this.placeSelected.emit(null);
    this.validChange.emit(true);
    this.cdr.markForCheck();
  }

  ngOnDestroy() {
    clearTimeout(this.timer);
  }
}
