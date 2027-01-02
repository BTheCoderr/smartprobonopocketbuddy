/** Plus subscription rules. No React Native imports, so the tests run this file directly. */

export const ENTITLEMENT = 'pocketbuddy_plus';

/** Both identifiers must match, so a mistake in the store dashboard can't sell the wrong plan. */
const PLANS = [
  { id: '$rc_annual', product: 'pocketbuddy_plus_annual', title: 'Annual', per: 'year' },
  { id: '$rc_monthly', product: 'pocketbuddy_plus_monthly', title: 'Monthly', per: 'month' },
  { id: '$rc_weekly', product: 'pocketbuddy_plus_weekly', title: 'Weekly', per: 'week' },
] as const;
export type PlanId = (typeof PLANS)[number]['id'];
export type Plan = { id: PlanId; title: string; per: string; price: string };

export type StorePackage = { identifier: string; product: { identifier: string; priceString: string } };
export type StoreCustomer = { entitlements: { active: Record<string, {
  productIdentifier: string; willRenew: boolean; expirationDate: string | null; billingIssueDetectedAt: string | null;
}> } };

/** Everything the app needs from a store. The real one wraps RevenueCat; tests and the preview supply their own. */
export type StorePort = {
  start(onCustomer: (customer: StoreCustomer) => void): void;
  /** May answer from the copy saved on the iPhone when offline. */
  customer(): Promise<StoreCustomer>;
  packages(): Promise<StorePackage[]>;
  purchase(item: StorePackage): Promise<StoreCustomer>;
  restore(): Promise<StoreCustomer>;
  manage(): Promise<void>;
};

export type Mode = 'off' | 'preview' | 'on';
/** Selling needs the switch, a public App Store key and an agreed list of benefits. Anything else stays off. */
export function plusMode(requested: string | undefined, key: string | undefined, benefits: readonly string[]): Mode {
  if (requested === 'preview') return 'preview';
  return requested === 'on' && !!key?.startsWith('appl_') && benefits.length > 0 ? 'on' : 'off';
}

export type Access =
  | { state: 'unknown' | 'none' }
  | { state: 'active'; plan: string; until: string | null; renews: boolean; paymentProblem: boolean };

/** The store service decides what is active, including expiry and its offline grace period. */
export function readAccess(customer: StoreCustomer): Access {
  const owned = customer.entitlements.active[ENTITLEMENT];
  if (!owned) return { state: 'none' };
  return {
    state: 'active',
    plan: PLANS.find(plan => plan.product === owned.productIdentifier)?.title ?? 'Plus',
    until: owned.expirationDate,
    renews: owned.willRenew,
    paymentProblem: owned.billingIssueDetectedAt !== null,
  };
}

function matchPlans(packages: StorePackage[]) {
  return PLANS.flatMap(({ product, ...plan }) => {
    const item = packages.find(p => p.identifier === plan.id && p.product.identifier === product);
    return item ? [{ plan: { ...plan, price: item.product.priceString }, item }] : [];
  });
}

export type Outcome = 'done' | 'cancelled' | 'pending' | 'owned' | 'nothing' | 'busy' | 'elsewhere' | 'blocked' | 'offline' | 'failed';

/** Codes from PURCHASES_ERROR_CODE in react-native-purchases. */
export function problem(error: unknown): Outcome {
  switch (String((error as { code?: unknown } | null)?.code ?? '')) {
    case '1': return 'cancelled';
    case '20': return 'pending';
    case '15': return 'busy';
    case '6': return 'owned';
    case '7': case '13': return 'elsewhere';
    case '3': return 'blocked';
    case '10': case '35': return 'offline';
    default: return 'failed';
  }
}

