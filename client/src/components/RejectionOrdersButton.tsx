import { Link } from 'react-router-dom';
import { rejectionOrdersPath } from '../lib/rejectionOrders';

export function RejectionOrdersButton({ row, sides = [], ordersBasePath = '/orders' }: {
  row: Record<string, unknown>;
  sides?: readonly { orderSideId: number; name: string }[];
  ordersBasePath?: string;
}) {
  const path = rejectionOrdersPath(row, sides, ordersBasePath);
  const label = 'Open DMA Orders filtered by this row’s B2B broker, security and Buy/Sell direction';
  return path
    ? <Link className="monitor-orders-link" to={path} title={label} aria-label={label}
        onClick={event => event.stopPropagation()}>Orders ↗</Link>
    : <button type="button" className="monitor-orders-link" disabled
        title="Broker, security and direction must be returned by the card query.">Orders ↗</button>;
}
