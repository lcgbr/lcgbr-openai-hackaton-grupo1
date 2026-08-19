export type IsoDateTime = string;
export type MoneyCents = number;

export type Channel = "TELEGRAM" | "WEB" | "IMPORT" | "SYSTEM";
export type OrderStatus =
  | "DRAFT"
  | "CONFIRMED"
  | "PREPARING"
  | "DELIVERED"
  | "CANCELLED";

export type EventType =
  | "MESSAGE_INBOUND"
  | "MESSAGE_OUTBOUND"
  | "PROFILE_IMPORTED"
  | "ORDER_PLACED"
  | "ORDER_CONFIRMED"
  | "ORDER_DELIVERED"
  | "RECOMMENDATION_PRESENTED"
  | "RECOMMENDATION_ACCEPTED"
  | "RECOMMENDATION_DECLINED";

export type MenuCategory = "PIZZA" | "BEBIDA" | "ACOMPANHAMENTO" | "SOBREMESA";
export type RecommendationAction =
  | "REPEAT_ORDER"
  | "RECOMMEND_ITEM"
  | "REENGAGE"
  | "NO_ACTION";

export interface Customer {
  id: string;
  displayName: string;
  synthetic: boolean;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface ChannelIdentity {
  id: string;
  customerId: string;
  channel: Channel;
  externalUserId: string;
  externalChatId: string;
  username?: string;
  linkedAt: IsoDateTime;
}

export interface ProfileFact {
  id: string;
  customerId: string;
  type: "NAME" | "ADDRESS" | "BIRTH_DATE" | "PAYMENT_PREFERENCE" | "FOOD_PREFERENCE";
  value: unknown;
  valueText?: string;
  sourceEventId?: string;
  confidence: number;
  explicit: boolean;
  status: "ACTIVE" | "SUPERSEDED" | "DISPUTED";
  recordedAt: IsoDateTime;
}

export interface CustomerEvent {
  id: string;
  customerId: string;
  type: EventType;
  source: Channel;
  externalId?: string;
  payload: Record<string, unknown>;
  occurredAt: IsoDateTime;
  createdAt: IsoDateTime;
}

export interface MenuItem {
  id: string;
  sku: string;
  name: string;
  category: MenuCategory;
  description: string;
  tags: string[];
  priceCents: MoneyCents;
  active: boolean;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface OrderItem {
  id: string;
  orderId: string;
  menuItemId: string;
  nameSnapshot: string;
  quantity: number;
  unitPriceCents: MoneyCents;
  customizations: Record<string, unknown>;
}

export interface CustomerOrder {
  id: string;
  customerId: string;
  status: OrderStatus;
  channel: Channel;
  externalReference?: string;
  subtotalCents: MoneyCents;
  totalCents: MoneyCents;
  addressLabel?: string;
  notes?: string;
  placedAt: IsoDateTime;
  createdAt: IsoDateTime;
  items: OrderItem[];
}

export interface EngagementComponents {
  recency: number;
  frequency: number;
  regularity: number;
  interaction: number;
  value: number;
}

export interface EngagementSnapshot {
  id: string;
  customerId: string;
  score: number;
  components: EngagementComponents;
  calculatedAt: IsoDateTime;
  version: string;
}

export interface RankedCustomer extends EngagementSnapshot {
  rank: number;
  lastActivityAt?: IsoDateTime;
}

export interface NextBestAction {
  customerId: string;
  actionType: RecommendationAction;
  targetOrderId?: string;
  productIds: string[];
  evidenceEventIds: string[];
  timing: "NOW" | "NEXT_EXPECTED_WINDOW" | "LATER";
  rationale: string;
  messageBrief: string;
}

export interface SeedData {
  customers: Customer[];
  channelIdentities: ChannelIdentity[];
  profileFacts: ProfileFact[];
  events: CustomerEvent[];
  menuItems: MenuItem[];
  orders: CustomerOrder[];
  engagementSnapshots: EngagementSnapshot[];
}

export interface EngagementInput {
  customerId: string;
  orders: readonly CustomerOrder[];
  events: readonly CustomerEvent[];
  asOf: IsoDateTime;
}
