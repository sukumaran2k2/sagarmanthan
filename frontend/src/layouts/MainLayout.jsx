import React, { useMemo, useState, useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Header from '../components/Header';
import Tabs from '../components/Tabs';
import Footer from '../components/Footer';
import Toast from '../components/Toast';
import NetworkCheckView from '../components/NetworkCheckView';
import RestrictedAccess from '../components/RestrictedAccess';
import { 
  canAccessTab, 
  normalizeTab, 
  usesOwnPageHeader, 
  TAB_USER_LIST,
  TAB_USER_MODULE_PERMISSION ,
  TAB_USER_MASTER_MANAGEMENT
} from '../utils/moduleAccess';
import { isOrganisationUser } from '../utils/authSession';
import { signOut } from '../utils/sessionRefresh';
import { Home } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext.jsx';

export const ROUTE_MAP = {
  'landing': '',
  'profile': 'profile',

  'projects': 'projects/project/project-list',
  'projects-dashboard': 'projects/project/project-dashboard',
  'projects-list': 'projects/project/project-list',
  'projects-input-form': 'projects/project/input-form',
  'projects-basic-info': 'projects/project/basic-info',
  'projects-less5cr': 'projects/project/projects-less-than-5-cr',
  'projects-lumpsum': 'projects/project/lumpsum-iwai-list',
  'Lumpsum - IWAI': 'projects/project/lumpsum-iwai-list',

  // 'projects-lumpsum-list': 'projects/project/lumpsum-iwai-list',
  // 'projects-lumpsum-input-form': 'projects/project/lumpsum-iwai/input-form',

  // 'Lumpsum IWAI Data List': 'projects/project/lumpsum-iwai-list',
  // 'Lumpsum IWAI Input Form': 'projects/project/lumpsum-iwai/input-form',

  'projects-lumpsum-list':
  'projects/project/lumpsum-iwai-list',

  'projects-lumpsum-input-form':
    'projects/project/lumpsum-iwai-input-form',

  'Lumpsum IWAI Data List':
    'projects/project/lumpsum-iwai-list',

  'Lumpsum IWAI Input Form':
    'projects/project/lumpsum-iwai-input-form',
    
  'projects-dropRequests': 'projects/project/view-drop-request',
  'projects-drop-requests': 'projects/project/view-drop-request',
  'projects-reports': 'projects/project/reports',
  'Project List': 'projects/project/project-list',
  'Projects Less Than 5 Cr': 'projects/project/projects-less-than-5-cr',  
  'View Drop Request': 'projects/project/view-drop-request',
  'Projects Input Form': 'projects/project/input-form',
  'Projects Reports': 'projects/project/reports',

  // CSR Projects nested routes
  'CSR Dashboard': 'projects/csr-projects/dashboard',
  'CSR Fund Details': 'projects/csr-projects/fund-details',
  'CSR Project List': 'projects/csr-projects/project-list',
  'CSR Input Form': 'projects/csr-projects/input-form',
  'CSR Reports': 'projects/csr-projects/reports',
  'CSR Projects': 'projects/csr-projects/dashboard',

  // KPI nested routes
  'Major Ports Dashboard': 'kpi/major-ports/major-ports-dashboard',
  'Major Ports Input Form': 'kpi/major-ports/major-ports-input-form',
  'Major Ports Entry Access': 'kpi/major-ports/major-ports-entry-access',
  'Major Ports Reports': 'kpi/major-ports/major-ports-reports',
  // These four modules pick their tab from ?tab= (add / list / report), so each menu item names it
  'DGLL Input Form': 'kpi/dgll?tab=add',
  'DGLL Data List': 'kpi/dgll?tab=list',
  'DGLL Reports': 'kpi/dgll?tab=report',
  'MMD Shipyard': 'kpi/dgs/mmd-shipyard',
  'MMD Master': 'kpi/dgs/mmd-master',
  'DGS Input Form': 'kpi/dgs/input-forms',
  'DGS Data List': 'kpi/dgs/data-list',
  'DGS Reports': 'kpi/dgs/reports',
  'CSL Input Form': 'kpi/csl?tab=add',
  'CSL Data List': 'kpi/csl?tab=list',
  'CSL Reports': 'kpi/csl?tab=report',
  'IMU Input Form': 'kpi/imu?tab=add',
  'IMU Data List': 'kpi/imu?tab=list',
  'IMU Reports': 'kpi/imu?tab=report',
  'SCI Input Form': 'kpi/sci?tab=add',
  'SCI Data List': 'kpi/sci?tab=list',
  'SCI Reports': 'kpi/sci?tab=report',

  // Governance nested routes
  'E Office': 'governance/e-office',
  'Attendance': 'governance/attendance',
  'Cabinet Notes - MoPSW': 'governance/cabinet-notes/dashboard',
  'Cabinet Notes-MoPSW': 'governance/cabinet-notes/dashboard',
  'Cabinet Notes - MoPSW - Dashboard': 'governance/cabinet-notes/dashboard',
  'Cabinet Notes - MoPSW - Data List': 'governance/cabinet-notes/data-list',
  'Cabinet Notes - MoPSW - Input Form': 'governance/cabinet-notes/input-form',
  'Cabinet Notes - MoPSW - Reports': 'governance/cabinet-notes/reports',
  'Cabinet Notes - Other Ministries': 'governance/cabinet-notes-other-ministry/data-list',
  'Cabinet Notes-Other Ministry': 'governance/cabinet-notes-other-ministry/data-list',
  'VIP Reference': 'governance/vip-reference/dashboard',
  'VIP Reference - Dashboard': 'governance/vip-reference/dashboard',
  'VIP Reference - Data List': 'governance/vip-reference/data-list',
  'VIP Reference - Input Form': 'governance/vip-reference/input-form',
  'VIP Reference - Reports': 'governance/vip-reference/reports',
  'Foreign Visit': 'governance/foreign-visit/dashboard',
  'Foreign Visit - Dashboard': 'governance/foreign-visit/dashboard',
  'Foreign Visit - Data List': 'governance/foreign-visit/data-list',
  'Foreign Visit - Input Form': 'governance/foreign-visit/input-form',
  'Foreign Visit - Reports': 'governance/foreign-visit/reports',
  'Media Outreach': 'governance/media-outreach/broadcast',
  'Parliamentary Issue': 'governance/parliamentary-issues/dashboard',
  'Parliamentary Issues': 'governance/parliamentary-issues/dashboard',
  'Parliamentary Issue - Dashboard': 'governance/parliamentary-issues/dashboard',
  'Parliamentary Issue - Data List': 'governance/parliamentary-issues/data-list',
  'Parliamentary Issue - Input Form': 'governance/parliamentary-issues/input-form',
  'Parliamentary Issue - Reports': 'governance/parliamentary-issues/reports',
  'Audit Paras': 'governance/audit-paras/dashboard',
  'Audit Paras - Dashboard': 'governance/audit-paras/dashboard',
  'Audit Paras - Data List': 'governance/audit-paras/list-view',
  'Audit Paras - Input Form': 'governance/audit-paras/input-form',
  'Audit Paras - Reports': 'governance/audit-paras/report',
  'Audit Para': 'governance/audit-paras',
  'GEM Procurements': 'governance/gem-procurements/total',

  // Legal nested routes
  'Court cases': 'legal/court-cases',
  'Court cases - Arbitration': 'legal/court-cases/arbitration',
  'Court cases - Litigation': 'legal/court-cases/litigation',
  'Court cases - Conciliation': 'legal/court-cases/conciliation',
  'Court cases - Input Form': 'legal/court-cases/input-form',
  'Court cases - Reports': 'legal/court-cases/reports',
  'Bills/PreConstitutions Act': 'legal/acts-rules',
  'Acts & Rules': 'legal/acts-and-rules',


  // Strategies nested routes
  'MIV 2030': 'strategies/miv-2030/dashboard',
  'MIV Dashboard': 'strategies/miv-2030/dashboard',
  'MIV Data List': 'strategies/miv-2030/data-list',
  'MIV Input Form': 'strategies/miv-2030/input-form',
  'MIV Meetings': 'strategies/miv-2030/meetings',
  'MIV Reports': 'strategies/miv-2030/reports',
  'MIV Report': 'strategies/miv-2030/reports',
  'MIV Org Report': 'strategies/miv-2030/reports',
  'MIV Theme Report': 'strategies/miv-2030/reports',
  'Organisation Report': 'strategies/miv-2030/reports',
  'Theme Report': 'strategies/miv-2030/reports',
  'GMIS & IMW MoUs': 'strategies/gmis-mou/dashboard',
  'GMIS-MoU': 'strategies/gmis-mou/dashboard',
  'GMIS Dashboard': 'strategies/gmis-mou/dashboard',
  'GMIS Data List': 'strategies/gmis-mou/data-list',
  'GMIS Input Form': 'strategies/gmis-mou/input-form',
  'GMIS Reports': 'strategies/gmis-mou/reports',
  // The module is shown as "Drishti Portal (OVOD)". The plain "OVOD" and "Drishti Portal"
  // names are kept as aliases so a stored tab or an old link still resolves; the route
  // slug is unchanged.
  'Drishti Portal (OVOD)': 'strategies/drishti-portal/dashboard',
  'Drishti Portal (OVOD) Input Form': 'strategies/drishti-portal/input-form',
  'Drishti Portal (OVOD) Data List': 'strategies/drishti-portal/data-list',
  'Drishti Portal (OVOD) Reports': 'strategies/drishti-portal/performance-report',
  'Intervention List': 'strategies/drishti-portal/intervention-list',
  'OVOD': 'strategies/drishti-portal/dashboard',
  'OVOD Input Form': 'strategies/drishti-portal/input-form',
  'OVOD Data List': 'strategies/drishti-portal/data-list',
  'OVOD Reports': 'strategies/drishti-portal/performance-report',
  'Drishti Portal': 'strategies/drishti-portal/dashboard',
  'One Vision One Document': 'strategies/drishti-portal/dashboard',
  'Drishti Portal - Input Form': 'strategies/drishti-portal/input-form',
  'Drishti Portal - Data List': 'strategies/drishti-portal/data-list',
  'Drishti Portal - Report': 'strategies/drishti-portal/performance-report',
  'Performance Report': 'strategies/drishti-portal/performance-report',
  'Data Entry Status Report': 'strategies/drishti-portal/data-entry-status',
  'Maritime India Summit': 'strategies/maritime-india-summit',

  // Knowledge nested routes
  'Research Papers': 'knowledge/research-papers',
  'Policy Documents': 'knowledge/policy-documents',
  'Guidelines': 'knowledge/guidelines',

  // Form Builder nested routes
  'Create Dynamic Form': 'form-builder',
  'View Submissions': 'form-builder',
  'Form Builder': 'form-builder',
  'FormBuilder': 'form-builder',
  'Form Studio': 'form-builder/studio',
  'Form Directory': 'form-builder/directory',
  'Inbox Forms': 'form-builder/inbox',
  'Edit Form': 'form-builder/edit',

  // Contacts nested routes
  'Ministry Contacts': 'contact/ministry-contacts',
  'Helpdesk Support': 'contact/helpdesk-support',
  'Contact Us': 'contact',

  // SUPERADMIN
  [TAB_USER_MODULE_PERMISSION]: 'admin/user-module-permission/users',
  [TAB_USER_LIST]: 'admin/user-list',
  [TAB_USER_MODULE_PERMISSION]: 'admin/user-module-permission',
  'admin/user-list': 'admin/user-list',
  [TAB_USER_MASTER_MANAGEMENT]: 'admin/user-master-management',

  // HR nested routes
  'HR Dashboard': 'hr/hr-management/hr-dashboard',
  'Organisation Structure': 'hr/hr-management/organisation-structure',
  'Organization Structure': 'hr/hr-management/organisation-structure',
  'Employee Database': 'hr/hr-management/employee-database',
  'Employee Details': 'hr/hr-management/employee-database',
  'List of Abolished Posts': 'hr/hr-management/abolished-posts',
  'Abolished Posts': 'hr/hr-management/abolished-posts',
  'Vacancy Management': 'hr/hr-management/vacancy-management',
  'HR Administration & Actions': 'hr/hr-management/administration',
  'Contractual Employment': 'hr/hr-management/contractual-employment',
  'Training Details': 'hr/hr-management/training-details',
  'HR Input Form': 'hr/hr-management/input-form',
  'Input Form': 'hr/hr-management/input-form',
  'Add Post': 'hr/hr-management/input-form/add-post',
  'Non Port Monthly Upload': 'hr/hr-management/non-port-monthly-upload',
  'HR Management': 'hr/hr-management',
  'HR Reports': 'hr/hr-management/reports',
  'Non Port Monthly Upload': 'hr/hr-management/non-port-monthly-upload',

  // Young Professionals routes
  'Young Professionals': 'hr/young-professionals/list-view',
  'YP Data List': 'hr/young-professionals/list-view',
  'YP Input Form': 'hr/young-professionals/input-form',
  'YP Report': 'hr/young-professionals/report',
  'YP Reports': 'hr/young-professionals/report',
  'Data List': 'hr/young-professionals/list-view',
  'Input Form': 'hr/young-professionals/input-form',
  'Report': 'hr/young-professionals/report',

  // Consultant routes
  'Consultant Appointment': 'hr/consultant-appointment/data-list',
  'Consultant Dashboard': 'hr/consultant-appointment/dashboard',
  'Consultant Input Form': 'hr/consultant-appointment/input-form',
  'Consultant Data List': 'hr/consultant-appointment/data-list',
  'Consultant Reports': 'hr/consultant-appointment/reports',

  // CSR Projects routes
  'CSR Project': 'projects/csr-projects/dashboard',
  'CSR Projects': 'projects/csr-projects/dashboard',
  'CSR Dashboard': 'projects/csr-projects/dashboard',
  'CSR Fund Details': 'projects/csr-projects/fund-details',
  'CSR Project List': 'projects/csr-projects/project-list',
  'CSR Input Form': 'projects/csr-projects/input-form',
  'CSR Reports': 'projects/csr-projects/reports',

  // Finance / NMP routes
  'National Monetisation Pipeline': 'finance/nmp/dashboard',
  'NMP Dashboard': 'finance/nmp/dashboard',
  'NMP Data List': 'finance/nmp/data-list',
  'NMP Input Form': 'finance/nmp/input-form',

  // Finance / Capex routes
  'Capex': 'finance/capex/data-list',
  'Capex Dashboard': 'finance/capex/dashboard',
  'Capex Datalist': 'finance/capex/data-list',
  'Capex Input Form': 'finance/capex/input-form',
  'Estimate Values': 'finance/capex/data-list',
  'Capex Reports': 'finance/capex/reports',
};

export const getTabFromSlug = (slug) => {
  const cleanSlug = decodeURIComponent(slug).replace(/^\//, '').replace(/\/$/, '');
  if (!cleanSlug || cleanSlug === 'landing') return 'landing';
  
  if (cleanSlug.startsWith('projects/csr-projects') || cleanSlug.startsWith('projects/csr-project')) return 'CSR Projects';
  if (cleanSlug.startsWith('projects/project/view-drop-request') || cleanSlug.startsWith('projects/project/drop-requests') || cleanSlug.startsWith('projects/view-drop-request') || cleanSlug.startsWith('projects/drop-requests')) return 'projects-dropRequests';
  if (cleanSlug.startsWith('projects/project/project-dashboard') || cleanSlug.startsWith('projects/project/dashboard') || cleanSlug.startsWith('projects/project-dashboard') || cleanSlug.startsWith('projects/dashboard')) return 'projects-dashboard';
  if (cleanSlug.startsWith('projects/project/projects-less-than-5-cr') || cleanSlug.startsWith('projects/projects-less-than-5-cr')) return 'projects-less5cr';
if (
  cleanSlug.startsWith('projects/project/lumpsum-iwai') ||
  cleanSlug.startsWith('projects/lumpsum-iwai')
) {
  return 'projects-lumpsum';
}
  if (cleanSlug.startsWith('projects/project/reports') || cleanSlug.startsWith('projects/reports')) return 'projects-reports';
  if (cleanSlug.startsWith('projects/project/input-form') || cleanSlug.startsWith('projects/project/basic-info') || cleanSlug.startsWith('projects/input-form') || cleanSlug.startsWith('projects/basic-info')) return 'projects-input-form';
  if (cleanSlug.startsWith('projects/project/view-project') || cleanSlug.startsWith('projects/view-project') || cleanSlug.startsWith('projects/project/detail')) return 'projects-view-project';
  if (cleanSlug.startsWith('projects/project') || cleanSlug.startsWith('projects')) return 'projects-list';

  if (cleanSlug.startsWith('hr/hr-management/non-port-monthly-upload')) return 'Non Port Monthly Upload';
  if (cleanSlug.startsWith('hr/hr-management/reports')) return 'HR Reports';
  if (cleanSlug.startsWith('hr/hr-management/hr-dashboard')) return 'HR Dashboard';
  if (cleanSlug.startsWith('hr/hr-management/non-port-monthly-upload')) return 'Non Port Monthly Upload';
  if (cleanSlug.startsWith('hr/hr-management/employee-details')) return 'Employee Details';
  if (cleanSlug.startsWith('hr/hr-management/vacancy-management') || cleanSlug.startsWith('hr/hr-management/vacancy-details')) return 'Vacancy Management';
  if (cleanSlug.startsWith('hr/hr-management/input-form')) return 'HR Input Form';
  if (cleanSlug.startsWith('hr/hr-management/abolished-posts')) return isOrganisationUser() ? 'Abolished Posts' : 'List of Abolished Posts';
  if (cleanSlug.startsWith('hr/hr-management/administration')) return 'HR Administration & Actions';
  if (cleanSlug.startsWith('hr/hr-management/organisation-structure')) return 'Organisation Structure';
  if (cleanSlug.startsWith('hr/hr-management/employee-database')) return 'Employee Database';
  if (cleanSlug.startsWith('hr/hr-management/contractual-employment')) return 'Contractual Employment';
  if (cleanSlug.startsWith('hr/hr-management/training-details')) return 'Training Details';
  if (cleanSlug.startsWith('hr/hr-management') || cleanSlug === 'hr') return 'HR Management';
  if (cleanSlug.startsWith('hr/young-professionals')) return 'YP Data List';
  if (cleanSlug.startsWith('hr/consultant-appointment/dashboard')) return 'Consultant Dashboard';
  if (cleanSlug.startsWith('hr/consultant-appointment/input-form')) return 'Consultant Input Form';
  if (cleanSlug.startsWith('hr/consultant-appointment/reports')) return 'Consultant Reports';
  if (cleanSlug.startsWith('hr/consultant-appointment')) return 'Consultant Data List';
  if (cleanSlug.startsWith('strategies/gmis-mou')) return 'GMIS & IMW MoUs';
  if (cleanSlug.startsWith('strategies/miv-2030')) return 'MIV 2030';
  if (cleanSlug.startsWith('strategies/drishti-portal') || cleanSlug.startsWith('strategies/ovod') || cleanSlug.startsWith('strategies/one-vision-one-document')) return 'Drishti Portal (OVOD)';
  if (cleanSlug.startsWith('finance/nmp')) return 'National Monetisation Pipeline';
  if (cleanSlug.startsWith('finance/capex')) return 'Capex';
  if (cleanSlug.startsWith('governance/gem-procurements')) return 'GEM Procurements';
  if (cleanSlug.startsWith('governance/vip-reference')) return 'VIP Reference';
  if (cleanSlug.startsWith('governance/foreign-visit')) return 'Foreign Visit';
  if (cleanSlug.startsWith('governance/audit-paras')) return 'Audit Paras';
  if (cleanSlug.startsWith('governance/cabinet-notes-other-ministry')) return 'Cabinet Notes - Other Ministries';
  if (cleanSlug.startsWith('governance/cabinet-notes')) return 'Cabinet Notes - MoPSW';
  if (cleanSlug.startsWith('governance/parliamentary-issue')) return 'Parliamentary Issues';
  if (cleanSlug.startsWith('kpi/major-ports/major-ports-input-form')) return 'Major Ports Input Form';
  if (cleanSlug.startsWith('kpi/major-ports/major-ports-reports')) return 'Major Ports Reports';
  if (cleanSlug.startsWith('kpi/major-ports/major-ports-entry-access')) return 'Major Ports Entry Access';
  if (cleanSlug.startsWith('kpi/major-ports')) return 'Major Ports Dashboard';
  if (cleanSlug.startsWith('kpi/dgs/mmd-shipyard')) return 'MMD Shipyard';
  if (cleanSlug.startsWith('kpi/dgs/input-forms')) return 'DGS Input Form';
  if (cleanSlug.startsWith('kpi/dgs/data-list')) return 'DGS Data List';
  if (cleanSlug.startsWith('kpi/dgs/reports')) return 'DGS Reports';
  if (cleanSlug.startsWith('kpi/dgs')) return 'MMD Master';
  if (cleanSlug.startsWith('kpi/dgll')) return 'DGLL Input Form';
  if (cleanSlug.startsWith('kpi/csl')) return 'CSL Input Form';
  if (cleanSlug.startsWith('kpi/imu')) return 'IMU Input Form';
  if (cleanSlug.startsWith('kpi/sci')) return 'SCI Input Form';
  if (cleanSlug.startsWith('governance/media-outreach')) return 'Media Outreach';
  if (cleanSlug.startsWith('form-builder/studio')) return 'Form Studio';
  if (cleanSlug.startsWith('form-builder/directory')) return 'Form Directory';
  if (cleanSlug.startsWith('form-builder/inbox')) return 'Inbox Forms';
  if (cleanSlug.startsWith('form-builder/edit')) return 'Edit Form';
  if (cleanSlug.startsWith('form-builder/submissions')) return 'View Submissions';
  if (cleanSlug.startsWith('admin/user-module-permission')) return TAB_USER_MODULE_PERMISSION;
  if (cleanSlug.startsWith('admin/user-list')) return TAB_USER_LIST;
  if (cleanSlug.startsWith('admin/user-master-management')) return TAB_USER_MASTER_MANAGEMENT;

  // Exact match
  const entry = Object.entries(ROUTE_MAP).find(([, value]) => value === cleanSlug);
  if (entry) return normalizeTab(entry[0]);

  // Prefix match for nested child routes
  const prefixEntry = Object.entries(ROUTE_MAP).find(([, value]) => value && cleanSlug.startsWith(value));
  if (prefixEntry) return normalizeTab(prefixEntry[0]);

  return normalizeTab(cleanSlug);
};

const KPI_SUBTAB_SUFFIX = { add: 'Input Form', list: 'Data List', report: 'Reports' };
const KPI_MODULE_LABEL = { 'kpi/imu': 'IMU', 'kpi/csl': 'CSL', 'kpi/dgll': 'DGLL', 'kpi/sci': 'SCI' };

// For the four KPI modules that switch tabs via ?tab=, show the real sub-tab in the last crumb.
// Returns the replacement label, or null when the default crumb should be used.
const getKpiSubTabCrumb = (pathname, search) => {
  const cleanPath = pathname.replace(/^\//, '').replace(/\/$/, '');
  const moduleKey = Object.keys(KPI_MODULE_LABEL).find((k) => cleanPath.startsWith(k));
  if (!moduleKey) return null;
  const suffix = KPI_SUBTAB_SUFFIX[new URLSearchParams(search).get('tab')];
  return suffix ? `${KPI_MODULE_LABEL[moduleKey]} ${suffix}` : null;
};

const getBreadcrumbs = (tab) => {
  if (tab === 'landing') return ['Home'];
  if (tab === 'Ports Reports') return ['KPI - Major Ports - (Output Reports)'];

  if (tab === 'projects-dashboard') return ['Home', 'Projects', 'Project', 'Project Dashboard'];
  if (tab === 'projects-list') return ['Home', 'Projects', 'Project', 'Project List'];
  if (tab === 'projects-input-form' || tab === 'projects-basic-info') return ['Home', 'Projects', 'Project', 'Input Form'];
  if (tab === 'projects-view-project') return ['Home', 'Projects', 'Project', 'View Project Details'];
  if (tab === 'projects-less5cr') return ['Home', 'Projects', 'Project', 'Projects Less Than 5 Cr'];
  if (tab === 'projects-lumpsum') return ['Home', 'Projects', 'Project', 'Lumpsum - IWAI'];
  if (tab === 'projects-dropRequests') return ['Home', 'Projects', 'Project', 'View Drop Request'];
  if (tab === 'projects-reports') return ['Home', 'Projects', 'Project', 'Reports'];

  const kpiItems = {
    'Major Ports Dashboard': ['KPI', 'Major Ports'],
    'Major Ports Input Form': ['KPI', 'Major Ports'],
    'Major Ports Entry Access': ['KPI', 'Major Ports'],
    'Major Ports Reports': ['KPI', 'Major Ports'],
    'MMD Shipyard': ['KPI', 'DGS'],
    'MMD Master': ['KPI', 'DGS'],
    'DGS Input Form': ['KPI', 'DGS'],
    'DGS Data List': ['KPI', 'DGS'],
    'DGS Reports': ['KPI', 'DGS'],
    'DGLL Input Form': ['KPI', 'DGLL'],
    'DGLL Data List': ['KPI', 'DGLL'],
    'DGLL Reports': ['KPI', 'DGLL'],
    'CSL Input Form': ['KPI', 'CSL'],
    'CSL Data List': ['KPI', 'CSL'],
    'CSL Reports': ['KPI', 'CSL'],
    'IMU Input Form': ['KPI', 'IMU'],
    'IMU Data List': ['KPI', 'IMU'],
    'IMU Reports': ['KPI', 'IMU'],
    'SCI Input Form': ['KPI', 'SCI'],
    'SCI Data List': ['KPI', 'SCI'],
    'SCI Reports': ['KPI', 'SCI'],
  };
  if (kpiItems[tab]) return ['Home', ...kpiItems[tab], tab];

  const hrItems = {
    'HR Dashboard': ['HR & Institutional', 'HR Management'],
    'Organisation Structure': ['HR & Institutional', 'HR Management'],
    'Organization Structure': ['HR & Institutional', 'HR Management'],
    'Employee Database': ['HR & Institutional', 'HR Management'],
    'Employee Details': ['HR & Institutional', 'HR Management', 'Employee Database'],
    'List of Abolished Posts': ['HR & Institutional', 'HR Management'],
    'Abolished Posts': ['HR & Institutional', 'HR Management'],
    'Vacancy Management': ['HR & Institutional', 'HR Management'],
    'HR Administration & Actions': ['HR & Institutional', 'HR Management'],
    'Contractual Employment': ['HR & Institutional', 'HR Management'],
    'Training Details': ['HR & Institutional', 'HR Management'],
    'HR Input Form': ['HR & Institutional', 'HR Management'],
    'Non Port Monthly Upload': ['HR & Institutional', 'HR Management'],
    'HR Management': ['HR & Institutional'],
    'HR Reports': ['HR & Institutional', 'HR Management'],
    'Non Port Monthly Upload': ['HR & Institutional', 'HR Management'],
    'Young Professionals': ['HR & Institutional', 'Young Professionals'],
    'YP Data List': ['HR & Institutional', 'Young Professionals'],
    'YP Input Form': ['HR & Institutional', 'Young Professionals'],
    'YP Report': ['HR & Institutional', 'Young Professionals'],
    'Data List': ['HR & Institutional', 'Young Professionals'],
    'Input Form': ['HR & Institutional', 'Young Professionals'],
    'Report': ['HR & Institutional', 'Young Professionals'],
    'Consultant Appointment': ['HR & Institutional', 'Consultant Appointment'],
    'Consultant Dashboard': ['HR & Institutional', 'Consultant Appointment'],
    'Consultant Input Form': ['HR & Institutional', 'Consultant Appointment'],
    'Consultant Data List': ['HR & Institutional', 'Consultant Appointment'],
    'Consultant Reports': ['HR & Institutional', 'Consultant Appointment'],
  };
  if (hrItems[tab]) {
    if (tab === 'HR Input Form') return ['Home', 'HR & Institutional', 'HR Management', 'Input Form'];
    return ['Home', ...hrItems[tab], tab];
  }

  const governanceItems = [
    'Attendance', 'Cabinet Notes - Other Ministries', 'E Office',
    'Parliamentary Issues', 'GEM Procurements', 'Cabinet Notes - MoPSW',
    'VIP Reference', 'Media Outreach', 'Audit Paras',
    'Foreign Visit'
  ];
  if (tab === 'Media Outreach') return ['Home', 'Media Outreach - (Input Form)'];
  if (governanceItems.includes(tab)) return ['Home', 'Governance', tab];

  const nmpItems = ['National Monetisation Pipeline', 'NMP Dashboard', 'NMP Data List', 'NMP Input Form'];
  if (nmpItems.includes(tab)) return ['Home', 'Finance', 'National Monetisation Pipeline', tab === 'National Monetisation Pipeline' ? 'Dashboard' : tab];

  const courtCaseSubItems = ['Court cases - Arbitration', 'Court cases - Litigation', 'Court cases - Conciliation', 'Court cases - Input Form', 'Court cases - Reports'];
  if (courtCaseSubItems.includes(tab)) return ['Home', 'Legal', 'Court cases', tab.replace('Court cases - ', '')];

  const legalItems = ['Court cases', 'Bills/PreConstitutions Act', 'Acts & Rules'];
  if (legalItems.includes(tab)) return ['Home', 'Legal', tab];

  const mivItems = ['MIV 2030', 'MIV Dashboard', 'MIV Data List', 'MIV Input Form', 'MIV Meetings', 'MIV Reports', 'MIV Report', 'MIV Org Report', 'MIV Theme Report', 'Organisation Report', 'Theme Report'];
  if (mivItems.includes(tab)) return ['Home', 'Long Term Strategies', 'MIV 2030', tab === 'MIV 2030' ? 'Dashboard' : tab];

  const gmisItems = ['GMIS & IMW MoUs', 'GMIS-MoU', 'GMIS Dashboard', 'GMIS Data List', 'GMIS Input Form', 'GMIS Reports'];
  if (gmisItems.includes(tab)) return ['Home', 'Long Term Strategies', 'GMIS & IMW MoUs', tab === 'GMIS & IMW MoUs' ? 'Dashboard' : tab];

  const ovodItems = [
    'Drishti Portal (OVOD)',
    'Drishti Portal (OVOD) Input Form',
    'Drishti Portal (OVOD) Data List',
    'Drishti Portal (OVOD) Reports',
    'Intervention List',
    'OVOD', 'OVOD Input Form', 'OVOD Data List', 'OVOD Reports',
    'Drishti Portal', 'One Vision One Document',
  ];
  if (ovodItems.includes(tab)) {
    const isRoot = tab === 'Drishti Portal (OVOD)' || tab === 'OVOD' || tab === 'Drishti Portal';
    return ['Home', 'Long Term Strategies', 'Drishti Portal (OVOD)', isRoot ? 'Dashboard' : tab];
  }

  const visionItems = ['Maritime India Summit'];
  if (visionItems.includes(tab)) return ['Home', 'Long Term Strategies', tab];

  const knowledgeItems = ['Research Papers', 'Policy Documents', 'Guidelines'];
  if (knowledgeItems.includes(tab)) return ['Home', 'Knowledge Repository', tab];

  const formBuilderItems = ['Create Dynamic Form', 'View Submissions', 'Form Studio', 'Form Directory', 'Inbox Forms', 'Form Builder', 'Edit Form'];
  if (formBuilderItems.includes(tab)) return ['Home', 'Form Builder', tab];

  const contactItems = ['Ministry Contacts', 'Helpdesk Support'];
  if (contactItems.includes(tab)) return ['Home', 'Contact Us', tab];

  return ['Home', tab];
};

export default function MainLayout({
  onLogout,
  toasts = [],
  removeToast,
  showNetworkCheck,
  isManualNetworkCheck,
  setShowNetworkCheck,
  setIsLoggedIn,
  projectCount = 0
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useLanguage();

  // KPI modules switch tabs with a raw history.pushState, which React Router never sees.
  // They fire 'kpi-subtab-change' afterwards; keep the live query string in state so the breadcrumb follows.
  const [liveSearch, setLiveSearch] = useState(() => window.location.search);
  useEffect(() => {
    const sync = () => setLiveSearch(window.location.search);
    sync();
    window.addEventListener('kpi-subtab-change', sync);
    return () => window.removeEventListener('kpi-subtab-change', sync);
  }, [location.pathname, location.search]);

  // Active tab is derived directly from the current URL path
  const activeTab = useMemo(() => {
    const cleanSlug = location.pathname.replace(/^\//, '');
    return getTabFromSlug(cleanSlug);
  }, [location.pathname]);

  const goToTab = (tab) => {
    const norm = normalizeTab(tab);
    const slug = ROUTE_MAP[norm] !== undefined ? ROUTE_MAP[norm] : norm;
    const targetPath = (slug === 'landing' || slug === '') ? '/' : `/${slug}`;
    if (location.pathname !== targetPath) {
      navigate(targetPath);
    }
  };

  const tabAllowed = canAccessTab(activeTab);

  return (
    <div
      className="min-h-screen flex flex-col font-sans relative antialiased selection:bg-blue-100 transition-colors"
      style={{ backgroundColor: 'var(--module-page-bg, #f8fafc)' }}
    >
      {showNetworkCheck && (
        <NetworkCheckView
          isManual={isManualNetworkCheck}
          onContinue={() => setShowNetworkCheck(false)}
          onCancel={() => {
            signOut();
            setIsLoggedIn(false);
            setShowNetworkCheck(false);
          }}
        />
      )}

      {/* Toast Notification Stack */}
      <Toast toasts={toasts} onRemove={removeToast} />

      {/* Government Portal Header */}
      <Header
        onLogout={onLogout}
        onProfileClick={() => goToTab('profile')}
        onUserManagementClick={() => goToTab(TAB_USER_MODULE_PERMISSION)}
      />

      {/* Tab Navigation Menu */}
      <Tabs
        activeTab={activeTab}
        setActiveTab={goToTab}
        projectCount={projectCount}
      />

      {/* Main Content Viewport */}
      <main className="flex-grow w-full max-w-full px-3 sm:px-6 lg:px-8 pb-12">
        {/* Breadcrumb bar: w-fit keeps it only as wide as the crumbs, max-w-full stops it
            overflowing the viewport, and flex-wrap lets a long trail fall onto a second line. */}
        {!usesOwnPageHeader(activeTab) && tabAllowed && (
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 sm:gap-x-2 text-slate-400 text-[10px] sm:text-xs font-semibold mb-4 sm:mb-6 mt-2 sm:mt-3 animate-fade-in select-none bg-white py-2 sm:py-2.5 px-3 sm:px-4 rounded-lg sm:rounded-xl border border-slate-200 shadow-sm w-fit max-w-full">
            <Home className="h-3.5 w-3.5 shrink-0 text-slate-500 cursor-pointer hover:text-blue-700 transition-colors" onClick={() => goToTab('landing')} />
            {getBreadcrumbs(activeTab).slice(1).map((crumb, idx, arr) => {
              const label = idx === arr.length - 1 ? (getKpiSubTabCrumb(location.pathname, liveSearch) || crumb) : crumb;
              return (
                <div key={idx} className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  <span className="text-slate-350 shrink-0">/</span>
                  <span className={`break-words ${idx === arr.length - 1 ? "text-blue-800 font-bold" : "text-slate-550"}`}>
                    {t(label)}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {!tabAllowed ? (
          <RestrictedAccess
            moduleName={activeTab}
            onGoHome={() => goToTab('landing')}
          />
        ) : (
          /* The Outlet is where the matched child Route component renders */
          <Outlet />
        )}
      </main>

      {/* Government Portal Footer */}
      <Footer />

      {/* Intelligent Maritime ChatBot Assistant (Temporarily disabled) */}
    </div>
  );
}
