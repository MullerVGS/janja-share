# 0024 — O link da Sala é só o slug, e ele traz a Sala de volta

Status: aceito
Registro: 2026-11-15

Altera o [0013](0013-sala-fixa.md) (itens 3, 4, 7 e 8) e o [0017](0017-o-link-da-privada-se-esconde.md).

## Contexto

A Sala fixa pegou: depois dela, a maior parte dos encontros passou a acontecer numa Sala já usada, e
criar Sala nova ficou bem mais raro. Mas o link do convite dobrou de tamanho por causa da assinatura
`?k=` — perto de 65 dos ~120 caracteres —, e ela quase não trabalhou. Ela só pesa quando a Sala não
está no SFU: num reinício, ou no dia de folga depois dos 7 dias de guarda. Em três semanas de uso
sem reinício, recriou um punhado de Salas, todas logo depois de expirarem.

O que a assinatura protegia é pouco. A privada já tem a chave no slug (seis hex sorteados, ADR 0011),
e qualquer um pode criar uma Sala pública com qualquer nome livre. Colisão de slug privado é
desprezível.

E o endereço mascarado do 0017 (`/sala/<nome>-oculta`) tinha um defeito que crescia com isso:
copiado da barra durante o compartilhamento, ele era um slug válido. Quem o abria caía numa Sala
inexistente, criava outra com esse nome, e a turma se dividia entre a verdadeira e a `-oculta`.

## Decisão

1. **O link é `/sala/<slug>`, e só.** Credenciais, `PATCH`, metadata e "Suas salas" deixam de
   carregar assinatura. Links antigos com `?k=` continuam entrando: o `?k=` é ignorado e some da
   barra.
2. **O slug basta para trazer a Sala de volta.** `POST /api/salas/:slug/entrar` numa Sala que não
   está no SFU a recria como Sala fixa, numa encarnação nova (nonce novo, ADR 0002), pagando o freio
   de criar e respeitando os tetos. Pedidos simultâneos do mesmo slug viram uma encarnação só. Só o
   caminho que não vira slug nenhum dá `sala_nao_existe`; `sala_expirada` e `assinatura_invalida`
   deixam de existir.
3. **Nome e visibilidade saem do slug.** Sufixo de seis hex é privada; o nome é o slug sem o sufixo,
   com espaços no lugar dos hífens. O navegador pode mandar o nome que "Suas salas" lembra
   (`nomeDaSala`), e ele vale só se gerar exatamente aquele slug — como pública, ou como privada com
   o sufixo que o slug já traz. Assim o nome com acento e maiúscula volta igual, e ninguém põe outro
   nome na Sala de ninguém.
4. **A efêmera que sumiu também volta pelo link, como fixa.** Sem nada no link que diga como ela
   era, a Sala recriada recebe o padrão.
5. **Troca de nome:** o link de antes ainda leva à Sala renomeada (`anteriores`), menos o nome
   público antigo de uma Sala que virou privada — quem conhecia esse nome não tinha a chave dela.
   Esse nome antigo fica livre e, aberto, faz uma Sala pública nova.
6. **O mascarado sai de `/sala/`.** Enquanto a própria Tela está no ar numa privada, a barra mostra
   `/oculta/<nome>`. Aberto fora da aba que o mascarou, esse endereço não entra nem cria Sala: mostra
   o saguão com um aviso de que o endereço foi escondido e de que o convite certo sai do botão
   Convidar. O F5 na aba mascarada continua voltando ao endereço verdadeiro, como no 0017.

## Consequências

- O link nunca vence. A guarda de 7 dias continua no SFU (é ela que mantém nome ocupado e "Suas
  salas" com a Sala adormecida), mas depois dela o mesmo link abre a Sala de novo, com o mesmo nome.
- Reiniciar o SFU deixa de custar qualquer coisa ao grupo, inclusive a troca de nome de uma
  privada: o slug novo também é um link que volta.
- Um nome automático público que expirou pode ser sorteado de novo para outro grupo, e o link
  antigo do primeiro passa a levar à Sala do segundo. É uma Sala pública, que estaria no saguão de
  qualquer jeito; a privada não tem esse risco.
- Uma Sala pública cujo nome termine em seis letras hexadecimais, recriada por um link sem o nome
  lembrado, volta privada.
- Abrir `/sala/<qualquer-coisa>` cria uma Sala, como criar pelo saguão — com o mesmo freio e os
  mesmos tetos.
- O `LIVEKIT_API_SECRET` deixa de assinar links; trocar o segredo não invalida link nenhum.
