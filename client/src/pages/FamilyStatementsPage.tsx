import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, Users, ArrowLeft } from "lucide-react";
import { useTrip } from "@/context/TripContext";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, downloadAuthenticatedFile } from "@/lib/api";
import { formatDateIN, formatINR } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Skeleton,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";

interface FamilyAnalyticsItem {
  familyId: string;
  familyName: string;
  code?: string | null;
  description?: string | null;
  allowMemberExport: boolean;
  memberCount: number;
  totalPaise: number;
  avgPerMemberPaise: number;
  highlights: {
    foodPaise: number;
    transportPaise: number;
    accommodationPaise: number;
    sightseeingPaise: number;
    shoppingPaise: number;
    otherPaise: number;
  };
  members: Array<{ memberId: string; name: string; avatarColor: string; totalPaise: number }>;
  categoryBreakdown: Array<{ categoryId: string; name: string; color: string; totalPaise: number }>;
  destinationBreakdown: Array<{ destinationId: string; name: string; totalPaise: number }>;
  dailyBreakdown: Array<{ date: string; totalPaise: number }>;
  transactions: Array<{
    expenseId: string;
    title: string;
    expenseDate: string;
    categoryName: string;
    subcategoryName?: string | null;
    destinationName: string;
    sharingType: string;
    totalExpensePaise: number;
    familyAllocatedPaise: number;
  }>;
}

