// GIMIS rules (pure functions) and the ONLY queries this app may send. Read-only: no mutations.
(function (root) {
  const ENDPOINT = 'https://gimis.gpsa.go.tz/api/graphql';
  const QUERIES = {
    check: `query checkPasswordExpiryRemainingDay { checkPasswordExpiryRemainingDay }`,
    stores: `query shopStores($pageableParam: PageableParamInput) { shopStores(pageableParam: $pageableParam) { content { uuid name } totalElements last } }`,
    allBins: `query allBinCardsPageable($pageableParam: PageableParamInput) { allBinCardsPageable(pageableParam: $pageableParam) {
      content { uuid currentStock shopStoreUuid item { id itemName itemCode unitOfMeasure } shopStore { name } } totalElements last } }`,
    depotSales: `query binCardItemTransactionsByShopUuidAndItemId($pageableParam: PageableParamInput, $startDate: String, $endDate: String, $shopStoreUuid: String, $itemId: Long) {
      binCardItemTransactionsByShopUuidAndItemId(pageableParam: $pageableParam, startDate: $startDate, endDate: $endDate, shopStoreUuid: $shopStoreUuid, itemId: $itemId) {
      content { uuid quantity transactionStatus issueNoteItem { id } } totalElements last } }`,
    myDetails: `query myDetails { myDetails { data { id fullName institution { name } } } }`,
    bins: `query myShopStoreBinCardsPageable($pageableParam: PageableParamInput) { myShopStoreBinCardsPageable(pageableParam: $pageableParam) {
      content { uuid currentStock shopStoreUuid item { id itemName itemCode unitOfMeasure } itemGroup { groupName } shopStore { name } } totalElements last } }`,
    sales: `query binCardItemTransactionsMyShopByItemId($pageableParam: PageableParamInput, $startDate: String, $endDate: String, $itemId: Long) {
      binCardItemTransactionsMyShopByItemId(pageableParam: $pageableParam, startDate: $startDate, endDate: $endDate, itemId: $itemId) {
      content { uuid quantity transactionStatus issueNoteItem { id } } totalElements last } }`,
  };
  const isFuel = (name) => /diesel|dizeli|petrol|petroli|\bago\b|\bpms\b|\bmsp\b|gas ?oil|gasoline|kerosene/i.test(name || '');
  const num = (v) => (v === '' || v == null || !Number.isFinite(+v) ? null : +v);
  const round = (n) => Math.round(n * 1000) / 1000;
  // Litres through the meters; null until every pump is complete or when a reading goes backwards.
  function meterSales(pumps) {
    let total = 0;
    for (const p of pumps) {
      const a = num(p.open), b = num(p.close), t = num(p.test) || 0;
      if (a == null || b == null || b - a - t < 0) return null;
      total += b - a - t;
    }
    return pumps.length ? round(total) : null;
  }
  // Sales per transaction status. A status counts by default when most of its rows are issue notes.
  function groupSales(rows) {
    const g = new Map();
    for (const r of rows) {
      const k = r.transactionStatus || 'NO STATUS', x = g.get(k) || { status: k, n: 0, notes: 0, qty: 0 };
      x.n++; if (r.issueNoteItem) x.notes++; x.qty = round(x.qty + Math.abs(+r.quantity || 0)); g.set(k, x);
    }
    return [...g.values()].map((x) => ({ ...x, on: x.notes > x.n / 2 }));
  }
  const counted = (groups) => round(groups.filter((x) => x.on).reduce((s, x) => s + x.qty, 0));
  // Manual figure minus GIMIS figure.
  function compare(manual, gimis) {
    const m = num(manual);
    if (m == null || gimis == null) return null;
    const diff = round(m - gimis);
    return { diff, state: diff === 0 ? 'ok' : diff > 0 ? 'over' : 'under' };
  }
  const rules = { ENDPOINT, QUERIES, isFuel, num, meterSales, groupSales, counted, compare };
  if (typeof module === 'object') module.exports = rules; else root.GimisRules = rules;
})(this);
