import { Navigate, Route, Routes } from 'react-router-dom';
import { getSession } from './api.js';
import Protected from './components/Protected.jsx';
import Login from './pages/Login.jsx';
import InviteActivation from './pages/InviteActivation.jsx';
import TenantHome from './pages/TenantHome.jsx';
import TenantPayment from './pages/TenantPayment.jsx';
import TenantBills from './pages/TenantBills.jsx';
import TenantNotices from './pages/TenantNotices.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import AdminRoomDetail from './pages/AdminRoomDetail.jsx';
import AdminAddTenant from './pages/AdminAddTenant.jsx';
import AdminBilling from './pages/AdminBilling.jsx';
import AdminActivity from './pages/AdminActivity.jsx';
import AdminLogout from './pages/AdminLogout.jsx';

// Signed-in users skip the login screen.
function Home() {
  const s = getSession();
  if (s?.role === 'admin') return <Navigate to="/admin" replace />;
  if (s?.role === 'tenant') return <Navigate to="/tenant" replace />;
  return <Login />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/activate" element={<InviteActivation />} />

      <Route path="/tenant" element={<Protected role="tenant"><TenantHome /></Protected>} />
      <Route path="/tenant/pay" element={<Protected role="tenant"><TenantPayment /></Protected>} />
      <Route path="/tenant/bills" element={<Protected role="tenant"><TenantBills /></Protected>} />
      <Route path="/tenant/notices" element={<Protected role="tenant"><TenantNotices /></Protected>} />
      <Route path="/tenant/logout" element={<Protected role="tenant"><AdminLogout role="tenant" /></Protected>} />

      <Route path="/admin" element={<Protected role="admin"><AdminDashboard /></Protected>} />
      <Route path="/admin/rooms/:id" element={<Protected role="admin"><AdminRoomDetail /></Protected>} />
      <Route path="/admin/rooms/:id/add-tenant" element={<Protected role="admin"><AdminAddTenant /></Protected>} />
      <Route path="/admin/billing" element={<Protected role="admin"><AdminBilling /></Protected>} />
      <Route path="/admin/activity" element={<Protected role="admin"><AdminActivity /></Protected>} />
      <Route path="/admin/logout" element={<Protected role="admin"><AdminLogout /></Protected>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
