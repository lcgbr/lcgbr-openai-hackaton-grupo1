# Roteiro de demonstração

## Preparação

- Abra a tela em `Oportunidades` e clique em `Reiniciar demo`.
- Deixe `Top 5` selecionado.
- Confirme que `OPENAI_API_KEY` está disponível no runtime publicado e execute uma análise curta. Só anuncie IA real quando `mode=openai`, houver tokens e a persistência estiver em D1.
- Para Telegram real no Site privado, confirme que não existe webhook, que o Cron Trigger de um minuto está ativo e que `TELEGRAM_BOT_TOKEN` e `SCHEDULER_SECRET` estão no runtime.
- Abra `https://t.me/<bot_username>?start=demo_herman`, pressione **Start** e aguarde a resposta do Cron. Teste `POST /api/telegram/poll` com `SCHEDULER_SECRET` apenas no servidor local ou em uma origem acessível; chamadas anônimas não atravessam o gate owner-only.
- Valide `GET /api/telegram/status`; no modo polling, `webhook.url` vazio é o resultado correto.
- Crie um agendamento curto de ensaio e confirme que o Cron muda o status para enviado. Persistir a agenda sem trigger ativo não prova disparo.
- Mantenha o simulador como contingência explícita. Não descreva um resultado simulado como entrega real.

## Demo ao vivo — 3 minutos

### 0:00–0:20 — Problema

> “Uma pizzaria de bairro já conhece o cliente, mas os canais digitais esquecem tudo. Toda sexta o Herman repete endereço, pagamento e o mesmo pedido. A Memória de Balcão devolve essa continuidade ao estabelecimento.”

Mostre rapidamente que a base é sintética e que o cardápio tem disponibilidade infinita no protótipo.

### 0:20–0:55 — Memória, não apenas chat

Abra `Clientes` e selecione Herman.

> “Nós separamos perfil e eventos: endereço e preferência são fatos com origem; mensagens e pedidos formam uma linha do tempo. O padrão de quatro sextas consecutivas é derivado do histórico, não inventado pela IA.”

Volte para `Oportunidades`.

### 0:55–1:25 — Controle de custo com Top N

Mostre o score e a fórmula.

> “A base pode ter milhares de clientes. Primeiro, um score determinístico e auditável mede recência, frequência, regularidade, interação e valor. O estabelecimento escolhe o Top N. Só essa coorte consome tokens.”

Altere `Top N` entre 3 e 5 para tornar o controle visível e volte para 5.

### 1:25–2:05 — NBA escolhida pela IA

Clique em `Analisar com IA`.

> “Agora a OpenAI analisa a memória dos cinco clientes e pode repetir um pedido, recomendar um complemento, reengajar ou decidir não agir. A resposta segue um JSON Schema estrito e todos os IDs são validados.”

Quando aparecer a recomendação, aponte o selo da fonte e as evidências.

> “A IA decide a ação. O texto final, nomes e preços são recompostos pelo servidor a partir do cardápio canônico.”

### 2:05–2:25 — Horário certo, não apenas mensagem certa

Escolha `Agendar no Telegram` e mostre a sugestão baseada no padrão de sextas à noite.

> “A NBA define o que fazer; o histórico também sugere quando abordar. A pizzaria mantém o controle e pode aceitar ou ajustar o horário antes de agendar.”

Para uma prova ao vivo, use um horário de cinco a seis minutos à frente (mínimo aceito pela interface). Para a narrativa principal, mantenha a próxima sexta no horário sugerido.

### 2:25–2:50 — Fechamento no Telegram

Quando o Cron disparar, mostre a mensagem no aparelho e toque em `Confirmar pedido`. O callback será coletado no próximo polling.

> “O cliente não redigita nada: apenas confirma. Endereço, preferência e pedido já estavam na memória. O polling privado devolve a reação como um novo evento ligado à recomendação.”

Se o Telegram estiver simulado, diga: “O transporte real não está configurado nesta máquina; a interface sinaliza a contingência e preserva a mesma jornada.”

### 2:50–3:00 — Evidência e valor

Abra `Auditoria`.

> “Score, coorte, decisão, mensagem e resposta deixam um rastro. Para o estabelecimento isso significa mais recorrência, fidelidade e ticket médio, com relacionamento próprio e custo de IA controlado.”

Feche com:

> “Não é um chatbot genérico nem um dashboard: é uma camada de memória e decisão que transforma cada conversa no próximo atendimento melhor.”

## Corte de 60 segundos para o vídeo de submissão

- **0–10 s:** problema da repetição e promessa “o comércio lembra”.
- **10–22 s:** perfil de Herman e quatro sextas consecutivas.
- **22–34 s:** score determinístico e seletor Top N.
- **34–47 s:** clique na NBA, selo OpenAI e evidências.
- **47–53 s:** horário sugerido e agenda persistida.
- **53–58 s:** Telegram e confirmação em um toque.
- **58–60 s:** auditoria e resultado de negócio.

## Plano de contingência

- **OpenAI indisponível:** mostre o selo `Demo`/fallback e explique que a contingência está identificada. Não atribua a decisão ao modelo.
- **Telegram indisponível:** use o simulador e a notificação visível.
- **Cron inativo:** use o dispatcher manual autenticado e explique que o trigger é o componente periódico do deploy; não diga que a agenda disparou sozinha.
- **Site privado:** não tente registrar sua URL como webhook. Use polling por Cron Trigger; webhook exige uma origem pública separada.
- **Rede lenta:** deixe uma execução válida pronta e use `Reiniciar demo` apenas se houver tempo.
- **Pergunta sobre estoque ou consentimento:** responda que ambos foram conscientemente retirados do MVP; cardápio é disponibilidade infinita e nenhum dado real deve ser usado antes da camada de consentimento.

## Respostas curtas para perguntas prováveis

- **Por que não enviar toda a base à IA?** O score Top N controla custo, latência e pressão no canal.
- **O score também é IA?** Não. É determinístico, versionado e explicável; a IA escolhe a ação depois do recorte.
- **Como evitam alucinação de preço?** Validamos IDs e recompomos a mensagem com o cardápio canônico.
- **A IA pode decidir não enviar?** Sim, `NO_ACTION` é uma saída válida e não gera mensagem.
- **Por que Telegram?** Permite provar rapidamente transporte real, identidade de canal e callbacks; o adaptador pode ser trocado por WhatsApp depois.
- **Por que polling e não webhook nesta demo?** O painel publicado é owner-only. O Cron coleta updates sem abrir o dashboard para a internet; em produção, podemos separar um ingresso público de webhook.
- **O que dispara a agenda?** Um Cron Trigger de um minuto consulta agendas vencidas e registra o resultado do envio; salvar o horário, sozinho, não executa nada.
- **Os dados são reais?** Não. Todos os perfis, endereços, usuários e pedidos são sintéticos.
