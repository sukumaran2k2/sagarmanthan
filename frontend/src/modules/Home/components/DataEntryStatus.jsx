import { AlertTriangle, RefreshCw } from 'lucide-react';
import ExportDropdown from '../../../components/ExportDropdown';
import { getSessionWingId } from '../../../utils/authSession';
import useHomeDashboard from '../hooks/useHomeDashboard';
import { WING_ROW_CONFIG } from '../config/dashboardModules';
import { formatDay, sectionStartNumbers } from '../utils/dataEntryStatus';
import { exportDataEntryExcel, exportDataEntryPdf } from '../utils/exportDataEntryReport';
import DashboardSkeleton from './DashboardSkeleton';
import OrganisationSection from './OrganisationSection';
import SectionCard from './SectionCard';
import StatusLegend from './StatusLegend';
import StatusMatrix from './StatusMatrix';
import UploadCards from './UploadCards';

const SECTION_NUMERALS = ['I', 'II', 'III'];

function LoadError({ message, onRetry }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-6 py-10 text-center dark:border-rose-500/30 dark:bg-rose-500/10">
      <AlertTriangle className="h-6 w-6 text-rose-500" aria-hidden="true" />
      <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f417a] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-900"
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        Try again
      </button>
    </div>
  );
}

/**
 * The "Data Entry Status" block: toolbar (legend, refresh, Excel / PDF report) and the
 * upload cards, wing-wise table and organisation table. Loads its own data from
 * GET /home-dashboard, so it can be placed on any page.
 */
export default function DataEntryStatus({ onNavigate, className = '', headingTag = 'h2' }) {
  const Heading = headingTag === 'h1' ? 'h1' : 'h2';
  const { data, loading, error, reload } = useHomeDashboard();
  const ministryView = data?.view === 'MINISTRY';
  // Sections are numbered I, II, III in the order they appear
  const sectionOrder = [
    data?.cards?.length > 0 && 'cards',
    data?.wings && 'wings',
    ministryView && data?.organisations && 'organisations',
  ].filter(Boolean);
  const sectionNo = (key) => SECTION_NUMERALS[sectionOrder.indexOf(key)];
  // Modules are numbered 1, 2, 3 … across all sections
  const firstNumber = sectionStartNumbers(data);

  return (
    <div className={`space-y-5 ${className}`}>
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-700 dark:bg-slate-900 md:flex-row md:items-center md:justify-between">
        <div>
          <Heading className="font-display text-base font-bold text-slate-800 dark:text-slate-100">Data Entry Status</Heading>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            When each module was last updated{data?.asOn ? `, as on ${formatDay(data.asOn)}` : ''}. Open a module from its name.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 md:justify-end">
          <StatusLegend />
          <button
            type="button"
            onClick={reload}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            title="Refresh"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
          {data && (
            <ExportDropdown
              onExportExcel={() => exportDataEntryExcel(data)}
              onExportPdf={() => exportDataEntryPdf(data)}
              title="Data Entry Report"
              chevron
            />
          )}
        </div>
      </div>

      {loading && !data && <DashboardSkeleton />}
      {error && !loading && <LoadError message={error} onRetry={reload} />}

      {data && (
        <>
          {data.cards?.length > 0 && (
            <SectionCard
              index={sectionNo('cards')}
              title="File Upload Modules"
              description="Latest reporting week uploaded for E-Office and Attendance."
            >
              <UploadCards cards={data.cards} asOn={data.asOn} onNavigate={onNavigate} startNumber={firstNumber.cards} />
            </SectionCard>
          )}

          {data.wings && (
            <SectionCard
              index={sectionNo('wings')}
              title="Data Entry Modules - Wing-wise"
              description="Latest update in each wing. For modules that track open items, only open items count."
            >
              <StatusMatrix
                columns={data.wings.columns}
                rows={data.wings.rows}
                rowConfig={WING_ROW_CONFIG}
                asOn={data.asOn}
                cornerLabel="Module / Wing"
                highlightColumnId={getSessionWingId()}
                onNavigate={onNavigate}
                startNumber={firstNumber.wings}
              />
            </SectionCard>
          )}

          {data.organisations && (
            <SectionCard
              index={sectionNo('organisations')}
              title={ministryView ? 'Organisation Modules' : `Organisation Modules - ${data.organisations.columns[0]?.name || ''}`}
              description={
                ministryView
                  ? 'Latest update by each organisation. Switch between Major Ports and other organisations.'
                  : 'Latest update in each module your organisation reports on.'
              }
            >
              <OrganisationSection
                section={data.organisations}
                asOn={data.asOn}
                ministryView={ministryView}
                onNavigate={onNavigate}
                startNumber={firstNumber.organisations}
              />
            </SectionCard>
          )}
        </>
      )}
    </div>
  );
}
