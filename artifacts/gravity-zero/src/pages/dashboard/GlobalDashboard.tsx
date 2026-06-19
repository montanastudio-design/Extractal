import { useAuth } from '../../contexts/AuthContext';
import { GlobalLayout } from '../../layouts/GlobalLayout';
import {
  Users, Shield, Key, Activity, ArrowUpRight,
  GitBranch, Database, CheckCircle, Clock,
} from 'lucide-react';

const stats = [
  { label: 'Total Users', value: '—', icon: Users, color: 'text-blue-500', bg: 'bg-blue-500/10' },
  { label: 'Active Roles', value: '4', icon: Shield, color: 'text-purple-500', bg: 'bg-purple-500/10' },
  { label: 'Permissions', value: '9', icon: Key, color: 'text-amber-500', bg: 'bg-amber-500/10' },
  { label: 'System Health', value: '100%', icon: Activity, color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
];

const modules = [
  { name: 'Auth & RBAC', status: 'Active', phase: 1, icon: Shield },
  { name: 'User Management', status: 'Active', phase: 1, icon: Users },
  { name: 'Event Infrastructure', status: 'Active', phase: 1, icon: Activity },
  { name: 'File Storage', status: 'Stub', phase: 2, icon: Database },
  { name: 'Inventory', status: 'Planned', phase: 2, icon: GitBranch },
  { name: 'Sales', status: 'Planned', phase: 2, icon: ArrowUpRight },
  { name: 'Finance', status: 'Planned', phase: 3, icon: GitBranch },
  { name: 'E-commerce', status: 'Planned', phase: 3, icon: ArrowUpRight },
];

export default function GlobalDashboard() {
  const { user } = useAuth();

  return (
    <GlobalLayout>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-foreground">Global Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Welcome back, {user?.firstName}. Phase 1 Foundation is active.
          </p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map(({ label, value, icon: Icon, color, bg }) => (
            <div key={label} className="bg-card border border-border rounded-xl p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
                  <p className="text-2xl font-bold text-foreground mt-1">{value}</p>
                </div>
                <div className={`w-10 h-10 rounded-lg ${bg} flex items-center justify-center`}>
                  <Icon size={18} className={color} />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Modules */}
        <div className="bg-card border border-border rounded-xl">
          <div className="px-6 py-4 border-b border-border flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-foreground">Architecture Modules</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Phase 1 Foundation — All modules scaffolded</p>
            </div>
            <span className="text-xs px-2.5 py-1 bg-primary/10 text-primary rounded-full font-medium">Phase 1</span>
          </div>
          <div className="divide-y divide-border">
            {modules.map(({ name, status, phase, icon: Icon }) => (
              <div key={name} className="flex items-center gap-4 px-6 py-3.5">
                <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center shrink-0">
                  <Icon size={14} className="text-muted-foreground" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground">{name}</p>
                  <p className="text-xs text-muted-foreground">Phase {phase}</p>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                  status === 'Active' ? 'bg-emerald-500/10 text-emerald-500' :
                  status === 'Stub' ? 'bg-amber-500/10 text-amber-500' :
                  'bg-muted text-muted-foreground'
                }`}>
                  {status}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Architecture info */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-card border border-border rounded-xl p-6">
            <h3 className="font-semibold text-foreground mb-4 flex items-center gap-2">
              <CheckCircle size={16} className="text-emerald-500" />
              Phase 1 Deliverables
            </h3>
            <ul className="space-y-2.5">
              {[
                'NestJS + TypeScript Backend',
                'JWT Authentication (15min/30d)',
                'RBAC: User → Unit → Role → Permission',
                'Prisma ORM + PostgreSQL',
                'Global Exception Filter',
                'Structured Logging',
                'Swagger API Documentation',
                'Event Infrastructure',
                'File Storage Abstraction (S3/R2)',
                'All 20+ modules scaffolded',
              ].map((item) => (
                <li key={item} className="flex items-center gap-2 text-sm text-foreground">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-card border border-border rounded-xl p-6">
            <h3 className="font-semibold text-foreground mb-4 flex items-center gap-2">
              <Clock size={16} className="text-amber-500" />
              Phase 2 Roadmap
            </h3>
            <ul className="space-y-2.5">
              {[
                'Inventory & Lot Management',
                'Purchase Orders',
                'Stock Transfers',
                'Point of Sale (POS)',
                'Customer Management',
                'Sales & Invoicing',
                'Special Orders',
                'Financial Reporting',
                'Incident Management',
                'Alerts & Notifications',
              ].map((item) => (
                <li key={item} className="flex items-center gap-2 text-sm text-muted-foreground">
                  <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50 shrink-0" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </GlobalLayout>
  );
}
