# Memória de Balcão

> O comércio lembra. O cliente só confirma.

Protótipo de uma memória de relacionamento para pequenos estabelecimentos. A aplicação transforma conversas e pedidos em um perfil unificado e em eventos auditáveis, prioriza os clientes com maior engajamento e usa IA para escolher a próxima melhor ação (NBA). A demonstração usa uma pizzaria fictícia e Telegram como canal.

## O que o MVP demonstra

1. Uma base sintética reúne 12 clientes, 48 pedidos e 18 itens de cardápio.
2. Um score determinístico e explicável ordena os clientes.
3. O estabelecimento escolhe um `Top N`, limitando quantos perfis serão enviados à IA e, portanto, o custo da análise.
4. A OpenAI escolhe uma ação entre repetir pedido, recomendar item, reengajar ou não agir.
5. IDs retornados pela IA são validados contra pedidos, eventos e cardápio canônicos. A mensagem final usa nomes e preços do sistema, não texto livre do modelo.
6. A recomendação pode ser enviada agora ou agendada para a janela habitual do cliente.
7. O Telegram entrega a mensagem com botões de confirmar, alterar ou recusar.

O dashboard é a superfície de demonstração; a funcionalidade central é o ciclo memória → priorização → decisão por IA → contato no canal → resposta do cliente.

## Escopo

| Incluído no protótipo | Backlog evolutivo |
| --- | --- |
| Perfis, identidades de canal, eventos e histórico de pedidos | Controle de estoque |
| Cardápio com disponibilidade infinita | Gestão de consentimento e preferências de contato |
| Score de engajamento determinístico | WhatsApp e outros canais |
| Seleção Top N para controle de custo | Multiestabelecimento e isolamento por tenant |
| NBA pela OpenAI com saída estruturada | Campanhas, experimentos e mensuração de uplift |
| Agendamento da recomendação e dispatcher protegido | Orquestração distribuída, retries e dead-letter queue |
| Telegram real ou simulador integrado | Idempotência durável do webhook em produção |
| Dados exclusivamente sintéticos | Dados reais e políticas de retenção |

Não há lógica implícita de estoque ou consentimento neste MVP. Um item ativo do cardápio é tratado como sempre disponível.

## Arquitetura em uma frase

O score seleciona deterministicamente a coorte; a IA decide a NBA somente dentro dessa coorte; validadores e um compositor seguro convertem a decisão em uma mensagem baseada em dados canônicos antes do envio ao Telegram.

Veja [ARCHITECTURE.md](./ARCHITECTURE.md) para o desenho técnico e [DEMO_SCRIPT.md](./DEMO_SCRIPT.md) para o roteiro de apresentação.

## Tecnologias

- React 19, TypeScript e vinext
- Cloudflare Workers/Sites, D1 e Drizzle ORM
- OpenAI Responses API com JSON Schema estrito
- Telegram Bot API via `fetch`, sem SDK adicional
- Node.js `>= 22.13.0`

## Execução local

1. Instale as dependências.

   ```bash
   npm install
   ```

2. Crie o arquivo de ambiente sem versionar segredos.

   ```powershell
   Copy-Item .env.example .env
   ```

3. Preencha ao menos `OPENAI_API_KEY` para usar a NBA real. Sem a chave, a API devolve uma contingência determinística identificada como `fallback`, mantendo a demo navegável. Não cole chaves no chat, não use prefixo `NEXT_PUBLIC_` e não versione o `.env`.

4. Aplique a migration D1 local (uma vez, e novamente quando houver novas migrations).

   ```bash
   npm run db:migrate:local
   ```

5. Inicie o servidor.

   macOS/Linux:

   ```bash
   npm run dev
   ```

   PowerShell:

   ```powershell
   $env:WRANGLER_LOG_PATH = ".wrangler/wrangler.log"
   npx vinext dev
   ```

6. Abra `http://localhost:3000`.

## Variáveis de ambiente

| Variável | Obrigatória | Finalidade |
| --- | --- | --- |
| `OPENAI_API_KEY` | Para NBA real | Chave usada somente no servidor |
| `OPENAI_MODEL` | Não | Modelo da Responses API; padrão `gpt-5.4-mini` |
| `TELEGRAM_BOT_TOKEN` | Para Telegram real | Token fornecido pelo BotFather |
| `TELEGRAM_BOT_USERNAME` | Não | Username sem `@`, usado para montar o deep link da demo |
| `TELEGRAM_DEMO_CHAT_ID` | Não | Fallback; o caminho principal vincula o chat por `/start demo_herman` |
| `TELEGRAM_WEBHOOK_SECRET` | Para modo webhook | Valida `X-Telegram-Bot-Api-Secret-Token` |
| `TELEGRAM_SETUP_SECRET` | Para usar `/api/telegram/setup` | Protege criação e remoção do webhook |
| `TELEGRAM_UPDATE_MODE` | Não | `polling` (padrão privado) ou `webhook` |
| `TELEGRAM_WEBHOOK_URL` | Uma das duas no modo webhook | URL HTTPS completa do webhook |
| `APP_BASE_URL` | Uma das duas no modo webhook | Origem pública usada para derivar o webhook |
| `SCHEDULER_SECRET` | Para executar agendamentos | Protege `POST /api/schedules/dispatch` |

