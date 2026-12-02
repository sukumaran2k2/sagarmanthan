import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import MainLayout, { ROUTE_MAP, getTabFromSlug } from './layouts/MainLayout';
import LoginView from './modules/Login/Login';
import WelcomeView from './modules/Welcome/Welcome';
import Loader from './components/Loader';
import { Activity, Sparkles } from 'lucide-react';
import { TAB_USER_MODULE_PERMISSION, TAB_USER_MASTER_MANAGEMENT, TAB_USER_LIST, normalizeTab } from './utils/moduleAccess';
import { resetAllStores } from './stores/resetRegistry';
import { signOut, SESSION_EXPIRED_EVENT } from './utils/sessionRefresh';

// Lazy-loaded feature modules for code splitting and instant initial page load
const HomeView = lazy(() => import('./modules/Home/HomeView'));
const DataEntryStatus = lazy(() => import('./modules/Home/components/DataEntryStatus'));
const Projects = lazy(() => import('./modules/Projects/Projects'));
const CSRProjectsView = lazy(() => import('./modules/CSRProjects/CSRProjects'));
const GMISMOUView = lazy(() => import('./modules/GMISMOU/GMISMOU'));
const MIV2030View = lazy(() => import('./modules/MIV2030/MIV2030'));
const OVODView = lazy(() => import('./modules/OVOD/OVOD'));
const CapexView = lazy(() => import('./modules/Capex/Capex'));
const EOfficeView = lazy(() => import('./modules/EOffice/EOffice'));
const AttendanceView = lazy(() => import('./modules/Attendance/Attendance'));
const CabinetNotes = lazy(() => import('./modules/CabinetNotesMOPSW/CabinetNotesMOPSW'));
const CabinetNotesOther = lazy(() => import('./modules/CabinetNotesOther/CabinetNotesOther'));
const ParliamentaryIssues = lazy(() => import('./modules/ParliamentaryIssues/ParliamentaryIssues'));
const HRDashboardView = lazy(() => import('./modules/HR/HR'));
const YoungProfessionalsView = lazy(() => import('./modules/YoungProfessionals/YoungProfessionals'));
const ConsultantAppointmentView = lazy(() => import('./modules/ConsultantAppointment/ConsultantAppointment'));
const ProfileView = lazy(() => import('./modules/Profile/Profile'));
const AuditParaView = lazy(() => import('./modules/AuditPara/AuditPara'));
const VIPReferenceView = lazy(() => import('./modules/VIPReference/VIPReference'));
const ForeignVisitView = lazy(() => import('./modules/ForeignVisit/ForeignVisit'));
const MediaOutreachView = lazy(() => import('./modules/MediaOutreach/MediaOutreach'));
const BillsPreConstitutionsView = lazy(() => import('./modules/BillsPreConstitutions/BillsPreConstitutions'));
const ActsAndRulesView = lazy(() => import('./modules/ActsAndRules/ActsAndRules'));
const GEMProcurementView = lazy(() => import('./modules/GEMProcurement/GEMProcurement'));
const KPIDGLLView = lazy(() => import('./modules/KPIDGLL/KPIDGLL'));
const KPIDGSView = lazy(() => import('./modules/KPIDGS/KPIDGS'));
const CSLView = lazy(() => import('./modules/CSL/CSL'));
const IMUView = lazy(() => import('./modules/IMU/IMU'));
const SCIView = lazy(() => import('./modules/SCI/SCI'));
const NMPView = lazy(() => import('./modules/NMP/NMP'));
const UserMatrix = lazy(() => import('./modules/UserManagement/UserMatrix'));
const FormBuilderView = lazy(() => import('./modules/FormBuilder/FormBuilder'));
const MasterManagement = lazy(() => import("./modules/MasterManagement/pages/masterManagement"));
const ContactUs = lazy(() => import('./modules/Contact/Contact'));
const CourtCasesView = lazy(() => import('./modules/CourtCases/CourtCases'));

// Major Ports Components
import { PortsDashboardView, PortsEntryAccessView, PortsInputFormView, PortsReportsView } from './modules/MajorPorts/MajorPorts';
import { getAccessToken, watchForCopiedTab } from './utils/tabSession';
import useIdleSignOut from './utils/useIdleSignOut';
import IdleWarningDialog from './components/IdleWarningDialog';

