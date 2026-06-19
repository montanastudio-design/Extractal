import { Switch, Route, Router as WouterRouter } from 'wouter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AuthProvider } from './contexts/AuthContext';
import { ProtectedRoute } from './routes/ProtectedRoute';
import LoginPage from './pages/auth/LoginPage';
import GlobalDashboard from './pages/dashboard/GlobalDashboard';
import BranchDashboard from './pages/dashboard/BranchDashboard';
import WarehouseDashboard from './pages/dashboard/WarehouseDashboard';
import EcommerceDashboard from './pages/dashboard/EcommerceDashboard';
import UnauthorizedPage from './pages/UnauthorizedPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000 },
  },
});

function NotFound() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-foreground mb-2">404</h1>
        <p className="text-muted-foreground mb-4">Page not found</p>
        <a href="/dashboard" className="text-primary hover:underline text-sm">
          Back to Dashboard
        </a>
      </div>
    </div>
  );
}

function AppRoutes() {
  return (
    <Switch>
      {/* Public routes */}
      <Route path="/auth/login" component={LoginPage} />
      <Route path="/unauthorized" component={UnauthorizedPage} />

      {/* Redirect root to dashboard */}
      <Route path="/">
        {() => { window.location.replace('/dashboard'); return null; }}
      </Route>

      {/* Protected: Global Dashboard */}
      <Route path="/dashboard">
        {() => (
          <ProtectedRoute>
            <GlobalDashboard />
          </ProtectedRoute>
        )}
      </Route>

      {/* Protected: Users */}
      <Route path="/users">
        {() => (
          <ProtectedRoute>
            <GlobalDashboard />
          </ProtectedRoute>
        )}
      </Route>

      {/* Protected: Roles */}
      <Route path="/roles">
        {() => (
          <ProtectedRoute>
            <GlobalDashboard />
          </ProtectedRoute>
        )}
      </Route>

      {/* Protected: Permissions */}
      <Route path="/permissions">
        {() => (
          <ProtectedRoute>
            <GlobalDashboard />
          </ProtectedRoute>
        )}
      </Route>

      {/* Protected: Branch Dashboard */}
      <Route path="/branch">
        {() => (
          <ProtectedRoute>
            <BranchDashboard />
          </ProtectedRoute>
        )}
      </Route>

      {/* Protected: Warehouse Dashboard */}
      <Route path="/warehouse">
        {() => (
          <ProtectedRoute>
            <WarehouseDashboard />
          </ProtectedRoute>
        )}
      </Route>

      {/* Protected: E-commerce Dashboard */}
      <Route path="/ecommerce">
        {() => (
          <ProtectedRoute>
            <EcommerceDashboard />
          </ProtectedRoute>
        )}
      </Route>

      {/* 404 */}
      <Route component={NotFound} />
    </Switch>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
            <AppRoutes />
          </WouterRouter>
          <Toaster />
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
