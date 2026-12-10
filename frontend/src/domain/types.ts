export type UrgencyZone = "overdue" | "dueSoon" | "watch" | "steady" | "paused";

export type ConfidenceLevel = "low" | "medium" | "high";

export type ConfidenceStrictness = "relaxed" | "balanced" | "strict";

export type ModelBasis =
  | "paused"
  | "one_time"
  | "custom_cycle"
  | "cold_start"
  | "learned";

export interface NutritionProfile {
  nutriScore?: "A" | "B" | "C" | "D" | "E";
  novaGroup?: 1 | 2 | 3 | 4;
  allergens?: string[];
  ingredientsSummary?: string;
  caloriesPerServing?: number;
  proteinG?: number;
  sugarG?: number;
  fiberG?: number;
  sodiumMg?: number;
}

export interface PackSize {
  amount: number;
  unit: string;
  servings?: number;
}

export interface ProductProfile {
  barcode?: string;
  brand?: string;
  packSize?: PackSize;
  nutrition?: NutritionProfile;
}

export interface Purchase {
  id: string;
  date: string;
  quantity: number;
  unit?: string;
  price?: number;
  store?: string;
  isOutlier?: boolean;
  note?: string;
  loggedByMemberId?: string | null;
}

export interface Item {
  id: string;
  name: string;
  category: string;
  aisle?: string;
  unit: string;
  standardPackUnits: number;
  baselineDays: number;
  customCycleDays?: number | null;
  scalesWithHousehold: boolean;
  isOneTime?: boolean;
  completed?: boolean;
  isPaused?: boolean;
  snoozedUntil?: string | null;
  purchases: Purchase[];
  lastPrice?: number;
  preferredStore?: string;
  assignedToMemberId?: string | null;
  notes?: string;
  productProfile?: ProductProfile;
  createdAt?: string;
  updatedAt?: string;
}

export type MemberRole = "adult" | "child";

export const MEMBER_AVATAR_PRESETS = [
  "sage",
  "amber",
  "slate",
  "clay",
  "ledger",
] as const;

export type MemberAvatarPreset = (typeof MEMBER_AVATAR_PRESETS)[number];

export type MemberDefaultView = "today" | "shop" | "catalog" | "planning";

export interface HouseholdMember {
  id: string;
  name: string;
  role: MemberRole;
  avatarUrl?: string;
  avatarPreset?: MemberAvatarPreset;
  dietaryNote?: string;
  preferredStore?: string;
  allergens?: string[];
  statusTag?: string;
  defaultView?: MemberDefaultView;
}

export interface HouseholdConfig {
  name?: string;
  members: HouseholdMember[];
  activeMemberId?: string | null;
  adults: number;
  children: number;
  leadTimeBufferDays: number;
  restrictedAllergens: string[];
  advancedMode: boolean;
  recencyWeight: number;
  seasonalityEnabled: boolean;
  confidenceStrictness: ConfidenceStrictness;
  aisleOrder: string[];
  dietaryPreferences?: string[];
}

export interface PredictionInterval {
  fromDate: string;
  toDate: string;
  rawDays: number;
  normalizedDays: number;
  quantity: number;
  weight: number;
}

export interface PredictionResult {
  itemId: string;
  predictedDate: string;
  basePredictedDate: string;
  windowStart: string;
  windowEnd: string;
  daysRemaining: number;
  cycleDays: number;
  confidence: ConfidenceLevel;
  zone: UrgencyZone;
  status: UrgencyZone;
  modelBasis: ModelBasis;
  intervals: PredictionInterval[];
  validPurchaseCount: number;
  excludedOutlierCount: number;
  householdMultiplier: number;
  isDeferred: boolean;
  deferralDays: number;
}

export interface DepletionInfo {
  percentRemaining: number;
  urgencyPercent: number;
  zone: UrgencyZone;
  phrase: string;
  cycleTotalDays: number;
  daysRemaining: number;
}

export interface HorizonPosition {
  positionPercent: number;
  todayPercent: number;
  watchEndDays: number;
}

export interface PredictionProvider {
  readonly id: string;
  readonly name: string;
  predictItem(
    item: Item,
    config: HouseholdConfig,
    referenceDate?: Date
  ): PredictionResult;
}

export interface TripBatch {
  id: string;
  name: string;
  targetDate: string;
  store?: string;
  itemIds: string[];
  createdAt: string;
  completedAt?: string | null;
}

export interface InCartEntry {
  itemId: string;
  quantity: number;
  unitPrice?: number;
  checked: boolean;
  pulledIn?: boolean;
  addedAt: string;
}

export interface InCartSession {
  activeTripBatchId?: string | null;
  entries: Record<string, InCartEntry>;
  skippedItemIds: string[];
  pulledInItemIds: string[];
  store?: string;
  startedAt?: string | null;
}

export interface HootState {
  version: number;
  revision?: number;
  lastUpdated?: string;
  items: Item[];
  household: HouseholdConfig;
  inCartSession: InCartSession;
  tripBatches: TripBatch[];
}
