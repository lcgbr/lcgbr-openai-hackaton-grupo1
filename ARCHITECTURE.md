# Arquitetura do protótipo

## Visão geral

```mermaid
flowchart LR
  C[Cliente no Telegram] -->|update| TG[Telegram Bot API]
  TG -->|getUpdates a cada minuto| POLL[Polling server-side]
  POLL --> CH[Adaptador de canal]
  CH --> MEM[(Memória: perfil + eventos + pedidos)]

  O[Estabelecimento] --> UI[Console da demo]
  UI --> SCORE[Score determinístico]
  MEM --> SCORE
  SCORE -->|Top N| NBA[Motor NBA OpenAI]
  MEM --> NBA
  MENU[(Cardápio canônico)] --> NBA
  NBA --> VAL[Schema + validação de referências]
  VAL --> SAFE[Compositor seguro]
  MENU --> SAFE
  SAFE --> SCH[Envio agora ou agenda]
  SCH --> CRON[Cron Trigger / dispatcher]
  CRON --> SEND[Envio aprovado]
  SEND --> C
  C -->|confirmar / alterar / recusar| TG
```

A separação mais importante é intencional: o algoritmo determinístico decide **quem** pode consumir análise; a IA decide **qual ação** faz sentido apenas para cada cliente selecionado.

## Memória de cliente

O desenho segue a separação comum em CDPs:

- **Perfil:** fatos relativamente estáveis, como nome, endereço, aniversário, preferência alimentar e meio de pagamento. Cada fato guarda origem, confiança, caráter explícito e estado.
- **Eventos:** ocorrências imutáveis e datadas, como mensagem recebida, pedido realizado, recomendação exibida e resposta do cliente.
- **Identidade de canal:** liga um identificador externo do Telegram a um cliente interno.
- **Pedidos:** entidade de negócio ligada ao cliente e composta por itens com nome e preço históricos.

As fixtures em `lib/data/seed.ts` são determinísticas e sintéticas: 12 clientes, 48 pedidos e 18 itens. `db/schema.ts` modela a persistência em D1/SQLite com Drizzle.

## Score de engajamento

O score `engagement-v1` é calculado no servidor, sem IA, em uma escala de 0 a 100:

| Componente | Peso | Sinal usado |
| --- | ---: | --- |
| Recência | 30% | Dias desde a última atividade |
| Frequência | 25% | Pedidos não cancelados nos últimos 90 dias |
| Regularidade | 20% | Concentração por dia da semana e consistência dos intervalos |
| Interação | 15% | Mensagens e respostas a recomendações nos últimos 60 dias |
| Valor | 10% | Valor acumulado nos últimos 90 dias |

O ranking desempata por atividade mais recente e, por fim, por ID. `Top N` precisa ser um inteiro positivo e nunca pode ultrapassar o total de clientes da demo. Essa etapa reduz custo e latência antes de qualquer chamada à OpenAI.

## Motor de NBA

Para cada cliente no recorte, `/api/nba` constrói um contexto limitado com perfil, score, até oito pedidos recentes, até doze eventos e o cardápio ativo. As análises executam com concorrência limitada.

A IA só pode escolher uma destas ações:

- `REPEAT_ORDER`
- `RECOMMEND_ITEM`
- `REENGAGE`
- `NO_ACTION`

O serviço usa a Responses API com JSON Schema estrito. A saída estruturada ainda é tratada como não confiável e passa por duas validações:

1. forma, tipos, enumerações e campos extras;
2. referências e invariantes de negócio, incluindo cliente, pedido, produtos e eventos existentes.

Uma saída inválida pode receber exatamente uma chamada de reparo. Se continuar inválida, o erro é exposto. O fallback determinístico é reservado a chave ausente ou falha de transporte/API e fica marcado como `deterministic_fallback`; não deve ser apresentado como decisão da OpenAI.

Cada tentativa guarda modelo, response ID e tokens de entrada, saída, cache e raciocínio em metadados de execução. A requisição usa `store: false`. O run persistido agrega tokens e coorte analisada; a recomendação guarda a fonte individual (`openai` ou fallback). Para operação, é importante observar ambos: um modo agregado não deve mascarar fallback parcial.

## Composição segura da mensagem

O modelo retorna um `messageBrief`, mas esse texto não é enviado ao cliente. O compositor final:

- lê nomes e preços do cardápio canônico;
- em repetições, preserva quantidade, customizações e preço efetivamente registrado no pedido citado;
- formata moeda no servidor;
- não cria mensagem para `NO_ACTION`;
- recusa decisões com referências inválidas ou moedas misturadas.

Essa fronteira evita que um preço inventado ou uma instrução embutida nos dados chegue ao Telegram.

## Telegram

O transporte usa a Bot API diretamente via `fetch`.

