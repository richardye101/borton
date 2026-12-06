import { pathForRoute, routeFromPath } from './router.js';

export const routeDefinitions = Object.freeze([
  { view: 'home', path: '/home' },
  { view: 'home', path: '/home/transactions/:id' },
  { view: 'ledger', path: '/ledger' },
  { view: 'summary', path: '/summary' },
  { view: 'categories', path: '/categories' },
  { view: 'accounts', path: '/accounts' },
  { view: 'transaction', path: '/transactions/:id' },
  { view: 'reviews', path: '/reviews' },
  { view: 'connections', path: '/connections' },
  { view: 'shared', path: '/shared' },
  { view: 'add', path: '/add' },
  { view: 'check', path: '/check' },
]);

export function createRouteState(browser, onRoute) {
  const route = () => routeFromPath(browser.location.pathname);
  const apply = () => onRoute(route());
  const onPopState = () => { void apply(); };

  return {
    start() {
      browser.addEventListener('popstate', onPopState);
      const current = route();
      onRoute(current);
      return current;
    },
    stop() {
      browser.removeEventListener('popstate', onPopState);
    },
    navigate(view, { transactionId = '', accountId = '', filters = null, replace = false } = {}) {
      const query = filters ? new URLSearchParams(Object.entries(filters).filter(([, value]) => value != null && value !== '')).toString() : '';
      browser.history[replace ? 'replaceState' : 'pushState']({}, '', `${pathForRoute(view, transactionId, accountId)}${query ? `?${query}` : ''}`);
      return apply();
    },
  };
}
