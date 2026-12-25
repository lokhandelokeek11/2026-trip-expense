export type UserRole = "ADMIN" | "MEMBER";
export type SharingType = "ALL_MEMBERS" | "FAMILY_WISE" | "SELECTED_MEMBERS" | "CUSTOM_SPLIT";
export type PaymentMode = "CASH" | "UPI" | "CREDIT_CARD" | "DEBIT_CARD" | "ONLINE_TRANSFER" | "OTHER";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  memberId: string | null;
  familyId: string | null;
  familyName?: string | null;
}

export interface Trip {
  id: string;
  name: string;
  tagline: string;
  startDate: string;
  endDate: string;
  currency: string;
  totalBudgetPaise: number;
  isActive: boolean;
}

export interface Destination {
  id: string;
  tripId: string;
  name: string;
  arrivalDate: string;
  departureDate: string;
  sortOrder: number;
  notes?: string | null;
  hotelName?: string | null;
  hotelAddress?: string | null;
  hotelPhone?: string | null;
  hotelCheckIn?: string | null;
  hotelCheckOut?: string | null;
}

export interface TripDay {
  id: string;
  tripId: string;
  date: string;
  dayNumber: number;
  destinationId: string | null;
  notes?: string | null;
  destination?: { id: string; name: string } | null;
}

export interface Member {
  id: string;
  tripId: string;
  familyId: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  isAdmin: boolean;
  isActive: boolean;
  sortOrder: number;
  avatarColor: string;
  family?: { id: string; name: string; code?: string | null };
}

export interface Family {
  id: string;
  tripId: string;
  name: string;
  code?: string | null;
  description?: string | null;
  sortOrder: number;
  allowMemberExport: boolean;
  members: Member[];
}

export interface Subcategory {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  isActive: boolean;
  sortOrder: number;
}

export interface Category {
  id: string;
  tripId: string;
  name: string;
  slug: string;
  icon: string;
  color: string;
  isSystem: boolean;
  isActive: boolean;
  sortOrder: number;
  subcategories: Subcategory[];
}

export interface Receipt {
  id: string;
  expenseId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageProvider: "SUPABASE" | "LOCAL";
  storagePath: string;
  createdAt: string;
}

export interface ExpenseSplit {
  id: string;
  expenseId: string;
  memberId: string;
  familyId: string;
  allocatedAmountPaise: number;
  member: { id: string; name: string; avatarColor: string };
  family: { id: string; name: string; code?: string | null };
}

export interface Expense {
  id: string;
  clientId?: string | null;
  tripId: string;
  title: string;
  description?: string | null;
  amountPaise: number;
  expenseDate: string;
  expenseTime?: string | null;
  destinationId: string;
  categoryId: string;
  subcategoryId?: string | null;
  sharingType: SharingType;
  paymentMode: PaymentMode;
  vendorName?: string | null;
  notes?: string | null;
  tags: string[];
  selectedFamilyIds: string[];
  paidByUserId: string;
  createdAt: string;
  destination: { id: string; name: string };
  category: { id: string; name: string; slug: string; color: string; icon: string };
  subcategory?: { id: string; name: string } | null;
  paidByUser?: { id: string; name: string };
  splits: ExpenseSplit[];
  receipts: Receipt[];
}

export interface BudgetItem {
  id: string;
  tripId: string;
  categoryId: string | null;
  allocatedAmountPaise: number;
  alertThresholdPct: number;
  notes?: string | null;
  spentPaise: number;
  remainingPaise: number;
  usedPct: number;
  isOverBudget: boolean;
  isNearThreshold: boolean;
  category?: { id: string; name: string; slug: string; color: string; icon: string } | null;
}

export interface OverviewAnalytics {
  trip: {
    id: string;
    name: string;
    tagline: string;
    startDate: string;
    endDate: string;
    memberCount: number;
    totalDays: number;
    destinationsCount: number;
  };
  summary: {
    totalExpenditurePaise: number;
    totalFamilyReconciledPaise: number;
    avgPerPersonPaise: number;
    expenseCount: number;
    avgDailyPaise: number;
    totalBudgetPaise: number;
    remainingBudgetPaise: number;
  };
  familyBreakdown: Array<{
    familyId: string;
    familyName: string;
    code?: string | null;
    memberCount: number;
    totalPaise: number;
    avgPerMemberPaise: number;
  }>;
  categoryBreakdown: Array<{
    categoryId: string;
    name: string;
    slug: string;
    color: string;
    totalPaise: number;
    count: number;
  }>;
  dailyBreakdown: Array<{
    date: string;
    dayNumber: number;
    destinationName: string | null;
    totalPaise: number;
    count: number;
  }>;
  destinationBreakdown: Array<{
    destinationId: string;
    name: string;
    totalPaise: number;
    count: number;
  }>;
  foodBreakdown: Array<{ name: string; totalPaise: number; count: number }>;
  paymentModeBreakdown: Array<{ paymentMode: string; totalPaise: number; count: number }>;
  budgetVsActual: Array<{
    id: string;
    name: string;
    categoryId: string | null;
    allocatedPaise: number;
    actualPaise: number;
    remainingPaise: number;
    usedPct: number;
    isOverBudget: boolean;
  }>;
  insights: {
    mostExpensiveDay: { date: string; dayNumber: number; destinationName: string | null; totalPaise: number } | null;
    mostExpensiveDestination: { name: string; totalPaise: number } | null;
    highestCategory: { name: string; totalPaise: number } | null;
    avgDailyPaise: number;
    avgFoodPerPersonPaise: number;
    avgTransportPerPersonPaise: number;
    totalHotelPaise: number;
    highestIndividual: { memberId: string; name: string; totalPaise: number } | null;
  };
  recentTransactions: Expense[];
}
