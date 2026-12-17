import { ChangeDetectorRef, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { TripDetail, MemberItem, ResourceItem, ResourceConflict, TripTraveller } from '../../models/models';
import { ConfirmDialogComponent } from '../shared/confirm-dialog.component';
import { LocationAutocompleteComponent } from '../shared/location-autocomplete.component';
import { QrModalComponent } from '../shared/qr-modal.component';
import { CountryCode } from 'libphonenumber-js';
import { COUNTRY_PHONE_OPTIONS, getCountryCallingPrefix, processPhoneInput } from '../../utils/phone.util';
import { extractOriginCity, isPlaceInsideOrigin } from '../../utils/location.util';
import {
  calculateAgeFromIso,
  formatDobSlashInput,
  parseStrictDateOnly,
  todayLocalIso,
  validateDateValue
} from '../../utils/date.util';

@Component({
  selector: 'app-trip-details',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, ConfirmDialogComponent, LocationAutocompleteComponent, QrModalComponent],
  template: `
    <div class="trip-details-page" *ngIf="trip(); else loadingTpl">
      <!-- Top Header Navigation -->
      <div class="details-header">
        <div class="header-left">
          <a routerLink="/trips" class="back-btn">←</a>
          <div>
            <h1 class="page-title">Trip Details</h1>
            <p class="page-subtitle">Here you can see all details about this trip</p>
          </div>
        </div>

        <div class="header-actions">
          <button
            *ngIf="normalizedStatus() === 'upcoming'"
            class="btn btn-success"
            [disabled]="!canStartTrip()"
            [title]="!canStartTrip() ? startTripDisabledHint() : 'Mark this trip as Active and begin operations'"
            (click)="requestStatusChange('Active', 'Start Trip', 'Mark this trip as Active and begin operations?')"
          >
            ▶ Start Trip
          </button>
          <span *ngIf="normalizedStatus() === 'upcoming' && !canStartTrip()" class="start-hint-pill">
            {{ startTripDisabledHint() }}
          </span>
          <button
            *ngIf="normalizedStatus() === 'active'"
            class="btn btn-success"
            (click)="requestStatusChange('Completed', 'Complete Trip', 'Mark this trip as Completed? Public bookings will close while preserving all historical data.')"
          >
            ✓ Complete Trip
          </button>
          <button
            *ngIf="normalizedStatus() === 'upcoming'"
            class="btn btn-outline-danger"
            (click)="requestStatusChange('Canceled', 'Cancel Trip', 'Are you sure you want to cancel this trip? Public booking will be disabled while preserving traveller and payment records.')"
          >
            Cancel Trip
          </button>
          <button *ngIf="canEditTrip()" class="btn btn-secondary" (click)="editTrip()">✎ Edit</button>
          <button
            *ngIf="canPublishOrShareTrip()"
            class="btn btn-primary"
            (click)="openPublishModal()"
          >
            <span *ngIf="trip()?.isPublished">🌐 Share Public Link</span>
            <span *ngIf="!trip()?.isPublished">🌐 Publish Trip</span>
          </button>
          <button *ngIf="normalizedStatus() === 'completed'" class="btn btn-primary" (click)="requestCloneTrip()">📋 Clone Trip</button>
        </div>
      </div>

      <!-- Full-Width Tabbed Workspace (No Left Sidebar — Exactly 4 Tabs) -->
      <div class="details-body">
        <!-- Functional Tab Bar (4 Tabs: Overview, Booked Travellers, Team Members, Allocated Resources) -->
        <div class="tab-bar" role="tablist">
          <button
            type="button"
            role="tab"
            [attr.aria-selected]="activeTab === 'overview'"
            [class.active]="activeTab === 'overview'"
            (click)="activeTab = 'overview'"
          >
            Overview
          </button>
          <button
            type="button"
            role="tab"
            [attr.aria-selected]="activeTab === 'travellers'"
            [class.active]="activeTab === 'travellers'"
            (click)="activeTab = 'travellers'"
          >
            Booked Travellers ({{ trip()?.travellers?.length || 0 }})
          </button>
          <button
            type="button"
            role="tab"
            [attr.aria-selected]="activeTab === 'team'"
            [class.active]="activeTab === 'team'"
            (click)="activeTab = 'team'"
          >
            Team Members ({{ trip()?.teamMembers?.length || 0 }})
          </button>
          <button
            type="button"
            role="tab"
            [attr.aria-selected]="activeTab === 'resources'"
            [class.active]="activeTab === 'resources'"
            (click)="activeTab = 'resources'"
          >
            Allocated Resources ({{ trip()?.resources?.length || 0 }})
          </button>
        </div>

        <!-- Tab 1: Overview (All Trip Hero, Journey, Summary, Pricing, Financials & Expenses) -->
        <div class="overview-tab-section" *ngIf="activeTab === 'overview'">
          <!-- A. Trip Overview Header -->
          <div class="overview-hero-card">
            <div class="overview-hero-img">
              <img *ngIf="trip()?.thumbnailUrl" [src]="resolveAssetUrl(trip()?.thumbnailUrl)" alt="Trip cover image" />
              <div *ngIf="!trip()?.thumbnailUrl" class="placeholder-img">
                <span>🌄</span>
              </div>
            </div>
            <div class="overview-hero-info">
              <div class="code-category-row">
                <span class="trip-code">( {{ trip()?.tripCode }} )</span>
                <span class="trip-category">{{ trip()?.category }}</span>
                <span class="badge" [ngClass]="'badge-' + trip()?.status?.toLowerCase()">
                  {{ trip()?.status }}
                </span>
              </div>
              <h2 class="trip-title">{{ trip()?.name }}</h2>
              <div class="trip-dates-row">
                <span>{{ trip()?.startDateTime | date:'dd MMM yyyy' }} – {{ trip()?.endDateTime | date:'dd MMM yyyy' }}</span>
                <span class="duration-tag">{{ trip()?.duration }}</span>
              </div>
              <p class="trip-desc" *ngIf="trip()?.description">{{ trip()?.description }}</p>

              <!-- B. Trip Journey Progress -->
              <div class="journey-progress-box">
                <div class="progress-labels">
                  <span class="progress-title">Trip Journey</span>
                  <span class="progress-pct">{{ progressPercent() }}%</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" [style.width.%]="progressPercent()"></div>
                </div>
              </div>
            </div>
          </div>

          <!-- C. Booking & Seat Summary -->
          <div class="summary-bar">
            <div class="metric-item">
              <span class="lbl">Pickup and Drop</span>
              <strong class="val">{{ trip()?.pickupDrop }}</strong>
            </div>
            <div class="metric-item">
              <span class="lbl">Created Date</span>
              <strong class="val">{{ trip()?.createdAt | date:'dd MMM yyyy' }}</strong>
            </div>
            <div class="metric-item">
              <span class="lbl">Publish Date</span>
              <strong class="val">{{ trip()?.publishedAt ? (trip()?.publishedAt | date:'dd MMM yyyy') : 'Unpublished' }}</strong>
            </div>
            <div class="metric-item">
              <span class="lbl">Last Booking Date</span>
              <strong class="val">{{ (trip()?.lastBookingDate || trip()?.startDateTime) | date:'dd MMM yyyy' }}</strong>
            </div>
            <div class="metric-item">
              <span class="lbl">Total Seats</span>
              <strong class="val">{{ trip()?.isUnlimitedSeats ? 'Unlimited' : trip()?.totalSeats }}</strong>
            </div>
            <div class="metric-item">
              <span class="lbl">Booked</span>
              <strong class="val text-primary">{{ trip()?.bookedSeats }}</strong>
            </div>
            <div class="metric-item">
              <span class="lbl">Not Booked</span>
              <strong class="val text-success">{{ trip()?.isUnlimitedSeats ? 'Unlimited' : trip()?.availableSeats }}</strong>
            </div>
          </div>

          <!-- D. Pricing & Food Information + E. Financial Summary -->
          <div class="metrics-cards-row">
            <div class="m-card">
              <span class="m-lbl">Booked Travellers</span>
              <strong class="m-val">{{ trip()?.bookedSeats }} ({{ travellerBreakdown() }})</strong>
            </div>
            <div class="m-card">
              <span class="m-lbl">Food Info</span>
              <strong class="m-val">{{ trip()?.foodInfo }}</strong>
            </div>
            <div class="m-card">
              <span class="m-lbl">Price / Adult</span>
              <strong class="m-val">₹{{ trip()?.adultPrice | number }}</strong>
            </div>
            <div class="m-card">
              <span class="m-lbl">Price / Child</span>
              <strong class="m-val">₹{{ trip()?.childPrice | number }}</strong>
            </div>

            <!-- Income -->
            <div class="m-card financial-card">
              <div class="fin-header">
                <span class="m-lbl">Income</span>
                <button
                  type="button"
                  class="eye-btn"
                  (click)="toggleFinVisibility()"
                  [attr.aria-label]="showFinancials ? 'Hide financial values' : 'Show financial values'"
                >
                  <svg *ngIf="!showFinancials" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                  <svg *ngIf="showFinancials" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path>
                    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path>
                    <line x1="1" y1="1" x2="23" y2="23"></line>
                  </svg>
                </button>
              </div>
              <strong class="m-val fin-amount text-success">
                {{ showFinancials ? ('₹' + (trip()?.totalIncome | number)) : '••••••' }}
              </strong>
            </div>

            <!-- Expenses -->
            <div class="m-card financial-card">
              <div class="fin-header">
                <span class="m-lbl">Expenses</span>
                <button
                  type="button"
                  class="eye-btn"
                  (click)="toggleFinVisibility()"
                  [attr.aria-label]="showFinancials ? 'Hide financial values' : 'Show financial values'"
                >
                  <svg *ngIf="!showFinancials" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                  <svg *ngIf="showFinancials" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path>
                    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path>
                    <line x1="1" y1="1" x2="23" y2="23"></line>
                  </svg>
                </button>
              </div>
              <strong class="m-val fin-amount text-warning">
                {{ showFinancials ? ('₹' + (trip()?.totalExpenses | number)) : '••••••' }}
              </strong>
            </div>

            <!-- Profit -->
            <div class="m-card financial-card">
              <div class="fin-header">
                <span class="m-lbl">Profit</span>
                <button
                  type="button"
                  class="eye-btn"
                  (click)="toggleFinVisibility()"
                  [attr.aria-label]="showFinancials ? 'Hide financial values' : 'Show financial values'"
                >
                  <svg *ngIf="!showFinancials" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                  <svg *ngIf="showFinancials" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path>
                    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path>
                    <line x1="1" y1="1" x2="23" y2="23"></line>
                  </svg>
                </button>
              </div>
              <strong class="m-val fin-amount text-primary">
                {{ showFinancials ? ('₹' + (trip()?.totalProfit | number)) : '••••••' }}
              </strong>
            </div>
          </div>

          <!-- Journey Schedule / Day-wise Itinerary -->
          <div class="table-section overview-schedule-card">
            <div class="table-header-flex">
              <h3 class="table-heading">Journey Schedule</h3>
              <span class="capacity-pill">{{ trip()?.schedules?.length || 0 }} scheduled item(s)</span>
            </div>
            <div class="timeline-tree overview-timeline-grid" *ngIf="trip()?.schedules?.length; else noSchedTpl">
              <div *ngFor="let sched of trip()?.schedules; let idx = index" class="timeline-node">
                <div class="node-marker">
                  <span class="marker-dot"></span>
                  <span class="marker-line" *ngIf="idx < (trip()?.schedules?.length || 0) - 1"></span>
                </div>
                <div class="node-content">
                  <span class="node-time">Day {{ sched.dayNumber }} • {{ sched.timeString }}</span>
                  <strong class="node-act">{{ sched.activity }}</strong>
                  <span class="node-loc" *ngIf="sched.location">📍 {{ sched.location }}</span>
                </div>
              </div>
            </div>
            <ng-template #noSchedTpl>
              <div class="empty-cell">No itinerary schedule added yet.</div>
            </ng-template>
          </div>

          <!-- Operational Trip Expenses (preserved inside Overview) -->
          <div class="table-section">
            <div class="table-header-flex">
              <h3 class="table-heading">Operational Trip Expenses ({{ trip()?.expenses?.length || 0 }})</h3>
              <button class="btn btn-outline-primary btn-sm" (click)="openAddExpenseModal()">
                + Record Expense
              </button>
            </div>

            <table class="figma-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Title</th>
                  <th>Vendor / Payee</th>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Notes</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let exp of trip()?.expenses">
                  <td><span class="role-pill">{{ exp.category }}</span></td>
                  <td class="td-name">{{ exp.title }}</td>
                  <td>{{ exp.vendorOrPayee || '-' }}</td>
                  <td>{{ exp.expenseDate | date:'dd MMM yyyy' }}</td>
                  <td class="text-warning">{{ showFinancials ? ('₹' + (exp.amount | number)) : '••••••' }}</td>
                  <td>{{ exp.notes || '-' }}</td>
                  <td>
                    <button class="del-sched-btn" (click)="openEditExpenseModal(exp)" title="Edit Expense">✎</button>
                    <button class="del-sched-btn" (click)="requestDeleteExpense(exp.id)" title="Delete Expense">✕</button>
                  </td>
                </tr>
                <tr *ngIf="!trip()?.expenses?.length">
                  <td colspan="7" class="empty-cell">No operational expenses recorded yet.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Tab 2: Booked Travellers (Combined Traveller Details + Booking History) -->
        <ng-container *ngIf="activeTab === 'travellers'">
          <div class="table-section">
            <div class="table-header-flex">
              <h3 class="table-heading">Traveller Details ({{ trip()?.travellers?.length || 0 }})</h3>
              <button
                *ngIf="trip()?.status === 'Upcoming'"
                class="btn btn-outline-primary btn-sm"
                (click)="openAddTravellerModal()"
              >
                + Add Traveller
              </button>
            </div>

            <table class="figma-table">
              <thead>
                <tr>
                  <th style="width: 34px;"></th>
                  <th>Main Traveller</th>
                  <th>Members</th>
                  <th>Food Info</th>
                  <th>Booked By</th>
                  <th>Booked On</th>
                  <th>Contact</th>
                  <th>Pickup Location</th>
                  <th>Drop Location</th>
                  <th>Amount (Adult / Child)</th>
                  <th>Payment Status</th>
                  <th>Paid Amount</th>
                  <th>Balance</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                <ng-container *ngFor="let grp of groupedTravellers()">
                  <tr class="main-traveller-row" [class.expanded-row]="expandedTravellerGroups[grp.key]" (click)="grp.subTravellers.length > 0 && toggleTravellerGroup(grp.key)" [style.cursor]="grp.subTravellers.length > 0 ? 'pointer' : 'default'">
                    <td style="width: 42px; text-align: center;">
                      <button
                        *ngIf="grp.subTravellers.length > 0"
                        type="button"
                        class="expand-chevron-btn"
                        [class.expanded]="expandedTravellerGroups[grp.key]"
                        [attr.aria-label]="expandedTravellerGroups[grp.key] ? 'Collapse family members' : 'Expand family members'"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                          <polyline points="9 18 15 12 9 6"></polyline>
                        </svg>
                      </button>
                    </td>
                    <td>
                      <div class="traveller-name-stack">
                        <div class="main-name-cell">
                          <span class="main-name-text">{{ grp.main.travellerName }}</span>
                          <span class="type-pill">{{ grp.main.type }}</span>
                        </div>
                        <div class="sub-meta-line">
                          <span>{{ grp.main.ageGender }}</span>
                          <span class="sub-sep">•</span>
                          <span>{{ grp.main.pricingTier }}</span>
                          <span class="sub-sep">•</span>
                          <span>{{ grp.main.foodInfo }}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div class="members-pill">
                        <strong>{{ grp.totalMembers }}</strong>
                        <span class="sub-text">({{ grp.adultCount }}A / {{ grp.childCount }}C)</span>
                      </div>
                    </td>
                    <td>
                      <div class="members-pill">
                        <strong>{{ grp.vegCount }}V</strong>
                        <span class="sub-text">{{ grp.nonVegCount }}NV</span>
                      </div>
                    </td>
                    <td>
                      <span class="badge" [ngClass]="grp.bookedBy === 'Online' ? 'badge-online' : 'badge-you'">
                        {{ grp.bookedBy }}
                      </span>
                    </td>
                    <td style="white-space: nowrap;">{{ grp.bookedOn ? (grp.bookedOn | date:'dd MMM yyyy') : '-' }}</td>
                    <td style="white-space: nowrap;">{{ grp.main.contact }}</td>
                    <td><span class="loc-truncate" [title]="grp.main.pickupLocation || ''">{{ grp.main.pickupLocation || '-' }}</span></td>
                    <td><span class="loc-truncate" [title]="grp.main.dropLocation || ''">{{ grp.main.dropLocation || '-' }}</span></td>
                    <td>
                      <strong>₹{{ grp.groupTotalAmount | number }}</strong>
                      <div class="sub-text" style="font-size: 0.72rem; white-space: nowrap;">
                        <span *ngIf="grp.adultCount > 0">A: ₹{{ grp.adultTotal | number }}</span>
                        <span *ngIf="grp.adultCount > 0 && grp.childCount > 0"> · </span>
                        <span *ngIf="grp.childCount > 0">C: ₹{{ grp.childTotal | number }}</span>
                      </div>
                    </td>
                    <td>
                      <span class="badge" [ngClass]="'badge-' + grp.groupPaymentStatus.toLowerCase()">
                        {{ grp.groupPaymentStatus }}
                      </span>
                    </td>
                    <td style="white-space: nowrap;">₹{{ grp.groupPaidAmount | number }}</td>
                    <td style="white-space: nowrap;">₹{{ grp.groupBalanceAmount | number }}</td>
                    <td (click)="$event.stopPropagation()">
                      <div class="row-actions">
                        <button
                          *ngIf="grp.groupBalanceAmount > 0"
                          class="btn btn-outline-primary btn-xs pay-btn-nowrap"
                          (click)="openGroupPaymentModal(grp)"
                        >+ Pay</button>
                        <button
                          *ngIf="grp.subTravellers.length === 0"
                          class="del-sched-btn"
                          (click)="requestDeleteTraveller(grp.main.id!)"
                          title="Remove Traveller"
                        >✕</button>
                      </div>
                    </td>
                  </tr>

                  <!-- Expanded Sub-Travellers List (Clean Indented Child Rows) -->
                  <ng-container *ngIf="expandedTravellerGroups[grp.key] && grp.subTravellers.length > 0">
                    <tr *ngFor="let m of grp.subTravellers" class="sub-traveller-child-row">
                      <td class="sub-branch-cell">
                        <svg class="sub-branch-svg" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M4 2v7a2 2 0 0 0 2 2h7"></path>
                          <polyline points="10 8 13 11 10 14"></polyline>
                        </svg>
                      </td>
                      <td>
                        <div class="traveller-name-stack">
                          <div class="sub-name-cell">
                            <span class="sub-name-text">{{ m.travellerName }}</span>
                            <span class="type-pill">{{ m.type }}</span>
                          </div>
                          <div class="sub-meta-line">
                            <span>{{ m.ageGender }}</span>
                            <span class="sub-sep">•</span>
                            <span>{{ m.pricingTier }}</span>
                            <span class="sub-sep">•</span>
                            <span>{{ m.foodInfo }}</span>
                          </div>
                        </div>
                      </td>
                      <td><span class="sub-muted-dash">—</span></td>
                      <td><span class="sub-muted-dash">{{ m.foodInfo || '—' }}</span></td>
                      <td><span class="sub-muted-dash">—</span></td>
                      <td><span class="sub-muted-dash">—</span></td>
                      <td style="white-space: nowrap;"><span class="sub-muted-dash">{{ m.contact || '—' }}</span></td>
                      <td><span class="loc-truncate sub-muted-dash" [title]="m.pickupLocation || ''">{{ m.pickupLocation || '-' }}</span></td>
                      <td><span class="loc-truncate sub-muted-dash" [title]="m.dropLocation || ''">{{ m.dropLocation || '-' }}</span></td>
                      <td>
                        <span class="sub-unit-amount">₹{{ m.totalAmount | number }}</span>
                      </td>
                      <td colspan="3">
                        <span class="sub-included-text">Included in main payment</span>
                      </td>
                      <td style="text-align: right;">
                        <button class="del-sched-btn" (click)="requestDeleteTraveller(m.id!)" title="Remove Sub Traveller">✕</button>
                      </td>
                    </tr>
                  </ng-container>
                </ng-container>
                <tr *ngIf="!trip()?.travellers?.length">
                  <td colspan="14" class="empty-cell">No travellers registered yet.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </ng-container>

        <!-- Tab 3: Team Members Detail Table -->
        <div class="table-section" *ngIf="activeTab === 'team'">
          <div class="table-header-flex">
            <h3 class="table-heading">Team Members Detail</h3>
            <button class="btn btn-outline-primary btn-sm" (click)="openAssignTeamModal()">
              + Assign Team Member
            </button>
          </div>

          <table class="figma-table">
            <thead>
              <tr>
                <th class="th-check"><input type="checkbox" /></th>
                <th>Member ID</th>
                <th>Name</th>
                <th>Contact</th>
                <th>Role</th>
                <th>Age/Gender</th>
                <th>License No.</th>
                <th>Work Type</th>
                <th>Food Info</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let tm of trip()?.teamMembers">
                <td class="td-check"><input type="checkbox" /></td>
                <td class="td-code">{{ tm.memberCode }}</td>
                <td class="td-name">{{ tm.name }}</td>
                <td>{{ tm.contact }}</td>
                <td><span class="role-pill">{{ tm.role }}</span></td>
                <td>{{ tm.ageGender }}</td>
                <td>{{ tm.licenseNo || '-' }}</td>
                <td>{{ tm.workType }}</td>
                <td>{{ tm.foodInfo }}</td>
                <td>
                  <div class="row-actions">
                    <a [routerLink]="['/team', tm.memberId]" class="link-view">View</a>
                    <button class="del-sched-btn" (click)="requestUnassignTeam(tm.id!)" title="Unassign">✕</button>
                  </div>
                </td>
              </tr>
              <tr *ngIf="!trip()?.teamMembers?.length">
                <td colspan="10" class="empty-cell">No team members assigned to this trip yet.</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Tab 4: Allocated Resources Table -->
        <div class="table-section" *ngIf="activeTab === 'resources'">
          <div class="table-header-flex">
            <h3 class="table-heading">Allocated Vehicles, Hotels &amp; Partners</h3>
            <button class="btn btn-outline-primary btn-sm" (click)="openAssignResourceModal()">
              + Allocate Resource
            </button>
          </div>

          <table class="figma-table">
            <thead>
              <tr>
                <th>Day / Time</th>
                <th>Resource Code</th>
                <th>Name</th>
                <th>Type</th>
                <th>Ownership</th>
                <th>Vendor / Contact</th>
                <th>Notes</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let res of trip()?.resources">
                <td>Day {{ res.dayNumber || 1 }} <span *ngIf="res.timeString">• {{ res.timeString }}</span></td>
                <td class="td-code">{{ res.resourceCode }}</td>
                <td class="td-name">{{ res.name }}</td>
                <td>{{ res.resourceType }}</td>
                <td>
                  <span class="badge" [ngClass]="'badge-' + res.ownership.toLowerCase()">
                    {{ res.ownership }}
                  </span>
                </td>
                <td>{{ res.partnerName || '-' }} <span *ngIf="res.contactNo" class="sub-text">{{ res.contactNo }}</span></td>
                <td>{{ res.notes || '-' }}</td>
                <td>
                  <button class="del-sched-btn" (click)="requestUnassignResource(res.id!)" title="Remove Allocation">✕</button>
                </td>
              </tr>
              <tr *ngIf="!trip()?.resources?.length">
                <td colspan="8" class="empty-cell">No resources allocated to this trip yet.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Publish Modal -->
      <div class="modal-backdrop" *ngIf="showPublishModal" (click)="showPublishModal = false">
        <div class="modal-content" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <h3>Publish & Share Trip</h3>
            <button class="close-x" (click)="showPublishModal = false">✕</button>
          </div>
          <div class="modal-body">
            <p class="modal-info">
              Publishing generates an official, secure public landing page for travelers. Internal financials and confidential team payroll are stripped.
            </p>

            <div class="slug-box" *ngIf="trip()?.publicSlug">
              <label>Public Share URL:</label>
              <div class="copy-field">
                <input type="text" readonly [value]="getPublicUrl()" />
                <button class="btn btn-secondary btn-sm" (click)="copyPublicUrl()">Copy</button>
              </div>
            </div>

            <div class="publish-status-row">
              <span>Status:</span>
              <strong [class.text-success]="trip()?.isPublished" [class.text-warning]="!trip()?.isPublished">
                {{ trip()?.isPublished ? '● Published Online' : '○ Draft / Private' }}
              </strong>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-secondary" *ngIf="trip()?.isPublished" (click)="unpublishTrip()">Unpublish</button>
            <button class="btn btn-secondary" *ngIf="trip()?.isPublished" (click)="showTripQr.set(true)">QR Code</button>
            <button class="btn btn-primary" *ngIf="!trip()?.isPublished" (click)="publishTrip()">Publish Now</button>
            <button class="btn btn-outline-primary" *ngIf="trip()?.isPublished" (click)="viewPublicPage()">Open Page →</button>
          </div>
        </div>
      </div>

      <!-- Add Traveller Modal (Booking-Style Multi-Passenger Form + Live Balance) -->
      <div class="modal-backdrop" *ngIf="showTravellerModal" (click)="showTravellerModal = false">
        <div class="modal-content modal-lg" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <h3>Add Traveller(s)</h3>
            <button class="close-x" (click)="showTravellerModal = false">✕</button>
          </div>
          <div class="modal-body modal-body-scroll">
            <div class="form-row">
              <div class="form-field">
                <label>Contact Phone <span class="req">*</span></label>
                <div class="phone-input-group">
                  <select class="country-select" [ngModel]="newTravellerCountry" (ngModelChange)="onTravellerCountryChange($event)" aria-label="Country code">
                    <option *ngFor="let c of countryOptions" [value]="c.code">{{ c.code }} ({{ c.callingCode }})</option>
                  </select>
                  <input
                    type="tel"
                    inputmode="tel"
                    [ngModel]="newTravellerContact"
                    (input)="onTravellerPhoneInput($event)"
                    placeholder="National phone number"
                  />
                </div>
                <span class="field-error-text" *ngIf="travellerPhoneError">{{ travellerPhoneError }}</span>
              </div>
              <div class="form-field">
                <label>Number of Passengers (Avail: {{ trip()?.isUnlimitedSeats ? 'Unlimited' : (trip()?.availableSeats || 0) }})</label>
                <div class="pax-stepper">
                  <button type="button" class="btn btn-secondary btn-sm" [disabled]="travellerForms.length <= 1" (click)="setTravellerFormCount(travellerForms.length - 1)">−</button>
                  <strong style="min-width: 24px; text-align: center;">{{ travellerForms.length }}</strong>
                  <button type="button" class="btn btn-secondary btn-sm" [disabled]="!trip()?.isUnlimitedSeats && travellerForms.length >= (trip()?.availableSeats || 1)" (click)="setTravellerFormCount(travellerForms.length + 1)">+</button>
                </div>
              </div>
            </div>

            <div class="pax-form-stack">
              <div class="pax-form-card" *ngFor="let p of travellerForms; let i = index; trackBy: trackByIndex">
                <div class="pax-card-top">
                  <strong>Passenger {{ i + 1 }}</strong>
                  <span class="pax-tier-badge" *ngIf="p.dobText.length === 10">{{ calcTierFromDob(p.dobText) }} ({{ calcAgeFromDob(p.dobText) }} yrs)</span>
                  <button *ngIf="travellerForms.length > 1" type="button" class="btn-link-danger" (click)="removeTravellerForm(i)">Remove</button>
                </div>
                <div class="form-row">
                  <div class="form-field">
                    <label>Full Name <span class="req">*</span></label>
                    <input type="text" [(ngModel)]="p.fullName" placeholder="Passenger full name" />
                  </div>
                  <div class="form-field">
                    <label>Date of Birth (DD/MM/YYYY) <span class="req">*</span></label>
                    <input
                      type="text"
                      inputmode="numeric"
                      maxlength="10"
                      [ngModel]="p.dobText"
                      (ngModelChange)="onTravellerDobInput(i, $event)"
                      (blur)="onTravellerDobBlur(i)"
                      [class.global-date-invalid]="!!travellerDobErrors[i]"
                      placeholder="DD/MM/YYYY"
                    />
                    <span class="global-date-error" *ngIf="travellerDobErrors[i]">{{ travellerDobErrors[i] }}</span>
                  </div>
                </div>
                <div class="form-field">
                  <label>Food Preference <span class="req">*</span></label>
                  <div class="food-pill-row">
                    <button type="button" class="food-btn" [class.active]="p.foodPreference === 'Veg'" (click)="p.foodPreference = 'Veg'">🥗 Vegetarian</button>
                    <button type="button" class="food-btn" [class.active]="p.foodPreference === 'Non-Veg'" (click)="p.foodPreference = 'Non-Veg'">🍗 Non-Vegetarian</button>
                  </div>
                </div>
              </div>
            </div>

            <div class="form-row" *ngIf="trip()?.pickupDrop !== 'Not Available'">
              <div class="form-field">
                <label>Pickup Location (Optional)</label>
                <app-location-autocomplete
                  [(value)]="newTravellerPickup"
                  [showChipOnSelect]="true"
                  (validChange)="travellerPickupValid = $event"
                  placeholder="Search pickup location..."
                />
              </div>
              <div class="form-field">
                <label>Drop Location (Optional)</label>
                <app-location-autocomplete
                  [(value)]="newTravellerDrop"
                  [showChipOnSelect]="true"
                  (validChange)="travellerDropValid = $event"
                  placeholder="Search drop location..."
                />
              </div>
            </div>

            <div class="form-row">
              <div class="form-field">
                <label>Paid Amount (₹)</label>
                <input type="number" min="0" [(ngModel)]="newTravellerPaid" placeholder="0" />
              </div>
              <div class="form-field">
                <label>Payment Mode</label>
                <select [(ngModel)]="newTravellerPayMode">
                  <option value="Online">Online</option>
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="BankTransfer">Bank Transfer</option>
                  <option value="Card">Card</option>
                </select>
              </div>
            </div>

            <div class="traveller-balance-box">
              <div><span>Total Package Amount:</span> <strong>₹{{ calcTravellerBatchTotal() | number }}</strong></div>
              <div><span>Paid Now:</span> <strong class="text-success">₹{{ (newTravellerPaid || 0) | number }}</strong></div>
              <div><span>Remaining Balance:</span> <strong class="text-warning">₹{{ calcTravellerBatchBalance() | number }}</strong></div>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-secondary" (click)="showTravellerModal = false">Cancel</button>
            <button class="btn btn-primary" (click)="commitTraveller()">Save Traveller(s)</button>
          </div>
        </div>
      </div>

      <!-- Assign Team Modal -->
      <div class="modal-backdrop" *ngIf="showTeamModal" (click)="showTeamModal = false">
        <div class="modal-content" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <h3>Assign Team Member</h3>
            <button class="close-x" (click)="showTeamModal = false">✕</button>
          </div>
          <div class="modal-body">
            <div class="form-field">
              <label>Select Team Member</label>
              <select [(ngModel)]="selectedMemberId">
                <option value="">- Select -</option>
                <option *ngFor="let m of availableMembers" [value]="m.id">
                  {{ m.fullName }} ({{ m.role }}) - {{ m.memberCode }}
                </option>
              </select>
            </div>
            <div class="form-field">
              <label>Assigned Role on Trip</label>
              <select [(ngModel)]="assignedRole">
                <option value="">-- Select Role --</option>
                <option value="Driver">Driver</option>
                <option value="Guider">Guider</option>
                <option value="Staff">Staff</option>
                <option value="Helper">Helper</option>
              </select>
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-secondary" (click)="showTeamModal = false">Cancel</button>
            <button class="btn btn-primary" (click)="commitTeamAssignment()">Assign</button>
          </div>
        </div>
      </div>

      <!-- Allocate Resource Modal (Day/Date/Time + Conflict Check) -->
      <div class="modal-backdrop" *ngIf="showResourceModal" (click)="showResourceModal = false">
        <div class="modal-content" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <h3>Allocate Resource to Trip</h3>
            <button class="close-x" (click)="showResourceModal = false">✕</button>
          </div>
          <div class="modal-body">
            <div class="form-field">
              <label>Select Resource *</label>
              <select [(ngModel)]="selectedResourceId" (change)="onResourceSelectionChanged()">
                <option value="">- Select Vehicle / Hotel / Restaurant / Lodge -</option>
                <option *ngFor="let r of availableResources" [value]="r.id">
                  {{ r.code }} • {{ r.name }} ({{ r.resourceTypeName }} - {{ r.ownership }})
                </option>
              </select>
            </div>

            <div class="conflict-warning" *ngIf="resourceConflict?.hasConflict">
              <strong>⚠️ Scheduling Conflict Detected</strong>
              <p>{{ resourceConflict?.message }}</p>
            </div>

            <div class="form-row">
              <div class="form-field">
                <label>Day Number</label>
                <input type="number" [(ngModel)]="resourceDayNumber" min="1" />
              </div>
              <div class="form-field">
                <label>Time Slot</label>
                <input type="time" [(ngModel)]="resourceTimeString" />
              </div>
            </div>
            <div class="form-field">
              <label>Notes</label>
              <input type="text" [(ngModel)]="resourceNotes" placeholder="e.g. Pickup at 08:00 AM / 4 Deluxe Rooms" />
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-secondary" (click)="showResourceModal = false">Cancel</button>
            <button class="btn btn-primary" (click)="commitResourceAssignment()">
              {{ resourceConflict?.hasConflict ? 'Assign Anyway' : 'Allocate Resource' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Record Traveller Payment Modal -->
      <div class="modal-backdrop" *ngIf="showPaymentModal" (click)="showPaymentModal = false">
        <div class="modal-content" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <h3>Record Payment — {{ selectedTraveller?.travellerName }}</h3>
            <button class="close-x" (click)="showPaymentModal = false">✕</button>
          </div>
          <div class="modal-body">
            <p class="modal-info">Remaining Balance: <strong>₹{{ selectedTraveller?.balanceAmount | number }}</strong></p>
            <div class="form-row">
              <div class="form-field">
                <label>Amount (₹) *</label>
                <input type="number" [(ngModel)]="paymentAmount" min="1" />
              </div>
              <div class="form-field">
                <label>Payment Mode</label>
                <select [(ngModel)]="paymentMode">
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="Online">Online</option>
                  <option value="BankTransfer">Bank Transfer</option>
                  <option value="Card">Card</option>
                </select>
              </div>
            </div>
            <div class="form-field">
              <label>Notes</label>
              <input type="text" [(ngModel)]="paymentNotes" placeholder="Installment / reference note" />
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-secondary" (click)="showPaymentModal = false">Cancel</button>
            <button class="btn btn-primary" (click)="commitTravellerPayment()">Save Payment</button>
          </div>
        </div>
      </div>

      <!-- Record Operational Expense Modal -->
      <div class="modal-backdrop" *ngIf="showExpenseModal" (click)="showExpenseModal = false">
        <div class="modal-content" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <h3>{{ editingExpenseId ? 'Edit Operational Expense' : 'Record Operational Expense' }}</h3>
            <button class="close-x" (click)="showExpenseModal = false">✕</button>
          </div>
          <div class="modal-body">
            <div class="form-row">
              <div class="form-field">
                <label>Category</label>
                <select [(ngModel)]="expenseCategory">
                  <option value="Vehicle">Vehicle</option>
                  <option value="Hotel">Hotel</option>
                  <option value="Food">Food</option>
                  <option value="Driver">Driver</option>
                  <option value="Guide">Guide</option>
                  <option value="Partner">Partner</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div class="form-field">
                <label>Amount (₹) *</label>
                <input type="number" [(ngModel)]="expenseAmount" min="1" />
              </div>
            </div>
            <div class="form-field">
              <label>Expense Title *</label>
              <input type="text" [(ngModel)]="expenseTitle" placeholder="e.g. Tempo Traveller Fuel & Toll" />
            </div>
            <div class="form-field">
              <label>Vendor / Payee</label>
              <input type="text" [(ngModel)]="expenseVendor" placeholder="e.g. Sai Traders" />
            </div>
            <div class="form-field">
              <label>Notes</label>
              <input type="text" [(ngModel)]="expenseNotes" placeholder="Receipt / invoice note" />
            </div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-secondary" (click)="showExpenseModal = false">Cancel</button>
            <button class="btn btn-primary" (click)="commitExpense()">Record Expense</button>
          </div>
        </div>
      </div>

      <!-- Reusable Confirmation Dialog -->
      <app-qr-modal
        [isOpen]="showTripQr()"
        [title]="trip()?.name || 'Trip Booking Page'"
        [subtitle]="(trip()?.origin || '') + ' → ' + (trip()?.destination || '')"
        [url]="getPublicUrl()"
        [agencyName]="auth.currentTenant()?.name || 'V4Journey'"
        [logoUrl]="auth.currentTenant()?.logoUrl ? api.resolveAssetUrl(auth.currentTenant()?.logoUrl) : ''"
        [brandColor]="auth.currentTenant()?.primaryColor || '#ff4500'"
        [fileName]="(trip()?.publicSlug || 'trip') + '-qr'"
        (closed)="showTripQr.set(false)"
      ></app-qr-modal>
      <app-confirm-dialog
        [open]="confirmState.open"
        [title]="confirmState.title"
        [message]="confirmState.message"
        [confirmLabel]="confirmState.confirmLabel"
        [cancelLabel]="confirmState.cancelLabel"
        [variant]="confirmState.variant"
        (confirm)="handleConfirm()"
        (cancel)="confirmState.open = false"
      ></app-confirm-dialog>
    </div>

    <ng-template #loadingTpl>
      <div class="loading-state">
        <p>Loading trip details...</p>
      </div>
    </ng-template>
  `,
  styles: [`
    .trip-details-page {
      padding: 24px 32px;
      max-width: 1600px;
      margin: 0 auto;
    }

    .details-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 24px;
      flex-wrap: wrap;
      gap: 12px;
    }

    .btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
      pointer-events: none;
    }

    .start-hint-pill {
      font-size: 0.78rem;
      color: #fbbf24;
      background: rgba(245, 158, 11, 0.12);
      border: 1px solid rgba(245, 158, 11, 0.3);
      padding: 6px 10px;
      border-radius: 6px;
      font-weight: 500;
    }

    .header-left {
      display: flex;
      align-items: center;
      gap: 16px;
    }

    .back-btn {
      width: 36px;
      height: 36px;
      border-radius: var(--radius-sm);
      background: #181824;
      border: 1px solid #28283a;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.1rem;
      color: #fff;
    }

    .back-btn:hover {
      background: #252538;
    }

    .page-title {
      font-size: 1.55rem;
      font-weight: 800;
      color: #fff;
    }

    .page-subtitle {
      font-size: 0.84rem;
      color: var(--text-muted);
      margin-top: 2px;
    }

    .header-actions {
      display: flex;
      gap: 12px;
    }

    .details-body {
      display: flex;
      flex-direction: column;
      gap: 20px;
      width: 100%;
    }

    .overview-hero-card {
      background: #14141c;
      border: 1px solid #232330;
      border-radius: var(--radius-md);
      padding: 20px;
      display: grid;
      grid-template-columns: 320px minmax(0, 1fr);
      gap: 24px;
      align-items: center;
    }

    .overview-hero-img {
      width: 100%;
      height: 200px;
      background: #1b1b26;
      border-radius: var(--radius-sm);
      overflow: hidden;
    }

    .overview-hero-img img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    .overview-hero-info {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }

    .overview-schedule-card {
      padding: 18px 20px;
    }

    .overview-timeline-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 14px;
    }

    .eye-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: transparent;
      border: none;
      padding: 2px 4px;
      border-radius: 4px;
      color: var(--text-dim);
      cursor: pointer;
      transition: color 0.15s ease, background 0.15s ease;
    }

    .eye-btn:hover {
      color: var(--primary);
      background: var(--primary-light, rgba(255, 69, 0, 0.08));
    }

    .fin-amount {
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.02em;
    }

    @media (max-width: 1180px) {
      .metrics-cards-row {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
    }

    @media (max-width: 900px) {
      .overview-hero-card {
        grid-template-columns: minmax(0, 1fr);
      }
      .metrics-cards-row {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    @media (max-width: 540px) {
      .metrics-cards-row {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    /* Left Column */
    .hero-card {
      background: #14141c;
      border: 1px solid #232330;
      border-radius: var(--radius-md);
      overflow: hidden;
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .hero-image-box {
      width: 100%;
      height: 190px;
      background: #1b1b26;
      border-radius: var(--radius-sm);
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .hero-image-box img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .placeholder-img {
      font-size: 3rem;
    }

    .code-category-row {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 0.85rem;
      margin-bottom: 8px;
    }

    .trip-code {
      color: var(--text-muted);
      font-weight: 600;
    }

    .trip-category {
      color: #38bdf8;
      font-weight: 600;
    }

    .trip-title {
      font-size: 1.25rem;
      font-weight: 800;
      color: #fff;
      line-height: 1.3;
      margin-bottom: 8px;
    }

    .trip-dates-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 0.82rem;
      color: var(--text-muted);
      margin-bottom: 12px;
    }

    .duration-tag {
      background: #20202e;
      padding: 2px 8px;
      border-radius: var(--radius-sm);
      color: #fff;
      font-weight: 600;
    }

    .trip-desc {
      font-size: 0.82rem;
      color: #b0b0c4;
      line-height: 1.5;
    }

    .journey-progress-box {
      border-top: 1px solid #20202e;
      border-bottom: 1px solid #20202e;
      padding: 14px 0;
    }

    .progress-labels {
      display: flex;
      justify-content: space-between;
      font-size: 0.82rem;
      font-weight: 600;
      color: #fff;
      margin-bottom: 6px;
    }

    .progress-track {
      height: 6px;
      background: #20202e;
      border-radius: var(--radius-full);
      overflow: hidden;
    }

    .progress-fill {
      height: 100%;
      background: var(--primary);
      border-radius: var(--radius-full);
    }

    .timeline-title {
      font-size: 0.95rem;
      color: #fff;
      margin-bottom: 14px;
    }

    .timeline-tree {
      display: flex;
      flex-direction: column;
    }

    .timeline-node {
      display: flex;
      gap: 14px;
      position: relative;
      padding-bottom: 16px;
    }

    .node-marker {
      display: flex;
      flex-direction: column;
      align-items: center;
      width: 14px;
    }

    .marker-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--primary);
      box-shadow: 0 0 6px var(--primary-glow);
    }

    .marker-line {
      flex: 1;
      width: 2px;
      background: #2a2a3e;
      margin-top: 4px;
    }

    .node-content {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .node-time {
      font-size: 0.74rem;
      color: var(--text-dim);
    }

    .node-act {
      font-size: 0.84rem;
      color: #fff;
    }

    .node-loc {
      font-size: 0.76rem;
      color: var(--text-muted);
    }

    /* Right Column */
    .right-col {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .summary-bar {
      background: #14141c;
      border: 1px solid #232330;
      border-radius: var(--radius-md);
      padding: 16px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 14px;
    }

    .metric-item {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .metric-item .lbl {
      font-size: 0.74rem;
      color: var(--text-dim);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .metric-item .val {
      font-size: 0.92rem;
      color: #fff;
    }

    .metrics-cards-row {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 12px;
    }

    .m-card {
      background: #14141c;
      border: 1px solid #232330;
      border-radius: var(--radius-sm);
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .m-lbl {
      font-size: 0.72rem;
      color: var(--text-dim);
      font-weight: 500;
    }

    .m-val {
      font-size: 0.9rem;
      color: #fff;
    }

    .financial-card .fin-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .eye-btn {
      font-size: 0.8rem;
      color: var(--text-dim);
    }

    .overview-tab-section {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .tab-bar {
      display: flex;
      gap: 6px;
      border-bottom: 1px solid #232330;
      padding-bottom: 2px;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
      scrollbar-width: none;
    }

    .tab-bar::-webkit-scrollbar {
      display: none;
    }

    .tab-bar button {
      padding: 10px 16px;
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--text-muted);
      border-bottom: 2px solid transparent;
      border-radius: var(--radius-sm) var(--radius-sm) 0 0;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .tab-bar button.active {
      color: #fff;
      border-bottom-color: var(--primary);
      background: #181824;
    }

    .table-section {
      background: #14141c;
      border: 1px solid #232330;
      border-radius: var(--radius-md);
      overflow-x: auto;
      padding: 18px;
    }

    .table-header-flex {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 16px;
    }

    .table-heading {
      font-size: 1.05rem;
      font-weight: 700;
      color: #fff;
    }

    .modal-lg { max-width: 660px; width: 100%; }
    .modal-body-scroll { max-height: 70vh; overflow-y: auto; }
    .pax-stepper { display: flex; align-items: center; gap: 10px; padding-top: 4px; }
    .pax-form-stack { display: flex; flex-direction: column; gap: 10px; margin: 10px 0; }
    .pax-form-card { background: #12121a; border: 1px solid #262638; border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
    .pax-card-top { display: flex; align-items: center; justify-content: space-between; font-size: 0.84rem; color: #fff; }
    .pax-tier-badge { font-size: 0.74rem; color: #34d399; background: rgba(16,185,129,0.12); padding: 2px 8px; border-radius: 999px; }
    .btn-link-danger { background: transparent; border: none; color: #f87171; font-size: 0.76rem; cursor: pointer; }
    .food-pill-row { display: flex; gap: 8px; }
    .food-btn { flex: 1; padding: 8px; border-radius: 8px; border: 1px solid #2c2c3f; background: #191924; color: #cbd5e1; font-size: 0.82rem; font-weight: 600; cursor: pointer; }
    .food-btn.active { border-color: var(--primary, #ff4500); background: rgba(255,69,0,0.15); color: #fff; }
    .traveller-balance-box { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 10px; padding: 12px 14px; background: #12121a; border: 1px solid #28283a; border-radius: 10px; margin-top: 10px; font-size: 0.84rem; color: #cbd5e1; }
    .phone-input-group { display: flex; align-items: center; gap: 6px; }
    .country-select { width: 100px; flex-shrink: 0; background: #12121a; border: 1px solid #28283a; border-radius: 6px; padding: 8px 6px; color: #fff; font-size: 0.8rem; }
    .calling-code-pill { background: #1e1e2b; border: 1px solid #28283a; border-radius: 6px; padding: 8px 8px; color: #cbd5e1; font-size: 0.8rem; font-weight: 700; flex-shrink: 0; }
    .field-error-text { color: #f87171; font-size: 0.75rem; margin-top: 4px; display: block; }

    .figma-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.82rem;
      text-align: left;
    }

    .figma-table th {
      background: #171720;
      color: #8b8b9f;
      font-weight: 600;
      padding: 12px 14px;
      border-bottom: 1px solid #232330;
    }

    .figma-table td {
      padding: 13px 14px;
      border-bottom: 1px solid #1c1c28;
      color: #d8d8e6;
    }

    .loc-truncate {
      display: inline-block;
      max-width: 155px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      vertical-align: bottom;
      cursor: default;
    }

    .expand-chevron-btn {
      width: 26px;
      height: 26px;
      border-radius: 6px;
      border: 1px solid var(--border-color, #2a2a3e);
      background: var(--primary-light, rgba(255, 69, 0, 0.08));
      color: var(--primary, #ff4500);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: transform 0.18s ease, background 0.15s ease;
    }

    .expand-chevron-btn svg {
      transition: transform 0.18s ease;
    }

    .expand-chevron-btn.expanded {
      background: var(--primary, #ff4500);
      border-color: var(--primary, #ff4500);
      color: #fff;
    }

    .expand-chevron-btn.expanded svg {
      transform: rotate(90deg);
    }

    .main-name-cell {
      display: flex;
      align-items: center;
      gap: 8px;
      white-space: nowrap;
    }

    .main-name-text {
      font-weight: 700;
      color: var(--text-main, #fff);
    }

    .members-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      white-space: nowrap;
    }

    .pay-btn-nowrap {
      white-space: nowrap;
      padding: 5px 12px;
      font-weight: 700;
    }

    .main-traveller-row.expanded-row {
      background: var(--primary-light, rgba(255, 69, 0, 0.04));
    }

    .traveller-name-stack {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .sub-muted-dash {
      color: var(--text-muted);
      font-size: 0.78rem;
    }

    .sub-traveller-child-row {
      background: rgba(148, 163, 184, 0.05);
      transition: background 0.15s ease;
    }

    .sub-traveller-child-row:hover {
      background: var(--primary-light, rgba(255, 69, 0, 0.04));
    }

    .sub-traveller-child-row td {
      padding: 9px 12px;
      border-bottom: 1px solid var(--border-color, rgba(255, 255, 255, 0.06));
      font-size: 0.8rem;
      vertical-align: middle;
    }

    .sub-branch-cell {
      text-align: center;
      border-left: 2px solid var(--primary, #ff4500);
      color: var(--primary, #ff4500);
      opacity: 0.85;
    }

    .sub-branch-svg {
      display: inline-block;
      vertical-align: middle;
    }

    .sub-name-cell {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .sub-name-text {
      font-weight: 600;
      color: var(--text-main);
    }

    .sub-meta-line {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: var(--text-muted);
      font-size: 0.78rem;
      flex-wrap: wrap;
    }

    .sub-sep {
      opacity: 0.45;
    }

    .sub-unit-amount {
      font-weight: 600;
      color: var(--text-main);
    }

    .sub-included-text {
      font-size: 0.75rem;
      color: var(--text-muted);
      font-style: italic;
    }

    .role-pill, .type-pill {
      background: #1f1f2e;
      padding: 3px 8px;
      border-radius: var(--radius-sm);
      font-size: 0.76rem;
      font-weight: 600;
      color: #38bdf8;
    }

    .link-view {
      color: #38bdf8;
      font-weight: 600;
      text-decoration: underline;
    }

    /* Modal */
    .modal-content {
      background: #181824;
      border: 1px solid #2d2d42;
      border-radius: var(--radius-md);
      width: 480px;
      max-width: 94vw;
      padding: 24px;
      box-shadow: 0 10px 40px rgba(0,0,0,0.8);
    }

    .modal-content.modal-lg {
      width: 720px;
      max-width: 94vw;
    }

    .form-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
    }

    .form-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .form-field label {
      font-size: 0.8rem;
      font-weight: 600;
      color: #cbd5e1;
    }

    .modal-body-scroll {
      max-height: 70vh;
      overflow-y: auto;
      padding-right: 6px;
    }

    @media (max-width: 680px) {
      .form-row {
        grid-template-columns: 1fr;
      }
    }

    .modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 16px;
    }

    .modal-header h3 {
      font-size: 1.15rem;
      color: #fff;
    }

    .modal-body {
      display: flex;
      flex-direction: column;
      gap: 14px;
      margin-bottom: 20px;
    }

    .modal-info {
      font-size: 0.84rem;
      color: var(--text-muted);
      line-height: 1.4;
    }

    .copy-field {
      display: flex;
      gap: 8px;
      margin-top: 6px;
    }

    .modal-footer {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
    }

    .loading-state {
      padding: 60px;
      text-align: center;
      color: var(--text-muted);
    }

    .btn-success { background: #10b981; color: #fff; }
    .btn-success:hover { background: #059669; }
    .btn-outline-danger { background: transparent; border: 1px solid #ef4444; color: #ef4444; }
    .btn-outline-danger:hover { background: rgba(239, 68, 68, 0.12); }
    .btn-xs { padding: 4px 10px; font-size: 0.72rem; border-radius: 5px; }
    .row-actions { display: flex; align-items: center; gap: 8px; }
    .sub-text { display: block; font-size: 0.72rem; color: var(--text-muted); }
    .capacity-pill { font-size: 0.78rem; font-weight: 600; color: #10b981; background: rgba(16, 185, 129, 0.12); padding: 4px 10px; border-radius: 12px; }
    .conflict-warning { background: rgba(245, 158, 11, 0.14); border: 1px solid rgba(245, 158, 11, 0.45); color: #fbbf24; padding: 10px 12px; border-radius: 6px; font-size: 0.8rem; }
    .conflict-warning p { margin: 4px 0 0; }
    .badge-pending { background: rgba(245, 158, 11, 0.16); color: #fbbf24; }
    .badge-confirmed { background: rgba(16, 185, 129, 0.16); color: #34d399; }
    .badge-rejected { background: rgba(239, 68, 68, 0.16); color: #f87171; }
    .badge-online { background: rgba(59, 130, 246, 0.16); color: #60a5fa; }
    .badge-you { background: rgba(168, 85, 247, 0.16); color: #c084fc; }
  `]
})
export class TripDetailsComponent implements OnInit {
  api = inject(ApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  auth = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);

