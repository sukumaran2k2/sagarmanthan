import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AgGridReact } from "ag-grid-react";
import "ag-grid-community/styles/ag-grid.css";
import "ag-grid-community/styles/ag-theme-quartz.css";
import {
  Search, Filter, ChevronDown, Copy, Check, FileSpreadsheet, FileText, Loader2,
  Pencil, Trash2, ChevronLeft, ChevronRight,
} from "lucide-react";
import * as XLSX from "xlsx";
import { useNotifier, toastSuccess, toastError } from "../../../utils/notify";
import ConfirmModal from "../../../components/ConfirmModal";
import { exportExcel, exportPdf } from "./exportHelpers";
import { fetchAllLitigationData } from "../api";
import { useLitigationListStore as useStore } from "../store/caseListStore";
import { useCourtCasePermissions } from "../hooks/useCourtCasePermissions";

const BASE_PATH = "/legal/court-cases";
const ROW_OPTIONS = [10, 25, 50, 100];
const ACTIVE_STATUSES = ["Case Initiated", "Counter Affidavit Filed", "Hearing started", "Interim order Passed", "No Status"];

const COLUMNS = [
  { key: "organisation_name", label: "Organisation Name", orgOnly: true },
  { key: "case_id", label: "Case ID" },
  { key: "cnr_number", label: "CNR Number" },
  { key: "case_number", label: "Case Number" },
  { key: "domain", label: "Domain", hiddenByDefault: true },
  { key: "sub_domain", label: "Sub Domain", hiddenByDefault: true },
  { key: "caseType", label: "Case Type", hiddenByDefault: true },
  { key: "created_date", label: "Created Date", date: true, hiddenByDefault: true },
  { key: "updated_date", label: "Updated Date", date: true },
  { key: "stage", label: "Case Status", badge: true, value: (r) => r.stage || "No status" },
];

// the store hides "updated_date" by default; show it the first time this page opens in a session
let updatedDateShown = false;

const isDisposed = (r) => (r.stage || "").toLowerCase().trim() === "judgment finalized";
const stageText = (r) => r.stage || "No status";

const sanitizeCell = (value) => {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return ["=", "+", "-", "@"].some((t) => s.trim().startsWith(t)) ? `'${s}` : s;
};

function pageList(page, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set([1, 2, total - 1, total, page - 1, page, page + 1]);
  const nums = [...set].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const out = [];
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1] > 1) out.push("…");
    out.push(n);
  });
  return out;
}

const DEFAULT_COL = {
  sortable: true, filter: true, resizable: true, wrapText: true,
  wrapHeaderText: true, autoHeaderHeight: true,
  flex: 1, minWidth: 130, cellStyle: { textAlign: "center" },
};

// natural order: CO05C2 comes before CO05C10
const compare = (a, b) => String(a ?? "").localeCompare(String(b ?? ""), undefined, { numeric: true });

const cellText = (row, col) => {
  if (col.value) return col.value(row);
  const v = row[col.key];
  return col.date ? String(v ?? "").slice(0, 10) : v ?? "";
};

// blue and white look for the grid on this page only

