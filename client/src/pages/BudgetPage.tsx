import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Pencil, Plus, Wallet } from "lucide-react";
import { BudgetItem } from "@/types";
import { useTrip } from "@/context/TripContext";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";
import { formatINR, paiseToRupeesInput } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Label,
  Select,
} from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";

export function BudgetPage() {
  const { activeTrip, budgets, categories, refreshAll } = useTrip();
  const { isAdmin } = useAuth();
  const { showToast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [categoryId, setCategoryId] = useState<string>("");
  const [amountRupees, setAmountRupees] = useState("");
  const [thresholdPct, setThresholdPct] = useState("80");

  const openModal = (b?: BudgetItem) => {
    setCategoryId(b?.categoryId || "");
    setAmountRupees(b ? paiseToRupeesInput(b.allocatedAmountPaise) : "");
    setThresholdPct(String(b?.alertThresholdPct || 80));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip) return;
    try {
      await apiRequest("/budgets", {
        method: "POST",
        body: JSON.stringify({
          tripId: activeTrip.id,
          categoryId: categoryId || null,
          allocatedAmountRupees: amountRupees,
          alertThresholdPct: Number(thresholdPct) || 80,
        }),
      });
      showToast("Budget updated");
      setModalOpen(false);
      await refreshAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save budget", "error");
    }
  };

  const tripBudget = budgets.find((b) => b.categoryId === null);
  const categoryBudgets = budgets.filter((b) => b.categoryId !== null);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-xl sm:text-2xl font-bold">Budget Management</h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Track total trip budget and category limits with automated overspend alerts
          </p>
        </div>
        {isAdmin && (
          <Button onClick={() => openModal()}>
            <Plus className="h-4 w-4" /> Set / Update Budget
          </Button>
        )}
      </div>

      {/* Total Trip Budget Card */}
      {tripBudget && (
        <Card className="border-emerald-200 dark:border-emerald-900">
          <CardContent className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-xl bg-emerald-50 text-[#0f4c3a] flex items-center justify-center">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-heading text-lg font-bold">Total Trip Budget</h2>
                  <p className="text-xs text-muted-foreground">
                    Alert threshold at {tripBudget.alertThresholdPct}%
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {tripBudget.isOverBudget ? (
                  <Badge variant="danger">
                    <AlertTriangle className="h-3.5 w-3.5" /> Exceeded
                  </Badge>
                ) : tripBudget.isNearThreshold ? (
                  <Badge variant="warning">
                    <AlertTriangle className="h-3.5 w-3.5" /> Near Limit
                  </Badge>
                ) : (
                  <Badge variant="success">
                    <CheckCircle2 className="h-3.5 w-3.5" /> On Track
                  </Badge>
                )}
                {isAdmin && (
                  <Button size="sm" variant="outline" onClick={() => openModal(tripBudget)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-muted/50 p-3">
                <div className="text-[11px] text-muted-foreground">Allocated</div>
                <div className="font-heading font-bold text-base sm:text-lg">
                  {formatINR(tripBudget.allocatedAmountPaise)}
                </div>
              </div>
              <div className="rounded-xl bg-muted/50 p-3">
                <div className="text-[11px] text-muted-foreground">Spent</div>
                <div className="font-heading font-bold text-base sm:text-lg text-[#0f4c3a] dark:text-emerald-400">
                  {formatINR(tripBudget.spentPaise)}
                </div>
              </div>
              <div className="rounded-xl bg-muted/50 p-3">
                <div className="text-[11px] text-muted-foreground">Remaining</div>
                <div
                  className={`font-heading font-bold text-base sm:text-lg ${
                    tripBudget.remainingPaise < 0 ? "text-red-600" : ""
                  }`}
                >
                  {formatINR(tripBudget.remainingPaise)}
                </div>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-muted-foreground">Utilization</span>
                <span className="font-semibold">{tripBudget.usedPct}%</span>
              </div>
              <div className="h-3 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    tripBudget.isOverBudget
                      ? "bg-red-600"
                      : tripBudget.isNearThreshold
                        ? "bg-amber-500"
                        : "bg-[#0f4c3a]"
                  }`}
                  style={{ width: `${Math.min(100, tripBudget.usedPct)}%` }}
                />
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Category Budgets */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {categoryBudgets.map((b) => (
          <Card key={b.id}>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-heading font-semibold text-sm sm:text-base">
                    {b.category?.name || "Category"}
                  </h3>
                  <div className="text-xs text-muted-foreground">
                    {formatINR(b.spentPaise)} spent of {formatINR(b.allocatedAmountPaise)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      b.isOverBudget ? "danger" : b.isNearThreshold ? "warning" : "success"
                    }
                  >
                    {b.usedPct}%
                  </Badge>
                  {isAdmin && (
                    <Button size="icon" variant="ghost" onClick={() => openModal(b)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    b.isOverBudget
                      ? "bg-red-600"
                      : b.isNearThreshold
                        ? "bg-amber-500"
                        : "bg-emerald-600"
                  }`}
                  style={{ width: `${Math.min(100, b.usedPct)}%` }}
                />
              </div>

              <div className="flex justify-between text-xs text-muted-foreground">
                <span>
                  Remaining:{" "}
                  <strong className={b.remainingPaise < 0 ? "text-red-600" : "text-foreground"}>
                    {formatINR(b.remainingPaise)}
                  </strong>
                </span>
                {b.isOverBudget && (
                  <span className="text-red-600 font-medium">Over budget!</span>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Configure Budget"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <Label>Scope</Label>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Total Trip Budget</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Allocated Budget (₹ INR) *</Label>
            <Input
              type="number"
              min="0"
              step="1"
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              required
            />
          </div>
          <div>
            <Label>Warning Threshold (%)</Label>
            <Input
              type="number"
              min="10"
              max="100"
              value={thresholdPct}
              onChange={(e) => setThresholdPct(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Budget</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