Nunca prefixe essas variáveis com `NEXT_PUBLIC_`.

O `.env` vale apenas para execução local. Na aplicação publicada, cadastre os mesmos valores como secrets/variáveis **server-side** no ambiente de hospedagem e publique uma nova versão; o arquivo local não é enviado automaticamente.

O build local pode criar `dist/server/.dev.vars` para a prévia. Esse arquivo contém valores locais e deve ser excluído do pacote de publicação; injete secrets no runtime hospedado, nunca no artefato ou no repositório.

## OpenAI: habilitar a NBA real de ponta a ponta

O código já chama `POST /v1/responses`, usa o modelo configurado em `OPENAI_MODEL`, envia um JSON Schema estrito em `text.format`, desabilita armazenamento com `store: false` e registra IDs de resposta e uso de tokens. O padrão atual, `gpt-5.4-mini`, suporta Responses API e Structured Outputs segundo a [documentação oficial do modelo](https://developers.openai.com/api/docs/models/gpt-5.4-mini).

Para sair do fallback:

1. Crie uma chave de projeto no painel da OpenAI e confirme que o projeto tem faturamento/créditos, limites disponíveis e acesso ao modelo escolhido. Guarde a chave somente como secret do servidor; a [documentação oficial de início rápido](https://developers.openai.com/api/docs/quickstart) mostra o uso de `OPENAI_API_KEY`.
2. No ambiente local, defina `OPENAI_API_KEY` e, opcionalmente, `OPENAI_MODEL=gpt-5.4-mini` no `.env`. No ambiente publicado, configure os mesmos valores no runtime da hospedagem e republique.
3. Execute a análise pelo dashboard publicado autenticado ou faça um smoke test no servidor local:

   ```powershell
   $baseUrl = "http://localhost:3000"
   $body = @{ topN = 1 } | ConvertTo-Json
   $result = Invoke-RestMethod -Method Post -Uri "$baseUrl/api/nba" -ContentType "application/json" -Body $body
   $result | Select-Object mode, model, usage, persistence
   ```

4. Considere a integração real somente quando `mode` for `openai`, a recomendação individual também estiver marcada como `openai`, houver uso de tokens e `persistence` for `d1`. `fallback` significa chave ausente ou falha de transporte/API; não é uma decisão da OpenAI.

Uma resposta inválida recebe uma única tentativa de reparo. Structured Outputs restringe a forma, mas o servidor ainda valida cliente, pedido, produtos e eventos e recompõe a mensagem com dados canônicos. Consulte também o [guia oficial de Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

## Configuração do Telegram

Use uma conta pessoal de teste e os dados sintéticos da demo. O MVP ainda não possui consentimento para clientes reais.

### Restrição da publicação privada

O Site de demonstração atual é privado e exige autenticação do proprietário. Chamadas server-to-server de saída para a Bot API funcionam, mas o Telegram **não consegue atravessar esse gate para entregar um webhook**. Portanto, nunca registre a URL privada atual como webhook. Há duas topologias válidas:

- **A — painel privado + polling (adotada pelo protótipo):** um Cron Trigger server-side executa `getUpdates`, processa mensagens/callbacks e persiste o cursor no D1. Nenhum endpoint de entrada precisa ficar público.
- **B — webhook público separado:** mantenha o painel privado e publique um Worker/serviço de ingresso acessível pelo Telegram; alternativamente, publique o site e adicione autenticação própria ao painel e a todas as APIs. O webhook continua protegido por `TELEGRAM_WEBHOOK_SECRET`.

Polling e webhook são mutuamente exclusivos na Bot API. A [FAQ oficial do Telegram](https://core.telegram.org/bots/faq#how-do-i-get-updates) confirma que `getUpdates` não funciona enquanto houver webhook ativo.

### Passos comuns

1. No Telegram, fale com o [@BotFather](https://t.me/BotFather), execute `/newbot` e guarde o token recebido. Quem possui esse token controla o bot; não o cole no chat, no código ou no histórico do Git. A [introdução oficial a bots](https://core.telegram.org/bots) descreve essa criação.
2. Defina `TELEGRAM_BOT_TOKEN` e `TELEGRAM_BOT_USERNAME` no ambiente do servidor.
3. Gere dois segredos aleatórios. O segredo de webhook precisa ter de 1 a 256 caracteres e usar apenas `A-Z`, `a-z`, `0-9`, `_` e `-`:

   ```powershell
   $env:TELEGRAM_WEBHOOK_SECRET = ([guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N"))
   $env:TELEGRAM_SETUP_SECRET = ([guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N"))
   ```

4. Gere também `SCHEDULER_SECRET`, usado pelo teste manual de polling e pelo dispatcher:

   ```powershell
   $env:SCHEDULER_SECRET = ([guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N"))
   ```

5. Abra `https://t.me/<bot_username>?start=demo_herman` e pressione **Start**. O deep link entrega `/start demo_herman`; bots não podem iniciar conversas com usuários. Veja [deep linking](https://core.telegram.org/bots/features#deep-linking).

### Opção A — polling no Site privado

1. Configure `TELEGRAM_UPDATE_MODE=polling` e não configure `TELEGRAM_WEBHOOK_URL`. Se o bot já tinha webhook, remova-o diretamente pela Bot API antes de ativar o polling:

   ```powershell
   $deleteWebhookUri = "https://api.telegram.org/bot$($env:TELEGRAM_BOT_TOKEN)/deleteWebhook"
   Invoke-RestMethod -Method Post -Uri $deleteWebhookUri -ContentType "application/json" -Body '{"drop_pending_updates":false}'
   ```

2. Cadastre `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `SCHEDULER_SECRET` e, opcionalmente como fallback da demo, `TELEGRAM_DEMO_CHAT_ID` no runtime publicado.
3. Ative o Cron Trigger `* * * * *`. O handler `scheduled()` executa primeiro o polling e depois o dispatcher de agendas vencidas. Cron Triggers exigem um handler e configuração de trigger; veja a [documentação oficial do Cloudflare Workers](https://developers.cloudflare.com/workers/configuration/cron-triggers/).
4. Para testar o contrato manualmente, rode a aplicação local com os mesmos secrets e, depois de pressionar **Start**, chame:

   ```powershell
   $baseUrl = "http://localhost:3000"
   $headers = @{ Authorization = "Bearer $env:SCHEDULER_SECRET" }
   Invoke-RestMethod -Method Post -Uri "$baseUrl/api/telegram/poll" -Headers $headers
   ```

   O resultado esperado é `ok: true`, `configured: true`, `processed` maior que zero na primeira coleta e `lastUpdateId` preenchido. Uma nova execução sem mensagens deve ser idempotente. O `/start demo_herman` vincula o chat ao cliente sintético no D1, permitindo o envio proativo sem copiar o chat ID manualmente.
5. No ambiente privado publicado, pressione **Start** e aguarde o Cron responder no próprio Telegram. Abra `APP_BASE_URL/api/telegram/status` no navegador já autenticado; `updateMode=polling` e URL de webhook vazia são o estado correto. Chamadas PowerShell anônimas não atravessam o gate owner-only.
6. Execute uma NBA, agende/envie a recomendação e confirme no botão do Telegram. O próximo ciclo de polling processa o callback e persiste a confirmação.

### Opção B — webhook em origem pública

1. Publique uma origem HTTPS realmente acessível pelo Telegram. Não use a URL owner-only. Se o site inteiro for público, proteja o painel, `/api/nba`, envio, agendamento, setup e demais rotas com autenticação/autorização próprias.
2. Configure `TELEGRAM_UPDATE_MODE=webhook`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_SETUP_SECRET` e `APP_BASE_URL` com a origem pública. Como alternativa, use `TELEGRAM_WEBHOOK_URL=https://.../api/telegram/webhook`; a URL explícita tem precedência.
3. Registre o webhook:

   ```powershell
   $headers = @{ "x-telegram-setup-secret" = $env:TELEGRAM_SETUP_SECRET }
   Invoke-RestMethod -Method Post -Uri "$env:APP_BASE_URL/api/telegram/setup" -Headers $headers -ContentType "application/json" -Body "{}"
   ```

4. Consulte `GET /api/telegram/status` e confirme URL, updates pendentes e ausência de erro. O endpoint de setup aceita também `Authorization: Bearer ...`.

Quando token ou chat não estão configurados, `POST /api/telegram/send` retorna `simulated: true`; a interface sinaliza claramente que continuou no simulador.

Na opção B, o `TELEGRAM_WEBHOOK_SECRET` é enviado ao Telegram no `setWebhook` e validado em `X-Telegram-Bot-Api-Secret-Token`, conforme a [Bot API](https://core.telegram.org/bots/api#setwebhook). Nunca deixe esse segredo vazio em uma origem pública.

## Agendamento e dispatcher

Agendar e executar são etapas diferentes: o dashboard persiste a mensagem e o instante escolhido; o Cron Trigger server-side entrega apenas itens vencidos. Na topologia privada adotada, o `scheduled()` roda a cada minuto dentro do Worker e não precisa atravessar o gate HTTP do Site. O mesmo ciclo coleta updates do Telegram e chama o dispatcher.

Para teste manual local ou para uma origem pública devidamente protegida, invoque:

```powershell
$baseUrl = "http://localhost:3000"
$headers = @{ Authorization = "Bearer $env:SCHEDULER_SECRET" }
Invoke-RestMethod -Method Post -Uri "$baseUrl/api/schedules/dispatch" -Headers $headers
```

Um cron externo comum não consegue chamar a URL owner-only sem autenticação do Site; use o Cron Trigger nativo ou um Worker público separado. Sem o trigger ativo, o agendamento fica salvo, mas não dispara sozinho. Não exponha `SCHEDULER_SECRET` no navegador. O dispatcher deve ser idempotente, processar somente agendas devidas e registrar `SENT` ou `FAILED`; retries, backoff e dead-letter queue permanecem backlog de produção.

## APIs principais

| Método e rota | Responsabilidade |
| --- | --- |
| `POST /api/nba` | Valida `topN`, seleciona a coorte e gera uma NBA por cliente com concorrência limitada |
| `POST /api/orders/confirm` | Confirma a recomendação de forma idempotente e cria pedido, eventos e auditoria |
| `POST /api/telegram/send` | Aprova e envia a recomendação ou ativa o modo simulado |
| `POST /api/telegram/poll` | Coleta e processa updates no modo privado; requer `SCHEDULER_SECRET` |
| `POST /api/telegram/webhook` | Recebe mensagens e callbacks com validação de segredo e idempotência |
| `GET /api/telegram/status` | Consulta identidade do bot e estado do webhook |
| `POST`/`DELETE /api/telegram/setup` | Registra ou remove o webhook; requer segredo de setup |
| `POST /api/schedules` | Persiste recomendação, destino lógico e horário de disparo |
| `GET /api/schedules` | Lista os agendamentos da demo |
| `POST /api/schedules/dispatch` | Entrega agendas vencidas; requer `SCHEDULER_SECRET` |

## Qualidade

Em PowerShell, rode:

```powershell
$env:WRANGLER_LOG_PATH = ".wrangler/wrangler.log"
npx vinext build
node --test tests/rendered-html.test.mjs tests/mvp-contracts.test.mjs tests/integration-readiness.test.mjs
```

Os testes verificam renderização server-side, limites do `Top N`, contingência sem consumo de tokens, simulação do Telegram e contratos de segurança das integrações.

## Decisões de segurança do protótipo

- O conteúdo vindo do modelo é tratado como não confiável.
- Structured Outputs não substitui validação: todo ID é conferido contra o contexto enviado.
- A mensagem ao cliente é recomposta a partir do cardápio canônico.
- `NO_ACTION` não produz mensagem.
- Um resultado inválido recebe no máximo uma tentativa de reparo.
- Chaves e tokens ficam exclusivamente no servidor.
- Setup do webhook e dispatcher são protegidos por segredos distintos.
- Todos os clientes, endereços, usuários e pedidos da demo são fictícios.

## Limitações conhecidas

- O webhook ainda deve receber endurecimento para produção, incluindo idempotência durável de updates, observabilidade e estratégia de retry.
- `TELEGRAM_DEMO_CHAT_ID` permanece como fallback; o caminho principal vincula o chat no D1 ao processar `/start demo_herman`.
- `demo_herman` é um atalho público para dados sintéticos, não uma credencial. Um vínculo real precisa de payload assinado, uso único, expiração e verificação de identidade/tenant.
- `/api/telegram/send` relê mensagem, cliente e destino canônicos no D1 e ignora texto livre do navegador; antes de abrir o painel ao público, ainda deve receber autenticação/autorização explícita por estabelecimento.
- O Cron Trigger precisa estar ativo no ambiente implantado; persistir uma agenda não cria um trigger por si só.
- O dispatcher da demo pode concluir uma agenda como envio simulado quando token/chat faltam; valide o campo/registro `simulated` antes de afirmar entrega real.
- Uma falha fica em `FAILED` e um processo interrompido após o claim pode ficar em `SENDING`; requeue, lease expirável e retries automáticos são backlog.
- O protótipo não implementa consentimento; portanto, não deve ser usado com clientes reais ou disparos reais sem essa camada.
- O cardápio não representa disponibilidade operacional.
- Alteração de pedido e recusa já têm respostas de demonstração no Telegram, mas ainda não formam um fluxo operacional completo.

## Uso no hackathon

Este repositório contém o trabalho novo do protótipo: modelo de memória, score, motor NBA, validações, integração Telegram e console de demonstração. Antes da submissão, confirme que o repositório está público, que a demo publicada está acessível e que nenhum segredo ou dado real foi versionado.
