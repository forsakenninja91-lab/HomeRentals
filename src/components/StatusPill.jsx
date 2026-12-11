// Status pill used on cards and tiles. Colors come from the Figma status tokens.
const STATUS = {
  paid: { label: 'Paid', cls: 'pill--paid', dot: '#15803d' },
  due: { label: 'Due', cls: 'pill--due', dot: '#b45309' },
  overdue: { label: 'Overdue', cls: 'pill--overdue' },
  vacant: { label: 'Vacant', cls: 'pill--vacant', dot: '#58605e' },
  active: { label: 'Active', cls: 'pill--due' },
  used: { label: 'Used', cls: 'pill--paid' },
  expired: { label: 'Expired', cls: 'pill--vacant' },
};

export default function StatusPill({ status, label, dot = true, className = '' }) {
  const s = STATUS[status] || STATUS.due;
  return (
    <span className={`pill ${s.cls} ${className}`}>
      {dot && s.dot && <span className="pill__dot" style={{ background: s.dot }} />}
      {label || s.label}
    </span>
  );
}
