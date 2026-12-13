# AGENTS.md — Starship EFB

Diretrizes permanentes para qualquer agente que trabalhe neste repositório (ChatGPT, Codex ou outro). O EFB destina-se à simulação do Black Square Starship, não à operação de aeronaves reais.

## 1. Antes de trabalhar

- Leia este arquivo e a seção de estado atual e pendências de PROJECT-STATUS.md. Consulte o histórico somente na extensão necessária à tarefa.
- Identifique o repositório, branch e SHA de partida, a versão efetivamente publicada e, quando pertinente, as migrações aplicadas. Não confunda um relato de chat, uma branch, um commit integrado ou um deploy em execução com produção confirmada.
- O GitHub é a referência oficial do código; o Supabase é a referência dos dados persistentes. Verifique o código, a configuração e os testes pertinentes. Se o ambiente local divergir, reconcilie-o sem perder trabalho não commitado; não sobrescreva alterações desconhecidas.
- Quando uma premissa técnica relevante estiver incerta, investigue as referências existentes. Não improvise dados, resultados, acessos, validações ou certezas. Explicite a lacuna e prossiga apenas no escopo seguro.

## 2. Escopo e integridade técnica

- Faça alterações cirúrgicas, limitadas ao objetivo autorizado. Preserve a arquitetura, as interfaces e a lógica operacional aprovadas. Evite refatorações, dependências, mudanças cosméticas ou expansões de escopo desnecessárias.
- Não modifique equações, coeficientes, interpolações, limites operacionais, digitalização de cartas, dados do AFM/MMEL ou modelos de performance sem autorização explícita. Quando autorizadas, documente fonte/carta/página, unidades, hipóteses, domínio, rastreabilidade e casos de referência; verifique coerência dimensional e plausibilidade. Não extrapole cartas fora do domínio aprovado nem apresente ausência de avaliação como aprovação operacional.
- Preserve a coerência F1–F6, a validação do perfil Starship, as unidades originais do OFP e a conversão única LB/KG. Mantenha separados dados de planejamento, medições, estimativas e resultados calculados. Preserve as regras de sequência e consistência UTC/FOB dos FLIGHT POINTS.
- Respeite a seleção independente por matrícula e o vínculo matrícula + ID do voo. F6 é a fonte dos pontos de voo consultados por F5. Não duplique registros nem altere OFP, fator ou aeronave ativa ao consultar histórico. Não transforme eventos operacionais em panes nem use observações para inferir telemetria ou manutenção autorizada.
- Não reative funcionalidades adiadas sem aprovação. Preserve o EFB Velocity XL e outros projetos fora do escopo.

## 3. Interface e operação

- Preserve CRT fósforo verde monocromático, inclusive alertas e animações, tipografia, layout, comandos, teclado próprio, navegação e relógio UTC. Não introduza outras cores para estados/erros. Respeite movimento reduzido.
- Antes de alterar o visual, apresente mockup e obtenha aprovação; reutilize os padrões existentes. Mantenha avisos com motivo e ação quando aplicável. Diferencie erro, alerta, estado transitório e confirmação de ação.
- Preserve o funcionamento em desktop, dispositivos móveis e PWA/offline. Verifique foco, teclado físico/virtual, sincronização e cache/versionamento quando afetados.

### Piloto de padronização visual F5 (13/12/2026)
- Implementar primeiro apenas 11=MAINTENANCE: tabelas legíveis, controles de 44 px, dimensões equivalentes por viewport, espaçamento 8 px, Station Bitmap e variáveis CRT, seletores por botões de inversão sem dropdown/checkbox visível, alinhamento numérico à direita. Testar geometria e navegação em celular/tablet/desktop, retrato/paisagem. Expandir a outros módulos somente após aprovação específica do proprietário; publicação do piloto também exige autorização.

- Extensão autorizada do padrão F5 exclusivamente ao F1 TO em 13/12/2026. Manter gráficos, referências AFM, IDs, controles, equações e alertas; regras CSS limitadas ao F1 e revisão OEI de decolagem. Não estender a F2–F4/F6 sem autorização.

- Extensão autorizada também ao F2 CRZ em 13/12/2026. Preservar MNOP, RCP, comparação, recomendações, fatores, anti-ice, alertas e dados. CSS limitado ao F2; F3/F4/F6 ainda dependem de autorização específica.

