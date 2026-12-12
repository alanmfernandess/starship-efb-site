# RCP — auditoria documental preliminar

Base 3a6c6a04a1fc44b1d3cbd77f24c17da129b0a89c; runtime publicado 56e2114eb34f741385c848e40eca647bb520429c, workflow 48887608848. Escopo exclusivamente documental; sem mudança F1–F6, banco ou deploy.

- Transcrição consolidada a partir das imagens e transcrições no chat; hash calculado para originais montados. Conferência visual dirigida de pontos suspeitos, não segunda leitura independente de todas as células. Revisão/paginação/erratas pendentes.
- Função audit executada em JavaScript: 16 tabelas, 628 chaves únicas, 32 combinações, 8 grupos vazios, estrutura, ordenação de altitude, metadados, valores positivos e FF par. Paridade não demonstra conferência independente de FF por motor. Reproduzir com node docs/performance/rcp/verify.mjs; wrapper não executado no workspace local.
- Triagem compressível: IAS aproximada como CAS; pressão ISA por altitude-pressão, OAT tabulada, pressão de impacto isentrópica e TAS=M*sqrt(gamma*R*T). Limiar escolhido |resíduo| > 8 kt, não tolerância do fabricante. 7 discrepâncias + 4 flags de tendência = 11 pontos em quarentena. 617 sem flags, nenhum liberado para cálculo. Preservar dados originais; não corrigir automaticamente.
- Range: 17 altitudes x 5 curvas = 85 amostras gráficas preliminares. FL290, 3200 lb: interpolação gráfica entre curvas de 3000/3752 lb = 1057.8 NM; exemplo impresso 1055 NM (diferença 2.8 NM). Isso não valida o integrador de cruzeiro: carta inclui fases da missão e reserva MRP.
- Speed: 11 linhas, incluindo dois lados de 10000 ft. Comparação por média de TAS dos pesos 12000/13000: ISA -30, 20000 ft: 306 kt tabelas / 306 kt carta; ISA 0, 20000 ft: 317.5 kt tabelas / 317 kt carta; ISA 37, 20000 ft: 285 kt tabelas / 286 kt carta. Amostragem visual, não digitalização metrológica definitiva; estimativas de incerteza provisórias.

## Bloqueios

Segunda leitura célula a célula, edição/paginação/erratas e revisão de flags. Investigar descontinuidade em 10000 ft (ISA -30 e 0) e queda de torque em 33000 ft (ISA -30, 11000/12000 lb). Não interpolar através de dados ausentes, quarentena ou transição não resolvida. Refinar cartas e validar a malha irregular. Não aplicar PERF FACTOR MNOP ao RCP sem evidência; preservar F6 histórico. Não duplicar reservas OFP e reserva MRP da carta. Comparar inicialmente no FL do OFP. Aprovar metodologia e mockup antes de alterar runtime. Pendências de estabilização anteriores permanecem.

## Segunda leitura e refinamento dos eixos · 12/12/2026

Base 16759fd839f22ccc5b7b75921e2f73f51d249bae. Comparação executada em JavaScript remoto a partir de uma segunda leitura manual das imagens pelo mesmo assistente: 2520 células IOAT/OAT/torque/IAS/TAS e 628 valores FF por motor (comparados a FF total), 8 grupos vazios, 0 divergências. Valores por motor armazenados separadamente em rcp-second-reading.json. A coluna FF total não foi transcrita uma terceira vez; paridade foi comparada à leitura separada. Nove hashes das capturas tabulares e dois hashes das cartas verificados contra os arquivos montados (duplicata também idêntica). Base raw inalterada. Rotina verify-second-reading.mjs reproduz a comparação; função foi executada remotamente, wrapper não executado no Mac.

As 11 ocorrências foram confirmadas na segunda leitura, mantidas integralmente em quarentena, sem correções presumidas. 617 nós candidatos para protótipo offline somente; 0 aprovados para runtime. Revisão independente por outra pessoa, edição, paginação e erratas continuam pendentes. Referência externa AFM 2-3/2-5 complementa hipótese de transição, mas o screenshot do PDF falhou; não confirma revisão do POM.

Calibração dos eixos refinada com projeção de pixels em imagens nativas e ajuste linear. Range: 17 marcas de X, 8 de Y, resíduos máximos 1.27/0.75 px; Speed: 10 marcas X, 5 Y, resíduos 0.36/0.39 px. Reaplicada a calibração às coordenadas já amostradas; exemplo Range = 1057.8 NM. Não houve novo rastreio contínuo das curvas, incerteza de leitura permanece preliminar. Não confundir ajuste de eixos com validação metrológica das curvas.

Proposta de domínio, exclusão, interpolação e testes em rcp-model-proposal.md; aguarda aprovação. Nenhuma alteração runtime, deploy ou Supabase.
