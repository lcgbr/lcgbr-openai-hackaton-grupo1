"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DEMO_CUSTOMERS,
  DEMO_ENGAGEMENT_SNAPSHOTS,
  DEMO_MENU_ITEMS,
  DEMO_ORDERS,
  DEMO_PROFILE_FACTS,
} from "@/lib/data/seed";
import { selectTopEngagedCustomers } from "@/lib/domain/scoring";

type Tab = "opportunities" | "customers" | "menu" | "audit";
type RunState = "idle" | "running" | "done" | "error";
type DeliveryMode = "now" | "scheduled";
type ScheduleState = "idle" | "saving" | "saved" | "error";
type ScheduleStatus = "SCHEDULED" | "SENDING" | "SENT" | "FAILED" | "CANCELLED";

type DemoCustomer = {
  id: string;
  initials: string;
  name: string;
  score: number;
  orders: number;
  lastOrder: string;
  spend: number;
  regularity: string;
  habitualOrder: string;
  address: string;
  payment: string;
  tags: string[];
  scoreParts: { label: string; value: number }[];
};

type Recommendation = {
  id: string;
  customerId: string;
  actionType: "REPEAT_ORDER" | "RECOMMEND_ITEM" | "REENGAGE" | "NO_ACTION";
  title: string;
  rationale: string;
  message: string;
  evidence: string[];
  productIds: string[];
  targetOrderId?: string | null;
  timing?: "NOW" | "NEXT_EXPECTED_WINDOW" | "LATER";
  suggestedSendAt?: string | null;
  suggestedDispatchAt?: string | null;
  totalCents?: number | null;
  mode?: "openai" | "fallback";
  status?: "PENDING_APPROVAL";
  contextUsed?: Array<"PROFILE" | "PURCHASE_HISTORY" | "RECENT_EVENTS" | "ENGAGEMENT">;
};

type MessageSchedule = {
  id: string;
  recommendationId: string;
  customerId?: string;
  scheduledFor: string;
  timezone: string;
  status: ScheduleStatus;
  message?: string;
  createdAt?: string;
  sentAt?: string | null;
  sentMessageId?: string | null;
  lastError?: string | null;
};

const DEMO_TIMEZONE = "America/Sao_Paulo";

const staticCustomerFallback: DemoCustomer[] = [];

const staticMenuFallback: Array<{
  id: string;
  name: string;
  category: string;
  description: string;
  price: number;
}> = [];

const scoreLabels = {
  recency: "Recência",
  frequency: "Frequência",
  regularity: "Regularidade",
  interaction: "Interação",
  value: "Valor",
} as const;

const customers = buildCustomers();
const menu = DEMO_MENU_ITEMS.length
  ? DEMO_MENU_ITEMS.map((item) => ({
      id: item.id,
      name: item.name,
      category:
        item.category === "PIZZA"
          ? "Pizza"
          : item.category === "BEBIDA"
            ? "Bebida"
            : item.category === "SOBREMESA"
              ? "Sobremesa"
              : "Acompanhamento",
      description: item.description,
      price: item.priceCents / 100,
    }))
  : staticMenuFallback;

function buildCustomers(): DemoCustomer[] {
  const ranked = selectTopEngagedCustomers(
    DEMO_ENGAGEMENT_SNAPSHOTS,
    DEMO_ENGAGEMENT_SNAPSHOTS.length,
  );
  if (ranked.length === 0) return staticCustomerFallback;

  return ranked.map((snapshot) => {
    const customer = DEMO_CUSTOMERS.find((item) => item.id === snapshot.customerId)!;
    const orders = DEMO_ORDERS
      .filter((order) => order.customerId === customer.id)
      .sort((left, right) => Date.parse(right.placedAt) - Date.parse(left.placedAt));
    const latest = orders[0];
    const facts = DEMO_PROFILE_FACTS.filter((fact) => fact.customerId === customer.id);
    const preference = facts.find((fact) => fact.type === "FOOD_PREFERENCE")?.valueText;
    const payment = facts.find((fact) => fact.type === "PAYMENT_PREFERENCE")?.valueText;
    const initials = customer.displayName
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase();

    return {
      id: customer.id,
      initials,
      name: customer.displayName,
      score: Math.round(snapshot.score),
      orders: orders.length,
      lastOrder: describeLastOrder(latest?.placedAt),
      spend: orders.reduce((total, order) => total + order.totalCents, 0) / 100,
      regularity:
        customer.id === "cust-herman"
          ? "4 sextas consecutivas"
          : `${orders.length} pedidos conectados ao perfil`,
      habitualOrder: latest ? describeOrder(latest.items) : "Sem pedido habitual",
      address:
        latest?.addressLabel ??
        facts.find((fact) => fact.type === "ADDRESS")?.valueText ??
        "Endereço não informado",
      payment: paymentLabel(payment),
      tags: [
        customer.id === "cust-herman" ? "sexta à noite" : "histórico ativo",
        preference?.split(";")[0] ?? latest?.items[0]?.nameSnapshot ?? "cliente conhecido",
        "recorrente",
      ],
      scoreParts: (Object.keys(scoreLabels) as Array<keyof typeof scoreLabels>).map(
        (key) => ({ label: scoreLabels[key], value: Math.round(snapshot.components[key]) }),
      ),
    };
  });
}

