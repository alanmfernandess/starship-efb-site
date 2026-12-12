# F6 PERF — relatório de integração isolada

EFB exclusivamente para simulação Black Square Starship. Layout/fluxo autorizado por interpretação da resposta "Prossiga." ao mockup, não liberação de RCP ou autorização para publicar.

## Entregas

Frontend f212a08ed3dc27c5e58f8a494fb96a0ad97a7662 + 3a5bad47045c42713d88a0f91e4c0f6395f1b8b4: seleção efetiva MNOP independente de F2, estabilidade, classificação legado/confirmado/inconsistente, filtro histórico, escopo explícito do reset, cache por livro/geração/matrícula/regime, snapshot de fator, proteção de respostas/contexto e pontos únicos. RCP indisponível. Equações, coeficientes e critérios estatísticos MNOP preservados. Legacy pending sem evidência não recebe etiqueta nova; precisa revisar histórico ou iniciar outro draft.

SQL candidato 0cade89ffac45ba26cd224e223972d88fb74b865: arquivo de pesquisa fora de migrations, não executado. Rotas MNOP-only para v1 e v2, três gates físicos, partição e PK de tombstone por regime, filtros, verificação de evidência explícita, idempotência por payload e revisão de reset quando informada. A coluna física de registros antigos significa roteamento MNOP, não regime comprovado; JSON intacto. Não altera o escopo F5 global nem o vínculo flight/tail. Não há migração de produção, novas permissões ou uso real de reset. RPC implantada ainda v1; só o SQL candidato impõe as novas restrições. Não pressupor que v1 garanta isolamento. Para RCP efetivo falta qualificação, segregação de intervalos, revisão de critérios, capacidade por livro, bloqueio de calibração por clientes desatualizados e apresentação F5 para regimes múltiplos.

## Evidências e limites

- 17/17 checagens JS adaptadas antes do primeiro commit; 24 entradas MNOP sintéticas (4 níveis × 3 ISA × 2 anti-ice) reproduzem exatamente a saída anterior de calculateSample; comparação da sugestão legado/nova e exclusão de RCP; IDs, sintaxe adaptada, função de correção intacta.
- 24/24 grupos do contrato F6 anterior reexecutados.
- 15/15 checks de fluxo usando o código efetivo view/phase/model em JS isolate, DOM/RPC sintéticos. Arquivo f6-frontend-integration.test.mjs; execução Node ESM a confirmar localmente.
- 10/10 verificações textuais do candidato SQL: gates, auth/lock/generation, filtros de fatores e histórico, tombstone, flight key, correções, escopo global F5, grants e colisão. Não valida sintaxe PostgreSQL/execução, permissões ou concorrência.
- A versão atual implantada e o schema foram consultados somente em leitura (metadados e definição da RPC, não registros do proprietário). Sem PostgreSQL/CLI local disponível. Nenhum teste destrutivo ou deploy.

## Próximo ciclo

Executar em ambiente PostgreSQL descartável a cadeia de migrações vigente, revisar SQL candidato e privilégios, gerar migração formal com CLI após validação. Exercitar dois livros/matrículas, dois dispositivos, v1/v2, RCP bloqueado, idempotência/conflicto, revisão de fator/reset, geração obsoleta, revogação, correções e F5 full reset com dados sintéticos; verificar clientes antigos e atomicidade. Validar navegador real, teclado/PWA e regressão integral. Não liberar RCP até qualificação e integração segura. 
