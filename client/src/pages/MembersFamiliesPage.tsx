import React, { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Users, Tag, History } from "lucide-react";
import { useTrip } from "@/context/TripContext";
import { apiRequest } from "@/lib/api";
import { formatDateIN } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
} from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";

interface ActivityLogItem {
  id: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export function MembersFamiliesPage() {
  const { activeTrip, families, members, categories, refreshAll } = useTrip();
  const { showToast } = useToast();

  const [tab, setTab] = useState<"families" | "categories" | "logs">("families");
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);

  // Family modal
  const [famModal, setFamModal] = useState(false);
  const [editFamId, setEditFamId] = useState<string | null>(null);
  const [famName, setFamName] = useState("");
  const [famCode, setFamCode] = useState("");
  const [famDesc, setFamDesc] = useState("");
  const [allowMemberExport, setAllowMemberExport] = useState(true);

  // Member modal
  const [memModal, setMemModal] = useState(false);
  const [editMemId, setEditMemId] = useState<string | null>(null);
  const [memName, setMemName] = useState("");
  const [memFamilyId, setMemFamilyId] = useState("");
  const [memEmail, setMemEmail] = useState("");
  const [memActive, setMemActive] = useState(true);

  // Category modal
  const [catModal, setCatModal] = useState(false);
  const [catName, setCatName] = useState("");
  const [catSubs, setCatSubs] = useState("");
  const [subModalCatId, setSubModalCatId] = useState<string | null>(null);
  const [subName, setSubName] = useState("");

  const loadLogs = useCallback(async () => {
    if (!activeTrip) return;
    try {
      const res = await apiRequest<ActivityLogItem[]>(
        `/trips/${activeTrip.id}/activity-logs?limit=100`
      );
      setLogs(res.data);
    } catch {
      // ignore
    }
  }, [activeTrip]);

  useEffect(() => {
    if (tab === "logs") loadLogs();
  }, [tab, loadLogs]);

