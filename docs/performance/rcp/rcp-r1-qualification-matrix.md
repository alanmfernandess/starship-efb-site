# R1 — matriz de qualificação e domínio candidato RCP

12/12/2026. Base d3436939c76f7dce5fa336786c7fe7bac85dfb37. Pesquisa para Black Square Starship exclusivamente; nenhum dado liberado, nenhuma alteração runtime.

## Evidência documental nova

Localizado na biblioteca do proprietário o arquivo Starship POH.txt (texto extraído, com artefatos de OCR e ordem de colunas variável). Seção IV Flight Planning Data: notas RCP p. 4-31, tabelas p. 4-32 a 4-47, Speed p. 4-48, Range p. 4-49; todas as páginas correspondentes apresentam data impressa 14/08/1992 no texto. Linhas de rodapé das 16 tabelas: 20668, 20946, 21265, 21594, 21906, 22230, 22540, 22847, 23135, 23442, 23715, 24012, 24277, 24569, 24817, 25087. As notas aparecem nas linhas 20410–20421; cartas 25088–25145. Esta é uma correspondência documental por título, ISA, pesos, sequência e identificadores quando legíveis, não confirmação visual da edição das capturas nem prova de inexistência de erratas. A edição global do manual e revisão efetiva das imagens continuam sem confirmação; busca textual por errata/list of effective pages não encontrou correspondência. Não versionar o manual privado ou suas imagens. Páginas abaixo são referências corroboradas pelo texto, não alteração dos metadados originais.

| Tabela | Página de referência | ISA °C | Pesos lb | Captura (11/12) / painel | Figura na transcrição | Nós | Vazios | Quarentena | Candidatos |
|---|---|---:|---|---|---|---:|---:|---:|---:|
| 1 | 4-32 | -30 | 14500/13000 | 22.23.40 / right | não legível | 34 | 0 | 1 | 33 |
| 2 | 4-33 | -30 | 12000/11000 | 22.24.26 / left | ncbm168b | 36 | 0 | 2 | 34 |
| 3 | 4-34 | -20 | 14500/13000 | 22.24.26 / right | não legível | 43 | 1 | 1 | 42 |
| 4 | 4-35 | -20 | 12000/11000 | 22.25.56 / left | ncbm168d | 44 | 0 | 1 | 43 |
| 5 | 4-36 | -10 | 14500/13000 | 22.25.56 / right | não legível | 43 | 1 | 0 | 43 |
| 6 | 4-37 | -10 | 12000/11000 | 22.29.02 / left | ncbm168f | 44 | 0 | 0 | 44 |
| 7 | 4-38 | 0 | 14500/13000 | 22.29.02 / right | ncbm168g | 41 | 1 | 1 | 40 |
| 8 | 4-39 | 0 | 12000/11000 | 22.32.20 / left | ncbm168h | 42 | 0 | 1 | 41 |
| 9 | 4-40 | 10 | 14500/13000 | 22.32.20 / right | ncbm168j | 39 | 1 | 1 | 38 |
| 10 | 4-41 | 10 | 12000/11000 | 22.34.43 / left | ncbm168k | 42 | 0 | 0 | 42 |
| 11 | 4-42 | 20 | 14500/13000 | 22.34.43 / right | ncbm168m | 37 | 1 | 0 | 37 |
| 12 | 4-43 | 20 | 12000/11000 | 22.41.51 / left | ncbm168n | 40 | 0 | 0 | 40 |
| 13 | 4-44 | 30 | 14500/13000 | 22.41.51 / right | ncbm168o | 35 | 1 | 0 | 35 |
| 14 | 4-45 | 30 | 12000/11000 | 22.45.31 / left | ncbm168p | 39 | 1 | 0 | 39 |
| 15 | 4-46 | 37 | 14500/13000 | 22.45.31 / right | ncbm168q | 33 | 1 | 3 | 30 |
| 16 | 4-47 | 37 | 12000/11000 | 22.47.46 / single | ncbm168r | 36 | 0 | 0 | 36 |

Hashes das capturas preservados em rcp-raw.json; relação tabela/painel/linha/altitude/peso/ISA torna cada nó localizável. O texto extraído não é uma terceira leitura visual independente. Não preencher figura ausente por inferência de sequência.

## Auditoria computacional da rastreabilidade

