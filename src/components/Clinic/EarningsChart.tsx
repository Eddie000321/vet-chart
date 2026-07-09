import React, { useMemo } from 'react';
import { TrendingUp, DollarSign } from 'lucide-react';

interface EarningsData {
  period: string;
  earnings: number;
  appointments: number;
}

interface EarningsChartProps {
  selectedPeriod: 'week' | 'month' | 'year';
}

const WEEKLY_EARNINGS: EarningsData[] = [
  { period: 'Mon', earnings: 1820, appointments: 13 },
  { period: 'Tue', earnings: 1650, appointments: 12 },
  { period: 'Wed', earnings: 1980, appointments: 14 },
  { period: 'Thu', earnings: 1770, appointments: 13 },
  { period: 'Fri', earnings: 2110, appointments: 15 },
  { period: 'Sat', earnings: 1640, appointments: 12 },
  { period: 'Sun', earnings: 1480, appointments: 10 }
];

const MONTHLY_EARNINGS: EarningsData[] = [
  { period: 'Week 1', earnings: 11200, appointments: 83 },
  { period: 'Week 2', earnings: 12800, appointments: 95 },
  { period: 'Week 3', earnings: 10900, appointments: 81 },
  { period: 'Week 4', earnings: 13300, appointments: 98 }
];

const YEARLY_EARNINGS: EarningsData[] = [
  { period: 'Jan', earnings: 45200, appointments: 335 },
  { period: 'Feb', earnings: 43800, appointments: 324 },
  { period: 'Mar', earnings: 47100, appointments: 349 },
  { period: 'Apr', earnings: 46300, appointments: 343 },
  { period: 'May', earnings: 48100, appointments: 356 },
  { period: 'Jun', earnings: 49200, appointments: 364 },
  { period: 'Jul', earnings: 48600, appointments: 360 },
  { period: 'Aug', earnings: 47200, appointments: 350 },
  { period: 'Sep', earnings: 50100, appointments: 371 },
  { period: 'Oct', earnings: 51600, appointments: 382 },
  { period: 'Nov', earnings: 50200, appointments: 372 },
  { period: 'Dec', earnings: 51000, appointments: 378 }
];

const EarningsChart: React.FC<EarningsChartProps> = ({ selectedPeriod }) => {
  const { earningsData, totalEarnings, growthRate } = useMemo(() => {
    const data = selectedPeriod === 'week'
      ? WEEKLY_EARNINGS
      : selectedPeriod === 'month'
        ? MONTHLY_EARNINGS
        : YEARLY_EARNINGS;
    const growth = selectedPeriod === 'week' ? 12.5 : selectedPeriod === 'month' ? 8.3 : 15.7;
    const total = data.reduce((sum, item) => sum + item.earnings, 0);

    return {
      earningsData: data.map((item) => ({ ...item })),
      totalEarnings: total,
      growthRate: growth
    };
  }, [selectedPeriod]);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0
    }).format(amount);
  };

  const maxEarnings = Math.max(...earningsData.map(d => d.earnings));

  const getPeriodLabel = () => {
    switch (selectedPeriod) {
      case 'week':
        return 'Daily Earnings';
      case 'month':
        return 'Weekly Earnings';
      case 'year':
        return 'Monthly Earnings';
      default:
        return 'Earnings';
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">{getPeriodLabel()}</h3>
          <div className="flex items-center space-x-4 mt-2">
            <div className="flex items-center space-x-2">
              <DollarSign className="w-4 h-4 text-green-600" />
              <span className="text-2xl font-bold text-green-600">
                {formatCurrency(totalEarnings)}
              </span>
            </div>
            <div className="flex items-center space-x-1">
              <TrendingUp className="w-4 h-4 text-green-500" />
              <span className="text-sm text-green-600 font-medium">+{growthRate}%</span>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {earningsData.map((item) => (
          <div key={item.period} className="flex items-center space-x-4">
            <div className="w-16 text-sm font-medium text-gray-600">
              {item.period}
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-medium text-gray-900">
                  {formatCurrency(item.earnings)}
                </span>
                <span className="text-xs text-gray-500">
                  {item.appointments} appointments
                </span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div 
                  className="bg-gradient-to-r from-green-500 to-emerald-500 h-2 rounded-full transition-all duration-500"
                  style={{ width: `${(item.earnings / maxEarnings) * 100}%` }}
                ></div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 pt-4 border-t border-gray-200">
        <div className="grid grid-cols-3 gap-4 text-center">
          <div>
            <div className="text-lg font-bold text-gray-900">
              {formatCurrency(totalEarnings / earningsData.length)}
            </div>
            <div className="text-xs text-gray-500">Average</div>
          </div>
          <div>
            <div className="text-lg font-bold text-gray-900">
              {formatCurrency(Math.max(...earningsData.map(d => d.earnings)))}
            </div>
            <div className="text-xs text-gray-500">Highest</div>
          </div>
          <div>
            <div className="text-lg font-bold text-gray-900">
              {Math.round(earningsData.reduce((sum, item) => sum + item.appointments, 0) / earningsData.length)}
            </div>
            <div className="text-xs text-gray-500">Avg Appointments</div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EarningsChart;
