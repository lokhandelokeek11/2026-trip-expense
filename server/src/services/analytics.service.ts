import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/apiResponse";

export interface AnalyticsFilter {
  dateFrom?: string;
  dateTo?: string;
  destinationId?: string;
  familyId?: string;
  memberId?: string;
  categoryId?: string;
}

function buildExpenseWhere(tripId: string, filter: AnalyticsFilter): Prisma.ExpenseWhereInput {
  return {
    tripId,
    deletedAt: null,
    ...(filter.destinationId ? { destinationId: filter.destinationId } : {}),
    ...(filter.categoryId ? { categoryId: filter.categoryId } : {}),
    ...(filter.dateFrom || filter.dateTo
      ? {
          expenseDate: {
            ...(filter.dateFrom ? { gte: new Date(`${filter.dateFrom.slice(0, 10)}T00:00:00.000Z`) } : {}),
            ...(filter.dateTo ? { lte: new Date(`${filter.dateTo.slice(0, 10)}T23:59:59.999Z`) } : {}),
          },
        }
      : {}),
    ...(filter.familyId ? { splits: { some: { familyId: filter.familyId } } } : {}),
    ...(filter.memberId ? { splits: { some: { memberId: filter.memberId } } } : {}),
  };
}

function getDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Loads all active expenses (filtered) and splits for a trip so that every
 * metric, breakdown, family sum, and individual sum reconciles to the paisa.
 */
async function loadTripContext(tripId: string, filter: AnalyticsFilter = {}) {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    include: {
      families: {
        orderBy: { sortOrder: "asc" },
        include: { members: { orderBy: { sortOrder: "asc" } } },
      },
      members: { orderBy: { sortOrder: "asc" } },
      destinations: { orderBy: { sortOrder: "asc" } },
      tripDays: {
        orderBy: { dayNumber: "asc" },
        include: { destination: { select: { id: true, name: true } } },
      },
      categories: {
        orderBy: { sortOrder: "asc" },
        include: { subcategories: true },
      },
      budgets: {
        include: { category: { select: { id: true, name: true, slug: true, color: true } } },
      },
    },
  });

  if (!trip) {
    throw new AppError("Trip not found", 404);
  }

  const expenses = await prisma.expense.findMany({
    where: buildExpenseWhere(tripId, filter),
    include: {
      category: { select: { id: true, name: true, slug: true, color: true, icon: true } },
      subcategory: { select: { id: true, name: true, slug: true } },
      destination: { select: { id: true, name: true } },
      splits: {
        include: {
          member: { select: { id: true, name: true, avatarColor: true } },
          family: { select: { id: true, name: true, code: true } },
        },
      },
      receipts: { select: { id: true, fileName: true, mimeType: true, publicUrl: true, storagePath: true } },
    },
    orderBy: [{ expenseDate: "asc" }, { createdAt: "asc" }],
  });

  return { trip, expenses };
}

