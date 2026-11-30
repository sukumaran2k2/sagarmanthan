import LandingView from '../Landing/Landing';
import WelcomeHero from '../Landing/WelcomeHero';
import { getDataScopeCode, getSessionOrganisationName, isSuperAdmin } from '../../utils/authSession';
import DataEntryStatus from './components/DataEntryStatus';

/**
 * The page shown after login. Super Admin has no module data in this portal, so it keeps the
 * welcome page; everyone else gets the welcome banner with the data entry status below it.
 */
export default function HomeView({ onNavigate }) {
  if (isSuperAdmin()) return <LandingView onNavigate={onNavigate} />;

  const organisationName = getDataScopeCode() === 'ORGANISATION' ? getSessionOrganisationName() : '';

  return (
    <div className="space-y-5 pb-4">
      <WelcomeHero className="h-[190px] rounded-2xl shadow-lg shadow-slate-900/15 md:h-[230px]">
        <p className="text-xs font-medium text-sky-100/90 md:text-sm">
          {organisationName ? `${organisationName} · ` : ''}Data entry status
        </p>
      </WelcomeHero>

      <DataEntryStatus onNavigate={onNavigate} />
    </div>
  );
}