const GRID_CSS = `
.case-grid {
  --ag-border-color: #e2e8f0;
  --ag-row-border-color: #edf1f7;
  --ag-row-border-style: solid;
  --ag-row-border-width: 1px;
  --ag-odd-row-background-color: #ffffff;
  --ag-row-hover-color: #f8fafc;
}

.case-grid .ag-root-wrapper {
  border: 0 !important;
  border-radius: 0;
  font-family: inherit !important;
}

.case-grid .ag-header,
.case-grid .ag-header-row,
.case-grid .ag-header-cell {
  background: #28408f !important;
  color: #ffffff !important;
}

.case-grid .ag-header-cell-text {
  font-family: inherit;
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: .025em;
}

.case-grid .ag-header .ag-icon {
  color: #ffffff !important;
}

.case-grid .ag-header-cell-label {
  justify-content: center;
}

.case-grid .ag-row {
  font-family: inherit;
  font-size: 12.5px;
  color: #1e293b;
  border-bottom: 1px solid #edf1f7 !important;
  border-top: 0 !important;
}

.case-grid .ag-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: inherit;
  font-weight: 500;
  line-height: 1.35;
  border-bottom: 0 !important;
}

.case-grid .ag-cell.col-sno {
  font-weight: 700;
  color: #64748b;
}

.case-grid .ag-cell.col-org {
  font-weight: 700;
  color: #0f172a;
}

.case-page,
.case-grid {
  --case-font: var(--module-report-font-family, var(--font-sans, "Google Sans", system-ui, -apple-system, sans-serif));
  --ag-font-family: var(--case-font);
}

.case-page,
.case-page button,
.case-page input,
.case-page select,
.case-grid,
.case-grid .ag-root-wrapper,
.case-grid .ag-row,
.case-grid .ag-cell,
.case-grid .ag-cell-value,
.case-grid .ag-header-cell,
.case-grid .ag-header-cell-text {
  font-family: var(--case-font) !important;
}

/* same weight and spacing as the report list */
.case-grid .ag-cell { font-weight: 600; }
.case-grid .ag-header-cell-text { letter-spacing: .05em; }
`;


const menuBtn =
  "flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50";

