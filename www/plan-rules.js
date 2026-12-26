// Step 5: rules for secret audit plans, shared by the app (browser) and the server (Node).
(function (root) {
  const FUELS = ['Diesel', 'Petrol'];
  const AUDITOR_ROLES = ['inspector', 'external', 'lead'];
  const text = (v, max = 80) => String(v ?? '').trim().slice(0, max);
  const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
  const today = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10); // East Africa Time

  const clean = (p = {}) => ({
    id: text(p.id, 64), station: text(p.station),
    fuels: FUELS.filter((f) => (p.fuels || []).includes(f)),
    team: [...new Set((Array.isArray(p.team) ? p.team : []).map((u) => text(u, 40).toLowerCase()).filter(Boolean))].slice(0, 10),
    periodFrom: text(p.periodFrom, 10), periodTo: text(p.periodTo, 10),
    visitFrom: text(p.visitFrom, 10), visitTo: text(p.visitTo, 10), revealFrom: text(p.revealFrom, 10),
    priority: ['Normal', 'High', 'Urgent'].includes(p.priority) ? p.priority : 'Normal',
    notes: text(p.notes, 1000),
    cancelled: p.cancelled === true, cancelReason: text(p.cancelReason, 200),
  });

  const overlaps = (a, b) => a.visitFrom <= b.visitTo && b.visitFrom <= a.visitTo;

  // Returns the first problem found, or '' when the plan is valid.
  function validate(p, others = []) {
    if (!/^[\w-]{8,64}$/.test(p.id)) return 'Invalid plan.';
    if (!p.station) return 'Choose a station.';
    if (!p.fuels.length) return 'Choose at least one fuel.';
    if (!p.team.length) return 'Choose at least one auditor.';
    if (![p.periodFrom, p.periodTo, p.visitFrom, p.visitTo, p.revealFrom].every(isDate)) return 'Fill in all the dates.';
    if (p.periodTo < p.periodFrom) return 'The audited period ends before it starts.';
    if (p.visitTo < p.visitFrom) return 'The visit ends before it starts.';
    if (p.revealFrom > p.visitFrom) return 'The team must see the plan on or before the first visit day.';
    if (p.cancelled) return p.cancelReason ? '' : 'Give the reason for cancelling.';
    const clash = others.find((o) => o.id !== p.id && !o.cancelled && o.station === p.station && overlaps(o, p));
    return clash ? 'This station already has a visit planned on those days.' : '';
  }

  // May this user see and work on the plan? (The team leader sees every plan and does not need this.)
  const isMember = (p, user) => !!p && !p.cancelled && AUDITOR_ROLES.includes(user.role)
    && p.team.includes(user.u) && p.revealFrom <= today();

  const rules = { FUELS, AUDITOR_ROLES, today, clean, validate, overlaps, isMember };
  if (typeof module === 'object') module.exports = rules;
  else root.PlanRules = rules;
})(this);
