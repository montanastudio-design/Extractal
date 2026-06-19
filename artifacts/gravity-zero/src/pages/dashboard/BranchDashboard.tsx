import { BranchLayout } from '../../layouts/BranchLayout';
import { ShoppingCart, Users, Package, TrendingUp, Clock } from 'lucide-react';

export default function BranchDashboard() {
  return (
    <BranchLayout branchName="Branch">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Branch Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">Branch operations — Phase 2 implementation coming soon</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Daily Sales', value: '—', icon: ShoppingCart, color: 'text-orange-500' },
            { label: 'Customers Today', value: '—', icon: Users, color: 'text-blue-500' },
            { label: 'Stock Items', value: '—', icon: Package, color: 'text-purple-500' },
            { label: 'Revenue', value: '—', icon: TrendingUp, color: 'text-emerald-500' },
          ].map(({ label, value, icon: Icon, color }) => (
            <div key={label} className="bg-card border border-border rounded-xl p-5">
              <p className="text-xs text-muted-foreground uppercase tracking-wide">{label}</p>
              <p className="text-2xl font-bold text-foreground mt-1">{value}</p>
              <Icon size={16} className={`${color} mt-2`} />
            </div>
          ))}
        </div>
        <div className="bg-card border border-border rounded-xl p-8 flex flex-col items-center justify-center text-center">
          <Clock size={32} className="text-muted-foreground mb-3" />
          <h3 className="font-semibold text-foreground mb-1">Branch Module — Phase 2</h3>
          <p className="text-sm text-muted-foreground max-w-md">
            Sales, inventory, customer management, and POS functionality will be implemented in Phase 2. The architecture is scaffolded and ready.
          </p>
        </div>
      </div>
    </BranchLayout>
  );
}
