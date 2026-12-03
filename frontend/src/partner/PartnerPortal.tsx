import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { PartnerAuthProvider, usePartnerAuth } from '../partnerAuth';
import { PartnerAuthPage } from './PartnerAuthPage';
import { PartnerBillingPage } from './PartnerBillingPage';
import { PartnerBookingsPage } from './PartnerBookingsPage';
import { PartnerCampaignDetailPage } from './PartnerCampaignDetailPage';
import { PartnerCampaignNewPage } from './PartnerCampaignNewPage';
import { PartnerCampaignsPage } from './PartnerCampaignsPage';
import { PartnerLandingPage } from './PartnerLandingPage';
import { PartnerLayout } from './PartnerLayout';
import { PartnerProfilePage } from './PartnerProfilePage';
import { PartnerServicesPage } from './PartnerServicesPage';
import { LoadingState } from '../components/ui';

function RequirePartner() {
  const { partner, loading } = usePartnerAuth();
  const location = useLocation();

  if (loading) {
    return <main className="flex min-h-screen items-center justify-center"><LoadingState label="Loading Partner Portal…" /></main>;
  }
  if (!partner) {
    return <Navigate to="/partner/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }

  return (
    <PartnerLayout>
      <Outlet />
    </PartnerLayout>
  );
}

function PartnerEntry() {
  const { partner, loading } = usePartnerAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  if (loading) {
    return <main className="flex min-h-screen items-center justify-center"><LoadingState label="Loading Partner Portal…" /></main>;
  }
  if (partner) {
    return <Navigate to={from?.startsWith('/partner/') ? from : '/partner/campaigns'} replace />;
  }
  return <PartnerAuthPage />;
}

export function PartnerPortal() {
  return (
    <PartnerAuthProvider>
      <Routes>
        <Route index element={<PartnerLandingPage />} />
        <Route path="login" element={<PartnerEntry />} />
        <Route element={<RequirePartner />}>
          <Route path="campaigns" element={<PartnerCampaignsPage />} />
          <Route path="campaigns/new" element={<PartnerCampaignNewPage />} />
          <Route path="campaigns/:id" element={<PartnerCampaignDetailPage />} />
          <Route path="services" element={<PartnerServicesPage />} />
          <Route path="bookings" element={<PartnerBookingsPage />} />
          <Route path="billing" element={<PartnerBillingPage />} />
          <Route path="profile" element={<PartnerProfilePage />} />
        </Route>
        <Route path="*" element={<Navigate to="/partner" replace />} />
      </Routes>
    </PartnerAuthProvider>
  );
}
