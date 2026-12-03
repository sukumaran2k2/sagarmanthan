import { useEffect, useMemo, useRef } from 'react';
import Table from '../../../../../components/Table';
import { cellValue, headerLabel, leafColumns } from '../reportUtils';

const isNumeric = (v) => v !== '' && v != null && !Number.isNaN(Number(v));

// Rows are wrapped so report fields can never clash with the grid's own keys, and so each row
// keeps its position in the report (serial numbers use it, not the grid's row index).
const wrapRows = (rows) => rows.map((row, i) => ({ row, i }));

// Fixed row height: long names are clamped to two lines (full text on hover), so every cell
// in a row stays vertically centred on the same line.
const ROW_HEIGHT = 46;
const SERIAL_WIDTH = 76;
// Rows per page; the grand-total row stays pinned below every page and covers all rows.
const PAGE_SIZE = 10;
// Pinned name columns are sized to their longest value (two-line wrap allowed), within these bounds.
const PINNED_MIN = 110;
const PINNED_MAX = 240;

const sameRows = (a, b) => a === b || (a !== null && b !== null && a.length === b.length && a.every((r, i) => r === b[i]));

function TextCell({ value }) {
  return (
    <span title={value === '' ? undefined : String(value)} className="line-clamp-2 whitespace-normal break-words leading-[17px]">
      {value}
    </span>
  );
}

/**
 * Report table on the shared ag-grid Table, in the Capex report style: one dark header colour
 * for every header level (grouped headers), and a pinned dark grand-total row.
 * Columns: { headerName, field, children, value(row, index), align, minWidth, emphasis }.
 *
 * Every column except S.No has a header filter. `onColumnFilter(rows)` receives the rows left
 * by those filters (null when none is set) so totals and exports can follow them; changing
 * `filterResetKey` clears them. `allRows` (the rows before the search) decides each column's
 * type and width, so typing in the search box never swaps or drops a filter.
 *
 * Alignment: S.No and text columns (department, organisation, post...) are left-aligned;
 * number columns are centred. A column's own `align` wins.
 */
