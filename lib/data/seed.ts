import { createEngagementSnapshot } from "../domain/scoring";
import type {
  ChannelIdentity,
  Customer,
  CustomerEvent,
  CustomerOrder,
  MenuItem,
  OrderItem,
  ProfileFact,
  SeedData,
} from "../domain/types";

export const DEMO_REFERENCE_DATE = "2026-08-19T15:00:00.000Z";
const CREATED_AT = "2026-01-02T12:00:00.000Z";

type CustomerBlueprint = {
  id: string;
  name: string;
  username: string;
  birthDate: string;
  address: {
    street: string;
    number: string;
    neighborhood: string;
    ending: string;
  };
  payment: "PIX" | "CREDIT_CARD" | "DEBIT_CARD";
  preference?: string;
};

const CUSTOMER_BLUEPRINTS: CustomerBlueprint[] = [
  {
    id: "cust-herman",
    name: "Herman Costa",
    username: "herman_demo",
    birthDate: "1988-11-03",
    address: {
      street: "Rua das Acácias",
      number: "142",
      neighborhood: "Vila Madalena",
      ending: "42",
    },
    payment: "PIX",
    preference: "Pizza meio a meio; Portuguesa sempre sem cebola",
  },
  {
    id: "cust-marina",
    name: "Marina Souza",
    username: "marina_demo",
    birthDate: "1992-04-18",
    address: {
      street: "Rua Harmonia",
      number: "318",
      neighborhood: "Vila Madalena",
      ending: "18",
    },
    payment: "CREDIT_CARD",
    preference: "Prefere sabores vegetarianos",
  },
  {
    id: "cust-rafael",
    name: "Rafael Nunes",
    username: "rafael_demo",
    birthDate: "1985-09-27",
    address: {
      street: "Rua Girassol",
      number: "605",
      neighborhood: "Vila Madalena",
      ending: "05",
    },
    payment: "PIX",
  },
  {
    id: "cust-camila",
    name: "Camila Rocha",
    username: "camila_demo",
    birthDate: "1995-02-11",
    address: {
      street: "Rua Fidalga",
      number: "91",
      neighborhood: "Pinheiros",
      ending: "91",
    },
    payment: "DEBIT_CARD",
    preference: "Gosta de borda recheada",
  },
  {
    id: "cust-bruno",
    name: "Bruno Almeida",
    username: "bruno_demo",
    birthDate: "1981-06-06",
    address: {
      street: "Rua Fradique Coutinho",
      number: "724",
      neighborhood: "Pinheiros",
      ending: "24",
    },
    payment: "CREDIT_CARD",
  },
  {
    id: "cust-livia",
    name: "Lívia Martins",
    username: "livia_demo",
    birthDate: "1990-12-14",
    address: {
      street: "Rua Aspicuelta",
      number: "233",
      neighborhood: "Vila Madalena",
      ending: "33",
    },
    payment: "PIX",
    preference: "Não come carne",
  },
  {
    id: "cust-diego",
    name: "Diego Santos",
    username: "diego_demo",
    birthDate: "1987-01-23",
    address: {
      street: "Rua Wisard",
      number: "450",
      neighborhood: "Vila Madalena",
      ending: "50",
    },
    payment: "CREDIT_CARD",
  },
  {
    id: "cust-aline",
    name: "Aline Ferreira",
    username: "aline_demo",
    birthDate: "1997-08-30",
    address: {
      street: "Rua Mourato Coelho",
      number: "816",
      neighborhood: "Pinheiros",
      ending: "16",
    },
    payment: "PIX",
    preference: "Prefere refrigerante sem açúcar",
  },
  {
    id: "cust-joao",
    name: "João Ribeiro",
    username: "joao_demo",
    birthDate: "1979-03-08",
    address: {
      street: "Rua Simpatia",
      number: "77",
      neighborhood: "Vila Madalena",
      ending: "77",
    },
    payment: "DEBIT_CARD",
  },
  {
    id: "cust-renata",
    name: "Renata Lima",
    username: "renata_demo",
    birthDate: "1993-10-20",
    address: {
      street: "Rua dos Pinheiros",
      number: "1042",
      neighborhood: "Pinheiros",
      ending: "42",
    },
    payment: "CREDIT_CARD",
  },
  {
    id: "cust-felipe",
    name: "Felipe Moreira",
    username: "felipe_demo",
    birthDate: "1984-05-01",
    address: {
      street: "Rua Purpurina",
      number: "192",
      neighborhood: "Vila Madalena",
      ending: "92",
    },
    payment: "PIX",
  },
  {
    id: "cust-beatriz",
    name: "Beatriz Campos",
    username: "beatriz_demo",
    birthDate: "1998-07-16",
    address: {
      street: "Rua Cardeal Arcoverde",
      number: "1550",
      neighborhood: "Pinheiros",
      ending: "50",
    },
    payment: "CREDIT_CARD",
    preference: "Adora sobremesas com chocolate",
  },
];

