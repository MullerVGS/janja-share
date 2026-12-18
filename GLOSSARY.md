# Contexto de domínio

O janja-share permite compartilhar tela em salas que a turma reabre pelo mesmo link, sem contas.

## Glossário

**Sala** — encontro identificado por um nome. Pode ser pública no saguão ou privada; a privada não é listada e ganha um sufixo sorteado no slug, então só chega nela quem tem o link. Um mesmo nome é único entre salas vivas (acordadas ou adormecidas) e pode ser reutilizado com segurança depois que a sala expira. Nome e visibilidade podem mudar depois de criar, por qualquer Pessoa presente.

**Dono** — quem fez a encarnação nascer, criando a Sala ou trazendo-a de volta pelo link, e guarda a chave dela neste navegador. Só o dono remove alguém da Sala (botão direito na Pessoa ou na Tela dela); remover não é banir, e o link traz a pessoa de volta.

**Prévia** — a foto da Tela de quem está no ar numa Sala pública, renovada a cada 30 s e mostrada num popup quando o ponteiro passa sobre a Pessoa na coluna de salas. A Sala privada não tem prévia.

**Sala fixa** — o padrão. Quando todos saem, ela adormece em vez de morrer e fica guardada por 7 dias, contados de novo a cada encontro.

**Sala efêmera** — a que some logo depois que todos saem ("Apagar quando todos saírem").

**Acordada** e **adormecida** — estados da Sala viva no SFU: acordada tem gente (ou é efêmera nos instantes antes de sumir); adormecida é a fixa sem ninguém. O saguão mostra só as públicas acordadas.

**Expirada** — a Sala que saiu do SFU: o prazo da guarda passou, ou ela era efêmera. Ela volta pelo link, numa encarnação nova.

**Encarnação** — cada vida de uma Sala no SFU, com nome interno `<slug>-<nonce>`. Recriar a Sala pelo link faz uma encarnação nova; mudar nome ou visibilidade não.

**Link da Sala** — o endereço `/sala/<slug>`, e só. O link é a identidade da Sala: é ele que vai no convite e em Suas salas, e é ele que traz de volta a Sala que expirou, com o nome e a visibilidade que o slug diz.

**Suas salas** — as Salas fixas que este navegador visitou nos últimos 3 dias, guardadas só nele, para voltar em um clique. Esquecer uma (o × do trilho) só a tira deste navegador: a Sala continua existindo e o link a abre.

**Pessoa** — alguém presente em uma Sala, com nome e identidade válidos somente naquela encarnação. `Participant` aparece apenas na integração técnica com o LiveKit; não use `User` ou `Account` no domínio.

**Compartilhamento** — atividade iniciada por uma Pessoa para publicar uma Tela. Pode incluir o som da tela como acompanhante opcional. Não use `Transmissão` como termo de domínio.

**Tela** — conteúdo visual publicado por uma Pessoa durante um Compartilhamento.

**Conexão direta** — com só duas Pessoas na Sala, a Tela vai de um navegador ao outro sem passar pelo servidor; entrou mais alguém, ou ela não fechou, a Tela volta pelo servidor como sempre.

**Palco** — a área principal de uma Sala, onde a chamada é mostrada: a grade, ou um Quadro em foco com a pilha.

**Quadro** — o espaço do Palco ocupado por uma Tela ou por uma Pessoa (a câmera dela, se aberta, ou o avatar). Com Tela no ar, a Pessoa só é Quadro se abriu a câmera. A câmera não é Compartilhamento: só abre quando a Pessoa pede, e é aí que o navegador pede a permissão.

**Grade** e **foco** — os dois jeitos do Palco: na grade, todos os Quadros do mesmo tamanho; em foco, um Quadro com o Palco inteiro e os outros na **pilha**, pequenos, no canto de cima, que some com o ponteiro parado (menos enquanto você está no ar). Voltar à grade é uma escolha que fica até o próximo clique num Quadro ou até a própria Tela entrar no ar sozinha. Com Tela de outra Pessoa no ar, a sua vai para a pilha.

**Casca** — a moldura comum ao saguão e à Sala: barra de título, **trilho** (o saguão e Suas salas), **coluna de salas** (as Salas no ar com quem está dentro, em ordem de chegada; clicar em quem está ao vivo assiste a Tela dessa Pessoa) e os painéis de voz e da pessoa no rodapé.
