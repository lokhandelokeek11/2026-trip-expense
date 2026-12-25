import { prisma } from "../config/prisma";

const DAY_MS = 24 * 60 * 60 * 1000;

function dateKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function utcDate(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

function destinationForDate(
  destinations: Array<{ id: string; name: string; arrivalDate: Date; departureDate: Date; sortOrder: number }>,
  key: string
) {
  const matches = destinations.filter((dest) => {
    const from = dateKey(dest.arrivalDate);
    const to = dateKey(dest.departureDate);
    return from <= key && key <= to;
  });
  if (matches.length === 0) return null;
  return matches.sort((a, b) => b.sortOrder - a.sortOrder || b.arrivalDate.getTime() - a.arrivalDate.getTime())[0];
}

export async function syncTripCalendar(tripId: string) {
  const destinations = await prisma.destination.findMany({
    where: { tripId },
    orderBy: { sortOrder: "asc" },
  });

  if (destinations.length === 0) {
    return;
  }

  const startKey = destinations
    .map((dest) => dateKey(dest.arrivalDate))
    .sort()[0];
  const endKey = destinations
    .map((dest) => dateKey(dest.departureDate))
    .sort()
    .at(-1)!;

  const start = utcDate(startKey);
  const end = utcDate(endKey);
  const dayCount = Math.min(60, Math.floor((end.getTime() - start.getTime()) / DAY_MS) + 1);

  const existingDays = await prisma.tripDay.findMany({
    where: { tripId },
  });
  const existingByDate = new Map(existingDays.map((day) => [dateKey(day.date), day]));
  const keepDates = new Set<string>();

  await prisma.$transaction(async (tx) => {
    await tx.trip.update({
      where: { id: tripId },
      data: { startDate: start, endDate: end },
    });

    for (let i = 0; i < dayCount; i++) {
      const date = new Date(start.getTime() + i * DAY_MS);
      const key = dateKey(date);
      keepDates.add(key);
      const dest = destinationForDate(destinations, key);
      const existing = existingByDate.get(key);
      const notes =
        existing?.notes && existing.destinationId === dest?.id
          ? existing.notes
          : dest
            ? dest.name
            : null;

      if (existing) {
        await tx.tripDay.update({
          where: { id: existing.id },
          data: {
            dayNumber: i + 1,
            destinationId: dest?.id ?? null,
            notes,
          },
        });
      } else {
        await tx.tripDay.create({
          data: {
            tripId,
            date,
            dayNumber: i + 1,
            destinationId: dest?.id ?? null,
            notes,
          },
        });
      }
    }

    const staleIds = existingDays.filter((day) => !keepDates.has(dateKey(day.date))).map((day) => day.id);
    if (staleIds.length > 0) {
      await tx.tripDay.deleteMany({ where: { id: { in: staleIds } } });
    }
  });
}
