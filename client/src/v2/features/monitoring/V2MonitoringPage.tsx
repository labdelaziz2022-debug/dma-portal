import { MonitoringPage } from "../../../pages/MonitoringPage";
import "./monitoring.css";
import { useLocation } from "react-router-dom";

/** V2 presentation adapter around the shared monitoring and rejection state. */
export function V2MonitoringPage() {
  const prefix = useLocation().pathname.startsWith('/preview/') ? '/preview' : '';
  return <div className="v2-monitoring-route"><MonitoringPage detailBasePath={`${prefix}/monitoring`} ordersBasePath={`${prefix}/orders`} /></div>;
}

export default V2MonitoringPage;
