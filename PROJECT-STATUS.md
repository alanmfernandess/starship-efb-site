# Starship EFB — continuidade do desenvolvimento

EFB para simulação com o Black Square Starship (não destinado à operação de aeronaves reais). As regras permanentes de desenvolvimento ficam em `AGENTS.md`. Este documento descreve o estado técnico, as evidências e as pendências. Consulte primeiro a seção de estado atual; o histórico abaixo preserva as referências de cada etapa.

## Estado atual verificado · 11/12/2026

- Repositório oficial da publicação: `alanmfernandess/starship-efb-site`, branch `main`, aplicação em `data-card/`.
- URL: https://alanmfernandess.github.io/starship-efb-site/data-card/
- Último commit **funcional publicado** confirmado nesta revisão: `56e2114eb34f741385c848e40eca647bb520429c`. Workflow [48887608848](https://github.com/alanmfernandess/starship-efb-site/actions/runs/48887608848): completed / success.
- A revisão de AGENTS.md e PROJECT-STATUS.md é exclusivamente documental. Seu commit pode ser posterior à referência funcional acima: o workflow Pages não dispara para esses arquivos. Confirme o HEAD de main e o último deploy antes de trabalhar; não use este SHA como substituto da consulta atual ao GitHub.
- Supabase: última migração de produção confirmada na implantação do reset: `20261211221650 f5_full_data_reset`. A aplicação da migração não executou reset real. Os testes usaram livros e dispositivos sintéticos e foram revertidos.
- F5 e F6: alterações recentes integradas e publicadas; nenhuma publicação funcional pendente neste ciclo. Regressão integral e conferência visual/teclado permanecem pendentes; não confundir deploy bem-sucedido com validação completa.

### Publicações confirmadas (11/12/2026)

| Entrega | Commit funcional | Workflow (sucesso) | Migração de produção |
| --- | --- | --- | --- |
| F6 — correção de FLIGHT POINTS | `cb562e5` | [48706574481](https://github.com/alanmfernandess/starship-efb-site/actions/runs/48706574481) | `20261211033146 f6_flight_point_corrections` |
| F5 — Aircraft Directory / Flight Records / Aircraft Status | `e40d784` | [48834809894](https://github.com/alanmfernandess/starship-efb-site/actions/runs/48834809894) | `20261211171753 f5_aircraft_directory` |
| F5 — LOG EVENT / EVENT HISTORY | `43d29b7` | [48871165030](https://github.com/alanmfernandess/starship-efb-site/actions/runs/48871165030) | Nenhuma |
| F5 — FLIGHT REPLAY | `fae7554` | [48872182189](https://github.com/alanmfernandess/starship-efb-site/actions/runs/48872182189) | Nenhuma |
| F5 — MASTER RESET F5 / FULL F5/F6 DATA RESET | `56e2114` | [48887608848](https://github.com/alanmfernandess/starship-efb-site/actions/runs/48887608848) | `20261211221650 f5_full_data_reset` |

## Módulos e decisões

| Módulo | Escopo de referência |
| --- | --- |
| F1 TO | Desempenho de decolagem, análise de pista, torque estático, OEI e NADP. Os valores de torque dependem de OAT, altitude-pressão e anti-ice. |
| F2 CRZ | Projeção MNOP de cruzeiro e combustível, tempo estimado e PERF FACTOR. Distinguir sugestão MNOP, dados do OFP e medições do simulador. |
| F3 LDG | Desempenho de pouso, OEI Approach Climb e Two Engines Climb Checks. Identificar condições de entrada e alcance de cada cálculo. |
| F4 MMEL | Consulta ao MMEL com referência documental e identificação da aeronave no OFP. |
| F5 TECHNICAL LOGBOOK | Panes, eventos operacionais, histórico, pendências, diretório por matrícula, registros de voo, status agregado, FLIGHT REPLAY, sincronização, exportação/backup e dois escopos de MASTER RESET. |
| F6 PERF | Pontos OFF → TOC → TOD → ON, correção UTC/FOB inclusive após ON, coleta entre TOC/TOD, amostras, histórico e PERF FACTOR por matrícula. Reset de fator restrito à matrícula; reset global de dados apenas via FULL F5/F6 DATA RESET em F5. |
| F7 W&B | Adiado. O tablet do Black Square já atende à função no simulador. |

### Invariantes operacionais e acesso

- F5: 1=LOG FAILURE; 2=THIS FLIGHT; 3=HISTORY; 4=STATUS; 5=OPEN ITEMS; 6=AIRCRAFT; 7=SYNC; 8=EXPORT; 9=LOG EVENT; 10=EVENT HISTORY. FLIGHT REPLAY fica em 6=AIRCRAFT, por voo. O histórico não altera o OFP ativo. Eventos operacionais não contam como panes abertas. O campo MAINTENANCE é uma categoria de anotação, não um programa de manutenção.
- F6: fonte única de pontos de voo. F5 consulta dados sem cópia persistente; horas registradas são OFF→ON (não block time), combustível é a diferença de FOB; a data do OFP não prova a data do voo. A ordem do replay relativa a OFF é estimada porque os pontos F6 não armazenam data absoluta; ocorrências ambíguas ficam separadas. Não há telemetria gravada.
- Em 7=SYNC, MASTER RESET F5 elimina panes/eventos de todo o livro privado, preservando F6. FULL F5/F6 DATA RESET elimina também pontos/amostras/fatores/revisões de reset de fator de todas as matrículas desse livro. Ambos preservam dispositivos vinculados, configurações e OFP ativo. MASTER UNLINK desvincula dispositivos e preserva dados persistidos. O reset completo incrementa `performance_generation` além de `log_generation`; a proteção contra gerações antigas não exclui backups externos nem impede uma importação manual deliberada. Atualize os dispositivos antes de usar o reset completo.
- Interfaces de referência: `data-card/logbook.js`, `logbook-model.js`, `logbook-sync.js`, `aircraft-log.js`, `flight-replay.js`, `performance-view.js`, `performance-phases.js`, `perf-model.js`. RPCs: `public.starship_logbook_device(jsonb)` e `public.starship_aircraft_performance(jsonb)`. Migrações versionadas em `supabase/migrations/`. O nome do arquivo no Git não precisa coincidir com o timestamp registrado pelo servidor.

## Validação e pendências atuais

Os resultados abaixo são evidências históricas de cada entrega, não uma suíte integral executada sobre o HEAD atual. Os testes sintéticos de RPC foram revertidos; não foram executados resets reais do proprietário.

| Entrega | Evidência |
| --- | --- |
| F6 FLIGHT POINTS | 14 casos de sequência/conversão e 8 verificações SQL de compatibilidade com amostras; teste integrado da RPC com correções, rejeição de conflito e segunda leitura. |
| Aircraft Directory | 13 testes de modelo; RPC com isolamento, fatores, correções, paginação e credenciais. |
| LOG EVENT | 15 testes de modelo + 13 de regressão Aircraft Directory; RPC de sincronização, edição, isolamento e reenvio. |
| FLIGHT REPLAY | 14 testes de modelo, incluindo meia-noite, isolamento, correções e registros incompletos; conferência estática. |
| MASTER RESET | Testes integrados de ambos os escopos antes e depois da migração, com dois livros, três dispositivos e duas matrículas; isolamento, preservação do pareamento, bloqueio de fila F5/escritas F6 antigas e confirmações obsoletas, novas gravações permitidas. |

Próximo ciclo: estabilização, não expansão automática de funcionalidades.

1. Sincronizar o workspace local do Codex com a publicação e preservar alterações locais legítimas. Não sobrescrever trabalho não commitado.
2. Rodar a suíte integral do ambiente local e os testes adicionais versionados em `test/`, incluindo `flight-points.test.mjs`, `aircraft-log.test.mjs`, `log-event.test.mjs`, `flight-replay.test.mjs` e `flight-point-correction-samples.sql` em ambiente isolado. O repositório publicado não contém a suíte integral do workspace histórico.
3. Validar em navegador real F1–F6, PWA/cache, teclado, navegação, identidade CRT, OFP ativo, seleção por matrícula, correções, sincronização e confirmação/cancelamento dos resets. Para reset, usar exclusivamente livro de teste; não apagar registros reais. Verificar clientes em múltiplos dispositivos/abas e recarga após mudança de geração. Confirmar também pendências históricas de uplink/SimBrief, incluindo mínimo de chegada, e boot visual/sonoro, quando pertinentes. O deploy não comprova esses comportamentos.
4. Investigar as limitações conhecidas antes de mudar cálculos: a auditoria histórica registrou F1 exibindo CHECKS MET quando o calculador retorna PARTIAL; verificar no código atual se ainda ocorre e, se confirmado, propor correção de comunicação sem extrapolar cartas nem alterar o AFM sem autorização.
5. Manutenção dedicada, exportação consolidada e demais propostas futuras não foram autorizadas como implementação neste ciclo; preservar o escopo atual. MAINTENANCE em LOG EVENT e a exportação já existente não equivalem a essas propostas.

## Ambiente de trabalho e continuidade

- ChatGPT (projeto Starship EFB) e Codex compartilham o GitHub como referência de código. ChatGPT opera remotamente quando dispõe das ferramentas; Codex pode acessar o workspace local, testar e depurar no navegador. Não presuma que alterações remotas já estejam na estação.
- Caminhos históricos da estação do proprietário: `outputs/starship-takeoff-efb/` (desenvolvimento, testes, referências; `performance-source.md` e `npm test`) e `work/github-publish/site/` (cópia Git para publicação). Verifique a existência, sincronização e o estado dessas árvores antes de usá-las; não se pressupõe acesso local pelo chat.
- O chat EFB no antigo projeto Alan é uma referência histórica de aprovações. A continuidade atual ocorre no projeto Starship EFB. Consulte mockups aprovados, arquivos de referência e código real, em vez de depender da memória da conversa.
- Inicie tarefas complexas pelo objetivo, SHA de partida, fontes pertinentes e escopo. Aplique AGENTS.md. Ao terminar, atualize este documento e informe o estado de teste, integração, migração e publicação. Quando a conversa crescer a ponto de comprometer a consistência, consolide o estado e inicie um novo chat no mesmo projeto.


## RCP — aquisição e consolidação documental · 11/12/2026

- Aquisição encerrada pelo proprietário; consolidação documental autorizada. Base 3a6c6a04a1fc44b1d3cbd77f24c17da129b0a89c. Sem alteração funcional, migração ou deploy.
- `docs/performance/rcp/`: 16 tabelas, 628 pontos, 32 combinações (ISA -30 a +37 °C, 11000–14500 lb), 8 grupos vazios, 2 cartas. Hashes e referências disponíveis registrados; imagens não republicadas. 7 discrepâncias IAS/TAS >8 kt, 4 flags adicionais; 11 em quarentena, 617 sem flags (não validados). `rcp-validated.json` bloqueia uso em runtime. Cartas amostradas manualmente, não digitalização metrológica definitiva.
- Próxima ação: concluir segunda conferência independente, confirmar revisão/paginação/erratas, resolver flags e transições, refinar cartas e validar metodologia. Só então motor RCP e Cruise Optimizer, preservando MNOP e aprovando mockup antes de F2/F6. Não assumir equivalência de PERF FACTOR. Ver `rcp-validation.md` e `rcp-source.md`. Pendências de estabilização anteriores continuam abertas.

## RCP — segunda leitura e proposta de modelagem · 12/12/2026

- Base 16759fd839f22ccc5b7b75921e2f73f51d249bae. Segunda leitura manual pelo mesmo assistente: 2520 células IOAT/OAT/torque/IAS/TAS + 628 FF por motor, 0 divergências, oito grupos vazios. Nove hashes tabulares e dois de cartas conferidos contra arquivos originais. Dados brutos inalterados. Evidência e rotina de conferência em `docs/performance/rcp/rcp-second-reading.json` e `verify-second-reading.mjs`.
- 11 nós em quarentena integral, sem errata confirmada; 617 candidatos apenas para protótipo offline; 0 aprovados para runtime. Calibração dos eixos refinada via projeções de pixels e ajuste linear; traçados continuam amostras preliminares. Referência complementar AFM p. 2-3/2-5 explica plausibilidade da mudança de regime de velocidade/potência; screenshot indisponível, edição do POM não confirmada. Proposta conservadora bloqueia intervalo aberto 10000–12000 ft e extrapolação no extremo frio; ver `rcp-model-proposal.md` para regras e casos de teste ainda não executados.
- Próxima ação: aprovar critérios de exclusão/metodologia e tratamento da fonte incompleta para simulação; desenvolver protótipo offline e validar, sem modificar MNOP ou F2 até aprovação do mockup e testes. Revisão por outro revisor, páginas/edição/erratas, transição e rastreio gráfico definitivo permanecem pendentes. Deploy e banco inalterados; estabilização anterior continua aberta.

## RCP — protótipo offline · 11/12/2026 BRT

- Base 1df4ae1cea063d0d08826d96f08dd31ed6e567bf. Branch de pesquisa `research/rcp-prototype`: implementação isolada em `docs/performance/rcp/` e evidências; não integrada ao runtime. 35 grupos de teste executados em JavaScript remoto, zero falhas, incluindo 617 nós candidatos e 11 rejeições. Wrapper Node e regressão integral local pendentes. Ver `rcp-prototype-report.md`. Não confundir branch ou teste isolado com produção.
- Interpolação trilinear, bloqueios, correções aproximadas de gelo, triângulo de vento e integrador TOC–TOD com entradas explícitas. Caso Speed ISA -30/12500/FL200 corretamente recusado por vértice em quarentena; dois demais casos concordam aproximadamente. Nenhuma recomendação ou adaptação OFP implementada. 0 pontos aprovados para F2.
- Próximo passo: revisar protótipo, ampliar testes de domínio/trajetória, projetar comparador com MNOP e adaptação OFP, aprovar metodologia final e mockup antes de runtime. Bloqueios documentais e estabilização anterior persistem. Último deploy funcional 56e2114; banco inalterado.

## RCP — comparador experimental MNOP × RCP · 11/12/2026 BRT

- Base b7bfbcce9ad4fdabc8186a290197ec7d73a6b28c, branch research/rcp-prototype, PR #6 draft. Comparador offline e adaptação OFP em `docs/performance/rcp/cruise-comparator.mjs`; MNOP existente importado sem alterações. Protótipo RCP aceita transições iniciais/finais com orçamento do OFP. 23 novos testes + 35 grupos RCP de regressão executados remotamente, 58 aprovados, 0 falhas. Evidência e limitações em `cruise-comparator-results.json` e `cruise-comparator-report.md`; wrappers Node, OFPs reais e regressão integral pendentes.
- Compara mesma missão nominal, mínimo de chegada explicitamente informado em lb (não inferido de plan_landing), sem PERF FACTOR, sem alteração de OFP. Objetivos economy/speed; empate experimental 1 lb/1 s; sem mínimo, sem recomendação. Único regime elegível não significa superioridade sobre o não avaliado. Estimativas de pesquisa não são autorização operacional. 0 pontos RCP aprovados para F2.
- Próxima ação: revisar a metodologia, testar OFP real anonimizado e origem do mínimo, definir critérios finais e apresentar mockup CRT F2 para aprovação. Preservar F6 e validar regressão antes de integração e publicação. Pendências anteriores de fontes e estabilização permanecem. Main e último deploy funcional 56e2114 inalterados; sem migração.

## RCP — mockup F2 e contrato de uplink · 11/12/2026 BRT

- Base e1984f810bc75463e3a466d00c71998e91984152; referência visual em `docs/performance/rcp/f2-crz-mockup.md` aprovada por Alan em 11/12/2026 (BRT). Mantém F2 CRT, MNOP padrão, comparação nominal separada do PERF FACTOR e seleção manual; RCP continua não aprovado para runtime. F6 não deve misturar amostras. Nenhuma alteração visual funcional.
- Edge Function simbrief-uplink v17 ACTIVE consultada em modo leitura: mínimo = min_takeoff - enroute_burn, com consistência de extra_optional/plan_takeoff e tolerância 5 lb. GitHub cruise.js diverge no alvo vsPlanLb e não possui minimumArrivalFuelLb; tabela MNOP idêntica. 8/8 casos sintéticos executados sobre fonte implantada recuperada (sem chamada live), evidência em `uplink-minimum-evidence.json`. Sem OFP real anonimizado localizado; validação E2E pendente. Reconciliar fontes antes de integração, não inferir mínimo de plan_landing. Sem alteração Supabase/deploy.
- Próxima ação: implementar e validar em branch isolada a referência visual aprovada, preservando o bloqueio RCP e a lógica MNOP; obter OFP JSON anonimizado, validar metodologia e dados RCP, completar agregações, contrato e isolamento F6, regressão e autorização de publicação. Main e último deploy 56e2114 inalterados.

## RCP — aprovação visual F2 CRZ · 11/12/2026 BRT

- Alan respondeu «Aprovado.» à solicitação de aprovação visual do mockup F2 CRZ apresentado no chat. Referência: commit 24c17a3ba8ee987e9be60befe600c5223d3ef07c, PR #6 draft e `docs/performance/rcp/f2-crz-mockup.md`. A aprovação cobre o layout e o fluxo demonstrado, preservando o CRT monocromático, seleção manual e comparação nominal. Não implica aprovação de dados RCP para runtime, alteração das equações, migração F6 ou autorização de publicação.
- Próximo ciclo: preparar implementação isolada, reconciliar o contrato de mínimo de chegada com a Edge Function existente, completar agregações RCP e validar OFP real anonimizado. Manter RCP indisponível para seleção efetiva até validação técnica e isolamento das amostras F6; manter MNOP e seu PERF FACTOR. Testes integrais, teclado/navegador/PWA e autorização de publicação continuam pendentes. Nenhuma alteração funcional nesta aprovação.

## RCP — implementação isolada do F2 CRZ · 11/12/2026 BRT

- Base f2fa5319ed8831ce1ba3217f5650101db78d8f6e; PR #6 draft. Layout aprovado implementado em data-card/ na branch isolada. Seletor, comparação, objetivo e estados; MNOP ativo preservado, RCP bloqueado em HTML e lógica. Payload de pesquisa opcional ainda não implantado no uplink. Sem recomendação efetiva RCP ou alterações F6. Reconciliado mínimo de chegada no cruise.js com v17 observada anteriormente; tabela MNOP inalterada.
- Agregação temporal RCP por nível/total e contrato experimental em docs/performance/rcp/. 13 novos testes + 58 regressão (71/71 JS remoto), checagem estática IDs/sintaxe adaptada e renderização simulada legado/sem OFP. Não equivale a browser, PWA, teclado ou regressão integral. Ver `f2-integration-report.md`, resultados e suíte. Nenhum OFP real, 0 nós RCP aprovados para runtime.
- Próxima etapa: validar OFP JSON real anonimizado e critérios de fonte, metodologia e F6 (regime efetivamente voado, amostras segregadas), contrato e regressão integral. Bloqueio mantido até aprovação técnica e autorização de publicação. Main, deploy e Supabase inalterados.

## RCP — primeiro OFP genuíno (JSON v2) · 12/12/2026

- Base e2ddc1f4c983d6e8a4d01184c2d7cd5636ed105e; PR #6 draft. OFP STAR fornecido pelo proprietário, lido integralmente em arquivo local; nenhum dado pessoal, OFP bruto ou identificador de conta versionado. Ensaio em JavaScript isolado com fontes Git recuperadas e projeção reduzida fiel dos campos pertinentes (não teste HTTP/live, Node wrapper ou browser).
- Formato observado: navlog array, time_leg/time_total/est_time_enroute em HH:MM:SS e time_generated ISO 8601. Edge v17 solicita json=1 e espera tempos numéricos em segundos e geração Unix; o JSON v2 original é rejeitado pelo adaptador (OFP_PHASE_TIMES) e pelo parser servidor (Invalid flight data). MNOP isolado calcula combustível, mas não tempo enroute. Conversão experimental em cópia, apenas tempos/datas, sem alteração da fonte ou de tolerâncias. Obter o mesmo OFP via json=1 para validar contrato efetivamente utilizado; não alterar produção por divergência de formato v2.
- Balanços de massa e tempo fecham exatamente no caso. Após normalização, MNOP OFF/ON concorda com a fonte v17 recuperada; RCP em FL370 bloqueado por MISSING_VERTEX (ISA +10 / 14500 lb / 37000 ft, célula nula confirmada no raw), com peso inicial entre 13000 e 14500 lb e ISA entre 0 e +10. Não extrapolar nem substituir nó ausente. Os dois objetivos e estados anti-ice retornam NO_RECOMMENDATION, pois MNOP abaixo do mínimo OFP e RCP não avaliado; F2 mantém MNOP, RCP bloqueado e SUGGESTED MODE vazio. RECMD-1800 do perfil SimBrief não equivale aos modelos POM a 1600 RPM.
- Ensaios sintéticos da sessão anterior: 71/71 reexecutados em isolate JS, sem teste integral Node/navegador. Probes: diferenças de +/-1 s no TOD rejeitadas, tempos intermediários inconsistentes ou ausentes aceitos, trecho de distância zero com 1 s rejeitado, texto inválido em extra_optional tratado como ausente. Não alterar critérios sem evidência.
- Etapa 06 parcialmente validada: caso real demonstra comportamento fail-closed, mas não comparação completa entre dois regimes. Próximos insumos: JSON no formato json=1 do mesmo OFP e pelo menos um OFP genuíno dentro da cobertura de ambos os modelos (por exemplo nível intermediário; verificar todos os vértices). Depois F6 por regime efetivamente voado, qualificação RCP, uplink, regressão integral e publicação autorizada. Sem mudança funcional, banco, migração, merge ou deploy.

## RCP — validação de dois OFPs genuínos json=1 · 12/12/2026

- Base de ensaio 7000fe91fb52e39c20079f36c9cca0b9e0cdc42a; PR #6 draft. Dois arquivos integrais fornecidos pelo proprietário, FL260 e FL370, formato json=1, sem conversão manual. Parser v17 recuperado do Supabase executado em isolate JS com relógio de replay fixado em geração +1h para cada OFP; não chamada HTTP ou deploy. Código dos módulos recuperado do GitHub e da função v17; apenas adaptação de imports/exports para execução no isolate. Não versionar OFPs, identificadores ou conteúdo privado.
- Os dois OFPs foram aceitos pelo parser v17 e adaptador de pesquisa; 4/4 previsões MNOP (dois OFPs x anti-ice off/on) idênticas em JSON aos resultados do código v17. Inputs preservados. Balanços massa/tempo exatos. FL370 reproduz o caso anterior (mesma geração, mesmas grandezas físicas); a incompatibilidade de formato v2 não exige alteração no contrato json=1. FL260 é um novo planejamento, não um experimento com todas as variáveis controladas: combustível e meteorologia atualizados.
- FL260: distância em nível 330 NM, ISA -14 a -12 C, ZFW 11880 lb, TOC 13828 lb, mínimo chegada 1005 lb; OFP cruzeiro 736 lb/3123 s, subida 224 lb/834 s, descida 207 lb/1288 s; enroute 5245 s. MNOP off: cruise burn 827.563272 lb, arrival 913.436728 lb, enroute 5669 s, TAS 321.974083 kt. RCP off: cruise burn 862.051674 lb, arrival 878.948326 lb, enroute 5601 s, TAS 328.488236 kt. RCP menos MNOP arrival -34.488402 lb e tempo -68 s. MNOP on: burn 818.144104 lb, arrival 922.855896 lb, enroute 6018 s. RCP on: burn 864.482829 lb, arrival 876.517171 lb, enroute 5998 s. Delta arrival -46.338725 lb, tempo -20 s. Comparações completas, mas ambos BELOW_INPUT_MINIMUM. Perfis nominais 1600 RPM não equivalem a RECMD-1800 do OFP.
- FL370: RCP MISSING_VERTEX 10/14500/37000 em todos os cenários, sem delta. MNOP off arrival 874.270989 lb/enroute 5960 s; on 875.500417 lb/6265 s; mínimo 961 lb. Os 8 cenários (2 OFPs x 2 anti-ice x 2 objetivos) NO_RECOMMENDATION; F2 activeMode MNOP, rcpSelectable false, suggestedMode null. Em FL260 a mensagem decorre de ambos abaixo do mínimo; em FL370 MNOP abaixo do mínimo e RCP não avaliado.
- Convergência RCP FL260 OFF, passos máximos 10/5/1/0.1 NM: burn 862.0516739944 / 862.0517388006 / 862.0517401428 / 862.0517404141 lb; diferença 10 vs 0.1 NM 0.00006642 lb, tempo 0.000456 s. ON: 864.4828291860 / 864.4828824604 / 864.4828852954 / 864.4828859800 lb. Não confundir convergência numérica local com precisão física, nem alterar passo.
- Etapa 06: objetivos de compatibilidade json=1, comparação quantitativa completa dentro da malha e bloqueio fora da cobertura satisfeitos. Casos genuínos sem margem positiva não exercitam recomendação positiva; lógica de elegibilidade/objetivos já coberta por testes sintéticos. Não constitui qualificação RCP, validação por telemetria, revisão independente, regressão integral Node/browser ou teste HTTP. Próximo passo: especificar F6 segregado por matrícula, flight ID e regime efetivamente voado, manter MNOP legado e impedir amostras RCP antes da qualificação; sem alteração funcional, migração, merge ou deploy. RCP permanece bloqueado.

## RCP — Etapa 07: contrato e protótipo de segregação F6 · 12/12/2026

- Base 54716f096c311e53ab87f67647731729ef5f0633; PR #6 draft, main 1df4ae1, workflow 48887608848 (último funcional 56e2114) completed/success conferido. Supabase read-only: 10 migrações, última 20261211221650 f5_full_data_reset; estrutura e RPC efetivamente implantada consultadas sem ler registros privados. RPC atual não valida regime/basis no save e fator/reset só por livro/matrícula. Não inferir contaminação de dados existentes.
- `docs/performance/rcp/f6-regime-contract.md`: contrato proposto de identidade livro/matrícula/regime, histórico legado, evidência manual por intervalo estável, F5/F6 pontos únicos por voo, versionamento, idempotência, bloqueio de writes legados antes de RCP, escopos de reset e testes pendentes. Nenhuma fórmula, tabela ou limite alterado.
- `f6-regime-contract.mjs` e `f6-regime-contract.test.mjs`: protótipo offline, sem import no runtime. 24/24 grupos executados em JS isolate, inclusive segunda execução dos blobs commitados. RCP sempre LOCKED (factor null), MNOP legado identificado por basis/profile exatos sem alegar verificação retrospectiva, evidência F2 não aceita, partição livro/matrícula/regime e vínculo flight/tail. Não é validação SQL, de concorrência, autenticação ou de UI.
- Etapa 07 parcialmente concluída (contrato e protótipo). Próximo: aprovar mockup de confirmação do regime efetivo, histórico e reset; implementar migração não aplicada e integração compatível F2/F5/F6, testar em ambiente isolado e só então qualificar RCP. Sem mudança runtime, migração, merge, deploy ou alteração de dados. Não confundir proposta de protocolo com garantia de persistência.

## RCP — Etapa 07: mockup F6 PERF aguardando aprovação · 12/12/2026

- Base 3fd2812168c1c0646dd422c9bf93af3e5164fa5f; PR #6 draft. Proposta visual e de fluxo registrada em `docs/performance/rcp/f6-perf-mockup.md` e apresentada em mockup interativo no chat. Preserva navegação, CRT, pontos únicos e campos existentes; confirmação manual do regime efetivo por intervalo, F2 planejado separado, RCP bloqueado, filtro de histórico independente, reset com escopo explícito matrícula/regime. Números sintéticos, sem dados reais ou persistência.
- Aguardando aprovação explícita da interface e escopo de reset. Nenhuma mudança em data-card/, Supabase, migrações, main ou deploy neste ciclo. Não equivale a teste visual do EFB real. Etapa 07 permanece parcial; próxima ação após aprovação: implementar integração isolada e validação de persistência, compatibilidade e regressão conforme f6-regime-contract.md. Qualificação RCP permanece pendente.

## RCP — Etapa 07: integração frontend MNOP com gate RCP · 12/12/2026

- Base 00944f7b783e8414f3b49290b8f7bdd355da8c92; PR #6 draft. Alan respondeu «Prossiga.» após apresentação do mockup; interpretado como aprovação do layout/fluxo e escopo proposto, não autorização para migração/deploy. Mudanças isoladas em data-card: START seleção manual MNOP (RCP disabled), END estabilidade, REVIEW regime/evidência, HISTORY filtro independente e auditoria de inconsistentes, MASTER RESET MNOP explícito, resumo de cruzeiro medido separado da referência planejada. Cache por livro/geração/matrícula/regime; F2 mantém MNOP. Amostra pendente legada sem evidência não é relabelada/regravada; revisar histórico ou iniciar novo draft. Preservados campos, CSS, Station Bitmap, pontos únicos, equações MNOP e correções.
- RPC v1 atual ainda é MNOP-only; frontend envia campos adicionais de regime/evidência na amostra e revisão no reset (servidor v1 não valida revisão no master reset nem regime). Não alegar isolamento SQL; não ativar RCP. Última migração consultada 20261211221650. Nenhuma alteração Supabase ou deploy. Sem ambiente PostgreSQL isolado/CLI disponível; migração e concorrência pendentes.
- Validação antes de commit: 17/17 checagens JS isoladas (incluindo 24 casos numéricos MNOP equivalentes, regressão sugestão, classificação e gates, sintaxe adaptada e IDs), 24/24 testes contrato offline. Não teste de navegador, PWA, RPC nem regressão integral. Próximo: revisar e testar camada de persistência não aplicada; testar UI real, recuperação de draft e sincronização em ambiente isolado, depois qualificar RCP.

## Histórico técnico preservado

As seções seguintes registram o estado e os testes na data de cada intervenção. Para situação de publicação e pendências atuais, prevalecem as seções acima.

## Auditoria de alertas F1–F6 · 07/12/2026

- Inventário atualizado em `outputs/starship-alertas-auditoria.md`. Inclui textos exibidos, condições, ações aplicáveis, variantes com dados dinâmicos e confirmações administrativas. Alterações restritas à documentação.
- Base conferida em `f38b37e` na árvore de publicação e na árvore local de desenvolvimento. O resumo F1 exibe `CHECKS MET` quando o calculador devolve `PARTIAL`. Em F6, os pontos implementados são OFF → TOC → TOD → ON. A coleta de amostras de cruzeiro abre após TOC e fecha em TOD.
- Em F2, `BELOW OFP MIN` exige `minimumArrivalFuelLb` e tem `BELOW PLAN` como variante sem esse campo. O gerador local de cruzeiro pode fornecer o mínimo e `data-card/cruise.js` usa o plano no retorno do seu gerador. O cliente publicado lê o dado de uma resposta do endpoint configurado.
- Validação local concluída com `npm test` em `outputs/starship-takeoff-efb/` (71 passaram). Na árvore de publicação, uma checagem adicional da função de mensagens verificou as explicações dos 29 códigos SQL distintos das migrações locais e 7 casos representativos de alerta, além de `ON PLAN` sem popup.
- Ficaram pendentes a verificação visual no navegador e a validação com os serviços remotos (SimBrief, incluindo o envio do mínimo de chegada, e Supabase, incluindo fluxos de sincronização e reset). Textos externos de exceções são variáveis por serviço e navegador.

## Boot CRT aprovado · 07/12/2026

- Objetivo e base: aplicar o protótipo aprovado `starship-boot-completo-com-logo.html` sobre `f38b37e`. Implementado nas árvores de desenvolvimento e publicação.
- Sequência: aquecimento CRT, contagem de memória, leitura da unidade A, logotipo Beechcraft Starship com barra de carregamento, `SYSTEM READY` e abertura do F1. A fase em modo texto dura de 26 a 42 segundos. O ritmo interno e a apresentação do logotipo também variam. O relógio UTC e os efeitos CRT existentes continuam ativos.
- O WAV sintetizado integra o cache offline da publicação. A animação avança independentemente do áudio. Quando há bloqueio de reprodução automática, uma interação durante o boot pode liberar os trechos restantes. A preferência de movimento reduzido continua abrindo o F1 diretamente.
- Validação: 71 testes locais aprovados. Uma checagem adicional do código de produção simulou os seis trechos de áudio, o terminal, o logotipo, a barra a 100%, `SYSTEM READY`, a abertura do F1 e o caminho de movimento reduzido.
- Registro histórico: a alteração foi aplicada localmente; naquela data, a conferência visual/sonora e a publicação estavam pendentes. A situação específica do boot no navegador permanece a verificar, sem inferir o resultado a partir do deploy geral.

## Atenção nos menus F1–F6 · 07/12/2026

- Os alertas que pedem ação sinalizam seus respectivos botões, inclusive em módulos inativos. O indicador se apaga quando a condição é resolvida. A falha global de importação sinaliza SIMBRIEF UPLINK.
- O destaque alterna texto e fundo com o tom de alerta existente e fica estático com movimento reduzido. Estados normais, buscas vazias e filas transitórias ficam sem destaque. No F1 e F3, os pedidos iniciais de dados passam a sinalizar após um OFP válido ou entrada manual.
- Validação local: 73 testes aprovados, incluindo classificação e resolução de alertas dos seis módulos.

- Ajuste de paleta: mensagens, indicadores e botões de alerta usam apenas os tons de fósforo verde do CRT. Os botões piscam por inversão de fundo e texto, preservando o destaque fixo com movimento reduzido. Os 73 testes continuam aprovados.

## Vento com rajadas em F1 · 07/12/2026

- O F1 recupera direção e vento sustentado do METAR de origem quando o uplink omite o vento por haver rajadas. Para 30022G32KT, os campos recebem 300° e 22 kt. O grupo completo permanece no METAR exibido. A leitura aceita direção fixa dentro dos limites do campo e não substitui valores estruturados divergentes.
- Validação local: 74 testes aprovados, incluindo o exemplo, aeroporto divergente, observações RMK, vento variável com rajada e velocidade fora do limite.

## F6 · Correção de FLIGHT POINTS · 11/12/2026

- Proposta implementada na árvore de publicação, base `d55aaf576c9b`: EDIT por ponto confirmado, SAVE CORRECTION e CANCEL, mantendo eventos, sequência OFF → TOC → TOD → ON e encerramento original das fases. O carregamento de F6 consulta novamente os pontos persistidos. A correção atua sobre o OFP selecionado, inclusive após ON; a lista HISTORY permanece de consulta.
- RPC `phase-correct`: valida UTC/FOB com todos os pontos confirmados, inclusive após meia-noite, compara o registro original para evitar sobrescrita concorrente e rejeita conflito de UTC ou combustível com amostras de cruzeiro. Atualiza somente `performance_flights.points`, sem alterar referência, amostras, eventos ou fatores. Migração aplicada ao Supabase de produção em 11/12/2026, preservando as operações anteriores da RPC.
- Validação: 13 casos da função de sequência e um caso de conversão KG/LB executados com o código das funções (14 passaram); 8 casos de compatibilidade UTC/FOB com amostras passaram em consulta PostgreSQL somente leitura, usando valores sintéticos. Testes reproduzíveis em `test/flight-points.test.mjs` e `test/flight-point-correction-samples.sql`. Teste integrado da RPC executado com voo e dispositivos sintéticos em subtransação revertida: correção de OFF/TOC/TOD/ON, leitura por segundo dispositivo, rejeição de conflitos UTC/FOB e de edição concorrente, preservação dos demais pontos, eventos, referência e amostras. Publicação confirmada no commit cb562e5. Pendentes: suíte completa e teste visual/teclado no workspace local, que deverá ser sincronizado com a publicação.

## F5 · Aircraft Directory / Flight Records · 11/12/2026

- Primeira etapa da evolução do livro técnico, base `cb562e5d9ac7`: opção 6=AIRCRAFT, seleção independente por matrícula, histórico dos pontos F6, totais de voos concluídos, tempo e combustível registrados, panes abertas e PERF FACTOR ativo. A data exibida é a do OFP, não necessariamente a data real da decolagem. Não contabiliza pousos adicionais ou horas não registradas.
- Preservados os códigos 1–5, 7 e 8 e os fluxos de panes, sincronização e exportação. Restringidos vínculos e seleção de incidentes à própria matrícula. A consulta não troca OFP, dados ou fator ativo de outro módulo. F6 permanece fonte única de pontos de voo, sem cópias persistentes. A atualização consulta dados do servidor por matrícula; não cria livro ao consultar.
- RPC adiciona apenas leituras aircraft-list e aircraft-flights, com o mesmo controle de livro privado, credencial de dispositivo e escopo por matrícula. Migração aplicada ao Supabase de produção. Os 13 testes de consolidação passaram no Node.js com os arquivos do modelo e dos testes conferidos por hash e as funções de relógio existentes reproduzidas sem alterações. O teste integrado da RPC passou com dois livros privados, três dispositivos, duas matrículas, fatores independentes, correção de F6 refletida em F5, referência preservada, paginação de 102 registros, rejeição de credenciais inválidas/revogadas e leitura F6 preexistente. Todos os registros sintéticos foram revertidos. Publicação confirmada no commit e40d784. Pendentes: suíte completa e teste visual/teclado no workspace local, que deverá ser sincronizado com o GitHub. Naquela etapa, Log Event, manutenção, replay e exportação consolidada eram propostas futuras. LOG EVENT e FLIGHT REPLAY foram publicados posteriormente (ver tabela atual); manutenção dedicada e exportação consolidada continuam fora da entrega atual.

## F5 · Log Event · 11/12/2026

- Segunda etapa, base `e40d784828b6`: 9=LOG EVENT e 10=EVENT HISTORY; categorias WEATHER, OPERATIONAL, ATC, PERFORMANCE, SYSTEM, MAINTENANCE e OBSERVATION. Registra data/UTC, fase, descrição e ação opcional, vinculadas à matrícula e ID do OFP. Novos eventos usam o OFP ativo; histórico por matrícula permite correção individual e observações. Eventos são identificados por recordType=EVENT e não integram os contadores de panes nem OPEN ITEMS. MAINTENANCE é anotação, não programa de manutenção.
- Aproveita o envelope JSON, fila, sincronização, backup/exportação e trilha de auditoria de F5, sem novas tabelas, RPCs ou migrações. Para compatibilidade com o formato antigo, o status persistido é RESOLVED e o campo failure recebe EVENT · categoria; a interface nova apresenta RECORDED. Dispositivos com versão anterior podem exibir eventos como relatórios encerrados até atualizar.
- Validação: 15 testes Node do LOG EVENT e 13 testes de regressão do Aircraft Directory aprovados (28/28). Arquivos de modelo e testes conferidos por hash com o GitHub; funções de relógio existentes reproduzidas no ambiente de teste. RPC de sincronização preexistente validada com dois livros e três dispositivos sintéticos, gravação e leitura do evento e pane, edição, isolamento privado e reenvio idempotente; registros fictícios revertidos. Conferência estática dos controles HTML e dos comandos 9/10. Pendentes: suíte completa, teste visual/teclado no navegador real e integração do workspace local. Não altera cálculos AFM ou modelos F6. Publicação confirmada no commit 43d29b7; atualizar todos os dispositivos para distinguir eventos de panes.

## F5 · Flight Replay · 11/12/2026

- Terceira etapa, base `43d29b7909d2`: botão FLIGHT REPLAY por voo no diretório 6=AIRCRAFT; reconstrói OFF/TOC/TOD/ON, FOB, flag de evento F6, panes e ocorrências operacionais F5. Consulta por matrícula e ID do voo, sem alteração do OFP ativo. Inclui voos com registros F5 sem pontos F6, sem acrescentá-los aos totais de voos concluídos/tempo/combustível.
- Limite dos registros: F6 armazena somente HH:MM UTC, não a data absoluta do ponto. Alinhamento pelo OFF e ordenação relativa (inclusive meia-noite) explicitamente estimados; data F5 permanece visível. PREFLIGHT e POSTFLIGHT aparecem em grupos próprios, TAXI e ocorrências fora do intervalo ou sem referência válida ficam sem posicionamento. Não se usa data de criação/edição do relatório como horário real da ocorrência. Histórico de correções continua disponível no detalhe original; não é telemetria nem animação da trajetória.
- Sem novas tabelas/RPCs, migrações ou alterações dos cálculos AFM/F6. 14/14 testes executados com sucesso no Node.js 22.16.0, usando o módulo e o arquivo de testes conferidos por hash Git e as funções importadas reproduzidas do código existente. Conferência estática da integração com o diretório de aeronaves e da navegação para detalhes de panes/eventos. Publicação confirmada no commit fae7554. Pendentes: suíte completa do workspace local, sincronização do workspace e teste visual/teclado no navegador (o ambiente de validação bloqueou a navegação para o arquivo local). LOG EVENT publicado com sucesso no commit `43d29b7909d2`.

## F5 · Master Reset scopes · 11/12/2026

- 7=SYNC: MASTER RESET F5 apaga panes e eventos de todas as matrículas do livro privado, preservando F6. FULL F5/F6 DATA RESET apaga também pontos de voo, amostras, fatores e revisões de reset de fator. Mantém dispositivos, configurações e OFP ativo; a matrícula ativa continua visível, mesmo sem registros. Ambos exigem confirmação individual e aviso de irreversibilidade. Nenhuma ação de reset é executada ao instalar a migração.
- Nova coluna performance_generation no livro privado; reset completo incrementa log_generation e performance_generation, sob o bloqueio transacional existente. Escritas F6 anteriores ao reset e clientes antigos sem geração são bloqueados após o primeiro reset completo. Confirmações de reset completo obsoletas são rejeitadas. Cache de F5 usa geração já existente; F6 invalida fatores, históricos, pontos e rascunhos locais ao detectar nova geração; precisa reabrir F6 para recarregar. Sem alterações em fórmulas, AFM, pareamento ou tabelas de dados operacionais.
- Migração testada em subtransação revertida no Supabase: dois livros, três dispositivos, duas matrículas, reset simples preservando F6, reset completo apagando todas as categorias de dados somente no livro de teste, dispositivos preservados, cinco ações de escrita F6 obsoletas bloqueadas, cliente antigo e fila F5 antiga bloqueados, confirmação antiga rejeitada e gravação nova permitida. DDL de teste e registros sintéticos revertidos; nenhuma exclusão real. Confirmação da interface captura a geração/livro na abertura; rascunho local persistido passa a incluir o contexto de geração F6. Migração aplicada em produção (20261211221650 f5_full_data_reset). Teste integrado repetido na RPC de produção com dois livros, três dispositivos e duas matrículas: ambos os escopos, isolamento, preservação dos dispositivos, bloqueio de fila F5 e de cinco escritas F6 obsoletas, cliente antigo, confirmação obsoleta e novas gravações aprovados; fixtures revertidas. Publicação confirmada no commit 56e2114 (workflow 48887608848). Pendentes: regressão completa no workspace local e conferência visual/teclado em navegador conectado (container sem resolução DNS para o GitHub). Ações explícitas de importação de backup e novos registros não são bloqueadas; reset não equivale a excluir backups externos.