- Extensão autorizada ao F3 LDG com publicação em 13/12/2026. Preservar modelo de pouso, VREF, OEI, anti-ice, gelo normal, perfis gear-up/extension, RWYCC e comandos numerados existentes. CSS limitado ao F3; F4/F6 ainda dependem de autorização específica.

- Extensão autorizada ao F4 MMEL em 13/12/2026, com autorização de publicação após validação. Preservar catálogo, 77 registros, condições de despacho, referências, navegação, pesquisa e integração com F3. Comandos comuns 44 px; linhas de catálogo uniformes por página/grupo, podendo superar 44 px para leitura integral dos títulos. F6 ainda depende de autorização específica.

- Extensão autorizada à totalidade restante de F5 STATUS e F6 PERF FACTOR em 13/12/2026. Preservar piloto AMM, gravação independente, relatórios/eventos, histórico, sincronização, navegação, máscaras, dual-regime e resets. Controles 44 px; observações multilinha 88 px iniciais; linhas extensas de catálogo adaptáveis. Publicação autorizada pelo proprietário, condicionada à validação.

## 4. Persistência, segurança e resets

- Preserve o isolamento de livros privados, dispositivos e matrículas, a autenticação existente, as permissões e a idempotência. Não exponha credenciais, dados privados ou chaves de recuperação; não inclua segredos em commits, testes ou documentação.
- Não execute exclusões/reset sobre dados reais apenas para validar uma implementação. Use dados sintéticos isolados e rollback verificável. Não amplie permissões nem desabilite proteções para contornar um erro.
- MASTER RESET F5 apaga panes/eventos de todo o livro privado, preservando F6. FULL F5/F6 DATA RESET apaga também pontos, amostras e fatores de todas as matrículas do livro, preservando dispositivos, configurações e OFP ativo; exige confirmação explícita e proteção de geração. O reset de fator em F6 é restrito à matrícula e ao regime selecionados; o reset global inclui ambos os regimes. MASTER UNLINK é desvinculação, não exclusão do histórico. Não confunda implementar a função com autorização para executá-la.
- Revise migrações, controle de concorrência, clientes antigos e sincronização antes de aplicar mudanças ao Supabase. Registre o nome/versão efetivamente aplicado. Uma operação destrutiva deve ter escopo inequívoco e autorização específica.

## 5. Validação, Git e publicação

