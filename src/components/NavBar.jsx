import { NavLink } from 'react-router-dom';
import Icon from './Icon.jsx';

// Bottom navigation. Items come from the Figma "Nav - Tenant navigation" and "Nav - Admin navigation".
const TENANT_ITEMS = [
  { to: '/tenant', icon: 'home', label: 'Home', end: true },
  { to: '/tenant/bills', icon: 'receipt_long', label: 'Bills' },
  { to: '/tenant/notices', icon: 'campaign', label: 'Notices' },
  // TODO: confirm from Figma — the Profile tab appears in the nav but no Profile frame exists.
  { to: null, icon: 'person', label: 'Profile' },
  { to: '/tenant/logout', icon: 'logout', label: 'Logout' },
];

const ADMIN_ITEMS = [
  { to: '/admin', icon: 'grid_view', label: 'Rooms', end: true },
  { to: '/admin/billing', icon: 'payments', label: 'Billing' },
  // TODO: confirm from Figma — the admin nav shows Notices but no admin Notices frame exists.
  { to: null, icon: 'campaign', label: 'Notices' },
  { to: '/admin/activity', icon: 'history', label: 'Activity' },
  { to: '/admin/logout', icon: 'logout', label: 'Logout' },
];

export default function NavBar({ role }) {
  const items = role === 'admin' ? ADMIN_ITEMS : TENANT_ITEMS;
  return (
    <nav className="bottom-nav" aria-label={role === 'admin' ? 'Admin navigation' : 'Tenant navigation'}>
      {items.map((item) =>
        item.to ? (
          <NavLink
            key={item.label}
            to={item.to}
            end={item.end}
            className={({ isActive }) => `nav-link${isActive ? ' nav-link--active' : ''}`}
          >
            <Icon name={item.icon} size={18} />
            <span>{item.label}</span>
          </NavLink>
        ) : (
          <span key={item.label} className="nav-link nav-link--disabled" aria-disabled="true">
            <Icon name={item.icon} size={18} />
            <span>{item.label}</span>
          </span>
        ),
      )}
    </nav>
  );
}
