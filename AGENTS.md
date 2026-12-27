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
- Não reative funcionalidades adiadas sem aprovação. Preserve artefatos de outros projetos fora do escopo; não os incorpore ao contexto técnico Starship.

## 3. Interface e operação

- Preserve CRT fósforo verde monocromático, inclusive alertas e animações, tipografia, layout, comandos, teclado próprio, navegação e relógio UTC. Não introduza outras cores para estados/erros. Respeite movimento reduzido.
- Antes de alterar o visual, apresente mockup e obtenha aprovação; reutilize os padrões existentes. Mantenha avisos com motivo e ação quando aplicável. Diferencie erro, alerta, estado transitório e confirmação de ação.
- Preserve o funcionamento em desktop, dispositivos móveis e PWA/offline. Verifique foco, teclado físico/virtual, sincronização e cache/versionamento quando afetados.

### Padrão visual vigente F1–F6

- O ciclo de padronização visual foi autorizado, validado e publicado integralmente em 13/12/2026, incluindo todo F5 STATUS (não somente 11=MAINTENANCE) e F6 PERF FACTOR. Não reabrir como tarefa pendente. Preservar a implementação aprovada, com controles de 44 px, dimensões equivalentes por grupo/viewport, espaçamento de 8 px, Station Bitmap, variáveis CRT, bordas retas, organização tabular, números alinhados à direita e seletores por inversão/menus numerados existentes. Não introduzir dropdowns, checkboxes ou radios nativos visíveis.
- Curvatura CRT retirada por solicitação expressa do proprietário em 13/12/2026. Restaurar a geometria plana e a interação nativa do runtime original; preservar fósforo verde, scanlines, halo e persistência de fósforo previamente aprovados. Remover filtros de distorção e remapeamento de ponteiro. Não reintroduzir curvatura sem nova autorização expressa.
- Tipografia global autorizada e publicada em 13/12/2026: todo texto da interface Starship usa o tamanho METAR, `--cell` (20 px acima de 840 px; 16 px até 840 px), mantendo Station Bitmap. Não reduzir fonte por módulo, rótulo, valor, alerta, diálogo ou viewport; adequar geometria e quebras. Grupos F3 SURFACE e F5 navegação ampliados; em até 350 px ações de diálogos F6/AMM em largura integral e `#perf-stable` pode crescer acima de 44 px para preservar todo o texto. Os demais controles mantêm a geometria aprovada. Testar `test/metar-font-browser.mjs` e regressão F1–F6.
- Exceções aprovadas no ciclo: linhas extensas de catálogo/relatórios podem crescer uniformemente para evitar truncamento; observações multilinha têm altura inicial de 88 px; controles longos passam a ocupar largura integral quando necessário. Manter os rótulos técnicos completos, sem alterar condições, estados ou IDs. Não modificar o RUNWAY PLOT compartilhado entre F1/F3 por refinamento visual localizado.
- F1 TO · revisão 6 aprovada (27/12/2026): no PC manter três colunas com alinhamento comum de títulos, campos, botões e resultados. Em telas estreitas reorganizar sem reduzir fonte. RUNWAY PLOT horizontal em toda a largura abaixo dos comandos; mesma tipografia para pista, distâncias e medidas, com respiro de uma linha em REMAINING DISTANCE quando couber. Preservar utilização sem truncar excedentes, origem AUTO/MAN e alerta ativo consultável em ALERTS [nn]. Motivo e ação em popup CRT; ACK fecha, não resolve. Manter essas diferenças restritas à decolagem, sem alterar apresentação de F3, cálculos ou limites das cartas.
- F2 CRZ · padrão aprovado em 27/12/2026: no PC preservar três painéis com títulos e linhas alinhados, seguidos por três pares de controles de 44 px na mesma linha. Adaptar a largura sem reduzir fonte. Comparação em toda a largura, com diferença RCP − MNOP, sem confundir regime selecionado com recomendação. Manter alertas consultáveis após ACK, premissas e detalhes acessíveis. No SCA usar a mesma tipografia CRT, BASELINE contínua, CANDIDATE tracejada com fade suave (estática com movimento reduzido), rótulos fixos e somente comparações válidas. O desenho é esquemático, não representa coordenadas calculadas de transição nem libera recomendação (§7.1).
- Validar geometria, fluxo, ausência de recorte e teclado em desktop/tablet/celular (1100×930, 390×844, 844×390, 768×1024, 1024×768, 320×568 como referência de regressão); distinguir Chromium automatizado de inspeção em dispositivo físico/PWA.
- Evitar avisos genéricos repetitivos de uso exclusivo em simulação na interface, conforme solicitação do proprietário; preservar avisos operacionais, limites, motivos, ações, natureza virtual dos registros e documentação de escopo. A candidata de limpeza de avisos está separada e não publicada: consultar PROJECT-STATUS.md. Não confundir solicitação de implementação com autorização de publicação.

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
- Os arquivos oficiais devem permitir reiniciar o trabalho sem depender da memória de qualquer chat. AGENTS.md contém regras permanentes e invariantes; PROJECT-STATUS.md contém estado vigente, evidências, referências, pendências e retomada. Registros superados vão para docs/history/ ou para um commit imutável explicitamente referenciado. Não acumular decisões revogadas como instruções ativas.
- O proprietário optou por excluir chats antigos por organização. Ao recomendar um novo chat, primeiro concluir a consolidação abaixo; não recomendar exclusão apenas por estimativa de tamanho do contexto.

