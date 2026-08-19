# Arquitetura do protótipo

## Visão geral

```mermaid
flowchart LR
  C[Cliente no Telegram] -->|mensagem / callback| WH[Webhook Telegram]
  WH --> CH[Adaptador de canal]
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
  SAFE --> SEND[Envio aprovado]
  SEND --> C
  C -->|confirmar / alterar / recusar| WH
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
  participant Console
  participant API as /api/telegram/send
  participant TG as Telegram Bot API
  participant Cliente
  participant WH as /api/telegram/webhook

  Console->>API: recomendação aprovada
  API->>TG: sendMessage + teclado inline
  TG->>Cliente: mensagem
  Cliente->>TG: callback confirm/alter/decline
  TG->>WH: update + secret token
  WH->>TG: answerCallbackQuery
```

Ao confirmar, o identificador derivado `order-from-{recommendationId}` torna a criação do pedido idempotente. O mesmo ciclo persiste os eventos de aceite/confirmação, a auditoria e o vínculo `resultOrderId` na recomendação.

O endpoint de envio usa um chat configurado no servidor; o navegador nunca escolhe livremente o destinatário. O webhook pode validar o header secreto, rejeita payloads inválidos e usa uma store de idempotência. A implementação em memória é adequada à demo, mas deve ser substituída por uma reserva durável antes de produção.

Sem token ou chat configurado, o envio retorna um resultado simulado em vez de fingir entrega real.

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
| `audit_events` | Rastro operacional independente |

Não existem tabelas de estoque ou consentimento no escopo atual.

## Modos operacionais

| Dependências disponíveis | Comportamento |
| --- | --- |
| OpenAI + Telegram | NBA real e entrega real |
| OpenAI sem Telegram | NBA real e simulador de canal |
| Sem OpenAI com Telegram | Fallback identificado e entrega somente após aprovação |
| Sem ambas | Jornada inteira demonstrável, com os dois estados sinalizados |

## Fronteiras para produção

Antes de operar com dados reais, o projeto precisa de consentimento, preferências e supressão de contato; política de retenção; isolamento por estabelecimento; autenticação e autorização; idempotência persistente; jobs e retries; limites por canal; métricas de custo e conversão; e integração com disponibilidade real de produtos.