export const DEMO_CUSTOMERS: Customer[] = CUSTOMER_BLUEPRINTS.map((customer) => ({
  id: customer.id,
  displayName: customer.name,
  synthetic: true,
  createdAt: CREATED_AT,
  updatedAt: DEMO_REFERENCE_DATE,
}));

export const DEMO_CHANNEL_IDENTITIES: ChannelIdentity[] = CUSTOMER_BLUEPRINTS.map(
  (customer, index) => ({
    id: `identity-${customer.id.slice(5)}`,
    customerId: customer.id,
    channel: "TELEGRAM",
    externalUserId: `900000${String(index + 1).padStart(2, "0")}`,
    externalChatId: `-100900000${String(index + 1).padStart(2, "0")}`,
    username: customer.username,
    linkedAt: CREATED_AT,
  }),
);

const MENU_BLUEPRINTS: Omit<MenuItem, "createdAt" | "updatedAt" | "active">[] = [
  {
    id: "pizza-margherita-g",
    sku: "PIZ-MARG-G",
    name: "Margherita G",
    category: "PIZZA",
    description: "Molho de tomate, muçarela, tomate e manjericão fresco.",
    tags: ["vegetariana", "clássica"],
    priceCents: 5900,
  },
  {
    id: "pizza-calabresa-g",
    sku: "PIZ-CALA-G",
    name: "Calabresa G",
    category: "PIZZA",
    description: "Muçarela, calabresa artesanal e cebola roxa.",
    tags: ["clássica", "carne"],
    priceCents: 6100,
  },
  {
    id: "pizza-portuguesa-g",
    sku: "PIZ-PORT-G",
    name: "Portuguesa G",
    category: "PIZZA",
    description: "Muçarela, presunto, ovo, ervilha, cebola e azeitona.",
    tags: ["clássica", "carne"],
    priceCents: 6400,
  },
  {
    id: "pizza-siciliana-g",
    sku: "PIZ-SICI-G",
    name: "Siciliana G",
    category: "PIZZA",
    description: "Muçarela, bacon, champignon e azeitona preta.",
    tags: ["especial", "carne"],
    priceCents: 6800,
  },
  {
    id: "pizza-quatro-queijos-g",
    sku: "PIZ-4QUE-G",
    name: "Quatro Queijos G",
    category: "PIZZA",
    description: "Muçarela, parmesão, provolone e catupiry.",
    tags: ["vegetariana", "cremosa"],
    priceCents: 6700,
  },
  {
    id: "pizza-frango-catupiry-g",
    sku: "PIZ-FRCA-G",
    name: "Frango com Catupiry G",
    category: "PIZZA",
    description: "Frango desfiado, catupiry e milho.",
    tags: ["cremosa", "carne"],
    priceCents: 6600,
  },
  {
    id: "pizza-pepperoni-g",
    sku: "PIZ-PEPP-G",
    name: "Pepperoni G",
    category: "PIZZA",
    description: "Muçarela, pepperoni e toque de pimenta calabresa.",
    tags: ["picante", "carne"],
    priceCents: 6900,
  },
  {
    id: "pizza-vegetariana-g",
    sku: "PIZ-VEGE-G",
    name: "Vegetariana G",
    category: "PIZZA",
    description: "Abobrinha, berinjela, pimentões, cebola roxa e muçarela.",
    tags: ["vegetariana", "leve"],
    priceCents: 6500,
  },
  {
    id: "pizza-napolitana-g",
    sku: "PIZ-NAPO-G",
    name: "Napolitana G",
    category: "PIZZA",
    description: "Muçarela, tomate, parmesão, alho e orégano.",
    tags: ["vegetariana", "clássica"],
    priceCents: 6200,
  },
  {
    id: "bebida-coca-2l",
    sku: "BEB-COCA-2L",
    name: "Coca-Cola 2 L",
    category: "BEBIDA",
    description: "Refrigerante Coca-Cola, garrafa de 2 litros.",
    tags: ["refrigerante"],
    priceCents: 1500,
  },
  {
    id: "bebida-coca-zero-2l",
    sku: "BEB-COCZ-2L",
    name: "Coca-Cola Zero 2 L",
    category: "BEBIDA",
    description: "Refrigerante Coca-Cola sem açúcar, garrafa de 2 litros.",
    tags: ["refrigerante", "sem açúcar"],
    priceCents: 1500,
  },
  {
    id: "bebida-guarana-2l",
    sku: "BEB-GUAR-2L",
    name: "Guaraná 2 L",
    category: "BEBIDA",
    description: "Refrigerante de guaraná, garrafa de 2 litros.",
    tags: ["refrigerante"],
    priceCents: 1400,
  },
  {
    id: "bebida-agua-500ml",
    sku: "BEB-AGUA-500",
    name: "Água mineral 500 ml",
    category: "BEBIDA",
    description: "Água mineral sem gás.",
    tags: ["leve"],
    priceCents: 600,
  },
  {
    id: "acomp-pao-alho",
    sku: "ACO-PAO-ALHO",
    name: "Pão de alho",
    category: "ACOMPANHAMENTO",
    description: "Quatro unidades assadas com creme de alho e parmesão.",
    tags: ["para compartilhar"],
    priceCents: 1800,
  },
  {
    id: "acomp-focaccia",
    sku: "ACO-FOCACCIA",
    name: "Focaccia da casa",
    category: "ACOMPANHAMENTO",
    description: "Focaccia com alecrim, sal grosso e azeite.",
    tags: ["vegetariana", "para compartilhar"],
    priceCents: 2200,
  },
  {
    id: "sobremesa-brownie",
    sku: "SOB-BROWNIE",
    name: "Brownie com calda",
    category: "SOBREMESA",
    description: "Brownie de chocolate com calda de brigadeiro.",
    tags: ["chocolate", "individual"],
    priceCents: 1600,
  },
  {
    id: "sobremesa-pudim",
    sku: "SOB-PUDIM",
    name: "Pudim da casa",
    category: "SOBREMESA",
    description: "Fatia de pudim de leite com caramelo.",
    tags: ["individual"],
    priceCents: 1400,
  },
  {
    id: "sobremesa-pizza-chocolate-p",
    sku: "SOB-PIZ-CHO-P",
    name: "Pizza de chocolate P",
    category: "SOBREMESA",
    description: "Pizza pequena de chocolate ao leite e morangos.",
    tags: ["chocolate", "para compartilhar"],
    priceCents: 3600,
  },
];

