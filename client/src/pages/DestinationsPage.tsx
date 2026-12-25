import React, { useCallback, useEffect, useState } from "react";
import { MapPin, Hotel, Pencil, Plus } from "lucide-react";
import { Destination } from "@/types";
import { useTrip } from "@/context/TripContext";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";
import { formatDateIN, formatINR } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Label,
  Skeleton,
  Textarea,
} from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";

interface DestinationAnalyticsItem extends Destination {
  totalPaise: number;
  expenseCount: number;
  categoryBreakdown: Array<{ categoryId: string; name: string; color: string; totalPaise: number }>;
  dailyBreakdown: Array<{ date: string; totalPaise: number }>;
}

export function DestinationsPage() {
  const { activeTrip, refreshAll } = useTrip();
  const { isAdmin } = useAuth();
  const { showToast } = useToast();

  const [destinations, setDestinations] = useState<DestinationAnalyticsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DestinationAnalyticsItem | null>(null);

  const [name, setName] = useState("");
  const [arrivalDate, setArrivalDate] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [hotelName, setHotelName] = useState("");
  const [hotelAddress, setHotelAddress] = useState("");
  const [notes, setNotes] = useState("");

  const loadDestinations = useCallback(async () => {
    if (!activeTrip) return;
    setLoading(true);
    try {
      const res = await apiRequest<DestinationAnalyticsItem[]>(
        `/analytics/destinations?tripId=${activeTrip.id}`
      );
      setDestinations(res.data);
    } finally {
      setLoading(false);
    }
  }, [activeTrip]);

  useEffect(() => {
    loadDestinations();
  }, [loadDestinations]);

  const openModal = (dest?: DestinationAnalyticsItem) => {
    if (dest) {
      setEditing(dest);
      setName(dest.name);
      setArrivalDate(dest.arrivalDate.slice(0, 10));
      setDepartureDate(dest.departureDate.slice(0, 10));
      setHotelName(dest.hotelName || "");
      setHotelAddress(dest.hotelAddress || "");
      setNotes(dest.notes || "");
    } else {
      setEditing(null);
      setName("");
      setArrivalDate(activeTrip?.startDate.slice(0, 10) || "");
      setDepartureDate(activeTrip?.endDate.slice(0, 10) || "");
      setHotelName("");
      setHotelAddress("");
      setNotes("");
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip) return;
    try {
      const payload = {
        tripId: activeTrip.id,
        name,
        arrivalDate: `${arrivalDate}T00:00:00.000Z`,
        departureDate: `${departureDate}T00:00:00.000Z`,
        hotelName: hotelName || null,
        hotelAddress: hotelAddress || null,
        notes: notes || null,
      };
      if (editing) {
        await apiRequest(`/destinations/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast("Destination updated");
      } else {
        await apiRequest(`/destinations`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast("Destination added");
      }
      setModalOpen(false);
      await Promise.all([loadDestinations(), refreshAll()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save destination", "error");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-xl sm:text-2xl font-bold">Destinations</h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Route expenditure, hotel stays, and category splits across every stop
          </p>
        </div>
        {isAdmin && (
          <Button onClick={() => openModal()}>
            <Plus className="h-4 w-4" /> Add Destination
          </Button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {destinations.map((dest) => (
            <Card key={dest.id}>
              <CardContent className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-[#0f4c3a] dark:text-emerald-400" />
                      <h3 className="font-heading text-lg font-bold">{dest.name}</h3>
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {formatDateIN(dest.arrivalDate)} – {formatDateIN(dest.departureDate)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-heading text-xl font-bold text-[#0f4c3a] dark:text-emerald-400">
                      {formatINR(dest.totalPaise)}
                    </div>
                    <Badge variant="outline">{dest.expenseCount} expenses</Badge>
                  </div>
                </div>

                {dest.hotelName && (
                  <div className="rounded-xl bg-muted/50 p-3 text-xs space-y-0.5">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Hotel className="h-3.5 w-3.5 text-emerald-700" />
                      {dest.hotelName}
                    </div>
                    {dest.hotelAddress && (
                      <div className="text-muted-foreground">{dest.hotelAddress}</div>
                    )}
                  </div>
                )}

                {dest.categoryBreakdown.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Category Breakdown
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {dest.categoryBreakdown.map((c) => (
                        <Badge key={c.categoryId} variant="default">
                          {c.name}: {formatINR(c.totalPaise)}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {dest.notes && (
                  <div className="text-xs text-muted-foreground border-t border-border pt-2">
                    {dest.notes}
                  </div>
                )}

                {isAdmin && (
                  <div className="flex justify-end">
                    <Button size="sm" variant="outline" onClick={() => openModal(dest)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Destination" : "Add Destination"}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <Label>Destination Name *</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Arrival Date *</Label>
              <Input
                type="date"
                value={arrivalDate}
                onChange={(e) => setArrivalDate(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>Departure Date *</Label>
              <Input
                type="date"
                value={departureDate}
                onChange={(e) => setDepartureDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div>
            <Label>Hotel / Stay Name</Label>
            <Input value={hotelName} onChange={(e) => setHotelName(e.target.value)} />
          </div>
          <div>
            <Label>Hotel Address</Label>
            <Input value={hotelAddress} onChange={(e) => setHotelAddress(e.target.value)} />
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Destination</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
