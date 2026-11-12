import { MonitoringCardDetailPage } from "../../../pages/MonitoringCardDetailPage";
import "./monitoring.css";

export function V2MonitoringCardDetailPage() {
  return <div className="v2-monitor-detail-route"><MonitoringCardDetailPage inboxPath="/preview/monitoring" ordersBasePath="/preview/orders" /></div>;
}

export default V2MonitoringCardDetailPage;
