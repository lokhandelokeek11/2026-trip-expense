import React, { useState } from "react";
import { FileSpreadsheet, FileText, Download, Users, User } from "lucide-react";
import { useTrip } from "@/context/TripContext";
import { useAuth } from "@/context/AuthContext";
import { downloadAuthenticatedFile } from "@/lib/api";
import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";

export function ReportsPage() {
  const { activeTrip, families, members } = useTrip();
  const { isAdmin, user } = useAuth();
  const { showToast } = useToast();
  const [downloading, setDownloading] = useState<string | null>(null);

  const runDownload = async (key: string, path: string, filename: string) => {
    setDownloading(key);
    try {
      await downloadAuthenticatedFile(path, filename);
      showToast(`Downloaded ${filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Export failed", "error");
    } finally {
      setDownloading(null);
    }
  };

  if (!activeTrip) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-xl sm:text-2xl font-bold">Reports & Exports</h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Download reconciled PDF statements and multi-sheet Excel workbooks
        </p>
      </div>

      {/* Complete Trip Reports (Admin) */}
      {isAdmin && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="border-emerald-200 dark:border-emerald-900">
            <CardContent className="p-5 flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-700">
                  <FileText className="h-5 w-5" />
                </div>
                <h3 className="font-heading text-base font-bold">Complete Trip PDF Report</h3>
                <p className="text-xs text-muted-foreground">
                  Includes trip overview, family & individual summaries, category, destination, and
                  daily expenditure tables.
                </p>
              </div>
              <Button
                disabled={downloading === "trip-pdf"}
                onClick={() =>
                  runDownload(
                    "trip-pdf",
                    `/reports/trip?tripId=${activeTrip.id}&format=pdf`,
                    "tripledger-trip-report.pdf"
                  )
                }
              >
                <Download className="h-4 w-4" />
                {downloading === "trip-pdf" ? "Generating..." : "PDF"}
              </Button>
            </CardContent>
          </Card>

          <Card className="border-emerald-200 dark:border-emerald-900">
            <CardContent className="p-5 flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <h3 className="font-heading text-base font-bold">Complete Excel Workbook (.xlsx)</h3>
                <p className="text-xs text-muted-foreground">
                  7 reconciled sheets: Overview, All Expenses, Family Summary, Individual Summary,
                  Category Summary, Daily Summary, Destination Summary.
                </p>
              </div>
              <Button
                disabled={downloading === "trip-xlsx"}
                onClick={() =>
                  runDownload(
                    "trip-xlsx",
                    `/reports/trip?tripId=${activeTrip.id}&format=xlsx`,
                    "tripledger-trip-report.xlsx"
                  )
                }
              >
                <Download className="h-4 w-4" />
                {downloading === "trip-xlsx" ? "Generating..." : "Excel"}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Family PDF Reports */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#0f4c3a]" /> Family Statements (PDF)
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {families
            .filter((f) => isAdmin || (f.allowMemberExport && (!user?.familyId || user.familyId === f.id)))
            .map((fam) => (
              <div
                key={fam.id}
                className="flex items-center justify-between rounded-xl border border-border p-3.5"
              >
                <div>
                  <div className="font-semibold text-sm">{fam.name}</div>
                  <div className="text-xs text-muted-foreground">{fam.members.length} members</div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={downloading === `fam-${fam.id}`}
                  onClick={() =>
                    runDownload(
                      `fam-${fam.id}`,
                      `/reports/family/${fam.id}?format=pdf`,
                      `tripledger-${fam.code || "family"}.pdf`
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" /> PDF
                </Button>
              </div>
            ))}
        </CardContent>
      </Card>

      {/* Individual PDF Reports */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="h-4 w-4 text-[#0f4c3a]" /> Individual Traveller Statements (PDF)
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {members
            .filter((m) => isAdmin || user?.familyId === m.familyId)
            .map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-xl border border-border p-3"
              >
                <div className="min-w-0">
                  <div className="font-medium text-sm truncate">{m.name}</div>
                  <div className="text-[11px] text-muted-foreground truncate">
                    {m.family?.name}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={downloading === `mem-${m.id}`}
                  onClick={() =>
                    runDownload(
                      `mem-${m.id}`,
                      `/reports/member/${m.id}?format=pdf`,
                      `tripledger-${m.name.toLowerCase().replace(/\s+/g, "-")}.pdf`
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" /> PDF
                </Button>
              </div>
            ))}
        </CardContent>
      </Card>
    </div>
  );
}
