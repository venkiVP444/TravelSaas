import { Component, HostListener, OnInit, QueryList, ViewChildren, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { OverlayModule, ConnectedPosition } from '@angular/cdk/overlay';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { TripListItem, PagedResult } from '../../models/models';
import { ValidDateDirective } from '../../directives/valid-date.directive';
import { QrModalComponent } from '../shared/qr-modal.component';

@Component({
  selector: 'app-trips-list',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, OverlayModule, ValidDateDirective, QrModalComponent],
  template: `
    <div class="trips-container">
      <!-- Main Content Area -->
      <div class="trips-main">
        <!-- Header -->
        <div class="list-header">
          <div>
            <h1 class="title">Trips List</h1>
            <p class="subtitle" *ngIf="loading()">Loading trips...</p>
            <p class="subtitle" *ngIf="!loading()">{{ totalCount() }} trips found</p>
          </div>
          <div class="header-actions">
            <ng-container *ngIf="selectedTripIds.size > 0">
              <span class="selected-count-pill">{{ selectedTripIds.size }} selected</span>
              <button class="btn btn-secondary btn-sm" (click)="bulkUpdateStatus('Active')">Mark Active</button>
              <button class="btn btn-secondary btn-sm" (click)="bulkUpdateStatus('Completed')">Mark Completed</button>
            </ng-container>
            <button class="btn btn-export" *ngIf="auth.currentTenant()?.slug" (click)="showStorefrontQr.set(true)">
              QR Code
            </button>
            <button class="btn btn-export" (click)="exportTrips()">
              <span class="v-icon">V</span> Export
            </button>
            <a routerLink="/trips/create" class="btn btn-primary">+ Create Trip</a>
          </div>
        </div>

        <!-- Full-Width Table Workspace (Column-Level Filter Menus) -->
        <div class="layout-body">
          <!-- Table Container -->
          <div class="table-wrapper">
            <!-- Compact Active Filter / Sort Status Strip (only shown when filters or non-default sort are active) -->
            <div class="active-state-strip" *ngIf="activeFilterCount() > 0 || sortBy !== 'relevance'">
              <div class="active-chips" *ngIf="activeFilterCount() > 0">
                <span class="strip-label">Active filters ({{ activeFilterCount() }}):</span>
                <button class="btn-clear-all-chips" (click)="resetAllFilters()">Clear all</button>
              </div>
              <div class="sort-indicator" *ngIf="sortBy !== 'relevance'">
                <span>Sorted by: <strong>{{ sortLabel() }}</strong></span>
                <button class="btn-clear-all-chips" (click)="resetSort()">Reset sort</button>
              </div>
            </div>

            <div class="table-scroll">
              <table class="figma-table">
                <thead>
                  <tr>
                    <th class="th-check">
                      <input type="checkbox" [checked]="isAllSelected()" (change)="toggleSelectAll()" />
                    </th>
                    <th>
                      <div class="th-flex">
                        <span class="th-sort-btn" (click)="toggleSort('tripCode')">Trip ID <span class="sort-arrow">{{ getSortArrow('tripCode') }}</span></span>
                        <button type="button" class="btn-col-filter" [class.active]="isFilterActive('tripCode')" (click)="openFilterMenu('tripCode', $event)" title="Filter Trip ID">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M3 4h18l-7 8v6l-4 2v-8L3 4z"/></svg>
                          <span *ngIf="isFilterActive('tripCode')" class="filter-dot"></span>
                        </button>
                      </div>
                    </th>
                    <th>
                      <div class="th-flex">
                        <span class="th-sort-btn" (click)="toggleSort('name')">Trip Name <span class="sort-arrow">{{ getSortArrow('name') }}</span></span>
                        <button type="button" class="btn-col-filter" [class.active]="isFilterActive('name')" (click)="openFilterMenu('name', $event)" title="Filter Trip Name">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M3 4h18l-7 8v6l-4 2v-8L3 4z"/></svg>
                          <span *ngIf="isFilterActive('name')" class="filter-dot"></span>
                        </button>
                      </div>
                    </th>
                    <th>
                      <div class="th-flex">
                        <span>Route</span>
                        <button type="button" class="btn-col-filter" [class.active]="isFilterActive('route')" (click)="openFilterMenu('route', $event)" title="Filter Route">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M3 4h18l-7 8v6l-4 2v-8L3 4z"/></svg>
                          <span *ngIf="isFilterActive('route')" class="filter-dot"></span>
                        </button>
                      </div>
                    </th>
                    <th>
                      <div class="th-flex">
                        <span class="th-sort-btn" (click)="toggleSort('category')">Category <span class="sort-arrow">{{ getSortArrow('category') }}</span></span>
                        <button type="button" class="btn-col-filter" [class.active]="isFilterActive('category')" (click)="openFilterMenu('category', $event)" title="Filter Category">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M3 4h18l-7 8v6l-4 2v-8L3 4z"/></svg>
                          <span *ngIf="isFilterActive('category')" class="filter-dot"></span>
                        </button>
                      </div>
                    </th>
                    <th>
                      <div class="th-flex">
                        <span class="th-sort-btn" (click)="toggleSort('startDate')">Trip Period <span class="sort-arrow">{{ getSortArrow('startDate') }}</span></span>
                        <button type="button" class="btn-col-filter" [class.active]="isFilterActive('startDate')" (click)="openFilterMenu('startDate', $event)" title="Filter Trip Period">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M3 4h18l-7 8v6l-4 2v-8L3 4z"/></svg>
                          <span *ngIf="isFilterActive('startDate')" class="filter-dot"></span>
                        </button>
                      </div>
                    </th>
                    <th>Days</th>
                    <th>
                      <div class="th-flex">
                        <span class="th-sort-btn" (click)="toggleSort('lastBookingDate')">Last Booking Date <span class="sort-arrow">{{ getSortArrow('lastBookingDate') }}</span></span>
                        <button type="button" class="btn-col-filter" [class.active]="isFilterActive('lastBookingDate')" (click)="openFilterMenu('lastBookingDate', $event)" title="Filter Last Booking Date">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M3 4h18l-7 8v6l-4 2v-8L3 4z"/></svg>
                          <span *ngIf="isFilterActive('lastBookingDate')" class="filter-dot"></span>
                        </button>
                      </div>
                    </th>
                    <th>
                      <div class="th-flex">
                        <span class="th-sort-btn" (click)="toggleSort('status')">Status <span class="sort-arrow">{{ getSortArrow('status') }}</span></span>
                        <button type="button" class="btn-col-filter" [class.active]="isFilterActive('status')" (click)="openFilterMenu('status', $event)" title="Filter Status">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M3 4h18l-7 8v6l-4 2v-8L3 4z"/></svg>
                          <span *ngIf="isFilterActive('status')" class="filter-dot"></span>
                        </button>
                      </div>
                    </th>
                    <th colspan="3" class="th-group th-seats">
                      <div class="group-title th-flex-center">
                        <span class="th-sort-btn" (click)="toggleSort('totalSeats')">Seats <span class="sort-arrow">{{ getSortArrow('totalSeats') }}</span></span>
                        <button type="button" class="btn-col-filter" [class.active]="isFilterActive('totalSeats')" (click)="openFilterMenu('totalSeats', $event)" title="Filter Seats">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M3 4h18l-7 8v6l-4 2v-8L3 4z"/></svg>
                          <span *ngIf="isFilterActive('totalSeats')" class="filter-dot"></span>
                        </button>
                      </div>
                      <div class="sub-headers">
                        <span>Total</span>
                        <span>Available</span>
                        <span>Booked</span>
                      </div>
                    </th>
                    <th colspan="2" class="th-group th-amount">
                      <div class="group-title th-flex-center">
                        <span class="th-sort-btn" (click)="toggleSort('adultPrice')">Amount <span class="sort-arrow">{{ getSortArrow('adultPrice') }}</span></span>
                        <button type="button" class="btn-col-filter" [class.active]="isFilterActive('adultPrice')" (click)="openFilterMenu('adultPrice', $event)" title="Filter Amount">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M3 4h18l-7 8v6l-4 2v-8L3 4z"/></svg>
                          <span *ngIf="isFilterActive('adultPrice')" class="filter-dot"></span>
                        </button>
                      </div>
                      <div class="sub-headers">
                        <span>/ Adult</span>
                        <span>/ Child</span>
                      </div>
                    </th>
                    <th class="th-actions"></th>
                  </tr>
                </thead>

              <tbody>
                <tr *ngFor="let trip of trips()" [class.selected]="selectedTripIds.has(trip.id)">
                  <td class="td-check">
                    <input
                      type="checkbox"
                      [checked]="selectedTripIds.has(trip.id)"
                      (change)="toggleSelectRow(trip.id)"
                    />
                  </td>
                  <td class="td-code" (click)="viewTrip(trip.id)">{{ trip.tripCode }}</td>
                  <td class="td-name" (click)="viewTrip(trip.id)" title="{{ trip.name }}">
                    <span class="name-text">{{ trip.name }}</span>
                    <span *ngIf="trip.isPublished" class="published-dot" title="Publicly Published">🌐</span>
                  </td>
                  <td class="td-location">{{ trip.location }}</td>
                  <td class="td-category">{{ trip.category }}</td>
                  <td class="td-period">{{ trip.tripPeriod }}</td>
                  <td class="td-days">{{ trip.days }}</td>
                  <td class="td-date">{{ trip.lastBookingDate }}</td>
                  <td>
                    <span class="badge" [ngClass]="'badge-' + trip.tripStatus.toLowerCase()">
                      {{ trip.tripStatus }}
                    </span>
                  </td>
                  <!-- Seats Sub-columns -->
                  <td class="td-num">{{ trip.isUnlimitedSeats ? 'Unlimited' : trip.totalSeats }}</td>
                  <td class="td-num available">{{ trip.isUnlimitedSeats ? 'Unlimited' : trip.availableSeats }}</td>
                  <td class="td-num">{{ trip.bookedSeats }}</td>
                  <!-- Amount Sub-columns -->
                  <td class="td-num">₹{{ trip.adultPrice | number }}</td>
                  <td class="td-num">{{ trip.childPrice > 0 ? ('₹' + (trip.childPrice | number)) : '-' }}</td>
                  <!-- Row Action Menu (Angular CDK Connected Overlay) -->
                  <td class="td-actions">
                    <div class="menu-container">
                      <button
                        type="button"
                        class="btn-dots"
                        cdkOverlayOrigin
                        #menuOrigin="cdkOverlayOrigin"
                        (click)="toggleRowMenu(trip.id, $event)"
                        aria-label="Trip row actions"
                      >⋮</button>

                      <ng-template
                        cdkConnectedOverlay
                        [cdkConnectedOverlayOrigin]="menuOrigin"
                        [cdkConnectedOverlayOpen]="activeMenuId() === trip.id"
                        [cdkConnectedOverlayPositions]="menuPositions"
                        [cdkConnectedOverlayViewportMargin]="12"
                        [cdkConnectedOverlayPush]="true"
                        (overlayOutsideClick)="closeRowMenu()"
                        (overlayKeydown)="onOverlayKeydown($event)"
                      >
                        <div class="action-dropdown overlay-menu" (click)="$event.stopPropagation()">
                          <button (click)="closeRowMenu(); viewTrip(trip.id)">👁 View Details</button>
                          <button *ngIf="trip.tripStatus !== 'Completed' && trip.tripStatus !== 'Active'" (click)="closeRowMenu(); editTrip(trip.id)">✎ Edit Trip</button>
                          <button (click)="cloneTrip(trip.id)">📋 Clone Trip</button>
                          <button *ngIf="!trip.isPublished && trip.tripStatus !== 'Completed' && trip.tripStatus !== 'Canceled'" (click)="closeRowMenu(); publishTrip(trip.id)">🌐 Publish / Share</button>
                          <button *ngIf="trip.isPublished" (click)="closeRowMenu(); openPublicPage(trip.publicSlug)">🔗 View Public Page</button>
                        </div>
                      </ng-template>
                    </div>
                  </td>
                </tr>

                <tr *ngIf="trips().length === 0 && !loading()">
                  <td colspan="15" class="empty-cell">
                    <div class="empty-state">
                      <span class="empty-icon">🗺️</span>
                      <h3>No trips found</h3>
                      <p>Try resetting filters or create a new trip to get started.</p>
                      <a routerLink="/trips/create" class="btn btn-primary" style="margin-top: 14px;">+ Create Trip</a>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
            </div>

            <!-- Pagination Bar -->
            <div class="pagination-bar" *ngIf="totalPages() > 1">
              <span class="page-info">Showing page {{ currentPage() }} of {{ totalPages() }}</span>
              <div class="pagination-buttons">
                <button
                  class="btn btn-secondary btn-sm"
                  [disabled]="currentPage() === 1"
                  (click)="changePage(currentPage() - 1)"
                >
                  Previous
                </button>
                <button
                  class="btn btn-secondary btn-sm"
                  [disabled]="currentPage() === totalPages()"
                  (click)="changePage(currentPage() + 1)"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Anchored Column Filter Popover -->
    <div
      class="col-filter-popover"
      *ngIf="openFilterColumn()"
      [style.top.px]="filterPopoverPos().top"
      [style.left.px]="filterPopoverPos().left"
      (click)="$event.stopPropagation()"
    >
      <div class="cfp-header">
        <span>Filter {{ filterColumnTitle() }}</span>
        <button type="button" class="cfp-close" (click)="closeFilterMenu()">✕</button>
      </div>

      <div class="cfp-body" [ngSwitch]="openFilterColumn()">
        <!-- Text Columns: Trip ID / Trip Name / Route -->
        <ng-container *ngSwitchCase="'tripCode'">
          <select class="cfp-input" disabled><option>Contains</option></select>
          <input type="text" class="cfp-input" placeholder="Search Trip ID..." [(ngModel)]="draftText" (keydown.enter)="applyColumnFilter()" autofocus />
        </ng-container>

        <ng-container *ngSwitchCase="'name'">
          <select class="cfp-input" disabled><option>Contains</option></select>
          <input type="text" class="cfp-input" placeholder="Search Trip Name..." [(ngModel)]="draftText" (keydown.enter)="applyColumnFilter()" autofocus />
        </ng-container>

        <ng-container *ngSwitchCase="'route'">
          <select class="cfp-input" disabled><option>Contains</option></select>
          <input type="text" class="cfp-input" placeholder="Search Origin / Destination..." [(ngModel)]="draftText" (keydown.enter)="applyColumnFilter()" autofocus />
        </ng-container>

        <!-- Category Select -->
        <ng-container *ngSwitchCase="'category'">
          <select class="cfp-input" [(ngModel)]="draftCategory">
            <option value="All">All Categories</option>
            <option value="Family Trip">Family Trip</option>
            <option value="Honeymoon">Honeymoon</option>
            <option value="Couple">Couple</option>
            <option value="Adventure">Adventure</option>
          </select>
        </ng-container>

        <!-- Status Select -->
        <ng-container *ngSwitchCase="'status'">
          <select class="cfp-input" [(ngModel)]="draftStatus">
            <option value="All">All Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Upcoming">Upcoming</option>
            <option value="Active">Active</option>
            <option value="Completed">Completed</option>
            <option value="Canceled">Canceled</option>
          </select>
        </ng-container>

        <!-- Date Columns: Start Date / Last Booking Date -->
        <ng-container *ngSwitchCase="'startDate'">
          <select class="cfp-input" [(ngModel)]="draftDateOp">
            <option value="is">Is</option>
            <option value="before">Before</option>
            <option value="after">After</option>
          </select>
          <input type="date" class="cfp-input" [(ngModel)]="draftDate" appValidDate dateLabel="Start Date Filter" />
        </ng-container>

        <ng-container *ngSwitchCase="'lastBookingDate'">
          <select class="cfp-input" [(ngModel)]="draftDateOp">
            <option value="is">Is</option>
            <option value="before">Before</option>
            <option value="after">After</option>
          </select>
          <input type="date" class="cfp-input" [(ngModel)]="draftDate" appValidDate dateLabel="Last Booking Date Filter" />
        </ng-container>

        <!-- Numeric Columns: Seats / Amount -->
        <ng-container *ngSwitchCase="'totalSeats'">
          <select class="cfp-input" [(ngModel)]="draftNumOp">
            <option value="gt">Greater than</option>
            <option value="lt">Less than</option>
            <option value="eq">Equals</option>
          </select>
          <input type="number" class="cfp-input" placeholder="e.g. 10" [(ngModel)]="draftNum" (keydown.enter)="applyColumnFilter()" />
        </ng-container>

        <ng-container *ngSwitchCase="'adultPrice'">
          <select class="cfp-input" [(ngModel)]="draftNumOp">
            <option value="gt">Greater than</option>
            <option value="lt">Less than</option>
            <option value="eq">Equals</option>
          </select>
          <input type="number" class="cfp-input" placeholder="e.g. 5000" [(ngModel)]="draftNum" (keydown.enter)="applyColumnFilter()" />
        </ng-container>
      </div>

      <div class="cfp-footer">
        <button type="button" class="btn btn-secondary btn-sm" (click)="clearColumnFilter()">Clear</button>
        <button type="button" class="btn btn-primary btn-sm" (click)="applyColumnFilter()">Apply</button>
      </div>
      <app-qr-modal
        [isOpen]="showStorefrontQr()"
        [title]="'Agency Public Catalog'"
        [subtitle]="'Scan to browse all published trips'"
        [url]="storefrontUrl()"
        [agencyName]="auth.currentTenant()?.name || 'V4Journey'"
        [logoUrl]="auth.currentTenant()?.logoUrl ? api.resolveAssetUrl(auth.currentTenant()?.logoUrl) : ''"
        [brandColor]="auth.currentTenant()?.primaryColor || '#ff4500'"
        [fileName]="(auth.currentTenant()?.slug || 'agency') + '-catalog-qr'"
        (closed)="showStorefrontQr.set(false)"
      ></app-qr-modal>
    </div>
  `,
  styles: [`
    .trips-container {
      padding: 24px 28px;
      max-width: 1600px;
      margin: 0 auto;
    }

    .list-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 20px;
      flex-wrap: wrap;
      gap: 12px;
    }

    @media (max-width: 640px) {
      .list-header {
        flex-direction: column;
        align-items: flex-start;
      }

      .header-actions {
        width: 100%;
        flex-wrap: wrap;
      }
    }

    .title {
      font-size: 1.55rem;
      font-weight: 800;
      color: #fff;
    }

    .subtitle {
      font-size: 0.84rem;
      color: var(--text-muted);
      margin-top: 3px;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .btn-export {
      border: 1px solid var(--primary, #ff4500);
      color: var(--primary, #ff4500);
      background: transparent;
      padding: 7px 16px;
      font-weight: 600;
      border-radius: var(--radius-sm);
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .btn-export:hover {
      background: var(--primary-light, rgba(255, 69, 0, 0.1));
    }

    .v-icon {
      font-weight: 900;
      color: var(--primary, #ff4500);
    }

    .layout-body {
      display: block;
      width: 100%;
    }

    .active-state-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
      padding: 8px 16px;
      background: #171722;
      border-bottom: 1px solid #232330;
      font-size: 0.78rem;
      color: var(--text-muted);
    }

    .active-chips, .sort-indicator {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .strip-label {
      color: #cbd5e1;
      font-weight: 600;
    }

    .btn-clear-all-chips {
      background: rgba(99, 102, 241, 0.14);
      border: 1px solid rgba(99, 102, 241, 0.35);
      color: #a5b4fc;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
    }

    .th-flex {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      white-space: nowrap;
    }

    .th-flex-center {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }

    .th-sort-btn {
      cursor: pointer;
      user-select: none;
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }

    .th-sort-btn:hover {
      color: #fff;
    }

    .btn-col-filter {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      border-radius: 5px;
      background: transparent;
      border: 1px solid transparent;
      color: #7c7c94;
      cursor: pointer;
      transition: all 0.15s;
      flex-shrink: 0;
    }

    .btn-col-filter:hover {
      background: #232334;
      color: #e2e8f0;
    }

    .btn-col-filter.active {
      background: rgba(99, 102, 241, 0.18);
      border-color: rgba(99, 102, 241, 0.45);
      color: #818cf8;
    }

    .filter-dot {
      position: absolute;
      top: 2px;
      right: 2px;
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: #34d399;
    }

    .col-filter-popover {
      position: fixed;
      z-index: 1000;
      width: 256px;
      max-width: calc(100vw - 24px);
      background: #171722;
      border: 1px solid #2e2e42;
      border-radius: 10px;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.65);
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .cfp-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 0.82rem;
      font-weight: 700;
      color: #fff;
      border-bottom: 1px solid #252536;
      padding-bottom: 8px;
    }

    .cfp-close {
      background: transparent;
      border: none;
      color: #94a3b8;
      cursor: pointer;
      font-size: 0.85rem;
    }

    .cfp-body {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .cfp-input {
      width: 100%;
      background: #101018;
      border: 1px solid #2a2a3c;
      border-radius: 6px;
      padding: 8px 10px;
      color: #fff;
      font-size: 0.82rem;
    }

    .cfp-footer {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      padding-top: 4px;
    }

    .table-scroll {
      overflow-x: auto;
      width: 100%;
    }

    .th-sortable {
      cursor: pointer;
      user-select: none;
      transition: color 0.15s;
    }

    .th-sortable:hover {
      color: #fff;
    }

    .sort-arrow {
      font-size: 0.75rem;
      color: #818cf8;
      margin-left: 4px;
    }

    /* Table Container */
    .table-wrapper {
      width: 100%;
      background: #14141a;
      border: 1px solid #232330;
      border-radius: var(--radius-md);
      overflow-x: auto;
      display: flex;
      flex-direction: column;
    }

    .bulk-bar {
      background: #1e1e2d;
      padding: 10px 18px;
      border-bottom: 1px solid #2d2d42;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 0.86rem;
      font-weight: 600;
      color: #fff;
    }

    .bulk-actions {
      display: flex;
      gap: 8px;
    }

    .btn-sm {
      padding: 5px 12px;
      font-size: 0.78rem;
    }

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
      white-space: nowrap;
    }

    .th-group {
      text-align: center;
      padding: 6px 14px !important;
      border-left: 1px solid #232330;
      border-right: 1px solid #232330;
    }

    .group-title {
      font-size: 0.74rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 4px;
    }

    .sub-headers {
      display: flex;
      justify-content: space-around;
      gap: 16px;
      font-size: 0.76rem;
      color: #6d6d84;
    }

    .figma-table td {
      padding: 14px;
      border-bottom: 1px solid #1c1c28;
      color: #d8d8e6;
      white-space: nowrap;
    }

    .figma-table tr:hover {
      background: #1a1a24;
    }

    .figma-table tr.selected {
      background: #1e1e2c;
    }

    .td-code {
      font-weight: 600;
      color: #fff;
      cursor: pointer;
    }

    .td-code:hover {
      color: var(--primary);
    }

    .td-name {
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 8px;
      max-width: 180px;
    }

    .name-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 500;
      color: #fff;
    }

    .published-dot {
      font-size: 0.8rem;
    }

    .td-num {
      text-align: center;
      font-variant-numeric: tabular-nums;
    }

    .td-num.available {
      color: #34d399;
      font-weight: 600;
    }

    .menu-container {
      position: relative;
    }

    .btn-dots {
      padding: 4px 8px;
      font-size: 1.1rem;
      color: #8b8b9f;
      border-radius: var(--radius-sm);
    }

    .btn-dots:hover {
      background: #252535;
      color: #fff;
    }

    .action-dropdown.overlay-menu {
      position: static;
      background: #191924;
      border: 1px solid #28283a;
      border-radius: var(--radius-md);
      box-shadow: 0 10px 30px rgba(0,0,0,0.75);
      width: 184px;
      padding: 6px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      animation: fadeIn 0.12s ease;
    }

    .action-dropdown button {
      text-align: left;
      padding: 8px 12px;
      font-size: 0.8rem;
      font-weight: 500;
      color: #c4c4d6;
      border-radius: var(--radius-sm);
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .action-dropdown button:hover {
      background: #252536;
      color: #fff;
    }

    .action-dropdown button.delete-btn:hover {
      background: rgba(239, 68, 68, 0.15);
      color: #ef4444;
    }

    .empty-cell {
      padding: 60px 20px;
      text-align: center;
    }

    .empty-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }

    .empty-icon {
      font-size: 2.2rem;
      margin-bottom: 6px;
    }

    .empty-state h3 {
      font-size: 1.1rem;
      color: #fff;
    }

    .empty-state p {
      color: var(--text-muted);
      font-size: 0.84rem;
    }

    .pagination-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 20px;
      border-top: 1px solid #232330;
      font-size: 0.84rem;
      color: var(--text-muted);
    }

    .pagination-buttons {
      display: flex;
      gap: 8px;
    }
  `]
})
export class TripsListComponent implements OnInit {
  api = inject(ApiService);
  auth = inject(AuthService);
  private toast = inject(ToastService);
  showStorefrontQr = signal(false);

