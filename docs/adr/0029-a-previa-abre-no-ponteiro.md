# 0029 — A prévia abre no ponteiro

Status: aceito
Registro: 2026-12-18

Revisa o item 7 do ADR 0026.

## Contexto

O ADR 0026 pôs a Prévia embaixo de quem está ao vivo, na própria coluna de salas. Cada Tela pública no ar passou a ocupar uma foto 16:9 na coluna: com algumas Salas acordadas, a lista de quem está onde virava uma lista de fotos, e o saguão baixava as fotos de todo mundo a cada 30 s, olhasse alguém para elas ou não.

## Decisão

- **A Prévia vive num popup, como no Discord.** A coluna mostra só a linha da Pessoa com o selo "Ao vivo". Com o ponteiro em cima dela, abre à direita da coluna um popup com a foto, o nome e o botão "Assistir"; clicar na foto é o mesmo que "Assistir".
- **Só mouse e teclado.** O popup abre com o ponteiro do mouse ou com o foco do teclado na linha, e fecha ao sair, com uma carência de 150 ms para o ponteiro atravessar da linha até o popup, ou no Esc. No toque não há popup: tocar na linha já assiste.
- **A foto só é pedida com o popup aberto.** O envio de quem transmite e o servidor não mudam.

## Consequências

- A coluna volta a ter a altura de uma lista de nomes, com ou sem Tela no ar.
- Quem usa o celular deixa de ver a Prévia antes de entrar.
- O popup mora num portal no `body`, porque a coluna rola e cortaria qualquer coisa absoluta dentro dela.