function describeLastOrder(placedAt?: string) {
  if (!placedAt) return "sem pedidos";
  const demoNow = Date.parse("2026-08-21T22:15:00.000Z");
  const days = Math.max(0, Math.round((demoNow - Date.parse(placedAt)) / 86_400_000));
  if (days <= 1) return "ontem";
  if (days === 7) return "sexta passada";
  return `há ${days} dias`;
}

function describeOrder(items: (typeof DEMO_ORDERS)[number]["items"]) {
  return items
    .map((item) => {
      const isHalf = item.customizations.portion === "HALF";
      const removed = Array.isArray(item.customizations.remove)
        ? item.customizations.remove.join(", ")
        : undefined;
      return `${isHalf ? "½ " : ""}${item.nameSnapshot}${removed ? ` sem ${removed}` : ""}`;
    })
    .join(" + ");
}

function paymentLabel(value?: string) {
  if (value === "CREDIT_CARD") return "Crédito";
  if (value === "DEBIT_CARD") return "Débito";
  if (value === "PIX") return "Pix";
  return value ?? "Não informado";
}

const initialRecommendation: Recommendation = {
  id: "REC-DEMO-001",
  customerId: "cust-herman",
  actionType: "REPEAT_ORDER",
  title: "Antecipar o pedido habitual",
  rationale: "Herman repetiu a mesma combinação em quatro sextas consecutivas, sempre por volta das 20h.",
  message: "Oi, Herman! Quer repetir ½ Portuguesa G sem cebola, ½ Siciliana G e Coca-Cola 2 L por R$ 81,00?",
  evidence: ["4 pedidos às sextas", "Horário consistente", "Mesma cesta e alteração", "Último pedido na sexta passada"],
  productIds: ["pizza-portuguesa-g", "pizza-siciliana-g", "bebida-coca-2l"],
  targetOrderId: "order-herman-04",
  timing: "NOW",
  totalCents: 8100,
  mode: "fallback",
  status: "PENDING_APPROVAL",
  contextUsed: ["PROFILE", "PURCHASE_HISTORY", "RECENT_EVENTS", "ENGAGEMENT"],
};

const initialAudit = [
  { time: "19:15:04", title: "Score recalculado", detail: `Herman · ${customers[0].score} pontos · fórmula v1` },
  { time: "19:15:03", title: "Coorte Top 5 selecionada", detail: "5 de 12 clientes enviados para análise" },
  { time: "19:14:58", title: "Relógio da demo atualizado", detail: "Sexta-feira, 19h15" },
  { time: "19:14:42", title: "Base sintética carregada", detail: "12 clientes · 48 pedidos · 18 itens" },
];

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

const scheduleStatusLabels: Record<ScheduleStatus, string> = {
  SCHEDULED: "Agendada",
  SENDING: "Enviando",
  SENT: "Enviada",
  FAILED: "Falhou",
  CANCELLED: "Cancelada",
};

function schedulePresentation(schedule: MessageSchedule) {
  const simulated =
    schedule.status === "SENT" && schedule.sentMessageId?.startsWith("simulated:");
  return {
    label: simulated ? "Simulada" : scheduleStatusLabels[schedule.status],
    className: simulated ? "simulated" : schedule.status.toLowerCase(),
  };
}

function saoPauloParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DEMO_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
    hour: value("hour"),
    minute: value("minute"),
  };
}

function nextFridayAt1915(from = new Date()) {
  const now = saoPauloParts(from);
  const localDay = new Date(Date.UTC(now.year, now.month - 1, now.day));
  let daysAhead = (5 - localDay.getUTCDay() + 7) % 7;
  if (daysAhead === 0 && now.hour * 60 + now.minute >= 19 * 60 + 15) daysAhead = 7;
  localDay.setUTCDate(localDay.getUTCDate() + daysAhead);
  const year = localDay.getUTCFullYear();
  const month = String(localDay.getUTCMonth() + 1).padStart(2, "0");
  const day = String(localDay.getUTCDate()).padStart(2, "0");
  return new Date(`${year}-${month}-${day}T19:15:00-03:00`);
}

function toSaoPauloInput(date: Date) {
  const parts = saoPauloParts(date);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}T${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
}

function suggestedScheduleInput(recommendation?: Recommendation) {
  const supplied = recommendation?.suggestedSendAt ?? recommendation?.suggestedDispatchAt;
  if (supplied) {
    const parsed = new Date(supplied);
    if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > Date.now()) return toSaoPauloInput(parsed);
  }
  return toSaoPauloInput(nextFridayAt1915());
}

function saoPauloInputToIso(input: string) {
  return new Date(`${input}:00-03:00`).toISOString();
}

