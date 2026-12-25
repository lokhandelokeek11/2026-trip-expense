import React, { useState } from "react";
import { Plus, RefreshCw, Compass, Moon, Sun } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useTrip } from "@/context/TripContext";
import { apiRequest } from "@/lib/api";
import { formatDateIN } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";

export function SettingsPage() {
  const { user, isAdmin } = useAuth();
  const {
    trips,
    activeTrip,
    selectTrip,
    refreshAll,
    isOnline,
    syncing,
    runSync,
    queueItems,
    darkMode,
    toggleDarkMode,
  } = useTrip();
  const { showToast } = useToast();

  const [newTripModal, setNewTripModal] = useState(false);
  const [tripName, setTripName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [budgetRupees, setBudgetRupees] = useState("");

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ id: string }>("/trips", {
        method: "POST",
        body: JSON.stringify({
          name: tripName,
          startDate: `${startDate}T00:00:00.000Z`,
          endDate: `${endDate}T00:00:00.000Z`,
          totalBudgetRupees: budgetRupees || 0,
        }),
      });
      showToast("New trip created");
      setNewTripModal(false);
      await selectTrip(res.data.id);
      await refreshAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to create trip", "error");
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="font-heading text-xl sm:text-2xl font-bold">Settings & Trip Management</h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Manage your profile, appearance, offline synchronization, and reusable trips
        </p>
      </div>

      {/* Account Info */}
      <Card>
        <CardHeader>
          <CardTitle>Signed-In Account</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div>
            <div className="font-semibold">{user?.name}</div>
            <div className="text-xs text-muted-foreground">
              {user?.email} {user?.familyName ? `• ${user.familyName}` : ""}
            </div>
          </div>
          <Badge variant={isAdmin ? "success" : "default"}>
            {isAdmin ? "Can log expenses" : "Trip Member (Read-Only)"}
          </Badge>
        </CardContent>
      </Card>

      {/* Appearance & Offline */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              {darkMode ? "Dark theme enabled" : "Clean light theme enabled"}
            </span>
            <Button variant="outline" size="sm" onClick={toggleDarkMode}>
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              Toggle Theme
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Offline Cache & Sync</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-2">
            <div className="text-xs text-muted-foreground">
              Status: <strong>{isOnline ? "Online" : "Offline"}</strong> •{" "}
              {queueItems.filter((q) => q.status !== "SYNCED").length} pending item(s)
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={!isOnline || syncing}
              onClick={async () => {
                const res = await runSync();
                showToast(`Synced ${res.syncedCount} item(s)`);
              }}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} /> Sync
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Multi-Trip Reusability */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Trips (Reusable Platform)</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Switch between recorded trips or start a brand new trip anytime
            </p>
          </div>
          {isAdmin && (
            <Button size="sm" onClick={() => setNewTripModal(true)}>
              <Plus className="h-4 w-4" /> New Trip
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-2.5">
          {trips.map((t) => {
            const selected = t.id === activeTrip?.id;
            return (
              <div
                key={t.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${
                  selected ? "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20" : "border-border"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Compass className="h-4 w-4 text-[#0f4c3a] dark:text-emerald-400" />
                  <div>
                    <div className="font-semibold text-sm">{t.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatDateIN(t.startDate)} – {formatDateIN(t.endDate)}
                    </div>
                  </div>
                </div>
                {selected ? (
                  <Badge variant="success">Active</Badge>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => selectTrip(t.id)}>
                    Switch To Trip
                  </Button>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Modal
        open={newTripModal}
        onClose={() => setNewTripModal(false)}
        title="Create New Trip"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateTrip} className="space-y-3.5">
          <div>
            <Label>Trip Name *</Label>
            <Input
              value={tripName}
              onChange={(e) => setTripName(e.target.value)}
              placeholder="e.g., Himachal Family Vacation 2027"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Start Date *</Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>End Date *</Label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div>
            <Label>Total Budget (₹ INR)</Label>
            <Input
              type="number"
              min="0"
              value={budgetRupees}
              onChange={(e) => setBudgetRupees(e.target.value)}
              placeholder="150000"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setNewTripModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Trip</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