export const DEMO_MENU_ITEMS: MenuItem[] = MENU_BLUEPRINTS.map((item) => ({
  ...item,
  active: true,
  createdAt: CREATED_AT,
  updatedAt: DEMO_REFERENCE_DATE,
}));

type ItemBlueprint = {
  menuItemId: string;
  quantity?: number;
  unitPriceCents?: number;
  customizations?: Record<string, unknown>;
};

type OrderBlueprint = {
  customerId: string;
  placedAt: string;
  items: ItemBlueprint[];
  notes?: string;
};

const whole = (menuItemId: string, customizations?: Record<string, unknown>): ItemBlueprint => ({
  menuItemId,
  customizations,
});

const half = (menuItemId: string, customizations?: Record<string, unknown>): ItemBlueprint => {
  const menuItem = DEMO_MENU_ITEMS.find((item) => item.id === menuItemId);
  if (!menuItem) throw new Error(`Item de cardápio inexistente: ${menuItemId}`);
  return {
    menuItemId,
    unitPriceCents: Math.round(menuItem.priceCents / 2),
    customizations: { portion: "HALF", ...customizations },
  };
};

const ORDER_BLUEPRINTS: OrderBlueprint[] = [
  ...["2026-07-24", "2026-07-31", "2026-08-07", "2026-08-14"].map(
    (date): OrderBlueprint => ({
      customerId: "cust-herman",
      // 20h10 em São Paulo: a recomendação pode chegar antes do hábito,
      // sem esperar o cliente iniciar o pedido da sexta-feira.
      placedAt: `${date}T23:10:00.000Z`,
      items: [
        half("pizza-portuguesa-g", { remove: ["cebola"] }),
        half("pizza-siciliana-g"),
        whole("bebida-coca-2l"),
      ],
      notes: "Entregar em Casa — final 42",
    }),
  ),
  {
    customerId: "cust-marina",
    placedAt: "2026-08-17T23:02:00.000Z",
    items: [whole("pizza-vegetariana-g"), whole("bebida-agua-500ml")],
  },
  {
    customerId: "cust-marina",
    placedAt: "2026-08-04T22:42:00.000Z",
    items: [whole("pizza-margherita-g"), whole("sobremesa-pudim")],
  },
  {
    customerId: "cust-marina",
    placedAt: "2026-07-02T23:18:00.000Z",
    items: [whole("pizza-napolitana-g"), whole("bebida-guarana-2l")],
  },
  {
    customerId: "cust-marina",
    placedAt: "2026-05-25T22:33:00.000Z",
    items: [whole("pizza-vegetariana-g")],
  },
  {
    customerId: "cust-rafael",
    placedAt: "2026-08-16T23:40:00.000Z",
    items: [whole("pizza-pepperoni-g"), whole("bebida-coca-2l")],
  },
  {
    customerId: "cust-rafael",
    placedAt: "2026-07-19T23:31:00.000Z",
    items: [whole("pizza-calabresa-g", { extra: ["calabresa"] })],
  },
  {
    customerId: "cust-rafael",
    placedAt: "2026-06-28T22:50:00.000Z",
    items: [whole("pizza-pepperoni-g"), whole("acomp-pao-alho")],
  },
  {
    customerId: "cust-rafael",
    placedAt: "2026-05-03T23:12:00.000Z",
    items: [whole("pizza-calabresa-g")],
  },
  {
    customerId: "cust-camila",
    placedAt: "2026-08-12T22:15:00.000Z",
    items: [whole("pizza-frango-catupiry-g", { crust: "CATUPIRY" }), whole("bebida-guarana-2l")],
  },
  {
    customerId: "cust-camila",
    placedAt: "2026-08-01T23:09:00.000Z",
    items: [whole("pizza-quatro-queijos-g", { crust: "CATUPIRY" })],
  },
  {
    customerId: "cust-camila",
    placedAt: "2026-07-09T22:27:00.000Z",
    items: [whole("pizza-frango-catupiry-g"), whole("sobremesa-brownie")],
  },
  {
    customerId: "cust-camila",
    placedAt: "2026-06-04T23:01:00.000Z",
    items: [whole("pizza-quatro-queijos-g")],
  },
  {
    customerId: "cust-bruno",
    placedAt: "2026-08-15T23:22:00.000Z",
    items: [whole("pizza-siciliana-g"), whole("acomp-pao-alho"), whole("bebida-coca-2l")],
  },
  {
    customerId: "cust-bruno",
    placedAt: "2026-07-10T22:58:00.000Z",
    items: [whole("pizza-portuguesa-g"), whole("sobremesa-pudim")],
  },
  {
    customerId: "cust-bruno",
    placedAt: "2026-05-15T23:15:00.000Z",
    items: [whole("pizza-siciliana-g")],
  },
  {
    customerId: "cust-bruno",
    placedAt: "2026-04-03T22:20:00.000Z",
    items: [whole("pizza-calabresa-g"), whole("bebida-guarana-2l")],
  },
  {
    customerId: "cust-livia",
    placedAt: "2026-08-08T22:41:00.000Z",
    items: [whole("pizza-vegetariana-g"), whole("acomp-focaccia")],
  },
  {
    customerId: "cust-livia",
    placedAt: "2026-07-25T22:38:00.000Z",
    items: [whole("pizza-margherita-g"), whole("bebida-agua-500ml")],
  },
  {
    customerId: "cust-livia",
    placedAt: "2026-07-01T22:53:00.000Z",
    items: [whole("pizza-napolitana-g")],
  },
  {
    customerId: "cust-livia",
    placedAt: "2026-06-06T23:07:00.000Z",
    items: [whole("pizza-vegetariana-g"), whole("sobremesa-pudim")],
  },
  {
    customerId: "cust-diego",
    placedAt: "2026-08-18T23:05:00.000Z",
    items: [whole("pizza-pepperoni-g"), whole("acomp-pao-alho"), whole("bebida-coca-2l")],
  },
  {
    customerId: "cust-diego",
    placedAt: "2026-07-28T23:36:00.000Z",
    items: [whole("pizza-frango-catupiry-g")],
  },
  {
    customerId: "cust-diego",
    placedAt: "2026-06-16T22:24:00.000Z",
    items: [whole("pizza-siciliana-g"), whole("sobremesa-brownie")],
  },
  {
    customerId: "cust-diego",
    placedAt: "2026-03-02T23:14:00.000Z",
    items: [whole("pizza-calabresa-g")],
  },
  {
    customerId: "cust-aline",
    placedAt: "2026-07-30T22:37:00.000Z",
    items: [whole("pizza-margherita-g"), whole("bebida-coca-zero-2l")],
  },
  {
    customerId: "cust-aline",
    placedAt: "2026-07-12T23:11:00.000Z",
    items: [whole("pizza-napolitana-g"), whole("bebida-coca-zero-2l")],
  },
  {
    customerId: "cust-aline",
    placedAt: "2026-06-21T22:45:00.000Z",
    items: [whole("pizza-portuguesa-g", { remove: ["ervilha"] })],
  },
  {
    customerId: "cust-aline",
    placedAt: "2026-05-30T23:03:00.000Z",
    items: [whole("pizza-margherita-g"), whole("sobremesa-pudim")],
  },
  {
    customerId: "cust-joao",
    placedAt: "2026-08-10T22:55:00.000Z",
    items: [whole("pizza-calabresa-g"), whole("bebida-guarana-2l")],
  },
  {
    customerId: "cust-joao",
    placedAt: "2026-07-11T23:18:00.000Z",
    items: [whole("pizza-portuguesa-g")],
  },
  {
    customerId: "cust-joao",
    placedAt: "2026-06-07T22:31:00.000Z",
    items: [whole("pizza-calabresa-g"), whole("acomp-pao-alho")],
  },
  {
    customerId: "cust-joao",
    placedAt: "2026-05-08T23:20:00.000Z",
    items: [whole("pizza-portuguesa-g"), whole("bebida-coca-2l")],
  },
  {
    customerId: "cust-renata",
    placedAt: "2026-08-02T22:16:00.000Z",
    items: [whole("pizza-quatro-queijos-g"), whole("sobremesa-brownie")],
  },
  {
    customerId: "cust-renata",
    placedAt: "2026-06-18T23:26:00.000Z",
    items: [whole("pizza-frango-catupiry-g"), whole("bebida-guarana-2l")],
  },
  {
    customerId: "cust-renata",
    placedAt: "2026-05-01T22:49:00.000Z",
    items: [whole("pizza-quatro-queijos-g")],
  },
  {
    customerId: "cust-renata",
    placedAt: "2026-03-12T23:08:00.000Z",
    items: [whole("pizza-frango-catupiry-g")],
  },
  {
    customerId: "cust-felipe",
    placedAt: "2026-07-20T22:29:00.000Z",
    items: [whole("pizza-pepperoni-g"), whole("bebida-coca-2l")],
  },
  {
    customerId: "cust-felipe",
    placedAt: "2026-05-14T23:02:00.000Z",
    items: [whole("pizza-siciliana-g"), whole("acomp-focaccia")],
  },
  {
    customerId: "cust-felipe",
    placedAt: "2026-04-07T22:17:00.000Z",
    items: [whole("pizza-pepperoni-g")],
  },
  {
    customerId: "cust-felipe",
    placedAt: "2026-02-09T23:34:00.000Z",
    items: [whole("pizza-calabresa-g"), whole("bebida-guarana-2l")],
  },
  {
    customerId: "cust-beatriz",
    placedAt: "2026-06-29T22:44:00.000Z",
    items: [whole("pizza-margherita-g"), whole("sobremesa-pizza-chocolate-p")],
  },
  {
    customerId: "cust-beatriz",
    placedAt: "2026-05-22T23:13:00.000Z",
    items: [whole("pizza-quatro-queijos-g"), whole("sobremesa-brownie")],
  },
  {
    customerId: "cust-beatriz",
    placedAt: "2026-03-25T22:52:00.000Z",
    items: [whole("pizza-napolitana-g"), whole("sobremesa-pudim")],
  },
  {
    customerId: "cust-beatriz",
    placedAt: "2026-01-15T23:04:00.000Z",
    items: [whole("pizza-margherita-g"), whole("sobremesa-brownie")],
  },
];

