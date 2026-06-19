import { WarehouseLayout } from '../../layouts/WarehouseLayout';
import { Package, ArrowRightLeft, Truck, BarChart3, Clock } from 'lucide-react';

export default function WarehouseDashboard() {
  return (
    <WarehouseLayout warehouseName="Warehouse">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Warehouse Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">Warehouse operations — Phase 2 implementation coming soon</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Stock Items', value: '—', icon: Package, color: 'text-emerald-500' },
            { label: 'Pending Transfers', value: '—', icon: ArrowRightLeft, color: 'text-blue-500' },
            { label: 'Open POs', value: '—', icon: Truck, color: 'text-amber-500' },
            { label: 'Lots Active', value: '—', icon: BarChart3, color: 'text-purple-500' },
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
          <h3 className="font-semibold text-foreground mb-1">Warehouse Module — Phase 2</h3>
          <p className="text-sm text-muted-foreground max-w-md">
            Inventory, lot tracking, transfers, and supplier management will be fully implemented in Phase 2.
          </p>
        </div>
      </div>
    </WarehouseLayout>
  );
}
