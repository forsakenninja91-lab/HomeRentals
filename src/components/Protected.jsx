import { Navigate } from 'react-router-dom';
import { getSession } from '../api.js';

// Only lets a signed-in user with the matching role see the page.
export default function Protected({ role, children }) {
  const session = getSession();
  if (!session || session.role !== role) return <Navigate to="/" replace />;
  return children;
}
