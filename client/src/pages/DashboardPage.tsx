import React from "react";
import { useNavigate } from "react-router-dom";
import {
  IndianRupee,
  Users,
  ReceiptText,
  CalendarDays,
  Wallet,
  MapPin,
  ArrowUpRight,
  RefreshCw,
  Clock,
} from "lucide-react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { useTrip } from "@/context/TripContext";
import { useAuth } from "@/context/AuthContext";
import { formatDateIN, formatINR, formatPaymentMode } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Skeleton,
} from "@/components/ui/primitives";

const CHART_COLORS = ["#0f4c3a", "#059669", "#0284c7", "#7c3aed", "#d97706", "#db2777", "#64748b"];

export function DashboardPage() {
  const { activeTrip, overview, destinations, queueItems, syncing, runSync, loading } = useTrip();
  const { isAdmin } = useAuth();
  const navigate = useNavigate();

  if (loading && !overview) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (!activeTrip || !overview) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-muted-foreground">
          No trip data available. Check your connection or sign in again.
        </CardContent>
      </Card>
    );
  }

  const pendingQueue = queueItems.filter((q) => q.status !== "SYNCED");
  const { summary, familyBreakdown } = overview;

  // Determine trip progress & current destination
  const now = new Date();
  const start = new Date(activeTrip.startDate);
  const end = new Date(activeTrip.endDate);
  const totalSpan = Math.max(1, end.getTime() - start.getTime());
  const elapsed = Math.min(totalSpan, Math.max(0, now.getTime() - start.getTime()));
  const tripProgressPct =
    now < start ? 0 : now > end ? 100 : Math.round((elapsed / totalSpan) * 100);

  const todayKey = now.toISOString().slice(0, 10);
  const currentDest =
    destinations.find((d) => {
      const from = d.arrivalDate.slice(0, 10);
      const to = d.departureDate.slice(0, 10);
      return from <= todayKey && todayKey <= to;
    }) || destinations[0];

  const budgetUsedPct =
    summary.totalBudgetPaise > 0
      ? Math.round((summary.totalExpenditurePaise / summary.totalBudgetPaise) * 100)
      : 0;

  const statCards = [
    {
      label: "Total Trip Expenditure",
      value: formatINR(summary.totalExpenditurePaise),
      sub: `${summary.expenseCount} recorded bills`,
      icon: IndianRupee,
      accent: "bg-emerald-50 text-[#0f4c3a] dark:bg-emerald-950/60 dark:text-emerald-300",
      onClick: () => navigate("/expenses"),
    },
    {
      label: "Avg Per Person",
      value: formatINR(summary.avgPerPersonPaise),
      sub: `Across ${overview.trip.memberCount} travellers`,
      icon: Users,
      accent: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
      onClick: () => navigate("/individuals"),
    },
    ...familyBreakdown.slice(0, 3).map((fam) => ({
      label: fam.familyName,
      value: formatINR(fam.totalPaise),
      sub: `${fam.memberCount} members • ${formatINR(fam.avgPerMemberPaise)}/person`,
      icon: Users,
      accent: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
      onClick: () => navigate(`/families?id=${fam.familyId}`),
    })),
    {
      label: "Total Expenses",
      value: String(summary.expenseCount),
      sub: "Tap to inspect ledger",
      icon: ReceiptText,
      accent: "bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300",
      onClick: () => navigate("/expenses"),
    },
    {
      label: "Avg Daily Expense",
      value: formatINR(summary.avgDailyPaise),
      sub: `${overview.trip.totalDays}-day itinerary`,
      icon: CalendarDays,
      accent: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
      onClick: () => navigate("/daily"),
    },
    {
      label: "Remaining Budget",
      value: formatINR(summary.remainingBudgetPaise),
      sub:
        summary.totalBudgetPaise > 0
          ? `${budgetUsedPct}% of ${formatINR(summary.totalBudgetPaise)} used`
          : "Tap to configure budget",
      icon: Wallet,
      accent:
        summary.remainingBudgetPaise < 0
          ? "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300"
          : "bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300",
      onClick: () => navigate("/budget"),
    },
  ];

  const categoryChartData = overview.categoryBreakdown.map((c) => ({
    name: c.name.split(" ")[0],
    fullName: c.name,
    value: Math.round(c.totalPaise / 100),
    color: c.color,
  }));

  const dailyChartData = overview.dailyBreakdown.map((d) => ({
    label: `D${d.dayNumber || "?"}`,
    date: d.date,
    amount: Math.round(d.totalPaise / 100),
  }));

  const familyChartData = familyBreakdown.map((f) => ({
    name: f.code || f.familyName.split(" ")[0],
    amount: Math.round(f.totalPaise / 100),
  }));

  const destChartData = overview.destinationBreakdown.map((d) => ({
    name: d.name,
    amount: Math.round(d.totalPaise / 100),
  }));

  const foodChartData = overview.foodBreakdown.slice(0, 6).map((f) => ({
    name: f.name,
    amount: Math.round(f.totalPaise / 100),
  }));

  const paymentChartData = overview.paymentModeBreakdown.map((p) => ({
    name: formatPaymentMode(p.paymentMode),
    amount: Math.round(p.totalPaise / 100),
  }));

  const budgetChartData = overview.budgetVsActual
    .filter((b) => b.categoryId !== null)
    .map((b) => ({
      name: b.name.split(" ")[0],
      Budget: Math.round(b.allocatedPaise / 100),
      Actual: Math.round(b.actualPaise / 100),
    }));

  return (
    <div className="space-y-6">
      {/* Offline Pending Banner */}
      {pendingQueue.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-700" />
            <span>
              <strong>{pendingQueue.length}</strong> offline expense(s) waiting to sync.
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={() => runSync()} disabled={syncing}>
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            Sync Now
          </Button>
        </div>
      )}

      {/* Top Trip Header Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0f4c3a] via-[#14532d] to-[#047857] p-5 sm:p-6 text-white shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-emerald-100">
              <MapPin className="h-3.5 w-3.5" />
              Current Stop: {currentDest?.name || "Tirupati"}
            </div>
            <h1 className="font-heading text-xl sm:text-2xl font-bold">{activeTrip.name}</h1>
            <p className="text-xs sm:text-sm text-emerald-100/90">
              {formatDateIN(activeTrip.startDate)} – {formatDateIN(activeTrip.endDate)} •{" "}
              {overview.trip.memberCount} Travellers • {overview.trip.destinationsCount} Destinations
            </p>
          </div>

          <div className="sm:text-right space-y-1.5 min-w-[190px]">
            <div className="text-xs text-emerald-100 flex sm:justify-end items-center justify-between gap-3">
              <span>Trip Progress</span>
              <span className="font-semibold">{tripProgressPct}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-300 transition-all"
                style={{ width: `${tripProgressPct}%` }}
              />
            </div>
            <div className="text-[11px] text-emerald-100/80">
              {isAdmin ? "Expense logging enabled" : "Live Read-Only Ledger"}
            </div>
          </div>
        </div>
      </div>

      {/* 8 Main Financial Cards (All Clickable!) */}
      <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {statCards.map((card, i) => (
          <Card
            key={i}
            onClick={card.onClick}
            className="cursor-pointer transition-all hover:border-emerald-400 hover:shadow-md active:scale-[0.99]"
          >
            <CardContent className="p-4 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-medium text-muted-foreground truncate">
                  {card.label}
                </div>
                <div className="font-heading text-xl font-bold tracking-tight">
                  {card.value}
                </div>
                <div className="text-[11px] text-muted-foreground truncate">{card.sub}</div>
              </div>
              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${card.accent}`}>
                <card.icon className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Primary Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Category Pie Chart */}
        <Card className="cursor-pointer" onClick={() => navigate("/analytics")}>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Category-Wise Expenditure</CardTitle>
            <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="h-64">
            {categoryChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                No expenses recorded yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryChartData}
                    dataKey="value"
                    nameKey="fullName"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={86}
                    paddingAngle={2}
                  >
                    {categoryChartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color || CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Daily Expense Bar Chart */}
        <Card className="cursor-pointer" onClick={() => navigate("/daily")}>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Daily Expenditure ({overview.trip.totalDays}-Day Timeline)</CardTitle>
            <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyChartData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                <Bar dataKey="amount" fill="#0f4c3a" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Family Comparison */}
        <Card className="cursor-pointer" onClick={() => navigate("/families")}>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Family-Wise Comparison</CardTitle>
            <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={familyChartData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                <Bar dataKey="amount" fill="#059669" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Destination Expenditure */}
        <Card className="cursor-pointer" onClick={() => navigate("/destinations")}>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Destination-Wise Expenditure</CardTitle>
            <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={destChartData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={85} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                <Bar dataKey="amount" fill="#0284c7" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Secondary Charts: Food, Payment Modes, Budget vs Actual */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Food Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="h-52">
            {foodChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                No food expenses yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={foodChartData}>
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                  <Bar dataKey="amount" fill="#16a34a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Payment Method Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="h-52">
            {paymentChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                No payments recorded yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={paymentChartData}>
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                  <Bar dataKey="amount" fill="#7c3aed" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="cursor-pointer" onClick={() => navigate("/budget")}>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Budget vs Actual</CardTitle>
            <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={budgetChartData}>
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                <Bar dataKey="Budget" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Actual" fill="#0f4c3a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Recent Transactions */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Recent Transactions</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => navigate("/expenses")}>
            View All
          </Button>
        </CardHeader>
        <CardContent className="divide-y divide-border">
          {overview.recentTransactions.length === 0 ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              No expenses recorded yet.
            </div>
          ) : (
            overview.recentTransactions.map((exp) => (
              <div
                key={exp.id}
                onClick={() => navigate("/expenses")}
                className="flex items-center justify-between gap-3 py-3 cursor-pointer hover:bg-muted/30 -mx-2 px-2 rounded-xl transition-colors"
              >
                <div className="min-w-0">
                  <div className="font-medium text-sm truncate">{exp.title}</div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                    <span>{formatDateIN(exp.expenseDate)}</span>
                    <span>•</span>
                    <span>{exp.destination.name}</span>
                    <span>•</span>
                    <Badge variant="outline" className="text-[10px] py-0">
                      {exp.category.name}
                    </Badge>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-heading font-semibold text-sm">
                    {formatINR(exp.amountPaise)}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {exp.splits.length} members
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