export default function GroupedTable({
  columns,
  rows,
  allRows = rows,
  totals,
  loading,
  emptyMessage = 'No data available',
  headerHeight,
  onColumnFilter,
  filterResetKey = 0,
}) {
  const apiRef = useRef(null);
  const reportedRef = useRef(null);

  useEffect(() => {
    const api = apiRef.current;
    if (filterResetKey && api && !api.isDestroyed?.()) api.setFilterModel(null);
  }, [filterResetKey]);

  // Runs whenever the grid's rows change, whether from a column filter or from new data.
  const handleModelUpdated = ({ api }) => {
    apiRef.current = api;
    let kept = null;
    if (api.isAnyFilterPresent()) {
      kept = [];
      api.forEachNodeAfterFilter((node) => kept.push(node.data.row));
    }
    if (sameRows(reportedRef.current, kept)) return;
    reportedRef.current = kept;
    // Serial numbers follow the filtered order, as they do in the exports.
    api.refreshCells({ force: true });
    onColumnFilter?.(kept);
  };

  const gridColumns = useMemo(() => {
    const leaves = leafColumns(columns);
    // A column is numeric when every non-empty value in it is a number; the serial column
    // (it has a value() getter) is always left-aligned.
    const alignOf = new Map(
      leaves.map((col) => {
        if (col.align) return [col, col.align];
        if (col.value) return [col, 'left'];
        const values = allRows.map((r, i) => cellValue(col, r, i)).filter((v) => v !== '');
        return [col, values.length && values.every(isNumeric) ? 'center' : 'left'];
      })
    );

    // S.No and the leading name columns (Department, Organisation...) are frozen on the left,
    // so they stay in view while the number columns scroll sideways.
    const pinned = new Set();
    for (const col of columns) {
      const isLeaf = !(Array.isArray(col.children) && col.children.length);
      if (!isLeaf || alignOf.get(col) !== 'left') break;
      pinned.add(col);
    }
    // ~7px per character at 12px bold, plus cell padding; long names wrap onto a second line.
    const pinnedWidth = (col) => {
      const longest = Math.max(
        headerLabel(col).length,
        ...allRows.map((r, i) => String(cellValue(col, r, i)).length),
        0
      );
      // 64px covers the cell padding and the header's filter button.
      return Math.min(PINNED_MAX, Math.max(PINNED_MIN, Math.round(longest * 7.2 + 64)));
    };

    // colId from the column's position in the header tree (unique, stable across renders).
    const toGrid = (col, path) => {
      if (Array.isArray(col.children) && col.children.length) {
        return {
          headerName: headerLabel(col),
          headerClass: 'hr-rpt-group',
          marryChildren: true,
          children: col.children.map((c, i) => toGrid(c, `${path}-${i}`)),
        };
      }
      const align = alignOf.get(col) || 'center';
      const serial = Boolean(col.value);
      const frozen = pinned.has(col);
      const numericColumn = !serial && allRows.some((r, i) => cellValue(col, r, i) !== '') &&
        allRows.every((r, i) => { const v = cellValue(col, r, i); return v === '' || isNumeric(v); });
      return {
        colId: `c${path}`,
        headerName: headerLabel(col),
        headerClass: [align === 'left' ? 'hr-rpt-head-left' : 'hr-rpt-head-center', serial ? 'hr-rpt-head-serial' : ''].filter(Boolean),
        // S.No has a fixed width that column fitting never squeezes (its header stays on one line).
        ...(serial
          ? { width: SERIAL_WIDTH, minWidth: SERIAL_WIDTH, maxWidth: SERIAL_WIDTH, suppressSizeToFit: true, resizable: false }
          : frozen
            ? { width: pinnedWidth(col), minWidth: PINNED_MIN, suppressSizeToFit: true }
            : { minWidth: col.minWidth }),
        pinned: frozen ? 'left' : undefined,
        lockPinned: frozen,
        sortable: false,
        ...(serial
          ? { filter: false }
          : numericColumn
            ? {
                filter: 'agNumberColumnFilter',
                // Blank cells stay blank to the filter instead of counting as 0.
                filterValueGetter: (p) => {
                  const v = cellValue(col, p.data.row, p.data.i);
                  return v === '' ? null : Number(v);
                },
              }
            : { filter: 'agTextColumnFilter' }),
        ...(headerHeight ? { wrapHeaderText: true, autoHeaderHeight: true } : {}),
        cellRenderer: align === 'left' && !serial ? TextCell : undefined,
        valueGetter: (p) => {
          // The totals travel with the pinned row, so new totals never rebuild the columns
          // (which would close an open filter).
          if (p.node.rowPinned) return col.value ? '' : p.data.totals?.[col.field] ?? '';
          return cellValue(col, p.data.row, serial ? p.node.rowIndex ?? p.data.i : p.data.i);
        },
        cellClass: [
          align === 'left' ? 'hr-rpt-left' : 'hr-rpt-center',
          col.emphasis ? 'hr-rpt-emphasis' : '',
          col.value ? 'hr-rpt-serial' : '',
        ].filter(Boolean),
        cellStyle: { textAlign: align },
      };
    };
    return columns.map((c, i) => toGrid(c, String(i)));
  }, [columns, allRows, headerHeight]);

  const rowData = useMemo(() => wrapRows(rows), [rows]);
  const pinnedBottomRowData = useMemo(() => (totals && rows.length ? [{ totals }] : undefined), [totals, rows.length]);

  return (
    <div className={`hr-report-grid ${rows.length ? "hr-report-has-rows" : ""}`}>
      <Table
        rowData={rowData}
        columnDefs={gridColumns}
        pinnedBottomRowData={pinnedBottomRowData}
        onModelUpdated={handleModelUpdated}
        loading={loading}
        loadingMessage="Loading report..."
        pagination
        paginationPageSize={PAGE_SIZE}
        rowHeight={ROW_HEIGHT}
        {...(headerHeight ? { headerHeight } : {})}
        color="var(--module-report-header-bg, #4b2424)"
        suppressMovableColumns
        overlayNoRowsTemplate={`<span class="text-sm font-semibold text-slate-500">${emptyMessage}</span>`}
        defaultColDef={{ resizable: true, sortable: false, filter: false }}
      />
    </div>
  );
}