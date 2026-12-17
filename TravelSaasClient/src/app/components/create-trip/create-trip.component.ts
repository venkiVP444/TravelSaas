import { ChangeDetectorRef, Component, DestroyRef, OnInit, QueryList, ViewChildren, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router, ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DragDropModule, CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiService } from '../../services/api.service';
import { ToastService } from '../../services/toast.service';
import { CustomField } from '../../models/models';
import { ConfirmDialogComponent } from '../shared/confirm-dialog.component';
import { LocationAutocompleteComponent } from '../shared/location-autocomplete.component';
import { ValidDateDirective } from '../../directives/valid-date.directive';
import { parseStrictDateOnly, parseStrictDateTimeLocal } from '../../utils/date.util';

interface EditableDay {
  id?: string;
  dayNumber: number;
  title: string;
  dayDate: string;
  items: EditableScheduleItem[];
}

interface EditableScheduleItem {
  id?: string;
  timeString: string;
  activity: string;
  description?: string;
  origin?: string;
  destination?: string;
  activityType: string;
  status: string;
  location?: string;
  notes?: string;
  sortOrder: number;
}

interface EditableRoutePoint {
  id?: string;
  pointType: 'Pickup' | 'Drop';
  name: string;
  address?: string;
  placeId?: string;
  latitude?: number;
  longitude?: number;
  sortOrder: number;
}

interface ConfirmDialogState {
  open: boolean;
  title: string;
  message: string;
  warningText?: string;
  confirmLabel: string;
  cancelLabel: string;
  variant: 'danger' | 'warning' | 'primary';
  action: (() => void) | null;
}

const DEFAULT_INLINE_TIME = '10:00';
const DEFAULT_INLINE_TYPE = 'Sightseeing';
const DEFAULT_INLINE_STATUS = 'Scheduled';

