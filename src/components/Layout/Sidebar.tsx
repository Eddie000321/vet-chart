import React from 'react';
import { 
  BarChart3, 
  Users, 
  PawPrint, 
  FileText, 
  Calendar,
  UserCheck,
  TrendingUp,
  Receipt
} from 'lucide-react';
import { useAuth } from '../../contexts/auth-context';

interface SidebarProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
}

const Sidebar: React.FC<SidebarProps> = ({ activeTab, onTabChange }) => {
  const { user } = useAuth();

  // Helper function to check if user has any of the specified roles
  const hasRole = (rolesToCheck: string[]) => {
    return user?.roles?.some(role => rolesToCheck.includes(role)) || false;
  };

  const menuItems = [
    { id: 'dashboard', label: 'My Dashboard', icon: BarChart3 },
    { id: 'owners', label: 'Owners', icon: Users },
    { id: 'patients', label: 'Patients', icon: PawPrint },
    { id: 'records', label: 'Medical Records', icon: FileText },
    { id: 'appointments', label: 'Appointments', icon: Calendar },
    { id: 'members', label: 'Hospital Members', icon: UserCheck },
    { id: 'billing', label: 'Billing', icon: Receipt },
  ];

  // Only show Clinic Analytics for users with admin role
  if (hasRole(['admin'])) {
    menuItems.push({ id: 'settings', label: 'Clinic Analytics', icon: TrendingUp });
  }

  return (
    <aside className="w-full flex-shrink-0 border-b border-gray-200 bg-gray-50 md:min-h-screen md:w-64 md:border-b-0 md:border-r">
      <nav
        className="overflow-x-auto px-2 py-2 md:mt-8 md:overflow-visible md:px-4 md:py-0"
        aria-label="Primary navigation"
      >
        <ul className="flex w-max gap-2 md:block md:w-auto md:space-y-2">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            
            return (
              <li key={item.id} className="flex-shrink-0">
                <button
                  onClick={() => onTabChange(item.id)}
                  className={`flex w-full items-center space-x-2 whitespace-nowrap rounded-lg px-3 py-2 text-left transition-all duration-200 md:space-x-3 md:px-4 md:py-3 ${
                    isActive
                      ? 'bg-teal-100 text-teal-700 shadow-sm border-l-4 border-teal-600'
                      : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${isActive ? 'text-teal-600' : 'text-gray-400'}`} />
                  <span className="font-medium">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
};

export default Sidebar;