- Priorize testes pertinentes e casos de referência; execute regressão completa e teste visual/teclado no ambiente apropriado quando disponíveis. Informe exatamente o que foi executado, resultados, limitações e pendências. Não apresente teste de função isolada, checagem estática ou sucesso do deploy como teste ponta a ponta.
- Para alterações funcionais, use branch isolada, diff focado, commits descritivos e revisão antes da integração. Não force push nem reescreva histórico. Confirme que a base não mudou; preserve o trabalho de terceiros.
- Publique mudanças funcionais apenas com autorização do proprietário, após validação proporcional ao risco. Para migrações, assegure compatibilidade de implantação e coordene banco/frontend. Confirme a conclusão do workflow, não apenas a integração na main. Não declare deploy confirmado sem evidência.
- Alterações exclusivamente documentais podem ser integradas atomicamente à main quando autorizadas e sem mudanças de runtime. O workflow Pages atual só reage a index.html, data-card/** e ao próprio workflow; não provoque redeploy artificial para documentação.
- Atualize PROJECT-STATUS.md com o estado efetivo, SHA de referência, migrações, evidências e próximos passos. Registre decisões ou desvios não autorizados explicitamente e limitações; não declare pendências encerradas sem verificação.

## 6. Continuidade e economia de contexto

- Use o ChatGPT para discussão técnica, investigação, alterações pontuais e operações remotas quando as ferramentas permitirem; use Codex para testes completos, depuração de navegador e arquivos locais quando necessário. Ambos devem seguir as mesmas regras e verificar o GitHub antes de editar.
- Trabalhe em ciclos pequenos e completos. Leia apenas os arquivos pertinentes após recuperar o estado inicial, reaproveite evidências verificadas e evite repetir investigações sem motivo. Economia de tokens não justifica omitir validações necessárias.
- Ao detectar risco de perda de contexto, contradições entre versões ou compactação que comprometa o rigor, avise Alan preventivamente. Consolide o estado e as pendências antes de iniciar outro chat no projeto Starship EFB. Não presuma que a nova conversa possui todo o raciocínio anterior. O histórico do chat é evidência auxiliar, não substituto dos arquivos e fontes verificáveis.

## 7. Encerramento do RCP — histórico do ciclo anterior (revogado pelas seções 8 e 9)

- Em 12/12/2026, o proprietário determinou a remoção definitiva do RCP, sem alterar o MNOP implantado. RCP cancelado; não retomar, reintroduzir, publicar, mesclar pesquisa RCP ou aplicar suas migrações. Preservar integralmente MNOP, F1–F6, SimBrief, dados e Velocity XL. Somente nova autorização explícita do proprietário pode alterar essa decisão.


## 8. Retomada autorizada do RCP · 12/12/2026 — histórico

- O proprietário revogou expressamente a ordem de cancelamento registrada na seção 7. O registro histórico permanece válido para o ciclo encerrado, mas não proíbe o novo ciclo autorizado. Implementação exclusiva para simulação, partindo do MNOP restaurado, usando somente as novas fontes fornecidas. Não reutilizar o RCP cancelado; manter MNOP e demais módulos intactos. Branch isolada; mockup aprovado antes de alterações de interface; publicação e deploy somente com autorização específica. Não aplicar migrações ou correções anti-ice RCP sem validação.

## 9. Regimes de cruzeiro MNOP e RCP — diretriz vigente desde 12/12/2026

- A implantação dos dois regimes no F2 CRZ está concluída e autorizada pelo proprietário. MNOP e RCP são funcionalidades oficiais do Starship EFB para simulação; o antigo cancelamento do RCP não se aplica à versão publicada. Preservar ambos, não reintroduzir código do ciclo cancelado e não reabrir a implantação como se estivesse pendente. O próximo ciclo é refinamento baseado em evidências do simulador, quando necessário.
- MNOP é a referência consolidada. Preservar integralmente seu modelo, tabelas, equações, interpolações, correções anti-ice e PERF FACTOR. RCP tem fontes, interpolador e integração de missão independentes; não transferir automaticamente fator, coeficientes ou correções do MNOP. Não modificar qualquer regime sem autorização e validação específica.
- Comparar as duas projeções no mesmo OFP SimBrief, com combustível inicial comum, massa variável, altitude-pressão, ISA, vento e distâncias dos trechos; manter as permissões de combustível/tempo do OFP para fases não niveladas. Recomendar apenas quando as projeções e os limites forem válidos: respeitar mínimo explícito de chegada, massas e capacidade de combustível; priorizar menor trip fuel e usar tempo como desempate na resolução implementada. Sem recomendação se os dados forem insuficientes, ambos inviáveis, não houver vantagem clara ou o PERF FACTOR alterar o vencedor. A recomendação não seleciona o regime; decisão final é sempre do operador. Novo uplink inicia em MNOP.
- RCP nominal a 1600 RPM, com ANTI-ICE ON autorizado em 12/12/2026 conforme recorte RECOMMENDED CRUISE POWER, nota 2: torque × 0,80, TAS −35 kt, fuel flow × 0,90, aplicados ao ponto nominal em cada avaliação da integração; correções aproximadas, a validar em voo simulado. A nota 3 (−40 kt adicionais por acúmulo normal de gelo) não integra a configuração ON e permanece sem implementação autorizada. Não extrapolar, preencher células ausentes ou em quarentena, nem interpolar no intervalo aberto 10.000–12.000 ft até validação específica. Exibir indisponibilidade e motivo em vez de fabricar projeções. A publicação não comprova a precisão do RCP em voo simulado.
- Dual-Regime Performance Calibration publicado com autorização do proprietário em 12/12/2026 (horário Brasília). F3 e os resumos de fase F6 mantêm referência MNOP; a calibração de amostras F6 separa matrícula, regime efetivamente voado e ID do voo. Seleção de planejamento F2 não determina a classificação da amostra: confirmar o regime e condições estabilizadas em F6. Não sobrepor intervalos, reclassificar amostras existentes nem descartar amostras pendentes. Preservar algoritmo e fatores MNOP; RCP OFF possui modelo, amostras, histórico, revisões e reset independentes; RCP ON é observacional e não aplica nem calibra fator OFF. Sugestão RCP exige oito voos distintos qualificados, tolerância ±2%, limite ±5%, confirmação manual para aplicação. A antiga inibição local de coleta MNOP por seleção RCP foi substituída pelo controle explícito de regime e guarda de compatibilidade da RPC. Clientes antigos devem ser atualizados antes de gravar calibração. Preservar leitura legada, controle de geração, isolamento de livros e sincronização.
- Em F2 RCP OFF, aplicar exclusivamente o fator RCP próprio à matrícula, no fluxo de cada avaliação da integração com massa variável, comparando a projeção nominal com a corrigida. Se fatores alterarem a escolha nominal, não recomendar. RCP ON mantém projeção nominal aproximada. Manter a resposta original do uplink, com RCP como extensão aditiva; falha RCP não deve impedir MNOP/SimBrief. Preservar autenticação, banco e demais módulos. Em cada refinamento, comparar com as referências publicadas em PROJECT-STATUS.md, executar testes dos dois regimes, verificar diferenças e regressões F1–F6, e validar com OFPs e voos representativos do Black Square Starship. Separar testes sintéticos, observações de voo e precisão demonstrada.
- Preservar o snapshot público Velocity XL verificado no workflow Pages; não alterar seus arquivos, origem, permissões ou versão sem autorização específica. Para novas publicações, observar as regras da seção 5. Não confundir documentação ou autorização para refinamento com autorização irrestrita de deploy.

## 10. AFM Performance Compliance — diretriz permanente

- Usar `docs/performance/afm-compliance.md` como referência transversal para simulação: distinguir condições de ensaio, limites de cartas, dados de OFP e observações. A regra inferior de temperatura/altitude é específica ao gráfico aplicável; não estender a células ausentes, ISA ou massa sem fonte e validação. Não duplicar correções, nem confundir gradiente líquido e critério mínimo de massa. Preservar modelos MNOP/RCP e fatores. Testar `test/afm-compliance.test.mjs` e regressão existente; publicar apenas com autorização específica.

## 11. F5 Aircraft Maintenance Management — diretriz permanente

- Controle virtual por livro e matrícula, com fonte única OFF–ON do F6. Baseline explicitamente reconciliado; sem inferência de histórico ou de horas de motores. Inspeções nominais A100/B200/C600/D primeira 4800 h e depois 2400 h, tolerância ±10 h sem deslocamento, C 36 meses, altimetria/estático/transponder 24 meses, primeira A com itens marcados, SB 53-3457 por matrícula. Não extrapolar o manual fornecido nem fabricar medições. A manutenção não fecha panes automaticamente. MASTER RESET F5 e FULL F5/F6 DATA RESET preservam as revisões de manutenção; o segundo invalida baseline pela geração F6, exigindo reconciliação explícita. Preservar isolamento, validação de transições no servidor, idempotência e revisão otimista. Sem TBO/overhaul ou liberação de aeronave real. Ver docs/maintenance/f5-amm.md e migration 20261213031716.

- Refinamento solicitado: matrícula sem revisão de manutenção inicia automaticamente com offset de 0 min, preservando minutos F6 e marcos A/B/C/D zero; primeira A pendente, SB desconhecido, datas de calendário como início virtual (não inspeção realizada). Persistir uma única vez por livro/matrícula na primeira consulta de manutenção, com revisão/snapshot; jamais zerar baseline existente ou contornar reconciliação após reset. Baseline manual permanece disponível.

- Campos de manutenção: usar field-entry/terminal-keyboard, máscaras H...H:MM e YYYY-MM-DD, validar minutos 00–59, calendário real sem datas futuras, horas nominais inteiras e marcos coerentes com total. Seleções fechadas para estados YES/NO/UNKNOWN. Validar teclado físico, virtual, colagem e SAVE; preservar texto livre nas observações. Não aplicar limites UTC a horas acumuladas.

- Seletores F5/F6 independentes em OFF no boot, popup imediato, escolha inicial mantida no primeiro OFP e reinício OFF ao trocar de voo. F5 controla novas panes/eventos e elegibilidade de horas (F5 ON nas confirmações OFF e ON); F6 controla novas amostras e aplicação de fator. Pontos únicos e sequência preservada quando qualquer seletor ON; correções não reclassificam elegibilidade. Histórico e manutenção explícita disponíveis independentemente; não apagar gravações aceitas antes de desligar. Clientes antigos sem flags mantêm semântica legada; atualizar antes de usar seletor. Testar quatro modos e troca de voo.