function addMinutes(isoDate: string, minutes: number) {
  return new Date(Date.parse(isoDate) + minutes * 60_000).toISOString();
}

function buildOrders(): CustomerOrder[] {
  const countByCustomer = new Map<string, number>();
  return ORDER_BLUEPRINTS.map((blueprint) => {
    const sequence = (countByCustomer.get(blueprint.customerId) ?? 0) + 1;
    countByCustomer.set(blueprint.customerId, sequence);
    const customerSlug = blueprint.customerId.slice(5);
    const id = `order-${customerSlug}-${String(sequence).padStart(2, "0")}`;
    const items: OrderItem[] = blueprint.items.map((item, itemIndex) => {
      const menuItem = DEMO_MENU_ITEMS.find((candidate) => candidate.id === item.menuItemId);
      if (!menuItem) throw new Error(`Item de cardápio inexistente: ${item.menuItemId}`);
      return {
        id: `${id}-item-${itemIndex + 1}`,
        orderId: id,
        menuItemId: menuItem.id,
        nameSnapshot: menuItem.name,
        quantity: item.quantity ?? 1,
        unitPriceCents: item.unitPriceCents ?? menuItem.priceCents,
        customizations: item.customizations ?? {},
      };
    });
    const subtotalCents = items.reduce(
      (sum, item) => sum + item.quantity * item.unitPriceCents,
      0,
    );
    const customer = CUSTOMER_BLUEPRINTS.find((candidate) => candidate.id === blueprint.customerId)!;
    return {
      id,
      customerId: blueprint.customerId,
      status: "DELIVERED",
      channel: "TELEGRAM",
      externalReference: `seed-${id}`,
      subtotalCents,
      totalCents: subtotalCents,
      addressLabel: `Casa — final ${customer.address.ending}`,
      notes: blueprint.notes,
      placedAt: blueprint.placedAt,
      createdAt: blueprint.placedAt,
      items,
    };
  });
}

