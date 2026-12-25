import React, { useEffect, useMemo, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import {
  CheckCircle2,
  AlertTriangle,
  Upload,
  Users,
  UserCheck,
  Sliders,
  Layers,
  WifiOff,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Category, Expense, PaymentMode, SharingType } from "@/types";
import { useTrip } from "@/context/TripContext";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";
import { AddCategoryModal } from "@/components/expenses/AddCategoryModal";
import { queueOfflineExpense } from "@/lib/syncEngine";
import {
  allocateEvenlyPaise,
  formatINR,
  paiseToRupeesInput,
  parseRupeesToPaise,
} from "@/lib/utils";
import { Button, Input, Label, Select, Textarea, Badge } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";

interface ExpenseFormProps {
  existingExpense?: Expense | null;
  onSuccess?: () => void;
  onCancel?: () => void;
}

const PAYMENT_MODES: Array<{ value: PaymentMode; label: string }> = [
  { value: "UPI", label: "UPI" },
  { value: "CASH", label: "Cash" },
  { value: "CREDIT_CARD", label: "Credit Card" },
  { value: "DEBIT_CARD", label: "Debit Card" },
  { value: "ONLINE_TRANSFER", label: "Online Transfer" },
  { value: "OTHER", label: "Other" },
];

export function ExpenseForm({ existingExpense, onSuccess, onCancel }: ExpenseFormProps) {
  const {
    activeTrip,
    families,
    members,
    destinations,
    categories,
    isOnline,
    refreshAll,
    refreshQueue,
  } = useTrip();
  const { isAdmin } = useAuth();
  const { showToast } = useToast();
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);

  const isEditing = Boolean(existingExpense);

  const [title, setTitle] = useState(existingExpense?.title || "");
  const [amountStr, setAmountStr] = useState(
    existingExpense ? paiseToRupeesInput(existingExpense.amountPaise) : ""
  );
  const [expenseDate, setExpenseDate] = useState(
    existingExpense
      ? existingExpense.expenseDate.slice(0, 10)
      : activeTrip?.startDate.slice(0, 10) || new Date().toISOString().slice(0, 10)
  );
  const [expenseTime, setExpenseTime] = useState(existingExpense?.expenseTime || "");
  const [destinationId, setDestinationId] = useState(
    existingExpense?.destinationId || destinations[0]?.id || ""
  );
  const [categoryId, setCategoryId] = useState(
    existingExpense?.categoryId || categories[0]?.id || ""
  );
  const [subcategoryId, setSubcategoryId] = useState(existingExpense?.subcategoryId || "");
  const [sharingType, setSharingType] = useState<SharingType>(
    existingExpense?.sharingType || "ALL_MEMBERS"
  );
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(
    existingExpense?.paymentMode || "UPI"
  );
  const [vendorName, setVendorName] = useState(existingExpense?.vendorName || "");
  const [description, setDescription] = useState(existingExpense?.description || "");
  const [notes, setNotes] = useState(existingExpense?.notes || "");
  const [tagsInput, setTagsInput] = useState((existingExpense?.tags || []).join(", "));
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [showOptional, setShowOptional] = useState(Boolean(existingExpense));
  const [submitting, setSubmitting] = useState(false);

  // Sharing state
  const [selectedFamilyIds, setSelectedFamilyIds] = useState<string[]>(
    existingExpense?.selectedFamilyIds?.length
      ? existingExpense.selectedFamilyIds
      : families.map((f) => f.id)
  );
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>(
    existingExpense?.sharingType === "SELECTED_MEMBERS"
      ? existingExpense.splits.map((s) => s.memberId)
      : members.map((m) => m.id)
  );
  const [customInputs, setCustomInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (existingExpense?.sharingType === "CUSTOM_SPLIT") {
      for (const s of existingExpense.splits) {
        map[s.memberId] = paiseToRupeesInput(s.allocatedAmountPaise);
      }
    }
    return map;
  });

  const destinationForDate = (date: string) =>
    destinations.find((dest) => {
      const from = dest.arrivalDate.slice(0, 10);
      const to = dest.departureDate.slice(0, 10);
      return from <= date && date <= to;
    });

  // Ensure default selections populate once context loads
  useEffect(() => {
    if (!destinationId && destinations.length > 0) {
      setDestinationId(destinationForDate(expenseDate)?.id || destinations[0].id);
    }
  }, [destinations, destinationId, expenseDate]);

  useEffect(() => {
    if (!categoryId && categories.length > 0) {
      setCategoryId(categories[0].id);
      if (categories[0].subcategories.length > 0 && !subcategoryId) {
        setSubcategoryId(categories[0].subcategories[0].id);
      }
    }
  }, [categories, categoryId, subcategoryId]);

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === categoryId),
    [categories, categoryId]
  );

  const availableSubcategories = activeCategory?.subcategories || [];

  // Reset subcategory when main category changes
  const handleCategoryChange = (newCatId: string) => {
    setCategoryId(newCatId);
    const cat = categories.find((c) => c.id === newCatId);
    setSubcategoryId(cat?.subcategories[0]?.id || "");
  };

  const amountPaise = useMemo(() => parseRupeesToPaise(amountStr), [amountStr]);

  // Live allocation preview engine (exact integer paise matching server splitEngine.ts)
  const preview = useMemo(() => {
    const activeMembers = members
      .filter((m) => m.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));

    let memberAllocations: Array<{ memberId: string; familyId: string; paise: number }> = [];
    let isValid = amountPaise > 0;
    let validationMsg = "";

    if (amountPaise <= 0) {
      return {
        isValid: false,
        validationMsg: "Enter a valid expense amount above ₹0",
        selectedCount: 0,
        perPersonPaise: 0,
        familyTotals: families.map((f) => ({ id: f.id, name: f.name, paise: 0 })),
        customSumPaise: 0,
        memberAllocations: [],
      };
    }

    if (sharingType === "ALL_MEMBERS") {
      const allocs = allocateEvenlyPaise(amountPaise, activeMembers.length);
      memberAllocations = activeMembers.map((m, i) => ({
        memberId: m.id,
        familyId: m.familyId,
        paise: allocs[i] || 0,
      }));
    } else if (sharingType === "FAMILY_WISE") {
      const famSet = new Set(selectedFamilyIds);
      const chosen = activeMembers.filter((m) => famSet.has(m.familyId));
      if (chosen.length === 0) {
        isValid = false;
        validationMsg = "Select at least one family";
      } else {
        const allocs = allocateEvenlyPaise(amountPaise, chosen.length);
        memberAllocations = chosen.map((m, i) => ({
          memberId: m.id,
          familyId: m.familyId,
          paise: allocs[i] || 0,
        }));
      }
    } else if (sharingType === "SELECTED_MEMBERS") {
      const memSet = new Set(selectedMemberIds);
      const chosen = activeMembers.filter((m) => memSet.has(m.id));
      if (chosen.length === 0) {
        isValid = false;
        validationMsg = "Select at least one member";
      } else {
        const allocs = allocateEvenlyPaise(amountPaise, chosen.length);
        memberAllocations = chosen.map((m, i) => ({
          memberId: m.id,
          familyId: m.familyId,
          paise: allocs[i] || 0,
        }));
      }
    } else if (sharingType === "CUSTOM_SPLIT") {
      let sum = 0;
      memberAllocations = activeMembers.map((m) => {
        const val = parseRupeesToPaise(customInputs[m.id] || "0");
        sum += val;
        return { memberId: m.id, familyId: m.familyId, paise: val };
      });
      if (sum !== amountPaise) {
        isValid = false;
        const diff = amountPaise - sum;
        validationMsg =
          diff > 0
            ? `${formatINR(diff)} remaining to allocate`
            : `Over-allocated by ${formatINR(Math.abs(diff))}`;
      }
    }

    const participatingCount = memberAllocations.filter((a) => a.paise > 0).length;
    const perPersonPaise =
      sharingType === "CUSTOM_SPLIT" || participatingCount === 0
        ? 0
        : Math.round(amountPaise / participatingCount);

    const famMap = new Map<string, number>();
    for (const a of memberAllocations) {
      famMap.set(a.familyId, (famMap.get(a.familyId) || 0) + a.paise);
    }

    return {
      isValid,
      validationMsg,
      selectedCount: participatingCount,
      perPersonPaise,
      familyTotals: families.map((f) => ({
        id: f.id,
        name: f.name,
        paise: famMap.get(f.id) || 0,
      })),
      customSumPaise: memberAllocations.reduce((s, a) => s + a.paise, 0),
      memberAllocations,
    };
  }, [amountPaise, sharingType, members, families, selectedFamilyIds, selectedMemberIds, customInputs]);

  const toggleFamily = (famId: string) => {
    setSelectedFamilyIds((prev) =>
      prev.includes(famId) ? prev.filter((id) => id !== famId) : [...prev, famId]
    );
  };

  const toggleMember = (memberId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip) return;
    if (!title.trim()) {
      showToast("Please enter an expense title", "error");
      return;
    }
    if (!preview.isValid) {
      showToast(preview.validationMsg || "Check expense amount and split allocation", "error");
      return;
    }
    if (!destinationId || !categoryId) {
      showToast("Please select destination and category", "error");
      return;
    }

    const tags = tagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const basePayload = {
      tripId: activeTrip.id,
      title: title.trim(),
      description: description.trim() || undefined,
      amountPaise,
      expenseDate: `${expenseDate}T12:00:00.000Z`,
      expenseTime: expenseTime || undefined,
      destinationId,
      categoryId,
      subcategoryId: subcategoryId || null,
      sharingType,
      paymentMode,
      vendorName: vendorName.trim() || undefined,
      notes: notes.trim() || undefined,
      tags,
      selectedFamilyIds: sharingType === "FAMILY_WISE" ? selectedFamilyIds : undefined,
      selectedMemberIds: sharingType === "SELECTED_MEMBERS" ? selectedMemberIds : undefined,
      customSplits:
        sharingType === "CUSTOM_SPLIT"
          ? preview.memberAllocations.map((a) => ({
              memberId: a.memberId,
              allocatedAmountPaise: a.paise,
            }))
          : undefined,
    };

    setSubmitting(true);
    try {
      // Offline queue support (only for new expenses)
      if (!isOnline && !isEditing) {
        const clientId = uuidv4();
        await queueOfflineExpense({
          clientId,
          ...basePayload,
        });
        await refreshQueue();
        showToast("Offline: Expense queued safely & will auto-sync when online", "info");
        onSuccess?.();
        return;
      }

      if (isEditing && existingExpense) {
        await apiRequest<Expense>(`/expenses/${existingExpense.id}`, {
          method: "PATCH",
          body: JSON.stringify(basePayload),
        });
        if (receiptFile) {
          const fd = new FormData();
          fd.append("receipt", receiptFile);
          await apiRequest(`/expenses/${existingExpense.id}/receipts`, {
            method: "POST",
            body: fd,
          });
        }
        showToast("Expense updated and allocations recalculated");
      } else {
        const clientId = uuidv4();
        const created = await apiRequest<Expense>("/expenses", {
          method: "POST",
          body: JSON.stringify({ ...basePayload, clientId }),
        });
        if (receiptFile && created.data?.id) {
          const fd = new FormData();
          fd.append("receipt", receiptFile);
          await apiRequest(`/expenses/${created.data.id}/receipts`, {
            method: "POST",
            body: fd,
          });
        }
        showToast("Expense recorded and split across beneficiaries");
      }

      await refreshAll();
      onSuccess?.();
    } catch (err) {
      // If network drops mid-submit for a new expense, fall back to offline queue!
      if (!isEditing && err instanceof TypeError) {
        const clientId = uuidv4();
        await queueOfflineExpense({ clientId, ...basePayload });
        await refreshQueue();
        showToast("Connection lost: Saved to offline queue safely", "info");
        onSuccess?.();
      } else {
        showToast(err instanceof Error ? err.message : "Failed to save expense", "error");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
    <form onSubmit={handleSubmit} className="space-y-5">
      {!isOnline && !isEditing && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>
            You are offline. Saving will queue this expense locally with an idempotent ID and sync automatically once connected.
          </span>
        </div>
      )}

      {/* Primary Required Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <Label htmlFor="exp-title">Expense Title *</Label>
          <Input
            id="exp-title"
            placeholder="e.g., Group Dinner at Ooty, Highway Petrol"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </div>

        <div>
          <Label htmlFor="exp-amount">Amount (₹ INR) *</Label>
          <div className="relative">
            <span className="absolute left-3 top-2.5 text-sm font-semibold text-muted-foreground">
              ₹
            </span>
            <Input
              id="exp-amount"
              type="number"
              step="0.01"
              min="0.01"
              inputMode="decimal"
              placeholder="0.00"
              className="pl-7 text-base font-semibold"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              required
            />
          </div>
        </div>

        <div>
          <Label htmlFor="exp-date">Expense Date *</Label>
          <Input
            id="exp-date"
            type="date"
            value={expenseDate}
            onChange={(e) => {
              const nextDate = e.target.value;
              setExpenseDate(nextDate);
              const matchingDest = destinationForDate(nextDate);
              if (matchingDest) setDestinationId(matchingDest.id);
            }}
            required
          />
        </div>

        <div>
          <Label htmlFor="exp-dest">Destination *</Label>
          <Select
            id="exp-dest"
            value={destinationId}
            onChange={(e) => setDestinationId(e.target.value)}
            required
          >
            {destinations.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <Label htmlFor="exp-pay">Payment Mode</Label>
          <Select
            id="exp-pay"
            value={paymentMode}
            onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
          >
            {PAYMENT_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="exp-cat">Main Category *</Label>
            {isAdmin && activeTrip && (
              <button
                type="button"
                onClick={() => setCategoryModalOpen(true)}
                className="text-xs font-medium text-emerald-700 hover:underline"
              >
                + Add category
              </button>
            )}
          </div>
          <Select
            id="exp-cat"
            value={categoryId}
            onChange={(e) => handleCategoryChange(e.target.value)}
            required
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <Label htmlFor="exp-sub">Subcategory *</Label>
          <Select
            id="exp-sub"
            value={subcategoryId}
            onChange={(e) => setSubcategoryId(e.target.value)}
          >
            <option value="">General</option>
            {availableSubcategories.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Sharing Method Selector */}
      <div className="space-y-3 rounded-2xl border border-border bg-muted/30 p-4">
        <div className="flex items-center justify-between">
          <Label className="mb-0 text-sm font-semibold text-foreground">
            Expense Sharing Method *
          </Label>
          <Badge variant="success">Paid by signed-in family lead</Badge>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { id: "ALL_MEMBERS" as SharingType, label: "All Members", icon: Users },
            { id: "FAMILY_WISE" as SharingType, label: "Family Wise", icon: Layers },
            { id: "SELECTED_MEMBERS" as SharingType, label: "Selected", icon: UserCheck },
            { id: "CUSTOM_SPLIT" as SharingType, label: "Custom Split", icon: Sliders },
          ].map((opt) => {
            const active = sharingType === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSharingType(opt.id)}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-xs font-medium transition-all ${
                  active
                    ? "border-[#0f4c3a] bg-[#0f4c3a] text-white shadow-sm"
                    : "border-border bg-card text-foreground hover:bg-muted"
                }`}
              >
                <opt.icon className="h-4 w-4" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Method B: Family Wise */}
        {sharingType === "FAMILY_WISE" && (
          <div className="space-y-2 pt-1">
            <div className="text-xs text-muted-foreground">
              Select participating families (divided equally per member across selected families):
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {families.map((fam) => {
                const checked = selectedFamilyIds.includes(fam.id);
                return (
                  <button
                    key={fam.id}
                    type="button"
                    onClick={() => toggleFamily(fam.id)}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                      checked
                        ? "border-emerald-600 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-100"
                        : "border-border bg-card"
                    }`}
                  >
                    <div>
                      <div className="font-semibold">{fam.name}</div>
                      <div className="text-[11px] opacity-75">{fam.members.length} members</div>
                    </div>
                    <input type="checkbox" checked={checked} readOnly className="accent-[#0f4c3a]" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Method C: Selected Members */}
        {sharingType === "SELECTED_MEMBERS" && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Tap members who participated ({selectedMemberIds.length} selected):</span>
              <button
                type="button"
                className="text-emerald-700 font-medium hover:underline"
                onClick={() => setSelectedMemberIds(members.map((m) => m.id))}
              >
                Select All
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {members.map((m) => {
                const checked = selectedMemberIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleMember(m.id)}
                    className={`flex items-center justify-between rounded-xl border px-2.5 py-2 text-xs ${
                      checked
                        ? "border-emerald-600 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-100"
                        : "border-border bg-card"
                    }`}
                  >
                    <span className="truncate font-medium">{m.name}</span>
                    <input type="checkbox" checked={checked} readOnly className="accent-[#0f4c3a]" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Method D: Custom Split */}
        {sharingType === "CUSTOM_SPLIT" && (
          <div className="space-y-2 pt-1">
            <div className="text-xs text-muted-foreground">
              Enter exact rupee amount allocated to each member:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{m.name}</div>
                    <div className="text-[10px] text-muted-foreground truncate">
                      {m.family?.name}
                    </div>
                  </div>
                  <div className="relative w-28 shrink-0">
                    <span className="absolute left-2.5 top-2 text-xs text-muted-foreground">₹</span>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0"
                      className="h-8 pl-6 text-xs text-right"
                      value={customInputs[m.id] || ""}
                      onChange={(e) =>
                        setCustomInputs((prev) => ({ ...prev, [m.id]: e.target.value }))
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Live Allocation Preview */}
        <div className="rounded-xl border border-border bg-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>Live Allocation Preview</span>
            {preview.isValid ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> Reconciled
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" /> {preview.validationMsg}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-muted/60 p-2">
              <div className="text-[10px] text-muted-foreground">Total</div>
              <div className="text-sm font-bold">{formatINR(amountPaise)}</div>
            </div>
            <div className="rounded-lg bg-muted/60 p-2">
              <div className="text-[10px] text-muted-foreground">Beneficiaries</div>
              <div className="text-sm font-bold">{preview.selectedCount} members</div>
            </div>
            <div className="rounded-lg bg-muted/60 p-2">
              <div className="text-[10px] text-muted-foreground">Per Person</div>
              <div className="text-sm font-bold">
                {sharingType === "CUSTOM_SPLIT" ? "Custom" : formatINR(preview.perPersonPaise)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {preview.familyTotals.map((ft) => (
              <div
                key={ft.id}
                className="flex items-center justify-between rounded-lg border border-border px-2.5 py-1.5 text-xs"
              >
                <span className="truncate text-muted-foreground mr-2">{ft.name}</span>
                <span className="font-semibold shrink-0">{formatINR(ft.paise)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Optional Fields Toggle */}
      <div>
        <button
          type="button"
          onClick={() => setShowOptional((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-400 hover:underline"
        >
          {showOptional ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          {showOptional ? "Hide Optional Details & Receipt" : "Add Optional Details (Receipt, Vendor, Notes, Tags)"}
        </button>

        {showOptional && (
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl border border-border bg-card p-4">
            <div>
              <Label htmlFor="exp-vendor">Vendor / Shop Name</Label>
              <Input
                id="exp-vendor"
                placeholder="e.g., Saravana Bhavan, IndianOil"
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor="exp-time">Expense Time</Label>
              <Input
                id="exp-time"
                type="time"
                value={expenseTime}
                onChange={(e) => setExpenseTime(e.target.value)}
              />
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="exp-desc">Description</Label>
              <Input
                id="exp-desc"
                placeholder="Brief details about this payment"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor="exp-tags">Tags (comma-separated)</Label>
              <Input
                id="exp-tags"
                placeholder="e.g., highway, toll, breakfast"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor="exp-receipt">Receipt Upload (JPG, PNG, PDF)</Label>
              <label
                htmlFor="exp-receipt"
                className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-input px-3 text-xs text-muted-foreground hover:bg-muted"
              >
                <Upload className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {receiptFile ? receiptFile.name : "Choose receipt image or PDF"}
                </span>
                <input
                  id="exp-receipt"
                  type="file"
                  accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                  className="hidden"
                  onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="exp-notes">Notes</Label>
              <Textarea
                id="exp-notes"
                placeholder="Any extra context for trip members..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={submitting || !preview.isValid} className="w-full sm:w-auto">
          {submitting
            ? "Saving..."
            : isEditing
              ? "Update Expense"
              : !isOnline
                ? "Save to Offline Queue"
                : "Save Expense"}
        </Button>
      </div>
    </form>
    {activeTrip && (
      <AddCategoryModal
        open={categoryModalOpen}
        tripId={activeTrip.id}
        onClose={() => setCategoryModalOpen(false)}
        onCreated={async (category: Category) => {
          await refreshAll();
          setCategoryId(category.id);
          setSubcategoryId(category.subcategories?.[0]?.id || "");
        }}
      />
    )}
    </>
  );
}
