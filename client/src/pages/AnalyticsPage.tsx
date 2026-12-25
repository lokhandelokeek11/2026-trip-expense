import React, { useCallback, useEffect, useState } from "react";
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
  Legend,
} from "recharts";
import { Sparkles, Filter } from "lucide-react";
import { useTrip } from "@/context/TripContext";
import { apiRequest } from "@/lib/api";
import { formatDateIN, formatINR, formatPaymentMode } from "@/lib/utils";
import { OverviewAnalytics } from "@/types";
import { Card, CardContent, CardHeader, CardTitle, Input, Select, Skeleton, Button } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";

export function AnalyticsPage() {
  const { activeTrip, destinations, families, members, categories } = useTrip();
  const { showToast } = useToast();

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [destinationId, setDestinationId] = useState("");
  const [familyId, setFamilyId] = useState("");
  const [memberId, setMemberId] = useState("");
  const [categoryId, setCategoryId] = useState("");

  const [data, setData] = useState<OverviewAnalytics | null>(null);
  const [individualTotals, setIndividualTotals] = useState<Array<{ name: string; totalPaise: number }>>([]);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    if (!activeTrip) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ tripId: activeTrip.id });
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      if (destinationId) params.set("destinationId", destinationId);
      if (familyId) params.set("familyId", familyId);
      if (memberId) params.set("memberId", memberId);
      if (categoryId) params.set("categoryId", categoryId);

      const [ovRes, indRes] = await Promise.all([
        apiRequest<OverviewAnalytics>(`/analytics/overview?${params.toString()}`),
        apiRequest<Array<{ name: string; totalPaise: number }>>(`/analytics/individuals?${params.toString()}`),
      ]);
      setData(ovRes.data);
      setIndividualTotals(indRes.data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed loading analytics", "error");
    } finally {
      setLoading(false);
    }
  }, [activeTrip, dateFrom, dateTo, destinationId, familyId, memberId, categoryId]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const clearFilters = () => {
    setDateFrom("");
    setDateTo("");
    setDestinationId("");
    setFamilyId("");
    setMemberId("");
    setCategoryId("");
  };

  if (loading && !data) {
    return <Skeleton className="h-96 w-full" />;
  }

  if (!data) return null;

  const { insights } = data;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="font-heading text-xl sm:text-2xl font-bold">Categories & Trip Analytics</h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Interactive charts, spending insights, and filtered financial breakdowns.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={clearFilters}>
          Reset Filters
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <Filter className="h-3.5 w-3.5" /> Analytics Scope Filters
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            <Select value={destinationId} onChange={(e) => setDestinationId(e.target.value)}>
              <option value="">All Destinations</option>
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </Select>
            <Select value={familyId} onChange={(e) => setFamilyId(e.target.value)}>
              <option value="">All Families</option>
              {families.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </Select>
            <Select value={memberId} onChange={(e) => setMemberId(e.target.value)}>
              <option value="">All Members</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </Select>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Insights Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: "Most Expensive Day",
            value: insights.mostExpensiveDay ? formatINR(insights.mostExpensiveDay.totalPaise) : "—",
            sub: insights.mostExpensiveDay ? formatDateIN(insights.mostExpensiveDay.date) : "",
          },
          {
            label: "Top Destination",
            value: insights.mostExpensiveDestination?.name || "—",
            sub: insights.mostExpensiveDestination ? formatINR(insights.mostExpensiveDestination.totalPaise) : "",
          },
          {
            label: "Highest Category",
            value: insights.highestCategory?.name || "—",
            sub: insights.highestCategory ? formatINR(insights.highestCategory.totalPaise) : "",
          },
          {
            label: "Avg Daily Expense",
            value: formatINR(insights.avgDailyPaise),
            sub: `${data.trip.totalDays} days`,
          },
          {
            label: "Avg Food / Person",
            value: formatINR(insights.avgFoodPerPersonPaise),
            sub: "Food & Beverages",
          },
          {
            label: "Avg Transport / Person",
            value: formatINR(insights.avgTransportPerPersonPaise),
            sub: "Fuel, Tolls & Cabs",
          },
          {
            label: "Total Hotel Spend",
            value: formatINR(insights.totalHotelPaise),
            sub: "Accommodation",
          },
          {
            label: "Highest Individual Share",
            value: insights.highestIndividual ? formatINR(insights.highestIndividual.totalPaise) : "—",
            sub: insights.highestIndividual?.name || "",
          },
        ].map((ins, i) => (
          <Card key={i}>
            <CardContent className="p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <Sparkles className="h-3 w-3 text-emerald-600" />
                {ins.label}
              </div>
              <div className="font-heading text-base sm:text-lg font-bold mt-1 truncate">
                {ins.value}
              </div>
              <div className="text-xs text-muted-foreground truncate">{ins.sub}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* 8 Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle>1. Category Expenditure Share</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.categoryBreakdown.map((c) => ({
                    name: c.name,
                    value: Math.round(c.totalPaise / 100),
                    color: c.color,
                  }))}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={50}
                  outerRadius={82}
                >
                  {data.categoryBreakdown.map((c, idx) => (
                    <Cell key={idx} fill={c.color} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>2. Daily Expenditure</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.dailyBreakdown.map((d) => ({
                  name: `Day ${d.dayNumber || "-"}`,
                  amount: Math.round(d.totalPaise / 100),
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                <Bar dataKey="amount" fill="#0f4c3a" radius={[6, 6, 0, 0]} name="INR" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>3. Family Comparison</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.familyBreakdown.map((f) => ({
                  name: f.code || f.familyName.split(" ")[0],
                  Total: Math.round(f.totalPaise / 100),
                  PerMember: Math.round(f.avgPerMemberPaise / 100),
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" fontSize={12} />
                <YAxis fontSize={11} />
                <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                <Legend />
                <Bar dataKey="Total" fill="#059669" radius={[6, 6, 0, 0]} />
                <Bar dataKey="PerMember" fill="#0284c7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>4. Individual Expenditure</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={individualTotals.map((m) => ({
                  name: m.name.split(" ")[0],
                  amount: Math.round(m.totalPaise / 100),
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                <Bar dataKey="amount" fill="#0ea5e9" radius={[6, 6, 0, 0]} name="INR" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>5. Destination-Wise Spend</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.destinationBreakdown.map((d) => ({
                  name: d.name,
                  amount: Math.round(d.totalPaise / 100),
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                <Bar dataKey="amount" fill="#7c3aed" radius={[6, 6, 0, 0]} name="INR" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>6. Food Subcategory Breakdown</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.foodBreakdown.map((f) => ({
                  name: f.name,
                  amount: Math.round(f.totalPaise / 100),
                }))}
                layout="vertical"
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" fontSize={11} />
                <YAxis dataKey="name" type="category" width={100} fontSize={11} />
                <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                <Bar dataKey="amount" fill="#15803d" radius={[0, 6, 6, 0]} name="INR" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>7. Payment Mode Breakdown</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.paymentModeBreakdown.map((p) => ({
                  name: formatPaymentMode(p.paymentMode),
                  amount: Math.round(p.totalPaise / 100),
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                <Bar dataKey="amount" fill="#d97706" radius={[6, 6, 0, 0]} name="INR" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>8. Budget vs Actual</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.budgetVsActual
                  .filter((b) => b.categoryId !== null)
                  .map((b) => ({
                    name: b.name.split(" ")[0],
                    Budget: Math.round(b.allocatedPaise / 100),
                    Actual: Math.round(b.actualPaise / 100),
                  }))}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip formatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
                <Legend />
                <Bar dataKey="Budget" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Actual" fill="#0f4c3a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
