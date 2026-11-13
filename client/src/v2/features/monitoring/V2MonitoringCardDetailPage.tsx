import { MonitoringCardDetailPage } from "../../../pages/MonitoringCardDetailPage";
import "./monitoring.css";
import { useLocation } from "react-router-dom";

export function V2MonitoringCardDetailPage() {
  const prefix = useLocation().pathname.startsWith('/preview/') ? '/preview' : '';
  return <div className="v2-monitor-detail-route"><MonitoringCardDetailPage inboxPath={`${prefix}/monitoring`} ordersBasePath={`${prefix}/orders`} /></div>;
}

export default V2MonitoringCardDetailPage;
