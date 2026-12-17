import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { finalize } from 'rxjs';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { PlaceSuggestion, PublicRoutePoint, PublicTrip } from '../../models/models';
import { CountryCode } from 'libphonenumber-js';
import { COUNTRY_PHONE_OPTIONS, getCountryCallingPrefix, processPhoneInput } from '../../utils/phone.util';
import {
  calculateAgeFromIso,
  formatDobSlashInput,
  parseStrictDateOnly,
  todayLocalIso,
  validateDateValue
} from '../../utils/date.util';
import { extractOriginCity, isPlaceInsideOrigin } from '../../utils/location.util';

export interface BookingPassengerForm {
  fullName: string;
  dobText: string;
  foodPreference: 'Veg' | 'Non-Veg';
}

@Component({
  selector: 'app-public-trip',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="public-trip-page" [style.--primary]="trip()?.primaryColor || '#ff4500'" *ngIf="trip(); else loadingOrNotFound">
      <!-- Public Brand Banner -->
      <header class="public-nav">
        <div class="nav-container">
          <div class="brand-row">
            <div class="brand-logo">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                <path d="M12 2L2 7L12 12L22 7L12 2Z" stroke="#FF4500" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M2 17L12 22L22 17" stroke="#FF4500" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M2 12L12 17L22 12" stroke="#FF4500" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              <div class="brand-names">
                <span class="brand-title">{{ trip()?.companyName || 'V4Journey' }}</span>
              </div>
            </div>

            <div class="nav-cta-wrap">
              <span class="nav-cutoff-pill" *ngIf="trip()?.lastBookingDate">
                {{ trip()?.isBookingOpen === false ? 'Booking Closed' : 'Closes' }}: {{ trip()?.lastBookingDate | date:'dd MMM yyyy' }}
              </span>
              <button
                *ngIf="trip()?.isBookingOpen !== false"
                class="btn btn-primary"
                (click)="openBookingInquiry()"
              >
                Book / Inquire Now
              </button>
            </div>
          </div>
        </div>
      </header>

      <!-- Main Showcase Layout -->
      <main class="showcase-content">
        <!-- Booking Closed Banner ABOVE Hero Banner (Bugs 39 & 41) -->
        <div class="booking-closed-top-banner" *ngIf="trip()?.isBookingOpen === false">
          <div class="bc-left">
            <span class="bc-badge">Booking Closed</span>
            <div>
              <strong>{{ trip()?.bookingCutoffReason || 'Bookings are closed for this trip.' }}</strong>
              <span class="bc-date" *ngIf="trip()?.lastBookingDate">
                Last booking date: {{ trip()?.lastBookingDate | date:'dd MMM yyyy' }}
              </span>
            </div>
          </div>
        </div>
        <!-- Hero Section -->
        <div class="hero-card" [class.no-thumbnail]="!trip()?.thumbnailUrl">
          <div class="hero-image-box">
            <img *ngIf="trip()?.thumbnailUrl" [src]="resolveAssetUrl(trip()?.thumbnailUrl)" alt="Tour Hero" />
            <div *ngIf="!trip()?.thumbnailUrl" class="placeholder-hero">
              <span>✈️ 🌄</span>
            </div>
          </div>

          <div class="hero-details">
            <div class="category-code-row">
              <span class="badge badge-upcoming">{{ trip()?.category }}</span>
              <span class="trip-code">{{ trip()?.tripCode }}</span>
            </div>

            <h1 class="tour-title trip-title">{{ trip()?.name }}</h1>

            <div class="mobile-booking-summary">
              <div>
                <span class="h-label">From</span>
                <strong>₹{{ trip()?.adultPrice | number }}</strong>
              </div>
              <div>
                <span class="h-label">Availability</span>
                <strong>{{ trip()?.isUnlimitedSeats ? 'Open' : (trip()?.availableSeats + ' seats') }}</strong>
              </div>
              <button
                *ngIf="trip()?.isBookingOpen !== false"
                class="btn btn-primary"
                type="button"
                (click)="openBookingInquiry()"
              >
                Book / Inquire
              </button>
              <strong class="mobile-booking-closed" *ngIf="trip()?.isBookingOpen === false">Bookings closed</strong>
            </div>

            <div class="tour-highlights-grid">
              <div class="highlight-item">
                <span class="h-icon">📍</span>
                <div>
                  <span class="h-label">Route</span>
                  <strong>{{ trip()?.origin }} → {{ trip()?.destination }}</strong>
                </div>
              </div>

              <div class="highlight-item">
                <span class="h-icon">📅</span>
                <div>
                  <span class="h-label">Dates & Duration</span>
                  <strong>{{ trip()?.startDateTime | date:'dd MMM yyyy' }} - {{ trip()?.endDateTime | date:'dd MMM yyyy' }} ({{ trip()?.duration }})</strong>
                </div>
              </div>

              <div class="highlight-item">
                <span class="h-icon">🍽️</span>
                <div>
                  <span class="h-label">Food Info</span>
                  <strong>{{ trip()?.foodInfo }}</strong>
                </div>
              </div>

              <div class="highlight-item">
                <span class="h-icon">🚖</span>
                <div>
                  <span class="h-label">Pickup & Drop</span>
                  <strong>{{ trip()?.pickupDrop }}</strong>
                </div>
              </div>
            </div>

            <p class="tour-description" *ngIf="trip()?.description">
              {{ trip()?.description }}
            </p>
          </div>
        </div>

        <!-- Pricing & Seats Card -->
        <div class="package-details-row">
          <div class="pricing-card">
            <h3 class="card-heading">Package Pricing</h3>
            <div class="price-tags-grid">
              <div class="price-tag-box">
                <span class="pt-label">Adult Price</span>
                <strong class="pt-val">₹{{ trip()?.adultPrice | number }}</strong>
                <span class="pt-sub">Per person all inclusive</span>
              </div>

              <div class="price-tag-box" *ngIf="(trip()?.childPrice || 0) > 0">
                <span class="pt-label">Child Price</span>
                <strong class="pt-val">₹{{ trip()?.childPrice | number }}</strong>
                <span class="pt-sub">Below 12 years</span>
              </div>
            </div>
          </div>

          <div class="seats-card">
            <h3 class="card-heading">Availability</h3>
            <div class="seats-meter">
              <div class="seats-stats">
                <span>Available Seats:</span>
                <strong class="text-success">{{ trip()?.isUnlimitedSeats ? 'Unlimited' : (trip()?.availableSeats + ' seats remaining') }}</strong>
              </div>
              <div class="seats-progress" *ngIf="!trip()?.isUnlimitedSeats">
                <div class="progress-bar" [style.width.%]="calcSeatPercentage()"></div>
              </div>
              <span class="total-seats-hint">Total group size: {{ trip()?.isUnlimitedSeats ? 'Unlimited' : (trip()?.totalSeats + ' passengers') }}</span>
            </div>
          </div>
        </div>

        <!-- Itinerary Schedule Section -->
        <div class="itinerary-section">
          <h2 class="section-heading">Detailed Day-by-Day Itinerary</h2>

          <div class="itinerary-timeline">
            <div *ngFor="let dayGroup of groupedItinerary()" class="day-group-card">
              <div class="day-group-header">
                <span class="node-badge">Day {{ dayGroup.dayNumber }}</span>
                <span class="day-group-date" *ngIf="dayGroup.dayDate">{{ dayGroup.dayDate | date:'dd MMM yyyy' }}</span>
              </div>
              <div class="day-sub-list">
                <div *ngFor="let item of dayGroup.items" class="node-card">
                  <div class="time-loc-row">
                    <span class="node-time">⏰ {{ item.timeString }}</span>
                    <span class="node-loc" *ngIf="item.location">📍 {{ item.location }}</span>
                  </div>
                  <strong class="node-activity">{{ item.activity }}</strong>
                </div>
              </div>
            </div>

            <div *ngIf="!groupedItinerary().length" class="empty-itinerary">
              Comprehensive schedule provided upon booking confirmation.
            </div>
          </div>
        </div>

        <!-- Success Banner After Booking Submission -->
        <div class="booking-success-banner" *ngIf="bookingSuccessMessage()">
          <div class="bsb-left">
            <span class="bsb-icon">✓</span>
            <div>
              <strong>Booking request submitted successfully.</strong>
              <p>{{ bookingSuccessMessage() }}</p>
            </div>
          </div>
          <button type="button" class="bm-close" (click)="bookingSuccessMessage.set('')">✕</button>
        </div>

        <!-- Booking CTA Footer -->
        <div class="cta-banner" *ngIf="trip()?.isBookingOpen !== false; else bookingClosedBanner">
          <div>
            <h2>Ready to book your next adventure?</h2>
            <p>
              {{ trip()?.isUnlimitedSeats ? 'Unlimited seats remaining' : ((trip()?.availableSeats ?? 0) + ' seat(s) remaining') }}
              <span *ngIf="trip()?.lastBookingDate"> • Booking closes {{ trip()?.lastBookingDate | date:'dd MMM yyyy' }}</span>
            </p>
          </div>
          <button class="btn btn-primary btn-lg" (click)="openBookingInquiry()">
            Book Your Seats Now →
          </button>
        </div>

        <ng-template #bookingClosedBanner>
          <div class="cta-banner closed-banner">
            <div>
              <h2>Bookings Unavailable</h2>
              <p>{{ trip()?.bookingCutoffReason || 'This trip is no longer accepting public bookings.' }}</p>
            </div>
          </div>
        </ng-template>
      </main>

      <!-- Real Public Booking Request Modal -->
      <div class="booking-modal-backdrop" *ngIf="showBookingModal()" (click)="closeBookingModal()">
        <div class="booking-modal" (click)="$event.stopPropagation()">
          <div class="bm-header">
            <div>
              <h3>Book / Enquire — {{ trip()?.name }}</h3>
              <span class="bm-sub">{{ trip()?.isUnlimitedSeats ? 'Unlimited seats available' : ((trip()?.availableSeats ?? 0) + ' seat(s) available') }}</span>
            </div>
            <button type="button" class="bm-close" [disabled]="submittingBooking()" (click)="closeBookingModal()">✕</button>
          </div>

          <form (ngSubmit)="submitBooking()" class="bm-form-shell">
            <div class="bm-body-scroll" #modalScrollBody>
              <div *ngIf="bookingError()" class="bm-error-alert">
                <span>⚠️</span>
                <span>{{ bookingError() }}</span>
              </div>

              <!-- Contact Details -->
              <div class="bm-section-label">Primary Contact Details</div>
              <div class="bm-row">
                <div class="bm-field" [class.has-error]="fieldErrors()['contactName']">
                  <label>Contact Full Name *</label>
                  <input type="text" [(ngModel)]="bookingName" (ngModelChange)="clearFieldError('contactName')" name="bookingName" placeholder="Your full name" />
                  <span class="field-error-text" *ngIf="fieldErrors()['contactName']">{{ fieldErrors()['contactName'] }}</span>
                </div>
                <div class="bm-field" [class.has-error]="fieldErrors()['contactPhone']">
                  <label>Phone Number *</label>
                  <div class="phone-input-group">
                    <select
                      class="country-select"
                      [ngModel]="bookingCountry"
                      (ngModelChange)="onCountryChange($event)"
                      name="bookingCountry"
                      aria-label="Country code"
                    >
                      <option *ngFor="let c of countryOptions" [value]="c.code">
                        {{ c.code }} ({{ c.callingCode }})
                      </option>
                    </select>
                    <input
                      type="tel"
                      inputmode="tel"
                      [ngModel]="bookingPhone"
                      (input)="onPhoneInput($event)"
                      name="bookingPhone"
                      placeholder="National phone number"
                    />
                  </div>
                  <span class="field-error-text" *ngIf="fieldErrors()['contactPhone']">{{ fieldErrors()['contactPhone'] }}</span>
                </div>
              </div>

              <div class="bm-field">
                <label>Email (Optional)</label>
                <input type="email" [(ngModel)]="bookingEmail" name="bookingEmail" placeholder="you@example.com" />
              </div>

              <!-- Step 1: Passenger Count -->
              <div class="bm-step-bar">
                <div>
                  <div class="bm-section-label" style="margin:0;">Step 1: Number of Passengers</div>
                  <span class="bm-hint">Up to {{ trip()?.availableSeats }} available seat(s)</span>
                </div>
                <div class="pax-count-controls">
                  <button type="button" class="pax-step-btn" [disabled]="passengers().length <= 1" (click)="setPassengerCount(passengers().length - 1)">−</button>
                  <span class="pax-count-num">{{ passengers().length }}</span>
                  <button type="button" class="pax-step-btn" [disabled]="passengers().length >= (trip()?.availableSeats || 1)" (click)="addPassenger()">+</button>
                </div>
              </div>

              <!-- Step 2: Individual Passenger Forms -->
              <div class="bm-section-label" style="margin-top: 12px;">Step 2: Individual Passenger Details</div>
              <div class="pax-list">
                <div *ngFor="let p of passengers(); let i = index; trackBy: trackByIndex" class="pax-card">
                  <div class="pax-card-head">
                    <div style="display:flex; align-items:center; gap:8px;">
                      <strong>Passenger {{ i + 1 }}</strong>
                      <span class="pax-age-pill" *ngIf="parseDobIso(p.dobText)">
                        {{ calcAgeFromText(p.dobText) }} yrs • {{ calcAgeFromText(p.dobText) < 12 ? 'Child' : 'Adult' }}
                      </span>
                    </div>
                    <button
                      *ngIf="passengers().length > 1"
                      type="button"
                      class="pax-remove-btn"
                      (click)="removePassenger(i)"
                    >
                      Remove
                    </button>
                  </div>

                  <div class="bm-row">
                    <div class="bm-field" [class.has-error]="fieldErrors()['paxName_' + i]">
                      <label>Full Name *</label>
                      <input
                        type="text"
                        [(ngModel)]="p.fullName"
                        (ngModelChange)="onPaxFieldChange('paxName_' + i)"
                        [name]="'paxName_' + i"
                        [attr.name]="'paxName_' + i"
                        placeholder="Passenger full name"
                      />
                      <span class="field-error-text" *ngIf="fieldErrors()['paxName_' + i]">{{ fieldErrors()['paxName_' + i] }}</span>
                    </div>
                    <div class="bm-field" [class.has-error]="fieldErrors()['paxDob_' + i]">
                      <label>Date of Birth (DD/MM/YYYY) *</label>
                      <input
                        type="text"
                        inputmode="numeric"
                        maxlength="10"
                        [ngModel]="p.dobText"
                        (ngModelChange)="onDobInput(i, $event)"
                        (blur)="onDobBlur(i)"
                        [class.global-date-invalid]="!!fieldErrors()['paxDob_' + i]"
                        [name]="'paxDob_' + i"
                        [attr.name]="'paxDob_' + i"
                        placeholder="DD/MM/YYYY"
                      />
                      <span class="field-error-text" *ngIf="fieldErrors()['paxDob_' + i]">{{ fieldErrors()['paxDob_' + i] }}</span>
                    </div>
                  </div>

                  <div class="bm-field">
                    <label>Food Preference *</label>
                    <div class="food-toggle-group">
                      <button
                        type="button"
                        class="food-pill"
                        [class.active]="p.foodPreference === 'Veg'"
                        (click)="setPassengerFood(i, 'Veg')"
                      >
                        🥗 Vegetarian
                      </button>
                      <button
                        type="button"
                        class="food-pill"
                        [class.active]="p.foodPreference === 'Non-Veg'"
                        (click)="setPassengerFood(i, 'Non-Veg')"
                      >
                        🍗 Non-Vegetarian
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Optional Pickup & Drop Locations (Live Autocomplete, hidden when Not Available) -->
              <ng-container *ngIf="trip()?.pickupDrop !== 'Not Available'">
              <div class="bm-section-label" style="margin-top: 14px;">
                Pickup &amp; Drop Locations (Optional)
              </div>
              <div class="bm-row">
                <!-- Pickup Autocomplete -->
                <div class="bm-field autocomplete-wrap" [class.has-error]="!!pickupError()">
                  <label>Pickup Location</label>
                  <ng-container *ngIf="pickupRoutePoints().length > 0">
                    <select
                      name="configuredPickup"
                      [ngModel]="selectedPickup()?.placeId || ''"
                      (ngModelChange)="selectConfiguredRoutePoint('pickup', $event)">
                      <option value="">Select a configured pickup point</option>
                      <option *ngFor="let point of pickupRoutePoints()" [value]="point.placeId || point.name">
                        {{ point.name }}{{ point.address ? ' - ' + point.address : '' }}
                      </option>
                    </select>
                  </ng-container>
                  <ng-container *ngIf="pickupRoutePoints().length === 0">
                  <div *ngIf="selectedPickup()" class="selected-place-chip">
                    <div>
                      <strong>📍 {{ selectedPickup()!.placeName }}</strong>
                      <small>{{ selectedPickup()!.formattedAddress }}</small>
                    </div>
                    <button type="button" class="cfp-clear-loc" (click)="clearPlace('pickup')">✕</button>
                  </div>
                  <ng-container *ngIf="!selectedPickup()">
                    <input
                      type="text"
                      [ngModel]="pickupQuery()"
                      (ngModelChange)="onPlaceSearch('pickup', $event)"
                      [class.global-date-invalid]="!!pickupError()"
                      name="pickupQuery"
                      placeholder="Type city, station, landmark..."
                      autocomplete="off"
                    />
                    <div class="ac-dropdown" *ngIf="pickupLoading() || pickupSuggestions().length > 0 || (pickupQuery().trim().length >= 2 && pickupSearched())">
                      <div class="ac-state" *ngIf="pickupLoading()">Searching live locations...</div>
                      <div class="ac-state" *ngIf="!pickupLoading() && !pickupError() && pickupSuggestions().length === 0 && pickupSearched()">
                        No matching places found.
                      </div>
                      <button
                        type="button"
                        class="ac-item"
                        *ngFor="let s of pickupSuggestions()"
                        (click)="selectPlace('pickup', s)"
                      >
                        <strong>{{ s.placeName }}</strong>
                        <small>{{ s.formattedAddress }}</small>
                      </button>
                    </div>
                  </ng-container>
                  </ng-container>
                  <span class="field-error-text" *ngIf="pickupError()">{{ pickupError() }}</span>
                </div>

                <!-- Drop Autocomplete -->
                <div class="bm-field autocomplete-wrap" [class.has-error]="!!dropError()">
                  <label>Drop Location</label>
                  <ng-container *ngIf="dropRoutePoints().length > 0">
                    <select
                      name="configuredDrop"
                      [ngModel]="selectedDrop()?.placeId || ''"
                      (ngModelChange)="selectConfiguredRoutePoint('drop', $event)">
                      <option value="">Select a configured drop point</option>
                      <option *ngFor="let point of dropRoutePoints()" [value]="point.placeId || point.name">
                        {{ point.name }}{{ point.address ? ' - ' + point.address : '' }}
                      </option>
                    </select>
                  </ng-container>
                  <ng-container *ngIf="dropRoutePoints().length === 0">
                  <div *ngIf="selectedDrop()" class="selected-place-chip">
                    <div>
                      <strong>📍 {{ selectedDrop()!.placeName }}</strong>
                      <small>{{ selectedDrop()!.formattedAddress }}</small>
                    </div>
                    <button type="button" class="cfp-clear-loc" (click)="clearPlace('drop')">✕</button>
                  </div>
                  <ng-container *ngIf="!selectedDrop()">
                    <input
                      type="text"
                      [ngModel]="dropQuery()"
                      (ngModelChange)="onPlaceSearch('drop', $event)"
                      [class.global-date-invalid]="!!dropError()"
                      name="dropQuery"
                      placeholder="Type city, station, landmark..."
                      autocomplete="off"
                    />
                    <div class="ac-dropdown" *ngIf="dropLoading() || dropSuggestions().length > 0 || (dropQuery().trim().length >= 2 && dropSearched())">
                      <div class="ac-state" *ngIf="dropLoading()">Searching live locations...</div>
                      <div class="ac-state" *ngIf="!dropLoading() && !dropError() && dropSuggestions().length === 0 && dropSearched()">
                        No matching places found.
                      </div>
                      <button
                        type="button"
                        class="ac-item"
                        *ngFor="let s of dropSuggestions()"
                        (click)="selectPlace('drop', s)"
                      >
                        <strong>{{ s.placeName }}</strong>
                        <small>{{ s.formattedAddress }}</small>
                      </button>
                    </div>
                  </ng-container>
                  </ng-container>
                  <span class="field-error-text" *ngIf="dropError()">{{ dropError() }}</span>
                </div>
              </div>
              </ng-container>

              <div class="bm-field" style="margin-top: 8px;">
                <label>Notes / Special Requests</label>
                <textarea rows="2" [(ngModel)]="bookingNotes" name="bookingNotes" placeholder="Any landmark, pickup or dietary notes..."></textarea>
              </div>

              <!-- Live Passenger & Food Summary -->
              <div class="bm-summary-card">
                <div class="bm-summary-row">
                  <span>Total Passengers:</span>
                  <strong>{{ passengers().length }} ({{ adultCountComputed() }} Adult, {{ childCountComputed() }} Child)</strong>
                </div>
                <div class="bm-summary-row">
                  <span>Food Breakdown:</span>
                  <strong>Vegetarian: {{ vegCountComputed() }} | Non-Vegetarian: {{ nonVegCountComputed() }}</strong>
                </div>
                <div class="bm-summary-row" *ngIf="passengerNamesSummary()">
                  <span>Passengers:</span>
                  <span class="pax-names-list">{{ passengerNamesSummary() }}</span>
                </div>
                <div class="bm-summary-row total-line">
                  <span>Estimated Total:</span>
                  <strong>₹{{ estimatedTotalComputed() | number }}</strong>
                </div>
              </div>

              <!-- Payment Option Selector (Token Advance vs Full Amount) -->
              <div *ngIf="hasTokenOption()" style="margin-top: 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                <button
                  type="button"
                  (click)="selectedPaymentType.set('Token')"
                  [style.borderColor]="selectedPaymentType() === 'Token' ? 'var(--primary, #ff4500)' : '#2a2a38'"
                  [style.background]="selectedPaymentType() === 'Token' ? 'var(--primary-light, rgba(255,69,0,0.12))' : '#12121a'"
                  style="padding: 12px; border: 1.5px solid; border-radius: 10px; text-align: left; cursor: pointer; color: #fff;"
                >
                  <div style="font-size:12px; color:var(--primary, #ff4500); font-weight:700;">Pay Token Advance</div>
                  <div style="font-size:17px; font-weight:700; margin-top:2px;">₹{{ tokenTotalComputed() | number }}</div>
                  <div style="font-size:11px; color:#9ca3af; margin-top:2px;">Balance ₹{{ remainingBalanceComputed() | number }} due later</div>
                </button>
                <button
                  type="button"
                  (click)="selectedPaymentType.set('Full')"
                  [style.borderColor]="selectedPaymentType() === 'Full' ? 'var(--primary, #ff4500)' : '#2a2a38'"
                  [style.background]="selectedPaymentType() === 'Full' ? 'var(--primary-light, rgba(255,69,0,0.12))' : '#12121a'"
                  style="padding: 12px; border: 1.5px solid; border-radius: 10px; text-align: left; cursor: pointer; color: #fff;"
                >
                  <div style="font-size:12px; color:#4ade80; font-weight:700;">Pay Full Amount</div>
                  <div style="font-size:17px; font-weight:700; margin-top:2px;">₹{{ estimatedTotalComputed() | number }}</div>
                  <div style="font-size:11px; color:#9ca3af; margin-top:2px;">Zero remaining balance</div>
                </button>
              </div>
            </div>

            <div class="bm-actions">
              <button type="button" class="btn btn-secondary" [disabled]="submittingBooking()" (click)="closeBookingModal()">Cancel</button>
              <button type="submit" class="btn btn-primary" [disabled]="submittingBooking()">
                {{ submittingBooking() ? 'Submitting...' : 'Submit Booking Request' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <ng-template #loadingOrNotFound>
      <div class="loading-or-error">
        <div class="err-box" *ngIf="errorMessage(); else loadingTpl">
          <span class="err-icon">🔒</span>
          <h2>Trip Not Found or Private</h2>
          <p>{{ errorMessage() }}</p>
          <a routerLink="/dashboard" class="btn btn-secondary" style="margin-top: 14px;">Return to Home</a>
        </div>
        <ng-template #loadingTpl>
          <p>Loading tour package details...</p>
        </ng-template>
      </div>
    </ng-template>
  `,
  styles: [`
    .booking-success-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 16px 20px;
      margin-bottom: 20px;
      background: rgba(16, 185, 129, 0.12);
      border: 1px solid rgba(16, 185, 129, 0.35);
      border-radius: 12px;
      color: #d1fae5;
    }
    .bsb-left { display: flex; align-items: center; gap: 14px; }
    .bsb-icon { width: 32px; height: 32px; border-radius: 50%; background: #10b981; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 800; flex-shrink: 0; }
    .booking-success-banner p { margin: 2px 0 0; font-size: 0.85rem; color: #a7f3d0; }
    .bm-error-alert {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 14px;
      margin-bottom: 14px;
      background: rgba(239, 68, 68, 0.12);
      border: 1px solid rgba(239, 68, 68, 0.35);
      border-radius: 8px;
      color: #fca5a5;
      font-size: 0.85rem;
    }

    .public-trip-page {
      min-height: 100vh;
      background: #0d0d12;
      color: #fff;
    }

    .public-nav {
      height: 70px;
      background: #14141c;
      border-bottom: 1px solid #232332;
      position: sticky;
      top: 0;
      z-index: 50;
    }

    .nav-container {
      max-width: 1200px;
      margin: 0 auto;
      height: 100%;
      padding: 0 24px;
    }

    .brand-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 100%;
    }

    .brand-logo {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .brand-names {
      display: flex;
      flex-direction: column;
    }

    .brand-title {
      font-size: 1.15rem;
      font-weight: 800;
      color: #fff;
    }

    .brand-tagline {
      font-size: 0.72rem;
      color: #38bdf8;
    }

    .public-nav {
      position: sticky;
      top: 0;
      z-index: 40;
    }

    .nav-cta-wrap {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .nav-cutoff-pill {
      font-size: 0.78rem;
      padding: 5px 10px;
      border-radius: 999px;
      background: rgba(245, 158, 11, 0.14);
      border: 1px solid rgba(245, 158, 11, 0.35);
      color: #fbbf24;
      font-weight: 600;
      white-space: nowrap;
    }

    .booking-closed-top-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      flex-wrap: wrap;
      padding: 14px 18px;
      margin-bottom: 18px;
      border-radius: var(--radius-md);
      background: rgba(239, 68, 68, 0.12);
      border: 1px solid rgba(239, 68, 68, 0.35);
      color: #fecaca;
    }

    .bc-left {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    .bc-badge {
      background: #ef4444;
      color: #fff;
      font-size: 0.74rem;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 999px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .bc-date {
      display: block;
      font-size: 0.8rem;
      color: #fca5a5;
      margin-top: 2px;
    }

    .showcase-content {
      max-width: 1100px;
      margin: 36px auto 60px;
      padding: 0 20px;
      display: flex;
      flex-direction: column;
      gap: 32px;
    }

    .hero-card {
      background: #15151e;
      border: 1px solid #262638;
      border-radius: var(--radius-md);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    .hero-image-box {
      width: 100%;
      height: 380px;
      background: #1c1c28;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .hero-card.no-thumbnail .hero-image-box {
      height: 190px;
    }

    .hero-image-box img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .placeholder-hero {
      font-size: 4rem;
    }

    .hero-details {
      padding: 30px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .category-code-row {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .trip-code {
      color: var(--text-muted);
      font-size: 0.86rem;
      font-weight: 600;
    }

    .tour-title {
      font-size: 2.2rem;
      font-weight: 800;
      color: #fff;
      line-height: 1.2;
    }

    .mobile-booking-summary {
      display: none;
    }

    .tour-highlights-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 16px;
      background: #1b1b26;
      border: 1px solid #28283a;
      border-radius: var(--radius-sm);
      padding: 18px;
    }

    .highlight-item {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .h-icon {
      font-size: 1.5rem;
    }

    .h-label {
      font-size: 0.74rem;
      color: var(--text-muted);
      display: block;
    }

    .highlight-item strong {
      font-size: 0.88rem;
      color: #fff;
    }

    .tour-description {
      font-size: 0.95rem;
      color: #c4c4d6;
      line-height: 1.6;
    }

    .package-details-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 24px;
    }

    .pricing-card, .seats-card {
      background: #15151e;
      border: 1px solid #262638;
      border-radius: var(--radius-md);
      padding: 24px;
    }

    .card-heading {
      font-size: 1.15rem;
      font-weight: 700;
      color: #fff;
      margin-bottom: 18px;
      border-bottom: 1px solid #222232;
      padding-bottom: 10px;
    }

    .price-tags-grid {
      display: flex;
      gap: 20px;
    }

    .price-tag-box {
      background: #1c1c28;
      border: 1px solid #28283a;
      border-radius: var(--radius-sm);
      padding: 16px 20px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      flex: 1;
    }

    .pt-label {
      font-size: 0.76rem;
      color: var(--text-muted);
      text-transform: uppercase;
    }

    .pt-val {
      font-size: 1.8rem;
      color: var(--primary);
    }

    .pt-sub {
      font-size: 0.74rem;
      color: var(--text-dim);
    }

    .seats-meter {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .seats-stats {
      display: flex;
      justify-content: space-between;
      font-size: 0.9rem;
    }

    .seats-progress {
      height: 8px;
      background: #252538;
      border-radius: var(--radius-full);
      overflow: hidden;
    }

    .progress-bar {
      height: 100%;
      background: #10b981;
      border-radius: var(--radius-full);
    }

    .total-seats-hint {
      font-size: 0.78rem;
      color: var(--text-muted);
    }

    .itinerary-section {
      background: #15151e;
      border: 1px solid #262638;
      border-radius: var(--radius-md);
      padding: 28px;
    }

    .section-heading {
      font-size: 1.3rem;
      font-weight: 800;
      margin-bottom: 24px;
    }

    .itinerary-timeline {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .itinerary-node {
      display: flex;
      gap: 16px;
      align-items: flex-start;
    }

    .node-badge {
      background: var(--primary);
      color: #fff;
      font-weight: 800;
      font-size: 0.8rem;
      padding: 6px 12px;
      border-radius: var(--radius-sm);
      min-width: 65px;
      text-align: center;
    }

    .node-card {
      background: #1c1c28;
      border: 1px solid #28283a;
      border-radius: var(--radius-sm);
      padding: 14px 18px;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .time-loc-row {
      display: flex;
      gap: 14px;
      font-size: 0.78rem;
      color: #38bdf8;
    }

    .node-activity {
      font-size: 0.92rem;
      color: #fff;
    }

    .cta-banner {
      background: linear-gradient(135deg, #221310 0%, #151520 100%);
      border: 1px solid #4a1f18;
      border-radius: var(--radius-md);
      padding: 32px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .cta-banner h2 {
      font-size: 1.5rem;
      font-weight: 800;
      color: #fff;
      margin-bottom: 4px;
    }

    .cta-banner p {
      font-size: 0.88rem;
      color: #c4c4d6;
    }

    .btn-lg {
      padding: 12px 24px;
      font-size: 0.95rem;
    }

    .loading-or-error {
      min-height: 80vh;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 40px;
    }

    .err-box {
      background: #171722;
      border: 1px solid #2b2b3e;
      border-radius: var(--radius-md);
      padding: 40px;
      max-width: 480px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }

    .err-icon {
      font-size: 3rem;
    }

    .closed-banner {
      border-color: rgba(239, 68, 68, 0.35);
      background: rgba(239, 68, 68, 0.08);
    }

    .booking-modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.78);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
      padding: 16px;
      backdrop-filter: blur(4px);
    }

    .booking-modal {
      background: #181822;
      border: 1px solid #323245;
      border-radius: 14px;
      width: 100%;
      max-width: 640px;
      max-height: 90vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .bm-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 18px 22px;
      border-bottom: 1px solid #262636;
      flex-shrink: 0;
    }

    .bm-header h3 { margin: 0; font-size: 1.08rem; }
    .bm-sub { font-size: 0.78rem; color: #94a3b8; }

    .bm-form-shell {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
    }

    .bm-body-scroll {
      flex: 1;
      overflow-y: auto;
      padding: 18px 22px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .bm-actions {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      padding: 14px 22px;
      border-top: 1px solid #262636;
      background: #14141d;
      flex-shrink: 0;
    }

    .bm-section-label {
      font-size: 0.8rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #cbd5e1;
      margin-bottom: 4px;
    }

    .bm-hint { font-size: 0.76rem; color: #94a3b8; }

    .bm-step-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 14px;
      background: #12121a;
      border: 1px solid #252536;
      border-radius: 10px;
      margin-top: 6px;
    }

    .pax-count-controls { display: flex; align-items: center; gap: 12px; }
    .pax-step-btn {
      width: 30px;
      height: 30px;
      border-radius: 6px;
      border: 1px solid #323248;
      background: #1e1e2b;
      color: #fff;
      font-weight: 700;
      cursor: pointer;
    }
    .pax-step-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .pax-count-num { font-size: 1rem; font-weight: 800; color: #fff; min-width: 20px; text-align: center; }

    .pax-list { display: flex; flex-direction: column; gap: 10px; }
    .pax-card {
      background: #12121a;
      border: 1px solid #252536;
      border-radius: 10px;
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .pax-card-head { display: flex; justify-content: space-between; align-items: center; font-size: 0.86rem; color: #fff; }
    .pax-remove-btn { background: transparent; border: none; color: #f87171; font-size: 0.78rem; cursor: pointer; font-weight: 600; }

    .food-toggle-group { display: flex; gap: 8px; }
    .food-pill {
      flex: 1;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid #2b2b3d;
      background: #191924;
      color: #cbd5e1;
      font-size: 0.82rem;
      font-weight: 600;
      cursor: pointer;
    }
    .food-pill.active {
      border-color: var(--primary, #ff4500);
      background: var(--primary-light, rgba(255, 69, 0, 0.14));
      color: #fff;
    }

    .places-config-notice {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 12px;
      background: rgba(59, 130, 246, 0.1);
      border: 1px solid rgba(59, 130, 246, 0.28);
      border-radius: 8px;
      font-size: 0.78rem;
      color: #bfdbfe;
    }

    .autocomplete-wrap { position: relative; }
    .ac-dropdown {
      position: absolute;
      top: 100%;
      left: 0;
      right: 0;
      z-index: 40;
      background: #191926;
      border: 1px solid #32324a;
      border-radius: 8px;
      box-shadow: 0 10px 26px rgba(0,0,0,0.65);
      max-height: 200px;
      overflow-y: auto;
      margin-top: 4px;
    }
    .ac-item {
      width: 100%;
      text-align: left;
      padding: 9px 12px;
      border: none;
      border-bottom: 1px solid #232333;
      background: transparent;
      color: #fff;
      display: flex;
      flex-direction: column;
      gap: 2px;
      cursor: pointer;
    }
    .ac-item:hover { background: #242436; }
    .ac-item small { font-size: 0.74rem; color: #94a3b8; }
    .ac-state { padding: 10px 12px; font-size: 0.8rem; color: #94a3b8; }
    .ac-state.error { color: #fca5a5; }

    .selected-place-chip {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      background: rgba(16, 185, 129, 0.1);
      border: 1px solid rgba(16, 185, 129, 0.35);
      border-radius: 8px;
      font-size: 0.8rem;
    }
    .selected-place-chip strong { display: block; color: #d1fae5; }
    .selected-place-chip small { color: #a7f3d0; font-size: 0.72rem; }
    .cfp-clear-loc { background: transparent; border: none; color: #a7f3d0; cursor: pointer; font-weight: 700; }

    .bm-summary-card {
      background: #12121a;
      border: 1px solid #272739;
      border-radius: 10px;
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 0.82rem;
      color: #cbd5e1;
    }
    .bm-summary-row { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .bm-summary-row.total-line { border-top: 1px solid #252536; padding-top: 8px; margin-top: 2px; font-size: 0.94rem; color: #fff; }
    .day-group-card {
      background: #14141d;
      border: 1px solid #242434;
      border-radius: 12px;
      padding: 14px 16px;
      margin-bottom: 12px;
    }
    .day-group-header {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 10px;
    }
    .day-group-date { font-size: 0.8rem; color: #94a3b8; }
    .day-sub-list { display: flex; flex-direction: column; gap: 8px; padding-left: 8px; border-left: 2px solid color-mix(in srgb, var(--primary, #ff4500) 35%, transparent); }
    .pax-age-pill { font-size: 0.72rem; color: #34d399; background: rgba(16, 185, 129, 0.12); padding: 2px 8px; border-radius: 999px; font-weight: 600; }
    .bm-field.has-error input, .bm-field.has-error select { border-color: #ef4444 !important; }
    .phone-input-group { display: flex; align-items: center; gap: 6px; }
    .country-select { width: 108px; flex-shrink: 0; background: #12121a; border: 1px solid #2b2b3d; border-radius: 8px; padding: 10px 6px; color: #fff; font-size: 0.82rem; }
    .calling-code-pill { background: #1e1e2b; border: 1px solid #2b2b3d; border-radius: 8px; padding: 10px 8px; color: #cbd5e1; font-size: 0.82rem; font-weight: 700; flex-shrink: 0; }
    .phone-input-group input { flex: 1; min-width: 0; }
    .field-error-text { color: #f87171; font-size: 0.75rem; margin-top: 4px; display: block; font-weight: 500; }
    .pax-names-list { color: #e2e8f0; text-align: right; max-width: 70%; }
    .node-type-pill {
      font-size: 0.7rem;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 6px;
      background: #232333;
      color: #cbd5e1;
      text-transform: uppercase;
    }

    .bm-close {
      background: transparent;
      border: none;
      color: #9c9cb2;
      font-size: 1.1rem;
      cursor: pointer;
    }

    .bm-form { display: flex; flex-direction: column; gap: 12px; }

    .bm-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    @media (max-width: 540px) { .bm-row { grid-template-columns: 1fr; } }
    @media (max-width: 540px) {
      .hero-card.no-thumbnail .hero-image-box {
        height: 64px;
      }

      .hero-card.no-thumbnail .placeholder-hero {
        font-size: 1.5rem;
      }

      .hero-card.no-thumbnail .mobile-booking-summary {
        display: grid;
        grid-template-columns: 1fr 1fr;
        align-items: center;
        gap: 10px;
        padding: 12px;
        background: #1b1b26;
        border: 1px solid #28283a;
        border-radius: var(--radius-sm);
      }

      .mobile-booking-summary > div {
        display: flex;
        flex-direction: column;
        gap: 3px;
      }

      .mobile-booking-summary > div strong,
      .mobile-booking-closed {
        color: #fff;
        font-size: 1rem;
      }

      .mobile-booking-summary .btn {
        grid-column: 1 / -1;
        width: 100%;
      }

      .mobile-booking-closed {
        grid-column: 1 / -1;
      }
    }

    .bm-field { display: flex; flex-direction: column; gap: 5px; }
    .bm-field label { font-size: 0.78rem; color: #9c9cb2; }
    .bm-field input, .bm-field select, .bm-field textarea {
      background: #1b1b24;
      border: 1px solid #282836;
      border-radius: 6px;
      padding: 9px 12px;
      color: #fff;
      font-size: 0.86rem;
    }

    .bm-summary {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 12px;
      background: #12121a;
      border-radius: 8px;
      font-size: 0.88rem;
    }
    .bm-summary strong { color: #10b981; font-size: 1.05rem; }

    .bm-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 6px; }

    .bm-success {
      text-align: center;
      padding: 16px 8px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }

    .bm-success-icon {
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: rgba(16, 185, 129, 0.16);
      color: #10b981;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.4rem;
      font-weight: 700;
    }
  `]
})
export class PublicTripComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  auth = inject(AuthService);
  private route = inject(ActivatedRoute);
  private toast = inject(ToastService);

  trip = signal<PublicTrip | null>(null);
  errorMessage = signal<string>('');
  slug = '';

  showBookingModal = signal<boolean>(false);
  submittingBooking = signal<boolean>(false);
  bookingSuccessMessage = signal<string>('');
  bookingError = signal<string>('');
  countryOptions = COUNTRY_PHONE_OPTIONS;
  bookingCountry: CountryCode = 'IN';
  bookingName = '';
  bookingPhone = '';
  bookingEmail = '';
  bookingNotes = '';
  fieldErrors = signal<Record<string, string>>({});
  private paxVersion = signal<number>(0);

  passengers = signal<BookingPassengerForm[]>([
    { fullName: '', dobText: '', foodPreference: 'Non-Veg' }
  ]);

  groupedItinerary = computed(() => {
    const items = this.trip()?.itinerary || [];
    const map = new Map<number, { dayNumber: number; dayDate: string; items: typeof items }>();
    for (const item of items) {
      if (!map.has(item.dayNumber)) {
        map.set(item.dayNumber, { dayNumber: item.dayNumber, dayDate: item.dayDate, items: [] });
      }
      map.get(item.dayNumber)!.items.push(item);
    }
    return Array.from(map.values()).sort((a, b) => a.dayNumber - b.dayNumber);
  });

  // Places Autocomplete State
  placesChecked = signal<boolean>(false);
  placesConfigured = signal<boolean>(true);
  placesStatusMessage = signal<string>('');
  pickupQuery = signal<string>('');
  pickupLoading = signal<boolean>(false);
  pickupSearched = signal<boolean>(false);
  pickupError = signal<string>('');
  pickupSuggestions = signal<PlaceSuggestion[]>([]);
  selectedPickup = signal<PlaceSuggestion | null>(null);

  dropQuery = signal<string>('');
  dropLoading = signal<boolean>(false);
  dropSearched = signal<boolean>(false);
  dropError = signal<string>('');
  dropSuggestions = signal<PlaceSuggestion[]>([]);
  selectedDrop = signal<PlaceSuggestion | null>(null);

  private pickupTimer: any;
  private dropTimer: any;
  private savedScrollY = 0;

  vegCountComputed = computed(() => {
    this.paxVersion();
    return this.passengers().filter(p => p.foodPreference === 'Veg').length;
  });

  nonVegCountComputed = computed(() => {
    this.paxVersion();
    return this.passengers().filter(p => p.foodPreference === 'Non-Veg').length;
  });

  adultCountComputed = computed(() => {
    this.paxVersion();
    return this.passengers().filter(p => !this.parseDobIso(p.dobText) || this.calcAgeFromText(p.dobText) >= 12).length;
  });

  childCountComputed = computed(() => {
    this.paxVersion();
    return this.passengers().filter(p => !!this.parseDobIso(p.dobText) && this.calcAgeFromText(p.dobText) < 12).length;
  });

  estimatedTotalComputed = computed(() => {
    const t = this.trip();
    if (!t) return 0;
    return (this.adultCountComputed() * (t.adultPrice || 0)) + (this.childCountComputed() * (t.childPrice || 0));
  });

  selectedPaymentType = signal<'Full' | 'Token'>('Full');

  tokenTotalComputed = computed(() => {
    const t = this.trip();
    if (!t || !t.allowTokenPayment || !t.tokenAmount || t.tokenAmount <= 0) return 0;
    const seats = Math.max(1, this.passengers().length);
    return Math.round(t.tokenAmount * seats);
  });

  hasTokenOption = computed(() => {
    const tok = this.tokenTotalComputed();
    const total = this.estimatedTotalComputed();
    return tok > 0 && total > 0 && tok < total;
  });

  remainingBalanceComputed = computed(() => {
    return Math.max(0, this.estimatedTotalComputed() - this.tokenTotalComputed());
  });

  passengerNamesSummary = computed(() => {
    this.paxVersion();
    return this.passengers().map(p => p.fullName.trim()).filter(Boolean).join(', ');
  });

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.showBookingModal() && !this.submittingBooking()) {
      this.closeBookingModal();
    }
  }

  ngOnInit() {
    this.route.params.subscribe(params => {
      const slug = params['slug'];
      if (slug) {
        this.slug = slug;
        this.loadTrip(slug);
      }
    });

    this.api.getPlacesStatus().subscribe({
      next: res => {
        this.placesChecked.set(true);
        this.placesConfigured.set(!!res.configured);
        this.placesStatusMessage.set(res.message || '');
      },
      error: () => {
        this.placesChecked.set(true);
        this.placesConfigured.set(false);
      }
    });
  }

  ngOnDestroy() {
    this.unlockBodyScroll();
  }

  private lockBodyScroll() {
    this.savedScrollY = window.scrollY || window.pageYOffset || 0;
    document.body.style.overflow = 'hidden';
    document.body.style.position = 'fixed';
    document.body.style.top = `-${this.savedScrollY}px`;
    document.body.style.width = '100%';
  }

  private unlockBodyScroll() {
    if (document.body.style.position === 'fixed') {
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      window.scrollTo(0, this.savedScrollY);
    }
  }

  resolveAssetUrl(url?: string): string {
    return this.api.resolveAssetUrl(url);
  }

  trackByIndex(index: number): number {
    return index;
  }

  clearFieldError(key: string) {
    const errs = this.fieldErrors();
    if (errs[key]) {
      const next = { ...errs };
      delete next[key];
      this.fieldErrors.set(next);
    }
  }

  callingPrefix(): string {
    return getCountryCallingPrefix(this.bookingCountry);
  }

  onCountryChange(country: CountryCode) {
    this.bookingCountry = country;
    const res = processPhoneInput(this.bookingPhone, this.bookingCountry);
    this.bookingPhone = res.national;
    if (this.bookingPhone && !res.valid && res.error) {
      this.fieldErrors.set({ ...this.fieldErrors(), contactPhone: res.error });
    } else {
      this.clearFieldError('contactPhone');
    }
  }

  onPhoneInput(event: Event) {
    const input = event.target as HTMLInputElement;
    const res = processPhoneInput(input?.value || '', this.bookingCountry);
    if (input && input.value !== res.national) {
      input.value = res.national;
    }
    this.bookingPhone = res.national;
    if (res.national && !res.valid && res.error) {
      this.fieldErrors.set({ ...this.fieldErrors(), contactPhone: res.error });
    } else {
      this.clearFieldError('contactPhone');
    }
  }

  onPaxFieldChange(errKey: string) {
    this.clearFieldError(errKey);
    this.paxVersion.update(v => v + 1);
  }

  onDobInput(index: number, raw: string) {
    const formatted = formatDobSlashInput(raw);
    this.passengers()[index].dobText = formatted;
    if (formatted.length === 10) {
      const err = validateDateValue(formatted, { required: true, notInFuture: true, label: 'Date of Birth' });
      if (err) {
        this.fieldErrors.update(curr => ({ ...curr, [`paxDob_${index}`]: err }));
      } else {
        this.clearFieldError(`paxDob_${index}`);
      }
    } else {
      this.clearFieldError(`paxDob_${index}`);
    }
    this.paxVersion.update(v => v + 1);
  }

  onDobBlur(index: number) {
    const val = this.passengers()[index]?.dobText || '';
    if (!val.trim()) return;
    const err = validateDateValue(val, { required: true, notInFuture: true, label: 'Date of Birth' });
    if (err) {
      this.fieldErrors.update(curr => ({ ...curr, [`paxDob_${index}`]: err }));
    } else {
      this.clearFieldError(`paxDob_${index}`);
    }
  }

  setPassengerFood(index: number, pref: 'Veg' | 'Non-Veg') {
    this.passengers()[index].foodPreference = pref;
    this.paxVersion.update(v => v + 1);
  }

  parseDobIso(dobText: string): string | null {
    const parsed = parseStrictDateOnly(dobText);
    if (!parsed || parsed.year < 1900 || parsed.iso > todayLocalIso()) return null;
    return parsed.iso;
  }

  calcAgeFromText(dobText: string): number {
    const iso = this.parseDobIso(dobText);
    return iso ? calculateAgeFromIso(iso) : 30;
  }

  todayDateStr(): string {
    return todayLocalIso();
  }

  loadTrip(slug: string) {
    this.api.getPublicTrip(slug).subscribe({
      next: data => this.trip.set(data),
      error: err => {
        this.errorMessage.set(err.error?.message || 'The requested tour package could not be retrieved.');
      }
    });
  }

  calcSeatPercentage(): number {
    const t = this.trip();
    if (!t || t.totalSeats === 0) return 0;
    return Math.min(100, Math.round(((t.totalSeats - t.availableSeats) / t.totalSeats) * 100));
  }

  openBookingInquiry() {
    if (this.trip()?.isBookingOpen === false) return;
    this.bookingError.set('');
    this.lockBodyScroll();
    this.showBookingModal.set(true);
  }

  closeBookingModal() {
    if (this.submittingBooking()) return;
    this.showBookingModal.set(false);
    this.unlockBodyScroll();
  }

  setPassengerCount(count: number) {
    const maxSeats = Math.max(1, this.trip()?.availableSeats || 1);
    const clamped = Math.min(maxSeats, Math.max(1, count));
    const current = [...this.passengers()];
    while (current.length < clamped) {
      current.push({ fullName: '', dobText: '', foodPreference: 'Non-Veg' });
    }
    while (current.length > clamped) {
      current.pop();
    }
    this.passengers.set(current);
    this.paxVersion.update(v => v + 1);
  }

  addPassenger() {
    this.setPassengerCount(this.passengers().length + 1);
  }

  removePassenger(index: number) {
    if (this.passengers().length <= 1) return;
    this.passengers.set(this.passengers().filter((_, idx) => idx !== index));
    this.paxVersion.update(v => v + 1);
  }

  onPlaceSearch(kind: 'pickup' | 'drop', value: string) {
    if (kind === 'pickup') {
      this.pickupQuery.set(value);
      this.pickupError.set('');
      clearTimeout(this.pickupTimer);
      if (value.trim().length < 2) {
        this.pickupSuggestions.set([]);
        this.pickupSearched.set(false);
        return;
      }
      this.pickupTimer = setTimeout(() => this.fetchPlaceSuggestions('pickup', value.trim()), 300);
    } else {
      this.dropQuery.set(value);
      this.dropError.set('');
      clearTimeout(this.dropTimer);
      if (value.trim().length < 2) {
        this.dropSuggestions.set([]);
        this.dropSearched.set(false);
        return;
      }
      this.dropTimer = setTimeout(() => this.fetchPlaceSuggestions('drop', value.trim()), 300);
    }
  }

  private fetchPlaceSuggestions(kind: 'pickup' | 'drop', q: string) {
    if (kind === 'pickup') this.pickupLoading.set(true);
    else this.dropLoading.set(true);

    this.api.autocompletePlaces(q).subscribe({
      next: res => {
        if (kind === 'pickup') {
          this.pickupLoading.set(false);
          this.pickupSearched.set(true);
          this.pickupSuggestions.set(res.suggestions || []);
        } else {
          this.dropLoading.set(false);
          this.dropSearched.set(true);
          this.dropSuggestions.set(res.suggestions || []);
        }
      },
      error: err => {
        const msg = err?.error?.message || 'Unable to fetch location suggestions.';
        if (kind === 'pickup') {
          this.pickupLoading.set(false);
          this.pickupError.set(msg);
        } else {
          this.dropLoading.set(false);
          this.dropError.set(msg);
        }
      }
    });
  }

  originCityLabel(): string {
    return extractOriginCity(this.trip()?.origin);
  }

  selectPlace(kind: 'pickup' | 'drop', suggestion: PlaceSuggestion) {
    const applySelection = (resolved: PlaceSuggestion) => {
      if (kind === 'pickup') {
        this.pickupError.set('');
        this.selectedPickup.set(resolved);
        this.pickupSuggestions.set([]);
        this.pickupQuery.set('');
      } else {
        this.dropError.set('');
        this.selectedDrop.set(resolved);
        this.dropSuggestions.set([]);
        this.dropQuery.set('');
      }
    };

    if ((suggestion.latitude === null || suggestion.latitude === undefined) && suggestion.placeId) {
      this.api.getPlaceDetails(suggestion.placeId).subscribe({
        next: res => applySelection(res.place || suggestion),
        error: () => applySelection(suggestion)
      });
    } else {
      applySelection(suggestion);
    }
  }

  pickupRoutePoints(): PublicRoutePoint[] {
    return (this.trip()?.routePoints || []).filter(point => point.pointType === 'Pickup');
  }

  dropRoutePoints(): PublicRoutePoint[] {
    return (this.trip()?.routePoints || []).filter(point => point.pointType === 'Drop');
  }

  selectConfiguredRoutePoint(kind: 'pickup' | 'drop', value: string) {
    if (!value) {
      this.clearPlace(kind);
      return;
    }
    const points = kind === 'pickup' ? this.pickupRoutePoints() : this.dropRoutePoints();
    const point = points.find(item => (item.placeId || item.name) === value);
    if (!point) return;
    const suggestion: PlaceSuggestion = {
      placeId: point.placeId || `trip-route-${point.name}`,
      placeName: point.name,
      formattedAddress: point.address || point.name,
      latitude: point.latitude ?? null,
      longitude: point.longitude ?? null
    };
    if (kind === 'pickup') {
      this.pickupError.set('');
      this.selectedPickup.set(suggestion);
    } else {
      this.dropError.set('');
      this.selectedDrop.set(suggestion);
    }
  }

  clearPlace(kind: 'pickup' | 'drop') {
    if (kind === 'pickup') {
      this.selectedPickup.set(null);
      this.pickupQuery.set('');
      this.pickupSuggestions.set([]);
      this.pickupSearched.set(false);
    } else {
      this.selectedDrop.set(null);
      this.dropQuery.set('');
      this.dropSuggestions.set([]);
      this.dropSearched.set(false);
    }
  }

  private scrollToFirstFieldError() {
    setTimeout(() => {
      const el = document.querySelector('.bm-body-scroll .has-error');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 30);
  }

  submitBooking() {
    this.bookingError.set('');
    const errors: Record<string, string> = {};

    if (!this.bookingName.trim()) {
      errors['contactName'] = 'Contact full name is required.';
    }
    const phoneCheck = processPhoneInput(this.bookingPhone, this.bookingCountry);
    if (!phoneCheck.valid) {
      errors['contactPhone'] = phoneCheck.error || 'Enter a valid phone number.';
    }

    const pax = this.passengers();
    const preparedPax: { fullName: string; dateOfBirth: string; foodPreference: string }[] = [];

    for (let i = 0; i < pax.length; i++) {
      const p = pax[i];
      if (!p.fullName.trim()) {
        errors[`paxName_${i}`] = `Passenger ${i + 1} full name is required.`;
      }
      const dobErr = validateDateValue(p.dobText, { required: true, notInFuture: true, label: 'Date of Birth' });
      const dobIso = this.parseDobIso(p.dobText);
      if (dobErr || !dobIso) {
        errors[`paxDob_${i}`] = dobErr || 'Enter a valid Date of Birth (DD/MM/YYYY, not in the future).';
      } else {
        preparedPax.push({
          fullName: p.fullName.trim(),
          dateOfBirth: new Date(dobIso).toISOString(),
          foodPreference: p.foodPreference
        });
      }
    }

    if (Object.keys(errors).length > 0) {
      this.fieldErrors.set(errors);
      this.scrollToFirstFieldError();
      return;
    }

    this.fieldErrors.set({});
    const available = this.trip()?.availableSeats ?? 0;
    if (!this.trip()?.isUnlimitedSeats && pax.length > available) {
      this.bookingError.set(`Only ${available} seat(s) remaining for this trip.`);
      return;
    }

    this.submittingBooking.set(true);
    const customerName = this.bookingName.trim();
    const pickup = this.selectedPickup();
    const drop = this.selectedDrop();
    const idempotencyKey = crypto.randomUUID();

    this.api.submitPublicBooking(this.slug, {
      customerName,
      phone: phoneCheck.e164,
      email: this.bookingEmail.trim() || null,
      adultCount: this.adultCountComputed(),
      childCount: this.childCountComputed(),
      passengers: preparedPax,
      idempotencyKey,
      pickupPlaceId: pickup?.placeId || null,
      pickupPlaceName: pickup?.placeName || null,
      pickupAddress: pickup?.formattedAddress || null,
      pickupLat: pickup?.latitude ?? null,
      pickupLng: pickup?.longitude ?? null,
      dropPlaceId: drop?.placeId || null,
      dropPlaceName: drop?.placeName || null,
      dropAddress: drop?.formattedAddress || null,
      dropLat: drop?.latitude ?? null,
      dropLng: drop?.longitude ?? null,
      notes: this.bookingNotes.trim() || null
    }).pipe(
      finalize(() => this.submittingBooking.set(false))
    ).subscribe({
      next: (booking: any) => {
        const prefillName = customerName;
        const prefillEmail = this.bookingEmail.trim();
        const prefillPhone = phoneCheck.e164;
        this.showBookingModal.set(false);
        this.unlockBodyScroll();
        this.api.initiatePublicPayment(this.slug, {
          bookingId: booking.id,
          idempotencyKey,
          paymentType: this.hasTokenOption() ? this.selectedPaymentType() : 'Full'
        }).subscribe({
          next: (payment) => {
            if (payment.status === 'PaymentInitiated' && payment.externalReference) {
              if (payment.keyId) {
                this.openRazorpayCheckout(payment, prefillName, prefillEmail, prefillPhone);
              } else {
                this.bookingSuccessMessage.set(
                  `Booking created. Payment is pending. Complete checkout before the seats are confirmed. Payment reference: ${payment.externalReference}.`
                );
                this.toast.success('Payment checkout initiated.');
              }
            } else {
              this.bookingSuccessMessage.set(
                payment.message ||
                `Booking created, but online payment is not configured. No seats have been confirmed.`
              );
              this.toast.error('Payment is required before confirmation.');
            }
          },
          error: (paymentError) => {
            this.bookingSuccessMessage.set(
              paymentError?.error?.message ||
              'Booking was created, but payment could not be initiated. No seats have been confirmed.'
            );
            this.toast.error('Payment initiation failed.');
          }
        });
        this.bookingName = '';
        this.bookingPhone = '';
        this.bookingEmail = '';
        this.bookingNotes = '';
        this.passengers.set([{ fullName: '', dobText: '', foodPreference: 'Non-Veg' }]);
        this.paxVersion.update(v => v + 1);
        this.clearPlace('pickup');
        this.clearPlace('drop');
      },
      error: err => {
        this.bookingError.set(
          err?.error?.message || err?.message || 'Unable to submit booking request. Please try again.'
        );
      }
    });
  }

  private loadRazorpayScript(): Promise<boolean> {
    if ((window as any).Razorpay) {
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(true));
        existing.addEventListener('error', () => resolve(false));
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  }

  private async openRazorpayCheckout(payment: any, customerName: string, customerEmail: string, customerPhone: string) {
    const loaded = await this.loadRazorpayScript();
    if (!loaded || !(window as any).Razorpay) {
      this.bookingSuccessMessage.set(
        `Booking created, but Razorpay Checkout could not load. Payment reference: ${payment.externalReference}.`
      );
      this.toast.error('Unable to load Razorpay Checkout.');
      return;
    }

    const rzp = new (window as any).Razorpay({
      key: payment.keyId,
      amount: Math.round((payment.amount || 0) * 100),
      currency: payment.currency || 'INR',
      name: 'V4Journey',
      description: this.trip()?.name || 'Trip Booking',
      order_id: payment.externalReference,
      theme: {
        color: this.trip()?.primaryColor || '#ff4500'
      },
      prefill: {
        name: customerName,
        email: customerEmail || undefined,
        contact: customerPhone || undefined
      },
      handler: (response: any) => {
        this.api.verifyPublicPayment(this.slug, {
          bookingId: payment.bookingId,
          razorpayOrderId: response.razorpay_order_id,
          razorpayPaymentId: response.razorpay_payment_id,
          razorpaySignature: response.razorpay_signature
        }).subscribe({
          next: () => {
            this.bookingSuccessMessage.set(
              `Booking confirmed! Payment verified (${response.razorpay_payment_id}).`
            );
            this.toast.success('Payment verified and booking confirmed!');
            this.api.getPublicTrip(this.slug).subscribe({
              next: (updated) => this.trip.set(updated)
            });
          },
          error: (verifyErr) => {
            this.bookingSuccessMessage.set(
              verifyErr?.error?.message ||
              `Payment captured (${response.razorpay_payment_id}), pending confirmation.`
            );
            this.toast.error('Payment verification failed.');
          }
        });
      },
      modal: {
        ondismiss: () => {
          this.bookingSuccessMessage.set(
            `Booking created. Payment is pending. Complete checkout before the seats are confirmed. Payment reference: ${payment.externalReference}.`
          );
        }
      }
    });
    rzp.open();
  }
}
