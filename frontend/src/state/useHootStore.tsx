import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  addDays,
  clientPredictionProvider,
  parseDate,
  startOfDay,
  toISODate,
} from "../domain/prediction";
import { deriveLatestPurchaseUnitPrice } from "../domain/pricing";
import { barcodesMatch } from "../domain/productLookup";
import {
  commitShopRun,
  createEmptyInCartSession,
  pullIntoTrip,
  skipForTrip,
  toggleStagedItem,
  updateStagedEntry,
  type CommitShopRunResult,
} from "../domain/shoppingRun";
import {
  MEMBER_AVATAR_PRESETS,
  type HootState,
  type HouseholdConfig,
  type HouseholdMember,
  type InCartSession,
  type Item,
  type MemberRole,
  type PredictionResult,
  type ProductProfile,
  type Purchase,
  type TripBatch,
} from "../domain/types";
import {
  countMemberRoles,
  loadState,
  resetState,
  sanitizeMembers,
  saveState,
} from "./storage";
import { mergeStates } from "./mergeState";
import {
  clearSyncPending,
  hasPendingSync,
  loadSyncBase,
  markSyncPending,
  saveSyncBase,
  type SyncBase,
} from "./syncStorage";
import {
  createRemoteHousehold,
  fetchRemoteState,
  getActiveHouseholdId,
  isLocalOnlyMode,
  listRemoteHouseholds,
  pushRemoteState,
  setActiveHouseholdId as persistActiveHouseholdId,
  type HouseholdSummary,
  type SyncStatus,
} from "./syncClient";

export type HootRoute = "today" | "shop" | "catalog" | "planning" | "settings";
export type SettingsTab = "app" | "dietary" | "profiles";

export interface ToastState {
  id: string;
  message: string;
  canUndo: boolean;
}

export interface AddDialogPrefill {
  barcode?: string;
  name?: string;
  targetRoute?: HootRoute;
}

export interface LogPurchaseOptions {
  date?: string;
  quantity?: number;
  unitPrice?: number;
  price?: number;
  store?: string;
  note?: string;
  isOutlier?: boolean;
}

export type UpsertItemInput = Omit<Item, "id" | "purchases"> & {
  id?: string;
  purchases?: Purchase[];
};

export type SaveTripBatchInput = Omit<TripBatch, "id" | "createdAt"> & {
  id?: string;
  createdAt?: string;
};

interface UndoEntry {
  id: string;
  message: string;
  previousState: HootState;
}

export interface HootStoreValue {
  state: HootState;
  items: Item[];
  household: HouseholdConfig;
  inCartSession: InCartSession;
  tripBatches: TripBatch[];
  predictionsById: Record<string, PredictionResult>;
  referenceDate: Date;
  activeRoute: HootRoute;
  setActiveRoute: (route: HootRoute) => void;
  settingsTab: SettingsTab;
  setSettingsTab: (tab: SettingsTab) => void;
  selectedItemId: string | null;
  setSelectedItemId: (id: string | null) => void;
  isAddDialogOpen: boolean;
  addDialogPrefill: AddDialogPrefill | null;
  openAddDialog: (prefill?: AddDialogPrefill | null) => void;
  closeAddDialog: () => void;
  toast: ToastState | null;
  dismissToast: () => void;
  undoRevision: number;
  undoLast: () => boolean;
  logPurchase: (itemId: string, options?: LogPurchaseOptions) => void;
  snoozeItem: (itemId: string, daysOrUntil?: number | string) => void;
  toggleCart: (itemId: string) => void;
  skipItemForTrip: (itemId: string) => void;
  pullItemIntoTrip: (itemId: string) => void;
  updateCartEntry: (itemId: string, patch: { quantity?: number; price?: number }) => void;
  commitTrip: (options?: { store?: string; date?: string }) => CommitShopRunResult;
  discardTrip: () => void;
  saveTripBatch: (batch: SaveTripBatchInput) => TripBatch;
  deleteTripBatch: (batchId: string) => void;
  setActiveBatch: (batchId: string | null) => void;
  updateSettings: (patch: Partial<HouseholdConfig>) => void;
  addMember: (name: string, role: MemberRole) => HouseholdMember | null;
  setActiveMember: (memberId: string | null) => void;
  updateMember: (
    memberId: string,
    patch: Partial<
      Pick<
        HouseholdMember,
        | "name"
        | "role"
        | "avatarUrl"
        | "avatarPreset"
        | "dietaryNote"
        | "preferredStore"
        | "allergens"
        | "statusTag"
        | "defaultView"
      >
    >
  ) => void;
  removeMember: (memberId: string) => void;
  upsertItem: (input: UpsertItemInput) => Item;
  patchItem: (itemId: string, patch: Partial<Item>) => void;
  refreshProductProfile: (barcode: string, profile: ProductProfile) => void;
  deleteItem: (itemId: string) => void;
  toggleOutlierPurchase: (itemId: string, purchaseId: string) => void;
  updatePurchase: (itemId: string, purchaseId: string, patch: Partial<Purchase>) => void;
  resetDemo: () => void;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  syncNow: () => Promise<void>;
  resolveSyncConflict: (choice: "local" | "server") => Promise<void>;
  activeHouseholdId: string;
  households: HouseholdSummary[];
  switchHousehold: (householdId: string) => Promise<void>;
  createHousehold: (name: string) => Promise<HouseholdSummary | null>;
}

