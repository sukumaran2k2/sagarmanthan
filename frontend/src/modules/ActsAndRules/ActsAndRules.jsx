import { useMemo } from 'react';
import CopyButton from '../../components/CopyButton';
import ExportDropdown from '../../components/ExportDropdown';
import { ACTS_AND_RULES, WINGS } from './actsAndRulesData';
import { useActsAndRulesStore } from './store/useActsAndRulesStore';
import { useNotifier, COMMON_TOASTS, toastError } from '../../utils/notify';
import { exportGridToExcel, exportGridToPdf } from '../../utils/exportGridReport';

const FILTERS = ['All', ...WINGS];

// Flattens each entry's rules into a single plain-text cell so the table's
// nested act/rule structure can be represented as flat TSV/CSV rows for
// Copy and Excel export, matching how every other reworked module's
// toolbar behaves.
function ruleTextFor(entry) {
  if (entry.ruleGroups) {
    return entry.ruleGroups
      .map((g) => `${g.heading}: ${g.rules.join('; ')}`)
      .join(' | ');
  }
  return entry.rules.length ? entry.rules.join('; ') : '—';
}

function RuleList({ entry }) {
  if (entry.ruleGroups) {
    return entry.ruleGroups.map((group, gi) => (
      <div key={gi} className="mb-3 last:mb-0">
        <p className="font-bold text-slate-800 dark:text-slate-100 mb-1">{group.heading}</p>
        <ol className="list-decimal list-inside space-y-1">
          {group.rules.map((rule, ri) => <li key={ri}>{rule}</li>)}
        </ol>
      </div>
    ));
  }
  if (!entry.rules.length) return <span className="text-slate-400 dark:text-slate-500 italic">&mdash;</span>;
  return (
    <ol className="list-decimal list-inside space-y-1">
      {entry.rules.map((rule, ri) => <li key={ri}>{rule}</li>)}
    </ol>
  );
}