function formatScheduleDate(iso: string) {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "horário inválido";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: DEMO_TIMEZONE,
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

export function DemoConsole() {
  const [tab, setTab] = useState<Tab>("opportunities");
  const [topN, setTopN] = useState(5);
  const [selectedId, setSelectedId] = useState(customers[0].id);
  const [runState, setRunState] = useState<RunState>("idle");
  const [recommendation, setRecommendation] = useState(initialRecommendation);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([
    initialRecommendation,
  ]);
  const [sentRecommendationIds, setSentRecommendationIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("scheduled");
  const [scheduledForInput, setScheduledForInput] = useState(() => suggestedScheduleInput(initialRecommendation));
  const [minimumScheduleInput] = useState(() => toSaoPauloInput(new Date(Date.now() + 300_000)));
  const [scheduleState, setScheduleState] = useState<ScheduleState>("idle");
  const [schedules, setSchedules] = useState<MessageSchedule[]>([]);
  const [confirmedOrder, setConfirmedOrder] = useState<{
    totalCents: number;
    items?: Array<{ name: string }>;
  } | null>(null);
  const [audit, setAudit] = useState(initialAudit);
  const [notice, setNotice] = useState<string | null>(null);

  const selected = customers.find((customer) => customer.id === selectedId) ?? customers[0];
  const selectedMenu = useMemo(() => menu.filter((item) => recommendation.productIds.includes(item.id)), [recommendation]);
  const confirmed = Boolean(confirmedOrder);
  const recommendationSchedule = schedules.find(
    (schedule) =>
      schedule.recommendationId === recommendation.id &&
      schedule.status === "SCHEDULED",
  );
  const sent = sentRecommendationIds.has(recommendation.id);
  const pendingApprovalCount = recommendations.filter(
    (item) =>
      item.actionType !== "NO_ACTION" &&
      !sentRecommendationIds.has(item.id) &&
      !schedules.some(
        (schedule) =>
          schedule.recommendationId === item.id &&
          (schedule.status === "SCHEDULED" || schedule.status === "SENDING" || schedule.status === "SENT"),
      ),
  ).length;

  useEffect(() => {
    const controller = new AbortController();
    const loadSchedules = async () => {
      try {
        const response = await fetch("/api/schedules", { signal: controller.signal });
        if (!response.ok) return;
        const payload = (await response.json()) as { schedules?: MessageSchedule[] };
        if (Array.isArray(payload.schedules)) setSchedules(payload.schedules);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    };
    void loadSchedules();
    const interval = window.setInterval(() => void loadSchedules(), 30_000);
    return () => {
      window.clearInterval(interval);
      controller.abort();
    };
  }, []);

  const addAudit = (title: string, detail: string) => {
    const time = new Date().toLocaleTimeString("pt-BR", { hour12: false });
    setAudit((current) => [{ time, title, detail }, ...current]);
  };

  function selectRecommendation(next: Recommendation) {
    setRecommendation(next);
    setSelectedId(next.customerId);
    setDeliveryMode("scheduled");
    setScheduledForInput(suggestedScheduleInput(next));
    setScheduleState("idle");
    setConfirmedOrder(null);
    setNotice(null);
  }

  function selectCustomer(customerId: string) {
    setSelectedId(customerId);
    const matchingRecommendation = recommendations.find(
      (item) => item.customerId === customerId,
    );
    if (matchingRecommendation) selectRecommendation(matchingRecommendation);
  }

  function recommendationApprovalState(item: Recommendation) {
    if (item.actionType === "NO_ACTION") {
      return { label: "Sem ação", className: "no-action" };
    }
    if (sentRecommendationIds.has(item.id)) {
      return { label: "Enviada", className: "sent" };
    }
    const schedule = schedules.find(
      (candidate) => candidate.recommendationId === item.id,
    );
    if (schedule) return schedulePresentation(schedule);
    return { label: "Pendente", className: "pending" };
  }

  async function runNba() {
    setRunState("running");
    setNotice(null);
    setSentRecommendationIds(new Set());
    setDeliveryMode("scheduled");
    setScheduleState("idle");
    setConfirmedOrder(null);
    try {
      const response = await fetch("/api/nba", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ topN }),
      });
      const payload = (await response.json()) as { recommendations?: Recommendation[]; recommendation?: Recommendation; mode?: string; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "A análise não pôde ser concluída.");
      const generatedRecommendations = payload.recommendations?.length
        ? payload.recommendations
        : payload.recommendation
          ? [payload.recommendation]
          : [];
      const next = generatedRecommendations[0];
      if (next) {
        setRecommendations(generatedRecommendations);
        selectRecommendation(next);
      }
      setRunState("done");
      addAudit("NBA concluída pela IA", `${topN} clientes analisados · ${payload.mode === "openai" ? "OpenAI" : "modo de contingência"}`);
      if (payload.mode !== "openai") {
        setNotice("OpenAI não está configurada ou ficou indisponível; a recomendação exibida usa a contingência identificada da demo.");
      }
    } catch {
      setRecommendation(initialRecommendation);
      setRecommendations([initialRecommendation]);
      setScheduledForInput(suggestedScheduleInput(initialRecommendation));
      setRunState("done");
      setNotice("A IA está indisponível; exibindo a última análise válida da demonstração.");
      addAudit("Contingência ativada", "Última recomendação válida preservada");
    }
  }

  async function sendToTelegram() {
    setNotice(null);
    try {
      const response = await fetch("/api/telegram/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ recommendation }),
      });
      const payload = (await response.json()) as { delivered?: boolean; simulated?: boolean; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Falha no canal");
      setSentRecommendationIds((current) => new Set(current).add(recommendation.id));
      addAudit(payload.simulated ? "Mensagem exibida no simulador" : "Mensagem entregue no Telegram", `${selected.name} · ${recommendation.actionType}`);
      if (payload.simulated) setNotice("Telegram ainda não vinculado. A jornada segue no simulador integrado.");
    } catch {
      setNotice("A mensagem não foi enviada. Execute uma análise NBA válida e verifique a conexão do Telegram.");
      addAudit("Falha no envio ao Telegram", `${selected.name} · nenhuma mensagem entregue`);
    }
  }

  async function scheduleTelegramMessage() {
    setNotice(null);
    setScheduleState("saving");
    let scheduledFor: string;
    try {
      scheduledFor = saoPauloInputToIso(scheduledForInput);
      if (Date.parse(scheduledFor) <= Date.now()) {
        throw new Error("Escolha um horário futuro para o disparo.");
      }
    } catch (error) {
      setScheduleState("error");
      setNotice(error instanceof Error ? error.message : "Horário de agendamento inválido.");
      return;
    }

    try {
      const response = await fetch("/api/schedules", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          recommendationId: recommendation.id,
          scheduledFor,
          timezone: DEMO_TIMEZONE,
        }),
      });
      const payload = (await response.json()) as { schedule?: MessageSchedule; error?: string };
      if (!response.ok || !payload.schedule) {
        throw new Error(payload.error ?? "O agendamento não pôde ser salvo.");
      }
      setSchedules((current) => [
        payload.schedule!,
        ...current.filter((item) => item.id !== payload.schedule!.id),
      ]);
      setScheduleState("saved");
      setNotice(`Disparo agendado para ${formatScheduleDate(payload.schedule.scheduledFor)}. A mensagem ainda não foi enviada.`);
      addAudit(
        "Disparo agendado no Telegram",
        `${selected.name} · ${formatScheduleDate(payload.schedule.scheduledFor)} · aguardando envio`,
      );
    } catch (error) {
      setScheduleState("error");
      setNotice(error instanceof Error ? error.message : "O agendamento não pôde ser salvo.");
      addAudit("Falha ao agendar disparo", `${selected.name} · nenhuma mensagem enviada`);
    }
  }

  async function confirmOrder() {
    setNotice(null);
    try {
      const response = await fetch("/api/orders/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ customerId: selected.id, recommendationId: recommendation.id, productIds: recommendation.productIds }),
      });
      const payload = (await response.json()) as {
        simulated?: boolean;
        order?: { totalCents: number; items?: Array<{ name: string }> };
        error?: string;
      };
      if (!response.ok || !payload.order) {
        throw new Error(payload.error ?? "Pedido não confirmado");
      }
      setConfirmedOrder(payload.order);
      addAudit(
        "Pedido confirmado em um toque",
        `${selected.name} · ${money.format(payload.order.totalCents / 100)}`,
      );
      if (payload.simulated) {
        setNotice("Pedido confirmado no simulador; a persistência D1 será usada no ambiente publicado.");
      }
    } catch {
      const totalCents = recommendation.totalCents ?? 0;
      setConfirmedOrder({ totalCents });
      setNotice("Pedido confirmado na jornada visual; o adaptador de persistência está indisponível.");
      addAudit("Confirmação preservada no simulador", `${selected.name} · ${money.format(totalCents / 100)}`);
    }
  }

  function resetDemo() {
    setRunState("idle");
    setRecommendation(initialRecommendation);
    setRecommendations([initialRecommendation]);
    setSelectedId(customers[0].id);
    setSentRecommendationIds(new Set());
    setDeliveryMode("scheduled");
    setScheduledForInput(suggestedScheduleInput(initialRecommendation));
    setScheduleState("idle");
    setConfirmedOrder(null);
    setNotice(null);
    setAudit(initialAudit);
  }

  return (
    <main className="console-shell">
      <aside className="sidebar">
        <div className="brand-lockup"><span className="brand-mark">MB</span><div><strong>Memória</strong><small>de Balcão</small></div></div>
        <nav aria-label="Navegação principal">
          <NavButton active={tab === "opportunities"} label="Oportunidades" icon="✦" onClick={() => setTab("opportunities")} />
          <NavButton active={tab === "customers"} label="Clientes" icon="◎" onClick={() => setTab("customers")} />
          <NavButton active={tab === "menu"} label="Cardápio" icon="◇" onClick={() => setTab("menu")} />
          <NavButton active={tab === "audit"} label="Auditoria" icon="↗" onClick={() => setTab("audit")} />
        </nav>
        <div className="sidebar-note"><span>Protótipo</span><p>Dados fictícios. Cardápio com disponibilidade infinita.</p></div>
        <div className="store-identity"><span>PB</span><div><strong>Pizzaria do Bairro</strong><small>São Paulo · Demo</small></div></div>
      </aside>

      <section className="workspace">
        <header className="workspace-header">
          <div><p className="kicker">Sexta-feira · 19h15</p><h1>{tab === "opportunities" ? "Próximas oportunidades" : tab === "customers" ? "Memória dos clientes" : tab === "menu" ? "Cardápio disponível" : "Trilha de decisões"}</h1></div>
          <div className="header-actions"><span className="channel-status"><i /> Telegram {sent ? "ativo" : schedules.some((item) => item.status === "SCHEDULED") ? "agendado" : "pronto"}</span><button type="button" className="ghost-button" onClick={resetDemo}>Reiniciar demo</button></div>
        </header>

        {notice && <div className="notice" role="status"><span>i</span>{notice}</div>}

        {tab === "opportunities" && (
          <>
            <section className="metric-grid" aria-label="Resumo">
              <Metric value="12" label="clientes" note="base sintética" />
              <Metric value="48" label="pedidos" note="eventos lembrados" />
              <Metric value={String(topN)} label="no recorte" note="custo controlado" accent />
              <Metric value={String(customers[0].score)} label="maior score" note="Herman · alta recorrência" />
            </section>

            <section className="analysis-toolbar">
              <div><p className="eyebrow">Orçamento de análise</p><strong>Escolha quantos clientes a IA deve avaliar</strong></div>
              <label>Top N<select value={topN} onChange={(event) => setTopN(Number(event.target.value))}><option value={3}>3 clientes</option><option value={5}>5 clientes</option><option value={8}>8 clientes</option><option value={12}>12 clientes</option></select></label>
              <button className="primary-button" type="button" onClick={runNba} disabled={runState === "running"}>{runState === "running" ? <><span className="spinner" /> Analisando memória…</> : "✦ Analisar com IA"}</button>
            </section>

            <div className="opportunity-layout">
              <section className="approval-queue panel" aria-label="Recomendações aguardando aprovação">
                <div className="approval-queue-heading">
                  <div><p className="eyebrow">Fila de aprovação</p><h2>Revise antes de falar com o cliente</h2></div>
                  <span>{pendingApprovalCount} pendente{pendingApprovalCount === 1 ? "" : "s"}</span>
                </div>
                <div className="approval-list">
                  {recommendations.map((item) => {
                    const customer = customers.find((candidate) => candidate.id === item.customerId);
                    const state = recommendationApprovalState(item);
                    return (
                      <button
                        type="button"
                        key={item.id}
                        className={`approval-item ${recommendation.id === item.id ? "selected" : ""}`}
                        onClick={() => selectRecommendation(item)}
                        aria-pressed={recommendation.id === item.id}
                      >
                        <span className="avatar">{customer?.initials ?? "?"}</span>
                        <span className="approval-copy">
                          <strong>{customer?.name ?? item.customerId}</strong>
                          <small>{item.title}</small>
                        </span>
                        <b className={state.className}>{state.label}</b>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="ranking-panel panel">
                <div className="panel-title"><div><p className="eyebrow">Engagement score</p><h2>Clientes priorizados</h2></div><span>Top {topN}</span></div>
                <div className="ranking-list">
                  {customers.slice(0, topN).map((customer, index) => (
                    <button type="button" key={customer.id} className={`ranking-row ${selected.id === customer.id ? "selected" : ""}`} onClick={() => selectCustomer(customer.id)}>
                      <span className="rank">{index + 1}</span><span className="avatar">{customer.initials}</span><span className="customer-copy"><strong>{customer.name}</strong><small>{customer.orders} pedidos · {customer.lastOrder}</small></span><span className="mini-score">{customer.score}</span>
                    </button>
                  ))}
                </div>
                <footer className="formula-note"><span>ƒ</span><p><strong>Score explicável</strong>Recência 30% · frequência 25% · regularidade 20% · interação 15% · valor 10%</p></footer>
              </section>

              <section className="memory-panel panel">
                <div className="customer-hero"><span className="avatar large">{selected.initials}</span><div><p className="eyebrow">Perfil unificado</p><h2>{selected.name}</h2><small>{selected.id}</small></div><span className="score-ring"><strong>{selected.score}</strong><small>score</small></span></div>
                <div className="tag-row">{selected.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
                <div className="memory-fact"><span>Pedido habitual</span><strong>{selected.habitualOrder}</strong><small>Evidência: {selected.regularity}</small></div>
                <div className="profile-grid"><div><span>Entrega</span><strong>{selected.address}</strong></div><div><span>Pagamento</span><strong>{selected.payment}</strong></div><div><span>Pedidos</span><strong>{selected.orders}</strong></div><div><span>Valor histórico</span><strong>{money.format(selected.spend)}</strong></div></div>
                <div className="score-breakdown"><p className="eyebrow">Composição do score</p>{selected.scoreParts.map((part) => <div className="score-line" key={part.label}><span>{part.label}</span><i><b style={{ width: `${part.value}%` }} /></i><strong>{part.value}</strong></div>)}</div>
              </section>

              <section className="recommendation-panel panel">
                <div className="ai-heading"><span className="ai-orb">✦</span><div><p className="eyebrow">NBA escolhida pela IA</p><h2>{recommendation.title}</h2></div><span className={`source-pill ${recommendation.mode === "openai" ? "real" : ""}`}>{recommendation.mode === "openai" ? "OpenAI" : "Demo"}</span></div>
                <p className="rationale">{recommendation.rationale}</p>
                <div className="context-disclosure">
                  <span>IA</span>
                  <p><strong>Contexto enviado para personalização</strong>Perfil, preferências, score, histórico de compras e eventos recentes deste cliente.</p>
                </div>
                <div className="evidence-stack"><p className="eyebrow">Evidências utilizadas</p>{recommendation.evidence.map((item) => <span key={item}>✓ {item}</span>)}</div>
                <div className="delivery-planner">
                  <div className="delivery-planner-heading"><div><p className="eyebrow">Execução da NBA</p><strong>Quando disparar a mensagem?</strong></div><span>{DEMO_TIMEZONE}</span></div>
                  <div className="delivery-mode" role="group" aria-label="Momento do disparo">
                    <button type="button" className={deliveryMode === "now" ? "active" : ""} onClick={() => setDeliveryMode("now")} disabled={Boolean(recommendationSchedule)}>Enviar agora</button>
                    <button type="button" className={deliveryMode === "scheduled" ? "active" : ""} onClick={() => setDeliveryMode("scheduled")} disabled={Boolean(recommendationSchedule)}>Agendar</button>
                  </div>
                  {deliveryMode === "scheduled" && (
                    <div className="schedule-picker">
                      <div className="recommended-time"><span>✦</span><p><strong>Horário recomendado</strong>sexta, 19h15 · 55 min antes do pedido habitual</p></div>
                      <label htmlFor="scheduled-for">Data e hora do disparo<input id="scheduled-for" type="datetime-local" value={scheduledForInput} min={minimumScheduleInput} onChange={(event) => { setScheduledForInput(event.target.value); setScheduleState("idle"); }} disabled={Boolean(recommendationSchedule)} /></label>
                      <small>A recomendação fica na fila; agendar não significa que a mensagem já foi enviada.</small>
                    </div>
                  )}
                </div>
                <div className="telegram-card">
                  <div className="telegram-top"><span>Prévia no Telegram</span><small>{deliveryMode === "now" ? "envio imediato" : "aguardará o horário"}</small></div>
                  <p>{recommendation.message}</p>
                  <div className="telegram-buttons"><button type="button" onClick={confirmOrder} disabled={!sent || confirmed}>{confirmed ? "✓ Pedido confirmado" : "Confirmar pedido"}</button><button type="button" disabled={!sent || confirmed}>Quero alterar</button><button type="button" disabled={!sent || confirmed}>Hoje não</button></div>
                </div>
                {confirmed ? (
                  <div className="success-card"><span>✓</span><div><strong>Pedido criado</strong><p>{confirmedOrder?.items?.map((item) => item.name).join(" + ") || selectedMenu.map((item) => item.name).join(" + ") || selected.habitualOrder} · {money.format((confirmedOrder?.totalCents ?? recommendation.totalCents ?? 0) / 100)}</p></div></div>
                ) : deliveryMode === "scheduled" ? (
                  recommendationSchedule ? (
                    <div className="schedule-confirmation"><span>◷</span><div><strong>Disparo agendado</strong><p>{formatScheduleDate(recommendationSchedule.scheduledFor)} · aguardando envio</p></div><b>Agendada</b></div>
                  ) : (
                    <button className="send-button full" type="button" onClick={scheduleTelegramMessage} disabled={scheduleState === "saving" || recommendation.actionType === "NO_ACTION"}>{recommendation.actionType === "NO_ACTION" ? "Nenhum disparo recomendado" : scheduleState === "saving" ? <><span className="spinner" /> Salvando agendamento…</> : "Aprovar e agendar no Telegram"}</button>
                  )
                ) : (
                  <button className="send-button full" type="button" onClick={sendToTelegram} disabled={sent || Boolean(recommendationSchedule) || recommendation.actionType === "NO_ACTION"}>{recommendation.actionType === "NO_ACTION" ? "Nenhum envio recomendado" : sent ? "✓ Mensagem enviada" : "Aprovar e enviar agora"}</button>
                )}
                {schedules.length > 0 && (
                  <div className="schedule-queue">
                    <div><p className="eyebrow">Fila de disparos</p><span>{schedules.filter((item) => item.status === "SCHEDULED").length} aguardando</span></div>
                    {schedules.slice(0, 3).map((schedule) => (
                      <article key={schedule.id}><i className={schedulePresentation(schedule).className} /><p><strong>{formatScheduleDate(schedule.scheduledFor)}</strong><span>{schedule.recommendationId}</span></p><b>{schedulePresentation(schedule).label}</b></article>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </>
        )}

        {tab === "customers" && (
          <section className="customer-browser">
            <div className="customer-grid-list">{customers.map((customer) => <button key={customer.id} type="button" className={selected.id === customer.id ? "active" : ""} onClick={() => selectCustomer(customer.id)}><span className="avatar">{customer.initials}</span><div><strong>{customer.name}</strong><small>{customer.orders} pedidos · score {customer.score}</small></div><span>›</span></button>)}</div>
            <div className="customer-detail panel"><div className="customer-hero"><span className="avatar large">{selected.initials}</span><div><p className="eyebrow">Memória verificável</p><h2>{selected.name}</h2><small>{selected.id}</small></div></div><div className="memory-fact"><span>Padrão derivado</span><strong>{selected.regularity}</strong><small>Calculado a partir do histórico de pedidos</small></div><div className="timeline"><Timeline title="Pedido realizado" detail={selected.habitualOrder} time={selected.lastOrder} /><Timeline title="Preferência confirmada" detail={`Pagamento por ${selected.payment}`} time="há 21 dias" /><Timeline title="Endereço utilizado" detail={selected.address} time="há 28 dias" /></div></div>
          </section>
        )}

        {tab === "menu" && (
          <section><div className="scope-banner"><span>∞</span><div><strong>Disponibilidade infinita no protótipo</strong><p>Todo item do cardápio pode ser recomendado. Controle de estoque entra no backlog evolutivo.</p></div></div><div className="menu-grid">{menu.map((item) => <article key={item.id}><span className="menu-category">{item.category}</span><h2>{item.name}</h2><p>{item.description}</p><footer><strong>{money.format(item.price)}</strong><small>{item.id}</small></footer></article>)}</div></section>
        )}

        {tab === "audit" && (
          <section className="audit-layout"><div className="panel audit-panel"><div className="panel-title"><div><p className="eyebrow">Rastreabilidade</p><h2>Eventos da demonstração</h2></div><span>{audit.length} eventos</span></div><div className="audit-list">{audit.map((event, index) => <div key={`${event.time}-${index}`}><time>{event.time}</time><i /><p><strong>{event.title}</strong><span>{event.detail}</span></p></div>)}</div></div><aside className="audit-explainer"><span>↗</span><h2>Cada decisão deixa um rastro.</h2><p>Score, evidências, resposta da IA, mensagem enviada e reação do cliente ficam conectados pelo mesmo identificador.</p><ul><li>Fatos não viram inferências</li><li>Preços vêm do cardápio</li><li>A IA pode escolher não agir</li><li>Resultados são dados sintéticos</li></ul></aside></section>
        )}
      </section>
    </main>
  );
}

function NavButton({ active, label, icon, onClick }: { active: boolean; label: string; icon: string; onClick: () => void }) {
  return <button type="button" className={active ? "active" : ""} onClick={onClick}><span>{icon}</span>{label}</button>;
}

function Metric({ value, label, note, accent = false }: { value: string; label: string; note: string; accent?: boolean }) {
  return <article className={accent ? "accent" : ""}><span>{label}</span><strong>{value}</strong><small>{note}</small></article>;
}

function Timeline({ title, detail, time }: { title: string; detail: string; time: string }) {
  return <div><i /><p><strong>{title}</strong><span>{detail}</span></p><time>{time}</time></div>;
}
