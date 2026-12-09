import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, Save, Building, Award, Hash } from 'lucide-react';
import Table from '../../../../components/Table';
import VacancyActivityModal from './components/VacancyActivityModal';
import { EditActionButton, CodeText, PostCodeTag } from '../../components/HrFormControls';
import { toInputDate } from './vacancyActivityForm';
import { fetchHrVacancyDetails, updateAllVacancies, fetchHrPostDetails } from '../../api';
import { alignHrColumns } from '../../utils/tableAlignment';
import { buildAddEmployeeUrl, vacancyDetailsPath } from '../../utils/addEmployeeHandoff';
import { createTableExporter } from '../../utils/exportTable';
import { COMMON_TOASTS, getErrorMessage } from '../../../../utils/notify';
import { HR_TOASTS } from '../../toastMessages';
import { EXPECTED_METHODS, ACTUAL_MODES, EXEMPTION_REASONS, isExemptReason, COL_LABELS } from './vacantDetailsConfig';
import ExemptionHeaderComponent from './components/ExemptionHeader';
import { HrColumnPicker, HrCopyExport, HrRowsSelect, HrSearchBox } from '../../components/HrListToolbar';

/* ────────────────────────────────────────────────────────────────────────────
   Date cell
──────────────────────────────────────────────────────────────────────────── */

// Accepted range for a typed date of arise in vacancy (yyyy-mm-dd compares as text)
const MIN_DATE = '1900-01-01';
const MAX_DATE = '2100-12-31';
const isDateInRange = (iso) => !iso || (iso >= MIN_DATE && iso <= MAX_DATE);

const DATE_ERRORS = {
  invalid: 'this date is incomplete or does not exist (for example 31 September or 30 February). Check the day, month and 4-digit year.',
  range: 'the year must be between 1900 and 2100.',
};

function DateCell({ value, disabled, className, onCommit, onValidityChange, onDirtyChange }) {
  const [draft, setDraft] = useState(value || '');
  // A date already wrong in the database (e.g. 1223) shows red straight away
  const [error, setError] = useState(isDateInRange(value) ? '' : DATE_ERRORS.range);

  // The parent passes new arrows each render; read them through refs
  const validityRef = useRef(onValidityChange);
  const dirtyRef = useRef(onDirtyChange);
  useEffect(() => {
    validityRef.current = onValidityChange;
    dirtyRef.current = onDirtyChange;
  }, [onValidityChange, onDirtyChange]);

  // Follow outside changes (reload after save, edits reset)
  useEffect(() => {
    setDraft(value || '');
    setError(isDateInRange(value) ? '' : DATE_ERRORS.range);
  }, [value]);

  // Tell the page about this cell; a removed cell is neither invalid nor dirty
  useEffect(() => {
    validityRef.current?.(error);
  }, [error]);
  useEffect(() => {
    dirtyRef.current?.(draft !== (value || ''));
  }, [draft, value]);
  useEffect(() => () => {
    validityRef.current?.('');
    dirtyRef.current?.(false);
  }, []);

  // Escape blurs the input too; that blur must not commit the abandoned draft
  const cancellingRef = useRef(false);

  const commit = (e) => {
    if (cancellingRef.current) {
      cancellingRef.current = false;
      return;
    }
    if (e.target.validity?.badInput) {
      setError(DATE_ERRORS.invalid);
      return;
    }
    if (!isDateInRange(draft)) {
      setError(DATE_ERRORS.range);
      return;
    }
    setError('');
    if (draft !== (value || '')) onCommit(draft);
  };

  const cancel = (input) => {
    setDraft(value || '');
    setError(isDateInRange(value) ? '' : DATE_ERRORS.range);
    cancellingRef.current = true;
    input.blur();
  };

  return (
    <input
      type="date"
      min={MIN_DATE}
      max={MAX_DATE}
      value={draft}
      disabled={disabled}
      title={error ? error.charAt(0).toUpperCase() + error.slice(1) : undefined}
      aria-invalid={error ? true : undefined}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        // A corrected, complete date clears the red state at once (Save turns green again)
        if (next && isDateInRange(next)) setError('');
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') cancel(e.currentTarget);
      }}
      className={`${className} ${error ? '!border-red-500 !ring-1 !ring-red-500 bg-red-50 dark:bg-red-950/40' : ''}`}
    />
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   Component
──────────────────────────────────────────────────────────────────────────── */

