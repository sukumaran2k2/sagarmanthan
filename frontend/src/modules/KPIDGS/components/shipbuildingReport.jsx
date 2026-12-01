import { useEffect, useMemo, useState } from 'react';
import TableWithToolbar from '../../../components/TableWithToolbar';
import { exportRowsToFile } from '../../../utils/exportGridReport';
import { useNotifier, COMMON_TOASTS } from '../../../utils/notify';
import { fetchReportKpi2_2_0, fetchReportKpi2_2_1 } from '../api';

const BROWN = '#4b2424';
const BROWN_HOVER = '#6b3535';

// Used when the parent doesn't pass fetchFn
const FETCH_BY_CODE = {
  'K-2.2.1': fetchReportKpi2_2_0,
  'K-2.2.2': fetchReportKpi2_2_1,
};

/* ---------- Overview (K-2.2.1) layout ---------- */
const PERIODS = [
  { label: 'Till Last Month', suffix: '' },
  
];
const STATUSES = [
  { key: 'received', label: 'Received Applications' },
  { key: 'approved', label: 'Approved Applications' },
  { key: 'rejected', label: 'Rejected Applications' },
  { key: 'pending',  label: 'Pending Applications' },
];
const field = (status, metric, suffix) => `${status}_app_${metric}${suffix}`;

const OVERVIEW_LEAVES = PERIODS.flatMap((p) =>
  STATUSES.flatMap((s) => ['count', 'cost'].map((m) => ({
    field: field(s.key, m, p.suffix),
    metric: m,
    header: `${s.label} - ${m === 'count' ? 'Count' : 'Cost'}`,
  }))));

