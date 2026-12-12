# RCP — proposta de modelagem e critérios de exclusão

Status: proposta técnica para protótipo offline, não aprovada para F2. Sem alterações no MNOP, F6, OFP ou limites existentes.

## Evidência de transição

Referência externa complementar: [Beechcraft Model 2000 AFM](https://www.bobscherer.com/Files/Starship/Flight%20Deck%20Publications/Starship%20Airplane%20Flight%20Manual.pdf), seção II, p. 2-3 (Novembro 1993), e p. 2-5 (Novembro 1993), consultada via texto indexado. O renderizador do PDF não conseguiu acessar as páginas; esta evidência não confirma a edição das capturas POM. VMO: 245 KIAS até 10000 ft, crescimento linear até 265 KIAS em 12000 ft, 265 KIAS até 21900 ft. A tabela de motores também identifica 89% a 1600 RPM como valor de referência de max climb. O RCP mostra 245 KIAS nas condições frias inferiores, e 89% em muitos nós superiores. Hipótese: transição entre limitação de velocidade e potência recomendada. O gráfico tem segmento horizontal em torno de 10000 ft que não coincide exatamente com a variação linear do VMO; não impor interpretação ou substituir valores por limite do AFM. A partir da carta de velocidade, preservar ambos os lados. O comportamento extremo ISA -30 em 33000 ft permanece sem explicação; não interpolar através do salto.

## Regra provisória conservadora

- Os 617 nós sem flags são candidatos exclusivamente para pesquisa offline, não pontos aprovados. Os 11 nós em quarentena são integralmente excluídos, ainda que apenas um campo seja suspeito. Nenhuma errata confirmada; não corrigir 2642, 131, 330, 359 etc. A identificação de erro físico não determina o número correto.
- Usar malha ordenada de ISA [-30,-20,-10,0,10,20,30,37], pesos [11000,12000,13000,14500] lb e altitude de referência comum listada no JSON. Pesos e temperaturas irregularmente espaçados. Para cada dimensão, retornar nó exato se houver, senão os dois nós adjacentes, sem ampliar o intervalo em busca de dados. Calcular combinação convexa trilinear somente quando todos os vértices de peso/ISA/altitude existirem e não forem bloqueados; nó exato requer apenas sua própria coordenada nessa dimensão. Exigir finitude e domínio, sem clamp ou extrapolação. Se houver lacuna, NOT EVALUATED, não UNAVAILABLE por inferência de limite operacional.
- Bloquear provisoriamente 10000 < altitude < 12000 ft para RCP até aprovação da transição; não apagar os valores originais nos extremos. Se ISA -30 é um dos nós de temperatura necessários, não avaliar acima de 31000 ft. As duas restrições são decisões conservadoras de pesquisa, não limites da aeronave. Nunca interpolar pulando um nó excluído. Não misturar RCP com MNOP.
- Correções anti-ice conforme notas originais, a validar separadamente. IAS ajustada não pode ser deduzida da correção TAS sem um modelo de calibração. Preservar efeitos separados de ice accumulation; não assumir gelo a partir de anti-ice ON. Dados de motores novos e Jet A.
- Projetar rota entre TOC e TOD usando pesos atualizados por consumo, meteorologia/vento do OFP, passo controlado e verificação de todas as condições ao longo do cruzeiro. Não alterar dados OFP nem aplicar PERF FACTOR MNOP a RCP automaticamente. Não extrapolar fora da malha; se faltar dado, reportar avaliação parcial sem recomendação global. Preservar reservas e fases fora do cruzeiro; carta de alcance tem condições específicas e reserva MRP, não adicioná-la ao OFP.

## Casos de teste a implementar (ainda não executados)

1. Exatidão nos nós, inclusive ISA +37; interpolação por peso/ISA/altitude e combinação convexa; nó exato dispensa vértices adjacentes.
2. Fronteiras: 10999 lb, 14501 lb, ISA -31 e +38, altitude abaixo de SL e acima do máximo tabulado → NOT EVALUATED; célula vazia, quarentena, 11000 ft e extremo frio >31000 ft → NOT EVALUATED. Não propagar valor extremo 2642 kt.
3. Verificar três cross-checks em FL200 para 12500 lb (ISA -30/0/+37), respeitando resolução gráfica. Não usar carta como fonte de substituição de células.
4. Integrador: voo de peso/vento constantes, convergência com passo, crosswind, GS não positiva, passo de nível, consumo cumulativo e reserva; regressão MNOP e histórico F6. Caso Range FL290/3200 lb/1055 NM só válido após reproduzir fases da missão, peso e reserva MRP.
5. Obter aprovação da metodologia e mockup antes de implementação funcional/publicação. Confirmar edição/páginas/erratas ou aceitar explicitamente a fonte incompleta para simulação com os bloqueios.