@Component({
  selector: 'app-create-trip',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, DragDropModule, ConfirmDialogComponent, LocationAutocompleteComponent, ValidDateDirective],
  template: `
    <div class="create-trip-page">
      <!-- Top Header Matching Figma -->
      <header class="page-header">
        <div class="header-left">
          <div class="title-row">
            <h1 class="page-title">{{ isEditMode() ? 'Edit Trip' : (isCloneMode() ? 'Clone Trip' : 'Create Trip') }}</h1>
            <span class="status-badge" [ngClass]="'status-' + status.toLowerCase()">
              {{ status }}
            </span>
          </div>
          <p class="page-subtitle">You can create the detailed trip here</p>
        </div>

        <div class="header-actions">
          <button *ngIf="!isEditMode() || status === 'Draft'" type="button" class="btn btn-outline-secondary" (click)="saveTrip('Draft')">
            Save as a draft
          </button>
          <button *ngIf="isEditMode()" type="button" class="btn btn-outline-secondary" (click)="saveTrip(status)">
            Save Changes
          </button>
          <button type="button" class="btn btn-outline-secondary" (click)="openPreviewModal()">
            Preview
          </button>
          <button type="button" class="btn btn-publish-orange" (click)="openPreviewModal()">
            Publish
          </button>
        </div>
      </header>

      <!-- Phase 21: Published Trip Edit Warning -->
      <div class="published-warning-banner" *ngIf="isEditMode() && isPublishedTrip">
        <span>⚠️</span>
        <div>
          <strong>This trip is already published.</strong>
          <span> Changes to dates, pricing, capacity, destination, or itinerary will immediately affect the public booking page.</span>
        </div>
      </div>

      <!-- 2-Column Layout Matching Figma (create trip.png) -->
      <div class="trip-layout">
        <!-- LEFT COLUMN: Trip Details -->
        <section class="panel-card trip-details-panel">
          <h2 class="panel-title">Trip Details</h2>

          <div class="form-stack">
            <div class="form-field">
              <label for="tripName">Trip Name <span class="req">*</span></label>
              <input id="tripName" type="text" [(ngModel)]="tripName" placeholder="e.g. Meghalaya Hills Expedition" />
            </div>

            <div class="form-row">
              <div class="form-field">
                <label for="thumbnailUpload">Upload Thumbnail</label>
                <div class="upload-input-wrap">
                  <input id="thumbnailUpload" type="file" (change)="onFileSelected($event)" accept="image/*" title="Choose trip cover image" />
                </div>
                <div class="thumb-preview" *ngIf="thumbnailUrl">
                  <img [src]="resolveAssetUrl(thumbnailUrl)" alt="Trip Thumbnail" />
                </div>
              </div>
              <div class="form-field">
                <label for="tripCategory">Trip Type</label>
                <select id="tripCategory" [(ngModel)]="category">
                  <option value="" disabled>Select category</option>
                  <option value="Family Trip">Family Trip</option>
                  <option value="Honeymoon">Honeymoon</option>
                  <option value="Couple">Couple</option>
                  <option value="Adventure">Adventure</option>
                  <option value="Corporate">Corporate</option>
                  <option value="Mystery Trip">Mystery Trip</option>
                </select>
              </div>
            </div>

            <ng-container *ngIf="category !== 'Mystery Trip'">
              <div class="form-row">
                <div class="form-field">
                  <label for="tripOrigin">Origin <span class="req">*</span></label>
                  <app-location-autocomplete
                    inputId="tripOrigin"
                    [value]="origin"
                    (valueChange)="onOriginChanged($event)"
                    placeholder="Search origin city or landmark..."
                  />
                </div>
                <div class="form-field">
                  <label for="tripDestination">Destination <span class="req">*</span></label>
                  <app-location-autocomplete
                    inputId="tripDestination"
                    [(value)]="destination"
                    placeholder="Search destination city or landmark..."
                  />
                </div>
              </div>

              <div class="form-field">
                <label for="tripVia">Via</label>
                <app-location-autocomplete
                  inputId="tripVia"
                  [(value)]="via"
                  [bias]="destination || origin"
                  placeholder="Search transit stop (e.g. Madurai, Theni)..."
                />
              </div>
            </ng-container>

            <div class="form-field">
              <label>Configured Pickup / Drop Points</label>
              <div *ngFor="let point of routePoints; let i = index" class="form-row" style="margin-bottom: 8px;">
                <select [(ngModel)]="point.pointType" [name]="'routeType' + i">
                  <option value="Pickup">Pickup</option>
                  <option value="Drop">Drop</option>
                </select>
                <input [(ngModel)]="point.name" [name]="'routeName' + i" placeholder="Point name (e.g. Central Bus Stand)" />
                <input [(ngModel)]="point.address" [name]="'routeAddress' + i" placeholder="Address or landmark (optional)" />
                <button type="button" class="btn btn-outline-secondary btn-sm" (click)="removeRoutePoint(i)">Remove</button>
              </div>
              <button type="button" class="btn btn-outline-secondary btn-sm" (click)="addRoutePoint()">
                + Add Pickup / Drop Point
              </button>
              <small class="form-help">Public booking will only offer these configured points. Leave empty if the trip does not need pickup/drop selection.</small>
            </div>

            <div class="form-row">
              <div class="form-field">
                <label for="startDate">Start Date & Time <span class="req">*</span></label>
                <input
                  id="startDate"
                  type="datetime-local"
                  [(ngModel)]="startDateTime"
                  [min]="todayDateTimeStr()"
                  max="2099-12-31T23:59"
                  appValidDate
                  dateLabel="Start Date & Time"
                  [dateRequired]="true"
                  [dateNotInPast]="!isEditMode()"
                  [dateExternalError]="startDateRelationError"
                  placeholder="Select trip start date"
                  title="Select trip start date & time"
                  (input)="validateDateRelationships(false)"
                  (change)="onDatesChanged()"
                  (blur)="validateDateRelationships(true)"
                />
              </div>
              <div class="form-field">
                <label for="endDate">End Date & Time <span class="req">*</span></label>
                <input
                  id="endDate"
                  type="datetime-local"
                  [(ngModel)]="endDateTime"
                  [min]="startDateTime || todayDateTimeStr()"
                  max="2099-12-31T23:59"
                  appValidDate
                  dateLabel="End Date & Time"
                  [dateRequired]="true"
                  [dateExternalError]="endDateRelationError"
                  placeholder="Select trip end date"
                  title="Select trip end date & time"
                  (input)="validateDateRelationships(false)"
                  (change)="onDatesChanged()"
                  (blur)="validateDateRelationships(true)"
                />
              </div>
            </div>

            <div class="form-row">
              <div class="form-field">
                <label for="tripDuration">Duration</label>
                <input id="tripDuration" type="text" [(ngModel)]="duration" placeholder="Auto-calculated or enter (e.g. 3D 2N)" />
              </div>
              <div class="form-field">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                  <label for="totalSeats">Total Seats</label>
                  <label class="unlimited-toggle" style="display: inline-flex; align-items: center; gap: 5px; font-size: 0.78rem; cursor: pointer;">
                    <input type="checkbox" [(ngModel)]="isUnlimitedSeats" (change)="onUnlimitedSeatsToggle()" />
                    <span>Unlimited</span>
                  </label>
                </div>
                <input
                  id="totalSeats"
                  type="number"
                  [(ngModel)]="totalSeats"
                  [disabled]="isUnlimitedSeats"
                  min="1"
                  [placeholder]="isUnlimitedSeats ? 'Unlimited seats' : 'Enter seat capacity (e.g. 40)'"
                />
              </div>
            </div>

            <div class="form-row">
              <div class="form-field">
                <label for="foodInfo">Food Info</label>
                <select id="foodInfo" [(ngModel)]="foodInfo">
                  <option value="" disabled>Select food option</option>
                  <option value="With Food and Snacks">With Food and Snacks</option>
                  <option value="Breakfast Included">Breakfast Included</option>
                  <option value="Without Food">Without Food</option>
                </select>
              </div>
              <div class="form-field">
                <label for="pickupDrop">Pickup & Drop</label>
                <select id="pickupDrop" [(ngModel)]="pickupDrop">
                  <option value="" disabled>Select pickup & drop option</option>
                  <option value="Available with extra charges">Available with extra charges</option>
                  <option value="Included in package">Included in package</option>
                  <option value="Direct reporting at spot">Direct reporting at spot</option>
                  <option value="Not Available">Not Available</option>
                </select>
              </div>
            </div>

            <!-- Description Card moved to Left Column Bottom -->
            <div class="form-field">
              <label for="tripDescription" class="desc-label">Description</label>
              <textarea
                id="tripDescription"
                rows="3"
                [(ngModel)]="description"
                placeholder="Write the description here"
              ></textarea>
            </div>
          </div>
        </section>

        <!-- RIGHT COLUMN: Pricing, Last Booking Date & Add Itinerary -->
        <section class="right-column">
          <!-- Pricing & Last Booking Date Card (Top Right) -->
          <div class="panel-card pricing-panel">
            <div class="form-row pricing-row">
              <div class="price-block">
                <div class="price-header">
                  <span class="price-label">Price per Adult</span>
                  <span class="price-total">₹ {{ adultPrice | number }}</span>
                </div>
                <div class="price-sub-row">
                  <div class="form-field">
                    <label for="adultSpends">Spends</label>
                    <div class="currency-input">
                      <span class="currency-prefix">₹</span>
                      <input id="adultSpends" type="number" [(ngModel)]="adultSpends" (input)="calcAdultTotal()" min="0" placeholder="0" />
                    </div>
                  </div>
                  <div class="form-field">
                    <label for="adultMargin">Margin</label>
                    <div class="currency-input">
                      <span class="currency-prefix">₹</span>
                      <input id="adultMargin" type="number" [(ngModel)]="adultMargin" (input)="calcAdultTotal()" min="0" placeholder="0" />
                    </div>
                  </div>
                </div>
              </div>

              <div class="price-block">
                <div class="price-header">
                  <span class="price-label">Price per Child</span>
                  <span class="price-total">₹ {{ childPrice | number }}</span>
                </div>
                <div class="price-sub-row">
                  <div class="form-field">
                    <label for="childSpends">Spends</label>
                    <div class="currency-input">
                      <span class="currency-prefix">₹</span>
                      <input id="childSpends" type="number" [(ngModel)]="childSpends" (input)="calcChildTotal()" min="0" placeholder="0" />
                    </div>
                  </div>
                  <div class="form-field">
                    <label for="childMargin">Margin</label>
                    <div class="currency-input">
                      <span class="currency-prefix">₹</span>
                      <input id="childMargin" type="number" [(ngModel)]="childMargin" (input)="calcChildTotal()" min="0" placeholder="0" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Advance / Token Booking Option -->
            <div class="token-booking-box" style="margin-top: 14px; padding: 12px; background: var(--primary-light, rgba(255,69,0,0.08)); border: 1px solid color-mix(in srgb, var(--primary, #ff4500) 25%, transparent); border-radius: 10px;">
              <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:13px; font-weight:600; color:#f4f4f8;">
                <input type="checkbox" [(ngModel)]="allowTokenPayment" style="width:16px; height:16px; accent-color:var(--primary, #ff4500);" />
                <span>Allow Advance / Token Booking</span>
              </label>
              <div *ngIf="allowTokenPayment" style="margin-top: 10px;">
                <label for="tokenAmount" style="display:block; font-size:12px; color:#9ca3af; margin-bottom:4px;">Token Amount per Seat (₹)</label>
                <div class="currency-input">
                  <span class="currency-prefix">₹</span>
                  <input id="tokenAmount" type="number" [(ngModel)]="tokenAmount" min="1" [max]="adultPrice > 1 ? adultPrice - 1 : 999999" placeholder="e.g. 1500" />
                </div>
                <span *ngIf="tokenAmount !== null && (tokenAmount <= 0 || (adultPrice > 0 && tokenAmount >= adultPrice))" style="display:block; margin-top:4px; font-size:11px; color:#f87171;">
                  Token amount must be greater than ₹0 and less than Adult Price (₹{{ adultPrice | number }}).
                </span>
              </div>
            </div>

            <div class="form-row" style="margin-top: 14px;">
              <div class="form-field">
                <label for="lastBookingDate">Last Booking Date</label>
                <input
                  id="lastBookingDate"
                  type="date"
                  [(ngModel)]="lastBookingDate"
                  [min]="todayDateStr()"
                  [max]="maxLastBookingDate() || '2099-12-31'"
                  [disabled]="!startDateTime"
                  appValidDate
                  dateLabel="Last Booking Date"
                  [dateNotInPast]="!isEditMode()"
                  [dateExternalError]="lastBookingDateRelationError"
                  placeholder="Select last booking date"
                  title="Must be strictly before Trip Start Date"
                  (input)="validateDateRelationships(false)"
                  (change)="onLastBookingDateChanged($event)"
                  (blur)="validateDateRelationships(true)"
                />
                <span class="field-hint" *ngIf="!startDateTime">Select Trip Start Date first to enable Last Booking Date.</span>
                <span class="field-hint" *ngIf="startDateTime && maxLastBookingDate()">Must be on or before {{ maxLastBookingDate() }}.</span>
              </div>
            </div>
          </div>

          <!-- Add Itinerary Section -->
          <div class="itinerary-section">
            <div class="itinerary-header">
              <h2 class="panel-title">
                Add Itinerary
                <span class="field-hint" *ngIf="maxItineraryDays() !== null" style="margin-left: 8px; font-weight: 400;">
                  ({{ itineraryDays.length }} / {{ maxItineraryDays() }} days)
                </span>
              </h2>
              <button
                type="button"
                class="btn-link-primary"
                [disabled]="maxItineraryDays() !== null && itineraryDays.length >= maxItineraryDays()!"
                [title]="maxItineraryDays() !== null && itineraryDays.length >= maxItineraryDays()! ? ('Maximum ' + maxItineraryDays() + ' day(s) allowed for this trip duration') : 'Add itinerary day'"
                (click)="addItineraryDay()"
              >
                Add Day
              </button>
            </div>

            <div
              class="days-stack"
              cdkDropList
              [cdkDropListData]="itineraryDays"
              (cdkDropListDropped)="onDayDrop($event)"
            >
              <div
                *ngFor="let day of itineraryDays; let dIndex = index"
                class="day-card"
                cdkDrag
                [cdkDragData]="day"
              >
                <!-- Compact Day Header (Chip + Drag Handle + Actions, No Redundant Headings) -->
                <div class="day-header">
                  <div class="day-header-left">
                    <button
                      type="button"
                      class="icon-box-btn drag-handle"
                      cdkDragHandle
                      title="Drag to reorder day"
                      aria-label="Drag to reorder day"
                    >
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                        <circle cx="5" cy="3.5" r="1.3"/><circle cx="11" cy="3.5" r="1.3"/>
                        <circle cx="5" cy="8" r="1.3"/><circle cx="11" cy="8" r="1.3"/>
                        <circle cx="5" cy="12.5" r="1.3"/><circle cx="11" cy="12.5" r="1.3"/>
                      </svg>
                    </button>
                    <span class="day-chip">Day {{ day.dayNumber }}</span>
                    <span class="day-date-chip" *ngIf="day.dayDate">{{ formatDayDate(day.dayDate) }}</span>
                  </div>

                  <div class="day-header-actions">
                    <button
                      type="button"
                      class="icon-box-btn icon-danger"
                      title="Delete Day"
                      aria-label="Delete Day"
                      (click)="requestDeleteDay(dIndex)"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="3 6 5 6 21 6"></polyline>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="icon-box-btn icon-add"
                      title="Add Schedule"
                      aria-label="Add Schedule"
                      (click)="openInlineScheduleForm(dIndex)"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <line x1="12" y1="5" x2="12" y2="19"></line>
                        <line x1="5" y1="12" x2="19" y2="12"></line>
                      </svg>
                    </button>
                  </div>
                </div>

                <!-- Drag & Drop Schedule List (User-controlled ordering via drag handle) -->
                <div
                  class="schedules-list"
                  cdkDropList
                  [cdkDropListData]="day.items"
                  (cdkDropListDropped)="onScheduleDrop(dIndex, $event)"
                >
                  <div
                    *ngFor="let item of day.items; let sIndex = index"
                    class="schedule-row-wrap"
                    cdkDrag
                    [cdkDragData]="item"
                  >
                    <div class="schedule-row">
                      <!-- Dedicated Drag Handle (cdkDragHandle) -->
                      <button
                        type="button"
                        class="icon-box-btn drag-handle"
                        cdkDragHandle
                        title="Drag to reorder"
                        aria-label="Drag to reorder schedule"
                      >
                        <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                          <circle cx="5" cy="3.5" r="1.3"/><circle cx="11" cy="3.5" r="1.3"/>
                          <circle cx="5" cy="8" r="1.3"/><circle cx="11" cy="8" r="1.3"/>
                          <circle cx="5" cy="12.5" r="1.3"/><circle cx="11" cy="12.5" r="1.3"/>
                        </svg>
                      </button>

                      <!-- Time -->
                      <span class="sched-time-pill">{{ item.timeString || '--:--' }}</span>

                      <!-- Title + Location + Notes -->
                      <div class="sched-activity-box">
                        <div class="sched-title-row">
                          <strong class="sched-title-text">{{ item.activity || 'Untitled Schedule' }}</strong>
                          <span class="sched-location-chip" *ngIf="item.location">📍 {{ item.location }}</span>
                        </div>
                        <span class="sched-sub-meta" *ngIf="item.notes || item.description">
                          {{ item.notes || item.description }}
                        </span>
                      </div>

                      <!-- Edit Schedule Button -->
                      <button
                        type="button"
                        class="icon-box-btn"
                        title="Edit schedule"
                        aria-label="Edit schedule"
                        (click)="startEditSchedule(dIndex, sIndex)"
                      >
                        ✎
                      </button>

                      <!-- Delete Schedule Button (Triggers Confirmation Dialog) -->
                      <button
                        type="button"
                        class="icon-box-btn icon-danger"
                        title="Delete schedule"
                        aria-label="Delete schedule"
                        (click)="requestDeleteSchedule(dIndex, sIndex)"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <polyline points="3 6 5 6 21 6"></polyline>
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        </svg>
                      </button>
                    </div>

                    <!-- Inline Edit Panel for Existing Schedule -->
                    <div class="inline-schedule-form edit-mode" *ngIf="editingScheduleKey === (dIndex + '-' + sIndex)">
                      <div class="inline-form-fields">
                        <div class="inline-field time-col">
                          <label>Time</label>
                          <input type="time" [(ngModel)]="editSchedDraft.timeString" />
                        </div>
                        <div class="inline-field activity-col">
                          <label>Schedule Title <span class="req">*</span></label>
                          <input type="text" [(ngModel)]="editSchedDraft.activity" placeholder="Enter schedule title" />
                        </div>
                        <div class="inline-field">
                          <label>Location</label>
                          <input type="text" [(ngModel)]="editSchedDraft.location" placeholder="Enter location (e.g. Meenakshi Temple)" />
                        </div>
                        <div class="inline-field">
                          <label>Description / Notes</label>
                          <input type="text" [(ngModel)]="editSchedDraft.notes" placeholder="Optional description or notes" />
                        </div>
                      </div>
                      <div class="inline-form-actions">
                        <button type="button" class="btn btn-outline-secondary btn-sm" (click)="cancelEditSchedule()">Cancel</button>
                        <button type="button" class="btn btn-primary btn-sm" (click)="saveEditSchedule(dIndex, sIndex)">Save Schedule</button>
                      </div>
                    </div>
                  </div>

                  <div *ngIf="day.items.length === 0 && activeInlineDayIndex !== dIndex" class="empty-day-hint">
                    No schedules added for Day {{ day.dayNumber }}. Click <strong>+</strong> to add one.
                  </div>
                </div>

                <!-- Inline Schedule Creation Row/Form (No Modal Popup) -->
                <div class="inline-schedule-form" *ngIf="activeInlineDayIndex === dIndex">
                  <div class="inline-form-header">
                    <span class="inline-form-title">New Schedule for Day {{ day.dayNumber }}</span>
                    <button
                      type="button"
                      class="close-inline-btn"
                      title="Close"
                      aria-label="Close schedule form"
                      (click)="requestCloseInlineScheduleForm()"
                    >✕</button>
                  </div>

                  <div class="inline-form-fields">
                    <div class="inline-field time-col">
                      <label>Time</label>
                      <input type="time" [(ngModel)]="inlineTime" />
                    </div>
                    <div class="inline-field activity-col">
                      <label>Activity Title <span class="req">*</span></label>
                      <input type="text" [(ngModel)]="inlineActivity" placeholder="Enter the itinerary" />
                    </div>
                    <div class="inline-field">
                      <label>Location</label>
                      <app-location-autocomplete
                        [(value)]="inlineLocation"
                        [bias]="destination || origin"
                        placeholder="Search activity location..."
                      />
                    </div>
                    <div class="inline-field">
                      <label>Notes</label>
                      <input type="text" [(ngModel)]="inlineNotes" placeholder="Optional notes" />
                    </div>
                  </div>

                  <div class="inline-form-actions">
                    <button type="button" class="btn btn-outline-secondary btn-sm" (click)="requestCloseInlineScheduleForm()">
                      Cancel
                    </button>
                    <button type="button" class="btn btn-primary btn-sm" (click)="commitInlineSchedule(dIndex)">
                      Add Schedule
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <!-- Phase 3 & 4: Preview & Publish Modal (Figma 143:1415) -->
      <div class="modal-backdrop" *ngIf="showPreviewModal" (click)="showPreviewModal = false">
        <div class="preview-modal" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <h3>Preview &amp; Publish</h3>
            <button type="button" class="close-x" (click)="showPreviewModal = false">✕</button>
          </div>

          <div class="validation-alert" *ngIf="publishValidationErrors.length > 0">
            <strong>Complete the following before publishing:</strong>
            <ul>
              <li *ngFor="let err of publishValidationErrors">{{ err }}</li>
            </ul>
          </div>

          <div class="preview-grid">
            <div class="preview-left">
              <div class="preview-thumb">
                <img *ngIf="thumbnailUrl" [src]="resolveAssetUrl(thumbnailUrl)" alt="Trip Thumbnail" />
                <div *ngIf="!thumbnailUrl" class="preview-thumb-placeholder">🌄</div>
              </div>
              <div class="preview-meta-row">
                <span class="preview-code">{{ tripCode || '#NEW' }}</span>
                <span class="preview-cat">{{ category }}</span>
              </div>
              <h4 class="preview-title">{{ tripName || 'Untitled Trip' }}</h4>
              <div class="preview-dates-row">
                <span>{{ startDateTime | date:'dd MMM yyyy' }} - {{ endDateTime | date:'dd MMM yyyy' }}</span>
                <span>{{ duration }}</span>
              </div>
              <div class="preview-price-row">
                <span class="text-success">/Adult - ₹{{ adultPrice | number }}</span>
                <span class="text-success">/Child - ₹{{ childPrice | number }}</span>
              </div>
              <div class="preview-facts">
                <div>🚌 {{ pickupDrop }}</div>
                <div>💺 {{ isUnlimitedSeats ? 'Unlimited Seats' : ((totalSeats || 0) + ' Seats') }}</div>
                <div>🍽️ {{ foodInfo }}</div>
              </div>
              <p class="preview-desc" *ngIf="description">{{ description }}</p>
            </div>

            <div class="preview-right">
              <h4 class="preview-journey-heading">Trip Journey</h4>
              <div class="preview-timeline">
                <ng-container *ngFor="let day of itineraryDays">
                  <div class="preview-day-item" *ngFor="let item of day.items">
                    <span class="timeline-dot"></span>
                    <div>
                      <div class="timeline-day-time">Day {{ day.dayNumber }} - ({{ item.timeString }})</div>
                      <div class="timeline-act">{{ item.activity }}</div>
                    </div>
                  </div>
                </ng-container>
              </div>
            </div>
          </div>

          <div class="preview-footer">
            <div class="last-booking-note">
              <span class="lbl">Last Booking Date</span>
              <strong>{{ (lastBookingDate || startDateTime) | date:'dd MMM yyyy' }}</strong>
            </div>
            <div class="preview-footer-actions">
              <button type="button" class="btn btn-outline-secondary" (click)="showPreviewModal = false">Edit</button>
              <button
                type="button"
                class="btn btn-primary"
                [disabled]="publishValidationErrors.length > 0 || publishing"
                (click)="confirmPublishFromPreview()"
              >
                {{ publishing ? 'Publishing...' : 'Publish' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Phase 5: Trip Created / Published Success Modal (Figma 138:393) -->
      <div class="modal-backdrop" *ngIf="showPublishSuccessModal">
        <div class="success-modal" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <h3>Trip Created</h3>
            <button type="button" class="close-x" (click)="goToTripDetails()">✕</button>
          </div>
          <div class="success-body">
            <p class="success-headline">
              Your trip {{ publishedTripCode }} ( {{ tripName }} ) was published successfully!
            </p>
            <p class="success-sub">Now your trip is ready to receive bookings.</p>

            <div class="success-actions">
              <button type="button" class="btn btn-outline-secondary" (click)="goToTripDetails()">View Details</button>
              <button type="button" class="btn btn-primary" (click)="goToBookingPage()">Go To Booking Page</button>
            </div>

            <div class="public-link-copy-box">
              <input type="text" readonly [value]="publishedPublicUrl" aria-label="Public trip URL" />
              <button type="button" class="btn btn-outline-secondary btn-sm" (click)="copyPublicUrl()">Copy</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Reusable Confirmation Dialog (Delete Schedule, Delete Day, Unsaved Close) -->
      <app-confirm-dialog
        [open]="confirmState.open"
        [title]="confirmState.title"
        [message]="confirmState.message"
        [warningText]="confirmState.warningText"
        [confirmLabel]="confirmState.confirmLabel"
        [cancelLabel]="confirmState.cancelLabel"
        [variant]="confirmState.variant"
        (confirm)="handleConfirmAction()"
        (cancel)="closeConfirmDialog()"
      ></app-confirm-dialog>
    </div>
  `,
  styles: [`
    .create-trip-page {
      padding: 24px 28px;
      max-width: 1560px;
      margin: 0 auto;
      color: var(--text-main, #f3f3f8);
    }

    /* Header */
    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 24px;
      gap: 16px;
      flex-wrap: wrap;
    }

    .title-row {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .page-title {
      font-size: 1.5rem;
      font-weight: 700;
      margin: 0;
      color: var(--text-main, #f3f3f8);
    }

    .page-subtitle {
      font-size: 0.84rem;
      color: var(--text-muted, #9c9cb2);
      margin-top: 4px;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .status-badge {
      font-size: 0.72rem;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: var(--radius-full, 9999px);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .status-draft { background: rgba(156, 163, 175, 0.16); color: #d1d5db; border: 1px solid #4b5563; }
    .status-upcoming { background: var(--info-bg, rgba(59, 130, 246, 0.12)); color: #93c5fd; border: 1px solid #1e40af; }
    .status-active { background: var(--success-bg, rgba(16, 185, 129, 0.12)); color: #6ee7b7; border: 1px solid #065f46; }
    .status-completed { background: rgba(107, 114, 128, 0.2); color: #9ca3af; border: 1px solid #374151; }
    .status-canceled { background: var(--danger-bg, rgba(239, 68, 68, 0.12)); color: #fca5a5; border: 1px solid #991b1b; }

    /* 2-Column Figma Layout */
    .trip-layout {
      display: grid;
      grid-template-columns: minmax(380px, 460px) 1fr;
      gap: 24px;
      align-items: start;
    }

    @media (max-width: 1024px) {
      .trip-layout {
        grid-template-columns: 1fr;
      }
    }

    .panel-card {
      background: var(--bg-card, #15151c);
      border: 1px solid var(--border-color, #262635);
      border-radius: var(--radius-md, 10px);
      padding: 20px;
    }

    .panel-title {
      font-size: 1rem;
      font-weight: 700;
      color: var(--text-main, #f3f3f8);
      margin: 0 0 18px;
    }

    /* Form Controls */
    .form-stack {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .form-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }

    @media (max-width: 560px) {
      .form-row {
        grid-template-columns: 1fr;
      }
    }

    .form-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    label {
      font-size: 0.78rem;
      font-weight: 500;
      color: var(--text-muted, #9c9cb2);
    }

    .req {
      color: var(--primary, #ff4500);
    }

    input, select, textarea {
      background: var(--bg-input, #1b1b24);
      border: 1px solid var(--bg-input-border, #282836);
      border-radius: var(--radius-sm, 6px);
      padding: 9px 12px;
      color: var(--text-main, #f3f3f8);
      font-size: 0.85rem;
      font-family: inherit;
      outline: none;
      width: 100%;
      transition: border-color 0.15s ease;
    }

    input:focus, select:focus, textarea:focus {
      border-color: var(--primary, #ff4500);
    }

    .thumb-preview {
      margin-top: 6px;
    }

    .thumb-preview img {
      max-width: 100%;
      max-height: 88px;
      border-radius: var(--radius-sm, 6px);
      border: 1px solid var(--border-color, #262635);
      object-fit: cover;
    }

    /* Pricing Blocks Matching Figma */
    .pricing-row {
      margin-top: 4px;
    }

    .price-block {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .price-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .price-label {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--text-main, #f3f3f8);
    }

    .price-total {
      font-size: 0.85rem;
      font-weight: 700;
      color: var(--success, #10b981);
    }

    .price-sub-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }

    .currency-input {
      position: relative;
      display: flex;
      align-items: center;
    }

    .currency-prefix {
      position: absolute;
      left: 10px;
      font-size: 0.8rem;
      color: var(--text-muted, #9c9cb2);
      pointer-events: none;
    }

    .currency-input input {
      padding-left: 24px;
    }

    .readonly-metric {
      background: var(--bg-input, #1b1b24);
      border: 1px solid var(--bg-input-border, #282836);
      border-radius: var(--radius-sm, 6px);
      padding: 9px 12px;
      font-size: 0.85rem;
      font-weight: 700;
      color: var(--success, #10b981);
    }

    .custom-fields-box {
      margin-top: 8px;
      padding-top: 14px;
      border-top: 1px solid var(--border-color, #262635);
    }

    .custom-heading {
      font-size: 0.84rem;
      font-weight: 700;
      color: var(--text-main, #f3f3f8);
      margin: 0 0 10px;
    }

    /* Right Column: Description & Itinerary */
    .right-column {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .description-panel {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .desc-label {
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--text-main, #f3f3f8);
    }

    .itinerary-section {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .itinerary-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .itinerary-header .panel-title {
      margin: 0;
    }

    .btn-link-primary {
      background: transparent;
      border: none;
      color: var(--primary, #ff4500);
      font-size: 0.88rem;
      font-weight: 600;
      cursor: pointer;
      padding: 4px 8px;
      border-radius: var(--radius-sm, 6px);
    }

    .btn-link-primary:hover {
      background: var(--primary-light, rgba(255, 69, 0, 0.12));
    }

    .days-stack {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .day-card {
      background: var(--bg-card, #15151c);
      border: 1px solid var(--border-color, #262635);
      border-radius: var(--radius-md, 10px);
      padding: 16px;
    }

    .day-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 12px;
      flex-wrap: wrap;
    }

    .day-header-left {
      display: flex;
      align-items: center;
      gap: 10px;
      flex: 1;
      min-width: 220px;
    }

    .day-label {
      font-size: 0.86rem;
      font-weight: 600;
      color: var(--text-main, #f3f3f8);
      white-space: nowrap;
    }

    .day-title-inline {
      background: transparent;
      border: 1px solid transparent;
      padding: 4px 8px;
      font-size: 0.84rem;
      color: var(--text-muted, #9c9cb2);
      max-width: 240px;
    }

    .day-title-inline:hover,
    .day-title-inline:focus {
      background: var(--bg-input, #1b1b24);
      border-color: var(--bg-input-border, #282836);
      color: var(--text-main, #f3f3f8);
    }

    .day-header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    /* Icon Box Buttons Matching Figma */
    .icon-box-btn {
      width: 34px;
      height: 34px;
      border-radius: var(--radius-sm, 6px);
      background: var(--bg-input, #1b1b24);
      border: 1px solid var(--bg-input-border, #282836);
      color: var(--text-muted, #9c9cb2);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
    }

    .icon-box-btn:hover:not(:disabled) {
      border-color: var(--border-light, #323245);
      color: var(--text-main, #f3f3f8);
    }

    .icon-box-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .icon-box-btn.icon-danger {
      color: var(--danger, #ef4444);
    }

    .icon-box-btn.icon-danger:hover {
      background: var(--danger-bg, rgba(239, 68, 68, 0.12));
      border-color: rgba(239, 68, 68, 0.4);
    }

    .icon-box-btn.icon-add {
      color: var(--primary, #ff4500);
    }

    .icon-box-btn.icon-add:hover {
      background: var(--primary-light, rgba(255, 69, 0, 0.12));
      border-color: color-mix(in srgb, var(--primary, #ff4500) 40%, transparent);
    }

    /* Drag & Drop Schedule List */
    .schedules-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-height: 20px;
    }

    .schedule-row {
      display: flex;
      align-items: center;
      gap: 10px;
      background: var(--bg-card, #15151c);
      border-radius: var(--radius-sm, 6px);
      transition: box-shadow 0.15s ease, background 0.15s ease;
    }

    .drag-handle {
      cursor: grab;
      touch-action: none;
      color: var(--text-dim, #64647c);
    }

    .drag-handle:hover {
      color: var(--text-main, #f3f3f8);
      border-color: var(--border-light, #323245);
    }

    .drag-handle:active {
      cursor: grabbing;
    }

    /* Angular CDK Drag States */
    .cdk-drag-preview {
      box-sizing: border-box;
      border-radius: var(--radius-sm, 6px);
      box-shadow: var(--shadow-lg, 0 10px 30px rgba(0, 0, 0, 0.65));
      background: #1f1f2b;
      border: 1px solid var(--primary, #ff4500);
      padding: 6px;
      opacity: 0.95;
    }

    .cdk-drag-placeholder {
      opacity: 0.3;
      border: 1px dashed var(--primary, #ff4500);
      border-radius: var(--radius-sm, 6px);
    }

    .cdk-drag-animating {
      transition: transform 200ms cubic-bezier(0, 0, 0.2, 1);
    }

    .schedules-list.cdk-drop-list-dragging .schedule-row:not(.cdk-drag-placeholder) {
      transition: transform 200ms cubic-bezier(0, 0, 0.2, 1);
    }

    .sched-time-box {
      width: 132px;
      flex-shrink: 0;
    }

    .sched-time-input {
      height: 36px;
      padding: 6px 10px;
      font-size: 0.84rem;
    }

    .sched-activity-box {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .sched-activity-input {
      height: 36px;
      padding: 6px 12px;
      font-size: 0.85rem;
    }

    .sched-sub-meta {
      font-size: 0.72rem;
      color: var(--text-muted, #9c9cb2);
      padding-left: 4px;
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }

    @media (max-width: 640px) {
      .schedule-row {
        flex-wrap: wrap;
        padding: 8px;
        border: 1px solid var(--border-color, #262635);
      }
      .sched-time-box {
        width: 120px;
      }
      .sched-activity-box {
        flex: 1 1 180px;
      }
    }

    .empty-day-hint {
      font-size: 0.8rem;
      color: var(--text-dim, #64647c);
      padding: 10px 4px;
    }

    /* Inline Schedule Creation Form */
    .inline-schedule-form {
      margin-top: 12px;
      background: #191924;
      border: 1px solid var(--border-light, #323245);
      border-radius: var(--radius-sm, 6px);
      padding: 14px;
    }

    .inline-form-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }

    .inline-form-title {
      font-size: 0.84rem;
      font-weight: 700;
      color: var(--primary, #ff4500);
    }

    .close-inline-btn {
      background: transparent;
      border: none;
      color: var(--text-muted, #9c9cb2);
      font-size: 1rem;
      cursor: pointer;
      padding: 2px 6px;
      border-radius: 4px;
    }

    .close-inline-btn:hover {
      color: var(--text-main, #f3f3f8);
      background: rgba(255, 255, 255, 0.06);
    }

    .inline-form-fields {
      display: grid;
      grid-template-columns: 110px 1.2fr 1.2fr 1fr;
      gap: 10px;
      align-items: end;
    }

    @media (max-width: 720px) {
      .inline-form-fields {
        grid-template-columns: 1fr;
      }
    }

    .inline-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .inline-field.full-span {
      grid-column: 1 / -1;
    }

    .inline-form-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 12px;
    }

    /* Buttons */
    .btn {
      padding: 9px 18px;
      border-radius: var(--radius-sm, 6px);
      font-weight: 600;
      font-size: 0.85rem;
      cursor: pointer;
      border: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      transition: background 0.15s ease, border-color 0.15s ease;
    }

    .btn-primary {
      background: var(--primary, #ff4500);
      color: #fff;
    }

    .btn-primary:hover {
      background: var(--primary-hover, #e03d00);
    }

    .btn-outline-secondary {
      background: transparent;
      color: var(--primary, #ff4500);
      border: 1px solid var(--primary, #ff4500);
    }

    .btn-outline-secondary:hover {
      background: var(--primary-light, rgba(255, 69, 0, 0.12));
    }

    .btn-sm {
      padding: 6px 12px;
      font-size: 0.78rem;
    }

    .btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .published-warning-banner {
      display: flex;
      align-items: center;
      gap: 10px;
      background: var(--warning-bg, rgba(245, 158, 11, 0.12));
      border: 1px solid rgba(245, 158, 11, 0.4);
      color: var(--warning, #f59e0b);
      padding: 10px 14px;
      border-radius: var(--radius-sm, 6px);
      font-size: 0.84rem;
      margin-bottom: 18px;
    }

    /* Preview & Success Modals */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.76);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1050;
      padding: 16px;
      backdrop-filter: blur(4px);
    }

    .preview-modal, .success-modal {
      background: var(--bg-modal, #181822);
      border: 1px solid var(--border-light, #323245);
      border-radius: var(--radius-lg, 14px);
      width: 100%;
      max-width: 780px;
      padding: 22px 24px;
      box-shadow: var(--shadow-lg);
      max-height: 90vh;
      overflow-y: auto;
    }

    .success-modal {
      max-width: 520px;
    }

    .modal-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16px;
    }

    .modal-header h3 {
      margin: 0;
      font-size: 1.15rem;
    }

    .close-x {
      background: transparent;
      border: none;
      color: var(--text-muted);
      font-size: 1.1rem;
      cursor: pointer;
    }

    .validation-alert {
      background: var(--danger-bg, rgba(239, 68, 68, 0.12));
      border: 1px solid rgba(239, 68, 68, 0.4);
      color: #fca5a5;
      padding: 10px 14px;
      border-radius: var(--radius-sm, 6px);
      font-size: 0.82rem;
      margin-bottom: 14px;
    }

    .validation-alert ul {
      margin: 6px 0 0 18px;
    }

    .preview-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
      border-top: 1px solid var(--border-color);
      border-bottom: 1px solid var(--border-color);
      padding: 16px 0;
    }

    @media (max-width: 700px) {
      .preview-grid {
        grid-template-columns: 1fr;
      }
    }

    .preview-thumb {
      height: 150px;
      background: var(--bg-input);
      border-radius: var(--radius-sm);
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 12px;
    }

    .preview-thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .field-hint {
      font-size: 0.74rem;
      color: var(--text-muted, #94a3b8);
      margin-top: 4px;
    }

    .day-chip {
      background: var(--primary-light, rgba(255, 69, 0, 0.14));
      border: 1px solid color-mix(in srgb, var(--primary, #ff4500) 35%, transparent);
      color: var(--primary, #ff4500);
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 0.76rem;
      font-weight: 700;
      white-space: nowrap;
    }

    .day-date-chip {
      font-size: 0.76rem;
      color: var(--text-muted, #94a3b8);
      white-space: nowrap;
    }

    .schedule-row-wrap {
      display: flex;
      flex-direction: column;
      gap: 8px;
      background: #14141d;
      border: 1px solid #242434;
      border-radius: 10px;
      padding: 10px 12px;
      margin-bottom: 8px;
      transition: transform 0.18s ease, box-shadow 0.18s ease;
    }

    .schedule-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .sched-time-pill {
      font-size: 0.78rem;
      font-weight: 700;
      color: #e2e8f0;
      background: #1d1d2b;
      padding: 4px 8px;
      border-radius: 6px;
      white-space: nowrap;
    }

    .sched-title-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }

    .sched-title-text {
      color: #fff;
      font-size: 0.88rem;
    }

    .sched-location-chip {
      font-size: 0.76rem;
      color: #93c5fd;
      background: rgba(59, 130, 246, 0.12);
      border: 1px solid rgba(59, 130, 246, 0.25);
      padding: 2px 8px;
      border-radius: 999px;
    }

    .sched-type-pill {
      font-size: 0.72rem;
      font-weight: 600;
      color: #cbd5e1;
      background: #232333;
      padding: 2px 7px;
      border-radius: 6px;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }

    .bottom-action-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 14px;
      margin-top: 24px;
      padding: 18px 22px;
      background: #14141c;
      border: 1px solid #242434;
      border-radius: 12px;
    }

    .bottom-secondary-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .btn-publish-orange {
      background: var(--primary, #ff4500);
      color: #fff;
      border: none;
      padding: 11px 24px;
      border-radius: 8px;
      font-weight: 700;
      font-size: 0.92rem;
      cursor: pointer;
      box-shadow: 0 6px 20px var(--primary-glow, rgba(255, 69, 0, 0.3));
      transition: background 0.15s, transform 0.15s;
    }

    .btn-publish-orange:hover {
      background: var(--primary-hover, #e03d00);
      transform: translateY(-1px);
    }

    .day-card.cdk-drag-preview {
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.65);
      border-color: var(--primary, #ff4500);
    }

    .day-card.cdk-drag-placeholder {
      opacity: 0.35;
      border: 1px dashed var(--primary, #ff4500);
    }

    .preview-thumb-placeholder {
      font-size: 2.4rem;
    }

    .preview-meta-row, .preview-dates-row, .preview-price-row {
      display: flex;
      justify-content: space-between;
      font-size: 0.8rem;
      color: var(--text-muted);
      margin-bottom: 6px;
    }

    .preview-title {
      font-size: 1.1rem;
      margin: 0 0 6px;
    }

    .text-success {
      color: var(--success, #10b981);
      font-weight: 600;
    }

    .preview-facts {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 0.82rem;
      margin: 10px 0;
    }

    .preview-desc {
      font-size: 0.82rem;
      color: var(--text-muted);
      line-height: 1.5;
    }

    .preview-journey-heading {
      font-size: 0.95rem;
      margin: 0 0 12px;
    }

    .preview-timeline {
      display: flex;
      flex-direction: column;
      gap: 12px;
      max-height: 320px;
      overflow-y: auto;
    }

    .preview-day-item {
      display: flex;
      gap: 10px;
      align-items: flex-start;
    }

    .timeline-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--text-muted);
      margin-top: 4px;
      flex-shrink: 0;
    }

    .timeline-day-time {
      font-size: 0.74rem;
      color: var(--text-muted);
    }

    .timeline-act {
      font-size: 0.85rem;
      font-weight: 600;
    }

    .preview-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 16px;
      gap: 12px;
    }

    .last-booking-note .lbl {
      display: block;
      font-size: 0.72rem;
      color: var(--text-muted);
    }

    .preview-footer-actions {
      display: flex;
      gap: 10px;
    }

    .success-body {
      text-align: center;
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 8px 0;
    }

    .success-headline {
      color: var(--success, #10b981);
      font-weight: 700;
      font-size: 0.98rem;
    }

    .success-sub {
      color: var(--text-muted);
      font-size: 0.86rem;
    }

    .success-actions {
      display: flex;
      justify-content: center;
      gap: 12px;
    }

    .public-link-copy-box {
      display: flex;
      gap: 8px;
      margin-top: 6px;
    }
  `]
})
export class CreateTripComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  isEditMode = signal<boolean>(false);
  isCloneMode = signal<boolean>(false);
  editTripId: string | null = null;
  isPublishedTrip = false;

  // Preview & Publish Success Modals
  showPreviewModal = false;
  showPublishSuccessModal = false;
  publishing = false;
  publishValidationErrors: string[] = [];
  publishedTripId = '';
  publishedTripCode = '';
  publishedPublicUrl = '';
  publishedPublicSlug = '';

  // Trip Core Details (No arbitrary defaults; placeholders guide user input)
  tripCode = '';
  tripName = '';
  category = '';
  status = 'Draft';
  thumbnailUrl = '';
  origin = '';
  destination = '';
  via = '';
  @ViewChildren(ValidDateDirective) dateDirectives?: QueryList<ValidDateDirective>;

  startDateTime = '';
  endDateTime = '';
  lastBookingDate = '';
  startDateRelationError = '';
  endDateRelationError = '';
  lastBookingDateRelationError = '';
  duration = '';
  totalSeats: number | null = null;
  isUnlimitedSeats = false;
  foodInfo = '';
  pickupDrop = '';
  description = '';
  routePoints: EditableRoutePoint[] = [];

  locationSuggestions: string[] = [
    'Tirunelveli', 'Kochi', 'Munnar', 'Ooty', 'Kodaikanal',
    'Coimbatore', 'Madurai', 'Theni', 'Wayanad', 'Alleppey',
    'Bangalore', 'Chennai', 'Goa', 'Meghalaya'
  ];

  // Pricing
  adultSpends: number | null = null;
  adultMargin: number | null = null;
  adultPrice = 0;
  childSpends: number | null = null;
  childMargin: number | null = null;
  childPrice = 0;
  allowTokenPayment = false;
  tokenAmount: number | null = null;

  // Dynamic Custom Fields
  tripCustomFields: CustomField[] = [];
  customFieldValues: Record<string, any> = {};

  // Itinerary Days & Schedules (Starts with Day 1 only)
  itineraryDays: EditableDay[] = [
    {
      dayNumber: 1,
      title: '',
      dayDate: '',
      items: []
    }
  ];

  // Inline Schedule Edit State
  editingScheduleKey: string | null = null;
  editSchedDraft: EditableScheduleItem = {
    timeString: DEFAULT_INLINE_TIME,
    activity: '',
    activityType: DEFAULT_INLINE_TYPE,
    status: DEFAULT_INLINE_STATUS,
    location: '',
    notes: '',
    sortOrder: 0
  };

  // Inline Schedule Creation State
  activeInlineDayIndex: number | null = null;
  inlineTime = DEFAULT_INLINE_TIME;
  inlineActivity = '';
  inlineType = DEFAULT_INLINE_TYPE;
  inlineLocation = '';
  inlineNotes = '';

  // Reusable Confirmation Dialog State
  confirmState: ConfirmDialogState = {
    open: false,
    title: '',
    message: '',
    confirmLabel: 'Confirm',
    cancelLabel: 'Cancel',
    variant: 'danger',
    action: null
  };

  ngOnInit() {
    this.loadCustomFields();

    this.route.params
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        if (params['id']) {
          this.isEditMode.set(true);
          this.isCloneMode.set(false);
          this.editTripId = params['id'];
          this.loadTripFromSource(params['id'], false);
        }
      });

    this.route.queryParams
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(qParams => {
        const cloneId = qParams['cloneFrom'];
        if (cloneId && !this.route.snapshot.params['id']) {
          this.isEditMode.set(false);
          this.isCloneMode.set(true);
          this.editTripId = null;
          this.loadTripFromSource(cloneId, true);
        }
      });
  }

  loadCustomFields() {
    this.api.getCustomFields('Trip')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: fields => {
          this.tripCustomFields = fields || [];
          this.cdr.markForCheck();
        }
      });
  }

  parseOptions(json?: string): string[] {
    if (!json) return [];
    try {
      const parsed = JSON.parse(json);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  loadTripFromSource(id: string, isClone = false) {
    this.api.getTripById(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: trip => {
          if (!isClone && trip.status === 'Completed') {
            this.toast.error('Completed trips cannot be edited. Use Clone Trip instead.');
            this.router.navigate(['/trips', trip.id]);
            return;
          }
          this.tripCode = isClone ? '' : trip.tripCode;
          this.tripName = isClone ? `${trip.name} (Copy)` : trip.name;
          this.thumbnailUrl = trip.thumbnailUrl || '';
          this.status = isClone ? 'Draft' : (trip.status || 'Draft');
          this.isPublishedTrip = isClone ? false : trip.isPublished;
          this.category = trip.category;
          this.origin = trip.origin;
          this.destination = trip.destination;
          this.via = trip.via || '';
          this.startDateTime = this.formatIsoToLocalDateTime(trip.startDateTime);
          this.endDateTime = this.formatIsoToLocalDateTime(trip.endDateTime);
          this.lastBookingDate = trip.lastBookingDate ? this.formatIsoToLocalDate(trip.lastBookingDate) : this.startDateTime.substring(0, 10);
          this.duration = trip.duration;
          this.totalSeats = trip.totalSeats;
          this.isUnlimitedSeats = !!trip.isUnlimitedSeats;
          this.foodInfo = trip.foodInfo;
          this.pickupDrop = trip.pickupDrop;
          this.description = trip.description || '';
          this.adultSpends = trip.adultSpends;
          this.adultMargin = trip.adultMargin;
          this.adultPrice = trip.adultPrice;
          this.childSpends = trip.childSpends;
          this.childMargin = trip.childMargin;
          this.childPrice = trip.childPrice;
          this.allowTokenPayment = !!trip.allowTokenPayment;
          this.tokenAmount = trip.tokenAmount ?? null;
          this.routePoints = (trip as any).routePoints?.map((point: any) => ({
            id: point.id,
            pointType: point.pointType,
            name: point.name,
            address: point.address || '',
            placeId: point.placeId || '',
            latitude: point.latitude,
            longitude: point.longitude,
            sortOrder: point.sortOrder
          })) || [];

          if (trip.customFieldsJson) {
            try {
              this.customFieldValues = JSON.parse(trip.customFieldsJson);
            } catch {
              this.customFieldValues = {};
            }
          }

          if (trip.days && trip.days.length > 0) {
            this.itineraryDays = trip.days.map(d => ({
              id: isClone ? undefined : d.id,
              dayNumber: d.dayNumber,
              title: d.title || `Day ${d.dayNumber}`,
              dayDate: d.dayDate,
              items: (d.schedules || []).map((s, idx) => ({
                id: isClone ? undefined : s.id,
                timeString: this.normalizeTimeForInput(s.timeString),
                activity: s.activity,
                description: s.description,
                origin: s.origin,
                destination: s.destination,
                activityType: s.activityType || DEFAULT_INLINE_TYPE,
                status: s.status || DEFAULT_INLINE_STATUS,
                location: s.location,
                notes: s.notes,
                sortOrder: s.sortOrder ?? idx
              }))
            }));
          }
          this.cdr.markForCheck();
        }
      });
  }

  private normalizeTimeForInput(raw?: string): string {
    if (!raw) return DEFAULT_INLINE_TIME;
    const trimmed = raw.trim();
    if (/^\d{2}:\d{2}$/.test(trimmed)) return trimmed;
    const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(trimmed);
    if (!match) return DEFAULT_INLINE_TIME;
    let hours = parseInt(match[1], 10);
    const mins = match[2];
    const period = match[3].toUpperCase();
    if (period === 'PM' && hours < 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
    return `${hours.toString().padStart(2, '0')}:${mins}`;
  }

  calcAdultTotal() {
    this.adultPrice = (Number(this.adultSpends) || 0) + (Number(this.adultMargin) || 0);
  }

  calcChildTotal() {
    this.childPrice = (Number(this.childSpends) || 0) + (Number(this.childMargin) || 0);
  }

  private formatLocalDate(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  todayDateStr(): string {
    return this.formatLocalDate(new Date());
  }

  todayDateTimeStr(): string {
    return `${this.todayDateStr()}T00:00`;
  }

  maxLastBookingDate(): string {
    if (!this.startDateTime) return '';
    const start = new Date(this.startDateTime);
    if (isNaN(start.getTime())) return '';
    const prev = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1);
    return this.formatLocalDate(prev);
  }

  onLastBookingDateChanged(_event?: Event) {
    this.validateDateRelationships(true);
  }

  validateDateRelationships(forceShow = false): boolean {
    this.startDateRelationError = '';
    this.endDateRelationError = '';
    this.lastBookingDateRelationError = '';

    const startParsed = parseStrictDateTimeLocal(this.startDateTime);
    const endParsed = parseStrictDateTimeLocal(this.endDateTime);
    const lbdParsed = parseStrictDateOnly(this.lastBookingDate);

    if (this.startDateTime && !startParsed && forceShow) {
      this.startDateRelationError = 'Please enter a valid Start Date & Time.';
    }
    if (this.endDateTime && !endParsed && forceShow) {
      this.endDateRelationError = 'Please enter a valid End Date & Time.';
    } else if (startParsed && endParsed && endParsed.localDate <= startParsed.localDate) {
      this.endDateRelationError = 'End Date & Time must be after Start Date & Time.';
    }

    if (this.lastBookingDate && !lbdParsed && forceShow) {
      this.lastBookingDateRelationError = 'Please enter a valid Last Booking Date.';
    } else if (lbdParsed && startParsed) {
      const maxAllowed = this.maxLastBookingDate();
      if (maxAllowed && lbdParsed.iso > maxAllowed) {
        this.lastBookingDateRelationError = 'Last Booking Date must be strictly before Trip Start Date.';
      }
    }

    this.cdr.markForCheck();
    return !this.startDateRelationError && !this.endDateRelationError && !this.lastBookingDateRelationError;
  }

  onOriginChanged(nextOrigin: string) {
    this.origin = nextOrigin;
    if (!this.isEditMode() && this.itineraryDays.length > 0) {
      const trimmed = (nextOrigin || '').trim();
      const day1 = this.itineraryDays[0];
      if (day1.items.length === 0) {
        if (trimmed) {
          const parsedStart = this.startDateTime ? parseStrictDateTimeLocal(this.startDateTime) : null;
          const timeStr = parsedStart
            ? `${String(parsedStart.hours).padStart(2, '0')}:${String(parsedStart.minutes).padStart(2, '0')}`
            : DEFAULT_INLINE_TIME;
          day1.items = [{
            timeString: timeStr,
            activity: `Trip starts from ${trimmed}`,
            activityType: 'Departure',
            status: 'Scheduled',
            location: trimmed,
            notes: '',
            sortOrder: 0
          }];
        }
      } else {
        const firstItem = day1.items[0];
        if (firstItem.activity.startsWith('Trip starts') || firstItem.activity === 'Trip Started') {
          firstItem.activity = trimmed ? `Trip starts from ${trimmed}` : 'Trip Started';
          firstItem.location = trimmed;
        }
      }
    }
  }

  private formatIsoToLocalDateTime(iso: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.substring(0, 16);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
  }

  private formatIsoToLocalDate(iso: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.substring(0, 10);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  private validateAllDatesBeforeSubmit(): boolean {
    const relValid = this.validateDateRelationships(true);
    let firstError: string | null = null;
    this.dateDirectives?.forEach((dir) => {
      const err = dir.evaluate(true);
      if (err && !firstError) firstError = err;
    });
    if (!firstError && !relValid) {
      firstError = this.startDateRelationError || this.endDateRelationError || this.lastBookingDateRelationError;
    }
    if (firstError) {
      this.toast.error(firstError);
      setTimeout(() => {
        const firstInvalid = document.querySelector<HTMLElement>('.global-date-invalid');
        if (firstInvalid) {
          firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
          firstInvalid.focus();
        }
      });
      return false;
    }
    return true;
  }

  onDatesChanged() {
    this.validateDateRelationships(true);
    if (this.startDateTime) {
      const startParsed = parseStrictDateTimeLocal(this.startDateTime);
      if (startParsed) {
        const start = startParsed.localDate;
        const startTimeStr = `${String(startParsed.hours).padStart(2, '0')}:${String(startParsed.minutes).padStart(2, '0')}`;

        // Derive itinerary day dates from Start Date
        this.itineraryDays = this.itineraryDays.map((day, idx) => {
          const shifted = new Date(start.getFullYear(), start.getMonth(), start.getDate() + idx);
          return { ...day, dayDate: shifted.toISOString() };
        });

        // Bug 21: Default Day 1 first schedule to trip start time & Trip Started (editable)
        if (!this.isEditMode() && this.itineraryDays.length > 0) {
          const day1 = this.itineraryDays[0];
          const originLabel = this.origin.trim() ? `Trip starts from ${this.origin.trim()}` : 'Trip Started';
          if (day1.items.length === 0) {
            day1.items = [{
              timeString: startTimeStr,
              activity: originLabel,
              activityType: 'Departure',
              status: 'Scheduled',
              location: this.origin.trim(),
              notes: '',
              sortOrder: 0
            }];
          } else if (day1.items[0].activity.startsWith('Trip starts') || day1.items[0].activity === 'Trip Started') {
            day1.items[0].timeString = startTimeStr;
            day1.items[0].activity = originLabel;
            if (!day1.items[0].location) day1.items[0].location = this.origin.trim();
          }
        }

        // Bug 24: Compute calendar day span (tonight -> tomorrow evening = 2 calendar days)
        const endParsed = parseStrictDateTimeLocal(this.endDateTime);
        if (endParsed && endParsed.localDate > start) {
          const startMid = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
          const endMid = new Date(endParsed.date.year, endParsed.date.month - 1, endParsed.date.day).getTime();
          const diffDays = Math.max(1, Math.round((endMid - startMid) / (1000 * 60 * 60 * 24)) + 1);
          this.duration = `${diffDays}D ${Math.max(0, diffDays - 1)}N`;
          if (this.itineraryDays.length < diffDays && diffDays <= 60) {
            const added = [...this.itineraryDays];
            for (let d = added.length + 1; d <= diffDays; d++) {
              const shifted = new Date(start.getFullYear(), start.getMonth(), start.getDate() + (d - 1));
              added.push({
                dayNumber: d,
                title: '',
                dayDate: shifted.toISOString(),
                items: []
              });
            }
            this.itineraryDays = added;
          } else if (this.itineraryDays.length > diffDays) {
            this.itineraryDays = this.itineraryDays.slice(0, diffDays);
            this.toast.info(`Itinerary adjusted to ${diffDays} day(s) to match trip duration.`);
          }
        }

        if (this.isEditMode()) {
          this.toast.info('Itinerary day dates updated to match Start Date.');
        }
      }
    }
  }

  formatDayDate(dayDateStr?: string): string {
    if (!dayDateStr) return '';
    try {
      const d = new Date(dayDateStr);
      return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return '';
    }
  }

  resolveAssetUrl(url?: string): string {
    return this.api.resolveAssetUrl(url);
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      this.api.uploadFile(file, 'thumbnails')
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: res => {
            this.thumbnailUrl = res.fileUrl;
            this.toast.success('Thumbnail uploaded successfully.');
            this.cdr.markForCheck();
          },
          error: () => {
            this.cdr.markForCheck();
          }
        });
    }
  }

  // =========================================================================
  // Itinerary Day Operations
  // =========================================================================
  onUnlimitedSeatsToggle() {
    if (this.isUnlimitedSeats) {
      this.totalSeats = 0;
    } else if (!this.totalSeats) {
      this.totalSeats = null;
    }
  }

  maxItineraryDays(): number | null {
    const startParsed = parseStrictDateTimeLocal(this.startDateTime);
    const endParsed = parseStrictDateTimeLocal(this.endDateTime);
    if (startParsed && endParsed && endParsed.localDate > startParsed.localDate) {
      const startMid = new Date(startParsed.date.year, startParsed.date.month - 1, startParsed.date.day).getTime();
      const endMid = new Date(endParsed.date.year, endParsed.date.month - 1, endParsed.date.day).getTime();
      const diffDays = Math.max(1, Math.round((endMid - startMid) / (1000 * 60 * 60 * 24)) + 1);
      if (diffDays > 0) return diffDays;
    }
    const m = /^(\d+)/.exec((this.duration || '').trim());
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > 0) return n;
    }
    return null;
  }

  addItineraryDay() {
    const maxDays = this.maxItineraryDays();
    if (maxDays !== null && this.itineraryDays.length >= maxDays) {
      this.toast.error(`Trip duration is ${maxDays} day(s). You can only add up to ${maxDays} itinerary day(s).`);
      return;
    }

    const nextDay = this.itineraryDays.length + 1;
    let dayDateIso = '';
    if (this.startDateTime) {
      const start = new Date(this.startDateTime);
      if (!isNaN(start.getTime())) {
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + (nextDay - 1));
        dayDateIso = d.toISOString();
      }
    }

    this.itineraryDays = [
      ...this.itineraryDays,
      {
        dayNumber: nextDay,
        title: '',
        dayDate: dayDateIso,
        items: []
      }
    ];
  }

  onDayDrop(event: CdkDragDrop<EditableDay[]>) {
    if (event.previousIndex === event.currentIndex) return;

    const updated = [...this.itineraryDays];
    moveItemInArray(updated, event.previousIndex, event.currentIndex);
    const start = this.startDateTime ? new Date(this.startDateTime) : null;
    updated.forEach((day, idx) => {
      day.dayNumber = idx + 1;
      if (start && !isNaN(start.getTime())) {
        day.dayDate = new Date(start.getFullYear(), start.getMonth(), start.getDate() + idx).toISOString();
      }
    });
    this.itineraryDays = updated;
    this.editingScheduleKey = null;
    this.toast.success('Itinerary day order updated.');
  }

  startEditSchedule(dayIndex: number, itemIndex: number) {
    const item = this.itineraryDays[dayIndex].items[itemIndex];
    this.editSchedDraft = { ...item };
    this.editingScheduleKey = `${dayIndex}-${itemIndex}`;
  }

  cancelEditSchedule() {
    this.editingScheduleKey = null;
  }

  saveEditSchedule(dayIndex: number, itemIndex: number) {
    if (!this.editSchedDraft.activity?.trim()) {
      this.toast.error('Schedule title is required.');
      return;
    }
    const day = this.itineraryDays[dayIndex];
    const updatedItem: EditableScheduleItem = {
      ...day.items[itemIndex],
      timeString: this.editSchedDraft.timeString || DEFAULT_INLINE_TIME,
      activity: this.editSchedDraft.activity.trim(),
      activityType: this.editSchedDraft.activityType || DEFAULT_INLINE_TYPE,
      location: this.editSchedDraft.location?.trim() || '',
      notes: this.editSchedDraft.notes?.trim() || ''
    };
    day.items = day.items.map((it, idx) => idx === itemIndex ? updatedItem : it);
    this.editingScheduleKey = null;

    if (this.isEditMode() && this.editTripId && updatedItem.id) {
      this.api.updateSchedule(this.editTripId, updatedItem.id, {
        dayNumber: day.dayNumber,
        dayDate: day.dayDate || new Date().toISOString(),
        timeString: updatedItem.timeString,
        activity: updatedItem.activity,
        activityType: updatedItem.activityType,
        status: updatedItem.status,
        location: updatedItem.location,
        notes: updatedItem.notes,
        sortOrder: updatedItem.sortOrder
      }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => this.toast.success('Schedule updated.'),
      });
    } else {
      this.toast.success('Schedule updated.');
    }
  }

  requestDeleteDay(index: number) {
    const day = this.itineraryDays[index];
    const scheduleCount = day.items.length;
    this.openConfirmDialog({
      title: `Delete Day ${day.dayNumber}`,
      message: `Are you sure you want to delete Day ${day.dayNumber}?`,
      warningText: scheduleCount > 0
        ? `This day contains ${scheduleCount} scheduled item(s) that will also be permanently removed.`
        : undefined,
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      variant: 'danger',
      action: () => this.executeDeleteDay(index)
    });
  }

  private executeDeleteDay(index: number) {
    if (this.activeInlineDayIndex === index) {
      this.closeInlineScheduleForm();
    } else if (this.activeInlineDayIndex !== null && this.activeInlineDayIndex > index) {
      this.activeInlineDayIndex--;
    }

    const updated = this.itineraryDays.filter((_, idx) => idx !== index);
    updated.forEach((day, idx) => {
      day.dayNumber = idx + 1;
    });
    this.itineraryDays = updated;
    this.toast.success('Day removed from itinerary.');
  }

  // =========================================================================
  // Drag & Drop Schedule Reordering (Manual User-Controlled Sequence)
  // =========================================================================
  onScheduleDrop(dayIndex: number, event: CdkDragDrop<EditableScheduleItem[]>) {
    if (event.previousIndex === event.currentIndex) return;

    const day = this.itineraryDays[dayIndex];
    const updatedItems = [...day.items];
    moveItemInArray(updatedItems, event.previousIndex, event.currentIndex);
    updatedItems.forEach((item, idx) => {
      item.sortOrder = idx;
    });
    day.items = updatedItems;

    // Persist once on drop completion if trip & schedules already exist in DB
    if (this.isEditMode() && this.editTripId) {
      const persistedItems = updatedItems
        .filter(item => !!item.id)
        .map(item => ({ scheduleId: item.id!, sortOrder: item.sortOrder }));

      if (persistedItems.length > 0) {
        this.api.reorderSchedules(this.editTripId, persistedItems)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => this.toast.success('Schedule order updated.')
          });
      }
    }
  }

  // =========================================================================
  // Delete Schedule (With Confirmation)
  // =========================================================================
  requestDeleteSchedule(dayIndex: number, itemIndex: number) {
    const item = this.itineraryDays[dayIndex].items[itemIndex];
    const label = item.activity?.trim() ? `"${item.activity.trim()}"` : 'this schedule';

    this.openConfirmDialog({
      title: 'Delete Schedule',
      message: `Are you sure you want to delete ${label}? This action cannot be undone.`,
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      variant: 'danger',
      action: () => this.executeDeleteSchedule(dayIndex, itemIndex)
    });
  }

  private executeDeleteSchedule(dayIndex: number, itemIndex: number) {
    const day = this.itineraryDays[dayIndex];
    const item = day.items[itemIndex];
    const updatedItems = day.items.filter((_, idx) => idx !== itemIndex);
    updatedItems.forEach((sched, idx) => {
      sched.sortOrder = idx;
    });
    day.items = updatedItems;

    if (this.isEditMode() && this.editTripId && item.id) {
      this.api.deleteSchedule(this.editTripId, item.id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: () => this.toast.success('Schedule deleted.')
        });
    } else {
      this.toast.success('Schedule removed.');
    }
  }

  // =========================================================================
  // Inline Schedule Form & Unsaved Close Confirmation
  // =========================================================================
  openInlineScheduleForm(dayIndex: number) {
    if (this.activeInlineDayIndex !== null && this.activeInlineDayIndex !== dayIndex && this.hasUnsavedScheduleChanges()) {
      this.openConfirmDialog({
        title: 'Discard unsaved changes?',
        message: 'You have unsaved schedule details. Do you want to discard them and switch days?',
        confirmLabel: 'Discard',
        cancelLabel: 'Keep Editing',
        variant: 'warning',
        action: () => this.activateInlineScheduleForm(dayIndex)
      });
      return;
    }

    this.activateInlineScheduleForm(dayIndex);
  }

  private activateInlineScheduleForm(dayIndex: number) {
    this.activeInlineDayIndex = dayIndex;
    this.inlineTime = DEFAULT_INLINE_TIME;
    this.inlineActivity = '';
    this.inlineType = DEFAULT_INLINE_TYPE;
    this.inlineLocation = '';
    this.inlineNotes = '';
  }

  hasUnsavedScheduleChanges(): boolean {
    return (
      this.inlineActivity.trim().length > 0 ||
      this.inlineLocation.trim().length > 0 ||
      this.inlineNotes.trim().length > 0 ||
      this.inlineTime !== DEFAULT_INLINE_TIME ||
      this.inlineType !== DEFAULT_INLINE_TYPE
    );
  }

  requestCloseInlineScheduleForm() {
    if (!this.hasUnsavedScheduleChanges()) {
      this.closeInlineScheduleForm();
      return;
    }

    this.openConfirmDialog({
      title: 'Discard unsaved changes?',
      message: 'You have entered schedule details that have not been saved yet.',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep Editing',
      variant: 'warning',
      action: () => this.closeInlineScheduleForm()
    });
  }

  private closeInlineScheduleForm() {
    this.activeInlineDayIndex = null;
    this.inlineActivity = '';
    this.inlineLocation = '';
    this.inlineNotes = '';
    this.inlineTime = DEFAULT_INLINE_TIME;
    this.inlineType = DEFAULT_INLINE_TYPE;
  }

  commitInlineSchedule(dayIndex: number) {
    if (!this.inlineActivity.trim()) {
      this.toast.error('Activity Title is required.');
      return;
    }

    const day = this.itineraryDays[dayIndex];
    const nextSortOrder = day.items.length;

    const newItem: EditableScheduleItem = {
      timeString: this.inlineTime,
      activity: this.inlineActivity.trim(),
      activityType: this.inlineType,
      status: DEFAULT_INLINE_STATUS,
      location: this.inlineLocation.trim() || undefined,
      notes: this.inlineNotes.trim() || undefined,
      sortOrder: nextSortOrder
    };

    if (this.isEditMode() && this.editTripId) {
      this.api.addSchedule(this.editTripId, {
        dayId: day.id,
        dayNumber: day.dayNumber,
        dayDate: day.dayDate,
        timeString: newItem.timeString,
        activity: newItem.activity,
        activityType: newItem.activityType,
        status: newItem.status,
        location: newItem.location,
        notes: newItem.notes,
        sortOrder: newItem.sortOrder
      })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: saved => {
            newItem.id = saved.id;
            day.items = [...day.items, newItem];
            this.closeInlineScheduleForm();
            this.toast.success('Schedule added.');
            this.cdr.markForCheck();
          }
        });
    } else {
      day.items = [...day.items, newItem];
      this.closeInlineScheduleForm();
      this.toast.success('Schedule added.');
    }
  }

  // =========================================================================
  // Reusable Confirmation Dialog Helpers
  // =========================================================================
  private openConfirmDialog(config: Omit<ConfirmDialogState, 'open'>) {
    this.confirmState = { ...config, open: true };
  }

  closeConfirmDialog() {
    this.confirmState = { ...this.confirmState, open: false, action: null };
  }

  handleConfirmAction() {
    const fn = this.confirmState.action;
    this.closeConfirmDialog();
    if (fn) {
      fn();
    }
  }

  addRoutePoint() {
    this.routePoints = [
      ...this.routePoints,
      {
        pointType: 'Pickup',
        name: '',
        address: '',
        sortOrder: this.routePoints.length
      }
    ];
  }

  removeRoutePoint(index: number) {
    this.routePoints = this.routePoints.filter((_, i) => i !== index);
  }

  // =========================================================================
  // Preview, Publish Validation & Publish Success (Phases 3, 4, 5)
  // =========================================================================
  openPreviewModal() {
    this.validateAllDatesBeforeSubmit();
    this.publishValidationErrors = this.getPublishValidationErrors();
    this.showPreviewModal = true;
  }

  getPublishValidationErrors(): string[] {
    const errors: string[] = [];
    if (!this.tripName.trim()) errors.push('Trip Name is required.');
    if (this.category !== 'Mystery Trip') {
      if (!this.origin.trim()) errors.push('Origin is required.');
      if (!this.destination.trim()) errors.push('Destination is required.');
    }
    if (!this.startDateTime || !this.endDateTime || new Date(this.endDateTime) <= new Date(this.startDateTime)) {
      errors.push('End Date & Time must be after Start Date & Time.');
    }
    const maxLbd = this.maxLastBookingDate();
    if (this.lastBookingDate && maxLbd && this.lastBookingDate > maxLbd) {
      errors.push('Last Booking Date must be strictly before Trip Start Date.');
    }
    if (!this.isUnlimitedSeats && (!this.totalSeats || this.totalSeats <= 0)) errors.push('Total Seats must be greater than 0.');
    if (this.adultPrice <= 0) errors.push('Adult Price must be greater than 0.');
    if (!this.itineraryDays.length) errors.push('At least 1 Itinerary Day is required.');
    return errors;
  }

  confirmPublishFromPreview() {
    this.publishValidationErrors = this.getPublishValidationErrors();
    if (this.publishValidationErrors.length > 0) {
      this.toast.error('Please fix validation errors before publishing.');
      return;
    }
    this.saveTrip('Upcoming', true);
  }

  goToTripDetails() {
    this.showPublishSuccessModal = false;
    if (this.publishedTripId) {
      this.router.navigate(['/trips', this.publishedTripId]);
    }
  }

  goToBookingPage() {
    this.showPublishSuccessModal = false;
    if (this.publishedPublicUrl) {
      window.open(this.publishedPublicUrl, '_blank', 'noopener,noreferrer');
    } else if (this.publishedPublicSlug) {
      window.open(`${window.location.origin}/public/trips/${this.publishedPublicSlug}`, '_blank', 'noopener,noreferrer');
    } else if (this.publishedTripId) {
      this.router.navigate(['/trips', this.publishedTripId]);
    }
  }

  copyPublicUrl() {
    if (this.publishedPublicUrl) {
      navigator.clipboard.writeText(this.publishedPublicUrl);
      this.toast.success('Public booking link copied to clipboard!');
    }
  }

  // =========================================================================
  // Save / Publish Trip
  // =========================================================================
  saveTrip(targetStatus: string, fromPreview = false) {
    if (!this.validateAllDatesBeforeSubmit()) {
      return;
    }
    if (!this.tripName.trim()) {
      this.toast.error('Trip Name is required.');
      return;
    }
    if (this.category !== 'Mystery Trip' && (!this.origin.trim() || !this.destination.trim())) {
      this.toast.error('Origin and Destination are required.');
      return;
    }
    const maxLbd = this.maxLastBookingDate();
    if (this.lastBookingDate && maxLbd && this.lastBookingDate > maxLbd) {
      this.toast.error('Last Booking Date must be strictly before the Trip Start Date.');
      return;
    }

    const baseDate = new Date(this.startDateTime || Date.now());
    const daysPayload: any[] = [];
    const schedulesPayload: any[] = [];

    this.itineraryDays.forEach((day, dIdx) => {
      const dayDate = new Date(baseDate);
      dayDate.setDate(dayDate.getDate() + dIdx);

      daysPayload.push({
        id: day.id,
        dayNumber: dIdx + 1,
        title: day.title,
        dayDate: dayDate.toISOString()
      });

      day.items.forEach((item, sIdx) => {
        schedulesPayload.push({
          id: item.id,
          dayNumber: dIdx + 1,
          dayDate: dayDate.toISOString(),
          timeString: item.timeString,
          activity: item.activity,
          description: item.description,
          activityType: item.activityType,
          status: item.status,
          location: item.location,
          notes: item.notes,
          sortOrder: sIdx
        });
      });
    });

    const finalStatus = this.isEditMode() && !fromPreview ? (this.status || targetStatus) : targetStatus;

    // Note: Omit assignedMemberIds & assignedResourceIds so existing assignments are preserved on Edit Trip
    const payload = {
      tripCode: this.isEditMode() ? this.tripCode : '',
      name: this.tripName.trim(),
      description: this.description,
      thumbnailUrl: this.thumbnailUrl,
      category: this.category || 'Family Trip',
      origin: this.category === 'Mystery Trip' && !this.origin.trim() ? 'Mystery' : this.origin.trim(),
      destination: this.category === 'Mystery Trip' && !this.destination.trim() ? 'Mystery' : this.destination.trim(),
      via: this.via,
      startDateTime: this.startDateTime ? new Date(this.startDateTime).toISOString() : new Date().toISOString(),
      endDateTime: this.endDateTime ? new Date(this.endDateTime).toISOString() : new Date(Date.now() + 86400000).toISOString(),
      lastBookingDate: this.lastBookingDate ? new Date(this.lastBookingDate).toISOString() : null,
      duration: this.duration || '',
      totalSeats: this.isUnlimitedSeats ? 0 : (Number(this.totalSeats) || 0),
      isUnlimitedSeats: this.isUnlimitedSeats,
      foodInfo: this.foodInfo || 'With Food and Snacks',
      pickupDrop: this.pickupDrop || 'Available with extra charges',
      adultPrice: this.adultPrice || 0,
      adultSpends: Number(this.adultSpends) || 0,
      adultMargin: Number(this.adultMargin) || 0,
      childPrice: this.childPrice || 0,
      childSpends: Number(this.childSpends) || 0,
      childMargin: Number(this.childMargin) || 0,
      allowTokenPayment: this.allowTokenPayment,
      tokenAmount: this.allowTokenPayment ? (Number(this.tokenAmount) || 0) : null,
      status: finalStatus,
      customFieldsJson: JSON.stringify(this.customFieldValues),
      days: daysPayload,
      schedules: schedulesPayload,
      routePoints: this.routePoints
        .filter(point => point.name.trim())
        .map((point, index) => ({
          id: point.id,
          pointType: point.pointType,
          name: point.name.trim(),
          address: point.address?.trim() || null,
          placeId: point.placeId?.trim() || null,
          latitude: point.latitude ?? null,
          longitude: point.longitude ?? null,
          sortOrder: index
        }))
    };

    if (fromPreview) {
      this.publishing = true;
    }

    if (this.isEditMode() && this.editTripId) {
      this.api.updateTrip(this.editTripId, payload)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: () => {
            if (fromPreview || (targetStatus === 'Upcoming' && this.status !== 'Upcoming')) {
              this.api.publishTrip(this.editTripId!)
                .pipe(takeUntilDestroyed(this.destroyRef))
                .subscribe({
                  next: pub => {
                    this.publishing = false;
                    this.showPreviewModal = false;
                    this.publishedTripId = this.editTripId!;
                    this.publishedTripCode = this.tripCode || '';
                    this.publishedPublicSlug = pub.publicSlug || (pub.publicUrl || '').split('/').pop() || '';
                    this.publishedPublicUrl = `${window.location.origin}/public/trips/${this.publishedPublicSlug}`;
                    this.showPublishSuccessModal = true;
                    this.cdr.markForCheck();
                  },
                  error: err => {
                    this.publishing = false;
                    this.toast.error(err?.error?.message || 'Failed to publish trip.');
                    this.cdr.markForCheck();
                  }
                });
            } else {
              this.toast.success('Trip updated successfully.');
              this.router.navigate(['/trips', this.editTripId]);
            }
          },
          error: err => {
            this.publishing = false;
            this.toast.error(err?.error?.message || 'Failed to update trip.');
            this.cdr.markForCheck();
          }
        });
    } else {
      this.api.createTrip(payload)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: createdTrip => {
            if (fromPreview || targetStatus === 'Upcoming') {
              this.api.publishTrip(createdTrip.id)
                .pipe(takeUntilDestroyed(this.destroyRef))
                .subscribe({
                  next: pub => {
                    this.publishing = false;
                    this.showPreviewModal = false;
                    this.publishedTripId = createdTrip.id;
                    this.publishedTripCode = createdTrip.tripCode;
                    this.publishedPublicSlug = pub.publicSlug || (pub.publicUrl || '').split('/').pop() || '';
                    this.publishedPublicUrl = `${window.location.origin}/public/trips/${this.publishedPublicSlug}`;
                    this.showPublishSuccessModal = true;
                    this.cdr.markForCheck();
                  },
                  error: () => {
                    this.publishing = false;
                    this.cdr.markForCheck();
                  }
                });
            } else {
              this.toast.success('Trip saved as Draft.');
              this.router.navigate(['/trips', createdTrip.id]);
            }
          },
          error: () => {
            this.publishing = false;
            this.cdr.markForCheck();
          }
        });
    }
  }
}