  trip = signal<TripDetail | null>(null);
  activeTab = 'overview';
  showFinancials = false;

  // Publish Modal
  showPublishModal = false;
  showTripQr = signal(false);

  // Add Traveller Modal
  showTravellerModal = false;
  newTravellerName = '';
  newTravellerAge = 28;
  newTravellerGender = 'Female';
  newTravellerContact = '';
  newTravellerPickup = '';
  newTravellerDrop = '';
  newTravellerPaid = 0;
  newTravellerFood = 'Non-Veg';

  // Assign Team Modal
  showTeamModal = false;
  availableMembers: MemberItem[] = [];
  selectedMemberId = '';
  assignedRole = 'Driver';

  // Assign Resource Modal
  showResourceModal = false;
  availableResources: ResourceItem[] = [];
  selectedResourceId = '';
  resourceDayNumber = 1;
  resourceTimeString = '09:00';
  resourceNotes = '';
  resourceConflict: ResourceConflict | null = null;

  // Record Traveller Payment Modal
  showPaymentModal = false;
  selectedTraveller: TripTraveller | null = null;
  paymentAmount = 0;
  paymentMode = 'UPI';
  paymentNotes = '';

  // Record Expense Modal
  showExpenseModal = false;
  editingExpenseId: string | null = null;
  expenseCategory = 'Vehicle';
  expenseTitle = '';
  expenseAmount = 0;
  expenseVendor = '';
  expenseNotes = '';