```mermaid
sequenceDiagram
  participant Cron as Cron Trigger
  participant TG as Telegram Bot API
  participant Poll as Polling + cursor D1
  participant App as Memória de Balcão
  participant Cliente

  Cron->>TG: getUpdates(offset)
  TG-->>Cron: mensagens/callbacks
  Cron->>Poll: reservar update_id e avançar cursor
  Poll->>App: /start, texto ou callback
  App->>TG: answerCallbackQuery / resposta
  Cron->>App: despachar agendas vencidas
  App->>TG: sendMessage + teclado inline
  TG->>Cliente: mensagem
  Cliente->>TG: callback confirm/alter/decline
```

Ao confirmar, o identificador derivado `order-from-{recommendationId}` torna a criação do pedido idempotente. O mesmo ciclo persiste os eventos de aceite/confirmação, a auditoria e o vínculo `resultOrderId` na recomendação.

O endpoint de envio resolve o chat no servidor; o navegador nunca escolhe livremente o destinatário. `/start demo_herman` vincula o chat ao perfil sintético no D1 e `TELEGRAM_DEMO_CHAT_ID` permanece como fallback operacional.

O payload estático `demo_herman` existe somente para a conta sintética do hackathon e não autentica ninguém. Em dados reais, o vínculo deve usar convite assinado e de uso único, expirar rapidamente, conferir o tenant e impedir que um segundo chat substitua silenciosamente uma identidade já verificada.

A publicação atual é owner-only. Esse gate protege o dashboard, mas também impede o Telegram de chamar `/api/telegram/webhook`. Por isso, o caminho implantado usa `getUpdates` em um Cron Trigger, com cursor durável e processamento a cada minuto. Telegram permite polling ou webhook, nunca ambos; qualquer webhook anterior precisa ser removido.

O adaptador de webhook continua disponível para outra topologia: um ingresso HTTPS público separado, validando `X-Telegram-Bot-Api-Secret-Token`, ou um site público cujo painel e APIs recebam autenticação própria. Não se deve registrar a origem privada atual como webhook.

O polling manual e o dispatcher aceitam `Authorization: Bearer SCHEDULER_SECRET` ou `x-scheduler-secret`; o segredo nunca é enviado ao navegador. No caminho automático, `scheduled()` chama os serviços internamente. A deduplicação precisa reservar `update_id`/cursor antes de produzir efeitos e permitir retry controlado em falha.

Sem token ou chat configurado, o envio retorna um resultado simulado em vez de fingir entrega real.

## Agendamento

Uma recomendação aprovada pode ser enviada imediatamente ou persistida com instante UTC, timezone de apresentação, snapshot da mensagem e status operacional. O horário recomendado é derivado do histórico; o estabelecimento continua responsável pela escolha final.

O dispatcher executa a transição de agendas vencidas, envia ao Telegram e registra o resultado. A separação entre **persistir** e **executar** é essencial: sem Cron Trigger ativo, a agenda continua salva, mas nunca é entregue. O trigger atual roda a cada minuto e também executa o polling; cron do Cloudflare usa UTC, enquanto a UI converte `America/Sao_Paulo` para UTC antes de persistir.

No protótipo, falhas ficam visíveis, mas ainda não existe requeue automático; uma interrupção depois do claim também pode deixar uma linha em `SENDING`. Produção exige lease com expiração, retry com backoff, limite de tentativas, dead-letter queue, métricas e uma política explícita para atrasos de cron. Quando o canal não está configurado, a demo registra um envio simulado; a interface deve manter essa distinção visível para não confundi-lo com entrega real.

## Modelo de dados

| Tabela | Papel |
| --- | --- |
| `customers` | Identidade interna e indicador de dado sintético |
| `channel_identities` | Chave externa por canal e chat |
| `profile_facts` | Fatos versionáveis com proveniência e confiança |
| `events` | Linha do tempo auditável |
| `menu_items` | Fonte canônica de nomes, categorias e preços |
| `orders`, `order_items` | Histórico transacional e snapshots de item |
| `engagement_snapshots` | Score, componentes, data e versão |
| `nba_runs` | Modelo, tokens, status e IDs de resposta |
| `recommendations` | Decisão, evidências, mensagem e resultado |
| `message_schedules` | Horário, snapshot, tentativas e estado do disparo |
| `integration_cursors` | Último update do polling processado com sucesso |
| `audit_events` | Rastro operacional independente |

Não existem tabelas de estoque ou consentimento no escopo atual.

## Modos operacionais

| Dependências disponíveis | Comportamento |
| --- | --- |
| OpenAI + Telegram + Cron | NBA real, polling, agenda e entrega real |
| OpenAI sem Telegram | NBA real e simulador de canal |
| Sem OpenAI com Telegram | Fallback identificado e entrega somente após aprovação |
| Sem ambas | Jornada inteira demonstrável, com os dois estados sinalizados |

`TELEGRAM_BOT_TOKEN` sem Cron Trigger permite somente chamadas manuais; não constitui integração reativa de ponta a ponta.

## Fronteiras para produção

Antes de operar com dados reais, o projeto precisa de consentimento, preferências e supressão de contato; política de retenção; isolamento por estabelecimento; autenticação e autorização; outbox e idempotência transacional; jobs e retries; limites por canal; métricas de custo e conversão; e integração com disponibilidade real de produtos.
