import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchHrGenderWiseReport,
  fetchHrNonPortStaffingOverview,
  fetchHrStaffingOverviewReport,
  fetchTotalManpowerClassWiseReport,
  fetchTotalManpowerSanctionActual,
  fetchVacancyLogYearsAndMonths,
} from '../../api';
import { useHRPermissions } from '../../hooks/useHRPermissions';
import ReportLayout, { FilterSelect, ToggleField } from './components/ReportLayout';
import { portCategoryLabel } from './reportCatalog';
import {
  CLASS_FILTER_OPTIONS,
  columnsForOrg,
  dropEmptyRows,
  dropMetaColumns,
  leafColumns,
  normaliseOrgName,
  orgNamesIn,
  parseSnapshotPeriod,
  snapshotPeriodOptions,
  sortColumns,
  totalRow,
  trimLabels,
  zeroToBlank,
} from './reportUtils';
import { COMMON_TOASTS } from '../../../../utils/notify';

const NON_PORT_CATEGORY = 3; // 1 = Major Ports, 3 = Non-Major Ports
const isNonPortReport = (r) => Number(r.orgCategory) === NON_PORT_CATEGORY;

const GENDER_CLASS_SERIAL = { 'CLASS 1': 1, 'CLASS 2': 2, 'CLASS 3': 3, 'CLASS 4': 4 };

// snapshot: true = the backend reads a month's HR snapshot when ?year&month is sent, so the
// report gets a Period filter (Major Ports only; Non-Major Ports read their monthly upload).
const MIS = {
  staffingOverview: {
    fetch: (r, f) =>
      isNonPortReport(r)
        ? fetchHrNonPortStaffingOverview(r.orgCategory)
        : fetchHrStaffingOverviewReport(r.orgCategory, f.period),
    snapshot: true,
    labelKey: 'Organisation',
    orgFilter: 'rows',
    totals: true,
  },
  // H-2.2.x  Total Manpower Sanction and actual (Department / Class filters)
  sanctionActual: {
    fetch: (r, f) => fetchTotalManpowerSanctionActual(0, f.classId || 0, r.orgCategory, f.deptCategory, f.period),
    snapshot: true,
    labelKey: 'Department',
    orgFilter: 'group',
    sortColumns: true,
    filters: { department: true, class: true },
    totals: true,
  },
  // H-2.3.x  Gender Wise Manpower (the backend already includes the Total rows)
  genderWise: {
    fetch: (r, f) => fetchHrGenderWiseReport(r.orgCategory, f.period),
    snapshot: true,
    labelKey: 'CLASS',
    orgFilter: 'column',
    keep: ['CLASS', 'GENDER'],
    sortColumns: true,
    serial: (row) => GENDER_CLASS_SERIAL[row?.CLASS] ?? '',
    totals: false,
  },
  // H-2.4.x  Actual Manpower Regular - Class Wise
  classWise: {
    fetch: (r, f) => fetchTotalManpowerClassWiseReport(r.orgCategory, f.deptCategory, f.period),
    snapshot: true,
    labelKey: 'Department',
    orgFilter: 'group',
    totals: true,
  },
};

// Non-Major Ports gender wise: no CLASS column, only Male, Female and Total rows.
const NON_PORT_GENDER_SERIAL = { Male: 1, Female: 2 };
const NON_PORT_GENDER_WISE = {
  ...MIS.genderWise,
  labelKey: 'GENDER',
  keep: ['GENDER'],
  serial: (row) => NON_PORT_GENDER_SERIAL[row?.GENDER] ?? '',
};

