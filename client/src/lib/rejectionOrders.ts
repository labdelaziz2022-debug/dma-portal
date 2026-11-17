export function rejectionValue(row: Record<string, unknown>, names: readonly string[]): string {
  for (const name of names) {
    const entry = Object.entries(row).find(([key]) => key.toLowerCase().replace(/[^a-z0-9]/g, '') === name);
    if (entry && entry[1] !== null && entry[1] !== undefined && String(entry[1]).trim()) return String(entry[1]).trim();
  }
  return '';
}
export const rejectionBroker = (row: Record<string, unknown>) => rejectionValue(row, ['b2bbrokercode', 'b2brokercode', 'b2bcode', 'b2b', 'brokercode', 'b2bbroker', 'b2broker', 'b2bbrokername', 'b2brokername', 'b2bname', 'clientbroker', 'broker', 'clientcode']);
export const rejectionSecurity = (row: Record<string, unknown>) => rejectionValue(row, ['bbgcode', 'bbg', 'bloombergsymbol', 'bloombergcode', 'bloomberg', 'securitycodevalue', 'securitycode', 'security', 'symbol', 'stock', 'securityid', 'isincode', 'isin']);
export const rejectionSide = (row: Record<string, unknown>) => rejectionValue(row, ['bs', 'buyorsell', 'buysellflag', 'direction', 'tag54', 'orderside', 'side', 'buysell', 'ordersideid']);
export function rejectionFixSide(message:string|null|undefined):string {
  if(!message)return '';
  const field=message.replaceAll('\u0001','|').split('|').map(value=>value.trim()).find(value=>value.startsWith('54='));
  return field?.slice(3).trim()??'';
}

/** Require all three dimensions; never silently open a broader set of orders. */
export function rejectionOrdersPath(row: Record<string, unknown>, sides: readonly { orderSideId: number; name: string }[], ordersBasePath = '/orders'): string | null {
  const validId=(value:string)=>/^[1-9]\d*$/.test(value)&&Number(value)<=2147483647?value:'';
  const broker = rejectionBroker(row);
  const brokerId = validId(rejectionValue(row, ['b2bbrokerid']));
  const securityId = validId(rejectionValue(row, ['securityid']));
  const security = rejectionSecurity(row);
  const sideId = validId(rejectionValue(row, ['ordersideid']));
  const side = rejectionSide(row).toLowerCase();
  const normalizedSide = ['b', '1', 'buy', 'purchase'].includes(side) ? 'buy' : ['s', '2', 'sell', 'sale'].includes(side) ? 'sell' : side;
  const resolvedSide = sideId || sides.find((candidate) => candidate.name.trim().toLowerCase() === normalizedSide)?.orderSideId || (normalizedSide === 'buy' ? 1 : normalizedSide === 'sell' ? 2 : undefined);
  if ((!broker && !brokerId) || (!security && !securityId) || !resolvedSide) return null;
  const params = new URLSearchParams({ source: 'today', orderSideId: String(resolvedSide), orderSideMode: 'in' });
  if (brokerId) params.set('b2bBrokerId', brokerId);
  else { params.set('b2bBrokerSearch', broker); params.set('b2bBrokerSearchMode', 'in'); }
  if (securityId) params.set('securityId', securityId);
  else { params.set('securitySearch', security); params.set('securitySearchMode', 'in'); }
  return `${ordersBasePath}?${params}`;
}

export function rejectionBrokerColumn(columns: readonly {key:string}[]):number {
  const index=columns.findIndex(column=>/^(b2b|b2bcode|b2bbroker|b2broker|b2bbrokercode|b2brokercode|b2bbrokername|b2brokername|b2bname|brokercode|broker)$/.test(column.key.toLowerCase().replace(/[^a-z0-9]/g,'')));
  return index>=0?index:Math.max(0,columns.findIndex(column=>column.key!=='__age'));
}