  // Reusable Confirm Dialog
  confirmState: {
    open: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel: string;
    variant: 'danger' | 'warning' | 'primary';
    action: (() => void) | null;
  } = {
    open: false,
    title: '',
    message: '',
    confirmLabel: 'Confirm',
    cancelLabel: 'Cancel',
    variant: 'danger',
    action: null
  };

  ngOnInit() {
    this.route.params.subscribe(params => {
      if (params['id']) {
        this.loadTrip(params['id']);
      }
    });

    this.api.getMembers({}).subscribe(mems => this.availableMembers = mems);
  }

  loadTrip(id: string) {
    this.api.getTripById(id).subscribe({
      next: data => this.trip.set(data),
      error: () => this.router.navigate(['/trips'])
    });
  }

  progressPercent(): number {
    const t = this.trip();
    if (!t) return 0;
    if (t.status === 'Completed') return 100;
    if (t.status === 'Active') return 50;
    return 0;
  }

  toggleFinVisibility() {
    this.showFinancials = !this.showFinancials;
  }

  resolveAssetUrl(url?: string): string {
    return this.api.resolveAssetUrl(url);
  }

  normalizedStatus(): string {
    return (this.trip()?.status ?? '').trim().toLowerCase();
  }

  canEditTrip(): boolean {
    const status = this.normalizedStatus();
    return status === 'draft' || status === 'upcoming' || status === 'canceled' || status === 'cancelled';
  }

