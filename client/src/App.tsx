import { lazy, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { useAuth } from "./context/AuthContext";
const ServiceMonitoringPage = lazy(() => import("./pages/ServiceMonitoringPage").then(module => ({default:module.ServiceMonitoringPage})));
const ServiceManagementPage = lazy(() => import("./pages/ServiceManagementPage").then(module => ({default:module.ServiceManagementPage})));
const CommandCenterPage = lazy(() => import("./pages/CommandCenterPage").then(module => ({ default: module.CommandCenterPage })));
const OrdersPage = lazy(() => import("./pages/OrdersPage").then(module => ({ default: module.OrdersPage })));
const ForceCancelPage = lazy(() => import('./pages/ForceCancelPage').then(module => ({default:module.ForceCancelPage})));
const BrokerClientAnalysisPage = lazy(() => import("./pages/BrokerClientAnalysisPage").then(module => ({ default: module.BrokerClientAnalysisPage })));
const AtdlAnalysisPage = lazy(() => import("./pages/AtdlAnalysisPage").then(module => ({ default: module.AtdlAnalysisPage })));
const AnalysisPage = lazy(() => import("./pages/AnalysisPage").then(module => ({ default: module.AnalysisPage })));
const PerformancePage = lazy(() => import("./pages/PerformancePage").then(module => ({ default: module.PerformancePage })));
const MonitoringPage = lazy(() => import("./pages/MonitoringPage").then(module => ({ default: module.MonitoringPage })));
const MonitoringCardDetailPage = lazy(() => import("./pages/MonitoringCardDetailPage").then(module => ({ default: module.MonitoringCardDetailPage })));
const FixParserPage = lazy(() => import("./pages/FixParserPage").then(module => ({ default: module.FixParserPage })));
const RouterPage = lazy(() => import("./pages/RouterPage").then(module => ({ default: module.RouterPage })));
const RoutingRulesPage = lazy(() => import("./pages/RoutingRulesPage").then(module => ({ default: module.RoutingRulesPage })));
const B2BrokerPage = lazy(() => import("./pages/B2BrokerPage").then(module => ({ default: module.B2BrokerPage })));
const SecuritiesPage = lazy(() => import("./pages/SecuritiesPage").then(module => ({ default: module.SecuritiesPage })));
const AccessControlPage = lazy(() => import("./pages/AccessControlPage").then(module => ({ default: module.AccessControlPage })));
const LocalBrokersPage = lazy(() => import("./pages/LocalBrokersPage").then(module => ({ default: module.LocalBrokersPage })));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage").then(module => ({ default: module.NotFoundPage })));
const OrderJourneyPage = lazy(() => import("./pages/OrderJourneyPage").then(module => ({ default: module.OrderJourneyPage })));
const InvestigationPage = lazy(() => import("./pages/InvestigationPage").then(module => ({ default: module.InvestigationPage })));
const TasksPage = lazy(() => import("./pages/TasksPage").then(module => ({ default: module.TasksPage })));
const AccountCodesPage = lazy(() => import("./pages/AccountCodesPage").then(module => ({ default: module.AccountCodesPage })));
const V2Shell = lazy(() => import("./v2/components/V2Shell").then(module => ({default:module.V2Shell})));
const V2OrdersPage = lazy(() => import("./v2/features/orders/V2OrdersPage").then(module => ({default:module.V2OrdersPage})));
const V2ForceCancelPage = lazy(() => import("./v2/features/force-cancel/V2ForceCancelPage").then(module => ({default:module.V2ForceCancelPage})));
const V2MonitoringPage = lazy(() => import("./v2/features/monitoring/V2MonitoringPage").then(module => ({default:module.V2MonitoringPage})));
const V2MonitoringCardDetailPage = lazy(() => import("./v2/features/monitoring/V2MonitoringCardDetailPage").then(module => ({default:module.V2MonitoringCardDetailPage})));

const frontendV2Enabled = import.meta.env.DEV || import.meta.env.VITE_ENABLE_FRONTEND_V2 === "true";
const frontendV2Default = import.meta.env.VITE_FRONTEND_V2_DEFAULT !== "false";

function FrontendV2Gate({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (!frontendV2Enabled || !user?.isSuperAdmin) return <Navigate to="/orders" replace />;
  return children;
}

export default function App() {
  const { pathname } = useLocation();
  const migratedRoute = pathname === '/orders' || pathname === '/force-cancel' || pathname === '/monitoring' || pathname.startsWith('/monitoring/');
  return (
    <Routes>
      <Route path="/preview" element={<ProtectedRoute screen="orders"><FrontendV2Gate><V2Shell /></FrontendV2Gate></ProtectedRoute>}>
        <Route index element={<Navigate to="/preview/orders" replace />} />
        <Route path="orders" element={<V2OrdersPage />} />
        <Route path="force-cancel" element={<ProtectedRoute screen="orders"><V2ForceCancelPage /></ProtectedRoute>} />
        <Route path="monitoring" element={<ProtectedRoute screen="monitoring"><V2MonitoringPage /></ProtectedRoute>} />
        <Route path="monitoring/:cardId" element={<ProtectedRoute screen="monitoring"><V2MonitoringCardDetailPage /></ProtectedRoute>} />
      </Route>
      <Route element={frontendV2Default && migratedRoute ? <V2Shell /> : <AppShell />}>
        <Route path="/force-cancel" element={<ProtectedRoute screen="orders">{frontendV2Default ? <V2ForceCancelPage /> : <ForceCancelPage />}</ProtectedRoute>} />
        <Route path="/atdl-analysis" element={<ProtectedRoute screen="atdl-analysis"><AtdlAnalysisPage /></ProtectedRoute>} />
        <Route path="/service-monitoring" element={<ProtectedRoute screen="service-monitoring"><ServiceMonitoringPage /></ProtectedRoute>} />
        <Route path="/service-management" element={<ProtectedRoute screen="service-management"><ServiceManagementPage /></ProtectedRoute>} />
        <Route path="/broker-client-analysis/historical" element={<ProtectedRoute screen="broker-client-analysis"><BrokerClientAnalysisPage key="historical" initialPeriod="historical" /></ProtectedRoute>} />
        <Route path="/broker-client-analysis" element={<ProtectedRoute screen="broker-client-analysis"><BrokerClientAnalysisPage key="today" /></ProtectedRoute>} />
        <Route path="/router/rules" element={<ProtectedRoute screen="router"><RoutingRulesPage key="rules" kind="rules" /></ProtectedRoute>} />
        <Route path="/router/brokers" element={<ProtectedRoute screen="router"><RoutingRulesPage key="brokers" kind="brokers" /></ProtectedRoute>} />
        <Route path="/clients" element={<ProtectedRoute screen="codes"><AccountCodesPage /></ProtectedRoute>} />
        <Route
          path="/"
          element={
            <ProtectedRoute screen="overview">
              <CommandCenterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders"
          element={
            <ProtectedRoute screen="orders">
              {frontendV2Default ? <V2OrdersPage /> : <OrdersPage />}
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders/:orderId/journey"
          element={
            <ProtectedRoute screen="orders">
              <OrderJourneyPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tasks"
          element={
            <ProtectedRoute screen="tasks">
              <TasksPage />
            </ProtectedRoute>
          }
        />
        <Route path="/intelligence" element={<Navigate to="/tasks" replace />} />
        <Route
          path="/investigation"
          element={
            <ProtectedRoute screen="investigation">
              <InvestigationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/codes"
          element={
            <ProtectedRoute screen="codes">
              <AccountCodesPage key="codes" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/analysis"
          element={
            <ProtectedRoute screen="analysis">
              <AnalysisPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/performance"
          element={
            <ProtectedRoute screen="performance">
              <PerformancePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/monitoring"
          element={
            <ProtectedRoute screen="monitoring">
              {frontendV2Default ? <V2MonitoringPage /> : <MonitoringPage />}
            </ProtectedRoute>
          }
        />
        <Route
          path="/monitoring/:cardId"
          element={
            <ProtectedRoute screen="monitoring">
              {frontendV2Default ? <V2MonitoringCardDetailPage /> : <MonitoringCardDetailPage />}
            </ProtectedRoute>
          }
        />
        <Route
          path="/fix-parser"
          element={
            <ProtectedRoute screen="fix-parser">
              <FixParserPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/router"
          element={
            <ProtectedRoute screen="router">
              <RouterPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/b2broker"
          element={
            <ProtectedRoute screen="b2broker">
              <B2BrokerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/local-brokers"
          element={
            <ProtectedRoute screen="local-brokers">
              <LocalBrokersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/securities"
          element={
            <ProtectedRoute screen="securities">
              <SecuritiesPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/access-control"
          element={
            <ProtectedRoute screen="access-control">
              <AccessControlPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
