import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/hooks/useAuth';
import { ToastProvider } from '@/hooks/useToast';
import { ThemeProvider } from '@/hooks/useTheme';
import { AppLayout } from '@/components/layout/AppLayout';
import { KpiSkeleton } from '@/components/common/SkeletonLoader';

const LoginPage = lazy(() => import('@/pages/Authentication/LoginPage').then((m) => ({ default: m.LoginPage })));
const ForgotPasswordPage = lazy(() =>
  import('@/pages/Authentication/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = lazy(() =>
  import('@/pages/Authentication/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
);

const DashboardPage = lazy(() => import('@/pages/Dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const EmployeesPage = lazy(() => import('@/pages/Employees/EmployeesPage').then((m) => ({ default: m.EmployeesPage })));
const EmployeeDetailsPage = lazy(() =>
  import('@/pages/Employees/EmployeeDetailsPage').then((m) => ({ default: m.EmployeeDetailsPage }))
);
const PayslipCalculatorPage = lazy(() =>
  import('@/pages/PayslipCalculator/PayslipCalculatorPage').then((m) => ({ default: m.PayslipCalculatorPage }))
);
const PayslipManagementPage = lazy(() =>
  import('@/pages/PayslipManagement/PayslipManagementPage').then((m) => ({ default: m.PayslipManagementPage }))
);
const PayrollProcessingPage = lazy(() =>
  import('@/pages/Payroll/PayrollProcessingPage').then((m) => ({ default: m.PayrollProcessingPage }))
);
const PaymentManagementPage = lazy(() =>
  import('@/pages/PaymentManagement/PaymentManagementPage').then((m) => ({ default: m.PaymentManagementPage }))
);
const SalaryStructuresPage = lazy(() =>
  import('@/pages/SalaryStructures/SalaryStructuresPage').then((m) => ({ default: m.SalaryStructuresPage }))
);
const BulkUploadPage = lazy(() =>
  import('@/pages/BulkUpload/BulkUploadPage').then((m) => ({ default: m.BulkUploadPage }))
);
const UploadHistoryPage = lazy(() =>
  import('@/pages/UploadHistory/UploadHistoryPage').then((m) => ({ default: m.UploadHistoryPage }))
);
const ReportsPage = lazy(() => import('@/pages/Reports/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const SettingsPage = lazy(() => import('@/pages/Settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const RouteFallback: React.FC = () => (
  <div style={{ padding: '24px' }}>
    <KpiSkeleton count={4} />
  </div>
);

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />

                  <Route path="/" element={<AppLayout />}>
                    <Route index element={<Navigate to="/dashboard" replace />} />
                    <Route path="dashboard" element={<DashboardPage />} />
                    <Route path="employees" element={<EmployeesPage />} />
                    <Route path="employees/:id" element={<EmployeeDetailsPage />} />
                    <Route path="payslip-calculator" element={<PayslipCalculatorPage />} />
                    <Route path="payslips" element={<PayslipManagementPage />} />
                    <Route path="payroll" element={<PayrollProcessingPage />} />
                    <Route path="payment-management" element={<PaymentManagementPage />} />
                    <Route path="salary-structures" element={<SalaryStructuresPage />} />
                    <Route path="bulk-upload" element={<BulkUploadPage />} />
                    <Route path="upload-history" element={<UploadHistoryPage />} />
                    <Route path="reports" element={<ReportsPage />} />
                    <Route path="settings" element={<SettingsPage />} />
                  </Route>

                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
              </Suspense>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
};

export default App;

