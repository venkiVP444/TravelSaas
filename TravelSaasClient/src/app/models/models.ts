export interface User {
  id: string;
  email: string;
  fullName: string;
  role: string;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string;
  primaryColor?: string;
}

export interface LoginResponse {
  token: string;
  user: User;
  tenant: Tenant;
}

export interface PagedResult<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface TripListItem {
  id: string;
  tripCode: string;
  name: string;
  category: string;
  location: string;
  tripPeriod: string;
  days: string;
  lastBookingDate: string;
  tripStatus: string;
  totalSeats: number;
  availableSeats: number;
  bookedSeats: number;
  adultPrice: number;
  childPrice: number;
  isPublished: boolean;
  publicSlug?: string;
  isUnlimitedSeats?: boolean;
  allowTokenPayment?: boolean;
  tokenAmount?: number | null;
  primaryColor?: string;
}

export interface TripDetail {
  id: string;
  tripCode: string;
  name: string;
  description?: string;
  thumbnailUrl?: string;
  category: string;
  origin: string;
  destination: string;
  via?: string;
  startDateTime: string;
  endDateTime: string;
  duration: string;
  totalSeats: number;
  isUnlimitedSeats?: boolean;
  bookedSeats: number;
  availableSeats: number;
  foodInfo: string;
  pickupDrop: string;
  adultPrice: number;
  adultSpends: number;
  adultMargin: number;
  childPrice: number;
  childSpends: number;
  childMargin: number;
  totalIncome: number;
  totalExpenses: number;
  totalProfit: number;
  status: string;
  isPublished: boolean;
  publicSlug?: string;
  publishedAt?: string;
  createdAt: string;
  customFieldsJson: string;
  days: TripItineraryDay[];
  schedules: TripSchedule[];
  travellers: TripTraveller[];
  teamMembers: TripTeamMember[];
  resources: TripResource[];
  assignedTeamMemberIds?: string[];
  assignedResourceIds?: string[];
  lastBookingDate?: string;
  bookingRequests?: BookingRequestItem[];
  expenses?: TripExpenseItem[];
  actualCollected?: number;
  actualExpenses?: number;
  actualProfit?: number;
  routePoints?: TripRoutePoint[];
  allowTokenPayment?: boolean;
  tokenAmount?: number | null;
  primaryColor?: string;
}

export interface TripRoutePoint {
  id: string;
  pointType: 'Pickup' | 'Drop' | 'Via';
  name: string;
  address?: string;
  placeId?: string;
  latitude?: number;
  longitude?: number;
  sortOrder: number;
}

