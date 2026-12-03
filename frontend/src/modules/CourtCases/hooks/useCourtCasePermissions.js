import { getModuleCrud } from "../../../utils/moduleAccess";
import {
  getCurrentUserId,
  getDataScopeCode,
  getSessionClaims,
  getSessionOrganisationCategoryId,
  getSessionOrganisationId,
  getSessionOrganisationName,
  getUiViewCode,
  isOrganisationUser,
  isViewOnlyAdmin,
} from "../../../utils/authSession";

const MODULE_CODE = "COURT_CASES";

export const SESSION_EXPIRED_MESSAGE =
  "Your session has expired. Please sign in again.";

export function getCourtCaseIdentity(overrides = {}) {
  const claims = getSessionClaims();
  const roleId = Number(claims?.roleId ?? claims?.role_id);

  return {
    userId: getCurrentUserId(),
    orgId: getSessionOrganisationId(),
    orgName: getSessionOrganisationName(),
    roleId: Number.isFinite(roleId) && roleId > 0 ? roleId : null,
    isOrgUser: isOrganisationUser(),
    uiViewCode: getUiViewCode() || "STANDARD",
    dataScopeCode: getDataScopeCode(),
    organisationCategoryId: getSessionOrganisationCategoryId(),
    ...overrides,
  };
}

// only organisation users (own or other organisation) may enter case data
export function canUseCourtCaseInputForm(identity, crud) {
  if (isViewOnlyAdmin()) return false;

  return Boolean(crud.create || crud.update);
}

export function getCourtCasePermissions(overrides = {}) {
  const identity = getCourtCaseIdentity(overrides);
  const crud = getModuleCrud(MODULE_CODE);

  const viewOnly = isViewOnlyAdmin();
  const canUseInputForm = canUseCourtCaseInputForm(identity, crud);

  return {
    moduleCode: MODULE_CODE,

    ...crud,

    canView: Boolean(crud.read),

    // Both Ministry and Organisation views
    canAdd: Boolean(crud.create),
    canEdit: Boolean(crud.update),
    canRemove: Boolean(crud.delete),

    ...identity,

    isMinistryView: !identity.isOrgUser,
    isViewOnlyAdmin: viewOnly,
    canUseInputForm,
  };
}

export function useCourtCasePermissions() {
  return getCourtCasePermissions();
}