/** What to tell the person. Null means nothing needs saying. */
export function explain(outcome: Outcome, action: 'purchase' | 'restore'): { title: string; message: string } | null {
  switch (outcome) {
    case 'cancelled': case 'busy': return null;
    case 'done': return action === 'restore' ? { title: 'Purchase restored', message: 'Plus is active on this iPhone.' } : null;
    case 'nothing': return action === 'restore'
      ? { title: 'Nothing to restore', message: 'No active Plus subscription was found for the Apple Account on this iPhone.' }
      : { title: 'Plus is not active yet', message: 'Apple has not confirmed the purchase yet. Wait a few minutes, then tap Restore purchases.' };
    case 'pending': return { title: 'Waiting for approval', message: 'Plus turns on once the purchase is approved. You don’t need to buy it again.' };
    case 'owned': return { title: 'You already have Plus', message: 'You were not charged again. If Plus looks inactive, tap Restore purchases.' };
    case 'elsewhere': return { title: 'Used by another account', message: 'This subscription belongs to a different Apple Account.' };
    case 'blocked': return { title: 'Purchases are turned off', message: 'This iPhone does not allow purchases. Check Screen Time in Settings.' };
    case 'offline': return { title: 'No connection', message: 'The App Store could not be reached. Try again when you are online.' };
    default: return action === 'restore'
      ? { title: 'Restore did not finish', message: 'Please try again.' }
      : { title: 'Purchase did not finish', message: 'Before trying again, tap Restore purchases to check whether it went through.' };
  }
}

export function describeAccess(access: Access, date: (iso: string) => string): string {
  if (access.state !== 'active') return '';
  if (access.paymentProblem) return 'Apple could not take the last payment. Update your payment method to keep Plus.';
  if (!access.until) return '';
  return `${access.renews ? 'Renews' : 'Ends'} ${date(access.until)}`;
}

export type PlusState = {
  access: Access;
  plans: Plan[];
  /** `missing` means the store answered without a plan this app knows. */
  loading: 'idle' | 'loading' | 'ready' | 'missing' | 'failed';
  busy: PlanId | 'restore' | null;
};

/** Plus features are locked only when the store has said there is no subscription. Not knowing never locks anything. */
export const isLocked = (state: PlusState | null) => state?.access.state === 'none';

export const FREE_SESSIONS = 10;
export const PLUS_SESSIONS = 50;
/** `state` is null while Plus is off. */
export const sessionLimit = (state: PlusState | null) => (!state || isLocked(state) ? FREE_SESSIONS : PLUS_SESSIONS);
/** Adds the newest session. When Plus ends, extra sessions are not wiped at once: each new one replaces the oldest. */
export const addSession = <T>(newest: T, saved: T[], limit: number): T[] => [newest, ...saved].slice(0, Math.max(limit, saved.length));

export function createPlus(port: StorePort) {
  let state: PlusState = { access: { state: 'unknown' }, plans: [], loading: 'idle', busy: null };
  let items = new Map<PlanId, StorePackage>();
  let started = false;
  const listeners = new Set<() => void>();
  const set = (next: Partial<PlusState>) => { state = { ...state, ...next }; listeners.forEach(listener => listener()); };
  const accept = (customer: StoreCustomer) => { const access = readAccess(customer); set({ access }); return access.state === 'active'; };
  const refresh = async () => { try { accept(await port.customer()); } catch { /* Keep the last answer. */ } };

  /** One purchase or restore at a time, because StoreKit 2 does not stop a second purchase. */
  const exclusively = async (busy: PlanId | 'restore', work: () => Promise<Outcome>): Promise<Outcome> => {
    if (state.busy) return 'busy';
    set({ busy });
    try { return await work(); } catch (error) { return problem(error); } finally { set({ busy: null }); }
  };

  return {
    get: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    /** Never throws: billing must not be able to stop the app from opening. */
    start() {
      if (started) return;
      started = true;
      try { port.start(accept); } catch { set({ loading: 'failed' }); return; }
      void refresh();
    },
    refresh,
    async load() {
      if (state.loading === 'loading') return;
      set({ loading: 'loading' });
      try {
        const found = matchPlans(await port.packages());
        items = new Map(found.map(({ plan, item }) => [plan.id, item]));
        set({ plans: found.map(({ plan }) => plan), loading: found.length > 0 ? 'ready' : 'missing' });
      } catch { items.clear(); set({ plans: [], loading: 'failed' }); }
    },
    purchase: (id: PlanId) => exclusively(id, async () => {
      const item = items.get(id);
      if (!item) return 'failed';
      // The screen may be out of date, for example after buying on another device.
      if (accept(await port.customer())) return 'owned';
      return accept(await port.purchase(item)) ? 'done' : 'nothing';
    }),
    restore: () => exclusively('restore', async () => (accept(await port.restore()) ? 'done' : 'nothing')),
    manage: () => port.manage(),
  };
}
export type Plus = ReturnType<typeof createPlus>;
