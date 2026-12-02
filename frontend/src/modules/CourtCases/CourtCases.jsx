import React from "react";
import { Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Handshake, Gavel, Users, FileEdit, FilePieChart } from "lucide-react";
import InternalNavigation from "../../components/InternalNavigation";

import ArbitrationList from "./pages/ArbitrationList";
import LitigationList from "./pages/LitigationList";
import ConciliationList from "./pages/ConciliationList";
import ArbitrationForm from "./forms/ArbitrationForm";
import LitigationForm from "./forms/LitigationForm";
import ConciliationForm from "./forms/ConciliationForm";

import ReportsList from "./reports/ReportsList";
import ReportViewer from "./reports/ReportViewer";
import { useCourtCasePermissions } from "./hooks/useCourtCasePermissions";

export const BASE_PATH = "/legal/court-cases";

const MAIN_TABS = [
  { id: "arbitration",  label: "Arbitration",  icon: Handshake },
  { id: "litigation",   label: "Litigation",   icon: Gavel },
  { id: "conciliation", label: "Conciliation", icon: Users },
  { id: "input-form",   label: "Input Forms",  icon: FileEdit },
  { id: "reports",      label: "Reports",      icon: FilePieChart },
];

const FORM_TABS = [
  { key: "arbitration",  label: "Arbitration Data",  icon: Handshake },
  { key: "litigation",   label: "Litigation Data",   icon: Gavel },
  { key: "conciliation", label: "Conciliation Data", icon: Users },
];

const TITLES = {
  arbitration: "",
  litigation: "",
  conciliation: "",
  "input-form": "Input Forms",
  reports: "",
};

const TabButton = ({ active, onClick, icon: Icon, label }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition whitespace-nowrap
      ${active ? "bg-[#0f3d7a] text-white shadow-md" : "text-slate-500 hover:bg-slate-100"}`}
  >
    <Icon size={16} /> {label}
  </button>
);

const NoAccess = ({ message }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
    {message}
  </div>
);

function InputFormPage({ triggerNotification }) {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const active = pathname.split("/").filter(Boolean).pop();

  // edit link (?edit= or ?caseId=) needs update permission, a new case needs create permission
  const { canAdd, canEdit } = useCourtCasePermissions();
  const query = new URLSearchParams(search);
  const isEdit = Boolean(query.get("edit") || query.get("caseId"));

  // checked here so that a blocked form never mounts or calls any API
  if (!(isEdit ? canEdit : canAdd)) {
    return <NoAccess message={`You do not have permission to ${isEdit ? "edit" : "add"} Court Cases.`} />;
  }

  return (
    <>
      {/* these tabs open blank forms, so they need create permission */}
      {canAdd && (
        <div className="mb-6 flex flex-wrap gap-2 border-b border-slate-200 pb-4">
          {FORM_TABS.map((t) => (
            <TabButton
              key={t.key}
              active={active === t.key}
              icon={t.icon}
              label={t.label}
              onClick={() => navigate(`${BASE_PATH}/input-form/${t.key}`)}
            />
          ))}
        </div>
      )}

      <Routes>
        <Route path="arbitration"  element={<ArbitrationForm  triggerNotification={triggerNotification} />} />
        <Route path="litigation"   element={<LitigationForm   triggerNotification={triggerNotification} />} />
        <Route path="conciliation" element={<ConciliationForm triggerNotification={triggerNotification} />} />
        <Route path="*" element={<Navigate to={`${BASE_PATH}/input-form/arbitration`} replace />} />
      </Routes>
    </>
  );
}

export default function CourtCases({ triggerNotification }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const section = pathname.replace(BASE_PATH, "").split("/").filter(Boolean)[0] || "arbitration";
  const isForm = section === "input-form";

  const { canView, canAdd } = useCourtCasePermissions();
  const tabs = MAIN_TABS.filter((t) => (t.id === "input-form" ? canAdd : canView));

  const handleTabChange = (tabId) => {
    navigate(tabId === "input-form" ? `${BASE_PATH}/input-form/arbitration` : `${BASE_PATH}/${tabId}`);
  };

  // where to send a user who opens the module (or a page they cannot see)
  const noAccess = <NoAccess message="You do not have permission to view Court Cases." />;
  const addOnly = canAdd ? <Navigate to={`${BASE_PATH}/input-form/arbitration`} replace /> : noAccess;
  const home = canView ? <Navigate to={`${BASE_PATH}/arbitration`} replace /> : addOnly;
  const viewPage = (page) => (canView ? page : addOnly);

  return (
    <div className="module-page-container space-y-6 animate-fade-in">
      <div className="module-header-container">
        <div>
          <h1 className="module-header-title">Court Cases</h1>
          <p className="module-header-subtitle">
            Manage arbitration, litigation and conciliation cases, input forms and reports.
          </p>
        </div>

        <InternalNavigation
          tabs={tabs}
          currentTab={section}
          onTabChange={handleTabChange}
        />
      </div>

      {!isForm && TITLES[section] && (
        <h2 className="mb-5 text-xl font-extrabold uppercase tracking-wide text-[#0f3d7a]">
          {TITLES[section]}
        </h2>
      )}

      <Routes>
        <Route index element={home} />
        <Route path="arbitration"  element={viewPage(<ArbitrationList triggerNotification={triggerNotification} />)} />
        <Route path="litigation"   element={viewPage(<LitigationList triggerNotification={triggerNotification} />)} />
        <Route path="conciliation" element={viewPage(<ConciliationList triggerNotification={triggerNotification} />)} />
        <Route path="input-form/*" element={<InputFormPage triggerNotification={triggerNotification} />} />
        <Route path="reports" element={viewPage(<ReportsList />)} />
        <Route path="reports/:reportId" element={viewPage(<ReportViewer />)} />
        <Route path="*" element={home} />
      </Routes>
    </div>
  );
}