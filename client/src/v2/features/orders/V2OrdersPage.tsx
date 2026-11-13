import { OrdersPage } from "../../../pages/OrdersPage";
import "./orders.css";
import { useLocation } from "react-router-dom";

/**
 * V2 presentation adapter for the proven Orders workflow.
 *
 * Keeping OrdersPage as the behavior owner preserves its API, entitlement,
 * filter, export, selection, Force Cancel, execution and FIX-message
 * contracts while the replacement shell and design system are introduced
 * route by route.
 */
export function V2OrdersPage() {
  const preview = useLocation().pathname.startsWith('/preview/');
  return (
    <div className="v2-orders-route" data-ui="v2">
      <OrdersPage initialFiltersOpen={false} forceCancelBasePath={preview ? '/preview/force-cancel' : '/force-cancel'} />
    </div>
  );
}

export default V2OrdersPage;
