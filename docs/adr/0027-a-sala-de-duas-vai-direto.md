# 0027 — A Sala de duas vai direto

Status: aceito
Registro: 2026-12-14

## Contexto

A saída do servidor é o custo do janja-share e o que derruba a qualidade nas noites cheias. O SFU repassa cada Tela a cada espectador, e quando a saída total encosta no limite do link, a perda de pacote sobe para todas as Salas ao mesmo tempo. O pior momento não é uma Sala grande, e sim várias Salas pequenas no ar juntas.

A Sala típica tem duas Pessoas, e nela o SFU só repassa: recebe a Tela de uma e manda para a outra. Medido num mês de uso, o tempo com exatamente duas Pessoas na Sala responde por mais da metade da saída.

O ADR 0022 já para de mandar a Tela que ninguém vê. O que sobra na Sala de duas é a Tela que alguém está vendo, e para essa só tirar o servidor do caminho economiza. O 1:1 por conexão direta é o que o Jitsi e o Meet fazem.

## Decisão

- **Com duas Pessoas na Sala, a Tela vai de um navegador ao outro.** Quem compartilha abre uma `RTCPeerConnection` com a única outra Pessoa e manda por ela a Tela e o som dela, em fluxos separados, como chegam pelo SFU: no mesmo fluxo o navegador segura a imagem para sincronizar com o som, e na bancada isso custou ~120 ms de buffer. A combinação (oferta, resposta, candidatos ICE, `pronto` e `fim`) viaja pelo data channel do LiveKit no tópico `conexao-direta`, endereçada só ao par. Cada lado manda a própria Tela: duas Telas, duas conexões.
- **O SFU continua sendo a verdade da Sala.** Presença, voz, chat, telemetria e a publicação da Tela continuam lá. Quando a imagem chega pela conexão direta, quem assiste avisa (`pronto`) e pausa a assinatura da Tela e do som dela (a mesma pausa do ADR 0022). Quem compartilha tira a faixa do sender do SFU (`replaceTrack(null)`): a publicação segue no ar, sem mudo, e nada sobe para o servidor. Não é `pauseUpstream`, porque esse avisa mudo à Sala e a Tela apareceria pausada.
- **Qualquer coisa fora do combinado volta ao SFU.** Entrar uma terceira Pessoa, a Tela sair do ar, alguém sair, "deixar de ver", a conexão cair (`failed`, ou `disconnected` por 2,5 s) ou a imagem não chegar em 12 s. Quem compartilha devolve a faixa ao sender do SFU, cuja primeira imagem é um quadro-chave, e quem assiste religa a assinatura. O par que falhou espera 5 min antes de tentar de novo; a terceira Pessoa saindo reabre na hora.
- **Só STUN, sem TURN.** Relay seria o próprio servidor carregando a mídia. Quem não fecha direto (NAT simétrico, UDP bloqueado) fica no SFU, como sempre esteve. Os servidores STUN são públicos.
- **A conexão direta segue a publicação.** Trocar de tela, republicar depois de uma queda, ligar ou calar o som da tela e cada ajuste do governador (teto, fps, `degradationPreference`) chegam a ela. O codec da Tela vai na frente, com VP8 de reserva. O som vai em estéreo, a até 128 kb/s. A conferência é idempotente e roda a cada segundo, porque essas mudanças nem sempre geram evento.
- **O SFU sem bytes não vira diagnóstico.** Enquanto a Tela vai direto, a amostra do emissor sem faixa no sender conta como inativa: o governador não age, e "Como chega" e o resumo dizem "direto". A qualidade de conexão que o SFU dá a quem compartilha (que cai, porque a publicação não recebe bytes) não vira "conexão fraca", nem no pulso nem no aviso. Do lado de quem assiste, o quadro da Tela direta não ouve o cão de guarda do SFU nem a queda do dono no SFU.
- **Uma linha anônima por tentativa** vai para `POST /api/direta` e sai no log do app: o desfecho (`fechou`, `nao-fechou`, `encerrou`), o motivo e o par de candidatos que o ICE escolheu. Não leva nome, Sala nem endereço, e só passam valores de uma lista fechada. É o que mede quantas Salas de duas fecham direto.

## Consequências

- Na Sala de duas que fecha direto, a Tela não passa pelo servidor nem na subida nem na descida, e quem assiste ganha o atraso da rota direta no lugar da ida e volta ao servidor. Isso também alivia as outras Salas nas noites cheias.
- Entre as duas Pessoas, os endereços IP ficam visíveis uma para a outra, o que o SFU escondia.
- Agora existem dois caminhos de mídia para a Tela. A troca entre eles custa a religada da assinatura (~150 ms mais uma ida e volta) e um quadro-chave.
- Com a Tela indo direto, quem compartilha não tem a medida do SFU sobre a própria conexão. A conexão direta tem controle de congestionamento próprio (o do WebRTC), mas ele não alimenta o governador.
- Fechar uma aba à força deixa a Pessoa na Sala até o SFU notar a saída. A conexão direta só reabre depois disso.

## Revisão

O ADR 0028 troca a fonte da amostra de quem assiste pela conexão direta: o relato passa a trazer os números da rota direta, e cada minuto visto vira uma linha anônima no servidor.