Blobs: raw 0c8f46761d65e5678561d90a38974405c92f3c68; segunda leitura 7d629e551fb32c4b6c72d1cb3a72bb07bf4656d1; política 47b7bdf8aea91ac13234304c476206ba00484fa7; Speed bab9d6fb7a63013e787111afbd57461bcc789240. Em JS isolate, comparação dos campos IOAT/OAT/torque/IAS/TAS (2520), FF total versus duas vezes FF por motor (628), coordenadas, grupos vazios (8), unicidade e partição exata: zero divergências detectadas. Trata-se de comparação dos registros já versionados, não nova leitura de originais. 628 nós, 617 candidatos, 11 em quarentena, 0 aprovados; nenhum dado corrigido.

## Domínio candidato tridimensional (não qualificado)

Malha de 22 níveis de altitude (0–41000 ft, espaçamento irregular), 8 ISA (-30 a +37 °C) e 4 pesos (11000–14500 lb). As 21 x 7 x 3 = 441 células abertas tridimensionais são avaliadas exigindo os oito vértices adjacentes. Classificação mutuamente exclusiva em ordem: transição (10000–12000 ft), limite frio (ISA -30 necessário acima de 31000 ft), vértice ausente, vértice em quarentena, todos candidatos. A classificação não mede volume físico de domínio, probabilidade de cobertura de voo ou cobertura dos nós/arestas/faces exatos; estes requerem somente seus próprios vértices conforme política existente. Célula candidata não é aprovada para runtime.

| Intervalo altitude ft | Candidatas | Transição | Frio | Ausente | Quarentena |
|---|---:|---:|---:|---:|---:|
| 0–2000 | 19 | 0 | 0 | 0 | 2 |
| 2000–4000 | 19 | 0 | 0 | 0 | 2 |
| 4000–6000 | 19 | 0 | 0 | 0 | 2 |
| 6000–8000 | 21 | 0 | 0 | 0 | 0 |
| 8000–10000 | 21 | 0 | 0 | 0 | 0 |
| 10000–12000 | 0 | 21 | 0 | 0 | 0 |
| 12000–14000 | 19 | 0 | 0 | 0 | 2 |
| 14000–16000 | 21 | 0 | 0 | 0 | 0 |
| 16000–18000 | 13 | 0 | 0 | 0 | 8 |
| 18000–20000 | 13 | 0 | 0 | 0 | 8 |
| 20000–22000 | 19 | 0 | 0 | 0 | 2 |
| 22000–24000 | 19 | 0 | 0 | 0 | 2 |
| 24000–26000 | 19 | 0 | 0 | 0 | 2 |
| 26000–28000 | 21 | 0 | 0 | 0 | 0 |
| 28000–29000 | 19 | 0 | 0 | 0 | 2 |
| 29000–31000 | 18 | 0 | 0 | 1 | 2 |
| 31000–33000 | 11 | 0 | 3 | 3 | 4 |
| 33000–35000 | 9 | 0 | 3 | 6 | 3 |
| 35000–37000 | 9 | 0 | 3 | 9 | 0 |
| 37000–39000 | 6 | 0 | 3 | 12 | 0 |
| 39000–41000 | 2 | 0 | 3 | 16 | 0 |
| Total | 317 | 21 | 15 | 47 | 41 |

317/441 = 71,9% de células por contagem, não percentual global do RCP. Não ampliar intervalos para contornar vértice. Para qualificação de subconjunto, a auditoria independente pode ser delimitada aos nós e metadados que efetivamente sustentam o domínio final, mas todos os utilizados precisam de evidência; domínio restrito exige aprovação explícita. Manter os onze nós em quarentena até comprovação, sem obrigação de corrigir todos para primeira versão válida.

## Cross-check da carta Speed

Peso fixo 12500 lb, interpolação linear entre 12000/13000 lb e, quando necessário, entre níveis de altitude adjacentes, ISA exata. Sem atravessar transições, lacunas ou quarentena. Excluídas amostras da carta sem valor e os dois lados da transição a 10000 ft. Carta preliminar recalibrada, não nova digitalização; tolerância gráfica provisória ±2 kt, não tolerância do fabricante.

