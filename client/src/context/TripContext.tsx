import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  BudgetItem,
  Category,
  Destination,
  Family,
  Member,
  OverviewAnalytics,
  Trip,
  TripDay,
} from "@/types";
import { apiRequest } from "@/lib/api";
import { useAuth } from "./AuthContext";
import { loadSnapshot, saveSnapshot, OfflineExpenseQueueItem } from "@/lib/offlineDb";
import { getQueueItems, syncPendingExpenses } from "@/lib/syncEngine";

interface TripDetail extends Trip {
  destinations: Destination[];
  tripDays: TripDay[];
  families: Family[];
}

interface TripContextValue {
  trips: Trip[];
  activeTrip: TripDetail | null;
  families: Family[];
  members: Member[];
  destinations: Destination[];
  categories: Category[];
  budgets: BudgetItem[];
  overview: OverviewAnalytics | null;
  queueItems: OfflineExpenseQueueItem[];
  isOnline: boolean;
  syncing: boolean;
  loading: boolean;
  darkMode: boolean;
  toggleDarkMode: () => void;
  selectTrip: (tripId: string) => Promise<void>;
  refreshAll: () => Promise<void>;
  runSync: () => Promise<{ syncedCount: number; failedCount: number }>;
  refreshQueue: () => Promise<void>;
}

const TripContext = createContext<TripContextValue | null>(null);

export function TripProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [activeTripId, setActiveTripId] = useState<string | null>(() =>
    localStorage.getItem("tripledger_active_trip")
  );
  const [activeTrip, setActiveTrip] = useState<TripDetail | null>(null);
  const [families, setFamilies] = useState<Family[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [budgets, setBudgets] = useState<BudgetItem[]>([]);
  const [overview, setOverview] = useState<OverviewAnalytics | null>(null);
  const [queueItems, setQueueItems] = useState<OfflineExpenseQueueItem[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [syncing, setSyncing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem("tripledger_dark") === "true";
    if (saved) document.documentElement.classList.add("dark");
    return saved;
  });

  const toggleDarkMode = () => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      localStorage.setItem("tripledger_dark", String(next));
      return next;
    });
  };

  const refreshQueue = useCallback(async () => {
    const items = await getQueueItems(activeTripId || undefined);
    setQueueItems(items);
  }, [activeTripId]);

  const loadTripData = useCallback(async (targetTripId?: string) => {
    if (!user) return;
    setLoading(true);
    try {
      if (!navigator.onLine) {
        const cached = await loadSnapshot<{
          trips: Trip[];
          activeTrip: TripDetail;
          categories: Category[];
          budgets: BudgetItem[];
          overview: OverviewAnalytics;
        }>("trip_bundle");
        if (cached) {
          setTrips(cached.trips);
          setActiveTrip(cached.activeTrip);
          setFamilies(cached.activeTrip.families || []);
          setMembers(cached.activeTrip.families.flatMap((f) => f.members || []));
          setDestinations(cached.activeTrip.destinations || []);
          setCategories(cached.categories || []);
          setBudgets(cached.budgets || []);
          setOverview(cached.overview || null);
        }
        return;
      }

      const tripsRes = await apiRequest<Trip[]>("/trips");
      setTrips(tripsRes.data);

      const chosenId =
        targetTripId ||
        (activeTripId && tripsRes.data.some((t) => t.id === activeTripId) ? activeTripId : null) ||
        tripsRes.data.find((t) => t.isActive)?.id ||
        tripsRes.data[0]?.id;

      if (!chosenId) {
        setLoading(false);
        return;
      }

      setActiveTripId(chosenId);
      localStorage.setItem("tripledger_active_trip", chosenId);

      const [tripRes, catRes, budgetRes, overviewRes] = await Promise.all([
        apiRequest<TripDetail>(`/trips/${chosenId}`),
        apiRequest<Category[]>(`/categories?tripId=${chosenId}`),
        apiRequest<BudgetItem[]>(`/budgets?tripId=${chosenId}`),
        apiRequest<OverviewAnalytics>(`/analytics/overview?tripId=${chosenId}`),
      ]);

      setActiveTrip(tripRes.data);
      setFamilies(tripRes.data.families || []);
      const allMem = (tripRes.data.families || []).flatMap((f) =>
        (f.members || []).map((m) => ({
          ...m,
          family: { id: f.id, name: f.name, code: f.code },
        }))
      );
      setMembers(allMem);
      setDestinations(tripRes.data.destinations || []);
      setCategories(catRes.data);
      setBudgets(budgetRes.data);
      setOverview(overviewRes.data);

      await saveSnapshot("trip_bundle", {
        trips: tripsRes.data,
        activeTrip: tripRes.data,
        categories: catRes.data,
        budgets: budgetRes.data,
        overview: overviewRes.data,
      });
    } catch (err) {
      console.error("Failed loading trip data:", err);
    } finally {
      setLoading(false);
    }
  }, [user, activeTripId]);

  const runSync = useCallback(async () => {
    setSyncing(true);
    try {
      const result = await syncPendingExpenses();
      await refreshQueue();
      if (result.syncedCount > 0) {
        await loadTripData(activeTripId || undefined);
      }
      return result;
    } finally {
      setSyncing(false);
    }
  }, [refreshQueue, loadTripData, activeTripId]);

  useEffect(() => {
    if (user) {
      loadTripData();
      refreshQueue();
    } else {
      setActiveTrip(null);
      setOverview(null);
    }
  }, [user]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      runSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [runSync]);

  const selectTrip = async (tripId: string) => {
    setActiveTripId(tripId);
    localStorage.setItem("tripledger_active_trip", tripId);
    await loadTripData(tripId);
  };

  const refreshAll = async () => {
    await loadTripData(activeTripId || undefined);
    await refreshQueue();
  };

  return (
    <TripContext.Provider
      value={{
        trips,
        activeTrip,
        families,
        members,
        destinations,
        categories,
        budgets,
        overview,
        queueItems,
        isOnline,
        syncing,
        loading,
        darkMode,
        toggleDarkMode,
        selectTrip,
        refreshAll,
        runSync,
        refreshQueue,
      }}
    >
      {children}
    </TripContext.Provider>
  );
}

export function useTrip() {
  const ctx = useContext(TripContext);
  if (!ctx) throw new Error("useTrip must be used inside TripProvider");
  return ctx;
}