export interface BookingRequestItem {
  id: string;
  tripId: string;
  customerName: string;
  phone: string;
  email?: string;
  adultCount: number;
  childCount: number;
  totalRequestedSeats: number;
  pickupLocation?: string;
  foodPreference: string;
  notes?: string;
  status: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface TripExpenseItem {
  id: string;
  tripId: string;
  category: string;
  title: string;
  amount: number;
  expenseDate: string;
  vendorOrPayee?: string;
  notes?: string;
}

export interface ResourceConflict {
  hasConflict: boolean;
  conflictingTripCode?: string;
  conflictingTripName?: string;
  startDate?: string;
  endDate?: string;
  message?: string;
}

export interface TripItineraryDay {
  id?: string;
  dayNumber: number;
  title: string;
  dayDate: string;
  schedules: TripSchedule[];
}

export interface TripSchedule {
  id?: string;
  dayId?: string;
  dayNumber: number;
  dayDate: string;
  timeString: string;
  activity: string;
  description?: string;
  origin?: string;
  destination?: string;
  activityType?: string;
  status?: string;
  assignedPersonResource?: string;
  notes?: string;
  location?: string;
  sortOrder?: number;
}

export interface TripTraveller {
  id?: string;
  bookingRequestId?: string;
  travellerName: string;
  age?: number;
  gender?: string;
  ageGender: string;
  contact: string;
  type: string;
  pickupLocation?: string;
  dropLocation?: string;
  paymentStatus: string;
  paidAmount: number;
  balanceAmount: number;
  foodInfo: string;
  customFieldsJson?: string;
  pricingTier?: string;
  bookingStatus?: string;
  totalAmount?: number;
  notes?: string;
  bookedBy?: string;
  createdAt?: string;
}

export interface AddTravellerPayload {
  travellerName: string;
  age?: number;
  gender?: string;
  contact?: string;
  type?: string;
  pickupLocation?: string;
  dropLocation?: string;
  paymentStatus?: string;
  paidAmount?: number;
  balanceAmount?: number;
  foodInfo?: string;
  customFieldsJson?: string;
}

export interface CreateTripPayload {
  tripCode?: string;
  name: string;
  description?: string;
  thumbnailUrl?: string;
  category: string;
  origin: string;
  destination: string;
  via?: string;
  startDateTime: string;
  endDateTime: string;
  duration: string;
  totalSeats: number;
  isUnlimitedSeats?: boolean;
  foodInfo: string;
  pickupDrop: string;
  adultPrice: number;
  adultSpends: number;
  adultMargin: number;
  childPrice: number;
  childSpends: number;
  childMargin: number;
  status?: string;
  customFieldsJson?: string;
  assignedMemberIds?: string[];
  assignedResourceIds?: string[];
  days?: any[];
  schedules?: any[];
}

export interface TripTeamMember {
  id?: string;
  memberId: string;
  memberCode: string;
  name: string;
  contact: string;
  role: string;
  ageGender: string;
  licenseNo?: string;
  workType: string;
  foodInfo: string;
}

export interface TripResource {
  id?: string;
  resourceId: string;
  resourceCode: string;
  name: string;
  resourceType: string;
  ownership: string;
  notes?: string;
  dayNumber?: number;
  allocationDate?: string;
  timeString?: string;
  partnerName?: string;
  contactNo?: string;
}

export interface ResourceType {
  id: string;
  key: string;
  displayName: string;
  icon: string;
  displayOrder: number;
  isSystem: boolean;
  fields: ResourceField[];
}

export interface ResourceField {
  id?: string;
  fieldKey: string;
  label: string;
  dataType: string;
  isRequired: boolean;
  showInTable: boolean;
  optionsJson?: string;
  displayOrder: number;
}

export interface ResourceItem {
  id: string;
  resourceTypeId: string;
  resourceTypeKey: string;
  resourceTypeName: string;
  resourceType?: string;
  code: string;
  name: string;
  identificationNo?: string;
  ownership: string;
  partnerName?: string;
  contactNo?: string;
  address?: string;
  status: string;
  pictureUrl?: string;
  insurancePeriod?: string;
  currentTripName?: string;
  customValuesJson: string;
  createdAt: string;
}

export interface MemberItem {
  id: string;
  memberCode: string;
  fullName: string;
  email: string;
  mobileNo: string;
  aadhaarNo?: string;
  licenseNo?: string;
  dateOfBirth?: string;
  age: number;
  gender: string;
  bloodGroup: string;
  foodInfo: string;
  role: string;
  workType: string;
  contractPeriod: string;
  workJoinDate: string;
  workEndDate?: string;
  salaryPeriod: string;
  address?: string;
  photoUrl?: string;
  documentUrl?: string;
  status: string;
  customFieldsJson: string;
  tripsAttemptCount: number;
  totalEarnings: number;
  totalBalance: number;
}

export interface PaymentItem {
  id: string;
  tripId?: string;
  tripCode?: string;
  tripName?: string;
  memberId?: string;
  memberName?: string;
  amount: number;
  balance: number;
  paymentMode: string;
  status: string;
  paymentDate: string;
  workingPeriod?: string;
  daysCount?: string;
  receiptNumber?: string;
  notes?: string;
  paymentType?: string;
  travellerId?: string;
  travellerName?: string;
}

export interface DashboardStats {
  totalTrips: number;
  upcomingTrips: number;
  totalRevenue: number;
  totalTravellers: number;
  activeResources: number;
  totalTeamMembers: number;
  recentActivities: RecentActivity[];
  activeTrips?: number;
  pendingBookingRequests?: number;
  outstandingTravellerBalances?: number;
  estimatedRevenue?: number;
  confirmedBookingValue?: number;
  actualCollected?: number;
  actualExpenses?: number;
  actualProfit?: number;
}

export interface RecentActivity {
  id: string;
  userName: string;
  action: string;
  entityType: string;
  description: string;
  timestamp: string;
}

export interface CustomField {
  id: string;
  targetEntity: string;
  fieldKey: string;
  fieldLabel: string;
  fieldType: string;
  isRequired: boolean;
  showInTable: boolean;
  optionsJson?: string;
  defaultValue?: string;
  sortOrder?: number;
  isArchived?: boolean;
  validationRulesJson?: string;
}

export interface PublicTrip {
  tripCode: string;
  name: string;
  description?: string;
  thumbnailUrl?: string;
  category: string;
  origin: string;
  destination: string;
  via?: string;
  startDateTime: string;
  endDateTime: string;
  duration: string;
  totalSeats: number;
  availableSeats: number;
  foodInfo: string;
  pickupDrop: string;
  adultPrice: number;
  childPrice: number;
  companyName: string;
  companyLogo?: string;
  itinerary: PublicItineraryItem[];
  lastBookingDate?: string;
  status?: string;
  isBookingOpen?: boolean;
  bookingCutoffReason?: string;
  isUnlimitedSeats?: boolean;
  routePoints?: PublicRoutePoint[];
  allowTokenPayment?: boolean;
  tokenAmount?: number | null;
  primaryColor?: string;
}

export interface PublicRoutePoint {
  pointType: 'Pickup' | 'Drop' | 'Via';
  name: string;
  address?: string;
  placeId?: string;
  latitude?: number;
  longitude?: number;
  sortOrder: number;
}

export interface PublicItineraryItem {
  dayNumber: number;
  dayDate: string;
  timeString: string;
  activity: string;
  location?: string;
  activityType?: string;
}

export interface PlaceSuggestion {
  placeId: string;
  placeName: string;
  formattedAddress: string;
  latitude?: number | null;
  longitude?: number | null;
}