export async function getOverviewAnalytics(tripId: string, filter: AnalyticsFilter = {}) {
  const { trip, expenses } = await loadTripContext(tripId, filter);

  const memberCount = trip.members.filter((m) => m.isActive).length || trip.members.length || 1;
  const totalAllocatedPaise = expenses.reduce((sum, e) => sum + e.amountPaise, 0);
  const expenseCount = expenses.length;
  const avgPerPersonPaise = Math.round(totalAllocatedPaise / memberCount);

  const dayCount = Math.max(1, trip.tripDays.length);
  const avgDailyPaise = Math.round(totalAllocatedPaise / dayCount);

  const totalBudgetRecord = trip.budgets.find((b) => b.categoryId === null);
  const totalBudgetPaise = totalBudgetRecord?.allocatedAmountPaise ?? trip.totalBudgetPaise ?? 0;
  const remainingBudgetPaise = totalBudgetPaise - totalAllocatedPaise;

  // Family totals calculated strictly from ExpenseSplit records
  const familyTotalsMap = new Map<string, number>();
  const memberTotalsMap = new Map<string, number>();
  for (const fam of trip.families) familyTotalsMap.set(fam.id, 0);
  for (const mem of trip.members) memberTotalsMap.set(mem.id, 0);

  for (const exp of expenses) {
    for (const sp of exp.splits) {
      familyTotalsMap.set(sp.familyId, (familyTotalsMap.get(sp.familyId) || 0) + sp.allocatedAmountPaise);
      memberTotalsMap.set(sp.memberId, (memberTotalsMap.get(sp.memberId) || 0) + sp.allocatedAmountPaise);
    }
  }

  const familyBreakdown = trip.families.map((fam) => {
    const totalPaise = familyTotalsMap.get(fam.id) || 0;
    const count = fam.members.filter((m) => m.isActive).length || fam.members.length || 1;
    return {
      familyId: fam.id,
      familyName: fam.name,
      code: fam.code,
      memberCount: count,
      totalPaise,
      avgPerMemberPaise: Math.round(totalPaise / count),
    };
  });

  // Category breakdown
  const catTotals = new Map<string, { categoryId: string; name: string; slug: string; color: string; totalPaise: number; count: number }>();
  for (const c of trip.categories) {
    catTotals.set(c.id, { categoryId: c.id, name: c.name, slug: c.slug, color: c.color, totalPaise: 0, count: 0 });
  }
  for (const exp of expenses) {
    const entry = catTotals.get(exp.categoryId);
    if (entry) {
      entry.totalPaise += exp.amountPaise;
      entry.count += 1;
    }
  }
  const categoryBreakdown = Array.from(catTotals.values()).filter((c) => c.totalPaise > 0 || c.count > 0);

  // Daily breakdown
  const dailyMap = new Map<string, { date: string; dayNumber: number; destinationName: string | null; totalPaise: number; count: number }>();
  for (const td of trip.tripDays) {
    const key = getDateKey(td.date);
    dailyMap.set(key, {
      date: key,
      dayNumber: td.dayNumber,
      destinationName: td.destination?.name ?? null,
      totalPaise: 0,
      count: 0,
    });
  }
  for (const exp of expenses) {
    const key = getDateKey(exp.expenseDate);
    const existing = dailyMap.get(key) || {
      date: key,
      dayNumber: 0,
      destinationName: exp.destination.name,
      totalPaise: 0,
      count: 0,
    };
    existing.totalPaise += exp.amountPaise;
    existing.count += 1;
    dailyMap.set(key, existing);
  }
  const dailyBreakdown = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  // Destination breakdown
  const destMap = new Map<string, { destinationId: string; name: string; totalPaise: number; count: number }>();
  for (const d of trip.destinations) {
    destMap.set(d.id, { destinationId: d.id, name: d.name, totalPaise: 0, count: 0 });
  }
  for (const exp of expenses) {
    const entry = destMap.get(exp.destinationId);
    if (entry) {
      entry.totalPaise += exp.amountPaise;
      entry.count += 1;
    }
  }
  const destinationBreakdown = Array.from(destMap.values());

  // Food subcategory breakdown
  const foodMap = new Map<string, { name: string; totalPaise: number; count: number }>();
  for (const exp of expenses) {
    if (exp.category.slug === "food-beverages") {
      const label = exp.subcategory?.name || "Other Food";
      const cur = foodMap.get(label) || { name: label, totalPaise: 0, count: 0 };
      cur.totalPaise += exp.amountPaise;
      cur.count += 1;
      foodMap.set(label, cur);
    }
  }
  const foodBreakdown = Array.from(foodMap.values()).sort((a, b) => b.totalPaise - a.totalPaise);

  // Payment mode breakdown
  const payMap = new Map<string, { paymentMode: string; totalPaise: number; count: number }>();
  for (const exp of expenses) {
    const cur = payMap.get(exp.paymentMode) || { paymentMode: exp.paymentMode, totalPaise: 0, count: 0 };
    cur.totalPaise += exp.amountPaise;
    cur.count += 1;
    payMap.set(exp.paymentMode, cur);
  }
  const paymentModeBreakdown = Array.from(payMap.values()).sort((a, b) => b.totalPaise - a.totalPaise);

  // Budget vs actual
  const budgetVsActual = trip.budgets.map((b) => {
    const actualPaise = b.categoryId
      ? expenses.filter((e) => e.categoryId === b.categoryId).reduce((s, e) => s + e.amountPaise, 0)
      : totalAllocatedPaise;
    return {
      id: b.id,
      name: b.category ? b.category.name : "Total Trip Budget",
      categoryId: b.categoryId,
      allocatedPaise: b.allocatedAmountPaise,
      actualPaise,
      remainingPaise: b.allocatedAmountPaise - actualPaise,
      usedPct: b.allocatedAmountPaise > 0 ? Math.round((actualPaise / b.allocatedAmountPaise) * 1000) / 10 : 0,
      isOverBudget: b.allocatedAmountPaise > 0 && actualPaise > b.allocatedAmountPaise,
    };
  });

  // Insights
  const mostExpensiveDay = [...dailyBreakdown].sort((a, b) => b.totalPaise - a.totalPaise)[0] || null;
  const mostExpensiveDestination = [...destinationBreakdown].sort((a, b) => b.totalPaise - a.totalPaise)[0] || null;
  const highestCategory = [...categoryBreakdown].sort((a, b) => b.totalPaise - a.totalPaise)[0] || null;

  const foodTotalPaise =
    categoryBreakdown.find((c) => c.slug === "food-beverages")?.totalPaise || 0;
  const transportTotalPaise =
    categoryBreakdown.find((c) => c.slug === "transportation")?.totalPaise || 0;
  const accommodationTotalPaise =
    categoryBreakdown.find((c) => c.slug === "accommodation")?.totalPaise || 0;

  let highestIndividual: { memberId: string; name: string; totalPaise: number } | null = null;
  for (const m of trip.members) {
    const total = memberTotalsMap.get(m.id) || 0;
    if (!highestIndividual || total > highestIndividual.totalPaise) {
      highestIndividual = { memberId: m.id, name: m.name, totalPaise: total };
    }
  }

  // Reconcile check: sum of all family shares === totalAllocatedPaise (unless filter.memberId/familyId narrowed splits)
  const totalFamilyReconciledPaise = familyBreakdown.reduce((s, f) => s + f.totalPaise, 0);

  return {
    trip: {
      id: trip.id,
      name: trip.name,
      tagline: trip.tagline,
      startDate: trip.startDate,
      endDate: trip.endDate,
      memberCount,
      totalDays: dayCount,
      destinationsCount: trip.destinations.length,
    },
    summary: {
      totalExpenditurePaise: totalAllocatedPaise,
      totalFamilyReconciledPaise,
      avgPerPersonPaise,
      expenseCount,
      avgDailyPaise,
      totalBudgetPaise,
      remainingBudgetPaise,
    },
    familyBreakdown,
    categoryBreakdown,
    dailyBreakdown,
    destinationBreakdown,
    foodBreakdown,
    paymentModeBreakdown,
    budgetVsActual,
    insights: {
      mostExpensiveDay,
      mostExpensiveDestination,
      highestCategory,
      avgDailyPaise,
      avgFoodPerPersonPaise: Math.round(foodTotalPaise / memberCount),
      avgTransportPerPersonPaise: Math.round(transportTotalPaise / memberCount),
      totalHotelPaise: accommodationTotalPaise,
      highestIndividual,
    },
    recentTransactions: [...expenses].reverse().slice(0, 8),
  };
}

