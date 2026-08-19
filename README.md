# Memória de Balcão

> O comércio lembra. O cliente só confirma.

Protótipo de uma memória de relacionamento para pequenos estabelecimentos. A aplicação transforma conversas e pedidos em um perfil unificado e em eventos auditáveis, prioriza os clientes com maior engajamento e usa IA para escolher a próxima melhor ação (NBA). A demonstração usa uma pizzaria fictícia e Telegram como canal.

## O que o MVP demonstra

1. Uma base sintética reúne 12 clientes, 48 pedidos e 18 itens de cardápio.
2. Um score determinístico e explicável ordena os clientes.
3. O estabelecimento escolhe um `Top N`, limitando quantos perfis serão enviados à IA e, portanto, o custo da análise.
4. A OpenAI escolhe uma ação entre repetir pedido, recomendar item, reengajar ou não agir.
5. IDs retornados pela IA são validados contra pedidos, eventos e cardápio canônicos. A mensagem final usa nomes e preços do sistema, não texto livre do modelo.
6. A recomendação pode ser enviada ao Telegram com botões de confirmar, alterar ou recusar.

O dashboard é a superfície de demonstração; a funcionalidade central é o ciclo memória → priorização → decisão por IA → contato no canal → resposta do cliente.

## Escopo

| Incluído no protótipo | Backlog evolutivo |
| --- | --- |
| Perfis, identidades de canal, eventos e histórico de pedidos | Controle de estoque |
| Cardápio com disponibilidade infinita | Gestão de consentimento e preferências de contato |
| Score de engajamento determinístico | WhatsApp e outros canais |
| Seleção Top N para controle de custo | Multiestabelecimento e isolamento por tenant |
| NBA pela OpenAI com saída estruturada | Campanhas, experimentos e mensuração de uplift |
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

3. Preencha ao menos `OPENAI_API_KEY` para usar a NBA real. Sem a chave, a API devolve uma contingência determinística identificada como `fallback`, mantendo a demo navegável.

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

5. Abra `http://localhost:3000`.

## Variáveis de ambiente

| Variável | Obrigatória | Finalidade |
| --- | --- | --- |
| `OPENAI_API_KEY` | Para NBA real | Chave usada somente no servidor |
| `OPENAI_MODEL` | Não | Modelo da Responses API; padrão `gpt-5.4-mini` |
| `TELEGRAM_BOT_TOKEN` | Para Telegram real | Token fornecido pelo BotFather |
| `TELEGRAM_DEMO_CHAT_ID` | Para envio proativo da demo | Chat que já iniciou uma conversa com o bot |
| `TELEGRAM_WEBHOOK_SECRET` | Recomendada | Valida `X-Telegram-Bot-Api-Secret-Token` |
| `TELEGRAM_SETUP_SECRET` | Para usar `/api/telegram/setup` | Protege criação e remoção do webhook |
| `TELEGRAM_WEBHOOK_URL` | Uma das duas | URL HTTPS completa do webhook |
| `APP_BASE_URL` | Uma das duas | Origem pública usada para derivar o webhook |

Nunca prefixe essas variáveis com `NEXT_PUBLIC_`.

## Configuração do Telegram

1. Crie o bot no BotFather e configure `TELEGRAM_BOT_TOKEN`.
2. Abra o bot pelo Telegram e envie `/start demo_herman`. Bots não podem iniciar uma conversa antes do primeiro contato do usuário.
3. Configure `TELEGRAM_DEMO_CHAT_ID`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_SETUP_SECRET` e a URL pública.
4. Com a aplicação publicada, registre o webhook:

   ```powershell
   $headers = @{ "x-telegram-setup-secret" = $env:TELEGRAM_SETUP_SECRET }
   Invoke-RestMethod -Method Post -Uri "$env:APP_BASE_URL/api/telegram/setup" -Headers $headers -ContentType "application/json" -Body "{}"
   ```

5. Verifique o bot e o webhook em `GET /api/telegram/status`.

Quando token ou chat não estão configurados, `POST /api/telegram/send` retorna `simulated: true`; a interface sinaliza claramente que continuou no simulador.

## APIs principais

| Método e rota | Responsabilidade |
| --- | --- |
| `POST /api/nba` | Valida `topN`, seleciona a coorte e gera uma NBA por cliente com concorrência limitada |
| `POST /api/orders/confirm` | Confirma a recomendação de forma idempotente e cria pedido, eventos e auditoria |
| `POST /api/telegram/send` | Aprova e envia a recomendação ou ativa o modo simulado |
| `POST /api/telegram/webhook` | Recebe mensagens e callbacks com validação de segredo e idempotência |
| `GET /api/telegram/status` | Consulta identidade do bot e estado do webhook |
| `POST`/`DELETE /api/telegram/setup` | Registra ou remove o webhook; requer segredo de setup |

## Qualidade

Em PowerShell, rode:

```powershell
$env:WRANGLER_LOG_PATH = ".wrangler/wrangler.log"
npx vinext build
node --test tests/rendered-html.test.mjs tests/mvp-contracts.test.mjs
```

Os testes verificam renderização server-side, limites do `Top N`, contingência sem consumo de tokens, simulação do Telegram e contratos de segurança das integrações.

## Decisões de segurança do protótipo

- O conteúdo vindo do modelo é tratado como não confiável.
- Structured Outputs não substitui validação: todo ID é conferido contra o contexto enviado.
- A mensagem ao cliente é recomposta a partir do cardápio canônico.
- `NO_ACTION` não produz mensagem.
- Um resultado inválido recebe no máximo uma tentativa de reparo.
- Chaves e tokens ficam exclusivamente no servidor.
- Todos os clientes, endereços, usuários e pedidos da demo são fictícios.

## Limitações conhecidas

- O webhook ainda deve receber endurecimento para produção, incluindo idempotência durável de updates, observabilidade e estratégia de retry.
- O protótipo não implementa consentimento; portanto, não deve ser usado com clientes reais ou disparos reais sem essa camada.
- O cardápio não representa disponibilidade operacional.
- Alteração de pedido e recusa já têm respostas de demonstração no Telegram, mas ainda não formam um fluxo operacional completo.

## Uso no hackathon

Este repositório contém o trabalho novo do protótipo: modelo de memória, score, motor NBA, validações, integração Telegram e console de demonstração. Antes da submissão, confirme que o repositório está público, que a demo publicada está acessível e que nenhum segredo ou dado real foi versionado.