export default function ActsAndRules({ triggerNotification }) {
  const notify = useNotifier(triggerNotification);
  // The wing filter is kept in the module store, so it survives leaving the page
  const activeFilter = useActsAndRulesStore((state) => state.wing);
  const setActiveFilter = useActsAndRulesStore((state) => state.setWing);

  const rows = useMemo(
    () => (activeFilter === 'All' ? ACTS_AND_RULES : ACTS_AND_RULES.filter((r) => r.wing === activeFilter)),
    [activeFilter]
  );

  // Each row can have multiple Act/Rule entries stacked in one cell, so
  // flatten to one output line per entry rather than per row for a cleaner
  // Copy/Excel export.
  const flatRows = useMemo(() => rows.flatMap((row) =>
    row.entries.map((entry) => ({
      sno: row.sno,
      wing: row.wing,
      act: entry.act,
      rule: ruleTextFor(entry),
    }))
  ), [rows]);

  // The Excel file: one line per rule (an act's rules packed into one cell ran off the cell, so
  // most of them could not be seen). S.No, Wing and Act are shown on the first line of their block,
  // as on the page; grouped rules (e.g. Major / Non-Major Port Rules) carry their group.
  const excelRows = useMemo(() => rows.flatMap((row) => row.entries.flatMap((entry, ei) => {
    const lines = entry.ruleGroups
      ? entry.ruleGroups.flatMap((g) => g.rules.map((rule) => ({ group: g.heading, rule })))
      : (entry.rules.length ? entry.rules : ['—']).map((rule) => ({ group: '', rule }));
    return lines.map((line, li) => ({
      sno: ei === 0 && li === 0 ? row.sno : '',
      wing: ei === 0 && li === 0 ? row.wing : '',
      act: li === 0 ? entry.act : '',
      group: line.group,
      rule: line.rule,
    }));
  })), [rows]);

  const handleCopy = () => {
    let tsv = ['S.No', 'Wing', 'Act', 'Rule'].join('\t') + '\n';
    flatRows.forEach((r) => {
      tsv += [r.sno, r.wing, r.act, r.rule].join('\t') + '\n';
    });
    navigator.clipboard.writeText(tsv).then(
      () => notify(COMMON_TOASTS.copySuccess(flatRows.length)),
      () => notify(COMMON_TOASTS.copyFailed()),
    );
  };

  // Excel and PDF files (not a CSV, which Excel opens with garbled characters, nor a print of the
  // page): title, wing shown and date on top, one line per act.
  const handleExport = (type) => {
    if (flatRows.length === 0) {
      notify(COMMON_TOASTS.nothingToExport());
      return;
    }
    const today = new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);
    const options = {
      title: 'Acts & Rules',
      subtitle: `${activeFilter === 'All' ? 'All wings' : `Wing: ${activeFilter}`} | As on ${today}`,
      // PDF widths fill a landscape A4 page (786 pt inside the margins); long text wraps left-aligned
      columns: [
        { headerName: 'S.No', field: 'sno', pdfWidth: 36 },
        { headerName: 'Wing', field: 'wing', pdfWidth: 70 },
        { headerName: 'Act', field: 'act', pdfWidth: 190, pdfAlign: 'left' },
        { headerName: 'Rule', field: 'rule', pdfWidth: 490, pdfAlign: 'left' },
      ],
      rows: flatRows,
      fileName: 'Acts_and_Rules',
    };
    const hasGroups = excelRows.some((r) => r.group);
    const excelOptions = {
      ...options,
      columns: [
        { headerName: 'S.No', field: 'sno' },
        { headerName: 'Wing', field: 'wing' },
        { headerName: 'Act', field: 'act', excelMaxWidth: 135 },
        ...(hasGroups ? [{ headerName: 'Rule Type', field: 'group' }] : []),
        { headerName: 'Rule', field: 'rule', excelMaxWidth: 190 },
      ],
      rows: excelRows,
      sheetName: 'Acts and Rules',
    };
    try {
      const name = type === 'PDF'
        ? exportGridToPdf(options)
        : exportGridToExcel(excelOptions);
      notify(COMMON_TOASTS.excelExported(name, 'Acts & Rules'));
    } catch (err) {
      console.error('Acts & Rules export failed', err);
      notify(toastError('Export Failed', 'Acts & Rules could not be exported. Please try again.'));
    }
  };

  return (
    <div className="module-page-container space-y-6 animate-fade-in">
      <div className="module-header-container">
        <div>
          <h1 className="module-header-title">Acts & Rules</h1>
          <p className="module-header-subtitle">Acts, rules and regulations administered by the Ministry of Ports, Shipping and Waterways.</p>
        </div>

        <div className="flex items-center gap-2.5">
          <CopyButton onCopy={handleCopy} color="#0f417a" />
          <ExportDropdown onExportExcel={() => handleExport('Excel')} onExportPdf={() => handleExport('PDF')} color="#0f417a" hoverColor="#1a5ba3" />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((filter) => (
          <button
            key={filter}
            onClick={() => setActiveFilter(filter)}
            className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wide transition border ${
              activeFilter === filter
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {filter}
          </button>
        ))}
      </div>

      <div className="module-card !p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-blue-900 text-white">
              <th className="px-4 py-3 text-left font-bold uppercase text-xs w-16">S.No</th>
              <th className="px-4 py-3 text-left font-bold uppercase text-xs w-40">Wing</th>
              <th className="px-4 py-3 text-left font-bold uppercase text-xs w-[35%]">Act</th>
              <th className="px-4 py-3 text-left font-bold uppercase text-xs">Rule</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700 text-slate-800 dark:text-slate-100">
            {rows.map((row) => (
              <tr key={row.sno} className="align-top">
                <td className="px-4 py-4 font-semibold">{row.sno}</td>
                <td className="px-4 py-4 font-semibold">{row.wing}</td>
                <td className="px-4 py-4">
                  <ol className="list-decimal list-inside space-y-3">
                    {row.entries.map((entry, i) => <li key={i}>{entry.act}</li>)}
                  </ol>
                </td>
                <td className="px-4 py-4">
                  <div className="space-y-4">
                    {row.entries.map((entry, i) => <RuleList key={i} entry={entry} />)}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

