import { Linking } from 'react-native';
import Purchases, { LOG_LEVEL } from 'react-native-purchases';
import type { PurchasesPackage } from 'react-native-purchases';
import type { StorePackage, StorePort } from './plus';

/** RevenueCat, with an anonymous ID and no customer attributes. Never pass it names, contacts, records or locations. */
export function revenueCat(apiKey: string): StorePort {
  return {
    start(onCustomer) {
      void Purchases.setLogLevel(LOG_LEVEL.ERROR).catch(() => undefined);
      Purchases.configure({
        apiKey,
        diagnosticsEnabled: false,
        automaticDeviceIdentifierCollectionEnabled: false,
        // Apple's billing notices must never cover an active safety session.
        shouldShowInAppMessagesAutomatically: false,
      });
      Purchases.addCustomerInfoUpdateListener(onCustomer);
    },
    customer: () => Purchases.getCustomerInfo(),
    packages: async () => (await Purchases.getOfferings()).current?.availablePackages ?? [],
    purchase: async (item: StorePackage) => (await Purchases.purchasePackage(item as PurchasesPackage)).customerInfo,
    restore: () => Purchases.restorePurchases(),
    manage: async () => {
      try { await Purchases.showManageSubscriptions(); } catch { await Linking.openURL('https://apps.apple.com/account/subscriptions'); }
    },
  };
}
