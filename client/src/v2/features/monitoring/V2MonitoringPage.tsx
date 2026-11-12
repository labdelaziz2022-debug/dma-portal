import { MonitoringPage } from "../../../pages/MonitoringPage";
import "./monitoring.css";

/** V2 presentation adapter around the shared monitoring and rejection state. */
export function V2MonitoringPage() {
  return <div className="v2-monitoring-route"><MonitoringPage detailBasePath="/preview/monitoring" ordersBasePath="/preview/orders" /></div>;
}

export default V2MonitoringPage;