  canPublishOrShareTrip(): boolean {
    const status = this.normalizedStatus();
    return status === 'draft' || status === 'upcoming';
  }

  canStartTrip(): boolean {
    const startStr = this.trip()?.startDateTime;
    if (!startStr) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const startDay = new Date(startStr);
    startDay.setHours(0, 0, 0, 0);
    return today.getTime() >= startDay.getTime();
  }

  startTripDisabledHint(): string {
    const startStr = this.trip()?.startDateTime;
    if (!startStr) return 'Start date not set.';
    const formatted = new Date(startStr).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    return `Trip can be started on ${formatted}.`;
  }

  requestCloneTrip() {
    const t = this.trip();
    if (!t) return;
    this.openConfirm(
      'Clone Trip',
      `Create a new Draft trip from "${t.name}"? Itinerary, pricing, and configuration will be copied without historical travellers, bookings, payments, or expenses.`,
      'Clone Trip',
      'primary',
      () => {
        this.api.cloneTrip(t.id).subscribe({
          next: cloned => {
            this.toast.success(`Cloned into new draft: ${cloned.name}`);
            this.router.navigate(['/trips', cloned.id]);
          }
        });
      }
    );
  }

  editTrip() {
    const t = this.trip();
    if (t && t.status !== 'Completed') {
      this.router.navigate(['/trips', t.id, 'edit']);
    }
  }

