# 0025 — Quem está no ar acha as outras Telas, e todos veem a mesma ordem

Status: aceito
Registro: 2026-11-24

Revisa o [0021](0021-o-palco-e-das-telas.md) na exceção da Tela própria e na pilha.

## Contexto

Duas queixas do uso real, as duas reproduzidas numa Sala privada com três Pessoas compartilhando:

- **A coluna de salas trocava a ordem das Pessoas.** De fora, a lista vem do `ListParticipants` do
  LiveKit, que devolve as Pessoas em ordem de mapa: a cada volta do saguão a ordem podia virar. Dentro,
  o palco punha você primeiro e os outros na ordem em que o SDK os conheceu, então cada Pessoa via uma
  ordem diferente, e a ordem mudava de novo ao entrar na Sala.
- **Quem compartilhava não achava a Tela dos outros.** Começar a compartilhar punha a sua Tela em
  destaque, por cima da que você assistia, e era ela que assumia o palco vago. A que você menos precisa
  ver — você já a tem no próprio monitor. As dos outros iam para a pilha, pequena e que some com o
  ponteiro parado. E o selo "Ao vivo" da coluna, onde o olho procura (é assim no Discord), não fazia
  nada no clique.

## Decisão

1. **Ordem de chegada, igual para todos.** O servidor ordena os presentes por `joinedAt`, e o palco faz
   o mesmo com as Pessoas, você incluído. Quem ainda não tem hora de chegada (você, antes de conectar)
   vai para o fim; a identidade desempata.
2. **As Telas dos outros primeiro; a sua por último.** É `palco.telas[0]` que assume o palco vago, e ele
   passa a ser a Tela de outra Pessoa, em ordem de chegada.
3. **A sua Tela nova só vai ao foco se for a única no ar.** Com Tela de outra Pessoa no palco, a sua vai
   para a pilha, e o foco (ou a grade escolhida) fica onde estava. Sozinha no ar, ela vai ao foco como
   antes, para você conferir o que está saindo.
4. **Clicar em quem está ao vivo, na coluna, assiste a Tela dessa Pessoa.** Na Sala atual, a Tela vai
   ao foco e a chamada volta à página. Em outra Sala, entrar já assistindo: de fora só se sabe o nome
   (a identidade não sai do servidor), então o pedido vai até a Sala nova pela memória da aba — não pela
   URL, que o link da Sala é só o slug (ADR 0024) — e a Sala casa pelo nome quando a Tela chega. O
   pedido vence em um minuto. A sua linha não é botão.
5. **Enquanto você está no ar, a pilha não some com o ponteiro parado** (fora da imersão). É só o
   desenho: a assinatura continua seguindo a interface flutuante (ADR 0022), então a miniatura parada
   mostra o último quadro e volta ao vivo quando o ponteiro mexe.

## Consequências

Quem compartilha encontra as outras Telas na coluna e na pilha, sem perder o que assistia. A sua Tela
continua a um clique, na pilha. Com o ponteiro parado durante o seu compartilhamento, a pilha cobre o
canto da imagem — o preço de não sumir com as Telas de quem você talvez queira ver.

O custo de banda do 0022 não muda: a pilha à mostra por estar no ar não religa a assinatura.

Duas Pessoas com o mesmo nome em outra Sala: o "Ao vivo" de fora pode abrir a Tela da outra. Os nomes
repetidos numa Sala são raros, e o foco continua a um clique.
