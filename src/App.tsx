import React, { lazy, Suspense, useState } from 'react';
import { AuthProvider } from './contexts/AuthContext';
import { useAuth } from './contexts/auth-context';
import Header from './components/Layout/Header';
import Sidebar from './components/Layout/Sidebar';
import LoginForm from './components/Auth/LoginForm';

const Dashboard = lazy(() => import('./components/Dashboard/Dashboard'));
const ClinicDashboard = lazy(
  () => import('./components/Clinic/ClinicDashboard')
);
const OwnerList = lazy(() => import('./components/Owners/OwnerList'));
const PatientList = lazy(() => import('./components/Patients/PatientList'));
const RecordList = lazy(() => import('./components/Records/RecordList'));
const AppointmentList = lazy(
  () => import('./components/Appointments/AppointmentList')
);
const MemberList = lazy(() => import('./components/Members/MemberList'));
const BillList = lazy(() => import('./components/Billing/BillList'));

const AppContent: React.FC = () => {
  const { user, isLoading } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
      </div>
    );
  }

  if (!user) {
    return <LoginForm />;
  }

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <Dashboard onNavigate={setActiveTab} />;
      case 'owners':
        return <OwnerList />;
      case 'patients':
        return <PatientList />;
      case 'records':
        return <RecordList />;
      case 'appointments':
        return <AppointmentList />;
      case 'members':
        return <MemberList />;
      case 'billing':
        return <BillList />;
      case 'settings':
        // Only allow users with admin role to access clinic analytics
        return user?.roles?.includes('admin') ? <ClinicDashboard /> : <Dashboard onNavigate={setActiveTab} />;
      default:
        return <Dashboard onNavigate={setActiveTab} />;
    }
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <Header />
      <div className="flex flex-col md:flex-row">
        <Sidebar activeTab={activeTab} onTabChange={setActiveTab} />
        <main className="min-w-0 flex-1 p-4 sm:p-6">
          <Suspense
            fallback={
              <div className="flex h-64 items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-teal-600" />
              </div>
            }
          >
            {renderContent()}
          </Suspense>
        </main>
      </div>
    </div>
  );
};

const App: React.FC = () => {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
};

export default App;
