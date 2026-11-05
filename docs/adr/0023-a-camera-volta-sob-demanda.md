# 0023 — A câmera volta, sob demanda

Status: aceito
Registro: 2026-11-04

## Contexto

O ADR 0010 tirou a câmera porque ninguém a usava e porque o botão pedia ao navegador uma permissão de que a Sala não precisa. A turma voltou a querer mostrar o rosto de vez em quando. O motivo da saída continua valendo: o janja-share é de tela, e quem entra para ver ou mostrar uma Tela não deve receber um pedido de câmera nem ver uma videochamada.

## Decisão

- **A câmera volta como imagem da Pessoa, não como Tela.** Aberta, ela ocupa o quadro da Pessoa no lugar do avatar; a própria vem espelhada. Ela não é Compartilhamento, não tem zoom, pílula, cão de guarda nem governador.
- **A permissão só é pedida no clique.** A câmera começa fechada e nada consulta o navegador antes de alguém clicar em "Abrir câmera" — é o único lugar que chama `getUserMedia` com vídeo (`useCamera`). Fechar despublica e para a captura, e a luz da câmera apaga.
- **A Tela continua dona do palco.** Com Tela no ar, só Telas e quem abriu a câmera são quadros (`palcoEmCena`); quem só ouve segue na coluna. As Telas vêm antes na ordem, e o foco padrão é sempre a primeira Tela, então a câmera fica na pilha a não ser que alguém clique nela. Sem Tela, a grade de quem está na Sala mostra a câmera de quem a abriu.
- **A câmera é leve.** 540p a 24 fps, até 700 kbps, com simulcast e uma camada de 180p que o quadro pequeno da pilha pede. O botão vem depois da Tela na barra e, fechado, não é alerta como o microfone mudo; aberto, acende como a Tela no ar.
- O grant do token volta a listar `camera` entre as fontes publicáveis. A lista continua explícita.

## Consequências

Uma câmera aberta soma uma faixa de vídeo ao upload de quem a abre e ao que o SFU manda para cada espectador. O teto da Sala (ADR 0012) e a pausa da Tela fora de vista (ADR 0022) contam só Telas: a câmera na pilha escondida continua chegando, na camada de 180p. Se as noites cheias voltarem a encostar no link, a câmera é a primeira candidata a entrar nessas regras.

Revisa o ADR 0010 inteiro e o ADR 0021 em quem é quadro durante um Compartilhamento.