const INITIAL_PROJECTS = [
  {
    id: 1,
    projectId: 'PR1372',
    subProjectId: '-',
    projectName: 'Supply and Setting up of ICT Infrastructure & FMS Support for Data Center at SCI',
    subProjectName: '-',
    cost: '58.25',
    agency: 'Shipping Corporation of India',
    stage: 'Under Implementation',
    category: 'Digital Infrastructure',
    physicalProgress: '68',
    financialProgress: '60',
  },
  {
    id: 2,
    projectId: 'PR1371',
    subProjectId: '-',
    projectName: 'Capacity Enhancement of Outer Harbour at Visakhapatnam Port Authority',
    subProjectName: '-',
    cost: '142.50',
    agency: 'Visakhapatnam Port Authority',
    stage: 'In Progress',
    category: 'Port Infrastructure',
    physicalProgress: '45',
    financialProgress: '38',
  },
  {
    id: 3,
    projectId: 'PR1370',
    subProjectId: '-',
    projectName: 'Construction of Multipurpose Cargo Berth at Deendayal Port Authority',
    subProjectName: '-',
    cost: '210.00',
    agency: 'Deendayal Port Authority',
    stage: 'Under Tendering',
    category: 'Berth Modernization',
    physicalProgress: '15',
    financialProgress: '10',
  },
  {
    id: 4,
    projectId: 'PR1369',
    subProjectId: '-',
    projectName: 'Development of Riverine Jetty on National Waterway-1 at Varanasi',
    subProjectName: '-',
    cost: '34.80',
    agency: 'Inland Waterways Authority of India',
    stage: 'Under Implementation',
    category: 'Inland Waterways',
    physicalProgress: '82',
    financialProgress: '75',
  },
  {
    id: 5,
    projectId: 'PR1368',
    subProjectId: '-',
    projectName: 'Procurement of High-Powered Tug for Marine Operations at Paradip Port',
    subProjectName: '-',
    cost: '48.00',
    agency: 'Paradip Port Authority',
    stage: 'Completed',
    category: 'Vessel Acquisition',
    physicalProgress: '100',
    financialProgress: '100',
  },
  {
    id: 6,
    projectId: 'PR1367',
    subProjectId: '-',
    projectName: 'Installation of VTMS and Radar Integration along Gujarat Coastline',
    subProjectName: '-',
    cost: '72.30',
    agency: 'Directorate General of Lighthouses and Lightships',
    stage: 'In Progress',
    category: 'Coastal Surveillance',
    physicalProgress: '54',
    financialProgress: '50',
  },
  {
    id: 7,
    projectId: 'PR1366',
    subProjectId: '-',
    projectName: 'Green Hydrogen Bunkering Facility Pilot at VO Chidambaranar Port',
    subProjectName: '-',
    cost: '89.40',
    agency: 'V.O. Chidambaranar Port Authority',
    stage: 'Under Detailed Study',
    category: 'Green Maritime',
    physicalProgress: '20',
    financialProgress: '12',
  },
  {
    id: 8,
    projectId: 'PR1365',
    subProjectId: '-',
    projectName: 'Operation and Maintenance of existing EQ-10 berth at Visakhapatnam Port Authority',
    subProjectName: '-',
    cost: '11.41',
    agency: 'Visakhapatnam Port Authority',
    stage: 'Under Tendering',
    category: 'Port Modernization',
    physicalProgress: '0',
    financialProgress: '0',
  },
];

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();

  const [projects, setProjects] = useState(INITIAL_PROJECTS);
  const [toasts, setToasts] = useState([]);
  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    return !!getAccessToken();
  });
  const [showWelcome, setShowWelcome] = useState(() => {
    // Show welcome page each session (cleared on tab close)
    return !sessionStorage.getItem('welcomeSeen');
  });
  const [showNetworkCheck, setShowNetworkCheck] = useState(false);
  const [isManualNetworkCheck, setIsManualNetworkCheck] = useState(false);

  // options: { variant, duration } — used by the standardized notifier (utils/notify.js);
  // legacy 3-argument calls keep the original look and 4s lifetime.
  // Stable identity (only setToasts is used): modules list it in effect/callback dependencies,
  // so a new function on every toast would make a failing fetch retry itself in a loop.
  const triggerNotification = useCallback((message, type = 'success', title = '', options = {}) => {
    const id = Date.now() + Math.random();
    const duration = options?.duration ?? 4000;
    setToasts(prev => [...prev, { id, message, type, title, variant: options?.variant, duration }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, duration + 300);
  }, []);

  const removeToast = (id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  const handleAddProject = (newProject) => {
    setProjects([newProject, ...projects]);
    triggerNotification(`Project ${newProject.projectId} successfully created.`);
  };

  const handleAddSubProject = (newSubProject) => {
    setProjects(prev => [newSubProject, ...prev]);
    triggerNotification(`Sub-project ${newSubProject.subProjectId} successfully created.`);
  };

  const handleLoginSuccess = () => {
    setIsLoggedIn(true);
    setIsManualNetworkCheck(false);
    setShowNetworkCheck(true);
    navigate('/');
  };

  // Logout doesn't reload the page, so clear module stores whenever the session ends
  // (covers both Sign Out and cancelling the network check in MainLayout)
  useEffect(() => {
    if (!isLoggedIn) resetAllStores();
  }, [isLoggedIn]);

  const handleLogout = () => {
    signOut();
    setIsLoggedIn(false);
  };

  const navigateToTab = useCallback((tab, subKpi) => {
    const norm = normalizeTab(tab);
    const slug = ROUTE_MAP[norm] !== undefined ? ROUTE_MAP[norm] : norm;
    // E-Office cards open their own sheet: /governance/e-office/<sheet>
    const path = slug === 'landing' || slug === '' ? '/' : `/${slug}${subKpi ? `/${subKpi}` : ''}`;
    navigate(path);
  }, [navigate]);

  // The session could not be renewed: sign out and say so on the login page, instead of
  // staying "signed in" without a token (which showed Access Restricted)
  const [loginNotice, setLoginNotice] = useState('');
  useEffect(() => {
    const onExpired = (event) => {
      signOut({ keepServerSession: event.detail?.keepServerSession });
      setLoginNotice('Your session has expired. Please log in again.');
      setIsLoggedIn(false);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  // A duplicated tab must sign in on its own
  useEffect(() => watchForCopiedTab(() => {
    if (!getAccessToken()) return;
    signOut({ keepServerSession: true });
    setLoginNotice('');
    setIsLoggedIn(false);
  }), []);

  // Idle sign-out ends this tab only; other signed-in tabs keep the server session
  const handleIdle = useCallback(() => {
    signOut({ keepServerSession: true });
    setLoginNotice('');
    setIsLoggedIn(false);
  }, []);
  const { warningDeadline, stayActive } = useIdleSignOut({ enabled: isLoggedIn, onIdle: handleIdle });

  if (!isLoggedIn) {
    if (showWelcome) {
      return (
        <WelcomeView
          onContinue={() => {
            sessionStorage.setItem('welcomeSeen', '1');
            setShowWelcome(false);
          }}
        />
      );
    }
    return (
      <LoginView
        onLogin={() => {
          setLoginNotice('');
          handleLoginSuccess();
        }}
        notice={loginNotice}
      />
    );
  }

  return (
    <>
      <Suspense fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50">
          <Loader message="Loading Sagarmanthan portal telemetry..." fullPage={true} />
        </div>
      }>
        <Routes>
          {/* Main Layout Shell */}
          <Route 
            path="/" 
            element={
              <MainLayout
                onLogout={handleLogout}
                toasts={toasts}
                removeToast={removeToast}
                showNetworkCheck={showNetworkCheck}
                isManualNetworkCheck={isManualNetworkCheck}
                setShowNetworkCheck={setShowNetworkCheck}
                setIsLoggedIn={setIsLoggedIn}
                projectCount={projects.length}
              />
            }
          >
            {/* Home: portal dashboard */}
            <Route index element={
              <HomeView onNavigate={navigateToTab} />
            } />
            <Route path="landing" element={<Navigate to="/" replace />} />

            {/* Data Entry Dashboard */}
            <Route path="data-entry-dashboard" element={
              <DataEntryStatus className="pb-4" headingTag="h1" onNavigate={navigateToTab} />
            } />

            {/* Profile */}
            <Route path="profile" element={<ProfileView triggerNotification={triggerNotification} />} />

            {/* Projects Routes */}
            <Route path="projects" element={<Navigate to="/projects/project/project-list" replace />} />
            <Route path="projects/project" element={<Navigate to="/projects/project/project-list" replace />} />
            <Route path="projects/project/project-dashboard" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/project/dashboard" element={<Navigate to="/projects/project/project-dashboard" replace />} />
            <Route path="projects/project-dashboard" element={<Navigate to="/projects/project/project-dashboard" replace />} />
            <Route path="projects/dashboard" element={<Navigate to="/projects/project/project-dashboard" replace />} />

            <Route path="projects/project/project-list" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/project/data-list" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/project/list" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/project-list" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/data-list" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/list" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />

            <Route path="projects/project/input-form" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/project/add-sub-project" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/project/basic-info" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/input-form" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/basic-info" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />

            <Route path="projects/project/projects-less-than-5-cr" element={
              <Projects
                projects={projects}
                onAddProject={handleAddProject}
                onAddSubProject={handleAddSubProject}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/projects-less-than-5-cr" element={
              <Projects
                projects={projects}
                onAddProject={handleAddProject}
                onAddSubProject={handleAddSubProject}
                triggerNotification={triggerNotification}
              />
            } />

{/* LumpSum IWAI */}
<Route
  path="projects/project/lumpsum-iwai-list"
  element={<Projects onGoHome={() => navigate('/')} triggerNotification={triggerNotification} />}
/>

<Route
  path="projects/project/lumpsum-iwai-input-form"
  element={<Projects onGoHome={() => navigate('/')} triggerNotification={triggerNotification} />}
/>

{/* <Route
  path="projects/project/lumpsum-iwai-dashboard"
  element={<Projects onGoHome={() => navigate('/')} triggerNotification={triggerNotification} />}
/> */}

{/* <Route
  path="projects/project/lumpsum-iwai-reports"
  element={<Projects onGoHome={() => navigate('/')} triggerNotification={triggerNotification} />}
/> */}
  

<Route
  path="projects/lumpsum-iwai/reports"
  element={
    <Projects
      onGoHome={() => navigate('/')}
      triggerNotification={triggerNotification}
    />
  }
/>
            {/* Canonical drop-request route. All other spellings redirect here. */}
            <Route path="projects/project/view-drop-request" element={
              <Projects
                projects={projects}
                onAddProject={handleAddProject}
                onAddSubProject={handleAddSubProject}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/project/drop-requests" element={<Navigate to="/projects/project/view-drop-request" replace />} />
            <Route path="projects/view-drop-request" element={<Navigate to="/projects/project/view-drop-request" replace />} />
            <Route path="projects/drop-requests" element={<Navigate to="/projects/project/view-drop-request" replace />} />

            <Route path="projects/project/reports" element={
              <Projects
                projects={projects}
                onAddProject={handleAddProject}
                onAddSubProject={handleAddSubProject}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/reports" element={
              <Projects
                projects={projects}
                onAddProject={handleAddProject}
                onAddSubProject={handleAddSubProject}
                triggerNotification={triggerNotification}
              />
            } />

            <Route path="projects/project/view-project/:id/:subProjectId" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/project/view-project/:id" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/project/view-project" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/view-project/:id/:subProjectId" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/view-project/:id" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="projects/view-project" element={
              <Projects
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />

            {/* CSR Projects Routes */}
            <Route path="projects/csr-projects/*" element={<CSRProjectsView triggerNotification={triggerNotification} />} />
            <Route path="projects/csr-project/*" element={<Navigate to="/projects/csr-projects/dashboard" replace />} />

            {/* KPI - Major Ports */}
            <Route path="kpi/major-ports/major-ports-dashboard" element={<PortsDashboardView triggerNotification={triggerNotification} />} />
            <Route path="kpi/major-ports/major-ports-entry-access" element={<PortsEntryAccessView triggerNotification={triggerNotification} />} />
            <Route
              path="kpi/major-ports/major-ports-input-form/*"
              element={<PortsInputFormView triggerNotification={triggerNotification} />}
            />
            <Route path="kpi/major-ports/major-ports-reports" element={<PortsReportsView />} />
            <Route path="kpi/major-ports" element={<Navigate to="/kpi/major-ports/major-ports-input-form" replace />} />
            <Route path="kpi/major-ports/*" element={<Navigate to="/kpi/major-ports/major-ports-input-form" replace />} />

            {/* KPI - DGS, DGLL, CSL, IMU, SCI */}
            <Route path="kpi/dgs/*" element={<KPIDGSView triggerNotification={triggerNotification} />} />
            <Route path="kpi/dgll/*" element={<KPIDGLLView triggerNotification={triggerNotification} />} />
            <Route path="kpi/csl/*" element={<CSLView triggerNotification={triggerNotification} />} />
            <Route path="kpi/imu/*" element={<IMUView triggerNotification={triggerNotification} />} />
            <Route path="kpi/sci/*" element={<SCIView triggerNotification={triggerNotification} />} />

            {/* Long Term Strategies - GMIS MoU */}
            <Route path="strategies/gmis-mou/*" element={<GMISMOUView triggerNotification={triggerNotification} />} />

            {/* Long Term Strategies - MIV 2030 */}
            <Route path="strategies/miv-2030/*" element={<MIV2030View triggerNotification={triggerNotification} />} />

            {/* Long Term Strategies - Drishti Portal (OVOD) */}
            <Route path="strategies/drishti-portal/*" element={<OVODView triggerNotification={triggerNotification} />} />
            <Route path="strategies/ovod/*" element={<Navigate to="/strategies/drishti-portal/dashboard" replace />} />
            <Route path="strategies/one-vision-one-document/*" element={<Navigate to="/strategies/drishti-portal/dashboard" replace />} />

            {/* Finance - Capex */}
            <Route path="finance/capex/*" element={<CapexView triggerNotification={triggerNotification} />} />

            {/* Finance - NMP (National Monetisation Pipeline) */}
            <Route path="finance/nmp/*" element={<NMPView triggerNotification={triggerNotification} />} />

            {/* Governance Routes */}
            <Route path="governance/e-office/*" element={<EOfficeView triggerNotification={triggerNotification} />} />
            <Route path="governance/attendance/*" element={<AttendanceView triggerNotification={triggerNotification} />} />
            <Route path="governance/cabinet-notes/*" element={<CabinetNotes triggerNotification={triggerNotification} />} />
            <Route path="governance/cabinet-notes-other-ministry/*" element={<CabinetNotesOther triggerNotification={triggerNotification} />} />
            <Route path="governance/vip-reference/*" element={<VIPReferenceView triggerNotification={triggerNotification} />} />
            <Route path="governance/foreign-visit/*" element={<ForeignVisitView triggerNotification={triggerNotification} />} />
            <Route path="governance/media-outreach/*" element={<MediaOutreachView triggerNotification={triggerNotification} />} />
            <Route path="governance/parliamentary-issue/*" element={<ParliamentaryIssues triggerNotification={triggerNotification} />} />
            <Route path="governance/parliamentary-issues/*" element={<ParliamentaryIssues triggerNotification={triggerNotification} />} />
            <Route path="governance/audit-paras/*" element={<AuditParaView triggerNotification={triggerNotification} />} />
            <Route path="governance/gem-procurements/*" element={<GEMProcurementView triggerNotification={triggerNotification} />} />

            {/* Legal Routes */}
            <Route path="legal/court-cases/*" element={<CourtCasesView triggerNotification={triggerNotification} />} />
            <Route path="legal/acts-rules/*" element={<BillsPreConstitutionsView triggerNotification={triggerNotification} />} />
            <Route path="legal/acts-and-rules" element={<ActsAndRulesView triggerNotification={triggerNotification} />} />

            {/* HR Routes */}
            <Route path="hr/hr-management/*" element={
              <HRDashboardView
                onGoHome={() => navigate('/')}
                triggerNotification={triggerNotification}
              />
            } />
            <Route path="hr" element={<Navigate to="/hr/hr-management" replace />} />
            <Route path="hr-management/*" element={<Navigate to="/hr/hr-management" replace />} />
            <Route path="hr/young-professionals/*" element={<YoungProfessionalsView triggerNotification={triggerNotification} />} />
            <Route path="hr/consultant-appointment/*" element={<ConsultantAppointmentView triggerNotification={triggerNotification} />} />

            {/* Admin Routes */}
            <Route path="admin/user-module-permission/*" element={<UserMatrix mode="permissions" triggerNotification={triggerNotification} />} />
            <Route path="admin/user-list/*" element={<UserMatrix mode="userlist" triggerNotification={triggerNotification} />} />

             {/* Form Builder Routes */}
            <Route path="form-builder/*" element={<FormBuilderView triggerNotification={triggerNotification} />} />
            <Route path="admin/form-builder/*" element={<FormBuilderView triggerNotification={triggerNotification} />} />

            <Route path="admin/user-module-permission" element={<UserMatrix mode="permissions" triggerNotification={triggerNotification} />} />
            <Route path="admin/user-list" element={<UserMatrix mode="userlist" triggerNotification={triggerNotification} />} />
            <Route path="admin/user-master-management/*" element={<MasterManagement mode="userMastermanagement" onGoHome={() => navigate('/')} triggerNotification={triggerNotification} />} />
          
            {/* Contact */}
            <Route path="contact" element={<ContactUs />} />
            <Route path="contact/*" element={<ContactUs />} />

            {/* Fallback / In-Progress Module Placeholder */}
            <Route path="*" element={
              <div className="flex flex-col items-center justify-center py-20 px-4 text-center animate-fade-in bg-white rounded-2xl border border-slate-200 shadow-sm mt-6 max-w-3xl mx-auto">
                <div className="h-16 w-16 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mb-4 border border-blue-100 shadow-inner">
                  <Sparkles className="h-7 w-7 text-blue-600" />
                </div>
                <h3 className="text-sm font-bold text-slate-800 font-display">SAGARMANTHAN - Active Panel</h3>
                <p className="text-xs text-slate-500 max-w-md mt-1 leading-relaxed">
                  This module is currently processing real-time telemetry from the Ministry databases.
                </p>
                <button
                  onClick={() => navigate('/')}
                  className="mt-6 px-4 py-2 bg-blue-650 hover:bg-blue-705 text-white font-bold text-xs rounded-lg shadow transition cursor-pointer"
                >
                  Back to Home
                </button>
              </div>
            } />
          </Route>
        </Routes>
      </Suspense>

      {warningDeadline && (
        <IdleWarningDialog deadline={warningDeadline} onStay={stayActive} onSignOut={handleLogout} />
      )}

      {/* Floating Network Check FAB */}
      <div className="fixed bottom-6 right-6 z-40 flex items-center space-x-3 select-none">
        <div 
          onClick={() => {
            setIsManualNetworkCheck(true);
            setShowNetworkCheck(true);
          }}
          className="hidden sm:flex items-center space-x-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2 rounded-2xl shadow-xl hover:shadow-2xl transition cursor-pointer group"
        >
          <Activity className="h-4 w-4 text-blue-600 animate-pulse" />
          <div className="flex flex-col text-left">
            <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 group-hover:underline">
              Network Tester
            </span>
            <span className="text-[9px] text-slate-400 font-semibold">
              Speed & Latency
            </span>
          </div>
        </div>

        <button
          onClick={() => {
            setIsManualNetworkCheck(true);
            setShowNetworkCheck(true);
          }}
          className="w-14 h-14 bg-gradient-to-tr from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 active:scale-95 text-white rounded-full shadow-2xl cursor-pointer transition-all hover:shadow-blue-500/30 flex items-center justify-center ring-4 ring-blue-500/20 hover:ring-blue-500/40"
          title="Check Network Speed & Compatibility"
          aria-label="Network Check"
        >
          <Activity className="h-6 w-6" />
        </button>
      </div>
    </>
  );
}