export interface HootProviderProps {
  children: ReactNode;
  referenceDate?: Date;
  initialState?: HootState;
  initialRoute?: HootRoute;
}

const HootStoreContext = createContext<HootStoreValue | null>(null);

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function tryParseDateOrFallback(input: string, fallback: Date): Date {
  try {
    return parseDate(input);
  } catch {
    return fallback;
  }
}

export function HootProvider({
  children,
  referenceDate,
  initialState,
  initialRoute = "today",
}: HootProviderProps) {
  const refDate = useMemo(
    () => startOfDay(referenceDate ?? new Date()),
    [referenceDate]
  );

  const [state, setState] = useState<HootState>(
    () => initialState ?? loadState(refDate)
  );
  const stateRef = useRef<HootState>(state);
  stateRef.current = state;

  const [activeRoute, setActiveRoute] = useState<HootRoute>(initialRoute);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("app");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [addDialogPrefill, setAddDialogPrefill] = useState<AddDialogPrefill | null>(null);

  const undoStackRef = useRef<UndoEntry[]>([]);
  const [undoRevision, setUndoRevision] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [activeHouseholdId, setActiveHouseholdIdState] = useState<string>(
    () => getActiveHouseholdId()
  );
  const activeHouseholdIdRef = useRef<string>(activeHouseholdId);
  activeHouseholdIdRef.current = activeHouseholdId;
  const [households, setHouseholds] = useState<HouseholdSummary[]>([]);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncBaseRef = useRef<SyncBase | null>(null);
  // A normal open reads PostgreSQL through the API. Only an explicit offline
  // flag (used by the browser test suite) keeps the app on localStorage.
  const isRemoteSyncEnabled =
    initialState === undefined && !isLocalOnlyMode();

  // The conflict status only shows in Settings, so announce a newly started
  // conflict wherever the user is. A later sync attempt can announce again.
  const previousSyncStatusRef = useRef<SyncStatus>("idle");
  useEffect(() => {
    if (
      syncStatus === "conflict" &&
      previousSyncStatusRef.current !== "conflict"
    ) {
      setToast({
        id: makeId("toast"),
        message:
          "Sync conflict. Open Settings and choose a copy to keep.",
        canUndo: false,
      });
    }
    previousSyncStatusRef.current = syncStatus;
  }, [syncStatus]);

  const applyServerCopy = useCallback(
    (remote: HootState, householdId: string) => {
      const next: HootState = {
        ...remote,
        inCartSession: stateRef.current.inCartSession,
      };
      stateRef.current = next;
      setState(next);
      saveState(next);
      saveSyncBase(householdId, next);
      syncBaseRef.current = loadSyncBase(householdId);
      clearSyncPending(householdId);
      setSyncStatus("synced");
      setLastSyncedAt(new Date().toISOString());
    },
    []
  );

  const pushStateWithGuard = useCallback(async (nextState: HootState) => {
    const householdId = activeHouseholdIdRef.current;
    setSyncStatus("syncing");

    let result = await pushRemoteState(householdId, nextState);
    let mergedAfterConflict = false;

    if (result.status === "conflict") {
      const merged = mergeStates(
        syncBaseRef.current?.state ?? null,
        nextState,
        result.state
      );

      if (merged.conflicts.length === 0) {
        mergedAfterConflict = true;
        result = await pushRemoteState(householdId, merged.state);
      } else {
        markSyncPending(householdId);
        setSyncStatus("conflict");
        return;
      }
    }

    if (result.status === "ok") {
      if (mergedAfterConflict) {
        // The server now holds the merged copy, including changes this device
        // did not see. Adopt it so the next edit cannot delete them.
        applyServerCopy(result.state, householdId);
        const list = await listRemoteHouseholds();
        if (list) setHouseholds(list);
        return;
      }

      // Keep edits made while the request was in flight; only the revision and
      // the confirmed base come from the server copy.
      const next = { ...stateRef.current, revision: result.state.revision };
      stateRef.current = next;
      setState(next);
      saveState(next);
      saveSyncBase(householdId, result.state);
      syncBaseRef.current = loadSyncBase(householdId);
      clearSyncPending(householdId);
      setSyncStatus("synced");
      setLastSyncedAt(new Date().toISOString());
      const list = await listRemoteHouseholds();
      if (list) setHouseholds(list);
      return;
    }

          markSyncPending(householdId);
      setSyncStatus(result.status === "conflict" ? "conflict" : "offline");
  }, [applyServerCopy]);

  const scheduleRemotePush = useCallback(
    (nextState: HootState) => {
      if (!isRemoteSyncEnabled) return;
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(() => {
        void pushStateWithGuard(nextState);
      }, 350);
    },
    [isRemoteSyncEnabled, pushStateWithGuard]
  );

  useEffect(() => {
    if (!isRemoteSyncEnabled) return;
    let cancelled = false;

    const loadFromServer = async () => {
      setSyncStatus("syncing");
      const currentId = activeHouseholdIdRef.current;
      const base = loadSyncBase(currentId);
      syncBaseRef.current = base;
      const pending = hasPendingSync(currentId);
      const remote = await fetchRemoteState(
        currentId,
        stateRef.current.household
      );
      if (cancelled) return;

      if (remote.status === "ok") {
        if (pending && base) {
          // Local edits never reached the server. Merge them into the newer
          // server copy instead of replacing the local copy.
          const merged = mergeStates(base.state, stateRef.current, remote.state);
          if (merged.conflicts.length === 0) {
            const pushed = await pushRemoteState(currentId, merged.state);
            if (cancelled) return;
            if (pushed.status === "ok") {
              applyServerCopy(pushed.state, currentId);
            } else {
              markSyncPending(currentId);
              setSyncStatus(pushed.status === "conflict" ? "conflict" : "offline");
            }
          } else {
            markSyncPending(currentId);
            setSyncStatus("conflict");
          }
        } else if (pending) {
          // No base to merge against, so keep the local copy and ask the user.
          markSyncPending(currentId);
          setSyncStatus("conflict");
        } else {
          applyServerCopy(remote.state, currentId);
        }
      } else if (remote.status === "not_found") {
        const pushed = await pushRemoteState(currentId, stateRef.current);
        if (cancelled) return;
        if (pushed.status === "ok") {
          applyServerCopy(pushed.state, currentId);
        } else {
          markSyncPending(currentId);
          setSyncStatus(pushed.status === "conflict" ? "conflict" : "offline");
        }
      } else {
        setSyncStatus("offline");
      }

      const list = await listRemoteHouseholds();
      if (!cancelled && list) {
        setHouseholds(list);
      }
    };

    void loadFromServer();

    return () => {
      cancelled = true;
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    };
  }, [applyServerCopy, isRemoteSyncEnabled]);

  useEffect(() => {
    saveState(state);
  }, [state]);

  const commitState = useCallback(
    (nextState: HootState, toastMessage?: string, undoable = false) => {
      if (toastMessage && undoable) {
        const entry: UndoEntry = {
          id: makeId("undo"),
          message: toastMessage,
          previousState: stateRef.current,
        };
        undoStackRef.current = [...undoStackRef.current.slice(-14), entry];
        setToast({ id: entry.id, message: toastMessage, canUndo: true });
      } else if (toastMessage) {
        setToast({ id: makeId("toast"), message: toastMessage, canUndo: false });
      }

      stateRef.current = nextState;
      setState(nextState);
      saveState(nextState);
      scheduleRemotePush(nextState);
    },
    [scheduleRemotePush]
  );

  const dismissToast = useCallback(() => {
    setToast(null);
  }, []);

  const undoLast = useCallback((): boolean => {
    const stack = undoStackRef.current;
    if (stack.length === 0) {
      setToast(null);
      return false;
    }
    const last = stack[stack.length - 1];
    undoStackRef.current = stack.slice(0, -1);
    stateRef.current = last.previousState;
    setState(last.previousState);
    saveState(last.previousState);
    scheduleRemotePush(last.previousState);
    setUndoRevision((prev) => prev + 1);
    setToast(null);
    return true;
  }, [scheduleRemotePush]);

  const openAddDialog = useCallback((prefill: AddDialogPrefill | null = null) => {
    setAddDialogPrefill(prefill);
    setIsAddDialogOpen(true);
  }, []);

  const closeAddDialog = useCallback(() => {
    setIsAddDialogOpen(false);
    setAddDialogPrefill(null);
  }, []);

  const logPurchase = useCallback(
    (itemId: string, options: LogPurchaseOptions = {}) => {
      const current = stateRef.current;
      const target = current.items.find((item) => item.id === itemId);
      if (!target) return;

      const dateIso = options.date
        ? toISODate(tryParseDateOrFallback(options.date, refDate))
        : toISODate(refDate);

      const fallbackQty = target.standardPackUnits > 0 ? target.standardPackUnits : 1;
      const quantity =
        options.quantity !== undefined &&
        Number.isFinite(options.quantity) &&
        options.quantity > 0
          ? roundCurrency(options.quantity)
          : fallbackQty;

      const explicitPrice =
        options.price !== undefined && Number.isFinite(options.price) && options.price >= 0
          ? roundCurrency(options.price)
          : undefined;
      const explicitUnitPrice =
        options.unitPrice !== undefined &&
        Number.isFinite(options.unitPrice) &&
        options.unitPrice >= 0
          ? roundCurrency(options.unitPrice)
          : undefined;

      const resolvedPrice =
        explicitPrice !== undefined
          ? explicitPrice
          : explicitUnitPrice !== undefined
            ? roundCurrency(explicitUnitPrice * quantity)
            : target.lastPrice !== undefined
              ? roundCurrency(target.lastPrice * quantity)
              : undefined;

      const nextLastPrice =
        explicitUnitPrice !== undefined && explicitUnitPrice > 0
          ? explicitUnitPrice
          : explicitPrice !== undefined && explicitPrice > 0
            ? roundCurrency(explicitPrice / quantity)
            : target.lastPrice;

      const store = options.store ?? target.preferredStore;

      const newPurchase: Purchase = {
        id: makeId("pur"),
        date: dateIso,
        quantity,
        unit: target.unit,
        ...(resolvedPrice !== undefined ? { price: resolvedPrice } : {}),
        ...(store ? { store } : {}),
        ...(options.isOutlier ? { isOutlier: true } : {}),
        ...(options.note ? { note: options.note } : {}),
        ...(current.household.activeMemberId
          ? { loggedByMemberId: current.household.activeMemberId }
          : {}),
      };

      const nextItems = current.items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              purchases: [...item.purchases, newPurchase],
              lastPrice: nextLastPrice,
              snoozedUntil: null,
              updatedAt: dateIso,
              ...(item.isOneTime ? { completed: true } : {}),
            }
          : item
      );

      const nextEntries = { ...current.inCartSession.entries };
      delete nextEntries[itemId];

      const nextSession: InCartSession = {
        ...current.inCartSession,
        entries: nextEntries,
        skippedItemIds: current.inCartSession.skippedItemIds.filter((id) => id !== itemId),
        pulledInItemIds: current.inCartSession.pulledInItemIds.filter((id) => id !== itemId),
      };

      commitState(
        {
          ...current,
          items: nextItems,
          inCartSession: nextSession,
        },
        `Logged ${target.name}`,
        true
      );
    },
    [commitState, refDate]
  );

  const snoozeItem = useCallback(
    (itemId: string, daysOrUntil: number | string = 3) => {
      const current = stateRef.current;
      const target = current.items.find((item) => item.id === itemId);
      if (!target) return;

      let untilIso: string;
      if (typeof daysOrUntil === "string") {
        untilIso = toISODate(tryParseDateOrFallback(daysOrUntil, refDate));
      } else {
        const days = Math.max(1, Math.round(daysOrUntil));
        const pred = clientPredictionProvider.predictItem(
          target,
          current.household,
          refDate
        );
        const baseDate = tryParseDateOrFallback(pred.basePredictedDate, refDate);
        const anchor = baseDate.getTime() > refDate.getTime() ? baseDate : refDate;
        untilIso = toISODate(addDays(anchor, days));
      }

      const nextItems = current.items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              snoozedUntil: untilIso,
              updatedAt: toISODate(refDate),
            }
          : item
      );

      commitState(
        { ...current, items: nextItems },
        `Snoozed ${target.name} until ${untilIso}`,
        true
      );
    },
    [commitState, refDate]
  );

  const toggleCart = useCallback(
    (itemId: string) => {
      const current = stateRef.current;
      const target = current.items.find((item) => item.id === itemId);
      if (!target) return;

      const nextSession = toggleStagedItem(current.inCartSession, itemId, {
        quantity: target.standardPackUnits > 0 ? target.standardPackUnits : 1,
        price: target.lastPrice ?? 0,
      });

      commitState({ ...current, inCartSession: nextSession });
    },
    [commitState]
  );

  const skipItemForTrip = useCallback(
    (itemId: string) => {
      const current = stateRef.current;
      const target = current.items.find((item) => item.id === itemId);
      const wasSkipped = current.inCartSession.skippedItemIds.includes(itemId);
      const nextSession = skipForTrip(current.inCartSession, itemId);

      commitState(
        { ...current, inCartSession: nextSession },
        target && !wasSkipped ? `Skipped ${target.name} for this trip` : undefined,
        !wasSkipped
      );
    },
    [commitState]
  );

  const pullItemIntoTrip = useCallback(
    (itemId: string) => {
      const current = stateRef.current;
      const nextSession = pullIntoTrip(current.inCartSession, itemId);
      commitState({ ...current, inCartSession: nextSession });
    },
    [commitState]
  );

  const updateCartEntry = useCallback(
    (itemId: string, patch: { quantity?: number; price?: number }) => {
      const current = stateRef.current;
      const nextSession = updateStagedEntry(current.inCartSession, itemId, patch);
      commitState({ ...current, inCartSession: nextSession });
    },
    [commitState]
  );

  const commitTrip = useCallback(
    (options: { store?: string; date?: string } = {}): CommitShopRunResult => {
      const current = stateRef.current;
      const commitDate = options.date
        ? tryParseDateOrFallback(options.date, refDate)
        : refDate;
      const commitIso = toISODate(startOfDay(commitDate));
      const sessionForCommit: InCartSession = options.store
        ? { ...current.inCartSession, store: options.store }
        : current.inCartSession;

      const result = commitShopRun(current.items, sessionForCommit, commitDate);
      if (result.committedCount === 0) {
        return result;
      }

      const activeBatchId = current.inCartSession.activeTripBatchId;
      const nextBatches = activeBatchId
        ? current.tripBatches.map((batch) =>
            batch.id === activeBatchId ? { ...batch, completedAt: commitIso } : batch
          )
        : current.tripBatches;

      commitState(
        {
          ...current,
          items: result.updatedItems,
          inCartSession: createEmptyInCartSession(),
          tripBatches: nextBatches,
        },
        `Logged ${result.committedCount} trip item${result.committedCount === 1 ? "" : "s"}`,
        true
      );

      return result;
    },
    [commitState, refDate]
  );

  const discardTrip = useCallback(() => {
    const current = stateRef.current;
    commitState(
      {
        ...current,
        inCartSession: createEmptyInCartSession(),
      },
      "Cleared current shopping run",
      true
    );
  }, [commitState]);

  const saveTripBatch = useCallback(
    (batchInput: SaveTripBatchInput): TripBatch => {
      const current = stateRef.current;
      const nowIso = toISODate(refDate);
      const existing = batchInput.id
        ? current.tripBatches.find((batch) => batch.id === batchInput.id)
        : undefined;

      const saved: TripBatch = {
        id: existing?.id ?? batchInput.id ?? makeId("batch"),
        name: batchInput.name,
        targetDate: batchInput.targetDate,
        store: batchInput.store,
        itemIds: [...batchInput.itemIds],
        createdAt: existing?.createdAt ?? batchInput.createdAt ?? nowIso,
        completedAt: batchInput.completedAt ?? existing?.completedAt ?? null,
      };

      const nextBatches = existing
        ? current.tripBatches.map((batch) => (batch.id === saved.id ? saved : batch))
        : [...current.tripBatches, saved];

      commitState({ ...current, tripBatches: nextBatches });
      return saved;
    },
    [commitState, refDate]
  );

  const deleteTripBatch = useCallback(
    (batchId: string) => {
      const current = stateRef.current;
      const nextBatches = current.tripBatches.filter((batch) => batch.id !== batchId);
      const nextSession =
        current.inCartSession.activeTripBatchId === batchId
          ? { ...current.inCartSession, activeTripBatchId: null }
          : current.inCartSession;

      commitState({
        ...current,
        tripBatches: nextBatches,
        inCartSession: nextSession,
      });
    },
    [commitState]
  );

  const setActiveBatch = useCallback(
    (batchId: string | null) => {
      const current = stateRef.current;
      commitState({
        ...current,
        inCartSession: {
          ...current.inCartSession,
          activeTripBatchId: batchId,
        },
      });
    },
    [commitState]
  );

  const buildMemberUpdatedState = useCallback(
    (
      current: HootState,
      candidateMembers: HouseholdMember[],
      restHouseholdPatch?: Partial<HouseholdConfig>
    ): HootState => {
      const sanitized = sanitizeMembers(candidateMembers) ?? [];
      const counts = countMemberRoles(sanitized);
      const validIds = new Set(sanitized.map((member) => member.id));
      const candidateActive =
        restHouseholdPatch?.activeMemberId !== undefined
          ? restHouseholdPatch.activeMemberId
          : current.household.activeMemberId;
      const nextActiveMemberId =
        candidateActive && validIds.has(candidateActive)
          ? candidateActive
          : sanitized[0]?.id ?? null;
      const nowIso = toISODate(refDate);
      let itemsChanged = false;
      const nextItems = current.items.map((item) => {
        if (item.assignedToMemberId && !validIds.has(item.assignedToMemberId)) {
          itemsChanged = true;
          return {
            ...item,
            assignedToMemberId: null,
            updatedAt: nowIso,
          };
        }
        return item;
      });
      return {
        ...current,
        items: itemsChanged ? nextItems : current.items,
        household: {
          ...current.household,
          ...restHouseholdPatch,
          members: sanitized,
          activeMemberId: nextActiveMemberId,
          adults: counts.adults,
          children: counts.children,
        },
      };
    },
    [refDate]
  );

  const updateSettings = useCallback(
    (patch: Partial<HouseholdConfig>) => {
      const current = stateRef.current;
      if (patch.members !== undefined) {
        commitState(buildMemberUpdatedState(current, patch.members, patch));
        return;
      }
      commitState({
        ...current,
        household: {
          ...current.household,
          ...patch,
        },
      });
    },
    [buildMemberUpdatedState, commitState]
  );

  const addMember = useCallback(
    (name: string, role: MemberRole): HouseholdMember | null => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const current = stateRef.current;
      const defaultPreset =
        MEMBER_AVATAR_PRESETS[
          current.household.members.length % MEMBER_AVATAR_PRESETS.length
        ];
      const created: HouseholdMember = {
        id: makeId("member"),
        name: trimmed,
        role: role === "child" ? "child" : "adult",
        avatarPreset: defaultPreset,
      };
      commitState(
        buildMemberUpdatedState(current, [...current.household.members, created])
      );
      return created;
    },
    [buildMemberUpdatedState, commitState]
  );

  const updateMember = useCallback(
    (
      memberId: string,
      patch: Partial<
        Pick<
          HouseholdMember,
          | "name"
          | "role"
          | "avatarUrl"
          | "avatarPreset"
          | "dietaryNote"
          | "preferredStore"
          | "allergens"
          | "statusTag"
          | "defaultView"
        >
      >
    ) => {
      const current = stateRef.current;
      const nextMembers = current.household.members.map((member) => {
        if (member.id !== memberId) return member;
        const nextName =
          patch.name !== undefined ? patch.name.trim() || member.name : member.name;
        const nextRole = patch.role ?? member.role;
        const nextAvatarUrl =
          "avatarUrl" in patch ? patch.avatarUrl || undefined : member.avatarUrl;
        const nextAvatarPreset =
          "avatarPreset" in patch ? patch.avatarPreset : member.avatarPreset;
        const nextDietaryNote =
          "dietaryNote" in patch
            ? patch.dietaryNote?.trim() || undefined
            : member.dietaryNote;
        const nextPreferredStore =
          "preferredStore" in patch
            ? patch.preferredStore?.trim() || undefined
            : member.preferredStore;
        const nextAllergens =
          "allergens" in patch
            ? patch.allergens && patch.allergens.length > 0
              ? patch.allergens
              : undefined
            : member.allergens;
        const nextStatusTag =
          "statusTag" in patch
            ? patch.statusTag?.trim() || undefined
            : member.statusTag;
        const nextDefaultView =
          "defaultView" in patch ? patch.defaultView || undefined : member.defaultView;
        return {
          ...member,
          name: nextName,
          role: nextRole,
          avatarUrl: nextAvatarUrl,
          avatarPreset: nextAvatarPreset,
          dietaryNote: nextDietaryNote,
          preferredStore: nextPreferredStore,
          allergens: nextAllergens,
          statusTag: nextStatusTag,
          defaultView: nextDefaultView,
        };
      });
      commitState(buildMemberUpdatedState(current, nextMembers));
    },
    [buildMemberUpdatedState, commitState]
  );

  const setActiveMember = useCallback(
    (memberId: string | null) => {
      const current = stateRef.current;
      const resolved =
        memberId &&
        current.household.members.some((member) => member.id === memberId)
          ? memberId
          : current.household.members[0]?.id ?? null;
      commitState({
        ...current,
        household: {
          ...current.household,
          activeMemberId: resolved,
        },
      });
    },
    [commitState]
  );

  const removeMember = useCallback(
    (memberId: string) => {
      const current = stateRef.current;
      const target = current.household.members.find((m) => m.id === memberId);
      if (!target) return;
      const nextMembers = current.household.members.filter(
        (member) => member.id !== memberId
      );
      commitState(
        buildMemberUpdatedState(current, nextMembers),
        `Removed ${target.name}`,
        true
      );
    },
    [buildMemberUpdatedState, commitState]
  );

  const upsertItem = useCallback(
    (input: UpsertItemInput): Item => {
      const current = stateRef.current;
      const nowIso = toISODate(refDate);
      const existing = input.id
        ? current.items.find((item) => item.id === input.id)
        : undefined;

      const saved: Item = {
        ...existing,
        ...input,
        id: existing?.id ?? input.id ?? makeId("item"),
        purchases: input.purchases ?? existing?.purchases ?? [],
        createdAt: existing?.createdAt ?? input.createdAt ?? nowIso,
        updatedAt: nowIso,
      };

      const nextItems = existing
        ? current.items.map((item) => (item.id === saved.id ? saved : item))
        : [saved, ...current.items];

      commitState({ ...current, items: nextItems });
      return saved;
    },
    [commitState, refDate]
  );

  const patchItem = useCallback(
    (itemId: string, patch: Partial<Item>) => {
      const current = stateRef.current;
      const nowIso = toISODate(refDate);
      let changed = false;
      const nextItems = current.items.map((item) => {
        if (item.id !== itemId) return item;
        changed = true;
        return {
          ...item,
          ...patch,
          id: item.id,
          updatedAt: nowIso,
        };
      });
      if (changed) {
        commitState({ ...current, items: nextItems });
      }
    },
    [commitState, refDate]
  );

  // A catalog edit must reach every item that copied that barcode, not just the selected one.
  const refreshProductProfile = useCallback(
    (barcode: string, profile: ProductProfile) => {
      const current = stateRef.current;
      const nowIso = toISODate(refDate);
      let changed = false;
      const nextItems = current.items.map((item) => {
        if (!barcodesMatch(item.productProfile?.barcode, barcode)) return item;
        changed = true;
        return {
          ...item,
          productProfile: item.productProfile?.barcode
            ? { ...profile, barcode: item.productProfile.barcode }
            : profile,
          updatedAt: nowIso,
        };
      });
      if (changed) {
        commitState({ ...current, items: nextItems });
      }
    },
    [commitState, refDate]
  );

  const deleteItem = useCallback(
    (itemId: string) => {
      const current = stateRef.current;
      const target = current.items.find((item) => item.id === itemId);
      if (!target) return;

      const nextEntries = { ...current.inCartSession.entries };
      delete nextEntries[itemId];

      const nextState: HootState = {
        ...current,
        items: current.items.filter((item) => item.id !== itemId),
        inCartSession: {
          ...current.inCartSession,
          entries: nextEntries,
          skippedItemIds: current.inCartSession.skippedItemIds.filter((id) => id !== itemId),
          pulledInItemIds: current.inCartSession.pulledInItemIds.filter((id) => id !== itemId),
        },
        tripBatches: current.tripBatches.map((batch) => ({
          ...batch,
          itemIds: batch.itemIds.filter((id) => id !== itemId),
        })),
      };

      if (selectedItemId === itemId) {
        setSelectedItemId(null);
      }

      commitState(nextState, `Deleted ${target.name}`, true);
    },
    [commitState, selectedItemId]
  );

  const syncItemLastPrice = (prevItem: Item, nextPurchases: Purchase[]): number | undefined => {
    const nextDerived = deriveLatestPurchaseUnitPrice(nextPurchases);
    if (nextDerived !== undefined) {
      return nextDerived;
    }
    const prevDerived = deriveLatestPurchaseUnitPrice(prevItem.purchases);
    if (prevDerived !== undefined && prevItem.lastPrice === prevDerived) {
      return undefined;
    }
    return prevItem.lastPrice;
  };

  const toggleOutlierPurchase = useCallback(
    (itemId: string, purchaseId: string) => {
      const current = stateRef.current;
      const nextItems = current.items.map((item) => {
        if (item.id !== itemId) return item;
        const nextPurchases = item.purchases.map((purchase) =>
          purchase.id === purchaseId
            ? { ...purchase, isOutlier: !purchase.isOutlier }
            : purchase
        );
        return {
          ...item,
          purchases: nextPurchases,
          lastPrice: syncItemLastPrice(item, nextPurchases),
          updatedAt: toISODate(refDate),
        };
      });

      commitState({ ...current, items: nextItems });
    },
    [commitState, refDate]
  );

  const updatePurchase = useCallback(
    (itemId: string, purchaseId: string, patch: Partial<Purchase>) => {
      const current = stateRef.current;
      const nextItems = current.items.map((item) => {
        if (item.id !== itemId) return item;
        const nextPurchases = item.purchases.map((purchase) =>
          purchase.id === purchaseId ? { ...purchase, ...patch } : purchase
        );
        const touchesPrice =
          patch.price !== undefined ||
          patch.quantity !== undefined ||
          patch.isOutlier !== undefined;
        return {
          ...item,
          purchases: nextPurchases,
          lastPrice: touchesPrice
            ? syncItemLastPrice(item, nextPurchases)
            : item.lastPrice,
          updatedAt: toISODate(refDate),
        };
      });

      commitState({ ...current, items: nextItems });
    },
    [commitState, refDate]
  );

  const resetDemo = useCallback(() => {
    const fresh = resetState(refDate);
    undoStackRef.current = [];
    setSelectedItemId(null);
    stateRef.current = fresh;
    setState(fresh);
    scheduleRemotePush(fresh);
    setToast({ id: makeId("toast"), message: "Demo dataset restored", canUndo: false });
  }, [refDate, scheduleRemotePush]);

  const switchHousehold = useCallback(
    async (householdId: string) => {
      const trimmed = householdId.trim();
      if (!trimmed) return;
      persistActiveHouseholdId(trimmed);
      activeHouseholdIdRef.current = trimmed;
      setActiveHouseholdIdState(trimmed);
      undoStackRef.current = [];
      setSelectedItemId(null);

      if (!isRemoteSyncEnabled) return;

      // The local state belongs to the previous household, so it is not
      // pending work for the target.
      syncBaseRef.current = null;
      clearSyncPending(trimmed);
      setSyncStatus("syncing");

      const remote = await fetchRemoteState(trimmed, stateRef.current.household);
      if (remote.status === "ok") {
        applyServerCopy(remote.state, trimmed);
        setToast({ id: makeId("toast"), message: "Switched household", canUndo: false });
      } else if (remote.status === "not_found") {
        const fresh = resetState(refDate);
        stateRef.current = fresh;
        setState(fresh);
        saveState(fresh);
        const pushed = await pushRemoteState(trimmed, fresh);
        if (pushed.status === "ok") {
          applyServerCopy(pushed.state, trimmed);
        } else {
          setSyncStatus(pushed.status === "conflict" ? "conflict" : "offline");
        }
        setToast({ id: makeId("toast"), message: "Switched household", canUndo: false });
      } else {
        setSyncStatus("offline");
      }
      const list = await listRemoteHouseholds();
      if (list) setHouseholds(list);
    },
    [applyServerCopy, isRemoteSyncEnabled, refDate]
  );

  const createHousehold = useCallback(
    async (name: string): Promise<HouseholdSummary | null> => {
      const trimmed = name.trim();
      if (!trimmed || !isRemoteSyncEnabled) return null;
      const created = await createRemoteHousehold(trimmed);
      if (!created) return null;
      await switchHousehold(created.id);
      return created;
    },
    [isRemoteSyncEnabled, switchHousehold]
  );

  const predictionsById = useMemo(() => {
    const map: Record<string, PredictionResult> = {};
    for (const item of state.items) {
      map[item.id] = clientPredictionProvider.predictItem(
        item,
        state.household,
        refDate
      );
    }
    return map;
  }, [state.items, state.household, refDate]);

  const syncNow = useCallback(async () => {
    if (!isRemoteSyncEnabled) return;
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    await pushStateWithGuard(stateRef.current);
  }, [isRemoteSyncEnabled, pushStateWithGuard]);

  const resolveSyncConflict = useCallback(
    async (choice: "local" | "server") => {
      if (!isRemoteSyncEnabled) return;
      const householdId = activeHouseholdIdRef.current;
      const remote = await fetchRemoteState(
        householdId,
        stateRef.current.household
      );

      if (remote.status !== "ok") {
        setSyncStatus("offline");
        return;
      }

      if (choice === "server") {
        applyServerCopy(remote.state, householdId);
        return;
      }

      // Keep this device: write on top of the current server revision.
      const forced = { ...stateRef.current, revision: remote.state.revision };
      const pushed = await pushRemoteState(householdId, forced);
      if (pushed.status === "ok") {
        const next = { ...stateRef.current, revision: pushed.state.revision };
        stateRef.current = next;
        setState(next);
        saveState(next);
        saveSyncBase(householdId, pushed.state);
        syncBaseRef.current = loadSyncBase(householdId);
        clearSyncPending(householdId);
        setSyncStatus("synced");
        setLastSyncedAt(new Date().toISOString());
      } else {
        setSyncStatus(pushed.status === "conflict" ? "conflict" : "offline");
      }
    },
    [applyServerCopy, isRemoteSyncEnabled]
  );

  const value = useMemo<HootStoreValue>(
    () => ({
      state,
      items: state.items,
      household: state.household,
      inCartSession: state.inCartSession,
      tripBatches: state.tripBatches,
      predictionsById,
      referenceDate: refDate,
      activeRoute,
      setActiveRoute,
      settingsTab,
      setSettingsTab,
      selectedItemId,
      setSelectedItemId,
      isAddDialogOpen,
      addDialogPrefill,
      openAddDialog,
      closeAddDialog,
      toast,
      dismissToast,
      undoRevision,
      undoLast,
      logPurchase,
      snoozeItem,
      toggleCart,
      skipItemForTrip,
      pullItemIntoTrip,
      updateCartEntry,
      commitTrip,
      discardTrip,
      saveTripBatch,
      deleteTripBatch,
      setActiveBatch,
      updateSettings,
      addMember,
      setActiveMember,
      updateMember,
      removeMember,
      upsertItem,
      patchItem,
      refreshProductProfile,
      deleteItem,
      toggleOutlierPurchase,
      updatePurchase,
      resetDemo,
      syncStatus,
      lastSyncedAt,
      syncNow,
      resolveSyncConflict,
      activeHouseholdId,
      households,
      switchHousehold,
      createHousehold,
    }),
    [
      state,
      predictionsById,
      refDate,
      activeRoute,
      settingsTab,
      selectedItemId,
      isAddDialogOpen,
      addDialogPrefill,
      openAddDialog,
      closeAddDialog,
      toast,
      dismissToast,
      undoRevision,
      undoLast,
      logPurchase,
      snoozeItem,
      toggleCart,
      skipItemForTrip,
      pullItemIntoTrip,
      updateCartEntry,
      commitTrip,
      discardTrip,
      saveTripBatch,
      deleteTripBatch,
      setActiveBatch,
      updateSettings,
      addMember,
      setActiveMember,
      updateMember,
      removeMember,
      upsertItem,
      patchItem,
      refreshProductProfile,
      deleteItem,
      toggleOutlierPurchase,
      updatePurchase,
      resetDemo,
      syncStatus,
      lastSyncedAt,
      syncNow,
      resolveSyncConflict,
      activeHouseholdId,
      households,
      switchHousehold,
      createHousehold,
    ]
  );

  return (
    <HootStoreContext.Provider value={value}>{children}</HootStoreContext.Provider>
  );
}

export function useHootStore(): HootStoreValue {
  const ctx = useContext(HootStoreContext);
  if (!ctx) {
    throw new Error("useHootStore must be used inside a HootProvider");
  }
  return ctx;
}
