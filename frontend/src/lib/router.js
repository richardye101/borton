export const routeViews = new Set(['home', 'ledger', 'summary', 'categories', 'shared', 'accounts', 'connections', 'receipts', 'reviews', 'add', 'check', 'transaction']);

export function isUnmodifiedPrimaryClick(event) {
  return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

export function routeFromPath(pathname = '/') {
  const accountDetail = pathname.match(/^\/accounts\/([^/]+)$/);
  if (accountDetail) return { view: 'accounts', transactionId: '', accountId: decodeURIComponent(accountDetail[1]) };
  const transactionDetail = pathname.match(/^\/transactions\/([^/]+)$/);
  if (transactionDetail) return { view: 'transaction', transactionId: decodeURIComponent(transactionDetail[1]) };
  const transaction = pathname.match(/^\/home\/transactions\/([^/]+)$/);
  if (transaction) return { view: 'ledger', transactionId: decodeURIComponent(transaction[1]) };
  const view = pathname.slice(1);
  return { view: routeViews.has(view) ? view : 'home', transactionId: '' };
}

export function pathForRoute(view = 'home', transactionId = '', accountId = '') {
  if (view === 'accounts' && accountId) return `/accounts/${encodeURIComponent(accountId)}`;
  if (view === 'transaction' && transactionId) return `/transactions/${encodeURIComponent(transactionId)}`;
  if (view === 'home' && transactionId) return `/home/transactions/${encodeURIComponent(transactionId)}`;
  return `/${routeViews.has(view) ? view : 'home'}`;
}