export default function MisReport({ report, categoryFilter, onBack, notify }) {
  const config = report.mis === 'genderWise' && isNonPortReport(report) ? NON_PORT_GENDER_WISE : MIS[report.mis];
  const { isMinistryView, orgId: sessionOrgId, orgName: sessionOrgName } = useHRPermissions();

  const [data, setData] = useState({ columnDefs: [], rowData: [] });
  const [loading, setLoading] = useState(true);
  const [emptyMessage, setEmptyMessage] = useState('');

  // null = the default: every organisation for ministry users, their own for organisation users.
  const [orgChoice, setOrgChoice] = useState(null);
  const [department, setDepartment] = useState('');
  const [classId, setClassId] = useState('');
  const [withCluster, setWithCluster] = useState(true);
  // Uploaded departments of Non-Major Ports have no clusters.
  const showClusterToggle = Boolean(report.clusterToggle) && !isNonPortReport(report);
  const deptCategory = showClusterToggle && withCluster ? 1 : 0;

  // Period: '' = current position, else "YYYY-M" (a month with a successful HR snapshot).
  // Non-Major Ports read their latest monthly upload instead, so they have no Period filter.
  const supportsPeriod = Boolean(config.snapshot) && !isNonPortReport(report);
  const [periodValue, setPeriodValue] = useState('');
  const [periodOptions, setPeriodOptions] = useState([]);
  const period = useMemo(
    () => (supportsPeriod ? parseSnapshotPeriod(periodValue) : null),
    [supportsPeriod, periodValue]
  );

  // Ministry users: months with a snapshot for any organisation (0); others: their own.
  const scopeOrgId = isMinistryView ? 0 : sessionOrgId;
  useEffect(() => {
    if (!supportsPeriod || scopeOrgId == null) return undefined;
    let alive = true;
    fetchVacancyLogYearsAndMonths(scopeOrgId, 'mis')
      .then((res) => {
        if (alive) setPeriodOptions(snapshotPeriodOptions(Array.isArray(res.data) ? res.data : []));
      })
      .catch(() => {
        if (alive) setPeriodOptions([]);
      });
    return () => { alive = false; };
  }, [supportsPeriod, scopeOrgId]);

  const notifyRef = useRef(notify);
  useEffect(() => { notifyRef.current = notify; }, [notify]);

  const load = useCallback(async (signal) => {
    setLoading(true);
    setEmptyMessage('');
    try {
      const res = await config.fetch(report, { classId, deptCategory, period });
      if (signal?.aborted) return;
      setData({
        period: res.data?.period,
        columnDefs: Array.isArray(res.data?.columnDefs) ? res.data.columnDefs : [],
        rowData: Array.isArray(res.data?.rowData) ? res.data.rowData : [],
      });
    } catch (err) {
      if (signal?.aborted) return;
      setData({ columnDefs: [], rowData: [] });
      if (err?.response?.status === 404) {
        setEmptyMessage(period ? 'No HR snapshot was recorded for that month.' : 'Data not found.');
      } else {
        setEmptyMessage('Could not load the report.');
        notifyRef.current?.(COMMON_TOASTS.loadFailed('The report'));
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [config, report, classId, deptCategory, period]);

  useEffect(() => {
    const controller = { aborted: false };
    const timer = setTimeout(() => load(controller), 0);
    return () => {
      clearTimeout(timer);
      controller.aborted = true;
    };
  }, [load]);

  const base = useMemo(() => {
    let cols = dropMetaColumns(data.columnDefs);
    if (config.sortColumns) cols = sortColumns(cols, config.keep || [config.labelKey]);
    return { cols, rows: trimLabels(zeroToBlank(data.rowData), config.labelKey) };
  }, [data, config]);

  // Organisation and department choices come from the report itself, so they always match it.
  const orgOptions = useMemo(
    () => orgNamesIn(base.cols, base.rows, { mode: config.orgFilter, labelKey: config.labelKey, keep: config.keep || [] }),
    [base, config]
  );
  const departmentOptions = useMemo(
    () => (config.filters?.department ? [...new Set(base.rows.map((r) => r[config.labelKey]).filter(Boolean))] : []),
    [base, config]
  );

  const defaultOrg = useMemo(() => {
    if (isMinistryView) return '';
    return orgOptions.find((o) => normaliseOrgName(o) === normaliseOrgName(sessionOrgName)) || '';
  }, [isMinistryView, orgOptions, sessionOrgName]);
  // Organisation users only ever see their own organisation.
  const orgName = isMinistryView ? orgChoice ?? '' : defaultOrg;
  const noOwnData = !isMinistryView && !defaultOrg;

  const { rows, columns } = useMemo(() => {
    let cols = base.cols;
    let rowList = base.rows;

    // Their organisation is not in the report: show nothing rather than everyone else's figures.
    if (noOwnData) rowList = [];

    if (department) rowList = rowList.filter((r) => r[config.labelKey] === department);

    if (orgName) {
      if (config.orgFilter === 'rows') {
        rowList = rowList.filter((r) => normaliseOrgName(r[config.labelKey]) === normaliseOrgName(orgName));
      } else {
        cols = columnsForOrg(cols, orgName, { mode: config.orgFilter, keep: [config.labelKey, ...(config.keep || [])] });
        if (config.orgFilter === 'group') {
          const fields = leafColumns(cols).map((c) => c.field).filter((f) => f && f !== config.labelKey);
          rowList = dropEmptyRows(rowList, fields);
        }
      }
    }

    const serial = {
      headerName: 'S.No',
      minWidth: 56,
      value: (row, i) => (config.serial ? config.serial(row) : i + 1),
    };
    const labelCol = (c) => (c.field === config.labelKey ? { ...c, minWidth: 220, align: 'left', emphasis: true } : c);

    return { rows: rowList, columns: [serial, ...cols.map(labelCol)] };
  }, [base, config, orgName, department, noOwnData]);

  const getTotals = useCallback(
    (shown) => (config.totals ? totalRow(shown, { labelKey: config.labelKey }) : null),
    [config]
  );

  // Cluster rows and department rows carry different names, so a chosen department is cleared.
  const changeCluster = (next) => {
    setWithCluster(next);
    setDepartment('');
  };

  const resetFilters = () => {
    setOrgChoice(null);
    setDepartment('');
    setClassId('');
    setWithCluster(true);
    setPeriodValue('');
  };

  const filtersActive =
    orgName !== defaultOrg ||
    Boolean(department || classId || (supportsPeriod && periodValue)) ||
    (showClusterToggle && !withCluster);
  const clusterLabel = withCluster ? 'With Cluster' : 'Without Cluster';

  const filters = (
    <>
      {categoryFilter}
      {supportsPeriod && (
        <FilterSelect
          label="Period"
          value={periodValue}
          onChange={setPeriodValue}
          options={periodOptions}
          placeholder="Current position"
        />
      )}
      {isMinistryView && (
        <FilterSelect
          label="Organisation"
          value={orgName}
          onChange={setOrgChoice}
          options={orgOptions.map((o) => ({ value: o, label: o }))}
        />
      )}
      {showClusterToggle && (
        <ToggleField
          label="Department Cluster"
          checked={withCluster}
          onChange={changeCluster}
          onLabel="With Cluster"
          offLabel="Without Cluster"
        />
      )}
      {config.filters?.department && (
        <FilterSelect
          label={showClusterToggle && withCluster ? 'Department Cluster' : 'Department'}
          value={department}
          onChange={setDepartment}
          options={departmentOptions.map((d) => ({ value: d, label: d }))}
        />
      )}
      {config.filters?.class && (
        <FilterSelect label="Class" value={classId} onChange={setClassId} options={CLASS_FILTER_OPTIONS} />
      )}
    </>
  );

  return (
    <ReportLayout
      report={report}
      meta={[
        portCategoryLabel(report),
        showClusterToggle && clusterLabel,
        // The backend sends period ("MM/YYYY") for a snapshot month and for Non-Major Ports' upload month
        data.period ? `Month ${data.period}` : supportsPeriod && 'Current position',
      ]
        .filter(Boolean)
        .join(' • ')}
      onBack={onBack}
      filtersActive={filtersActive}
      rows={rows}
      columns={columns}
      getTotals={getTotals}
      loading={loading}
      onRefresh={() => load()}
      filters={filters}
      onResetFilters={resetFilters}
      notify={notify}
      emptyMessage={emptyMessage || 'No data available'}
    />
  );
}