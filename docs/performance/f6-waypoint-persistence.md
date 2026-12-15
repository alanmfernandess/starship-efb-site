# F6 WAYPOINTS — contrato de persistência V1 (proposta técnica, 15/12/2026)

Exclusivamente simulação Black Square Starship. Implementação de banco, RPC e sincronização ainda não realizada. Não executar migração ou reset em produção para validar este contrato.

## Identidade e referência congelada

- Usar o livro privado derivado no servidor da credencial de dispositivo existente; nunca aceitar book informado pelo cliente. Identidade lógica do voo: (book, tail, flight), onde flight conserva o formato geradoAt/origin/destination/tail existente. Não usar indicativo ou ident do fix como chave única.
- Um plano congelado por voo e revisão do esquema de armazenamento. Chave de ponto: (book, tail, flight, routeKind, sequence), MAIN/ALTERNATE independentes; preservar ident repetido, ordem e presença de alternativa. Sem touchdown ou conector como waypoint sintético.
- Guardar snapshot imutável do OFP normalizado F6 (somente campos técnicos já importados, sem payload bruto/conta/credencial), ZFW em lb, versões dos modelos, perfis de planejamento confirmados, condições de âncora e conector, regime e anti-ice de planejamento, EFOB original (inclusive null), bases/flags experimentais e motivos de indisponibilidade. Guardar precisão decimal original, sem arredondar display. Identificar versão de schema e versão de código/modelo separadamente.
- Congelar ambas as rotas no primeiro AFOB aceito ou ativação confirmada do desvio, o que vier primeiro, mesmo se AFOB posteriormente limpo. O plano persistido NÃO é reconstituído a partir de uma versão mais nova do OFP/modelo. Mudança de dados sob mesmo flightId gera conflito explícito, não sobrescrita. Previews e navegação não gravam; ativação após congelamento guarda cenário de previsão separado sem substituir EFOB, inclusive null.
- Restaurar o plano congelado e os AFOB ao reabrir o mesmo voo; recomputar PFOB somente com base/modelos compatíveis. Caso contrário manter EFOB/AFOB em leitura e previsão indisponível com motivo. Não apresentar uma projeção antiga como atual. Não persistir PFOB como medição.

## Medições, correções e proveniência

- AFOB manual em lb, null = ausente/limpeza explícita (0 é valor distinto); validação finita, não negativa, sem aumento entre pontos medidos na mesma rota. Não converter unidade duas vezes. Estado inicial vazio. Em desvio não inferir continuidade de medições entre rotas só por proximidade dos endpoints.
- Registrar eventos de mutação append-only por voo, com revision monotônica e operationId UUID, tipo SET/CLEAR/ACTIVATE_DIVERSION/FREEZE, chave do ponto quando aplicável, before/after, geração e timestamp de recebimento do servidor. Ativação de desvio e primeira medição devem congelar a base atomicamente com o evento. Não armazenar secret ou recovery key nos dados.
- Regime efetivamente voado, fase real, anti-ice, estabilidade, horário da medição e demais condições para calibração são metadados distintos do planejamento. Enquanto não houver confirmação explícita, manter desconhecido e inelegível para calibração; timestamp de gravação não é passagem no fix. Não extrapolar o horário real de passagem a partir do navlog. Correção de AFOB não reclassifica condições de voo automaticamente.
- Revisão esperada obrigatória por voo. Repetição do mesmo operationId e mesmo payload é idempotente (após verificar geração); payload divergente para ID igual é conflito. Rejeitar revisão obsoleta, carga malformada, pontos/voos não pertencentes ao plano e ações F6 OFF; não perder a última revisão válida. Leitura independente do seletor de gravação. Cliente só confirma SAVED após resposta do servidor; erros ou conflitos não podem ser exibidos como sucesso.

## Banco e compatibilidade

- Novas tabelas em starship_private, sem exposição direta Data API, com RLS habilitada e privilégios revogados de PUBLIC, anon e authenticated; acesso via mecanismo autenticado por dispositivo já existente, sem service_role no frontend. Revisar função RPC de entrada e grants mínimos, search_path fixo e objetos qualificados. Não copiar dados de outros livros, não mudar autenticação nem as RPC de desempenho/fatores sem necessidade.
- Usar o MESMO pg_advisory_xact_lock(hashtextextended(book::text,0)) que as RPC existentes, revalidar dispositivo revogado após lock, ler performance_generation sob lock. Rejeitar escrita sem generation explícita e divergente, inclusive retry. A revisão de voo não substitui a proteção de geração.
- FULL F5/F6 DATA RESET: incluir planos, eventos e medições de waypoint de todo o livro na mesma transação sob o lock existente e incrementar a geração uma vez, preservando regras AMM, dispositivos, configurações e OFP. MASTER RESET F5 e reset de fator por matrícula/regime não apagam waypoint. MASTER UNLINK revoga dispositivos, não apaga histórico. Revisar backup/exportação e cópias locais; impedir que outbox de geração anterior seja reenviada. Não implementar limpeza global em trigger de update genérico.
- Preferir RPC aditiva versionada e implantação coordenada banco/Edge/frontend. Clientes antigos continuam com funcionalidade legada; ausência de RPC nova não pode parecer persistência válida. Nenhuma alteração do histórico OFF/TOC/TOD/ON, horas AMM, fatores ou elegibilidade antiga. Não aplicar migração sem autorização de publicação.

## Critérios de aceitação

1. Recarregar, trocar/reabrir voo e segundo dispositivo restauram o mesmo snapshot, EFOB e AFOB; fixes duplicados conservam suas chaves.
2. Retry após resposta perdida, duas abas/dispositivos concorrentes, correção/limpeza, F6 OFF, geração antiga, revogação e dados inválidos são verificados com fixtures isoladas.
3. Acesso cruzado entre dois livros/matrículas/voos rejeitado; reset integral sintético elimina dados e impede replay; resets específicos preservam escopo. Nenhum teste destrutivo em dados reais.
4. Ativação do desvio antes/depois de AFOB preserva semântica atual. Testar main e alternate, ausência de âncora, versões incompatíveis, ambos regimes e unidades.
5. Validar RPC e migração em banco de teste, revisar segurança/advisors e rollback, testar fluxo cliente/servidor e Chromium, PWA/offline e dispositivos quando disponíveis. Persistência não equivale a precisão de modelo nem autoriza calibração automática.

## Ordem de implementação

Após CI da correção visual 48c22b7d106d0ca9ff2f1f783a8cf7ebc15d801f: (1) validar contrato de serialização/restauração da sessão, (2) criar migração em ambiente isolado via CLI e RPC aditiva, (3) integrar sincronização com revisão/geração e indicadores de erro, (4) executar testes ponta a ponta e só depois projetar calibração histórica independente. A inclusão de metadados de medição na interface requer aprovação de mockup se alterar visual. Não iniciar calibração nem aplicar fatores antes de comprovar persistência.
