# Cruise Optimizer — comparador experimental MNOP × RCP

Base b7bfbcce9ad4fdabc8186a290197ec7d73a6b28c; aplicação publicada permanece 56e2114eb34f741385c848e40eca647bb520429c. Escopo exclusivamente offline para simulação. Não importar no runtime nem publicar.

## Implementação

- Adaptação do OFP STAR, estrutura navlog do código atual, LB/LBS e KG/KGS, conversão única para lb, validação das identidades de massa e fase, TOC/TOD únicos e tempos inteiros consistentes. Trechos nivelados com a mesma classificação do MNOP atual; preservação de tempo/combustível dos trechos não nivelados. Exigência adicional de coerência exata dos tempos e ausência de aumentos de combustível ou trechos nivelados sem distância mas com orçamento não nulo: pode rejeitar OFPs reais com arredondamentos. Ainda não testado com OFP real. Limites da entrada de altitude 0–41000 ft na adaptação são limites de pesquisa, não liberação operacional.
- Comparação usa projectSimBriefCruise importado do MNOP existente, sem modificar esse arquivo ou sua tabela. RCP usa o integrador isolado. Ajuste cirúrgico no protótipo para aceitar altitude inicial explícita e trechos de transição iniciais/finais, contabilizados pelo OFP; não calcula desempenho de subida/descida. O tempo enroute substitui somente os tempos nivelados, arredondado a segundos como o MNOP atual. Sem sugestão de combustível extra, alteração do OFP ou aplicação de PERF FACTOR. A diferença de velocidade é avaliada nos FLs planejados; não há busca de FL ótimo.
- Mínimo de chegada em lb, explicitamente informado pelo chamador (ainda sem integração à fonte de mínimo do uplink). Não inferir do plan_landing, que é previsão do OFP. Se mínimo desconhecido, pode comparar estimativas, mas não recomendar. A comparação simétrica utiliza somente gelo none; anti-ice ON/OFF com as correções respectivas dos dois modelos; acumulação normal ainda não comparável. Sem integração F6.
- Status separados: RESEARCH_ESTIMATE / NOT_EVALUATED; MEETS_INPUT_MINIMUM / BELOW_INPUT_MINIMUM / FUEL_SHORTFALL / MINIMUM_UNKNOWN. Apenas estimativas completas que atendam ao mínimo informado concorrem. Um único resultado elegível é SOLE_ELIGIBLE_ESTIMATE, nunca superioridade comprovada sobre regime não avaliado. Sem dados completos não há delta comparativo. Todas as classificações são de pesquisa, não liberação operacional ou verificação completa de peso, reservas, subida, pista ou limites AFM.
- Objetivos: economy (maximiza FOB na chegada dado o mesmo FOB inicial), speed (minimiza tempo enroute), empate dentro de 1 lb ou 1 s (tolerância numérica de pesquisa, não precisão física). Economy por padrão. Não há objetivo balanced arbitrário; requer critério econômico explícito. Não há seleção persistida, alteração da UI ou mudança automática de regime.

## Testes executados

23 testes do comparador + 35 grupos de regressão do protótipo RCP: 58 aprovados, zero falhas. Execução em isolate JavaScript de código exato obtido do GitHub, com adaptação apenas de sintaxe de módulos para execução remota. Wrapper Node com verificação SHA-1 do blob ainda não executado. Evidência: cruise-comparator-results.json. Inclui comparação nominal, inversão de objetivo, empate, mínimo desconhecido/insuficiente, domínio, quarentena, conversão KG/LB, mudanças de FL intermediárias/iniciais/finais, balanços, meteorologia e imutabilidade. Não é regressão integral do EFB nem teste de navegador ou de OFP real.

Casos sintéticos: 300 NM nivelados, TOC 14000 lb, ZFW 11500 lb, FOB TOC 2500 lb, descida 150 lb, mínimo informado 500 lb, vento 180/20 track 000, anti-ice OFF.
- FL220/ISA 0: MNOP arrival 1565.154 lb / enroute 4455 s; RCP 1523.243 lb / 4350 s. Economy MNOP; speed RCP.
- FL260/ISA +20: MNOP arrival 1652.801 lb / 4430 s; RCP 1667.993 lb / 4540 s. Economy RCP; speed MNOP.
- FL110: RCP NOT_EVALUATED (power transition); MNOP sole eligible estimate; não concluir superioridade.
- Mínimo não informado: NO_RECOMMENDATION.

Reprodução: node docs/performance/rcp/cruise-comparator.test.mjs e node docs/performance/rcp/rcp-prototype.test.mjs (workspace Node compatível com ES modules).

## Bloqueios e próximos passos

Ainda 0 nós RCP aprovados para runtime. Revisão independente das fontes, revisão/paginação/erratas, transições e rastreio gráfico definitivo continuam pendentes. Teste dedicado de travessia interna de nó suspeito, sensibilidade numérica em trajetórias variadas, OFPs reais anonimizados em ambiente isolado, confirmação da origem do mínimo de chegada do uplink e validação da metodologia final são necessários. Antes de F2: apresentar mockup CRT para aprovação; definir nomenclatura de recomendação sem confundir disponibilidade documental com aprovação operacional, seleção do usuário, compatibilidade com F6 e PERF FACTOR; regressão integral e publicação autorizada. A tolerância, objetivos e critérios conservadores foram definidos para pesquisa; aprovação final pendente. Nenhum deploy ou migração.