export async function getFamilyAnalytics(tripId: string, filter: AnalyticsFilter = {}) {
  const { trip, expenses } = await loadTripContext(tripId, filter);

  return trip.families.map((fam) => {
    const famMembers = fam.members;
    const memberTotals = new Map<string, number>();
    for (const m of famMembers) memberTotals.set(m.id, 0);

    const categoryTotals = new Map<string, { categoryId: string; name: string; slug: string; color: string; totalPaise: number }>();
    for (const c of trip.categories) {
      categoryTotals.set(c.id, { categoryId: c.id, name: c.name, slug: c.slug, color: c.color, totalPaise: 0 });
    }

    const destinationTotals = new Map<string, { destinationId: string; name: string; totalPaise: number }>();
    for (const d of trip.destinations) {
      destinationTotals.set(d.id, { destinationId: d.id, name: d.name, totalPaise: 0 });
    }

    const dayTotals = new Map<string, { date: string; totalPaise: number }>();
    const transactions: Array<{
      expenseId: string;
      title: string;
      expenseDate: Date;
      categoryName: string;
      categorySlug: string;
      subcategoryName: string | null;
      destinationName: string;
      sharingType: string;
      totalExpensePaise: number;
      familyAllocatedPaise: number;
      memberSplits: Array<{ memberId: string; memberName: string; allocatedAmountPaise: number }>;
    }> = [];

    let totalPaise = 0;

    for (const exp of expenses) {
      const famSplits = exp.splits.filter((s) => s.familyId === fam.id);
      if (famSplits.length === 0) continue;

      const famAmount = famSplits.reduce((s, sp) => s + sp.allocatedAmountPaise, 0);
      totalPaise += famAmount;

      for (const sp of famSplits) {
        memberTotals.set(sp.memberId, (memberTotals.get(sp.memberId) || 0) + sp.allocatedAmountPaise);
      }

      const catEntry = categoryTotals.get(exp.categoryId);
      if (catEntry) catEntry.totalPaise += famAmount;

      const destEntry = destinationTotals.get(exp.destinationId);
      if (destEntry) destEntry.totalPaise += famAmount;

      const dKey = getDateKey(exp.expenseDate);
      const dayEntry = dayTotals.get(dKey) || { date: dKey, totalPaise: 0 };
      dayEntry.totalPaise += famAmount;
      dayTotals.set(dKey, dayEntry);

      transactions.push({
        expenseId: exp.id,
        title: exp.title,
        expenseDate: exp.expenseDate,
        categoryName: exp.category.name,
        categorySlug: exp.category.slug,
        subcategoryName: exp.subcategory?.name ?? null,
        destinationName: exp.destination.name,
        sharingType: exp.sharingType,
        totalExpensePaise: exp.amountPaise,
        familyAllocatedPaise: famAmount,
        memberSplits: famSplits.map((sp) => ({
          memberId: sp.memberId,
          memberName: sp.member.name,
          allocatedAmountPaise: sp.allocatedAmountPaise,
        })),
      });
    }

    const activeCount = famMembers.filter((m) => m.isActive).length || famMembers.length || 1;
    const catArray = Array.from(categoryTotals.values());
    const getCatPaise = (slug: string) => catArray.find((c) => c.slug === slug)?.totalPaise || 0;

    const foodPaise = getCatPaise("food-beverages");
    const transportPaise = getCatPaise("transportation");
    const accommodationPaise = getCatPaise("accommodation");
    const sightseeingPaise = getCatPaise("sightseeing-activities");
    const shoppingPaise = getCatPaise("shopping");
    const otherPaise = totalPaise - (foodPaise + transportPaise + accommodationPaise + sightseeingPaise + shoppingPaise);

    return {
      familyId: fam.id,
      familyName: fam.name,
      code: fam.code,
      description: fam.description,
      allowMemberExport: fam.allowMemberExport,
      memberCount: activeCount,
      totalPaise,
      avgPerMemberPaise: Math.round(totalPaise / activeCount),
      highlights: {
        foodPaise,
        transportPaise,
        accommodationPaise,
        sightseeingPaise,
        shoppingPaise,
        otherPaise,
      },
      members: famMembers.map((m) => ({
        memberId: m.id,
        name: m.name,
        avatarColor: m.avatarColor,
        totalPaise: memberTotals.get(m.id) || 0,
      })),
      categoryBreakdown: catArray.filter((c) => c.totalPaise > 0),
      destinationBreakdown: Array.from(destinationTotals.values()).filter((d) => d.totalPaise > 0),
      dailyBreakdown: Array.from(dayTotals.values()).sort((a, b) => a.date.localeCompare(b.date)),
      transactions: [...transactions].reverse(),
    };
  });
}

