# 0028 — A qualidade vista vira registro

Status: aceito
Registro: 2026-12-14

## Contexto

A telemetria do janja-share (ADR 0004) vive entre as abas: quem assiste relata a quem compartilha, e o relato existe enquanto a Sala está aberta. Isso serve para o governador e para o "Como chega", mas não deixa responder perguntas sobre o produto: como as Telas chegam numa noite cheia, se a conexão direta (ADR 0027) entrega melhor ou pior que o SFU, se uma mudança melhorou alguma coisa. Fora das abas, o servidor só tinha os logs do LiveKit, que não dizem nada sobre fps, travadas ou atraso.

E, com a conexão direta, nem o relato dizia a verdade: quem assiste lia a assinatura no SFU, pausada, e mandava números vazios.

## Decisão

- **Quem assiste mede o caminho que leva a imagem.** Com a Tela chegando direto, a amostra de cada segundo sai do receiver da conexão direta, com base própria, e não da assinatura pausada no SFU. O relato vai marcado como direto e continua em pausa para o governador. Assim o "Como chega" mostra os números da rota direta.
- **Cada minuto visto vira uma linha anônima no servidor.** Por Tela e por caminho (`sfu` ou `direta`), quem assiste resume o minuto: fps (p50 e p5), espera no buffer (p50 e p95), travadas (pela contagem do navegador) e quanto somaram, perda média, bitrate, altura, RTT, codec, decoder por hardware, protocolo, Pessoas e Telas na Sala, navegador e se é celular. O resumo vai por `POST /api/qualidade` e sai no log do app como `[Qualidade] {...}`.
- **Só conta o segundo visto.** Aba à vista e Tela chegando: a Tela pausada no SFU porque está fora de vista (ADR 0022) não entra, a que chega direto entra, e a primeira leitura de cada caminho, sem taxa, fica de fora. Um minuto com menos de 5 segundos vistos não vira linha.
- **Sem nome, sem Sala e sem endereço.** A sessão é um sorteio da aba, que agrupa os minutos de uma mesma ida à Sala, e o servidor só passa valores de uma lista fechada, com tetos. Ao sair (fechar a aba ou sair da Sala) o minuto em curso vai junto, por `sendBeacon`.

## Consequências

- O log do app passa a ser a série histórica da qualidade vista, comparável entre os dois caminhos e antes e depois de cada mudança. É uma linha por minuto por Tela vista: numa noite comum, algumas centenas.
- "Espera no buffer" é o atraso que o navegador segura para alisar a rede, não o atraso de vidro a vidro. Somada à metade do RTT, dá uma ideia do atraso de rede, sem contar codificação e exibição.
- O resumo é do lado de quem assiste. O de quem compartilha (encoder, limitação) continua só na aba.