## 7. Regimes de cruzeiro MNOP e RCP — diretriz vigente desde 12/12/2026

- A implantação dos dois regimes no F2 CRZ está concluída e autorizada pelo proprietário. MNOP e RCP são funcionalidades oficiais do Starship EFB para simulação; o antigo cancelamento do RCP não se aplica à versão publicada. Preservar ambos, não reintroduzir código do ciclo cancelado e não reabrir a implantação como se estivesse pendente. O próximo ciclo é refinamento baseado em evidências do simulador, quando necessário.
- MNOP é a referência consolidada. Preservar integralmente seu modelo, tabelas, equações, interpolações, correções anti-ice e PERF FACTOR. RCP tem fontes, interpolador e integração de missão independentes; não transferir automaticamente fator, coeficientes ou correções do MNOP. Não modificar qualquer regime sem autorização e validação específica.
- Comparar as duas projeções no mesmo OFP SimBrief, com combustível inicial comum, massa variável, altitude-pressão, ISA, vento e distâncias dos trechos; manter as permissões de combustível/tempo do OFP para fases não niveladas. Recomendar apenas quando as projeções e os limites forem válidos: respeitar mínimo explícito de chegada, massas e capacidade de combustível; priorizar menor trip fuel e usar tempo como desempate na resolução implementada. Sem recomendação se os dados forem insuficientes, ambos inviáveis, não houver vantagem clara ou o PERF FACTOR alterar o vencedor. A recomendação não seleciona o regime; decisão final é sempre do operador. Novo uplink inicia em MNOP.
- RCP nominal a 1600 RPM, com ANTI-ICE ON autorizado em 12/12/2026 conforme recorte RECOMMENDED CRUISE POWER, nota 2: torque × 0,80, TAS −35 kt, fuel flow × 0,90, aplicados ao ponto nominal em cada avaliação da integração; correções aproximadas, a validar em voo simulado. A nota 3 (−40 kt adicionais por acúmulo normal de gelo) não integra a configuração ON e permanece sem implementação autorizada. Não extrapolar, preencher células ausentes ou em quarentena, nem interpolar no intervalo aberto 10.000–12.000 ft até validação específica. Exibir indisponibilidade e motivo em vez de fabricar projeções. A publicação não comprova a precisão do RCP em voo simulado.
- Dual-Regime Performance Calibration publicado com autorização do proprietário em 12/12/2026 (horário Brasília). F3 e os resumos de fase F6 mantêm referência MNOP; a calibração de amostras F6 separa matrícula, regime efetivamente voado e ID do voo. Seleção de planejamento F2 não determina a classificação da amostra: confirmar o regime e condições estabilizadas em F6. Não sobrepor intervalos, reclassificar amostras existentes nem descartar amostras pendentes. Preservar algoritmo e fatores MNOP; RCP OFF possui modelo, amostras, histórico, revisões e reset independentes; RCP ON é observacional e não aplica nem calibra fator OFF. Sugestão RCP exige oito voos distintos qualificados, tolerância ±2%, limite ±5%, confirmação manual para aplicação. A antiga inibição local de coleta MNOP por seleção RCP foi substituída pelo controle explícito de regime e guarda de compatibilidade da RPC. Clientes antigos devem ser atualizados antes de gravar calibração. Preservar leitura legada, controle de geração, isolamento de livros e sincronização.
- Em F2 RCP OFF, aplicar exclusivamente o fator RCP próprio à matrícula, no fluxo de cada avaliação da integração com massa variável, comparando a projeção nominal com a corrigida. Se fatores alterarem a escolha nominal, não recomendar. RCP ON mantém projeção nominal aproximada. Manter a resposta original do uplink, com RCP como extensão aditiva; falha RCP não deve impedir MNOP/SimBrief. Preservar autenticação, banco e demais módulos. Em cada refinamento, comparar com as referências publicadas em PROJECT-STATUS.md, executar testes dos dois regimes, verificar diferenças e regressões F1–F6, e validar com OFPs e voos representativos do Black Square Starship. Separar testes sintéticos, observações de voo e precisão demonstrada.
- Preservar o snapshot de publicação de projeto externo já protegido pelo workflow Pages; não alterar seus arquivos, origem, permissões ou versão sem autorização específica. Para novas publicações, observar as regras da seção 5. Não confundir documentação ou autorização para refinamento com autorização irrestrita de deploy.