  openPublishModal() {
    this.showPublishModal = true;
  }

  getPublicUrl(): string {
    const slug = this.trip()?.publicSlug;
    return slug ? `${window.location.origin}/public/trips/${slug}` : '';
  }

  copyPublicUrl() {
    const url = this.getPublicUrl();
    navigator.clipboard.writeText(url).then(() => {
      this.toast.success('Public link copied to clipboard!');
    });
  }

  viewPublicPage() {
    const slug = this.trip()?.publicSlug;
    if (slug) {
      window.open(`/public/trips/${slug}`, '_blank');
    }
  }

  publishTrip() {
    const t = this.trip();
    if (!t) return;
    this.api.publishTrip(t.id).subscribe({
      next: res => {
        this.toast.success('Trip successfully published!');
        this.loadTrip(t.id);
      }
    });
  }

  unpublishTrip() {
    const t = this.trip();
    if (!t) return;
    this.api.unpublishTrip(t.id).subscribe({
      next: () => {
        this.toast.success('Trip unpublished.');
        this.loadTrip(t.id);
      }
    });
  }

  countryOptions = COUNTRY_PHONE_OPTIONS;
  newTravellerCountry: CountryCode = 'IN';
  travellerPhoneError = '';
  newTravellerPayMode = 'Online';
  travellerForms: { fullName: string; dobText: string; foodPreference: 'Veg' | 'Non-Veg' }[] = [
    { fullName: '', dobText: '', foodPreference: 'Non-Veg' }
  ];