export const DEMO_ORDERS = buildOrders();
export const DEMO_ORDER_ROWS = DEMO_ORDERS.map((order) => ({
  id: order.id,
  customerId: order.customerId,
  status: order.status,
  channel: order.channel,
  externalReference: order.externalReference,
  subtotalCents: order.subtotalCents,
  totalCents: order.totalCents,
  addressLabel: order.addressLabel,
  notes: order.notes,
  placedAt: order.placedAt,
  createdAt: order.createdAt,
}));
export const DEMO_ORDER_ITEM_ROWS = DEMO_ORDERS.flatMap((order) => order.items);

function buildEvents(): CustomerEvent[] {
  const profileEvents: CustomerEvent[] = CUSTOMER_BLUEPRINTS.map((customer) => ({
    id: `event-profile-${customer.id.slice(5)}`,
    customerId: customer.id,
    type: "PROFILE_IMPORTED",
    source: "IMPORT",
    externalId: `seed-profile-${customer.id}`,
    payload: { fields: ["name", "address", "birthDate", "payment"] },
    occurredAt: CREATED_AT,
    createdAt: CREATED_AT,
  }));

  const orderEvents = DEMO_ORDERS.flatMap<CustomerEvent>((order) => {
    const inboundAt = addMinutes(order.placedAt, -5);
    const deliveredAt = addMinutes(order.placedAt, 45);
    return [
      {
        id: `event-inbound-${order.id}`,
        customerId: order.customerId,
        type: "MESSAGE_INBOUND",
        source: "TELEGRAM",
        externalId: `seed-inbound-${order.id}`,
        payload: { text: "Olá! Quero fazer um pedido.", orderId: order.id },
        occurredAt: inboundAt,
        createdAt: inboundAt,
      },
      {
        id: `event-placed-${order.id}`,
        customerId: order.customerId,
        type: "ORDER_PLACED",
        source: "TELEGRAM",
        externalId: `seed-placed-${order.id}`,
        payload: { orderId: order.id, totalCents: order.totalCents },
        occurredAt: order.placedAt,
        createdAt: order.placedAt,
      },
      {
        id: `event-delivered-${order.id}`,
        customerId: order.customerId,
        type: "ORDER_DELIVERED",
        source: "SYSTEM",
        externalId: `seed-delivered-${order.id}`,
        payload: { orderId: order.id },
        occurredAt: deliveredAt,
        createdAt: deliveredAt,
      },
    ];
  });

  return [...profileEvents, ...orderEvents];
}

