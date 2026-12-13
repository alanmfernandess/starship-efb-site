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

## 4. Persistência, segurança e resets

- Preserve o isolamento de livros privados, dispositivos e matrículas, a autenticação existente, as permissões e a idempotência. Não exponha credenciais, dados privados ou chaves de recuperação; não inclua segredos em commits, testes ou documentação.
- Não execute exclusões/reset sobre dados reais apenas para validar uma implementação. Use dados sintéticos isolados e rollback verificável. Não amplie permissões nem desabilite proteções para contornar um erro.
- MASTER RESET F5 apaga panes/eventos de todo o livro privado, preservando F6. FULL F5/F6 DATA RESET apaga também pontos, amostras e fatores de todas as matrículas do livro, preservando dispositivos, configurações e OFP ativo; exige confirmação explícita e proteção de geração. O reset de fator em F6 continua restrito à matrícula selecionada. MASTER UNLINK é desvinculação, não exclusão do histórico. Não confunda implementar a função com autorização para executá-la.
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

## 7. Encerramento do RCP

- Em 12/12/2026, o proprietário determinou a remoção definitiva do RCP, sem alterar o MNOP implantado. RCP cancelado; não retomar, reintroduzir, publicar, mesclar pesquisa RCP ou aplicar suas migrações. Preservar integralmente MNOP, F1–F6, SimBrief, dados e Velocity XL. Somente nova autorização explícita do proprietário pode alterar essa decisão.


## 8. Retomada autorizada do RCP · 12/12/2026

- O proprietário revogou expressamente a ordem de cancelamento registrada na seção 7. O registro histórico permanece válido para o ciclo encerrado, mas não proíbe o novo ciclo autorizado. Implementação exclusiva para simulação, partindo do MNOP restaurado, usando somente as novas fontes fornecidas. Não reutilizar o RCP cancelado; manter MNOP e demais módulos intactos. Branch isolada; mockup aprovado antes de alterações de interface; publicação e deploy somente com autorização específica. Não aplicar migrações ou correções anti-ice RCP sem validação.