export async function getIndividualAnalytics(tripId: string, filter: AnalyticsFilter = {}) {
  const { trip, expenses } = await loadTripContext(tripId, filter);
  const familyNameMap = new Map(trip.families.map((f) => [f.id, f.name]));

  return trip.members.map((member) => {
    const categoryTotals = new Map<string, { categoryId: string; name: string; slug: string; color: string; totalPaise: number }>();
    for (const c of trip.categories) {
      categoryTotals.set(c.id, { categoryId: c.id, name: c.name, slug: c.slug, color: c.color, totalPaise: 0 });
    }

    let totalPaise = 0;
    const transactions: Array<{
      expenseId: string;
      title: string;
      expenseDate: Date;
      categoryId: string;
      categoryName: string;
      categorySlug: string;
      subcategoryName: string | null;
      destinationId: string;
      destinationName: string;
      sharingType: string;
      totalExpensePaise: number;
      allocatedAmountPaise: number;
    }> = [];

    for (const exp of expenses) {
      const split = exp.splits.find((s) => s.memberId === member.id);
      if (!split) continue;

      totalPaise += split.allocatedAmountPaise;
      const catEntry = categoryTotals.get(exp.categoryId);
      if (catEntry) catEntry.totalPaise += split.allocatedAmountPaise;

      transactions.push({
        expenseId: exp.id,
        title: exp.title,
        expenseDate: exp.expenseDate,
        categoryId: exp.categoryId,
        categoryName: exp.category.name,
        categorySlug: exp.category.slug,
        subcategoryName: exp.subcategory?.name ?? null,
        destinationId: exp.destinationId,
        destinationName: exp.destination.name,
        sharingType: exp.sharingType,
        totalExpensePaise: exp.amountPaise,
        allocatedAmountPaise: split.allocatedAmountPaise,
      });
    }

    const catArray = Array.from(categoryTotals.values());
    const getCatPaise = (slug: string) => catArray.find((c) => c.slug === slug)?.totalPaise || 0;

    const foodPaise = getCatPaise("food-beverages");
    const transportPaise = getCatPaise("transportation");
    const accommodationPaise = getCatPaise("accommodation");
    const sightseeingPaise = getCatPaise("sightseeing-activities");
    const shoppingPaise = getCatPaise("shopping");
    const medicalPaise = getCatPaise("medical-emergency");
    const miscPaise =
      totalPaise -
      (foodPaise + transportPaise + accommodationPaise + sightseeingPaise + shoppingPaise);

    return {
      memberId: member.id,
      name: member.name,
      familyId: member.familyId,
      familyName: familyNameMap.get(member.familyId) || "",
      avatarColor: member.avatarColor,
      isAdmin: member.isAdmin,
      totalPaise,
      highlights: {
        foodPaise,
        transportPaise,
        accommodationPaise,
        sightseeingPaise,
        shoppingPaise,
        medicalPaise,
        miscPaise,
      },
      categoryBreakdown: catArray.filter((c) => c.totalPaise > 0),
      transactions,
    };
  });
}