  storefrontUrl(): string {
    const slug = this.auth.currentTenant()?.slug || '';
    return slug ? `${window.location.origin}/public/${slug}` : '';
  }
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  trips = signal<TripListItem[]>([]);
  totalCount = signal(0);
  totalPages = signal(1);
  currentPage = signal(1);
  loading = signal(false);

  // Column-Level Filters & Sorting
  filterTripId = '';
  filterTripName = '';
  filterRoute = '';
  selectedCategory = 'All';
  selectedStatus = 'All';
  filterStartDateOp = 'is';
  filterStartDate = '';
  filterLastBookingDateOp = 'is';
  filterLastBookingDate = '';
  filterSeatsOp = 'gt';
  filterSeats: number | null = null;
  filterAmountOp = 'gt';
  filterAmount: number | null = null;

  sortBy = 'relevance';
  sortDesc = false;

  // Column Filter Popover State
  openFilterColumn = signal<string | null>(null);
  filterPopoverPos = signal<{ top: number; left: number }>({ top: 0, left: 0 });
  draftText = '';
  draftCategory = 'All';
  draftStatus = 'All';
  draftDateOp = 'is';
  draftDate = '';
  draftNumOp = 'gt';
  draftNum: number | null = null;

  // Selection
  selectedTripIds = new Set<string>();
  activeMenuId = signal<string | null>(null);