  trackByIndex(index: number): number {
    return index;
  }

  travellerCallingPrefix(): string {
    return getCountryCallingPrefix(this.newTravellerCountry);
  }

  onTravellerCountryChange(country: CountryCode) {
    this.newTravellerCountry = country;
    const res = processPhoneInput(this.newTravellerContact, this.newTravellerCountry);
    this.newTravellerContact = res.national;
    this.travellerPhoneError = (this.newTravellerContact && !res.valid && res.error) ? res.error : '';
  }

  onTravellerPhoneInput(event: Event) {
    const input = event.target as HTMLInputElement;
    const res = processPhoneInput(input?.value || '', this.newTravellerCountry);
    if (input && input.value !== res.national) {
      input.value = res.national;
    }
    this.newTravellerContact = res.national;
    this.travellerPhoneError = (res.national && !res.valid && res.error) ? res.error : '';
  }

  travellerDobErrors: string[] = [];
  travellerPickupValid = true;
  travellerDropValid = true;

  formatDobInput(raw: string): string {
    return formatDobSlashInput(raw);
  }

  onTravellerDobInput(index: number, raw: string) {
    const formatted = formatDobSlashInput(raw);
    this.travellerForms[index].dobText = formatted;
    if (formatted.length === 10) {
      this.travellerDobErrors[index] =
        validateDateValue(formatted, { required: true, notInFuture: true, label: 'Date of Birth' }) || '';
    } else {
      this.travellerDobErrors[index] = '';
    }
  }