/* ---------- helpers ---------- */
const num = (v) => {
  const n = Number(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const fmtCount = (v) => num(v).toLocaleString('en-IN');
const fmtCost = (v) => num(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fmt = (metric, v) => (metric === 'count' ? fmtCount(v) : fmtCost(v));

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T|$)/;
const showDate = (v) => {
  if (typeof v === 'string' && ISO_DATE.test(v)) {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d.toLocaleDateString('en-GB', { timeZone: 'UTC' });
  }
  return v;
};

const COST_LIKE = /value|cost|amount|inr/i;
const SKIP_KEY = /^(id|s_?no|sr_?no|month_number)$/i;
const toHeading = (key) =>
  String(key).replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b\w/g, (c) => c.toUpperCase());

const leavesOf = (defs, prefix = '') =>
  defs.flatMap((d) => (d.children
    ? leavesOf(d.children, d.headerName)
    : [{ field: d.field, header: prefix ? `${prefix} - ${d.headerName}` : d.headerName }]));

const asOnDate = () => new Date().toLocaleDateString('en-CA');

export default function ShipbuildingReport({
  code = 'K-2.2.1',
  title = 'SBFAP - Overview (In Principle Approval Application)',
  fetchFn,
  triggerNotification, flat = false,
  fileSuffix = 'SBFAP_Overview',
}) {
  const notify = useNotifier(triggerNotification);
  const fetcher = fetchFn || FETCH_BY_CODE[code] || fetchReportKpi2_2_0;
  const [rows, setRows] = useState([]);
  const [serverCols, setServerCols] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetcher()
      .then((res) => {
        if (cancelled) return;
        const data = res?.data;
        console.log(`${code} API response:`, data);
        const list = Array.isArray(data?.rowData) ? data.rowData
          : Array.isArray(data) ? data
          : Array.isArray(data?.data) ? data.data : [];
        setRows(list);
        setServerCols(Array.isArray(data?.columnDefs) ? data.columnDefs : []);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error(`Error loading report ${code}:`, err);
        notify(COMMON_TOASTS.loadFailed(title));
        setRows([]);
        setServerCols([]);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [fetcher, code, title, notify]);

  // Overview data has received_app_count; anything else is a plain list of records
  const overview = rows.length > 0 && 'received_app_count' in rows[0];

  const listCols = useMemo(() => {
    if (overview || !rows.length) return [];
    if (serverCols.length) return serverCols;
    return Object.keys(rows[0])
      .filter((k) => !k.startsWith('_') && !SKIP_KEY.test(k))
      .map((k) => ({ field: k, headerName: toHeading(k) }));
  }, [overview, rows, serverCols]);

  const listLeaves = useMemo(() => leavesOf(listCols), [listCols]);

  const totalsRow = useMemo(() => {
    if (!rows.length) return null;
    if (overview) {
      const t = { _isTotal: true, shipyard_name: '' };
      OVERVIEW_LEAVES.forEach((l) => { t[l.field] = rows.reduce((s, r) => s + num(r[l.field]), 0); });
      return t;
    }
    const costCols = listLeaves.filter((l) => l.field && COST_LIKE.test(l.field));
    if (!costCols.length) return null;
    const t = { _isTotal: true };
    costCols.forEach((l) => { t[l.field] = rows.reduce((s, r) => s + num(r[l.field]), 0); });
    return t;
  }, [rows, overview, listLeaves]);

  const bold = (p) => (p.data?._isTotal ? { fontWeight: 700 } : null);

  const serialCol = {
  headerName: 'S.No',
  valueGetter: (p) => (p.data?._isTotal ? 'Total' : (p.node?.rowIndex ?? 0) + 1),
  cellStyle: bold,
  width: 110, minWidth: 100, maxWidth: 130, pinned: 'left',
  cellClass: 'text-center font-bold text-slate-500 flex items-center justify-center',
};

  const colDefs = useMemo(() => {
    if (overview) {
      return [
        serialCol,
        {
          headerName: 'Shipyard Name',
          field: 'shipyard_name',
          minWidth: 240,
          pinned: 'left',
          headerClass: 'text-center',
          cellStyle: bold,
          cellClass: 'text-left text-slate-700 flex items-center',
        },
                ...PERIODS.flatMap((p) => STATUSES.map((s) => ({
          headerName: s.label,
          headerClass: 'text-center',
          children: ['count', 'cost'].map((m) => ({
            headerName: m === 'count' ? 'Count' : 'Cost (₹)',
            field: field(s.key, m, p.suffix),
            minWidth: m === 'count' ? 100 : 150,
            headerClass: 'text-center',
            cellStyle: bold,
            cellClass: 'text-center text-slate-700 flex items-center justify-center',
            valueFormatter: (params) => fmt(m, params.value),
          })),
        }))),
        
      ];
    }
    const style = (d) => ({
      ...d,
      headerClass: 'text-center',
      cellClass: 'text-center text-slate-700 flex items-center justify-center',
      ...(d.children
        ? { children: d.children.map(style) }
        : {
            minWidth: 150,
            cellStyle: bold,
            valueFormatter: (p) => (COST_LIKE.test(d.field || '') && p.value != null && p.value !== ''
              ? fmtCost(p.value)
              : showDate(p.value)),
          }),
    });
    return [serialCol, ...listCols.map(style)];
  }, [overview, listCols]); // eslint-disable-line

  const exportTable = () => {
    if (overview) {
      const line = (r) => [r.shipyard_name, ...OVERVIEW_LEAVES.map((l) => fmt(l.metric, r[l.field]))];
      const out = rows.map((r, i) => [i + 1, ...line(r)]);
      if (totalsRow) out.push(['Total', ...line(totalsRow)]);
      return { headers: ['S.No', 'Shipyard Name', ...OVERVIEW_LEAVES.map((l) => l.header)], rows: out };
    }
    const cell = (l, r) => (COST_LIKE.test(l.field || '') && r[l.field] != null && r[l.field] !== ''
      ? fmtCost(r[l.field])
      : showDate(r[l.field]) ?? '');
    const line = (r) => listLeaves.map((l) => cell(l, r));
    const out = rows.map((r, i) => [i + 1, ...line(r)]);
    if (totalsRow) out.push(['Total', ...listLeaves.map((l) => (totalsRow[l.field] != null ? fmtCost(totalsRow[l.field]) : ''))]);
    return { headers: ['S.No', ...listLeaves.map((l) => l.header)], rows: out };
  };

  const fileBase = `DGS_${String(code).replace(/\./g, '_')}_${fileSuffix}`;

  const handleCopy = () => {
    if (!rows.length) { notify(COMMON_TOASTS.nothingToCopy()); return; }
    const { headers, rows: out } = exportTable();
    navigator.clipboard.writeText([headers, ...out].map((r) => r.join('\t')).join('\n'))
      .then(() => notify(COMMON_TOASTS.copySuccess(rows.length, title)))
      .catch(() => notify(COMMON_TOASTS.copyFailed()));
  };

  const download = (type) => {
    if (!rows.length) { notify(COMMON_TOASTS.nothingToExport()); return; }
    const { headers, rows: out } = exportTable();
    const file = exportRowsToFile(type, { title: `Form No. ${code} - ${title}`, headers, rows: out, fileName: fileBase });
    notify(COMMON_TOASTS.excelExported(file));
  };

  return (
    <div className={flat ? 'flex flex-col flex-1 min-h-0 h-full space-y-3' : 'module-card space-y-4'}>
      <div className="flex flex-col items-center text-center pt-2 flex-shrink-0">
        <h2 className="text-base font-extrabold text-slate-800 dark:text-slate-100">
          Form No. {code} - {title}
        </h2>
        <div className="mt-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
          As on date: <strong className="text-[#4b2424] dark:text-blue-400">{asOnDate()}</strong>
        </div>
      </div>

      <div className={flat ? 'flex-1 min-h-0 flex flex-col' : ''}>
        <TableWithToolbar
          rowData={rows}
          columnDefs={colDefs}
          pinnedBottomRowData={totalsRow ? [totalsRow] : undefined}
          loading={loading}
          color={BROWN}
          hoverColor={BROWN_HOVER}
          searchPlaceholder="Search records..."
          exportFileName={fileBase}
          pagination
          paginationPageSize={20}
          onCopy={handleCopy}
          onExportExcel={() => download('excel')}
          onExportPdf={() => download('pdf')}
          headerHeight={46}
          fillHeight={flat}
          triggerNotification={triggerNotification}
        />
      </div>
    </div>
  );
}