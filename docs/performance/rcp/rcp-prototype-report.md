# RCP — protótipo matemático offline

Base 1df4ae1cea063d0d08826d96f08dd31ed6e567bf, dados brutos 0c8f46761d65e5678561d90a38974405c92f3c68. Escopo autorizado: pesquisa e testes isolados, não integração funcional. EFB exclusivo para simulação. Nenhum resultado liberado para runtime. Branch research/rcp-prototype; não importar estes módulos em data-card/.

## Implementação

- createRcpPrototype(raw, policy) verifica partição exata 628 = 617 candidatos + 11 em quarentena, malha e grupos. point() retorna RESEARCH_ESTIMATE ou NOT_EVALUATED com motivo e vértice quando aplicável. Interpolação convexa adjacente por altitude, peso e ISA, sem clamp/extrapolação. Nó exato dispensa vizinhos. Bloqueios provisórios: intervalo aberto 10000–12000 ft e extremo frio acima de 31000 ft quando ISA -30 é necessário. Nenhuma correção das células originais.
- Anti-ice OFF por padrão no protótipo; ON aplica torque x0.8, FF x0.9, TAS -35 kt. Acúmulo normal adicional -40 kt somente com anti-ice ON; OFF com gelo não modelado. IAS corrigida indisponível (null); não confundir com IAS base. Correções aproximadas ainda sem validação no simulador.
- groundSpeed(): triângulo de vento com track e direção do vento verdadeiros, rejeição de crosswind excessivo e GS não positiva.
- project(): entradas explícitas em lb, NM, horas e graus; não é parser SimBrief. Integração midpoint de trechos nivelados com peso atualizado; passos 0.1–10 NM, máximo 100000 passos. Verifica início, midpoint, final e nós de peso atravessados. Mudança de FL exige trecho transition com consumo/tempo fornecidos, não calculados. Conserva orçamento de descida informado e compara mínimo de chegada explícito. Se qualquer etapa falha, retorna NOT_EVALUATED com progresso parcial, sem previsão de chegada ou recomendação global. Não aplica PERF FACTOR, não modifica OFP. Tempo projetado TOC–TOD, não tempo block/enroute completo. Distância contabilizada somente em trechos nivelados.

## Evidência

35 grupos de teste aprovados, zero falhas, em execução JavaScript remota da função de produção do protótipo e da função de teste. Inclui verificação exaustiva dos 617 nós candidatos (4 campos), 11 rejeições, fronteiras, pesos/ISA irregulares, interpolação de 8 vértices, lacunas, gelo, vento, consumo, reservas, conservação, mudança de nível, fixture constante e convergência. O wrapper Node, que também valida SHA-1 do blob Git, ainda não foi executado no Mac. O teste de rejeição com peso inicial envolvendo vértice em quarentena não comprova uma travessia interna isolada; adicionar teste dedicado ao percurso de peso, além de regressões e propriedades aleatórias. Não foi executada a suíte integral histórica nem teste de navegador, pois nenhum runtime foi modificado.

Caso trilinear: ISA +15, 13750 lb, 17000 ft, anti-ice OFF: torque 87.75%, FF total 983.75 lb/h, IAS 236.25 kt, TAS 309.25 kt, oito coeficientes 0.125.

Carta Speed em FL200, 12500 lb: ISA 0 = 317.5 vs 317 kt; ISA +37 = 285 vs 286 kt. ISA -30 é NOT_EVALUATED: vértice -30/13000/20000 em quarentena. A média bruta 306 kt coincide com carta, mas não é resultado válido do protótipo. Não flexibilizar a quarentena. Carta Range 1055 NM não é teste do integrador sem modelo completo das demais fases e reserva MRP.

Caso sintético de rota: ZFW 11500 lb; TOC fuel 2500 lb; FL220/ISA +10; 300 NM nivelados; track 000, vento 180/20; anti-ice OFF; descida 150 lb; mínimo de chegada informado 500 lb. Consumo 797.978863 lb, tempo nivelado 0.893394716 h, chegada estimada 1552.021137 lb, margem 1052.021137 lb. Diferença de consumo entre passo 10 e 1 NM ~0.0000031 lb neste caso, não garantia geral. Ver rcp-prototype-results.json.

## Reprodução

```sh
node docs/performance/rcp/rcp-prototype.test.mjs
```

## Pendências

Revisão independente, edição/paginação/errata do POM, transições e rastreio definitivo continuam abertos. Validar cobertura de domínio e integrador em casos variados, incluindo peso cruzando nós, condições meteorológicas e step climb; depois projetar adaptação OFP e comparador MNOP/RCP com a mesma base de missão e reserva, sem misturar fatores F6. Antes de F2: aprovação de metodologia final e mockup; regressão completa, navegador, publicação autorizada. Sem alterações em runtime, banco ou deploy.
