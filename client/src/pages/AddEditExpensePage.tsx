import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Expense } from "@/types";
import { apiRequest } from "@/lib/api";
import { ExpenseForm } from "@/components/expenses/ExpenseForm";
import { Button, Card, CardContent, Skeleton } from "@/components/ui/primitives";

export function AddEditExpensePage() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const [existing, setExisting] = useState<Expense | null>(null);
  const [loading, setLoading] = useState(Boolean(id));

  useEffect(() => {
    if (!id) return;
    apiRequest<Expense>(`/expenses/${id}`)
      .then((res) => setExisting(res.data))
      .finally(() => setLoading(false));
  }, [id]);

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="font-heading text-xl font-bold">
            {id ? "Edit Expense" : "Record New Expense"}
          </h1>
          <p className="text-xs text-muted-foreground">
            Recorded by the signed-in family lead • Automatic split calculation
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="p-5 sm:p-6">
          {loading ? (
            <Skeleton className="h-96 w-full" />
          ) : (
            <ExpenseForm
              existingExpense={existing}
              onSuccess={() => navigate("/expenses")}
              onCancel={() => navigate(-1)}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