export async function getCategoryAnalytics(tripId: string, filter: AnalyticsFilter = {}) {
  const { trip, expenses } = await loadTripContext(tripId, filter);
  const totalPaise = expenses.reduce((s, e) => s + e.amountPaise, 0);

  return trip.categories.map((cat) => {
    const catExpenses = expenses.filter((e) => e.categoryId === cat.id);
    const catTotal = catExpenses.reduce((s, e) => s + e.amountPaise, 0);

    const subMap = new Map<string, { subcategoryId: string | null; name: string; totalPaise: number; count: number }>();
    for (const exp of catExpenses) {
      const key = exp.subcategoryId || "uncategorized";
      const cur = subMap.get(key) || {
        subcategoryId: exp.subcategoryId,
        name: exp.subcategory?.name || "General",
        totalPaise: 0,
        count: 0,
      };
      cur.totalPaise += exp.amountPaise;
      cur.count += 1;
      subMap.set(key, cur);
    }

    return {
      categoryId: cat.id,
      name: cat.name,
      slug: cat.slug,
      color: cat.color,
      icon: cat.icon,
      totalPaise: catTotal,
      expenseCount: catExpenses.length,
      sharePct: totalPaise > 0 ? Math.round((catTotal / totalPaise) * 1000) / 10 : 0,
      subcategories: Array.from(subMap.values()).sort((a, b) => b.totalPaise - a.totalPaise),
    };
  });
}

