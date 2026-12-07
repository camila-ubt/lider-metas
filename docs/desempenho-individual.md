# Desempenho individual — identidade e histórico Atos

## Estado atual confirmado no banco

- `usuarios_pa.id` é UUID; `dias_pa.usuario_id` e seus lançamentos identificam a pessoa, não o número Atos.
- A restrição global anterior foi substituída por `usuarios_pa_athos_reserva_unique`, que protege códigos reservados mesmo durante solicitações pendentes.
- Novos cadastros começam inativos, aguardando aprovação; portanto, um índice limitado apenas a perfis ativos não é suficiente para reservar códigos.
- A primeira tela consulta os registros do PA pelo UUID, com filtro de ativas/inativas/todas, número e nome, mês e loja. As visualizações existentes de PA e as métricas de vendas das lojas permanecem intocadas.

## Banco — migração aplicada em 06/12/2026

Criar histórico de atribuições por UUID, número Atos e competência mensal (primeiro dia do mês). A chave única (numero_athos, competencia) deve impedir que duas pessoas utilizem o mesmo código no mesmo mês, inclusive entre lojas. Validar a faixa atual de códigos (1–18). Um perfil pode possuir vínculos em várias competências; a identidade do lançamento permanece o UUID.

Ao desativar um perfil, manter todos os vínculos mensais anteriores, inclusive o mês em que utilizou o código pela última vez. A gestão confirma a última competência de uso; o código só fica disponível a outra pessoa a partir do mês seguinte, mesmo que a baixa ocorra antes. A data de cadastro, aprovação ou baixa de acesso não define automaticamente a competência de trabalho. Permitir confirmação retroativa da competência pela gestão, baseada em lançamentos existentes ou demonstrativos Atos; ausência de registros não comprova liberação. Não presumir meses de uso desconhecidos nem transferir registros históricos automaticamente. Exemplo: código 08 pertence a Lucy em dezembro/2026; nova vendedora pode utilizá-lo a partir de janeiro/2027.

Substituir a unicidade global somente depois de introduzir uma reserva única para códigos ainda não liberados, inclusive solicitações de cadastro pendentes. A nova solicitação deve reservar o código de forma atômica para uma competência elegível, sem conflitar com a titular anterior. Aprovação antecipada não autoriza uso do código na competência ainda reservada. Reativação ou troca de código exige validação de conflito e novo vínculo histórico, sem reescrever os anteriores. Manter o código antigo visível no perfil histórico. Dados de perfis desativados não devem ser apagados.

A migração e as rotinas de cadastro e aprovação deverão ser testadas em ambiente isolado antes da publicação; não executar a troca de índice isoladamente.

## Importação de demonstrativos

Selecionar loja e período, extrair código, data, quantidade de vendas, faturamento e peças (campo custo real, na convenção de R$1 por peça). Resolver identidade pelo código e pela competência da data da venda, não pela data da importação. Se não existir vínculo confirmado, houver conflito ou o demonstrativo abranger competências diferentes sem resolução para cada uma, bloquear confirmação automática das linhas afetadas e solicitar seleção/conferência pela gestão. Não usar a identidade atual como substituição para datas antigas.

Salvar somente dados estruturados em registros independentes, com identidade, loja e dia e prevenção de duplicação. Não sobrescrever os lançamentos do PA nem dados usados pelas métricas existentes.

## Validação antes da publicação

- Código ocupado por perfil ativo ou cadastro pendente não pode ser reutilizado.
- Depois da última competência de uso confirmada, outra pessoa pode receber o código a partir do mês seguinte; a anterior continua consultável.
- O mesmo código não pode pertencer a duas pessoas na mesma competência.
- Cadastro anterior ou posterior ao início de trabalho não altera a competência de uso confirmada.
- Reativação com código ocupado não altera histórico nem acesso parcialmente.
- Importação anterior e posterior à virada do mês associa cada dia à pessoa correta; ambiguidades exigem conferência.
- Filtros de ativas, inativas e todas não alteram dados ou métricas.
- Acesso ao painel restrito à administração e validado também pelas políticas do banco.

## Implementação e verificação

Migração `20261206224159_vinculos_athos_competencia_mensal.sql` aplicada no Supabase compartilhado. Foram recuperados 28 vínculos com evidência do PA. Os totais de 707 dias, 572 lançamentos, 3421 vendas e 7126 peças permaneceram iguais. O teste transacional (revertido ao final) confirmou bloqueio do código ocupado, reserva até a virada, reutilização após liberação e proteção contra duas solicitações pendentes. A consulta `vinculos_athos_consulta` combina vínculos persistidos e evidência atual do PA; conflitos não recebem UUID automático. A baixa comum libera a partir do mês seguinte; para as três inativas anteriores à migração, a administração precisa confirmar o último mês de uso. A interface desta branch permite a confirmação e a consulta individual; ainda precisa de validação de build e preview. A importação de demonstrativos funciona exclusivamente por CSV, arquivo ou texto colado. A alteração direta de um número histórico no perfil foi bloqueada para preservar a associação; uma futura troca de número da mesma pessoa exigirá fluxo próprio.

## Importação implementada

A interface aceita o CSV original do Atos ou o CSV estruturado preparado pelo ChatGPT, com conferência explícita de loja, titular, competência, datas, quantidades e totais antes de salvar. O custo real representa peças; lucro e margem não são importados. Não há dependência de serviços de IA. A tabela `vendas_individuais_athos` e RPC `salvar_demonstrativo_athos` são independentes do PA, restritas ao admin por RLS. Teste transacional revertido confirmou atualização sem duplicidade, bloqueio de peças menores que vendas e isolamento de acesso da vendedora. Os testes preservaram as contagens do PA. A consulta de avaliação começa em ativas; inativas permanecem opção de histórico. A interface mostra faturamento, ticket médio e PA Atos, mais comparação dia/loja com o PA. Importações não apagam dias omitidos; confira relatórios corrigidos.

## Diagnóstico gerencial

O painel prioriza acompanhamento, diagnóstico individual, plano sugerido e evolução. Gráficos e históricos são apoio. As regras determinísticas cruzam faturamento, vendas/dia, ticket, PA e valor médio por peça. Faturamento = vendas × ticket; ticket = PA × valor/peça. Faturamento/dia e vendas/dia usam dias distintos trabalhados com lançamento no PA dentro da seleção (inclusive dias zerados, nunca presumindo folgas ou preenchendo ausências). A análise exige correspondência Atos/PA, pelo menos cinco dias com vendas e 20 vendas. A referência descritiva local é a mediana de pelo menos duas outras vendedoras elegíveis da mesma loja; diferenças superiores a 15% são sinais operacionais, não testes estatísticos. Prioridade de acompanhamento requer faturamento/dia baixo junto de volume/dia ou ticket baixo; PA abaixo de 2,20 isoladamente é oportunidade, não classificação global. Resultado diário alto pode compensar ticket ou PA menor, sem dispensar acompanhamento da meta PA. A evolução cruza cinco indicadores nas duas últimas janelas de cinco dias trabalhados registrados, com pelo menos dez vendas por janela; limiares de 15% ou 0,15 ponto no PA. Sem referência local (inclusive seleção de todas as lojas), não classifica por mediana; compara evolução própria e apresenta indicadores. Ausência de horas, turno, fluxo, conversão individual e completude independente impede inferir causas ou produtividade por hora. Os limites são iniciais e ajustáveis. Sugestões são hipóteses de treinamento, não avaliação disciplinar nem comprovação de efeito. Não houve mudança no banco.
