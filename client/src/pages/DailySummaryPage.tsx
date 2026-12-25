import React, { useCallback, useEffect, useState } from "react";
import { CalendarDays, MapPin, Pencil } from "lucide-react";
import { Expense } from "@/types";
import { useTrip } from "@/context/TripContext";
import { apiRequest } from "@/lib/api";
import { formatDateIN, formatINR } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Label,
  Select,
  Skeleton,
} from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";

interface DailySummaryItem {
  tripDayId: string | null;
  dayNumber: number;
  date: string;
  destinationId: string | null;
  destinationName: string | null;
  notes: string | null;
  totalPaise: number;
  expenseCount: number;
  foodPaise: number;
  transportPaise: number;
  accommodationPaise: number;
  sightseeingPaise: number;
  otherPaise: number;
  expenses: Expense[];
}

export function DailySummaryPage() {
  const { activeTrip, destinations, refreshAll } = useTrip();
  const { showToast } = useToast();

  const [days, setDays] = useState<DailySummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDay, setSelectedDay] = useState<DailySummaryItem | null>(null);
  const [editingDay, setEditingDay] = useState<DailySummaryItem | null>(null);
  const [editDestId, setEditDestId] = useState("");
  const [editNotes, setEditNotes] = useState("");

  const loadDaily = useCallback(async () => {
    if (!activeTrip) return;
    setLoading(true);
    try {
      const res = await apiRequest<DailySummaryItem[]>(
        `/analytics/daily?tripId=${activeTrip.id}`
      );
      setDays(res.data);
    } finally {
      setLoading(false);
    }
  }, [activeTrip]);

  useEffect(() => {
    loadDaily();
  }, [loadDaily]);

  const handleSaveDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip || !editingDay?.tripDayId) return;
    try {
      await apiRequest(`/trips/${activeTrip.id}/days/${editingDay.tripDayId}`, {
        method: "PATCH",
        body: JSON.stringify({
          destinationId: editDestId || null,
          notes: editNotes || null,
        }),
      });
      showToast("Trip day updated");
      setEditingDay(null);
      await Promise.all([loadDaily(), refreshAll()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Update failed", "error");
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-heading text-xl sm:text-2xl font-bold">Daily Expense Timeline</h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Itinerary expenditure from {activeTrip ? formatDateIN(activeTrip.startDate) : "the trip start"} to{" "}
          {activeTrip ? formatDateIN(activeTrip.endDate) : "the trip end"}. Click any date to view its bills.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-40 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {days.map((day) => (
            <Card
              key={day.date}
              onClick={() => setSelectedDay(day)}
              className="cursor-pointer transition-all hover:border-emerald-400 hover:shadow-md"
            >
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="success">Day {day.dayNumber || "-"}</Badge>
                      <span className="font-heading font-semibold text-sm">
                        {formatDateIN(day.date)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5 text-[#0f4c3a] dark:text-emerald-400" />
                      <span>{day.destinationName || "Unassigned"}</span>
                      {day.notes && <span>• {day.notes}</span>}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-heading text-lg font-bold text-[#0f4c3a] dark:text-emerald-400">
                      {formatINR(day.totalPaise)}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {day.expenseCount} expense(s)
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-1.5 text-center pt-1">
                  {[
                    { label: "Food", val: day.foodPaise },
                    { label: "Travel", val: day.transportPaise },
                    { label: "Stay", val: day.accommodationPaise },
                    { label: "Sight", val: day.sightseeingPaise },
                    { label: "Other", val: day.otherPaise },
                  ].map((b) => (
                    <div key={b.label} className="rounded-lg bg-muted/60 px-1 py-1.5">
                      <div className="text-[10px] text-muted-foreground">{b.label}</div>
                      <div className="text-[11px] font-semibold truncate">{formatINR(b.val)}</div>
                    </div>
                  ))}
                </div>

                {day.tripDayId && (
                  <div
                    className="flex justify-end"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingDay(day);
                      setEditDestId(day.destinationId || "");
                      setEditNotes(day.notes || "");
                    }}
                  >
                    <Button size="sm" variant="ghost" className="h-7 text-xs">
                      <Pencil className="h-3 w-3" /> Edit Day Plan
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Selected Day Expenses Modal */}
      <Modal
        open={Boolean(selectedDay)}
        onClose={() => setSelectedDay(null)}
        title={
          selectedDay
            ? `Day ${selectedDay.dayNumber} — ${formatDateIN(selectedDay.date)}`
            : "Day Details"
        }
        subtitle={selectedDay?.destinationName || undefined}
        maxWidth="max-w-xl"
      >
        {selectedDay && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 p-4">
              <div>
                <div className="text-xs text-muted-foreground">Total Spent This Day</div>
                <div className="font-heading text-2xl font-bold text-[#0f4c3a] dark:text-emerald-300">
                  {formatINR(selectedDay.totalPaise)}
                </div>
              </div>
              <Badge variant="success">{selectedDay.expenseCount} bills</Badge>
            </div>

            {selectedDay.expenses.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground">
                No expenses recorded on this date yet.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {selectedDay.expenses.map((exp) => (
                  <div key={exp.id} className="flex items-center justify-between py-3 gap-3">
                    <div>
                      <div className="font-medium text-sm">{exp.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {exp.category.name}
                        {exp.subcategory ? ` • ${exp.subcategory.name}` : ""} •{" "}
                        {exp.splits.length} members
                      </div>
                    </div>
                    <div className="font-heading font-semibold text-sm">
                      {formatINR(exp.amountPaise)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Edit Day Modal */}
      <Modal
        open={Boolean(editingDay)}
        onClose={() => setEditingDay(null)}
        title="Edit Day Schedule"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveDay} className="space-y-4">
          <div>
            <Label>Assigned Destination</Label>
            <Select value={editDestId} onChange={(e) => setEditDestId(e.target.value)}>
              <option value="">Unassigned</option>
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Day Notes</Label>
            <Input
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              placeholder="Planned itinerary..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditingDay(null)}>
              Cancel
            </Button>
            <Button type="submit">Save Day</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
