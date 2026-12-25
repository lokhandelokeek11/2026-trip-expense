import React, { useMemo, useState } from "react";
import { CalendarDays, MapPin, Pencil, Plus } from "lucide-react";
import { Destination } from "@/types";
import { useTrip } from "@/context/TripContext";
import { apiRequest } from "@/lib/api";
import { formatDateIN } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Label,
  Textarea,
} from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";

export function TripPlanPage() {
  const { activeTrip, destinations, refreshAll } = useTrip();
  const { showToast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Destination | null>(null);
  const [name, setName] = useState("");
  const [arrivalDate, setArrivalDate] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [hotelName, setHotelName] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const sortedDestinations = useMemo(
    () => [...destinations].sort((a, b) => a.sortOrder - b.sortOrder || a.arrivalDate.localeCompare(b.arrivalDate)),
    [destinations]
  );

  const openModal = (dest?: Destination) => {
    if (dest) {
      setEditing(dest);
      setName(dest.name);
      setArrivalDate(dest.arrivalDate.slice(0, 10));
      setDepartureDate(dest.departureDate.slice(0, 10));
      setHotelName(dest.hotelName || "");
      setNotes(dest.notes || "");
    } else {
      setEditing(null);
      setName("");
      setArrivalDate(activeTrip?.endDate.slice(0, 10) || "");
      setDepartureDate(activeTrip?.endDate.slice(0, 10) || "");
      setHotelName("");
      setNotes("");
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip) return;
    if (departureDate < arrivalDate) {
      showToast("Departure date cannot be before arrival date", "error");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        tripId: activeTrip.id,
        name: name.trim(),
        arrivalDate: `${arrivalDate}T00:00:00.000Z`,
        departureDate: `${departureDate}T00:00:00.000Z`,
        hotelName: hotelName.trim() || null,
        notes: notes.trim() || null,
      };
      if (editing) {
        await apiRequest(`/destinations/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast(`${payload.name} dates updated. Daily plan and trip dates now follow this stop.`);
      } else {
        await apiRequest("/destinations", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast(`${payload.name} added to the trip plan`);
      }
      setModalOpen(false);
      await refreshAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save trip stop", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-xl sm:text-2xl font-bold">Trip Plan</h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Any member can fill the places and dates. Daily summary, dashboard, and reports follow these location dates.
          </p>
        </div>
        <Button onClick={() => openModal()}>
          <Plus className="h-4 w-4" /> Add Stop
        </Button>
      </div>

      <Card className="border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/20">
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Trip window
            </div>
            <div className="font-heading text-lg font-bold">
              {activeTrip ? `${formatDateIN(activeTrip.startDate)} – ${formatDateIN(activeTrip.endDate)}` : "—"}
            </div>
          </div>
          <Badge variant="success">{sortedDestinations.length} stops</Badge>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {sortedDestinations.map((dest, index) => (
          <Card key={dest.id}>
            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant="outline">Stop {index + 1}</Badge>
                  <MapPin className="h-4 w-4 text-[#0f4c3a] dark:text-emerald-400" />
                  <h2 className="font-heading text-lg font-bold">{dest.name}</h2>
                </div>
                <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <CalendarDays className="h-3.5 w-3.5" />
                  {formatDateIN(dest.arrivalDate)} – {formatDateIN(dest.departureDate)}
                </div>
                {dest.hotelName && (
                  <div className="text-xs text-muted-foreground">Stay: {dest.hotelName}</div>
                )}
                {dest.notes && <div className="text-xs text-muted-foreground">{dest.notes}</div>}
              </div>
              <Button size="sm" variant="outline" onClick={() => openModal(dest)}>
                <Pencil className="h-3.5 w-3.5" /> Edit dates
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : "Add Trip Stop"}
        subtitle="Saving updates the trip dates and day-by-day itinerary"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <Label>Place *</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>From *</Label>
              <Input
                type="date"
                value={arrivalDate}
                onChange={(e) => setArrivalDate(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>To *</Label>
              <Input
                type="date"
                value={departureDate}
                onChange={(e) => setDepartureDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div>
            <Label>Hotel / Stay</Label>
            <Input value={hotelName} onChange={(e) => setHotelName(e.target.value)} />
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !name.trim()}>
              {saving ? "Saving..." : "Save Stop"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