export default function VacantDetails({
  postId: propPostId,
  postName: propPostName,
  departmentName: propDeptName,
  className: propClassName,
  isLive: propIsLive,
  onBack,
  onAddEmployee,
  notify,
  permissions
}) {
  const params = useParams();
  const navigate = useNavigate();

  const postId = propPostId || params.postId;
  const isLive = propIsLive !== undefined ? propIsLive : params.isLive != null ? Number(params.isLive) : 1;
  // Abolished vacancies are history: shown as plain values with no editing or activity updates.
  const readOnly = Number(isLive) === 0;

  const { orgId } = permissions;
  const userCanEdit = permissions.canEdit;

  const notifierRef = useRef(notify);
  useEffect(() => {
    notifierRef.current = notify;
  }, [notify]);

  // Takes a toast definition (HR_TOASTS / COMMON_TOASTS)
  const sendNotification = useCallback((toast) => notifierRef.current?.(toast), []);

  const handleBack = () => {
    if (typeof onBack === 'function') onBack();
    else navigate('/hr/hr-management/vacancy-management');
  };


  // Post meta (auto-fetched if the page was opened directly)
  const [remotePostMeta, setRemotePostMeta] = useState(null);

  useEffect(() => {
    if (!propPostName || !propDeptName) {
      if (postId && orgId) {
        fetchHrPostDetails(orgId)
          .then((r) => {
            const posts = r.data?.data?.posts || r.data || [];
            const match = posts.find((p) => String(p.post_id) === String(postId));
            if (match) {
              setRemotePostMeta({
                postName: match.post_name || `Post ${postId}`,
                departmentName: match.department || '--',
                className: match.class || 'General'
              });
            }
          })
          .catch(() => {});
      }
    }
  }, [postId, orgId, propPostName, propDeptName]);

  const postMeta = useMemo(() => {
    if (propPostName && propDeptName) {
      return {
        postName: propPostName,
        departmentName: propDeptName,
        className: propClassName || 'General'
      };
    }
    return remotePostMeta || {
      postName: propPostName || '',
      departmentName: propDeptName || '',
      className: propClassName || 'General'
    };
  }, [propPostName, propDeptName, propClassName, remotePostMeta]);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState([]);
  const [rowEdits, setRowEdits] = useState({});
  const [invalidDates, setInvalidDates] = useState({});
  const [typingDates, setTypingDates] = useState({});
  const handleDateValidity = useCallback((rowKey, postCode, message) => {
    setInvalidDates((prev) => {
      if (!message) {
        if (!(rowKey in prev)) return prev;
        const next = { ...prev };
        delete next[rowKey];
        return next;
      }
      const cur = prev[rowKey];
      return cur && cur.message === message && cur.postCode === postCode
        ? prev
        : { ...prev, [rowKey]: { postCode, message } };
    });
  }, []);
  const handleDateDirty = useCallback((rowKey, dirty) => {
    setTypingDates((prev) => {
      if (Boolean(prev[rowKey]) === dirty) return prev;
      const next = { ...prev };
      if (dirty) next[rowKey] = true;
      else delete next[rowKey];
      return next;
    });
  }, []);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [pageSize, setPageSize] = useState(10);

  const [visibleCols, setVisibleCols] = useState({
    sNo: true,
    post_code: true,
    to_be_filled_through: true,
    method_of_appointment: true,
    date_of_arise_in_vacancy: true,
    reason_for_exemption: true,
    action: true
  });
  const [abolishRows, setAbolishRows] = useState([]);

  // Row whose activity popup is open (the popup loads its own data)
  const [activityRow, setActivityRow] = useState(null);

  const loadVacancyDetails = useCallback(async ({ keepEditsExcept, silent = false } = {}) => {
    if (!postId) return;
    if (!silent) setLoading(true);
    try {
      const r = await fetchHrVacancyDetails(postId, isLive);
      let list = [];
      if (r.data?.vacancies && Array.isArray(r.data.vacancies)) list = r.data.vacancies;
      else if (Array.isArray(r.data)) list = r.data;
      else if (r.data?.data && Array.isArray(r.data.data)) list = r.data.data;
      setData(list);

      const abolitions = Array.isArray(r.data?.exceptionPost) ? r.data.exceptionPost : [];
      setAbolishRows(abolitions);

      if (Array.isArray(r.data?.abolishStatus) && r.data.abolishStatus.length > 0) {
        const req = r.data.abolishStatus[0]?.abolish_required !== false;
        if (!req) {
          // Only when it changes: a new object on every load rebuilt all columns (another refresh)
          setVisibleCols((prev) => (prev.reason_for_exemption ? { ...prev, reason_for_exemption: false } : prev));
        }
      }

      if (keepEditsExcept === undefined) {
        setRowEdits({});
      } else {
        setRowEdits((prev) => {
          const next = { ...prev };
          delete next[keepEditsExcept];
          return next;
        });
      }
    } catch {
      sendNotification(COMMON_TOASTS.loadFailed('The vacancy details'));
      setData([]);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [postId, isLive, sendNotification]);

  // Deferred a tick so the load's setState does not run synchronously in the effect
  useEffect(() => {
    const timer = setTimeout(() => loadVacancyDetails(), 0);
    return () => clearTimeout(timer);
  }, [loadVacancyDetails]);

  // Debounce search
  useEffect(() => {
    const h = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(h);
  }, [searchTerm]);


  // Inline table edits
  const handleInlineChange = (rowId, field, value) => {
    setRowEdits((prev) => {
      const updated = { ...(prev[rowId] || {}), [field]: value };
      return { ...prev, [rowId]: updated };
    });
  };

  // Payload for /update-all-vacancies of one edited row (key = row id or post code)
  const buildVacancyRowPayload = useCallback(
    (key) => {
      const orig = data.find((d) => String(d.id || d.post_code) === String(key)) || {};
      const edit = rowEdits[key] || {};
      const reason =
        edit.reason_for_exemption !== undefined ? edit.reason_for_exemption : orig.reason_for_exemption || '';

      const chosenExpected =
        edit.to_be_filled_through !== undefined
          ? edit.to_be_filled_through
          : edit.vacancy_type !== undefined
            ? edit.vacancy_type
            : (orig.to_be_filled_through || orig.vacancy_type);

      return {
        id: orig.id,
        post_code: orig.post_code,
        vacancy_type: chosenExpected || null,
        to_be_filled_through: chosenExpected || null,
        method_of_appointment:
          edit.method_of_appointment !== undefined ? edit.method_of_appointment : orig.method_of_appointment,
        vacancy_arise_date:
          edit.date_of_arise_in_vacancy !== undefined
            ? edit.date_of_arise_in_vacancy
            : orig.date_of_arise_in_vacancy
              ? toInputDate(orig.date_of_arise_in_vacancy)
              : null,
        // Exempt from abolition = a reason is chosen; clearing the reason removes the exemption.
        // The flag is still sent so the backend's abolition queries stay in step.
        exemption: isExemptReason(reason) ? 1 : 0,
        reasonForExemption: isExemptReason(reason) ? reason : null,
        abolish_date: orig.date_of_abolish || null
      };
    },
    [data, rowEdits]
  );

  const handleSaveInlineEdits = async () => {
    const editKeys = Object.keys(rowEdits);
    if (editKeys.length === 0) {
      sendNotification(HR_TOASTS.noUnsavedChanges());
      return;
    }

    // Visible cells already hold Save while a date is invalid (see the footer). This also covers
    // rows on another grid page and dates that were already wrong in the database.
    const payloads = editKeys.map(buildVacancyRowPayload);
    const badRows = payloads.filter((p) => !isDateInRange(p.vacancy_arise_date));
    if (badRows.length > 0) {
      sendNotification(
        HR_TOASTS.vacanciesUpdateFailed(
          `Correct the Date of Arise in Vacancy for post code ${badRows.map((p) => p.post_code).join(', ')} ` +
          '(a full date with a year between 1900 and 2100).'
        )
      );
      return;
    }

    // One overlay for the whole save: the reload is awaited and silent, so the table
    // refreshes once instead of flashing loading -> loaded -> loading -> loaded.
    setSaving(true);
    try {
      await updateAllVacancies(payloads);
      sendNotification(HR_TOASTS.vacanciesUpdated(postMeta.postName));
      await loadVacancyDetails({ silent: true });
    } catch (err) {
      sendNotification(HR_TOASTS.vacanciesUpdateFailed(getErrorMessage(err)));
    } finally {
      setSaving(false);
    }
  };

  const handleAddEmployee = useCallback(
    async ({ postCode }) => {
      const row = data.find((d) => d.post_code === postCode);
      const key = row ? String(row.id || row.post_code) : null;
      if (key && rowEdits[key]) {
        try {
          await updateAllVacancies([buildVacancyRowPayload(key)]);
          setRowEdits((prev) => {
            const rest = { ...prev };
            delete rest[key];
            return rest;
          });
        } catch (err) {
          sendNotification(HR_TOASTS.vacanciesUpdateFailed(getErrorMessage(err)));
          loadVacancyDetails();
          return;
        }
      }
      navigate(buildAddEmployeeUrl({ postCode, returnTo: vacancyDetailsPath(postId, isLive) }));
    },
    [data, rowEdits, buildVacancyRowPayload, sendNotification, loadVacancyDetails, navigate, postId, isLive]
  );

  /* ── Open the activity popup for the row's Actual Mode of Filling ── */
  const handleOpenActivityModal = useCallback(
    async (row) => {
      const code = row.post_code;
      // Get the effective mode - prioritizing any row edit that was just chosen in the dropdown
      const rowKey = row.rowKey || row.post_code || row.id;
      const edits = rowEdits[rowKey] || {};

      const effectiveExpected =
        edits.to_be_filled_through !== undefined
          ? edits.to_be_filled_through
          : edits.vacancy_type !== undefined
            ? edits.vacancy_type
            : (row.to_be_filled_through || row.vacancy_type || '');

      const effectiveActual =
        edits.method_of_appointment !== undefined
          ? edits.method_of_appointment
          : (row.method_of_appointment || '');

      const rawMode = String(effectiveActual).trim();

      const effectiveDate =
        edits.date_of_arise_in_vacancy !== undefined
          ? edits.date_of_arise_in_vacancy
          : row.date_of_arise_in_vacancy;

      const effectiveReason =
        edits.reason_for_exemption !== undefined
          ? edits.reason_for_exemption
          : (row.reason_for_exemption || '');

      const isModeEmpty =
        !rawMode ||
        rawMode.toLowerCase() === '-- select actual mode of filling --' ||
        rawMode.toLowerCase().startsWith('-- select') ||
        rawMode.toLowerCase() === 'null' ||
        rawMode.toLowerCase() === 'undefined';

      const isExpectedEmpty =
        !effectiveExpected ||
        effectiveExpected.toLowerCase().startsWith('-- select');

      const missingFields = [];
      if (!code) missingFields.push('Post Code');
      if (isExpectedEmpty) missingFields.push('Expected Method of Filling (as per RR)');
      if (isModeEmpty) missingFields.push('Actual Mode of Filling');
      if (!effectiveDate) missingFields.push('Date of Arise in Vacancy');

      if (missingFields.length > 0) {
        sendNotification(HR_TOASTS.vacancyFieldsMissing(missingFields));
        return;
      }

      setActivityRow({
        rowKey,
        postCode: code,
        postName: row.post_name || postMeta.postName || '',
        method: rawMode,
        expectedMethod: effectiveExpected,
        dateOfVacancy: effectiveDate,
        reasonForExemption: effectiveReason,
      });
    },
    [sendNotification, postMeta.postName, rowEdits]
  );

  const openActivityRef = useRef(handleOpenActivityModal);
  useEffect(() => {
    openActivityRef.current = handleOpenActivityModal;
  }, [handleOpenActivityModal]);

  /* ── Table data ── */
  const filteredData = useMemo(() => {
    return data
      .filter((row) => {
        if (debouncedSearch.trim()) {
          const q = debouncedSearch.toLowerCase();
          if (
            !String(row.post_code || '').toLowerCase().includes(q) &&
            !String(row.vacancy_type || row.to_be_filled_through || '').toLowerCase().includes(q) &&
            !String(row.method_of_appointment || '').toLowerCase().includes(q) &&
            !String(row.reason_for_exemption || '').toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .map((item, i) => {
        const rowId = item.id || item.post_code;
        const edits = rowEdits[rowId] || {};
        const isExpiringThisMonth =
          Array.isArray(abolishRows) &&
          abolishRows.some(
            (a) =>
              a.post_code === item.post_code &&
              (a.abolished_post === 'Live till this month' || a.abolished_post === 'Abolished this month')
          );
        const isAbolished =
          Array.isArray(abolishRows) &&
          abolishRows.some(
            (a) =>
              a.post_code === item.post_code &&
              (a.abolished_post === 'Yes' || a.abolished_post === 'Abolished this month')
          );
        return {
          ...item,
          ...edits,
          sNo: i + 1,
          rowKey: rowId,
          isExpiringThisMonth,
          isAbolished,
          postStatus: isAbolished ? 'Abolished' : 'Live'
        };
      });
  }, [data, debouncedSearch, rowEdits, abolishRows]);

  const totalCount = filteredData.length;

  // Copy / Export: the searched rows, visible data columns only.
  // Built on click: sendNotification reads the notifier ref, which must not happen during render.
  const runExport = (kind) => {
    const fields = {
      post_code: {},
      to_be_filled_through: { value: (r) => r.vacancy_type || r.to_be_filled_through || '' },
      method_of_appointment: {},
      date_of_arise_in_vacancy: {
        value: (r) => {
          const iso = toInputDate(r.date_of_arise_in_vacancy);
          return iso || '';
        },
      },
      reason_for_exemption: {},
    };
    const title = `${readOnly ? 'Abolished' : 'Live'} Vacancies - ${postMeta.postName || 'Post'}`;
    return createTableExporter({
      loadRows: () => filteredData,
      getColumns: () => Object.keys(fields)
        .filter((f) => visibleCols[f])
        .map((f) => ({ field: f, label: COL_LABELS[f], ...fields[f] })),
      notify: sendNotification,
      title,
      fileName: title,
      sheetName: 'Vacancies',
      label: 'Vacancy list',
    })[kind]();
  };

  // A date typed but not yet committed (the user is still in the field) counts as a change too
  const unsavedCount = new Set([...Object.keys(rowEdits), ...Object.keys(typingDates)]).size;
  const hasUnsavedEdits = unsavedCount > 0;
  const invalidDateList = Object.values(invalidDates);
  const hasInvalidDates = invalidDateList.length > 0;

  const inlineCtl =
    'w-full text-xs font-medium py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60';

  const plainValue = (value) => (
    <span className="text-sm text-slate-700 dark:text-slate-200 whitespace-normal break-words">{value || '—'}</span>
  );
  const plainDate = (value) => {
    const iso = toInputDate(value);
    return plainValue(iso || '');
  };

  const columnDefs = useMemo(
    () => [
      {
        field: 'sNo', headerName: 'S.No', flex: 0.5, minWidth: 80, maxWidth: 95, pinned: 'left',
        sortable: true, filter: false, suppressMenu: true,
        headerClass: 'text-center font-extrabold no-header-wrap', cellClass: 'text-center font-bold flex items-center justify-center',
        hide: !visibleCols.sNo,
        cellRenderer: (p) => {
          const row = p.data;
          return (
            <div className="flex items-center justify-center gap-1.5">
              <span className="text-center font-bold text-slate-700 dark:text-slate-300">{row?.sNo}</span>
              {row?.isExpiringThisMonth && (
                <span
                  title="Expiring/Abolishing this month"
                  className="w-2 h-2 rounded-full bg-amber-500 animate-pulse inline-block"
                />
              )}
            </div>
          );
        }
      },
      {
        field: 'post_code', headerName: 'Post Code', flex: 0.9, minWidth: 150, maxWidth: 180, pinned: 'left',
        headerClass: 'text-center font-extrabold', cellClass: 'text-center flex items-center justify-center',
        hide: !visibleCols.post_code,
        cellRenderer: (p) => (
          <PostCodeTag>{p.value}</PostCodeTag>
        )
      },
      {
        field: 'to_be_filled_through', headerName: 'Expected Method of Filling (as per RR)', flex: 2.2, minWidth: 290,
        valueGetter: (p) => p.data?.vacancy_type || p.data?.to_be_filled_through || '',
        headerClass: 'text-center font-extrabold', cellClass: 'text-center flex items-center justify-center p-1',
        hide: !visibleCols.to_be_filled_through,
        cellRenderer: (p) => {
          const row = p.data;
          if (!row) return null;
          if (readOnly) return plainValue(row.vacancy_type || row.to_be_filled_through);
          return (
            <select
              value={row.vacancy_type || row.to_be_filled_through || ''}
              disabled={!userCanEdit}
              onChange={(e) => {
                handleInlineChange(row.rowKey, 'vacancy_type', e.target.value);
                handleInlineChange(row.rowKey, 'to_be_filled_through', e.target.value);
              }}
              className={inlineCtl}
            >
              <option value="">-- Select Expected Method of Filling --</option>
              {EXPECTED_METHODS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          );
        }
      },
      {
        field: 'method_of_appointment', headerName: 'Actual Mode of Filling', flex: 2.0, minWidth: 250,
        headerClass: 'text-center font-extrabold', cellClass: 'text-center flex items-center justify-center p-1',
        hide: !visibleCols.method_of_appointment,
        cellRenderer: (p) => {
          const row = p.data;
          if (!row) return null;
          if (readOnly) return plainValue(row.method_of_appointment);
          return (
            <select
              value={row.method_of_appointment || ''}
              disabled={!userCanEdit}
              onChange={(e) => handleInlineChange(row.rowKey, 'method_of_appointment', e.target.value)}
              className={inlineCtl}
            >
              <option value="">-- Select Actual Mode of Filling --</option>
              {ACTUAL_MODES.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          );
        }
      },
      {
        field: 'date_of_arise_in_vacancy', headerName: 'Date of Arise in Vacancy', flex: 1.0, minWidth: 160, maxWidth: 185,
        headerClass: 'text-center font-extrabold', cellClass: 'text-center flex items-center justify-center p-1',
        hide: !visibleCols.date_of_arise_in_vacancy,
        cellRenderer: (p) => {
          const row = p.data;
          if (!row) return null;
          if (readOnly) return plainDate(row.date_of_arise_in_vacancy);
          return (
            <DateCell
              value={toInputDate(row.date_of_arise_in_vacancy)}
              disabled={!userCanEdit}
              onCommit={(v) => handleInlineChange(row.rowKey, 'date_of_arise_in_vacancy', v)}
              onValidityChange={(message) => handleDateValidity(row.rowKey, row.post_code, message)}
              onDirtyChange={(dirty) => handleDateDirty(row.rowKey, dirty)}
              className={inlineCtl}
            />
          );
        }
      },
      {
        field: 'reason_for_exemption',
        headerName: 'Reason for Exemption from Abolition',
        headerComponent: readOnly ? undefined : ExemptionHeaderComponent,
        flex: 2.3,
        minWidth: 280,
        headerClass: 'text-center font-extrabold',
        cellClass: 'text-center flex items-center justify-center p-1',
        hide: !visibleCols.reason_for_exemption,
        cellRenderer: (p) => {
          const row = p.data;
          if (!row) return null;
          if (readOnly) return plainValue(row.reason_for_exemption);
          return (
            <select
              value={row.reason_for_exemption || ''}
              disabled={!userCanEdit}
              onChange={(e) => handleInlineChange(row.rowKey, 'reason_for_exemption', e.target.value)}
              className={inlineCtl}
            >
              <option value="">-- Select Reason for Exemption --</option>
              {EXEMPTION_REASONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          );
        }
      },
      {
        field: 'action', headerName: 'Update', flex: 0.6, minWidth: 95, maxWidth: 110, pinned: 'right',
        sortable: false, filter: false, suppressMenu: true,
        headerClass: 'text-center font-extrabold no-header-wrap', cellClass: 'text-center flex items-center justify-center py-1',
        hide: readOnly || !visibleCols.action,
        cellRenderer: (p) => {
          const row = p.data;
          if (!row) return null;
          return (
            <EditActionButton
              label={`Update stages & post activity for ${row.post_code}`}
              onClick={() => openActivityRef.current(row)}
            />
          );
        }
      }
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- plainValue/plainDate are pure formatters; handleInlineChange only calls setRowEdits
    [visibleCols, userCanEdit, readOnly]
  );


  /* ────────────────────────────────────────────────────────────────────────
     Render
  ──────────────────────────────────────────────────────────────────────── */

  // Text columns left, numeric/code/date columns centred (see utils/tableAlignment)
  const alignedColumns = useMemo(() => ({ columnDefs: alignHrColumns(columnDefs) }), [columnDefs]);

  if (!orgId) {
    return (
      <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm font-semibold text-slate-500">
        Your session does not include an organisation, so vacancy details cannot be loaded. Please sign in again.
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fade-in relative">

      {/* ── Post Header & Details Card ── */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="p-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl transition cursor-pointer flex items-center justify-center shrink-0 border border-slate-200 dark:border-slate-700 shadow-2xs group"
            title="Back to Vacancy Management"
            aria-label="Back to Vacancy Management"
          >
            <ArrowLeft size={16} className="text-slate-600 dark:text-slate-300 group-hover:-translate-x-0.5 transition-transform" />
          </button>

          <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight shrink-0">
            {postMeta.postName || `Post ${postId}`}
          </h1>

          <div className="hidden sm:block h-5 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />

          <div className="flex flex-wrap items-center gap-2">
            {/* Department */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/60 shadow-2xs text-xs">
              <Building size={13} className="text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="text-slate-500 dark:text-slate-400 font-medium">Department:</span>
              <span className="font-bold text-blue-950 dark:text-blue-100">
                {postMeta.departmentName || 'Not Assigned'}
              </span>
            </div>

            {/* Class */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-50/80 dark:bg-purple-950/40 border border-purple-200/80 dark:border-purple-800/60 shadow-2xs text-xs">
              <Award size={13} className="text-purple-600 dark:text-purple-400 shrink-0" />
              <span className="text-slate-500 dark:text-slate-400 font-medium">Class:</span>
              <span className="font-bold text-purple-950 dark:text-purple-100">
                {postMeta.className || 'General'}
              </span>
            </div>

            {/* Post ID */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 shadow-2xs text-xs">
              <Hash size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-slate-500 dark:text-slate-400 font-medium">Post ID:</span>
              <CodeText>{postId}</CodeText>
            </div>
          </div>
        </div>
      </div>

      {/* ── Main Table Card ── */}
      <div className="module-card space-y-4">
        {/* Toolbar */}
        <div className="flex flex-col lg:flex-row gap-3 items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <span>Total Posts: {totalCount}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-end">
            <HrSearchBox
              className="relative min-w-[220px] flex-1 sm:flex-initial"
              placeholder="Search post code, method..."
              value={searchTerm}
              onChange={setSearchTerm}
            />
            <HrRowsSelect value={pageSize} onChange={setPageSize} />
            <HrColumnPicker
              columns={Object.keys(visibleCols)
                .filter((col) => !(readOnly && col === 'action'))
                .map((col) => ({ key: col, label: COL_LABELS[col] || col, visible: visibleCols[col] }))}
              onToggle={(col) => setVisibleCols((prev) => ({ ...prev, [col]: !prev[col] }))}
            />
            <HrCopyExport onCopy={() => runExport('copy')} onExcel={() => runExport('excel')} onPdf={() => runExport('pdf')} />
          </div>
        </div>

        {/* Table grid */}
        <div className="ag-theme-quartz module-datalist-grid w-full relative border border-slate-200 rounded-2xl overflow-hidden shadow-sm dark:border-slate-800 min-h-[300px]">
          {(loading || saving) && (
            <div className="absolute inset-0 bg-white/70 dark:bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-20 rounded-xl">
              <div className="flex flex-col items-center space-y-2">
                <Loader2 className="h-8 w-8 text-[#0f417a] dark:text-blue-400 animate-spin" />
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  {saving ? 'Saving changes...' : 'Loading vacancy records...'}
                </span>
              </div>
            </div>
          )}

          <Table
            rowData={filteredData}
            columnDefs={alignedColumns.columnDefs}
            // Stable row identity: an edit updates the row in place instead of replacing it
            getRowId={(p) => String(p.data.rowKey)}
            pagination={true}
            paginationPageSize={pageSize}
            headerHeight={54}
            rowHeight={48}
            rowClassRules={{
              'opacity-60 bg-slate-50/60 dark:bg-slate-900/60': (p) => !!p.data?.isAbolished
            }}
          />
        </div>

        {/* Actions below datatable */}
        {!readOnly && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <div>
            {hasInvalidDates ? (
              <span role="alert" className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 px-3 py-1.5 rounded-lg">
                <span className="w-2 h-2 rounded-full bg-red-500" />
                <span>
                  {invalidDateList.map(({ postCode, message }) => (
                    <span key={postCode} className="block">
                      Date of Arise in Vacancy for post code {postCode}: {message}
                    </span>
                  ))}
                </span>
              </span>
            ) : hasUnsavedEdits ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-1.5 rounded-lg">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                You have unsaved changes in {unsavedCount} post{unsavedCount > 1 ? 's' : ''}
              </span>
            ) : (
              <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">All changes saved</span>
            )}
          </div>

          <button
            type="button"
            onClick={handleSaveInlineEdits}
            disabled={loading || saving || !hasUnsavedEdits || hasInvalidDates}
            className={`inline-flex items-center space-x-2 px-5 py-2.5 text-xs sm:text-sm font-bold rounded-xl shadow-xs transition cursor-pointer ${
              hasUnsavedEdits && !hasInvalidDates
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20 hover:shadow-md'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed border border-slate-200 dark:border-slate-700'
            } disabled:opacity-60`}
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
        )}
      </div>

      {activityRow && (
        <VacancyActivityModal
          key={activityRow.rowKey}
          target="vacant"
          onClose={() => setActivityRow(null)}
          post={{ code: activityRow.postCode, name: activityRow.postName, id: postId }}
          method={activityRow.method}
          expectedMethod={activityRow.expectedMethod}
          dateOfVacancy={activityRow.dateOfVacancy}
          reasonForExemption={activityRow.reasonForExemption}
          userCanEdit={userCanEdit}
          notify={sendNotification}
          onAddEmployee={onAddEmployee || handleAddEmployee}
          // Silent: the popup has just closed, the rows update in place without a loading flash
          onSuccess={() => loadVacancyDetails({ keepEditsExcept: activityRow.rowKey, silent: true })}
        />
      )}
    </div>
  );
}