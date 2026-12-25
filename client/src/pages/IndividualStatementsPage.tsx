import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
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
  Input,
  Select,
  Skeleton,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";

interface IndividualStatement {
  memberId: string;
  name: string;
  familyId: string;
  familyName: string;
  avatarColor: string;
  isAdmin: boolean;
  totalPaise: number;
  highlights: {
    foodPaise: number;
    transportPaise: number;
    accommodationPaise: number;
    sightseeingPaise: number;
    shoppingPaise: number;
    medicalPaise: number;
    miscPaise: number;
  };
  transactions: Array<{
    expenseId: string;
    title: string;
    expenseDate: string;
    categoryId: string;
    categoryName: string;
    subcategoryName?: string | null;
    destinationId: string;
    destinationName: string;
    totalExpensePaise: number;
    allocatedAmountPaise: number;
  }>;
}

export function IndividualStatementsPage() {
  const { activeTrip, destinations, categories } = useTrip();
  const { isAdmin, user } = useAuth();
  const { showToast } = useToast();

  const [individuals, setIndividuals] = useState<IndividualStatement[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState<string>("");
  const [loading, setLoading] = useState(true);

  const [dateFilter, setDateFilter] = useState("");
  const [destFilter, setDestFilter] = useState("");
  const [catFilter, setCatFilter] = useState("");

  const loadData = useCallback(async () => {
    if (!activeTrip) return;
    setLoading(true);
    try {
      const res = await apiRequest<IndividualStatement[]>(
        `/analytics/individuals?tripId=${activeTrip.id}`
      );
      setIndividuals(res.data);
      if (!selectedMemberId && res.data.length > 0) {
        const own = user?.memberId
          ? res.data.find((m) => m.memberId === user.memberId)
          : undefined;
        setSelectedMemberId(own?.memberId || res.data[0].memberId);
      }
    } finally {
      setLoading(false);
    }
  }, [activeTrip, selectedMemberId, user?.memberId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeMember = useMemo(
    () => individuals.find((m) => m.memberId === selectedMemberId) || null,
    [individuals, selectedMemberId]
  );

  const filteredTransactions = useMemo(() => {
    if (!activeMember) return [];
    return activeMember.transactions.filter((tx) => {
      if (dateFilter && tx.expenseDate.slice(0, 10) !== dateFilter) return false;
      if (destFilter && tx.destinationId !== destFilter) return false;
      if (catFilter && tx.categoryId !== catFilter) return false;
      return true;
    });
  }, [activeMember, dateFilter, destFilter, catFilter]);

  const filteredTotalPaise = useMemo(
    () => filteredTransactions.reduce((s, t) => s + t.allocatedAmountPaise, 0),
    [filteredTransactions]
  );

  const handleDownloadPdf = async (m: IndividualStatement) => {
    try {
      await downloadAuthenticatedFile(
        `/reports/member/${m.memberId}?format=pdf`,
        `tripledger-${m.name.toLowerCase().replace(/\s+/g, "-")}.pdf`
      );
      showToast("Individual statement downloaded");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Export failed", "error");
    }
  };

  if (loading) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-heading text-xl sm:text-2xl font-bold">Individual Statements</h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Per-traveller consumption across all 10 group members
        </p>
      </div>

      {/* Member Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {individuals.map((m) => {
          const active = m.memberId === selectedMemberId;
          return (
            <button
              key={m.memberId}
              onClick={() => setSelectedMemberId(m.memberId)}
              className={`rounded-2xl border p-3 text-left transition-all ${
                active
                  ? "border-[#0f4c3a] bg-[#0f4c3a] text-white shadow-sm"
                  : "border-border bg-card hover:border-emerald-300"
              }`}
            >
              <div className="font-medium text-xs truncate">{m.name}</div>
              <div
                className={`text-[10px] truncate ${
                  active ? "text-emerald-100" : "text-muted-foreground"
                }`}
              >
                {m.familyName}
              </div>
              <div className="font-heading text-sm font-bold mt-1.5">
                {formatINR(m.totalPaise)}
              </div>
            </button>
          );
        })}
      </div>

      {activeMember && (
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
            <div>
              <div className="flex items-center gap-2">
                <CardTitle className="text-lg">{activeMember.name}</CardTitle>
                {activeMember.isAdmin && <Badge variant="success">Can log expenses</Badge>}
              </div>
              <p className="text-xs text-muted-foreground">{activeMember.familyName}</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <div className="text-[11px] text-muted-foreground">Total Allocated</div>
                <div className="font-heading text-xl font-bold text-[#0f4c3a] dark:text-emerald-400">
                  {formatINR(activeMember.totalPaise)}
                </div>
              </div>
              {(isAdmin || user?.familyId === activeMember.familyId) && (
                <Button size="sm" onClick={() => handleDownloadPdf(activeMember)}>
                  <Download className="h-4 w-4" /> PDF
                </Button>
              )}
            </div>
          </CardHeader>

          <CardContent className="p-4 space-y-4">
            {/* Category Highlights */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {[
                { label: "Food", val: activeMember.highlights.foodPaise },
                { label: "Transport", val: activeMember.highlights.transportPaise },
                { label: "Stay", val: activeMember.highlights.accommodationPaise },
                { label: "Sightseeing", val: activeMember.highlights.sightseeingPaise },
                { label: "Shopping", val: activeMember.highlights.shoppingPaise },
                { label: "Misc", val: activeMember.highlights.miscPaise },
              ].map((h) => (
                <div key={h.label} className="rounded-xl bg-muted/50 p-2.5">
                  <div className="text-[11px] text-muted-foreground">{h.label}</div>
                  <div className="font-heading text-sm font-bold">{formatINR(h.val)}</div>
                </div>
              ))}
            </div>

            {/* Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <Input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
              />
              <Select value={destFilter} onChange={(e) => setDestFilter(e.target.value)}>
                <option value="">All Destinations</option>
                {destinations.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
              <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>

            {/* Chronological Statement List */}
            <div className="divide-y divide-border">
              {filteredTransactions.length === 0 ? (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  No matching expenses for this member.
                </div>
              ) : (
                filteredTransactions.map((tx) => (
                  <div key={tx.expenseId} className="flex items-center justify-between py-2.5 gap-3">
                    <div>
                      <div className="font-medium text-sm">{tx.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {formatDateIN(tx.expenseDate)} • {tx.destinationName} • {tx.categoryName}
                        {tx.subcategoryName ? ` (${tx.subcategoryName})` : ""}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-heading font-semibold text-sm">
                        {formatINR(tx.allocatedAmountPaise)}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        of {formatINR(tx.totalExpensePaise)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {(dateFilter || destFilter || catFilter) && (
              <div className="flex justify-between items-center border-t border-border pt-3 text-sm font-semibold">
                <span>Filtered Total ({filteredTransactions.length} items)</span>
                <span>{formatINR(filteredTotalPaise)}</span>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
