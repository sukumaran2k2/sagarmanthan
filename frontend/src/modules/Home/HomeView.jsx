import LandingView from '../Landing/Landing';
import { isSuperAdmin } from '../../utils/authSession';
import HomeDashboard from './components/HomeDashboard';

/**
 * The page shown after login. Super Admin has no module data in this portal, so it keeps the
 * welcome page; everyone else gets the portal dashboard.
 */
export default function HomeView({ onNavigate }) {
  if (isSuperAdmin()) return <LandingView onNavigate={onNavigate} />;

  return <HomeDashboard onNavigate={onNavigate} />;
}