  readonly menuPositions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -4 },
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 }
  ];

  closeRowMenu() {
    this.activeMenuId.set(null);
  }

  onOverlayKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      this.closeRowMenu();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    const target = event.target as HTMLElement | null;
    if (this.openFilterColumn() && target && !target.closest('.col-filter-popover') && !target.closest('.btn-col-filter')) {
      this.closeFilterMenu();
    }
    if (this.activeMenuId() && target && !target.closest('.menu-container')) {
      this.activeMenuId.set(null);
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey() {
    if (this.openFilterColumn()) {
      this.closeFilterMenu();
    }
    if (this.activeMenuId()) {
      this.activeMenuId.set(null);
    }
  }

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      if (params['status']) {
        this.selectedStatus = params['status'];
      }
      this.loadTrips();
    });
  }

  loadTrips() {
    this.loading.set(true);
    this.api.getTrips({
      status: this.selectedStatus,
      tripId: this.filterTripId,
      tripName: this.filterTripName,
      route: this.filterRoute,
      category: this.selectedCategory,
      startDateOp: this.filterStartDate ? this.filterStartDateOp : undefined,
      startDate: this.filterStartDate || undefined,
      lastBookingDateOp: this.filterLastBookingDate ? this.filterLastBookingDateOp : undefined,
      lastBookingDate: this.filterLastBookingDate || undefined,
      seatsOp: this.filterSeats !== null ? this.filterSeatsOp : undefined,
      seats: this.filterSeats,
      amountOp: this.filterAmount !== null ? this.filterAmountOp : undefined,
      amount: this.filterAmount,
      sortBy: this.sortBy === 'relevance' ? undefined : this.sortBy,
      sortDesc: this.sortDesc,
      page: this.currentPage(),
      pageSize: 10
    }).subscribe({
      next: res => {
        this.trips.set(res.items);
        this.totalCount.set(res.totalCount);
        this.totalPages.set(res.totalPages);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  openFilterMenu(col: string, event: MouseEvent) {
    event.stopPropagation();
    if (this.openFilterColumn() === col) {
      this.closeFilterMenu();
      return;
    }

    const btn = event.currentTarget as HTMLElement;
    const rect = btn.getBoundingClientRect();
    const popWidth = 256;
    const maxLeft = Math.max(12, window.innerWidth - popWidth - 12);
    const left = Math.min(Math.max(12, rect.left), maxLeft);
    const top = rect.bottom + 6;

    this.filterPopoverPos.set({ top, left });

    // Load current column filter into draft
    if (col === 'tripCode') this.draftText = this.filterTripId;
    if (col === 'name') this.draftText = this.filterTripName;
    if (col === 'route') this.draftText = this.filterRoute;
    if (col === 'category') this.draftCategory = this.selectedCategory;
    if (col === 'status') this.draftStatus = this.selectedStatus;
    if (col === 'startDate') { this.draftDateOp = this.filterStartDateOp; this.draftDate = this.filterStartDate; }
    if (col === 'lastBookingDate') { this.draftDateOp = this.filterLastBookingDateOp; this.draftDate = this.filterLastBookingDate; }
    if (col === 'totalSeats') { this.draftNumOp = this.filterSeatsOp; this.draftNum = this.filterSeats; }
    if (col === 'adultPrice') { this.draftNumOp = this.filterAmountOp; this.draftNum = this.filterAmount; }

    this.openFilterColumn.set(col);
  }

  closeFilterMenu() {
    this.openFilterColumn.set(null);
  }

  filterColumnTitle(): string {
    const map: Record<string, string> = {
      tripCode: 'Trip ID',
      name: 'Trip Name',
      route: 'Route',
      category: 'Category',
      startDate: 'Trip Period',
      lastBookingDate: 'Last Booking Date',
      status: 'Status',
      totalSeats: 'Seats',
      adultPrice: 'Amount'
    };
    return map[this.openFilterColumn() || ''] || '';
  }

  isFilterActive(col: string): boolean {
    switch (col) {
      case 'tripCode': return !!this.filterTripId.trim();
      case 'name': return !!this.filterTripName.trim();
      case 'route': return !!this.filterRoute.trim();
      case 'category': return this.selectedCategory !== 'All';
      case 'status': return this.selectedStatus !== 'All';
      case 'startDate': return !!this.filterStartDate;
      case 'lastBookingDate': return !!this.filterLastBookingDate;
      case 'totalSeats': return this.filterSeats !== null && this.filterSeats !== undefined;
      case 'adultPrice': return this.filterAmount !== null && this.filterAmount !== undefined;
      default: return false;
    }
  }

  activeFilterCount(): number {
    return ['tripCode', 'name', 'route', 'category', 'status', 'startDate', 'lastBookingDate', 'totalSeats', 'adultPrice']
      .filter(c => this.isFilterActive(c)).length;
  }

  @ViewChildren(ValidDateDirective) dateDirectives?: QueryList<ValidDateDirective>;

  applyColumnFilter() {
    const col = this.openFilterColumn();
    if (!col) return;
    if (col === 'startDate' || col === 'lastBookingDate') {
      let firstDateErr: string | null = null;
      this.dateDirectives?.forEach(d => {
        const err = d.evaluate(true);
        if (err && !firstDateErr) firstDateErr = err;
      });
      if (firstDateErr) {
        this.toast.error(firstDateErr);
        return;
      }
    }
    if (col === 'tripCode') this.filterTripId = this.draftText.trim();
    if (col === 'name') this.filterTripName = this.draftText.trim();
    if (col === 'route') this.filterRoute = this.draftText.trim();
    if (col === 'category') this.selectedCategory = this.draftCategory;
    if (col === 'status') this.selectedStatus = this.draftStatus;
    if (col === 'startDate') { this.filterStartDateOp = this.draftDateOp; this.filterStartDate = this.draftDate; }
    if (col === 'lastBookingDate') { this.filterLastBookingDateOp = this.draftDateOp; this.filterLastBookingDate = this.draftDate; }
    if (col === 'totalSeats') {
      this.filterSeatsOp = this.draftNumOp;
      this.filterSeats = this.draftNum !== null && this.draftNum !== undefined && this.draftNum.toString() !== '' ? Number(this.draftNum) : null;
    }
    if (col === 'adultPrice') {
      this.filterAmountOp = this.draftNumOp;
      this.filterAmount = this.draftNum !== null && this.draftNum !== undefined && this.draftNum.toString() !== '' ? Number(this.draftNum) : null;
    }
    this.closeFilterMenu();
    this.currentPage.set(1);
    this.loadTrips();
  }

  clearColumnFilter() {
    const col = this.openFilterColumn();
    if (!col) return;
    if (col === 'tripCode') this.filterTripId = '';
    if (col === 'name') this.filterTripName = '';
    if (col === 'route') this.filterRoute = '';
    if (col === 'category') this.selectedCategory = 'All';
    if (col === 'status') this.selectedStatus = 'All';
    if (col === 'startDate') { this.filterStartDateOp = 'is'; this.filterStartDate = ''; }
    if (col === 'lastBookingDate') { this.filterLastBookingDateOp = 'is'; this.filterLastBookingDate = ''; }
    if (col === 'totalSeats') { this.filterSeatsOp = 'gt'; this.filterSeats = null; }
    if (col === 'adultPrice') { this.filterAmountOp = 'gt'; this.filterAmount = null; }
    this.closeFilterMenu();
    this.currentPage.set(1);
    this.loadTrips();
  }

  resetAllFilters() {
    this.filterTripId = '';
    this.filterTripName = '';
    this.filterRoute = '';
    this.selectedCategory = 'All';
    this.selectedStatus = 'All';
    this.filterStartDateOp = 'is';
    this.filterStartDate = '';
    this.filterLastBookingDateOp = 'is';
    this.filterLastBookingDate = '';
    this.filterSeatsOp = 'gt';
    this.filterSeats = null;
    this.filterAmountOp = 'gt';
    this.filterAmount = null;
    this.currentPage.set(1);
    this.loadTrips();
  }

  toggleSort(column: string) {
    if (this.sortBy === column) {
      this.sortDesc = !this.sortDesc;
    } else {
      this.sortBy = column;
      this.sortDesc = false;
    }
    this.currentPage.set(1);
    this.loadTrips();
  }

  getSortArrow(column: string): string {
    if (this.sortBy !== column) return '↕';
    return this.sortDesc ? '↓' : '↑';
  }

  sortLabel(): string {
    if (this.sortBy === 'relevance') return 'Upcoming & Start Date';
    const names: Record<string, string> = {
      tripCode: 'Trip ID',
      name: 'Trip Name',
      category: 'Category',
      startDate: 'Start Date',
      lastBookingDate: 'Last Booking Date',
      status: 'Status',
      totalSeats: 'Seats',
      adultPrice: 'Price'
    };
    return `${names[this.sortBy] || this.sortBy} (${this.sortDesc ? 'Desc' : 'Asc'})`;
  }

  resetSort() {
    this.sortBy = 'relevance';
    this.sortDesc = false;
    this.currentPage.set(1);
    this.loadTrips();
  }

  changePage(page: number) {
    this.currentPage.set(page);
    this.loadTrips();
  }

  viewTrip(id: string) {
    this.router.navigate(['/trips', id]);
  }

  editTrip(id: string) {
    this.router.navigate(['/trips', id, 'edit']);
  }

  cloneTrip(id: string) {
    this.activeMenuId.set(null);
    this.router.navigate(['/trips/create'], { queryParams: { cloneFrom: id } });
  }

  publishTrip(id: string) {
    this.api.publishTrip(id).subscribe({
      next: res => {
        this.toast.success('Trip published! Public link is active.');
        this.loadTrips();
      }
    });
  }

  openPublicPage(slug?: string) {
    if (slug) {
      window.open(`/public/trips/${slug}`, '_blank');
    }
  }

  changeStatus(id: string) {
    const newStatus = prompt('Enter new status (Upcoming, Active, Completed, Draft, Canceled):', 'Active');
    if (newStatus) {
      this.api.updateTripStatus(id, newStatus).subscribe({
        next: () => {
          this.toast.success('Status updated.');
          this.loadTrips();
        }
      });
    }
  }

  deleteTrip(id: string) {
    if (confirm('Are you sure you want to archive this trip?')) {
      this.api.deleteTrip(id).subscribe({
        next: () => {
          this.toast.success('Trip archived.');
          this.loadTrips();
        }
      });
    }
  }

  exportTrips() {
    this.api.exportTripsCsv().subscribe({
      next: (blob: Blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `trips_export_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        this.toast.success('Trips CSV exported.');
      },
      error: (err) => this.toast.error(err?.error?.message || 'Failed to export trips CSV.')
    });
  }

  // Row selection
  toggleSelectAll() {
    if (this.isAllSelected()) {
      this.selectedTripIds.clear();
    } else {
      this.trips().forEach(t => this.selectedTripIds.add(t.id));
    }
  }

  isAllSelected(): boolean {
    return this.trips().length > 0 && this.selectedTripIds.size === this.trips().length;
  }

  toggleSelectRow(id: string) {
    if (this.selectedTripIds.has(id)) {
      this.selectedTripIds.delete(id);
    } else {
      this.selectedTripIds.add(id);
    }
  }

  bulkUpdateStatus(status: string) {
    let count = 0;
    this.selectedTripIds.forEach(id => {
      this.api.updateTripStatus(id, status).subscribe({
        next: () => {
          count++;
          if (count === this.selectedTripIds.size) {
            this.toast.success(`Updated ${count} trips to ${status}.`);
            this.selectedTripIds.clear();
            this.loadTrips();
          }
        }
      });
    });
  }

  bulkArchive() {
    if (confirm(`Archive ${this.selectedTripIds.size} selected trips?`)) {
      let count = 0;
      this.selectedTripIds.forEach(id => {
        this.api.deleteTrip(id).subscribe({
          next: () => {
            count++;
            if (count === this.selectedTripIds.size) {
              this.toast.success(`Archived ${count} trips.`);
              this.selectedTripIds.clear();
              this.loadTrips();
            }
          }
        });
      });
    }
  }

  toggleRowMenu(id: string, event: Event) {
    event.stopPropagation();
    if (this.activeMenuId() === id) {
      this.activeMenuId.set(null);
    } else {
      this.activeMenuId.set(id);
    }
  }
}