  onTravellerDobBlur(index: number) {
    const val = this.travellerForms[index]?.dobText || '';
    if (!val.trim()) return;
    this.travellerDobErrors[index] =
      validateDateValue(val, { required: true, notInFuture: true, label: 'Date of Birth' }) || '';
  }

  private parseDobIso(dobText: string): string | null {
    const parsed = parseStrictDateOnly(dobText);
    if (!parsed || parsed.year < 1900 || parsed.iso > todayLocalIso()) return null;
    return parsed.iso;
  }

  calcAgeFromDob(dobText: string): number {
    const iso = this.parseDobIso(dobText);
    return iso ? calculateAgeFromIso(iso) : 28;
  }

  calcTierFromDob(dobText: string): 'Adult' | 'Child' {
    return this.calcAgeFromDob(dobText) < 12 ? 'Child' : 'Adult';
  }

  setTravellerFormCount(count: number) {
    const maxSeats = Math.max(1, this.trip()?.availableSeats || 1);
    const clamped = Math.min(maxSeats, Math.max(1, count));
    while (this.travellerForms.length < clamped) {
      this.travellerForms.push({ fullName: '', dobText: '', foodPreference: 'Non-Veg' });
    }
    while (this.travellerForms.length > clamped) {
      this.travellerForms.pop();
    }
  }

  removeTravellerForm(index: number) {
    if (this.travellerForms.length <= 1) return;
    this.travellerForms.splice(index, 1);
  }

  calcTravellerBatchTotal(): number {
    const t = this.trip();
    if (!t) return 0;
    return this.travellerForms.reduce((sum, p) => {
      const tier = this.calcTierFromDob(p.dobText);
      return sum + (tier === 'Child' ? (t.childPrice || 0) : (t.adultPrice || 0));
    }, 0);
  }

  calcTravellerBatchBalance(): number {
    return Math.max(0, this.calcTravellerBatchTotal() - (Number(this.newTravellerPaid) || 0));
  }

  openAddTravellerModal() {
    this.travellerForms = [{ fullName: '', dobText: '', foodPreference: 'Non-Veg' }];
    this.travellerDobErrors = [];
    this.newTravellerCountry = 'IN';
    this.newTravellerContact = '';
    this.travellerPhoneError = '';
    this.newTravellerPickup = '';
    this.newTravellerDrop = '';
    this.newTravellerPaid = 0;
    this.newTravellerPayMode = 'Online';
    this.showTravellerModal = true;
  }

  commitTraveller() {
    const t = this.trip();
    if (!t) return;
    const phoneCheck = processPhoneInput(this.newTravellerContact, this.newTravellerCountry);
    if (!phoneCheck.valid) {
      this.travellerPhoneError = phoneCheck.error || 'Enter a valid phone number.';
      this.toast.error(this.travellerPhoneError);
      return;
    }
    this.travellerPhoneError = '';

    const prepared: { fullName: string; dobIso: string; age: number; tier: 'Adult' | 'Child'; food: string; unitPrice: number }[] = [];
    for (let i = 0; i < this.travellerForms.length; i++) {
      const p = this.travellerForms[i];
      if (!p.fullName.trim()) {
        this.toast.error(`Full Name is required for Passenger ${i + 1}.`);
        return;
      }
      const dobErr = validateDateValue(p.dobText, { required: true, notInFuture: true, label: 'Date of Birth' });
      const dobIso = this.parseDobIso(p.dobText);
      if (dobErr || !dobIso) {
        this.travellerDobErrors[i] = dobErr || 'Enter a valid Date of Birth (DD/MM/YYYY, not in the future).';
        this.toast.error(`Passenger ${i + 1}: ${this.travellerDobErrors[i]}`);
        setTimeout(() => {
          const el = document.querySelector<HTMLElement>('.global-date-invalid');
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.focus();
          }
        });
        return;
      }
      this.travellerDobErrors[i] = '';
      const age = this.calcAgeFromDob(p.dobText);
      const tier = age < 12 ? 'Child' : 'Adult';
      const unitPrice = tier === 'Child' ? (t.childPrice || 0) : (t.adultPrice || 0);
      prepared.push({ fullName: p.fullName.trim(), dobIso, age, tier, food: p.foodPreference, unitPrice });
    }

    let remainingPaid = Math.max(0, Number(this.newTravellerPaid) || 0);
    const totalToCreate = prepared.length;

    const saveNext = (idx: number) => {
      if (idx >= totalToCreate) {
        this.toast.success(`${totalToCreate} traveller(s) added successfully.`);
        this.showTravellerModal = false;
        this.cdr.markForCheck();
        this.loadTrip(t.id);
        return;
      }
      const item = prepared[idx];
      const allocPaid = Math.min(item.unitPrice, remainingPaid);
      remainingPaid = Math.max(0, remainingPaid - allocPaid);

      this.api.addTraveller(t.id, {
        travellerName: item.fullName,
        dateOfBirth: new Date(item.dobIso).toISOString(),
        age: item.age,
        gender: 'Unspecified',
        contact: phoneCheck.e164,
        type: idx === 0 ? 'Main' : 'Sub',
        pickupLocation: this.newTravellerPickup.trim(),
        dropLocation: this.newTravellerDrop.trim(),
        pricingTier: item.tier,
        paidAmount: allocPaid,
        paymentMode: this.newTravellerPayMode,
        foodInfo: item.food
      }).subscribe({
        next: () => saveNext(idx + 1),
        error: (err) => {
          this.toast.error(err.error?.message || 'Failed to add traveller.');
        }
      });
    };

