# AFM Performance Compliance — F1–F6 (simulação)
Base: 635d76a674e25daad55e47c5a11561dc0e12b63c. Fonte: recortes fornecidos pelo proprietário, Beechcraft Model 2000, Section V Performance, FAA Approved November 1993, pp. 5-5–5-10 e item 10 da continuação (número da página não visível). Não reproduz cartas nem adiciona dados. Não destina-se à operação real.

## Critérios da fonte
- 5-5: valores abaixo do limite inferior publicado de temperatura ou altitude usam o menor valor do gráfico; não é licença para extrapolar ou aplicar essa regra a massa, ISA deviation, células ausentes ou limites específicos. As perdas de instalação, bleed e acessórios já integram as potências; pista pavimentada seca.
- 5-6: hipóteses de cabine pressurizada, correção de umidade já incorporada, vento de torre a 10 m. Não duplicar fatores incorporados. Preservar correções por gráfico e configuração.
- 5-7: configurações OEI por segmento (trem baixo no primeiro, alto no segundo, flaps recolhidos na aceleração e final; potência máxima contínua no final); approach OEI e balked landing AEO distintos. Gelo acumulado não equivale a engine anti-ice.
- 5-8: interpolação preserva a fração entre guias; IAS salvo exceções identificadas. Gradientes mínimos de referência do critério de massa: primeiro positivo mensurável, segundo 2%, enroute a 1500 ft 1,2%, approach 2,1%, balked 3,3%. Não comparar esses mínimos diretamente com os net gradients das cartas de obstáculos.
- 5-9–5-10: Hreq = Hobs + 35 ft + max(0,-slopePct) × TOFL/100; distância de Reference Zero = distância desde brake release menos TOFL corrigida. 35 ft é a margem mínima Part 135 usada pelo EFB de simulação. Close-in até 100 ft e 1000 ft; segundo segmento abaixo de 400 ft e além de 1000 ft; em 400 ft, conferir distância; acima de 400 até 1500 ft, subtrair distância de aceleração e calcular (Hreq-400) × 0.0165 / distância final em NM. Não extrapolar cartas para casos não cobertos. Preservar as aproximações digitalizadas existentes.
- Item 10: precisão numérica não implica resolução instrumental. Não alterar arredondamentos operacionais ou fatores aprovados sem evidência específica.

## Auditoria estática direcionada
| Módulo | Evidência | Decisão |
|---|---|---|
| F1 | calculator.js, src/oei.js, src/chart-reading.js, src/takeoff-segment.js, src/takeoff-field.js, app.js | Fórmula OEI, limites de altura, Reference Zero, interpolação proporcional e regra inferior de OAT/altitude em leitores examinados já presentes. Corrigir resumo quando obstáculo iniciado e faltam dados; impedir leitura não finita e avaliação de obstáculo com dados essenciais inválidos. Obstáculo em branco continua opcional e NOT ASSESSED. |
| F2 | cruise.js, rcp-calibration-mission.js, Edge rcp-model.mjs | MNOP/RCP rejeitam extremos não tabulados; RCP preserva lacuna 10000–12000 ft e quarentena. Sem estender regras de OAT de cartas a tabelas ISA; preservar correções específicas e comparação aprovada. |
| F3 | src/landing.js, landing-view.js | Leitura de altitude/temperatura inferior já presente; pista não seca usa estimativa RWYCC separada do resultado seco. Referências de gear-up são estimativas. Nenhuma penalidade nova ou alteração de modelo. |
| F4 | mmel-view.js | Consulta MMEL; sem fonte de novas penalidades quantitativas nas páginas fornecidas. Preservar. |
| F5 | aircraft-log.js | Consolidação por matrícula com tempo e FOB registrados; preservar registros, sem inferir desempenho ou penalidades. |
| F6 | perf-model.js, dual-regime-calibration.js, rcp-calibration-model.js | Referências, requisitos de estabilização, 1600 RPM e fatores independentes. Preservar amostras, algoritmo e fatores; resolução instrumental exige observações reais antes de mudar critério. |
A auditoria é dirigida, não validação metrológica de todas as cartas. Sem reclassificação de registros, alteração de coeficientes, mudança de interface visual, migração ou deploy. Páginas gerais não contêm os pontos numéricos necessários para rever digitalização específica.

## Validação
test/afm-compliance.test.mjs: limites inferiores, interpolação, não finitos, condições de obstáculos e estado de resumo. Regressão existente cobre cruzeiro, calibração, histórico e replay; workflow isolado repete Node, banco descartável e navegador simulado. Evidências de execução devem ser registradas no PROJECT-STATUS.md somente após conclusão. OFP real, PWA instalada e voos no Black Square ainda dependem de validação operacional.

### Evidência executada
CI [49055484238](https://github.com/alanmfernandess/starship-efb-site/actions/runs/49055484238), commit funcional `55d1767804cf8688369a1d4c7edbddf822c8657f`: SUCCESS, 103/103 Node (6 novos testes), zero falhas; sintaxe JS, PostgreSQL 16 descartável com ROLLBACK e Chromium 1100×930/390×844 (regressão RCP e Dual-Regime, RPC simulada) aprovados. Sem teste visual dedicado à mensagem F1, OFP real ou voo simulado. Na etapa candidata não houve alteração na main ou produção.

### Publicação autorizada
Main funcional `4c6bc822ef785ae8f2b1e867edb49dfea9f22403`; Pages [49055972629](https://github.com/alanmfernandess/starship-efb-site/actions/runs/49055972629), job 150896004430, completed/SUCCESS. Nenhuma alteração no código testado entre candidata e integração; apenas documentação. Cache versionado pelo workflow. GET independente indisponível por DNS; teste operacional e visual específico F1 pendentes. Sem alterações de banco/Edge.