### 7.1 Step Climb Advisor · F2 CRZ

- SCA permanente para simulação, somente consultivo, conforme [contrato](docs/performance/step-climb-advisor.md). A autorização específica não libera as demais pesquisas. Preservar o regime escolhido, o OFP, as cartas, a meteorologia por nível e trecho, o AFOB confirmado do F6 e os fatores originais. Não inferir vento superior nem extrapolar. Sem validação independente das transições e da comparação completa, inibir indicação mesmo quando houver estimativas.
- Usar somente evidência vertical confirmada e qualificada no escopo privado. Separar voo físico, domínio e teste cronológico. Nenhum ajuste automático: revisão, versão, incerteza, autorização manual e reversão obrigatórias. Não promover observação vertical a amostra de cruzeiro ou regravar histórico.

## 8. AFM Performance Compliance — diretriz permanente

- Usar `docs/performance/afm-compliance.md` como referência transversal para simulação: distinguir condições de ensaio, limites de cartas, dados de OFP e observações. A regra inferior de temperatura/altitude é específica ao gráfico aplicável; não estender a células ausentes, ISA ou massa sem fonte e validação. Não duplicar correções, nem confundir gradiente líquido e critério mínimo de massa. Preservar modelos MNOP/RCP e fatores. Testar `test/afm-compliance.test.mjs` e regressão existente; publicar apenas com autorização específica.

## 9. F5 Aircraft Maintenance Management — diretriz permanente

- Controle virtual por livro e matrícula, com fonte única dos registros OFF–ON, agora acessíveis em F5 → 12=FLIGHT RECORDS. Baseline explicitamente reconciliado; sem inferência de histórico ou de horas de motores. Inspeções nominais A100/B200/C600/D primeira 4800 h e depois 2400 h, tolerância ±10 h sem deslocamento, C 36 meses, altimetria/estático/transponder 24 meses, primeira A com itens marcados, SB 53-3457 por matrícula. Não extrapolar o manual fornecido nem fabricar medições. A manutenção não fecha panes automaticamente. MASTER RESET F5 e FULL F5/F6 DATA RESET preservam as revisões de manutenção; o segundo invalida baseline pela geração F6, exigindo reconciliação explícita. Preservar isolamento, validação de transições no servidor, idempotência e revisão otimista. Sem TBO/overhaul ou liberação de aeronave real. Ver docs/maintenance/f5-amm.md e migration 20261213031716.

- Refinamento solicitado: matrícula sem revisão de manutenção inicia automaticamente com offset de 0 min, preservando minutos F6 e marcos A/B/C/D zero; primeira A pendente, SB desconhecido, datas de calendário como início virtual (não inspeção realizada). Persistir uma única vez por livro/matrícula na primeira consulta de manutenção, com revisão/snapshot; jamais zerar baseline existente ou contornar reconciliação após reset. Baseline manual permanece disponível.

- Campos de manutenção: usar field-entry/terminal-keyboard, máscaras H...H:MM e YYYY-MM-DD, validar minutos 00–59, calendário real sem datas futuras, horas nominais inteiras e marcos coerentes com total. Seleções fechadas para estados YES/NO/UNKNOWN. Validar teclado físico, virtual, colagem e SAVE; preservar texto livre nas observações. Não aplicar limites UTC a horas acumuladas.

- Seletores F5/F6 independentes em OFF no boot, popup imediato, escolha inicial mantida no primeiro OFP e reinício OFF ao trocar de voo. F5 controla novas panes/eventos e elegibilidade de horas (F5 ON nas confirmações OFF e ON); F6 controla novos registros AFOB em WAYPOINTS; fatores legados continuam sendo lidos, sem novas amostras pelo método START/END. Pontos únicos e sequência preservada quando qualquer seletor ON; correções não reclassificam elegibilidade. Histórico e manutenção explícita disponíveis independentemente; não apagar gravações aceitas antes de desligar. Clientes antigos sem flags mantêm semântica legada; atualizar antes de usar seletor. Testar quatro modos e troca de voo.