    saveNext(0);
  }

  requestDeleteTraveller(travellerId: string) {
    const t = this.trip();
    if (!t) return;
    this.openConfirm(
      'Remove Traveller',
      'Are you sure you want to remove this traveller from the trip?',
      'Remove',
      'danger',
      () => {
        this.api.deleteTraveller(t.id, travellerId).subscribe({
          next: () => {
            this.toast.success('Traveller removed.');
            this.loadTrip(t.id);
          }
        });
      }
    );
  }

  travellerBreakdown(): string {
    const list = this.trip()?.travellers || [];
    const adultsM = list.filter(x => x.pricingTier !== 'Child' && x.gender === 'Male').length;
    const adultsF = list.filter(x => x.pricingTier !== 'Child' && x.gender === 'Female').length;
    const children = list.filter(x => x.pricingTier === 'Child').length;
    return `M ${adultsM} / F ${adultsF} / C ${children}`;
  }

  pendingBookingCount(): number {
    return (this.trip()?.bookingRequests || []).filter(b => b.status === 'Pending').length;
  }

  confirmBooking(bookingId: string) {
    const t = this.trip();
    if (!t) return;
    this.api.confirmBookingRequest(t.id, bookingId).subscribe({
      next: res => {
        this.toast.success(res.message || 'Booking confirmed!');
        this.loadTrip(t.id);
      }
    });
  }

  rejectBooking(bookingId: string) {
    const t = this.trip();
    if (!t) return;
    this.api.rejectBookingRequest(t.id, bookingId).subscribe({
      next: () => {
        this.toast.success('Booking request rejected.');
        this.loadTrip(t.id);
      }
    });
  }

  requestStatusChange(targetStatus: string, title: string, message: string) {
    const t = this.trip();
    if (!t) return;
    this.openConfirm(
      title,
      message,
      title,
      targetStatus === 'Canceled' ? 'danger' : 'primary',
      () => {
        this.api.updateTripStatus(t.id, targetStatus).subscribe({
          next: () => {
            this.toast.success(`Trip marked as ${targetStatus}.`);
            this.loadTrip(t.id);
          }
        });
      }
    );
  }

  expandedTravellerGroups: Record<string, boolean> = {};
  selectedTravellerGroup: any = null;

  groupedTravellers() {
    const list = this.trip()?.travellers || [];
    const groups: {
      key: string;
      main: TripTraveller;
      members: TripTraveller[];
      subTravellers: TripTraveller[];
      totalMembers: number;
      adultCount: number;
      childCount: number;
      vegCount: number;
      nonVegCount: number;
      bookedBy: string;
      bookedOn?: string;
      adultTotal: number;
      childTotal: number;
      groupTotalAmount: number;
      groupPaidAmount: number;
      groupBalanceAmount: number;
      groupPaymentStatus: string;
    }[] = [];

    const byKey = new Map<string, TripTraveller[]>();

    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const normContact = (t.contact || '').replace(/\s+/g, '').trim();
      const key = t.bookingRequestId
        ? `br_${t.bookingRequestId}`
        : normContact
          ? `contact_${normContact}`
          : `solo_${t.id || i}`;
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key)!.push(t);
    }

    byKey.forEach((members, key) => {
      const main = members.find(m => m.type === 'Main') || members[0];
      const subTravellers = members.filter(m => m !== main);
      const adults = members.filter(m => m.pricingTier !== 'Child');
      const children = members.filter(m => m.pricingTier === 'Child');
      const vegCount = members.filter(m => (m.foodInfo || '').toLowerCase().trim() === 'veg').length;
      const nonVegCount = members.filter(m => (m.foodInfo || '').toLowerCase().trim() !== 'veg').length;
      const bookedBy = main.bookedBy || (main.bookingRequestId ? 'Online' : 'You');
      const bookedOn = main.createdAt || this.trip()?.createdAt;
      const adultTotal = adults.reduce((s, m) => s + (m.totalAmount || 0), 0);
      const childTotal = children.reduce((s, m) => s + (m.totalAmount || 0), 0);
      const groupTotalAmount = members.reduce((s, m) => s + (m.totalAmount || 0), 0);
      const groupPaidAmount = members.reduce((s, m) => s + (m.paidAmount || 0), 0);
      const groupBalanceAmount = Math.max(0, members.reduce((s, m) => s + (m.balanceAmount || 0), 0));
      const groupPaymentStatus =
        groupBalanceAmount === 0 && groupTotalAmount > 0 ? 'Paid' : groupPaidAmount > 0 ? 'Partial' : 'Pending';

      groups.push({
        key,
        main,
        members,
        subTravellers,
        totalMembers: members.length,
        adultCount: adults.length,
        childCount: children.length,
        vegCount,
        nonVegCount,
        bookedBy,
        bookedOn,
        adultTotal,
        childTotal,
        groupTotalAmount,
        groupPaidAmount,
        groupBalanceAmount,
        groupPaymentStatus
      });
    });

    return groups;
  }

  toggleTravellerGroup(key: string) {
    this.expandedTravellerGroups[key] = !this.expandedTravellerGroups[key];
  }

  openGroupPaymentModal(grp: any) {
    this.selectedTravellerGroup = grp;
    this.selectedTraveller = grp.main;
    this.paymentAmount = grp.groupBalanceAmount || 0;
    this.paymentMode = 'UPI';
    this.paymentNotes = '';
    this.showPaymentModal = true;
  }

  openRecordPaymentModal(tr: TripTraveller) {
    this.selectedTravellerGroup = null;
    this.selectedTraveller = tr;
    this.paymentAmount = tr.balanceAmount || 0;
    this.paymentMode = 'UPI';
    this.paymentNotes = '';
    this.showPaymentModal = true;
  }

  commitTravellerPayment() {
    const t = this.trip();
    if (!t || !this.selectedTraveller?.id || this.paymentAmount <= 0) {
      this.toast.error('Please enter a valid payment amount.');
      return;
    }

    if (this.selectedTravellerGroup) {
      let remaining = Number(this.paymentAmount);
      const targets = (this.selectedTravellerGroup.members as TripTraveller[]).filter(m => (m.balanceAmount || 0) > 0 && m.id);
      if (targets.length === 0) return;

      const allocations: { id: string; amount: number }[] = [];
      for (let i = 0; i < targets.length && remaining > 0; i++) {
        const m = targets[i];
        const amt = i === targets.length - 1 ? remaining : Math.min(remaining, m.balanceAmount || 0);
        if (amt > 0) {
          allocations.push({ id: m.id!, amount: amt });
          remaining -= amt;
        }
      }

      let done = 0;
      allocations.forEach(a => {
        this.api.recordTravellerPayment(t.id, a.id, {
          amount: a.amount,
          paymentMode: this.paymentMode,
          notes: this.paymentNotes.trim() || undefined
        }).subscribe({
          next: () => {
            done++;
            if (done === allocations.length) {
              this.toast.success('Group payment recorded.');
              this.showPaymentModal = false;
              this.selectedTravellerGroup = null;
              this.loadTrip(t.id);
            }
          }
        });
      });
      return;
    }

    this.api.recordTravellerPayment(t.id, this.selectedTraveller.id, {
      amount: Number(this.paymentAmount),
      paymentMode: this.paymentMode,
      notes: this.paymentNotes.trim() || undefined
    }).subscribe({
      next: () => {
        this.toast.success('Traveller payment recorded.');
        this.showPaymentModal = false;
        this.loadTrip(t.id);
      }
    });
  }

  openAssignTeamModal() {
    this.selectedMemberId = '';
    this.showTeamModal = true;
  }

  commitTeamAssignment() {
    const t = this.trip();
    if (!t || !this.selectedMemberId) {
      this.toast.error('Please select a team member.');
      return;
    }
    if (!this.assignedRole) {
      this.toast.error('Please select a role for this team member.');
      return;
    }

    const payload = {
      memberId: this.selectedMemberId,
      assignedRole: this.assignedRole
    };

    this.api.assignTeamMember(t.id, payload).subscribe({
      next: () => {
        this.toast.success('Team member assigned.');
        this.showTeamModal = false;
        this.cdr.markForCheck();
        this.loadTrip(t.id);
      },
      error: err => {
        this.toast.error(err?.error?.message || 'Failed to assign team member.');
        this.cdr.markForCheck();
      }
    });
  }

  requestUnassignTeam(assignmentId: string) {
    const t = this.trip();
    if (!t) return;
    this.openConfirm('Unassign Member', 'Remove this team member from the trip?', 'Unassign', 'danger', () => {
      this.api.unassignTeamMember(t.id, assignmentId).subscribe({
        next: () => {
          this.toast.success('Team member unassigned.');
          this.loadTrip(t.id);
        }
      });
    });
  }

  openAssignResourceModal() {
    this.selectedResourceId = '';
    this.resourceDayNumber = 1;
    this.resourceTimeString = '09:00';
    this.resourceNotes = '';
    this.resourceConflict = null;
    this.api.getResources({ pageSize: 100 }).subscribe({
      next: res => {
        this.availableResources = res.items || [];
        this.showResourceModal = true;
        this.cdr.markForCheck();
      },
      error: err => {
        this.toast.error(err?.error?.message || 'Failed to load resources.');
        this.cdr.markForCheck();
      }
    });
  }

  onResourceSelectionChanged() {
    const t = this.trip();
    this.resourceConflict = null;
    if (!t || !this.selectedResourceId) return;
    this.api.checkResourceConflict(t.id, this.selectedResourceId).subscribe({
      next: res => {
        this.resourceConflict = res;
        this.cdr.markForCheck();
      }
    });
  }

  commitResourceAssignment() {
    const t = this.trip();
    if (!t || !this.selectedResourceId) {
      this.toast.error('Please select a resource.');
      return;
    }
    this.api.assignResource(t.id, {
      resourceId: this.selectedResourceId,
      dayNumber: Number(this.resourceDayNumber) || 1,
      timeString: this.resourceTimeString || null,
      notes: this.resourceNotes.trim() || null
    }).subscribe({
      next: () => {
        this.toast.success('Resource allocated to trip.');
        this.showResourceModal = false;
        this.cdr.markForCheck();
        this.loadTrip(t.id);
      },
      error: err => {
        this.toast.error(err?.error?.message || 'Failed to allocate resource.');
        this.cdr.markForCheck();
      }
    });
  }

  requestUnassignResource(assignmentId: string) {
    const t = this.trip();
    if (!t) return;
    this.openConfirm('Remove Resource', 'Remove this resource allocation from the trip?', 'Remove', 'danger', () => {
      this.api.unassignResource(t.id, assignmentId).subscribe({
        next: () => {
          this.toast.success('Resource allocation removed.');
          this.loadTrip(t.id);
        }
      });
    });
  }

  openAddExpenseModal() {
    this.editingExpenseId = null;
    this.expenseCategory = 'Vehicle';
    this.expenseTitle = '';
    this.expenseAmount = 0;
    this.expenseVendor = '';
    this.expenseNotes = '';
    this.showExpenseModal = true;
  }

  openEditExpenseModal(expense: any) {
    this.editingExpenseId = expense.id;
    this.expenseCategory = expense.category || 'Other';
    this.expenseTitle = expense.title || '';
    this.expenseAmount = expense.amount || 0;
    this.expenseVendor = expense.vendorOrPayee || '';
    this.expenseNotes = expense.notes || '';
    this.showExpenseModal = true;
  }

  commitExpense() {
    const t = this.trip();
    if (!t || !this.expenseTitle.trim() || this.expenseAmount <= 0) {
      this.toast.error('Expense title and positive amount are required.');
      return;
    }
    const payload = {
      category: this.expenseCategory,
      title: this.expenseTitle.trim(),
      amount: Number(this.expenseAmount),
      vendorOrPayee: this.expenseVendor.trim() || null,
      notes: this.expenseNotes.trim() || null
    };
    const request$ = this.editingExpenseId
      ? this.api.updateTripExpense(t.id, this.editingExpenseId, payload)
      : this.api.addTripExpense(t.id, payload);
    request$.subscribe({
      next: () => {
        this.toast.success(this.editingExpenseId ? 'Expense updated.' : 'Expense recorded.');
        this.showExpenseModal = false;
        this.editingExpenseId = null;
        this.loadTrip(t.id);
      }
    });
  }

  requestDeleteExpense(expenseId: string) {
    const t = this.trip();
    if (!t) return;
    this.openConfirm('Delete Expense', 'Are you sure you want to delete this expense record?', 'Delete', 'danger', () => {
      this.api.deleteTripExpense(t.id, expenseId).subscribe({
        next: () => {
          this.toast.success('Expense deleted.');
          this.loadTrip(t.id);
        }
      });
    });
  }

  private openConfirm(title: string, message: string, confirmLabel: string, variant: 'danger' | 'warning' | 'primary', action: () => void) {
    this.confirmState = { open: true, title, message, confirmLabel, cancelLabel: 'Cancel', variant, action };
  }

  handleConfirm() {
    const fn = this.confirmState.action;
    this.confirmState.open = false;
    this.confirmState.action = null;
    if (fn) fn();
  }
}

