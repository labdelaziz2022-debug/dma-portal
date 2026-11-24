import { OrdersPage } from "../../../pages/OrdersPage";
import "./orders.css";

/**
 * V2 presentation adapter for the proven Orders workflow.
 *
 * Keeping OrdersPage as the behavior owner preserves its API, entitlement,
 * filter, export, selection, Force Cancel, execution and FIX-message
 * contracts within the V2 layout.
 */
export function V2OrdersPage() {
  return (
    <div className="v2-orders-route" data-ui="v2">
      <OrdersPage />
    </div>
  );
}

export default V2OrdersPage;
