import {installAutoCopy} from "./lib/autoCopy";
import {installPopupDismissal} from "./lib/popupDismissal";
import {BrokerIdentityProvider} from './context/BrokerIdentityContext';
import { ServiceMonitoringProvider } from './context/ServiceMonitoringContext';
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import "./index.css";
import "./PortalReadability.css";
import "./WorkspaceModern.css";
import "./ETWorkspace.css";
import App from "./App";
import { loadAppConfig } from "./appConfig";
import "./PortalPremium.css";
import "./IncidentPremium.css";
import "./DarkTheme.css";
import { readPortalTheme, setPortalTheme } from "./lib/displayTheme";
import { ApiError } from "./api/client";
import { AuthProvider } from "./context/AuthContext";
import { AlertsProvider } from "./context/AlertsContext";
import { MonitoringAlertsProvider } from "./context/MonitoringAlertsContext";
import { WorkspaceProvider } from "./context/WorkspaceContext";
import { ExperienceProvider } from "./context/ExperienceContext";
import { AccountCodeAlertsProvider } from "./context/AccountCodeAlertsContext";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500 && ![408,429].includes(error.status)) && count < 1,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
      gcTime: 30 * 60_000,
      refetchOnReconnect: true,
      structuralSharing: true,
      placeholderData: (previousData:unknown) => previousData,
    },
    mutations:{retry:false},
  },
});

setPortalTheme(readPortalTheme());
document.documentElement.dataset.density="compact";
installPopupDismissal();
installAutoCopy();

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Root element not found");

void loadAppConfig().then(() => {
  createRoot(rootEl).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider><BrokerIdentityProvider>
            <AlertsProvider>
              <WorkspaceProvider><ExperienceProvider>
                <MonitoringAlertsProvider>
                  <AccountCodeAlertsProvider>
                    <ServiceMonitoringProvider><App /></ServiceMonitoringProvider>
                  </AccountCodeAlertsProvider>
                </MonitoringAlertsProvider>
              </ExperienceProvider></WorkspaceProvider>
            </AlertsProvider>
          </BrokerIdentityProvider></AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  );
});
