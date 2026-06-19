import { ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { useAuth } from '../contexts/AuthContext';
import { Warehouse, LayoutDashboard, Package, ArrowRightLeft, Truck, LogOut, ChevronRight } from 'lucide-react';

interface WarehouseLayoutProps {
  children: ReactNode;
  warehouseName?: string;
}

const navItems = [
  { href: '/warehouse', icon: LayoutDashboard, label: 'Dashboard' },
  { href: '/warehouse/inventory', icon: Package, label: 'Inventory' },
  { href: '/warehouse/transfers', icon: ArrowRightLeft, label: 'Transfers' },
  { href: '/warehouse/suppliers', icon: Truck, label: 'Suppliers' },
];

export function WarehouseLayout({ children, warehouseName = 'Warehouse' }: WarehouseLayoutProps) {
  const { logout } = useAuth();
  const [location] = useLocation();

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      <aside className="w-64 shrink-0 flex flex-col border-r border-border bg-sidebar">
        <div className="h-16 flex items-center gap-3 px-6 border-b border-sidebar-border">
          <div className="w-8 h-8 rounded-lg bg-emerald-500 flex items-center justify-center">
            <Warehouse size={16} className="text-white" />
          </div>
          <div>
            <p className="font-semibold text-sidebar-foreground text-sm leading-none">Gravity Zero</p>
            <p className="text-xs text-muted-foreground mt-0.5">{warehouseName}</p>
          </div>
        </div>
        <nav className="flex-1 p-4 space-y-1">
          {navItems.map(({ href, icon: Icon, label }) => {
            const isActive = location === href;
            return (
              <Link key={href} href={href}>
                <a className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive ? 'bg-emerald-500 text-white' : 'text-sidebar-foreground hover:bg-sidebar-accent'
                }`}>
                  <Icon size={16} />{label}
                  {isActive && <ChevronRight size={14} className="ml-auto" />}
                </a>
              </Link>
            );
          })}
        </nav>
        <div className="p-4 border-t border-sidebar-border">
          <button onClick={() => logout()} className="flex items-center gap-2 w-full px-3 py-2 text-sm text-muted-foreground hover:text-destructive rounded-lg transition-colors">
            <LogOut size={14} />Sign out
          </button>
        </div>
      </aside>
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}
