import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';

// Plain page header: small eyebrow line + big serif title (tenant home, bills, notices, billing...).
export function PageHeader({ eyebrow, title, subtitle, right }) {
  return (
    <header className="page-header">
      <div className="page-header__text">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="title">{title}</h1>
        {subtitle && <p className="subtitle">{subtitle}</p>}
      </div>
      {right}
    </header>
  );
}

// Header with a round back button (sub-screens).
export function BackHeader({ backTo, backLabel = 'Back', title, subtitle, right }) {
  return (
    <header className="back-header">
      <div className="back-header__left">
        <Link to={backTo} className="icon-button" aria-label={backLabel}>
          <Icon name="arrow_back" size={18} />
        </Link>
        <div className="page-header__text">
          <h1 className="title title--sm">{title}</h1>
          {subtitle && <p className="subtitle">{subtitle}</p>}
        </div>
      </div>
      {right}
    </header>
  );
}

// Footer with the property name, used across the app.
export function PageFooter({ children }) {
  return <p className="page-footer">{children}</p>;
}