export default function LitigationList({ triggerNotification }) {
  const navigate = useNavigate();
  const notifier = useNotifier(triggerNotification);
  const notify = (type, message, title) => {
    try {
      if (typeof triggerNotification === "function") {
        return notifier(type === "success" ? toastSuccess(title, message) : toastError(title, message));
      }
    } catch (err) {
      console.error("notifier failed:", err);
    }
    alert(`${title}: ${message}`);
  };
  const { canView, canEdit, canRemove, userId: userID, roleId, orgId, isOrgUser } = useCourtCasePermissions();
  const roleID = Number(roleId);
  const organisationID = Number(orgId ?? 0); // ministry logins may have no organisation: send 0
  const identityMissing = !(roleID > 0) || (isOrgUser && !(organisationID > 0));

  const showOrg = ![6, 7].includes(roleID);
  const showOrgFilter = [1, 2, 3, 4, 5].includes(roleID);

  const rows = useStore((s) => s.rows);
  const loading = useStore((s) => s.loading);
  const error = useStore((s) => s.error);
  const view = useStore((s) => s.tab);
  const org = useStore((s) => s.org);
  const status = useStore((s) => s.status);
  const search = useStore((s) => s.query);
  const page = useStore((s) => s.page);
  const hidden = useStore((s) => s.hidden);
  const {
    setTab: setView, setOrg, setStatus, setQuery: setSearch, setPage, toggleColumn, load, deleteCase,
  } = useStore.getState();

  const [pageSize, setPageSize] = useState(10);
  const [menu, setMenu] = useState(null); // "cols" | "export" | null
  const [showFilters, setShowFilters] = useState(false);
  const [copied, setCopied] = useState(false);
  const [exportingAll, setExportingAll] = useState(false);
  const barRef = useRef(null);

  useEffect(() => {
    if (!canView) return;
    if (identityMissing) {
      useStore.setState({ rows: [], loading: false, error: "Your login has no role or organisation. Please sign in again." });
      return;
    }

    load(roleID, organisationID);
  }, [load, canView, identityMissing, roleID, organisationID]);

  useEffect(() => {
    if (updatedDateShown) return;
    updatedDateShown = true;
    if (useStore.getState().hidden.includes("updated_date")) toggleColumn("updated_date");
  }, [toggleColumn]);

  useEffect(() => {
    const h = (e) => barRef.current && !barRef.current.contains(e.target) && setMenu(null);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const orgOptions = useMemo(
    () => [...new Set(rows.map((r) => r.organisation_name).filter(Boolean))].sort(),
    [rows]
  );

  const visibleCols = useMemo(
    () => COLUMNS.filter((c) => !hidden.includes(c.key) && (showOrg || !c.orgOnly)),
    [hidden, showOrg]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (view === "active" ? isDisposed(r) : !isDisposed(r)) return false;
      if (org && r.organisation_name !== org) return false;
      if (view === "active" && status && stageText(r).toLowerCase() !== status.toLowerCase()) return false;
      if (q && !COLUMNS.some((c) => String(r[c.key] ?? "").toLowerCase().includes(q))) return false;
      return true;
    });
  }, [rows, view, org, status, search]);

  const openForm = useCallback(
    (row) => navigate(`${BASE_PATH}/input-form/litigation?edit=${encodeURIComponent(row.case_id)}`),
    [navigate]
  );

  const [pendingDelete, setPendingDelete] = useState(null); // the row
  const [deleting, setDeleting] = useState(false);
  const handleDelete = useCallback((row) => setPendingDelete(row), []);
  const confirmDelete = async () => {
    if (!canRemove) return;
    setDeleting(true);
    try {
      const ok = await deleteCase(pendingDelete.case_id, userID);
      if (!ok) {
        notify("error", `Case ${pendingDelete.case_id} could not be deleted. Please try again.`, "Delete Failed");
      } else {
        notify("success", `Case ${pendingDelete.case_id} and all its related data were deleted.`, "Case Deleted");
        setPendingDelete(null);
      }
    } finally {
      setDeleting(false);
    }
  };

  const stamp = () => new Date().toISOString().slice(0, 19).replace("T", "_").replace(/:/g, "-");

  // downloads ALL litigation data from the API (separate button, top row)
  const exportAll = async () => {
    setMenu(null);
    setExportingAll(true);
    try {
      const res = await fetchAllLitigationData(userID);
      const data = res?.data ?? res;
      const raw = Array.isArray(data) ? data : data?.data || [];

      // safety net: one row per case
      const unique = [...new Map(raw.map((r) => [r["Case ID"], r])).values()];

      // list total = Active + Disposed litigation cases
      const expected = rows.filter((r) => String(r.case_id || "").startsWith("LI")).length;
      if (expected && unique.length !== expected) {
        console.warn(`Export has ${unique.length} rows but the list has ${expected}`);
      }

      const sheet = XLSX.utils.json_to_sheet(
        unique.map((r, i) => ({
          ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sanitizeCell(v)])),
          "S No": i + 1,
        }))
      );
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, sheet, "Litigation Court Case list");
      XLSX.writeFile(wb, `Litigation Court Case list ${stamp()}.xlsx`);

      notify("success", `${unique.length} cases exported.`, "Export Complete");
    } catch (e) {
      console.error("Export failed", e);
      notify("error", "Could not export litigation data.", "Export Failed");
    } finally {
      setExportingAll(false);
    }
  };

  // exports exactly what is on screen (filters, sorting, visible columns)
  const viewTable = () => ({
    headers: ["S.No", ...visibleCols.map((c) => c.label)],
    rows: shownRows().map((r, i) => [i + 1, ...visibleCols.map((c) => cellText(r, c))]),
    fileName: `Litigation Cases ${view}`,
  });
  const exportView = () => {
    setMenu(null);
    const table = viewTable();
    try {
      exportExcel({ ...table, sheetName: "Litigation Cases" });
      notify("success", `${table.fileName}.xlsx downloaded.`, "Export Complete");
    } catch (e) {
      console.error("Excel export failed", e);
      notify("error", "Could not export to Excel. Please try again.", "Export Failed");
    }
  };
  const exportPdfFile = async () => {
    setMenu(null);
    const table = viewTable();
    try {
      await exportPdf({ ...table, title: `Litigation Cases (${view})` });
      notify("success", `${table.fileName}.pdf downloaded.`, "Export Complete");
    } catch (e) {
      console.error("PDF export failed", e);
      notify("error", "Could not export to PDF. Please try again.", "Export Failed");
    }
  };

  const copyRows = async () => {
    const { headers, rows: body } = viewTable();
    const text = [headers, ...body].map((r) => r.join("\t")).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      notify("error", "Could not copy to clipboard.", "Copy Failed");
    }
  };

  const toggleBtn = (mode, label) => (
    <button type="button" onClick={() => { setView(mode); setStatus(""); setPage(1); }}
      className={`px-4 py-2 text-sm font-semibold border border-blue-600 first:rounded-l-lg last:rounded-r-lg
        ${view === mode ? "bg-blue-600 text-white" : "bg-white text-blue-600 hover:bg-blue-50"}`}>
      {label}
    </button>
  );

  /* ---- AG Grid ---- */
  const gridApi = useRef(null);
  const restored = useRef(false); // don't overwrite the saved page before it is restored
  const [pg, setPg] = useState({ page: 0, pages: 1, total: 0, from: 0, to: 0 });
  const showGrid = !loading && !error;
  const total = showGrid ? pg.total : 0; // rows left after all filters

  useEffect(() => {
    if (showGrid) return;
    gridApi.current = null;
    restored.current = false;
  }, [showGrid]);

  // search / filters reset the saved page to 1: move the grid there too
  useEffect(() => {
    const api = gridApi.current;
    if (restored.current && api && api.paginationGetCurrentPage() !== page - 1) api.paginationGoToPage(page - 1);
  }, [page]);

  const syncPaging = (api) => {
    const size = api.paginationGetPageSize();
    const current = api.paginationGetCurrentPage();
    const count = api.paginationGetRowCount();
    setPg({
      page: current,
      pages: Math.max(1, api.paginationGetTotalPages()),
      total: count,
      from: count ? current * size + 1 : 0,
      to: Math.min(count, (current + 1) * size),
    });
  };

  const goPage = (n) => gridApi.current?.paginationGoToPage(n);

  // rows as they are on screen: after the column filters and sorting (all pages)
  const shownRows = () => {
    const list = [];
    gridApi.current?.forEachNodeAfterFilterAndSort((node) => list.push(node.data));
    return list;
  };

  const columnDefs = useMemo(() => {
    const defs = [
      {
        headerName: "S.No", colId: "__sno",
        width: 70, minWidth: 70, maxWidth: 90, flex: 0,
        pinned: "left", sortable: false, filter: false, cellClass: "col-sno",
        valueGetter: (p) => (p.node?.rowIndex == null ? "" : p.node.rowIndex + 1),
      },
      ...visibleCols.map((c) => ({
        colId: c.key,
        headerName: c.label,
        valueGetter: (p) => cellText(p.data, c) || "--",
        comparator: compare,
        ...(c.key === "organisation_name" && { minWidth: 230, cellClass: "col-org" }),
        ...(c.badge && { cellRenderer: (p) => <span className="rounded-full bg-blue-600 px-3 py-0.5 text-[11px] font-bold leading-5 text-white">{p.value}</span> }),
      })),
    ];
    if (canEdit || canRemove) {
      defs.push({
        headerName: "Action", colId: "__action",
        width: 110, minWidth: 110, flex: 0, sortable: false, filter: false,
        cellRenderer: (p) => (
          <div className="flex items-center justify-center gap-2">
            {canEdit && (
              <button type="button" title="Edit" onClick={() => openForm(p.data)}
                className="flex h-7 w-7 items-center justify-center rounded-md bg-amber-500 text-white hover:bg-amber-600">
                <Pencil size={14} />
              </button>
            )}
            {canRemove && (
              <button type="button" title="Delete" onClick={() => handleDelete(p.data)}
                className="flex h-7 w-7 items-center justify-center rounded-md bg-red-600 text-white hover:bg-red-700 disabled:opacity-60">
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ),
      });
    }
    return defs;
  }, [visibleCols, canEdit, canRemove, openForm, handleDelete]);

  const filterCount = (org ? 1 : 0) + (status ? 1 : 0);
  const clearFilters = () => { setOrg(""); setStatus(""); setPage(1); };

  // keep this below all the hooks
  if (!canView) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
        You do not have permission to view Court Cases.
      </div>
    );
  }

  return (
    <div className="case-page space-y-4">
      {/* top row: Active/Disposed toggle (left) + All Litigation Data button (right) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex">
          {toggleBtn("active", "Active Cases")}
          {toggleBtn("completed", "Disposed Cases")}
        </div>

        <button
          type="button"
          onClick={exportAll}
          disabled={exportingAll}
          className="flex h-10 items-center gap-2 rounded-lg border border-green-600 bg-green-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-green-700 disabled:opacity-60"
        >
          {exportingAll ? <Loader2 size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />}
          {exportingAll ? "Preparing..." : "All Litigation Data"}
        </button>
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        {/* toolbar */}
        <div ref={barRef} className="relative flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white p-3">
          {/* Filters toggle (panel opens below the toolbar) */}
          <button
            type="button"
            onClick={() => setShowFilters((o) => !o)}
            className={`${menuBtn} ${showFilters ? "border-blue-400 bg-blue-50 text-blue-700" : ""}`}
          >
            <Filter size={14} /> Filters
            {filterCount > 0 && (
              <span className="rounded-full bg-blue-600 px-1.5 text-[10px] text-white">{filterCount}</span>
            )}
            <ChevronDown size={14} className={`transition ${showFilters ? "rotate-180" : ""}`} />
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search..."
                className="h-9 w-56 rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs outline-none focus:border-blue-600" />
            </div>

            <label className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-[10px] font-bold uppercase text-slate-500">
              Rows:
              <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                className="bg-transparent text-xs font-semibold text-slate-800 outline-none">
                {ROW_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>

            <span className="flex h-9 items-center rounded-lg bg-slate-100 px-3 text-xs font-bold uppercase text-slate-600">
              Total: {total}
            </span>

            <div className="relative">
              <button type="button" className={menuBtn} onClick={() => setMenu(menu === "cols" ? null : "cols")}>
                Visibility <ChevronDown size={14} />
              </button>
              {menu === "cols" && (
                <div className="absolute right-0 z-30 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                  {COLUMNS.filter((c) => showOrg || !c.orgOnly).map((c) => (
                    <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-50">
                      <input type="checkbox" checked={!hidden.includes(c.key)} onChange={() => toggleColumn(c.key)} />
                      {c.label}
                    </label>
                  ))}
                </div>
              )}
            </div>

            <button type="button" className={menuBtn} onClick={copyRows} disabled={total === 0}>
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
            </button>

            <div className="relative">
              <button type="button" onClick={() => setMenu(menu === "export" ? null : "export")}
                className="flex h-9 items-center gap-2 rounded-lg bg-[#1e2f6b] px-4 text-xs font-bold text-white hover:bg-[#16245a]">
                Export <ChevronDown size={14} className={`transition ${menu === "export" ? "rotate-180" : ""}`} />
              </button>
              {menu === "export" && (
                <div className="absolute right-0 z-30 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
                  <button type="button" onClick={exportView} disabled={total === 0}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    <FileSpreadsheet size={16} className="text-green-600" /> Excel (.xlsx)
                  </button>
                  <button type="button" onClick={exportPdfFile} disabled={total === 0}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    <FileText size={16} className="text-red-500" /> Export PDF
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {showFilters && (
          <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="grid gap-4 md:grid-cols-2">
              {showOrgFilter && (
                <div>
                  <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500">Organisation</label>
                  <select value={org} onChange={(e) => { setOrg(e.target.value); setPage(1); }}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-blue-600">
                    <option value="">-- All Organisations --</option>
                    {orgOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500">Case Status</label>
                {view === "active" ? (
                  <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-blue-600">
                    <option value="">-- All Statuses --</option>
                    {ACTIVE_STATUSES.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : (
                  <select disabled className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 outline-none focus:border-blue-600 bg-slate-100">
                    <option>Judgment Finalized</option>
                  </select>
                )}
              </div>
            </div>
            {filterCount > 0 && (
              <button type="button" onClick={clearFilters} className="mt-3 text-xs font-semibold text-blue-600 hover:underline">
                Clear filters
              </button>
            )}
          </div>
        )}

        {/* grid */}
        <style>{GRID_CSS}</style>
        <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200">
          {loading && <div className="py-12 text-center text-slate-400"><Loader2 className="mx-auto animate-spin" size={22} /></div>}
          {!loading && error && (
            <div className="py-12 text-center text-sm text-red-500">
              {error}{" "}
              <button type="button" className="font-bold underline" onClick={() => load(roleID, organisationID)}>
                Retry
              </button>
            </div>
          )}

          {showGrid && (
            <>
              <div className="ag-theme-quartz case-grid" style={{ width: "100%" }}>
                <AgGridReact
                  domLayout="autoHeight"
                  rowHeight={42}
                  headerHeight={36}
                  columnDefs={columnDefs}
                  defaultColDef={DEFAULT_COL}
                  rowData={filtered}
                  getRowId={(p) => String(p.data.case_id)}
                  overlayNoRowsTemplate="<span>No cases found.</span>"
                  suppressMovableColumns
                  pagination
                  paginationPageSize={pageSize}
                  paginationPageSizeSelector={false}
                  suppressPaginationPanel
                  onGridReady={(p) => { gridApi.current = p.api; syncPaging(p.api); }}
                  onFirstDataRendered={(p) => {
                    p.api.paginationGoToPage(page - 1);
                    restored.current = true;
                  }}
                  onPaginationChanged={(p) => {
                    syncPaging(p.api);
                    if (restored.current && p.newPage) setPage(p.api.paginationGetCurrentPage() + 1);
                  }}
                  onSortChanged={(p) => p.api.refreshCells({ columns: ["__sno"], force: true })}
                  onFilterChanged={(p) => p.api.refreshCells({ columns: ["__sno"], force: true })}
                />
              </div>

              {/* pagination */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs font-semibold text-slate-600">
                <span>
                  Showing <b>{pg.from}–{pg.to}</b> of <b>{pg.total}</b>
                </span>
                <div className="flex items-center gap-1.5">
                  <button type="button" disabled={pg.page <= 0} onClick={() => goPage(pg.page - 1)}
                    className="flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 font-semibold disabled:opacity-40">
                    <ChevronLeft size={14} /> Previous
                  </button>
                  {pageList(pg.page + 1, pg.pages).map((n, i) =>
                    n === "…" ? (
                      <span key={`d${i}`} className="px-1 text-slate-400">…</span>
                    ) : (
                      <button key={n} type="button" onClick={() => goPage(n - 1)}
                        className={`h-8 w-8 rounded-lg border text-xs font-bold ${
                          n === pg.page + 1 ? "border-[#1e2f6b] bg-[#1e2f6b] text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}>
                        {n}
                      </button>
                    )
                  )}
                  <button type="button" disabled={pg.page >= pg.pages - 1} onClick={() => goPage(pg.page + 1)}
                    className="flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 font-semibold disabled:opacity-40">
                    Next <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <ConfirmModal
        isOpen={Boolean(pendingDelete)}
        onClose={() => !deleting && setPendingDelete(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete Case"
        message={`Delete case ${pendingDelete?.case_id || ""} and all its stored data? This cannot be undone.`}
        confirmText="Delete"
        loadingText="Deleting..."
      />
    </div>
  );
}