## 9.1 F6 WAYPOINTS — diretriz permanente (15/12/2026 UTC)

- F6 exclusivamente WAYPOINTS, importados do OFP SimBrief. EFOB calculado pelos modelos próprios MNOP/RCP e de fase dentro dos domínios válidos, nunca pelo consumo SimBrief; AFOB manual, inicialmente vazio e editável; preservar EFOB de referência e recalcular PFOB a partir do último AFOB. Alternativa recolhida e independente até ligação física validada. Sem gráfico de curva dinâmica, waypoints inventados ou consumo extrapolado.
- Para fases sem referência adicional, o proprietário autorizou modelagem físico-empírica com as fontes existentes. Manter modelos experimentais independentes das cartas/coeficientes AFM, com origem, versão, hipóteses, triagem e incerteza explícitas; tempo planejado OFP é entrada cinemática, nunca medição, e combustível declarado de decolagem é condição inicial, não consumo por trecho. Não utilizar estimativas de combustível SimBrief, não extrapolar as cartas, não fabricar validação empírica nem inferir perfil efetivamente voado. Preservar EFOB original, PFOB e AFOB distintos. Publicar somente após autorização específica e validação proporcional.
- Não reintroduzir FLIGHT POINTS ou START/END/REVIEW como método novo de calibração. OFF/TOC/TOD/ON, histórico legado e recuperação explícita de amostras pendentes em F5 → 12=FLIGHT RECORDS; preservar dados, fatores, registros e fonte única de horas AMM. O modelo histórico novo deve ser separado por matrícula, voo, fase e regime efetivamente voado, independente do AFM; não aplicar fatores novos sem evidência e validação. Estado atual e pendências em PROJECT-STATUS.md.

- Persistência WAYPOINTS: congelar EFOB e referência normalizada no primeiro AFOB aceito ou ativação explícita de desvio, inclusive se o AFOB for posteriormente limpo; corrigir/limpar somente AFOB e recomputar PFOB, sem converter unidade duas vezes. Identidade por livro, matrícula, voo, rota e sequência; preservar fixes de ident repetido. Separar metadados de planejamento de condições realmente voadas, sem inferir elegibilidade de calibração. Não inventar ponto de touchdown/arremetida nem tratar proxy MNOP limpo como consumo configurado validado.
- Em sincronização, usar revisão otimista, idempotência, autorização por dispositivo vinculado e geração F6. F6 OFF permite leitura, não novas gravações; confirmar salvamento somente após recibo servidor. FULL F5/F6 DATA RESET inclui waypoints e journal do livro; F5-only, reset de fator e unlink não apagam esses registros. Mudança de geração/livro impede replay de operação antiga. Modelo/schema incompatível não pode substituir EFOB ou produzir previsão atual não verificada. Candidata de persistência ainda não publicada: estado e limites em PROJECT-STATUS.md §0. Não aplicar rascunhos SQL, migrar produção ou alterar fatores automaticamente sem autorização.

## 10. Protocolo obrigatório de encerramento e troca de chat (13/12/2026)

