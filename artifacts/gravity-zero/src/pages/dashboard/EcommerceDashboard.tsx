import { EcommerceLayout } from '../../layouts/EcommerceLayout';
import { ShoppingBag, Star, Users, TrendingUp, Clock } from 'lucide-react';

export default function EcommerceDashboard() {
  return (
    <EcommerceLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">E-commerce Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">Online store operations — Phase 3 implementation coming soon</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Online Orders', value: '—', icon: ShoppingBag, color: 'text-violet-500' },
            { label: 'Special Orders', value: '—', icon: Star, color: 'text-amber-500' },
            { label: 'Customers', value: '—', icon: Users, color: 'text-blue-500' },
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
          <h3 className="font-semibold text-foreground mb-1">E-commerce Module — Phase 3</h3>
          <p className="text-sm text-muted-foreground max-w-md">
            Online catalog, special orders, customer portal, and ecommerce integrations are planned for Phase 3.
          </p>
        </div>
      </div>
    </EcommerceLayout>
  );
}
