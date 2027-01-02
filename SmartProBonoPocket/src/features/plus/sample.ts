import { ENTITLEMENT, type StoreCustomer, type StorePackage, type StorePort } from './plus';

/** Stands in for the App Store in preview builds. Nothing is charged. */
export function sampleStore(): StorePort {
  const none: StoreCustomer = { entitlements: { active: {} } };
  let customer = none;
  const item = (identifier: string, product: string, priceString: string): StorePackage => ({ identifier, product: { identifier: product, priceString } });
  const until = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
  return {
    start() {},
    customer: async () => customer,
    packages: async () => [
      item('$rc_annual', 'pocketbuddy_plus_annual', '$0.00'),
      item('$rc_monthly', 'pocketbuddy_plus_monthly', '$0.00'),
      item('$rc_weekly', 'pocketbuddy_plus_weekly', '$0.00'),
    ],
    purchase: async ({ product }) => (customer = { entitlements: { active: { [ENTITLEMENT]: {
      productIdentifier: product.identifier, willRenew: true, expirationDate: until(30), billingIssueDetectedAt: null,
    } } } }),
    restore: async () => customer,
    manage: async () => { customer = none; },
  };
}
