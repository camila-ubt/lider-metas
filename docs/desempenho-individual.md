# Desempenho individual — identidade e histórico Atos

## Estado atual confirmado no banco

- `usuarios_pa.id` é UUID; `dias_pa.usuario_id` e seus lançamentos identificam a pessoa, não o número Atos.
- `usuarios_pa_numero_athos_unique` impede a reutilização do número mesmo após desativação.
- Novos cadastros começam inativos, aguardando aprovação; portanto, um índice limitado apenas a perfis ativos não é suficiente para reservar códigos.
- A primeira tela consulta os registros do PA pelo UUID, com filtro de ativas/inativas/todas, número e nome, mês e loja. As visualizações existentes de PA e as métricas de vendas das lojas permanecem intocadas.

## Próxima alteração de banco (ainda não aplicada)

Criar histórico de atribuições por UUID, número Atos e competência mensal (primeiro dia do mês). A chave única (numero_athos, competencia) deve impedir que duas pessoas utilizem o mesmo código no mesmo mês, inclusive entre lojas. Validar a faixa atual de códigos (1–18). Um perfil pode possuir vínculos em várias competências; a identidade do lançamento permanece o UUID.

Ao desativar um perfil, manter todos os vínculos mensais anteriores, inclusive o mês em que utilizou o código pela última vez. A gestão confirma a última competência de uso; o código só fica disponível a outra pessoa a partir do mês seguinte, mesmo que a baixa ocorra antes. A data de cadastro, aprovação ou baixa de acesso não define automaticamente a competência de trabalho. Permitir confirmação retroativa da competência pela gestão, baseada em lançamentos existentes ou demonstrativos Atos; ausência de registros não comprova liberação. Não presumir meses de uso desconhecidos nem transferir registros históricos automaticamente. Exemplo: código 08 pertence a Lucy em dezembro/2026; nova vendedora pode utilizá-lo a partir de janeiro/2027.

Substituir a unicidade global somente depois de introduzir uma reserva única para códigos ainda não liberados, inclusive solicitações de cadastro pendentes. A nova solicitação deve reservar o código de forma atômica para uma competência elegível, sem conflitar com a titular anterior. Aprovação antecipada não autoriza uso do código na competência ainda reservada. Reativação ou troca de código exige validação de conflito e novo vínculo histórico, sem reescrever os anteriores. Manter o código antigo visível no perfil histórico. Dados de perfis desativados não devem ser apagados.

A migração e as rotinas de cadastro e aprovação deverão ser testadas em ambiente isolado antes da publicação; não executar a troca de índice isoladamente.

## Importação futura

Selecionar loja e período, extrair código, data, quantidade de vendas, faturamento e peças (campo custo real, na convenção de R$1 por peça). Resolver identidade pelo código e pela competência da data da venda, não pela data da fotografia. Se não existir vínculo confirmado, houver conflito ou o demonstrativo abranger competências diferentes sem resolução para cada uma, bloquear confirmação automática das linhas afetadas e solicitar seleção/conferência pela gestão. Não usar a identidade atual como substituição para datas antigas.

Salvar somente dados estruturados em registros independentes, com identidade, loja e dia e prevenção de duplicação. Não guardar a fotografia em Storage; verificar também retenção do serviço de reconhecimento. Não sobrescrever os lançamentos do PA nem dados usados pelas métricas existentes.

## Validação antes da publicação

- Código ocupado por perfil ativo ou cadastro pendente não pode ser reutilizado.
- Depois da última competência de uso confirmada, outra pessoa pode receber o código a partir do mês seguinte; a anterior continua consultável.
- O mesmo código não pode pertencer a duas pessoas na mesma competência.
- Cadastro anterior ou posterior ao início de trabalho não altera a competência de uso confirmada.
- Reativação com código ocupado não altera histórico nem acesso parcialmente.
- Importação anterior e posterior à virada do mês associa cada dia à pessoa correta; ambiguidades exigem conferência.
- Filtros de ativas, inativas e todas não alteram dados ou métricas.
- Acesso ao painel restrito à administração e validado também pelas políticas do banco.
