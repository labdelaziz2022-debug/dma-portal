import { Link } from 'react-router-dom';
import { rejectionOrdersPath } from '../lib/rejectionOrders';

export function RejectionOrdersButton({ row, sides = [] }: {
  row: Record<string, unknown>;
  sides?: readonly { orderSideId: number; name: string }[];
}) {
  const path = rejectionOrdersPath(row, sides);
  const label = 'Open Orders filtered by this rejection’s broker, security, direction and Tag 1 when available';
  return path
    ? <Link className="monitor-orders-link" to={path} title={label} aria-label={label}
        onClick={event => event.stopPropagation()}>Orders ↗</Link>
    : <button type="button" className="monitor-orders-link" disabled
        title="Broker, security and direction must be returned by the card query.">Orders ↗</button>;
}