export async function getDailyAnalytics(tripId: string, filter: AnalyticsFilter = {}) {
  const { trip, expenses } = await loadTripContext(tripId, filter);

  const dayMap = new Map<
    string,
    {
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
      expenses: typeof expenses;
    }
  >();

  for (const td of trip.tripDays) {
    const key = getDateKey(td.date);
    dayMap.set(key, {
      tripDayId: td.id,
      dayNumber: td.dayNumber,
      date: key,
      destinationId: td.destinationId,
      destinationName: td.destination?.name ?? null,
      notes: td.notes,
      totalPaise: 0,
      expenseCount: 0,
      foodPaise: 0,
      transportPaise: 0,
      accommodationPaise: 0,
      sightseeingPaise: 0,
      otherPaise: 0,
      expenses: [],
    });
  }

  for (const exp of expenses) {
    const key = getDateKey(exp.expenseDate);
    let entry = dayMap.get(key);
    if (!entry) {
      entry = {
        tripDayId: null,
        dayNumber: 0,
        date: key,
        destinationId: exp.destinationId,
        destinationName: exp.destination.name,
        notes: null,
        totalPaise: 0,
        expenseCount: 0,
        foodPaise: 0,
        transportPaise: 0,
        accommodationPaise: 0,
        sightseeingPaise: 0,
        otherPaise: 0,
        expenses: [],
      };
      dayMap.set(key, entry);
    }

    entry.totalPaise += exp.amountPaise;
    entry.expenseCount += 1;
    entry.expenses.push(exp);

    switch (exp.category.slug) {
      case "food-beverages":
        entry.foodPaise += exp.amountPaise;
        break;
      case "transportation":
        entry.transportPaise += exp.amountPaise;
        break;
      case "accommodation":
        entry.accommodationPaise += exp.amountPaise;
        break;
      case "sightseeing-activities":
        entry.sightseeingPaise += exp.amountPaise;
        break;
      default:
        entry.otherPaise += exp.amountPaise;
        break;
    }
  }

  return Array.from(dayMap.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export async function getDestinationAnalytics(tripId: string, filter: AnalyticsFilter = {}) {
  const { trip, expenses } = await loadTripContext(tripId, filter);

  return trip.destinations.map((dest) => {
    const destExpenses = expenses.filter((e) => e.destinationId === dest.id);
    const totalPaise = destExpenses.reduce((s, e) => s + e.amountPaise, 0);

    const catMap = new Map<string, { categoryId: string; name: string; color: string; totalPaise: number }>();
    const dayMap = new Map<string, { date: string; totalPaise: number }>();

    for (const exp of destExpenses) {
      const cat = catMap.get(exp.categoryId) || {
        categoryId: exp.categoryId,
        name: exp.category.name,
        color: exp.category.color,
        totalPaise: 0,
      };
      cat.totalPaise += exp.amountPaise;
      catMap.set(exp.categoryId, cat);

      const dKey = getDateKey(exp.expenseDate);
      const d = dayMap.get(dKey) || { date: dKey, totalPaise: 0 };
      d.totalPaise += exp.amountPaise;
      dayMap.set(dKey, d);
    }

    return {
      ...dest,
      totalPaise,
      expenseCount: destExpenses.length,
      categoryBreakdown: Array.from(catMap.values()).sort((a, b) => b.totalPaise - a.totalPaise),
      dailyBreakdown: Array.from(dayMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    };
  });
}