- Sinalizar preventivamente quando a conversa estiver longa, repetitiva ou sujeita a compactação/perda de consistência. Não esperar ocorrer contradição ou perda de dados. Evitar abrir chat novo para cada pequena tarefa; usar ciclos técnicos completos.
- Antes de encerrar, consolidar em AGENTS.md apenas as diretrizes permanentes, requisitos, regras de proteção e decisões vigentes. Consolidar em PROJECT-STATUS.md o objetivo, escopo, decisões e justificativas relevantes, hipóteses/limites, critérios de aceitação, arquivos/fontes, SHA de base/candidata, branch, estado de testes, integração, publicação, migrações, pendências e próxima ação. Incluir bloqueios, ações não autorizadas, alterações locais não verificadas e branches não publicadas; não inventar resultados.
- Se houver fonte única em anexo/chat (cartas, recortes, dados, mockup aprovado, evidência ou arquivo local), garantir que a referência e o conteúdo técnico necessário estejam preservados em fonte independente e acessível, respeitando direitos/licença. Quando isso não for possível, informar o que precisa ser conservado pelo proprietário e não declarar a exclusão segura para aquele conteúdo.
- Conferir a fonte oficial antes e depois: ler main/HEAD e deploy efetivo, validar o diff, registrar versão do banco quando pertinente, persistir documentação na main ou fonte oficial explicitamente indicada e reler os arquivos no commit final. Se houver trabalho ainda em branch, registrar SHA/branch e estado na main; não publicar runtime sem autorização para encerrar o chat. Não sobrescrever alterações desconhecidas nem usar chat como único repositório de decisões.
- Somente quando os requisitos acima forem satisfeitos, emitir explicitamente **CHAT LIBERADO PARA EXCLUSÃO**, informar o commit documental e entregar um prompt curto de retomada com link oficial, leitura dos MDs e objetivo/pendências. Se algo faltar, emitir **CHAT NÃO LIBERADO PARA EXCLUSÃO** e identificar exatamente a lacuna. Esta liberação é sobre continuidade técnica, não sobre apagar automaticamente conversas ou dados do usuário; o proprietário realiza a exclusão.
- No novo chat, reler as versões vigentes diretamente do GitHub, confirmar main/produção e fontes necessárias; retomar a partir de PROJECT-STATUS.md. Não pedir a repetição de informações já registradas. Nenhuma dependência obrigatória do chat anterior.

## 11. Eficiência, objetividade e pragmatismo — diretriz permanente (16/12/2026)

**Princípio fundamental:** entregar soluções funcionais, tecnicamente corretas, confiáveis e validadas, sem perseguir indefinidamente a perfeição matemática, computacional ou arquitetural. As regras de integridade, autorização, segurança, AFM e publicação das seções anteriores continuam obrigatórias; eficiência não autoriza omitir validação pertinente.

### Regras obrigatórias

1. Executar diretamente o escopo solicitado pelo proprietário.
2. Definir critérios objetivos de conclusão antes de iniciar implementações relevantes.
3. Escolher a solução de menor complexidade capaz de atender integralmente aos requisitos.
4. Evitar sobreengenharia, abstrações prematuras e complexidade sem benefício demonstrável.
5. Não expandir unilateralmente o escopo.
6. Não realizar cálculos, pesquisas, auditorias ou validações redundantes.
7. Reutilizar modelos, componentes, dados e resultados anteriormente validados.
8. Não reabrir etapas concluídas sem evidências concretas de problemas relevantes.
9. Evitar ciclos sucessivos de refinamento que não produzam benefícios materiais.
10. Agrupar atividades relacionadas, reduzindo interações e etapas intermediárias desnecessárias.
11. Resolver autonomamente decisões técnicas reversíveis e de baixo risco, dentro da autorização.
12. Solicitar autorização somente quando exigida pela governança ou pelo impacto da decisão.
13. Identificar proativamente desvios de escopo, excesso de complexidade e prolongamento injustificado.
14. Registrar melhorias não essenciais no backlog, sem bloquear a entrega atual nem autorizar sua implementação.
15. Encerrar o desenvolvimento assim que os critérios de aceitação forem satisfeitos.

### Critério de conclusão

Uma tarefa está concluída quando o requisito solicitado estiver atendido, os resultados tecnicamente corretos, os testes pertinentes aprovados, sem regressões relevantes, com segurança e integridade dos dados preservadas e documentação essencial atualizada. Não prolongar a tarefa após esses critérios; informar com precisão limitações reais em vez de simular validação.

### Rigor científico e matemático

Rigor proporcional à complexidade, finalidade e risco. Métodos matemáticos avançados somente quando apresentarem benefícios concretos e justificáveis. O [roadmap científico-matemático](docs/performance/mathematical-evolution-roadmap.md) está classificado **ROADMAP CIENTÍFICO FUTURO — NÃO AUTORIZADO PARA IMPLEMENTAÇÃO**. Não iniciar suas propostas automaticamente, alterar MNOP/RCP/AFM, dados históricos, fatores ou previsões originais; exigir autorização específica, evidência e camadas modulares, independentes, rastreáveis e reversíveis. A decisão operacional final permanece do usuário.

### Gestão do contexto

Monitorar extensão das conversas e evitar fragmentação desnecessária. Quando uma transição de chat for tecnicamente necessária, seguir §10 e gerar prompt de continuidade conciso, preservando decisões, resultados validados e pendências reais. Identificar prolongamentos desnecessários é responsabilidade do agente de desenvolvimento, não do proprietário.

**Lema operacional:** Simplificar. Implementar. Validar. Entregar. Encerrar.
