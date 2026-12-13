# RCP — protótipo offline e validação preliminar (12/12/2026)

**Escopo:** simulação Black Square Starship, não para aeronaves reais. Nova autorização do proprietário nesta conversa: comparar MNOP existente (intocado) com RCP baseado exclusivamente nas 16 tabelas e dois gráficos fornecidos, sugerir regime e permitir escolha manual. O RCP antigo cancelado não foi reutilizado. GitHub HEAD consultado: `5d96a4d2e94d0c8e49f3a75997ed90ba48ea2860`. Nenhum commit, branch, migração, deploy ou alteração de MNOP. Este pacote não é uma integração ou liberação de runtime.

## Fontes e resultados

- As 11 imagens são originais do usuário. Hashes conferidos com o manifesto anterior. `tables.txt` e `rcp-raw.json` preservam valores impressos. Segunda leitura manual identificou duas correções de transcrição, não de dados do fabricante: carta 03 / FL240 IOAT −41 → −40 °C; carta 13 / FL220 IOAT 12 → 11 °C (cada célula compartilhada por dois pesos). Não houve auditor independente nem confirmação de edição/errata.
- 628 nós, 8 grupos vazios, 11 nós em quarentena. 617 candidatos reproduzidos exatamente, não qualificados para uso integrado. Triagem IAS ≈ CAS com relação compressível e limiar diagnóstico de 8 kt. Sete discrepâncias IAS/TAS, duas mudanças abruptas no extremo frio, duas inconsistências entre pesos. Nenhuma substituição por estimativa ou correção de suposto erro da carta.
- `rcp-model.mjs` — interpolação linear por eixo (peso, altitude-pressão, desvio ISA), até oito vértices; se uma coordenada coincide com nó usa apenas os vértices de peso não nulo. Sem extrapolação, preenchimento de lacuna, cruzamento de nó em quarentena, correção anti-ice ou aplicação de PERF FACTOR MNOP. Bloqueio conservador de 10.000 < altitude < 12.000 ft em todos os ISA (inclusive os quentes em que a curva pode ser contínua) por causa da transição demonstrada no gráfico. No extremo frio o nó FL330 permanece isolado. Valores de IOAT/OAT interpolados são auxiliares, não previsão meteorológica. Nenhuma afirmação de envelope operacional aprovado.
- `rcp-model.test.mjs` — 8 testes aprovados: 628 nós exatos, oito grupos vazios, domínio, transição, configuração, caso calculado, células contaminadas e 441 centros de células (317 disponíveis, 124 bloqueados). Isso é uma validação de implementação e cobertura, não acurácia aeronáutica.
- `chart-samples.json` — amostragem visual aproximada dos eixos e curvas. Speed: 16 leituras, 13 comparáveis, 3 bloqueadas; RMSE 0,88 kt e máximo absoluto 1,82 kt. Não representa digitalização contínua/metrológica nem incerteza estatística geral. Range: 25 leituras aproximadas; exemplo FL290 / 3200 lb por interpolação gráfica 1054 NM contra 1055 NM impresso. Apenas checagem da leitura da carta, não validação da missão calculada pelo motor; não usar gráfico diretamente no OFP. As curvas abaixo de 2410 lb excedem o ZFW máximo na massa de rampa declarada, conforme nota do fabricante.

## Reprodução

Extraia o ZIP mantendo as imagens na raiz e a pasta `rcp-validation/`. Com Python 3 e Node.js:

```
python rcp-validation/build.py
node --test rcp-validation/rcp-model.test.mjs
node rcp-validation/compare-charts.mjs
```

## Próximo ciclo

Registrar a nova autorização no AGENTS.md e PROJECT-STATUS.md (sem reativar pesquisa cancelada). Verificar HEAD e publicação; trabalhar em branch isolada. Inspecionar código real F2/SimBrief/F6 e campos do OFP (peso, altitude-pressão, ISA/OAT, distância de cruzeiro, vento por trecho, combustível e reservas). Separar projeções de cruzeiro e missão, integrar redução de massa ao longo dos segmentos. Não transferir PERF FACTOR MNOP para RCP sem evidência. Recomendar menor consumo estimado entre opções válidas que satisfaçam mínimos/reservas do OFP, se aprovado pelo proprietário; apresentar diferença de tempo e consumo e permitir override consciente. Não declarar vencedor se dados faltantes. Propor mockup CRT e obter aprovação antes de mudança visual. Testar regressão MNOP e F1–F6, navegador, sincronização/PWA quando afetados; publicação apenas com autorização. Pendências: conferência independente da transcrição, transição/flags e cobertura; integração, teste de missão, recomendação e UI não executados.
