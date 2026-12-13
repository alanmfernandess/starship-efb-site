# Starship EFB — continuidade do desenvolvimento

## RCP — publicação autorizada · 12/12/2026

- Proprietário autorizou a implementação definitiva/publicação e refinamento posterior. Branch candidata `37e66f7701bafb4fed91a04e4825b70f406d3bbc` integrada à main por fast-forward, preservando o histórico. CI [49044468562](https://github.com/alanmfernandess/starship-efb-site/actions/runs/49044468562) SUCCESS: 85/85 testes Node, regressão dos arquivos protegidos, Chromium 1100×930 e 390×844 aprovados. 
- Supabase `simbrief-uplink` v18 ACTIVE, JWT obrigatório preservado, 11 arquivos da versão implantada conferidos byte a byte contra a candidata. Bundle SHA256 `30311e0c1f293203c2233c8e05964dd919a252de8b50c4648246c592c6340a45`. Nenhuma migração, tabela, dado persistido ou permissão alterada. v17 é referência de rollback; endpoint continua retrocompatível.
- Pages [49045025008](https://github.com/alanmfernandess/starship-efb-site/actions/runs/49045025008) falhou no checkout da dependência Velocity XL (`Repository not found`); não publicou nem removeu o site anterior. Origem e commit pinado indisponíveis também pela API. Recuperada a publicação bem-sucedida [49036956688](https://github.com/alanmfernandess/starship-efb-site/actions/runs/49036956688), artifact 16642688621, ZIP SHA256 `cbb076f996046736e5c028d32a4b5c6738dfeb6986a4cc4a9781db7c5ea327fa` confirmado. Extraídos somente os 35 arquivos públicos Velocity XL já publicados, sem modificar conteúdo. Snapshot Git `f92448f96dab7fc34a111340a7b94c1a6dc940ee`, SHA256 `11b475e0407ed7ad537fde4f8765cbc4fd02a26e490de3333ac5223e67e10ebc`, arquivo `publication/velocity-xl-efb-9c35cefa772b.tar.gz`. Workflow passa a verificar e restaurar essa versão local imutável; nenhum código ou repositório de origem Velocity XL alterado. Não depende de artifact expirável nem de ampliar permissões. Atualizações futuras do Velocity XL requerem atualização deliberada do snapshot a partir de versão autorizada.
- Publicação frontend RCP confirmada: commit funcional `771b0f1320e6fe9017b443b4e3dd5ff42f26cb2c`, Pages [49045373859](https://github.com/alanmfernandess/starship-efb-site/actions/runs/49045373859), job 150861367043, completed/SUCCESS. Artifact 16647011966 SHA256 `dc0db1a571fdedcc061618ba8d44f3f605031d1f8277154874841cc91ba45208` conferido; 35/35 arquivos públicos Velocity XL idênticos byte a byte ao artifact anterior, controles RCP presentes e cache PWA com versão `771b0f1320e6` incluindo módulos RCP. URL pública: https://alanmfernandess.github.io/starship-efb-site/data-card/ . Validar com OFP real (SimBrief), comparar previsões com o Black Square Starship em voos e testar PWA em dispositivo real; o RCP continua nominal, sem extrapolação ou fator MNOP. A proteção de coleta F6 é local por OFP, não sincronizada entre dispositivos. Não confundir testes sintéticos com calibração de voo. GET independente indisponível no ambiente (DNS). O MNOP, suas tabelas e calibração continuam protegidos.



## RCP — integração funcional candidata · 12/12/2026

- Proprietário aprovou explicitamente o mockup F2 e o critério de recomendação. Base main `5d96a4d2e94d0c8e49f3a75997ed90ba48ea2860`; base de pesquisa `8d3678c27b5325ca449d5f8b4242cf1dd71abba1`. Branch `feature/rcp-validated-offline`; nenhuma autorização de publicação nesta etapa.
- F2: seleção MNOP/RCP independente da recomendação, comparação de tempo, trip fuel, chegada e margem do mínimo OFP; RCP nominal/preliminar, sem PERF FACTOR. Render MNOP original preservado; seletor e comparação aditivos. RCP sem suporte em anti-ice e células bloqueadas, sem extrapolação. Novo uplink volta a MNOP; recomendação nunca altera seleção. Mesmo OFP, mesmas permissões fixas das fases não niveladas; detalhes por nível próprios do RCP. F3 e referências F6 continuam MNOP.
- Edge Function candidata versionada em `supabase/functions/simbrief-uplink/`: extração da v17 ativa; index.ts, simbrief.mjs, metar.mjs, cruise.mjs e data/mnop.mjs confirmados idênticos byte a byte. Única mudança no fluxo original: resposta aditiva data.rcp após parse original, com falha RCP isolada; cliente compatível com a v17 sem sidecar. Dados brutos e interpolador RCP idênticos aos blobs de pesquisa. Sem alteração de banco, permissões, JWT, CORS, deploy ou migração. Arquivos da função são candidatos para futura implantação, não a versão ativa.
- F6: coleta MNOP inibida para um OFP após selecionar RCP, inclusive se voltar a MNOP, por marcador local por ID de voo, persistido entre recargas/abas da mesma origem quando storage disponível; fallback de memória na aba. Seleção RCP recusada enquanto houver amostra MNOP não salva do mesmo voo ou operação F6 em curso. Não descartar dados, alterar calibração, histórico, pontos de voo ou registros persistidos. Não há telemetria de regime; marcador não sincroniza entre dispositivos ou clientes antigos, nem cancela escrita já enviada noutra aba. O operador deve registrar amostras MNOP somente quando efetivamente voadas em MNOP. Este é um limite explícito, sem nova migração.
- Evidência desta etapa: 24/24 testes do pacote offline reexecutados no Node 22.16.0; 17 verificações adicionais do código candidato executadas em V8 com módulos extraídos do commit candidato `378ac3c8efa49903c0067adf375d5132ed01333d` e DOM simulado: projeções de referência, recomendação, falhas fechadas, anti-ice, reversão pelo factor, cliente sem sidecar, seleção manual, isolamento por OFP, recarga e indisponibilidade de storage. Sem equivaler a teste de navegador. Sem IDs HTML duplicados; checagem de sintaxe dos módulos alterados. MNOP sintético 1295,0085823856007 lb chegada/7273 s, RCP 1323,8891707053008 lb/7446 s.
- CI [49044405071](https://github.com/alanmfernandess/starship-efb-site/actions/runs/49044405071), commit `114fb94125268c90dd306fb9707eac0a18631d21`: 85/85 testes Node aprovados, comparação de cartas reproduzida (RMSE 0,88 kt, máximo 1,82 kt), verificação Git de módulos protegidos aprovada. Etapa Chromium não executada: ubuntu-latest resolveu para 26.04, incompatível com Playwright 1.51.1; runner fixado em 24.04 para nova tentativa, sem alteração funcional. 
- Testes reproduzíveis de integração e regressão em `test/rcp-integration.test.mjs` e workflow exclusivo da branch de desenvolvimento (não publica). Estado da execução deve ser confirmado pelo workflow, não presumido. Regressão completa do workspace histórico, OFP real, Deno/Supabase ativo, teste de missão no simulador e PWA em dispositivos reais ainda pendentes. DNS local bloqueia clone GitHub e GET independente. Não publicar antes de validação e autorização específica.



## RCP — retomada expressamente autorizada · 12/12/2026

- A ordem de cancelamento abaixo foi revogada pelo proprietário para este novo ciclo. Preservar o histórico anterior e não reutilizar seu código. Base main `5d96a4d2e94d0c8e49f3a75997ed90ba48ea2860`; versão funcional publicada `05b55378dcc21cc10d5d72793fdebe6ab4138a18` (Pages 49036956688 completed/success). Comparação com `56e2114eb34f741385c848e40eca647bb520429c`: somente AGENTS.md e PROJECT-STATUS.md diferem. GET independente da página bloqueado neste ambiente.
- Branch `feature/rcp-validated-offline`: pesquisa isolada em `research/rcp/` sem importação por runtime. Pacote do proprietário reconstruído byte a byte (rcp-raw.json SHA256 `669a7e575073d91fa91bbc3075abdd452b6dd85fdc321b4a8286f5cc7d4d6bde`). 16 tabelas, 628 pontos, 617 reproduzidos, 11 em quarentena, 317/441 centros disponíveis, RMSE 0,88 kt, máximo 1,82 kt. 24/24 testes Node 22.16.0 (8 originais + 16 novos). Dados, testes e motor originais preservados; imagens originais não republicadas. Não qualificado para runtime.
- Investigação: F2 usa projeção MNOP da Edge Function simbrief-uplink v17; resposta atual não contém navlog bruto. Motor de missão RCP independente e adaptador aditivo offline, com mesma base OFP, vento vetorial, integração ponto médio até 10 NM, massa variável e permissões de combustível/tempo OFP para fases não niveladas. Nenhum PERF FACTOR MNOP no RCP. Comparador usa reserva explícita, limites, menor trip fuel, tempo no empate, abstém-se quando faltam dados ou fator altera o vencedor. Não altera seleção automaticamente. Mockup standalone testado no Chromium (1100×930 e 390×844, alternância MNOP/RCP e largura); tipografia aproximada. Sem alteração de UI em produção.
- Caso sintético FL290 ISA0, 500 NM, vento calmo: MNOP real v17 1204,9914 lb cruzeiro, 1295,0086 lb chegada, 7273 s; RCP 1176,1108 lb cruzeiro, 1323,8892 lb chegada, 7446 s. Delta trip fuel −28,8806 lb e +173 s; fator zero. Não é validação de voo real ou missão completa no simulador. Ver README e resultados em `research/rcp/`.
- Próximo gate: aprovação do mockup e critério de recomendação. Depois, completar ligação aditiva da Edge Function e F2, sem trocar MNOP, preservar referência F3/F6 e impedir contaminação de calibração MNOP por coleta RCP. Validar OFP real, missão no simulador, regressão F1–F6 e PWA, revisar cobertura e quarentena; não publicar sem autorização. Main, Supabase e Velocity XL não alterados neste ciclo.



## Encerramento definitivo do RCP · 12/12/2026

- Ordem expressa do proprietário: remover definitivamente RCP sem alterar NADA do MNOP implantado. Projeto RCP cancelado, sem pendências de implementação ou indicador de progresso. Não retomar nem aplicar migrações/código de pesquisa. A referência de código funcional MNOP anterior à publicação experimental é 56e2114eb34f741385c848e40eca647bb520429c (Pages 48887608848 SUCCESS); comparativo com main b53652332ddfa5068ee20da64584198cde2e5b76 identificou exclusivamente documentação e arquivos RCP adicionados/modificados. Restauração integral da árvore funcional original, preservando AGENTS.md e histórico documental; removidos link F2, CSS RCP, publicação /rcp-test/, workflow, script, teste e arquivos de pesquisa RCP da árvore ativa. Nenhuma alteração de banco ou Edge Function. O histórico Git permanece para auditoria, sem reescrita.
- Publicação da remoção: commit funcional `05b55378dcc21cc10d5d72793fdebe6ab4138a18`; workflow [49036956688](https://github.com/alanmfernandess/starship-efb-site/actions/runs/49036956688), job 150833980368, completed / success, todas as etapas de preparação, upload e deploy aprovadas. Comparação GitHub com 56e2114 confirma que apenas AGENTS.md e PROJECT-STATUS.md diferem. GET independente da página normal e de /rcp-test/ indisponível neste ambiente (DNS/ferramenta); não foi verificado HTTP 404 ou cache do dispositivo. PR #6 encerrado sem merge. Três branches RCP retiradas do desenvolvimento ativo com árvore idêntica à main funcional limpa e sem reescrita: rcp-entry dcfab9b, rcp-simulator 204ac97, rcp-prototype 9d35b8a. Histórico preservado, nenhum arquivo RCP ativo nessas pontas. Nenhuma ação sobre registros F5/F6.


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


## Histórico arquivado — RCP cancelado (não retomar)

### Entrada RCP no F2 do EFB normal · 12/12/2026

- Proprietário solicitou implementação. Comando RCP EXPERIMENTAL no cartão F2 normal abre a edição publicada /rcp-test/#cruise em nova aba, iniciando diretamente no F2; MNOP, OFP ativo e F5/F6 normais ficam no contexto original, sem transmissão de Pilot ID ou estado privado. Link de volta ao EFB normal na edição experimental. Mantém qualificação bloqueada e não ativa RCP no cálculo/calibração de produção. Validação desktop e mobile APROVADA: workflow 49029566289/job 150810064711 no SHA 14cf46e6f6945625e0c65f95c8c8d3519ba19e77, seleção RCP efetiva em aba isolada e armazenamento privado/MNOP inalterados no original. Deploy CONFIRMADO: workflow 49029662427/job 150810380199 SUCCESS no mesmo SHA; GET HTTPS confirmou comando na página normal e edição experimental publicada. Nenhuma mudança de equações, migração, Edge Function ou gravação privada. SimBrief real/CORS e teste pelo proprietário permanecem pendentes. Indicador definitivo 57%/43%.

### Publicação experimental RCP · 12/12/2026

- Proprietário autorizou publicação do RCP no EFB. Entrega separada /rcp-test/ no GitHub Pages existente, com referência imutável 0b084201f349324dc01a489b09164c58a373b066, CI 49027437124 aprovado (Node 6/6, Chromium, Codespaces simulado e Chromium da versão estática). O EFB normal e Velocity preservam seus arquivos e regras; workflow acrescenta apenas o diretório experimental e verifica a URL após deploy. Nenhuma migração, Edge Function ou alteração do banco. O ciclo Pages reestampa os assets normais conforme o mecanismo já existente. RCP nominal/provisório não qualificado, F5/F6 desligados, demo/JSON local/SimBrief direto (CORS real não confirmado); sem acesso a armazenamento privado nos ensaios. Deploy CONFIRMADO: workflow 49027592736/job 150803707082 SUCCESS no SHA 74fa5da3bc069a404d9ba57aeec1f1a7fc965176; publicação Pages aprovada e GET HTTPS do endereço https://alanmfernandess.github.io/starship-efb-site/rcp-test/ confirmou o título experimental. Aceitação Chromium pré-deploy com OFP sintético, JSON local e SimBrief mockado; OFP real/CORS e execução no simulador pelo proprietário ainda pendentes. Indicador definitivo conforme branch research/rcp-prototype: 57%/43%. Não mesclar PR #6, não aprovar manifesto ou gates.

