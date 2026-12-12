# RCP — auditoria documental preliminar

Base 3a6c6a04a1fc44b1d3cbd77f24c17da129b0a89c; runtime publicado 56e2114eb34f741385c848e40eca647bb520429c, workflow 48887608848. Escopo exclusivamente documental; sem mudança F1–F6, banco ou deploy.

- Transcrição consolidada a partir das imagens e transcrições no chat; hash calculado para originais montados. Conferência visual dirigida de pontos suspeitos, não segunda leitura independente de todas as células. Revisão/paginação/erratas pendentes.
- Função audit executada em JavaScript: 16 tabelas, 628 chaves únicas, 32 combinações, 8 grupos vazios, estrutura, ordenação de altitude, metadados, valores positivos e FF par. Paridade não demonstra conferência independente de FF por motor. Reproduzir com node docs/performance/rcp/verify.mjs; wrapper não executado no workspace local.
- Triagem compressível: IAS aproximada como CAS; pressão ISA por altitude-pressão, OAT tabulada, pressão de impacto isentrópica e TAS=M*sqrt(gamma*R*T). Limiar escolhido |resíduo| > 8 kt, não tolerância do fabricante. 7 discrepâncias + 4 flags de tendência = 11 pontos em quarentena. 617 sem flags, nenhum liberado para cálculo. Preservar dados originais; não corrigir automaticamente.
- Range: 17 altitudes x 5 curvas = 85 amostras gráficas preliminares. FL290, 3200 lb: interpolação gráfica entre curvas de 3000/3752 lb = 1057.8 NM; exemplo impresso 1055 NM (diferença 2.8 NM). Isso não valida o integrador de cruzeiro: carta inclui fases da missão e reserva MRP.
- Speed: 11 linhas, incluindo dois lados de 10000 ft. Comparação por média de TAS dos pesos 12000/13000: ISA -30, 20000 ft: 306 kt tabelas / 306 kt carta; ISA 0, 20000 ft: 317.5 kt tabelas / 317 kt carta; ISA 37, 20000 ft: 285 kt tabelas / 286 kt carta. Amostragem visual, não digitalização metrológica definitiva; estimativas de incerteza provisórias.

## Bloqueios

Segunda leitura célula a célula, edição/paginação/erratas e revisão de flags. Investigar descontinuidade em 10000 ft (ISA -30 e 0) e queda de torque em 33000 ft (ISA -30, 11000/12000 lb). Não interpolar através de dados ausentes, quarentena ou transição não resolvida. Refinar cartas e validar a malha irregular. Não aplicar PERF FACTOR MNOP ao RCP sem evidência; preservar F6 histórico. Não duplicar reservas OFP e reserva MRP da carta. Comparar inicialmente no FL do OFP. Aprovar metodologia e mockup antes de alterar runtime. Pendências de estabilização anteriores permanecem.
