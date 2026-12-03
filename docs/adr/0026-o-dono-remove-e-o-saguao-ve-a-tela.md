# 0026 — A Sala tem dono, que pode remover alguém, e a Tela da Sala pública aparece no saguão

Status: aceito
Registro: 2026-12-03

Altera o [0013](0013-sala-fixa.md) (item 7, "não há dono") e o [0005](0005-acesso-sem-conta.md).

## Contexto

O site passou a receber gente que ninguém da turma conhece. Duas coisas faltavam: dentro da Sala,
ninguém podia tirar quem estava atrapalhando; de fora, ninguém sabia o que passava numa Sala
pública antes de entrar.

## Decisão

1. **Quem faz a encarnação nascer é o dono.** Criar pelo saguão, ou trazer a Sala de volta pelo
   link (ADR 0024), devolve uma **chave de dono** sorteada; o metadata da encarnação guarda só o
   SHA-256 dela (`dono`). O navegador guarda a chave por slug no `localStorage` e a manda em
   `POST /api/salas/:slug/entrar`; a chave que confere faz a Pessoa dona de novo, depois do F5,
   da Sala adormecer ou do SFU reiniciar. A chave segue o slug quando o nome ou a visibilidade
   mudam, e o `dono` atravessa o `PATCH`.
2. **"Primeiro a criar" é a chave, não a ordem de chegada.** Na Sala fixa, qualquer um traz de
   volta uma Sala que expirou; se o dono fosse quem chegou primeiro, um estranho recriaria o slug
   da turma e expulsaria todo mundo. Com a chave, quem a tem e traz a Sala de volta continua dono.
3. **Encarnação sem dono** (de antes deste ADR) ganha um quando alguém a acorda vazia, como se a
   trouxesse de volta. Com gente dentro, ela segue sem dono até esvaziar. Entradas simultâneas
   fazem um dono só.
4. **O token do dono leva o atributo `dono: '1'`.** O token é assinado pelo servidor, então
   `POST /api/salas/:slug/remover` confia nele, além de conferir a presença como o `PATCH`. O
   dono não remove a si mesmo.
5. **Remover não é banir.** O SFU fecha a conexão com `PARTICIPANT_REMOVED`, e o app da pessoa
   removida para de religar e avisa. O token dela continua valendo, e o link a traz de volta.
6. **O menu do dono não fica à vista.** Botão direito (ou o dedo segurado, no celular) numa
   Pessoa ou na Tela dela, no palco ou na coluna, abre "Remover da sala". Quem não é dono continua
   com o menu do navegador.
7. **Prévia da Tela no saguão.** Quem está no ar numa Sala pública manda, a cada 30 s, uma foto
   de até 480 px da própria Tela (`PUT /api/salas/:slug/previa`, JPEG até 64 KB). O servidor
   guarda uma foto por Pessoa em memória por 90 s, cada uma com `id` sorteado; a listagem dá o
   `id` em `presentes[].previa`, e `GET /api/previas/:id` serve a foto. A coluna de salas a
   mostra embaixo de quem está ao vivo.
8. **Sem como desligar.** Sala pública mostra o que passa nela; quem não quer prévia faz a Sala
   privada. A privada nunca tem prévia, e a Sala que vira privada leva as fotos junto.

## Consequências

- O dono que some deixa a Sala sem ninguém que remova até ele voltar com a chave. Não há
  transferência.
- A chave mora num navegador: outro aparelho da mesma pessoa não é dono.
- Depois das 8 h do JWT, remover e mandar prévia falham para quem segue na Sala sem ter
  reconectado: o servidor confere o token original, não o renovado pelo SFU.
- A prévia é uma foto, não vídeo: o custo é ~30 KB a cada 30 s por Tela pública no ar, e nada de
  banda do SFU para quem só olha o saguão.
- O app continua sem banco (ADR 0011): o dono mora no metadata do SFU e as fotos, na memória do
  processo. Reiniciar o app apaga as fotos, que voltam no próximo envio.