| ISA °C | Altitude ft | Carta kt | Estimativa kt | Resíduo kt / estado |
|---:|---:|---:|---:|---|
| -30 | 0 | — | — | not compared |
| 0 | 0 | 242 | 242 | 0 |
| 37 | 0 | 257 | 257 | 0 |
| -30 | 5000 | 246 | 245.5 | -0.5 |
| 0 | 5000 | 260 | 259.5 | -0.5 |
| 37 | 5000 | 273 | — | NOT_EVALUATED |
| -30 | 10000 (lower-altitude side) | 263 | — | not compared |
| 0 | 10000 (lower-altitude side) | 279 | — | not compared |
| 37 | 10000 (lower-altitude side) | 282 | — | not compared |
| -30 | 10000 (higher-altitude side) | 275 | — | not compared |
| 0 | 10000 (higher-altitude side) | 286 | — | not compared |
| 37 | 10000 (higher-altitude side) | 282 | — | not compared |
| -30 | 15000 | 290 | 290.75 | 0.75 |
| 0 | 15000 | 302 | 302.25 | 0.25 |
| 37 | 15000 | 286 | 285.5 | -0.5 |
| -30 | 20000 | 306 | — | NOT_EVALUATED |
| 0 | 20000 | 317 | 317.5 | 0.5 |
| 37 | 20000 | 286 | 285 | -1 |
| -30 | 25000 | 324 | 324.5 | 0.5 |
| 0 | 25000 | 324 | 323.5 | -0.5 |
| 37 | 25000 | 279 | — | NOT_EVALUATED |
| -30 | 30000 | 341 | 339 | -2 |
| 0 | 30000 | 318 | 318.25 | 0.25 |
| 37 | 30000 | 257 | 257.25 | 0.25 |
| -30 | 33000 | 336 | — | NOT_EVALUATED |
| 0 | 33000 | 314 | 312.5 | -1.5 |
| 37 | 33000 | — | — | not compared |
| -30 | 35000 | — | — | not compared |
| 0 | 35000 | 307 | 307 | 0 |
| 37 | 35000 | — | — | not compared |
| -30 | 40000 | — | — | not compared |
| 0 | 40000 | 257 | — | NOT_EVALUATED |
| 37 | 40000 | — | — | not compared |

16 comparações numéricas, 16 dentro de ±2 kt; 5 NOT_EVALUATED (lacunas/quarentena/limite frio); 12 não comparadas (valores gráficos ausentes ou transição). Nenhuma validação de FF por esta carta. O exemplo Range 1055 NM continua condicionado à missão completa e reserva MRP, não é validação de TOC–TOD. Nota p. 4-31 corrobora as correções aproximadas de engine anti-ice (torque -20%, TAS -35 kt, FF -10%) e gelo adicional TAS -40 kt; não confirma representatividade no simulador. Manter aprovação metodológica e validação da aplicabilidade pendentes.

## Condições restantes de R1 (lista fechada)

1. Auditoria visual independente do conjunto de fontes efetivamente utilizado, inclusive coluna FF por motor/total, ISA, peso e notas. Usar originais legíveis; registrar revisão, discrepâncias e decisão por nó; não confiar no texto OCR como prova de exatidão. Não exigir corrigir nós excluídos. Se não for possível obter revisão/erratas, registrar limitação e obter aceitação expressa para simulação, sem dispensar revisão independente.
2. Validar metodologia conservadora, delimitar domínio final e referência de incerteza gráfica; confrontar notas anti-ice e seu domínio de aplicabilidade. Manter gelo/anti-ice separados, IAS ajustada indisponível e não aplicar fator MNOP a RCP. Não alterar fórmulas ou fontes por inferência.
3. Somente após aprovação explícita e evidência dos itens anteriores, versionar manifesto de nós/domínio qualificado, com rastreabilidade, exclusões e versão, e então fechar R1. Não mudar rcp-validated.json neste ciclo.

Indicador proposto: R1 de 10 para 12 dos 25 pontos pela nova referência de paginação/data corroborada e delimitação computacional com cross-check ampliado. Não dar crédito pela repetição da comparação de registros. RCP global 52% concluído / 48% restante; não representa 52% de dados qualificados. Próxima ação: obter originais legíveis para auditoria independente e decisão explícita sobre documentação incompleta e metodologia; prosseguir com verificações que não dependam de liberação. RCP bloqueado; produção intacta.
