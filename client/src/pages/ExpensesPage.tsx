import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  FileText,
  Upload,
  RefreshCw,
  WifiOff,
  CheckCircle2,
  AlertCircle,
  Clock,
  ReceiptText,
} from "lucide-react";
import { Expense, PaymentMode } from "@/types";
import { AddCategoryModal } from "@/components/expenses/AddCategoryModal";
import { useAuth } from "@/context/AuthContext";
import { useTrip } from "@/context/TripContext";
import { apiRequest, getAuthorizedFileUrl } from "@/lib/api";
import { clearSyncedQueueItems, removeQueueItem } from "@/lib/syncEngine";
import {
  formatDateIN,
  formatINR,
  formatPaymentMode,
  formatSharingType,
} from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Select,
  Skeleton,
} from "@/components/ui/primitives";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";

export function ExpensesPage() {
  const { isAdmin } = useAuth();
  const {
    activeTrip,
    destinations,
    categories,
    families,
    members,
    queueItems,
    isOnline,
    syncing,
    runSync,
    refreshAll,
    refreshQueue,
  } = useTrip();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [destinationId, setDestinationId] = useState(searchParams.get("destinationId") || "");
  const [categoryId, setCategoryId] = useState(searchParams.get("categoryId") || "");
  const [familyId, setFamilyId] = useState(searchParams.get("familyId") || "");
  const [memberId, setMemberId] = useState("");
  const [paymentMode, setPaymentMode] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);

  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  const loadExpenses = useCallback(async () => {
    if (!activeTrip) return;
    if (!navigator.onLine) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const params = new URLSearchParams({ tripId: activeTrip.id, limit: "200" });
      if (search.trim()) params.set("search", search.trim());
      if (destinationId) params.set("destinationId", destinationId);
      if (categoryId) params.set("categoryId", categoryId);
      if (familyId) params.set("familyId", familyId);
      if (memberId) params.set("memberId", memberId);
      if (paymentMode) params.set("paymentMode", paymentMode);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);

      const res = await apiRequest<Expense[]>(`/expenses?${params.toString()}`);
      setExpenses(res.data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed loading expenses", "error");
    } finally {
      setLoading(false);
    }
  }, [activeTrip, search, destinationId, categoryId, familyId, memberId, paymentMode, dateFrom, dateTo]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/expenses/${deleteTarget.id}`, { method: "DELETE" });
      showToast("Expense deleted and audit log recorded");
      setDeleteTarget(null);
      setSelectedExpense(null);
      await loadExpenses();
      await refreshAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Delete failed", "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleUploadReceipt = async (expenseId: string, file: File) => {
    setUploadingReceipt(true);
    try {
      const fd = new FormData();
      fd.append("receipt", file);
      await apiRequest(`/expenses/${expenseId}/receipts`, {
        method: "POST",
        body: fd,
      });
      showToast("Receipt uploaded");
      const refreshed = await apiRequest<Expense>(`/expenses/${expenseId}`);
      setSelectedExpense(refreshed.data);
      await loadExpenses();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Upload failed", "error");
    } finally {
      setUploadingReceipt(false);
    }
  };

  const selectedDestination = destinations.find((d) => d.id === destinationId);
  const selectedCategory = categories.find((c) => c.id === categoryId);
  const selectedFamily = families.find((f) => f.id === familyId);
  const selectedMember = members.find((m) => m.id === memberId);
  const hasActiveFilters = Boolean(
    search.trim() || destinationId || categoryId || familyId || memberId || paymentMode || dateFrom || dateTo
  );

  const expenseSharePaise = (expense: Expense) => {
    if (memberId) {
      return expense.splits.find((split) => split.memberId === memberId)?.allocatedAmountPaise || 0;
    }
    if (familyId) {
      return expense.splits
        .filter((split) => split.familyId === familyId)
        .reduce((sum, split) => sum + split.allocatedAmountPaise, 0);
    }
    return expense.amountPaise;
  };

  const totalFilteredPaise = expenses.reduce((sum, expense) => sum + expenseSharePaise(expense), 0);
  const categoryBreakdown = Object.values(
    expenses.reduce<Record<string, { name: string; totalPaise: number; count: number }>>((acc, expense) => {
      const key = expense.category.id;
      if (!acc[key]) acc[key] = { name: expense.category.name, totalPaise: 0, count: 0 };
      acc[key].totalPaise += expenseSharePaise(expense);
      acc[key].count += 1;
      return acc;
    }, {})
  ).sort((a, b) => b.totalPaise - a.totalPaise);

  const destinationBreakdown = Object.values(
    expenses.reduce<Record<string, { name: string; totalPaise: number; count: number }>>((acc, expense) => {
      const key = expense.destination.id;
      if (!acc[key]) acc[key] = { name: expense.destination.name, totalPaise: 0, count: 0 };
      acc[key].totalPaise += expenseSharePaise(expense);
      acc[key].count += 1;
      return acc;
    }, {})
  ).sort((a, b) => b.totalPaise - a.totalPaise);

  const familyBreakdown = Object.values(
    expenses.reduce<Record<string, { name: string; totalPaise: number }>>((acc, expense) => {
      for (const split of expense.splits) {
        if (familyId && split.familyId !== familyId) continue;
        if (memberId && split.memberId !== memberId) continue;
        const key = split.familyId;
        if (!acc[key]) acc[key] = { name: split.family.name, totalPaise: 0 };
        acc[key].totalPaise += split.allocatedAmountPaise;
      }
      return acc;
    }, {})
  ).sort((a, b) => b.totalPaise - a.totalPaise);

  const filterTitle = selectedDestination
    ? `Spent in ${selectedDestination.name}`
    : selectedMember
      ? `${selectedMember.name}'s share`
      : selectedFamily
        ? `${selectedFamily.name} share`
        : selectedCategory
          ? `Spent on ${selectedCategory.name}`
          : "Total spent";

  const activeFilterLabels = [
    selectedDestination?.name,
    selectedCategory?.name,
    selectedFamily?.name,
    selectedMember?.name,
    paymentMode ? formatPaymentMode(paymentMode) : "",
    dateFrom ? `From ${dateFrom}` : "",
    dateTo ? `To ${dateTo}` : "",
    search.trim() ? `Search: ${search.trim()}` : "",
  ].filter(Boolean);

  const clearFilters = () => {
    setSearch("");
    setDestinationId("");
    setCategoryId("");
    setFamilyId("");
    setMemberId("");
    setPaymentMode("");
    setDateFrom("");
    setDateTo("");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-xl sm:text-2xl font-bold">Expense Ledger</h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            {expenses.length} {expenses.length === 1 ? "expense" : "expenses"}
            {hasActiveFilters ? " matching the current filters" : " recorded"}
          </p>
        </div>

        {isAdmin && (
          <Button onClick={() => navigate("/expenses/new")}>
            <Plus className="h-4 w-4" />
            Add Expense
          </Button>
        )}
      </div>

      {/* Offline Queue Panel */}
      {queueItems.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/60 dark:bg-amber-950/20">
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <WifiOff className="h-4 w-4 text-amber-600" />
                Offline Expense Sync Queue ({queueItems.length})
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await clearSyncedQueueItems();
                    await refreshQueue();
                  }}
                >
                  Clear Synced
                </Button>
                <Button
                  size="sm"
                  disabled={!isOnline || syncing}
                  onClick={async () => {
                    const res = await runSync();
                    await loadExpenses();
                    showToast(`Synced ${res.syncedCount}, Failed ${res.failedCount}`);
                  }}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                  Sync Pending
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              {queueItems.map((item) => (
                <div
                  key={item.clientId}
                  className="flex items-center justify-between gap-3 rounded-xl bg-card border border-border px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{item.title}</div>
                    <div className="text-muted-foreground">
                      {formatINR(item.amountPaise)} • {formatDateIN(item.expenseDate)}
                      {item.errorMessage && (
                        <span className="text-red-600 ml-2">({item.errorMessage})</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.status === "SYNCED" ? (
                      <Badge variant="success">
                        <CheckCircle2 className="h-3 w-3" /> Synced
                      </Badge>
                    ) : item.status === "SYNC_FAILED" ? (
                      <Badge variant="danger">
                        <AlertCircle className="h-3 w-3" /> Sync Failed
                      </Badge>
                    ) : (
                      <Badge variant="warning">
                        <Clock className="h-3 w-3" /> Pending Sync
                      </Badge>
                    )}
                    {item.status === "SYNC_FAILED" && (
                      <button
                        onClick={async () => {
                          await removeQueueItem(item.clientId);
                          await refreshQueue();
                        }}
                        className="text-red-600 hover:underline"
                      >
                        Discard
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Search & Filters */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative sm:col-span-2 lg:col-span-1">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search title, vendor, notes..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <Select value={destinationId} onChange={(e) => setDestinationId(e.target.value)}>
              <option value="">All Destinations</option>
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>

            <div className="flex gap-2">
              <Select
                className="flex-1"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              {isAdmin && (
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  onClick={() => setCategoryModalOpen(true)}
                >
                  <Plus className="h-4 w-4" />
                  Category
                </Button>
              )}
            </div>

            <Select value={familyId} onChange={(e) => setFamilyId(e.target.value)}>
              <option value="">All Families</option>
              {families.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Select value={memberId} onChange={(e) => setMemberId(e.target.value)}>
              <option value="">All Travellers</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
            <Select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
              <option value="">All Payment Modes</option>
              {(
                [
                  ["UPI", "UPI"],
                  ["CASH", "Cash"],
                  ["CREDIT_CARD", "Credit Card"],
                  ["DEBIT_CARD", "Debit Card"],
                  ["ONLINE_TRANSFER", "Online Transfer"],
                  ["OTHER", "Other"],
                ] as Array<[PaymentMode, string]>
              ).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">From date</span>
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="From date"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">To date</span>
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="To date"
              />
            </label>
          </div>

          {hasActiveFilters && (
            <div className="flex justify-end">
              <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/20">
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {filterTitle}
              </div>
              <div className="font-heading text-2xl font-bold text-[#0f4c3a] dark:text-emerald-400">
                {formatINR(totalFilteredPaise)}
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                {expenses.length} {expenses.length === 1 ? "bill" : "bills"}
                {familyId || memberId ? " • showing the selected share, not the full bill" : ""}
              </div>
            </div>
            {activeFilterLabels.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activeFilterLabels.map((label) => (
                  <Badge key={label} variant="success">
                    {label}
                  </Badge>
                ))}
              </div>
            )}
          </div>
          {!destinationId && destinationBreakdown.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                By place
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {destinationBreakdown.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2 text-xs"
                  >
                    <span>
                      {item.name}
                      <span className="text-muted-foreground"> • {item.count}</span>
                    </span>
                    <span className="font-semibold">{formatINR(item.totalPaise)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {categoryBreakdown.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                By category
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {categoryBreakdown.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2 text-xs"
                  >
                    <span>
                      {item.name}
                      <span className="text-muted-foreground"> • {item.count}</span>
                    </span>
                    <span className="font-semibold">{formatINR(item.totalPaise)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {!familyId && !memberId && familyBreakdown.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                By family share
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {familyBreakdown.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2 text-xs"
                  >
                    <span>{item.name}</span>
                    <span className="font-semibold">{formatINR(item.totalPaise)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Expense List */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : expenses.length === 0 ? (
        <EmptyState
          icon={<ReceiptText className="h-6 w-6" />}
          title="No expenses match these filters"
          description="Try clearing your filters or record a new trip expense."
          action={
            isAdmin && (
              <Button onClick={() => navigate("/expenses/new")}>
                <Plus className="h-4 w-4" /> Add Expense
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-2.5">
          {expenses.map((exp) => (
            <Card
              key={exp.id}
              className="cursor-pointer hover:border-emerald-400 transition-colors"
              onClick={() => setSelectedExpense(exp)}
            >
              <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-heading font-semibold text-sm sm:text-base truncate">
                      {exp.title}
                    </span>
                    <Badge variant="outline">{exp.category.name}</Badge>
                    {exp.subcategory && (
                      <Badge variant="default">{exp.subcategory.name}</Badge>
                    )}
                    {exp.receipts.length > 0 && (
                      <Badge variant="success">
                        <FileText className="h-3 w-3" /> {exp.receipts.length} Receipt
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-2">
                    <span>{formatDateIN(exp.expenseDate)}</span>
                    <span>•</span>
                    <span>{exp.destination.name}</span>
                    <span>•</span>
                    <span>{formatSharingType(exp.sharingType)} ({exp.splits.length} members)</span>
                    <span>•</span>
                    <span>{formatPaymentMode(exp.paymentMode)}</span>
                    {exp.vendorName && (
                      <>
                        <span>•</span>
                        <span>{exp.vendorName}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="text-left sm:text-right">
                    <div className="font-heading text-base sm:text-lg font-bold text-[#0f4c3a] dark:text-emerald-400">
                      {formatINR(expenseSharePaise(exp))}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {familyId || memberId
                        ? `Bill ${formatINR(exp.amountPaise)} • Paid by ${exp.paidByUser?.name || "Family lead"}`
                        : `Paid by ${exp.paidByUser?.name || "Family lead"}`}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Expense Details Modal */}
      <Modal
        open={Boolean(selectedExpense)}
        onClose={() => setSelectedExpense(null)}
        title={selectedExpense?.title || "Expense Details"}
        subtitle={
          selectedExpense
            ? `${formatDateIN(selectedExpense.expenseDate)} • ${selectedExpense.destination.name}`
            : ""
        }
        maxWidth="max-w-xl"
      >
        {selectedExpense && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-4">
              <div>
                <div className="text-xs text-muted-foreground">Total Central Payment</div>
                <div className="font-heading text-2xl font-bold text-[#0f4c3a] dark:text-emerald-400">
                  {formatINR(selectedExpense.amountPaise)}
                </div>
              </div>
              <div className="text-right text-xs space-y-1">
                <Badge variant="success">{formatSharingType(selectedExpense.sharingType)}</Badge>
                <div className="text-muted-foreground">
                  {formatPaymentMode(selectedExpense.paymentMode)}
                </div>
              </div>
            </div>

            {selectedExpense.description && (
              <p className="text-sm text-muted-foreground">{selectedExpense.description}</p>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-border p-3">
                <div className="text-muted-foreground">Category</div>
                <div className="font-semibold mt-0.5">
                  {selectedExpense.category.name}
                  {selectedExpense.subcategory ? ` / ${selectedExpense.subcategory.name}` : ""}
                </div>
              </div>
              <div className="rounded-xl border border-border p-3">
                <div className="text-muted-foreground">Vendor</div>
                <div className="font-semibold mt-0.5">{selectedExpense.vendorName || "—"}</div>
              </div>
            </div>

            {/* Individual Allocations */}
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Individual Allocations ({selectedExpense.splits.length} Members)
              </div>
              <div className="max-h-52 overflow-y-auto divide-y divide-border rounded-xl border border-border">
                {selectedExpense.splits.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-medium">{s.member.name}</span>
                      <span className="text-muted-foreground ml-2">({s.family.name})</span>
                    </div>
                    <span className="font-semibold">{formatINR(s.allocatedAmountPaise)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Receipts Section */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Receipts ({selectedExpense.receipts.length})
                </span>
                {isAdmin && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-emerald-700 hover:underline">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingReceipt ? "Uploading..." : "Upload Receipt"}
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                      className="hidden"
                      disabled={uploadingReceipt}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUploadReceipt(selectedExpense.id, file);
                      }}
                    />
                  </label>
                )}
              </div>
              {selectedExpense.receipts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground text-center">
                  No receipts attached
                </div>
              ) : (
                <div className="space-y-1.5">
                  {selectedExpense.receipts.map((r) => (
                    <a
                      key={r.id}
                      href={getAuthorizedFileUrl(`/receipts/${r.id}/file`)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-xs hover:bg-muted"
                    >
                      <span className="flex items-center gap-2 font-medium truncate">
                        <FileText className="h-4 w-4 text-emerald-700 shrink-0" />
                        {r.fileName}
                      </span>
                      <span className="text-emerald-700 font-semibold shrink-0">View</span>
                    </a>
                  ))}
                </div>
              )}
            </div>

            {isAdmin && (
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const id = selectedExpense.id;
                    setSelectedExpense(null);
                    navigate(`/expenses/${id}/edit`);
                  }}
                >
                  <Edit2 className="h-3.5 w-3.5" /> Edit
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setDeleteTarget(selectedExpense)}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {activeTrip && (
        <AddCategoryModal
          open={categoryModalOpen}
          tripId={activeTrip.id}
          onClose={() => setCategoryModalOpen(false)}
          onCreated={async () => {
            await refreshAll();
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Expense?"
        description={`This will soft-delete "${deleteTarget?.title}" (${formatINR(deleteTarget?.amountPaise || 0)}) from active trip totals and record the deletion in the audit log.`}
        confirmLabel="Delete Expense"
      />
    </div>
  );
}
