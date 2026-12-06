# Desempenho individual — identidade e histórico Atos

## Estado atual confirmado no banco

- `usuarios_pa.id` é UUID; `dias_pa.usuario_id` e seus lançamentos identificam a pessoa, não o número Atos.
- `usuarios_pa_numero_athos_unique` impede a reutilização do número mesmo após desativação.
- Novos cadastros começam inativos, aguardando aprovação; portanto, um índice limitado apenas a perfis ativos não é suficiente para reservar códigos.
- A primeira tela consulta os registros do PA pelo UUID, com filtro de ativas/inativas/todas, número e nome, mês e loja. As visualizações existentes de PA e as métricas de vendas das lojas permanecem intocadas.

## Próxima alteração de banco (ainda não aplicada)

Criar histórico de atribuições por UUID e número Atos, com data inicial e data final exclusiva (ou aberta). Garantir no banco que duas atribuições do mesmo código não possam sobrepor seus períodos. Validar também a faixa atual de códigos (1–18).

Ao desativar um perfil, solicitar à administração a data efetiva de liberação do código (primeiro dia em que a antiga vendedora não o utiliza). A desativação do acesso e a liberação do código são operações relacionadas, mas não devem alterar vendas anteriores. A data da baixa de acesso não é prova da última venda. Não presumir datas de desligamentos passados nem transferir registros históricos automaticamente.

Substituir a unicidade global somente depois de introduzir uma reserva única para códigos ainda não liberados, inclusive solicitações de cadastro pendentes. A nova solicitação deve reservar o código de forma atômica. Reativação ou troca de código exige validação de conflito e novo vínculo histórico, sem reescrever os anteriores. Manter o código antigo visível no perfil histórico. Dados de perfis desativados não devem ser apagados.

A migração e as rotinas de cadastro e aprovação deverão ser testadas em ambiente isolado antes da publicação; não executar a troca de índice isoladamente.

## Importação futura

Selecionar loja e período, extrair código, data, quantidade de vendas, faturamento e peças (campo custo real, na convenção de R$1 por peça). Resolver identidade por código e data efetiva do vínculo. Se não existir vínculo confirmado ou se houver troca de pessoa no mesmo dia, bloquear confirmação automática e solicitar seleção/conferência pela gestão. Não usar a identidade atual como substituição para datas antigas.

Salvar somente dados estruturados em registros independentes, com identidade, loja e dia e prevenção de duplicação. Não guardar a fotografia em Storage; verificar também retenção do serviço de reconhecimento. Não sobrescrever os lançamentos do PA nem dados usados pelas métricas existentes.

## Validação antes da publicação

- Código ocupado por perfil ativo ou cadastro pendente não pode ser reutilizado.
- Depois da liberação confirmada, outra pessoa pode receber o código; a anterior continua consultável.
- Duas atribuições de períodos sobrepostos não são aceitas.
- Reativação com código ocupado não altera histórico nem acesso parcialmente.
- Importação anterior e posterior à troca associa cada dia à pessoa correta; ambiguidades exigem conferência.
- Filtros de ativas, inativas e todas não alteram dados ou métricas.
- Acesso ao painel restrito à administração e validado também pelas políticas do banco.
