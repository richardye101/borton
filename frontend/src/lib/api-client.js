export function createApiClient(request, csrf) {
  const options = () => ({ csrf: csrf() });

  return {
    bootstrap: () => request('/api/bootstrap', options()),
    homeReviews: (offset, limit) => request(`/api/reviews?status=open&offset=${offset}&limit=${limit}&paged=true`, options()),
    transaction: (transactionId) => request(`/api/transactions?transactionId=${encodeURIComponent(transactionId)}`, options()),
    shared: () => request('/api/shared', options()),
    accounts: () => request('/api/accounts', options()),
    account: async (accountId) => {
      const [accounts, transactions] = await Promise.all([
        request('/api/accounts', options()),
        request(`/api/transactions?accountId=${encodeURIComponent(accountId)}&limit=50`, options()),
      ]);
      return { accounts, transactions };
    },
    categoryPlan: (month) => request(`/api/category-plan?month=${encodeURIComponent(month)}`, options()),
    connections: () => request('/api/plaid/connections', options()),
    reviews: (status, query = null) => request(`/api/reviews?status=${encodeURIComponent(status)}${query === null ? '' : `&query=${encodeURIComponent(query)}`}`, options()),
    receipts: () => request('/api/receipts', options()),
    retryReceipt: (id) => request(`/api/receipts/${encodeURIComponent(id)}/retry`, { ...options(), method: 'POST', body: {} }),
    summary: (period, force = false) => request(`/api/summary?period=${period}${force ? '&force=true' : ''}`, options()),
  };
}
