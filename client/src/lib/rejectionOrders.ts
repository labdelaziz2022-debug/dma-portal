export function rejectionValue(row: Record<string, unknown>, names: readonly string[]): string {
  for (const name of names) {
    const entry = Object.entries(row).find(([key]) => key.toLowerCase().replace(/[^a-z0-9]/g, '') === name);
    if (entry && entry[1] !== null && entry[1] !== undefined && String(entry[1]).trim()) return String(entry[1]).trim();
  }
  return '';
}
export const rejectionBroker = (row: Record<string, unknown>) => rejectionValue(row, ['b2bbroker', 'b2broker', 'b2bbrokercode', 'b2brokercode', 'brokercode', 'clientcode', 'clientbroker', 'broker']);
export const rejectionSecurity = (row: Record<string, unknown>) => rejectionValue(row, ['bloombergcode', 'bloomberg', 'securitycode', 'security', 'symbol', 'stock', 'securityid']);
export const rejectionSide = (row: Record<string, unknown>) => rejectionValue(row, ['orderside', 'side', 'buysell', 'ordersideid']);

/** Require all three dimensions; never silently open a broader set of orders. */
export function rejectionOrdersPath(row: Record<string, unknown>, sides: readonly { orderSideId: number; name: string }[]): string | null {
  const broker = rejectionBroker(row);
  const brokerId = rejectionValue(row, ['b2bbrokerid']);
  const securityId = rejectionValue(row, ['securityid']);
  const security = rejectionSecurity(row);
  const sideId = rejectionValue(row, ['ordersideid']);
  const side = rejectionSide(row).toLowerCase();
  const normalizedSide = side === 'b' ? 'buy' : side === 's' ? 'sell' : side;
  const resolvedSide = sideId || sides.find((candidate) => candidate.name.toLowerCase() === normalizedSide)?.orderSideId;
  if ((!broker && !brokerId) || (!security && !securityId) || !resolvedSide) return null;
  const params = new URLSearchParams({ source: 'today', orderSideId: String(resolvedSide), orderSideMode: 'in' });
  if (brokerId) params.set('b2bBrokerId', brokerId);
  else { params.set('b2bBrokerSearch', broker); params.set('b2bBrokerSearchMode', 'in'); }
  if (securityId) params.set('securityId', securityId);
  else { params.set('securitySearch', security); params.set('securitySearchMode', 'in'); }
  return `/orders?${params}`;
}
