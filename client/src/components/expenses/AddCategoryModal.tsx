import React, { useState } from "react";
import { Category } from "@/types";
import { apiRequest } from "@/lib/api";
import { Button, Input, Label } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";

interface AddCategoryModalProps {
  open: boolean;
  tripId: string;
  onClose: () => void;
  onCreated: (category: Category) => Promise<void> | void;
}

export function AddCategoryModal({ open, tripId, onClose, onCreated }: AddCategoryModalProps) {
  const { showToast } = useToast();
  const [name, setName] = useState("");
  const [subcategories, setSubcategories] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await apiRequest<Category>("/categories", {
        method: "POST",
        body: JSON.stringify({
          tripId,
          name: name.trim(),
          subcategories: subcategories
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean),
        }),
      });
      showToast(`Category "${res.data.name}" added`);
      setName("");
      setSubcategories("");
      await onCreated(res.data);
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not add category", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Category"
      subtitle="Create a new expense category if the current list is not enough"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <Label htmlFor="new-category-name">Category name</Label>
          <Input
            id="new-category-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Parking, Temple, Fuel"
            required
          />
        </div>
        <div>
          <Label htmlFor="new-category-subs">Subcategories (optional, comma-separated)</Label>
          <Input
            id="new-category-subs"
            value={subcategories}
            onChange={(e) => setSubcategories(e.target.value)}
            placeholder="e.g. Hotel parking, Street parking"
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || !name.trim()}>
            {saving ? "Saving..." : "Add Category"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
