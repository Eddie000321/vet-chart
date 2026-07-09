import React from 'react';
import { Heart, LogOut, User } from 'lucide-react';
import { useAuth } from '../../contexts/auth-context';

const Header: React.FC = () => {
  const { user, logout } = useAuth();

  return (
    <header className="bg-white border-b border-gray-200 shadow-sm">
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <div className="flex min-w-0 items-center space-x-2 sm:space-x-3">
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-teal-600 sm:h-10 sm:w-10">
              <Heart className="h-5 w-5 text-white sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold text-gray-900 sm:text-xl">VetChart</h1>
              <p className="hidden text-xs text-gray-500 sm:block">Animal Hospital EMR</p>
            </div>
          </div>
          
          <div className="flex items-center space-x-2 sm:space-x-4">
            <div className="hidden items-center space-x-2 text-sm text-gray-700 sm:flex">
              <User className="w-4 h-4" />
              <span>Dr. {user?.firstName} {user?.lastName}</span>
              <span className="text-gray-400">|</span>
              <span className="text-teal-600">
                {user?.roles?.map(role => role.charAt(0).toUpperCase() + role.slice(1)).join(', ')}
              </span>
            </div>
            
            <button
              onClick={logout}
              className="flex items-center rounded-md p-2 text-gray-600 transition-colors duration-200 hover:bg-gray-100 hover:text-gray-900 sm:space-x-2 sm:px-3"
              aria-label="Logout"
            >
              <LogOut className="w-4 h-4" />
              <span className="sr-only text-sm sm:not-sr-only">Logout</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