export const DEMO_EVENTS = buildEvents();

function buildProfileFacts(): ProfileFact[] {
  return CUSTOMER_BLUEPRINTS.flatMap((customer) => {
    const sourceEventId = `event-profile-${customer.id.slice(5)}`;
    const base: ProfileFact[] = [
      {
        id: `fact-${customer.id.slice(5)}-name`,
        customerId: customer.id,
        type: "NAME",
        value: customer.name,
        valueText: customer.name,
        sourceEventId,
        confidence: 1,
        explicit: true,
        status: "ACTIVE",
        recordedAt: CREATED_AT,
      },
      {
        id: `fact-${customer.id.slice(5)}-address`,
        customerId: customer.id,
        type: "ADDRESS",
        value: {
          label: "Casa",
          ...customer.address,
          city: "São Paulo",
          state: "SP",
        },
        valueText: `Casa — ${customer.address.street}, final ${customer.address.ending}`,
        sourceEventId,
        confidence: 1,
        explicit: true,
        status: "ACTIVE",
        recordedAt: CREATED_AT,
      },
      {
        id: `fact-${customer.id.slice(5)}-birth-date`,
        customerId: customer.id,
        type: "BIRTH_DATE",
        value: customer.birthDate,
        valueText: customer.birthDate,
        sourceEventId,
        confidence: 1,
        explicit: true,
        status: "ACTIVE",
        recordedAt: CREATED_AT,
      },
      {
        id: `fact-${customer.id.slice(5)}-payment`,
        customerId: customer.id,
        type: "PAYMENT_PREFERENCE",
        value: customer.payment,
        valueText: customer.payment,
        sourceEventId,
        confidence: 0.95,
        explicit: true,
        status: "ACTIVE",
        recordedAt: CREATED_AT,
      },
    ];

    if (customer.preference) {
      base.push({
        id: `fact-${customer.id.slice(5)}-food`,
        customerId: customer.id,
        type: "FOOD_PREFERENCE",
        value: customer.preference,
        valueText: customer.preference,
        sourceEventId,
        confidence: 0.9,
        explicit: true,
        status: "ACTIVE",
        recordedAt: CREATED_AT,
      });
    }
    return base;
  });
}

