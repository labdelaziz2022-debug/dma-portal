/**
 * Seeded demo users + entitlement profiles (SPEC.md "Mock users to seed").
 * No real login/IdP here — `/api/auth/dev-login` issues a mock signed
 * token for one of these, and `entitlements.ts` resolves data scope from
 * the returned profile.
 */

export type Role = 'admin' | 'et_member' | 'brokerage_support';
export type Desk = 'egypt' | 'saudi' | 'gcc';

export interface EntitlementProfile {
  canRevealNin: boolean;
  desks: Desk[];
  /** 'full' = full universe / full DVP account universe; scoped later per side (buy/sell) by entitlements.ts. */
  scope: 'full';
}

export interface User {
  access?:{screens:string[];allMarkets:boolean;markets:number[];cancelMarkets:number[]};
  isSuperAdmin?: boolean;
  managedIdentity?: boolean;
  approvedReminderTarget?: string;
  userId: string;
  email: string;
  displayName: string;
  role: Role;
  entitlements: EntitlementProfile;
}

export const users: User[] = [
  {
    userId: 'u-admin',
    email: 'admin@dma.local',
    displayName: 'DMA Admin',
    role: 'admin',
    entitlements: { canRevealNin: true, desks: ['egypt', 'saudi', 'gcc'], scope: 'full' }
  },
  {
    userId: 'u-et-member',
    email: 'et.member@dma.local',
    displayName: 'ET Member',
    role: 'et_member',
    entitlements: { canRevealNin: false, desks: ['egypt', 'gcc'], scope: 'full' }
  },
  {
    userId: 'u-brokerage-support',
    email: 'brokerage.support@dma.local',
    displayName: 'Brokerage Support',
    role: 'brokerage_support',
    entitlements: { canRevealNin: true, desks: ['egypt', 'saudi', 'gcc'], scope: 'full' }
  },
  {
    userId: 'u-saudi-desk',
    email: 'saudi.desk@dma.local',
    displayName: 'Saudi Desk Support',
    role: 'brokerage_support',
    entitlements: { canRevealNin: true, desks: ['saudi'], scope: 'full' }
  }
];

export function findUserById(userId: string): User | undefined {
  return users.find((u) => u.userId === userId);
}

export function findUserByEmail(email: string): User | undefined {
  return users.find((u) => u.email.toLowerCase() === email.toLowerCase());
}