  const handleSaveFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip) return;
    try {
      const payload = {
        tripId: activeTrip.id,
        name: famName,
        code: famCode || undefined,
        description: famDesc || undefined,
        allowMemberExport,
      };
      if (editFamId) {
        await apiRequest(`/families/${editFamId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast("Family updated");
      } else {
        await apiRequest("/families", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast("Family added");
      }
      setFamModal(false);
      await refreshAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed", "error");
    }
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip) return;
    try {
      const payload = {
        tripId: activeTrip.id,
        familyId: memFamilyId,
        name: memName,
        email: memEmail || null,
        isActive: memActive,
      };
      if (editMemId) {
        await apiRequest(`/members/${editMemId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast("Member updated");
      } else {
        await apiRequest("/members", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast("Member added");
      }
      setMemModal(false);
      await refreshAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed", "error");
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip) return;
    try {
      await apiRequest("/categories", {
        method: "POST",
        body: JSON.stringify({
          tripId: activeTrip.id,
          name: catName,
          subcategories: catSubs
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      showToast("Custom category created");
      setCatModal(false);
      setCatName("");
      setCatSubs("");
      await refreshAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed", "error");
    }
  };

  const handleAddSubcategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subModalCatId) return;
    try {
      await apiRequest(`/categories/${subModalCatId}/subcategories`, {
        method: "POST",
        body: JSON.stringify({ name: subName }),
      });
      showToast("Subcategory added");
      setSubModalCatId(null);
      setSubName("");
      await refreshAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed", "error");
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-heading text-xl sm:text-2xl font-bold">
          Members, Families & Categories
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Configure families, group travellers, custom expense categories, and review audit logs
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "families" as const, label: "Families & Members", icon: Users },
          { id: "categories" as const, label: "Categories & Subcategories", icon: Tag },
          { id: "logs" as const, label: "Activity Logs", icon: History },
        ].map((t) => (
          <Button
            key={t.id}
            size="sm"
            variant={tab === t.id ? "primary" : "outline"}
            onClick={() => setTab(t.id)}
          >
            <t.icon className="h-4 w-4" />
            {t.label}
          </Button>
        ))}
      </div>

      {tab === "families" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 justify-end">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setEditFamId(null);
                setFamName("");
                setFamCode("");
                setFamDesc("");
                setAllowMemberExport(true);
                setFamModal(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add Family
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setEditMemId(null);
                setMemName("");
                setMemFamilyId(families[0]?.id || "");
                setMemEmail("");
                setMemActive(true);
                setMemModal(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add Member
            </Button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {families.map((fam) => (
              <Card key={fam.id}>
                <CardHeader className="flex flex-row items-start justify-between">
                  <div>
                    <CardTitle>{fam.name}</CardTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {fam.members.length} member(s) • Export:{" "}
                      {fam.allowMemberExport ? "Enabled" : "Disabled"}
                    </p>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => {
                      setEditFamId(fam.id);
                      setFamName(fam.name);
                      setFamCode(fam.code || "");
                      setFamDesc(fam.description || "");
                      setAllowMemberExport(fam.allowMemberExport);
                      setFamModal(true);
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                </CardHeader>
                <CardContent className="divide-y divide-border">
                  {fam.members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <div className="font-medium flex items-center gap-1.5">
                          <span>{m.name}</span>
                          {m.isAdmin && <Badge variant="success">Can log expenses</Badge>}
                          {!m.isActive && <Badge variant="outline">Inactive</Badge>}
                        </div>
                        {m.email && (
                          <div className="text-[11px] text-muted-foreground">{m.email}</div>
                        )}
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => {
                          setEditMemId(m.id);
                          setMemName(m.name);
                          setMemFamilyId(m.familyId);
                          setMemEmail(m.email || "");
                          setMemActive(m.isActive);
                          setMemModal(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {tab === "categories" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setCatModal(true)}>
              <Plus className="h-4 w-4" /> Add Custom Category
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {categories.map((cat) => (
              <Card key={cat.id}>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: cat.color }}
                    />
                    <CardTitle>{cat.name}</CardTitle>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSubModalCatId(cat.id);
                      setSubName("");
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> Subcategory
                  </Button>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-1.5">
                  {cat.subcategories.map((sub) => (
                    <Badge key={sub.id} variant="default">
                      {sub.name}
                    </Badge>
                  ))}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {tab === "logs" && (
        <Card>
          <CardHeader>
            <CardTitle>Audit & Activity Logs</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {logs.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground">
                No audit entries yet.
              </div>
            ) : (
              logs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between py-2.5 gap-2 text-xs">
                  <div>
                    <Badge variant="outline" className="mr-2">
                      {log.action}
                    </Badge>
                    <span className="font-semibold">{log.actorName}</span>
                    <span className="text-muted-foreground ml-2">
                      on {log.entityType} ({log.entityId.slice(0, 8)}…)
                    </span>
                  </div>
                  <span className="text-muted-foreground">{formatDateIN(log.createdAt)}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* Family Modal */}
      <Modal
        open={famModal}
        onClose={() => setFamModal(false)}
        title={editFamId ? "Edit Family" : "Add Family"}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveFamily} className="space-y-3.5">
          <div>
            <Label>Family Name *</Label>
            <Input value={famName} onChange={(e) => setFamName(e.target.value)} required />
          </div>
          <div>
            <Label>Short Code</Label>
            <Input value={famCode} onChange={(e) => setFamCode(e.target.value)} placeholder="FAM4" />
          </div>
          <div>
            <Label>Description</Label>
            <Input value={famDesc} onChange={(e) => setFamDesc(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={allowMemberExport}
              onChange={(e) => setAllowMemberExport(e.target.checked)}
            />
            Allow family members to export their family PDF statement
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setFamModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Family</Button>
          </div>
        </form>
      </Modal>

      {/* Member Modal */}
      <Modal
        open={memModal}
        onClose={() => setMemModal(false)}
        title={editMemId ? "Edit Member" : "Add Member"}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveMember} className="space-y-3.5">
          <div>
            <Label>Member Name *</Label>
            <Input value={memName} onChange={(e) => setMemName(e.target.value)} required />
          </div>
          <div>
            <Label>Family *</Label>
            <Select value={memFamilyId} onChange={(e) => setMemFamilyId(e.target.value)} required>
              {families.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Email (optional)</Label>
            <Input type="email" value={memEmail} onChange={(e) => setMemEmail(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={memActive}
              onChange={(e) => setMemActive(e.target.checked)}
            />
            Active in trip splits
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setMemModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Member</Button>
          </div>
        </form>
      </Modal>

      {/* Category Modal */}
      <Modal
        open={catModal}
        onClose={() => setCatModal(false)}
        title="Add Custom Category"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAddCategory} className="space-y-3.5">
          <div>
            <Label>Category Name *</Label>
            <Input value={catName} onChange={(e) => setCatName(e.target.value)} required />
          </div>
          <div>
            <Label>Subcategories (comma-separated)</Label>
            <Input
              value={catSubs}
              onChange={(e) => setCatSubs(e.target.value)}
              placeholder="e.g., Spa, Boating, Guide"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCatModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Category</Button>
          </div>
        </form>
      </Modal>

      {/* Subcategory Modal */}
      <Modal
        open={Boolean(subModalCatId)}
        onClose={() => setSubModalCatId(null)}
        title="Add Subcategory"
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleAddSubcategory} className="space-y-3.5">
          <div>
            <Label>Subcategory Name *</Label>
            <Input value={subName} onChange={(e) => setSubName(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setSubModalCatId(null)}>
              Cancel
            </Button>
            <Button type="submit">Add</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