export function FamilyStatementsPage() {
  const { activeTrip } = useTrip();
  const { isAdmin, user } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [families, setFamilies] = useState<FamilyAnalyticsItem[]>([]);
  const [loading, setLoading] = useState(true);

  const selectedId = searchParams.get("id");
  const selectedFamily = families.find((f) => f.familyId === selectedId) || null;

  const loadFamilies = useCallback(async () => {
    if (!activeTrip) return;
    setLoading(true);
    try {
      const res = await apiRequest<FamilyAnalyticsItem[]>(
        `/analytics/families?tripId=${activeTrip.id}`
      );
      setFamilies(res.data);
    } finally {
      setLoading(false);
    }
  }, [activeTrip]);

  useEffect(() => {
    loadFamilies();
  }, [loadFamilies]);

  const handleDownloadPdf = async (fam: FamilyAnalyticsItem) => {
    try {
      await downloadAuthenticatedFile(
        `/reports/family/${fam.familyId}?format=pdf`,
        `tripledger-${fam.code || "family"}.pdf`
      );
      showToast("Family statement PDF downloaded");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Download failed", "error");
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-64 w-full" />
        ))}
      </div>
    );
  }

  if (selectedFamily) {
    const canExport =
      isAdmin ||
      (selectedFamily.allowMemberExport &&
        (!user?.familyId || user.familyId === selectedFamily.familyId));

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => setSearchParams({})}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="font-heading text-xl sm:text-2xl font-bold">
                {selectedFamily.familyName}
              </h1>
              <p className="text-xs text-muted-foreground">
                {selectedFamily.memberCount} members • Avg{" "}
                {formatINR(selectedFamily.avgPerMemberPaise)} per member
              </p>
            </div>
          </div>

          {canExport && (
            <Button onClick={() => handleDownloadPdf(selectedFamily)}>
              <Download className="h-4 w-4" /> Export Family PDF
            </Button>
          )}
        </div>

        {/* Summary Banner */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900">
            <CardContent className="p-4">
              <div className="text-xs text-muted-foreground">Total Family Expenditure</div>
              <div className="font-heading text-2xl font-bold text-[#0f4c3a] dark:text-emerald-300 mt-1">
                {formatINR(selectedFamily.totalPaise)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-muted-foreground">Average Per Member</div>
              <div className="font-heading text-2xl font-bold mt-1">
                {formatINR(selectedFamily.avgPerMemberPaise)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-muted-foreground">Allocated Bills</div>
              <div className="font-heading text-2xl font-bold mt-1">
                {selectedFamily.transactions.length}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Members, Categories, Destinations */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Individual Member Totals</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-border">
              {selectedFamily.members.map((m) => (
                <div key={m.memberId} className="flex items-center justify-between py-2.5 text-sm">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: m.avatarColor }}
                    />
                    <span className="font-medium">{m.name}</span>
                  </div>
                  <span className="font-semibold">{formatINR(m.totalPaise)}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Category-Wise Breakdown</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-border">
              {selectedFamily.categoryBreakdown.map((c) => (
                <div key={c.categoryId} className="flex items-center justify-between py-2.5 text-sm">
                  <span>{c.name}</span>
                  <span className="font-semibold">{formatINR(c.totalPaise)}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Destination & Day Totals</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="divide-y divide-border">
                {selectedFamily.destinationBreakdown.map((d) => (
                  <div key={d.destinationId} className="flex justify-between py-2 text-sm">
                    <span>{d.name}</span>
                    <span className="font-semibold">{formatINR(d.totalPaise)}</span>
                  </div>
                ))}
              </div>
              {selectedFamily.dailyBreakdown.length > 0 && (
                <div className="pt-2 border-t border-border">
                  <div className="text-xs font-semibold text-muted-foreground mb-1.5">
                    Day-Wise Spend
                  </div>
                  {selectedFamily.dailyBreakdown.map((day) => (
                    <div key={day.date} className="flex justify-between py-1 text-xs">
                      <span>{formatDateIN(day.date)}</span>
                      <span className="font-medium">{formatINR(day.totalPaise)}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Expense History */}
        <Card>
          <CardHeader>
            <CardTitle>Family Expense History</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {selectedFamily.transactions.map((tx) => (
              <div key={tx.expenseId} className="flex items-center justify-between py-3 gap-3">
                <div>
                  <div className="font-medium text-sm">{tx.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatDateIN(tx.expenseDate)} • {tx.destinationName} • {tx.categoryName} • Total
                    Bill {formatINR(tx.totalExpensePaise)}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-heading font-semibold text-sm text-[#0f4c3a] dark:text-emerald-400">
                    {formatINR(tx.familyAllocatedPaise)}
                  </div>
                  <div className="text-[10px] text-muted-foreground">Family Share</div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-heading text-xl sm:text-2xl font-bold">Family Statements</h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Live reconciled family totals computed from individual member expense shares
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {families.map((fam) => (
          <Card
            key={fam.familyId}
            onClick={() => setSearchParams({ id: fam.familyId })}
            className="cursor-pointer transition-all hover:border-emerald-400 hover:shadow-md"
          >
            <CardContent className="p-5 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-heading text-base font-bold">{fam.familyName}</h3>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                    <Users className="h-3.5 w-3.5" />
                    <span>{fam.memberCount} members</span>
                  </div>
                </div>
                <Badge variant="success">Statement</Badge>
              </div>

              <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 flex items-baseline justify-between">
                <div>
                  <div className="text-[11px] text-muted-foreground">Total Allocated</div>
                  <div className="font-heading text-2xl font-bold text-[#0f4c3a] dark:text-emerald-300">
                    {formatINR(fam.totalPaise)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-muted-foreground">Per Member</div>
                  <div className="text-sm font-semibold">{formatINR(fam.avgPerMemberPaise)}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { label: "Food", val: fam.highlights.foodPaise },
                  { label: "Transport", val: fam.highlights.transportPaise },
                  { label: "Accommodation", val: fam.highlights.accommodationPaise },
                  { label: "Sightseeing", val: fam.highlights.sightseeingPaise },
                  { label: "Shopping", val: fam.highlights.shoppingPaise },
                  { label: "Other", val: fam.highlights.otherPaise },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between rounded-xl bg-muted/50 px-2.5 py-1.5"
                  >
                    <span className="text-muted-foreground">{item.label}</span>
                    <span className="font-semibold">{formatINR(item.val)}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