export const DEMO_PROFILE_FACTS = buildProfileFacts();

export const DEMO_ENGAGEMENT_SNAPSHOTS = DEMO_CUSTOMERS.map((customer) =>
  createEngagementSnapshot({
    customerId: customer.id,
    orders: DEMO_ORDERS.filter((order) => order.customerId === customer.id),
    events: DEMO_EVENTS.filter((event) => event.customerId === customer.id),
    asOf: DEMO_REFERENCE_DATE,
  }),
);

export const DEMO_SEED: SeedData = {
  customers: DEMO_CUSTOMERS,
  channelIdentities: DEMO_CHANNEL_IDENTITIES,
  profileFacts: DEMO_PROFILE_FACTS,
  events: DEMO_EVENTS,
  menuItems: DEMO_MENU_ITEMS,
  orders: DEMO_ORDERS,
  engagementSnapshots: DEMO_ENGAGEMENT_SNAPSHOTS,
};

export function getCustomerDemoContext(customerId: string) {
  const customer = DEMO_CUSTOMERS.find((candidate) => candidate.id === customerId);
  if (!customer) return undefined;
  return {
    customer,
    identities: DEMO_CHANNEL_IDENTITIES.filter((identity) => identity.customerId === customerId),
    facts: DEMO_PROFILE_FACTS.filter((fact) => fact.customerId === customerId),
    events: DEMO_EVENTS.filter((event) => event.customerId === customerId),
    orders: DEMO_ORDERS.filter((order) => order.customerId === customerId),
    engagement: DEMO_ENGAGEMENT_SNAPSHOTS.find(
      (snapshot) => snapshot.customerId === customerId,
    ),
  };
}

export function cloneDemoSeed(): SeedData {
  return structuredClone(DEMO_SEED);
}
