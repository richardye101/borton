const views = new Set(['home', 'summary', 'shared', 'connections', 'reviews', 'add', 'check']);

export function isUnmodifiedPrimaryClick(event) {
  return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

export function routeFromPath(pathname = '/') {
  const transaction = pathname.match(/^\/home\/transactions\/([^/]+)$/);
  if (transaction) return { view: 'home', transactionId: decodeURIComponent(transaction[1]) };
  const view = pathname.slice(1);
  return { view: views.has(view) ? view : 'home', transactionId: '' };
}

export function pathForRoute(view = 'home', transactionId = '') {
  if (view === 'home' && transactionId) return `/home/transactions/${encodeURIComponent(transactionId)}`;
  return `/${views.has(view) ? view : 'home'}`;
}
