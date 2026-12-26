# Step Climb Advisor · SCA 1 · F2 CRZ

**Candidata experimental para o simulador. Não publicada.** O proprietário autorizou
a implementação permanente do SCA e a calibração progressiva de transições verticais
com o uso. Essa exceção substitui a restrição anterior **somente para o SCA**.
Não autoriza as demais pesquisas, mudança de fatores de cruzeiro, escrita em F6,
alteração visual sem aprovação, publicação, migração ou decisão automática.

## O que o piloto pode conferir

Comparar manter o nível com uma subida em fix real da MAIN e o retorno ao nível
original até o TOD do plano. Mesmo voo, último AFOB confirmado, massa inicial,
regime selecionado, rota, distância, nível final e provisão após TOD. Combustível é
o objetivo; atraso, reserva e limites de massa são restrições. Não seleciona
outro regime, não altera o OFP, não atua no avião e não oferece nível ATC.
O caso com várias subidas, mudanças de regime, anti-ice ligado, gelo, desvio,
circuito, trecho terminal e extrapolação está fora deste domínio.

[Prévia navegável separada](sca-preview.html): servir a raiz local por HTTP e
abrir /docs/performance/sca-preview.html. Os três cenários são exclusivos do mockup.
Usar os botões visíveis ou as teclas 1 (sem vento superior), 2 (dois níveis)
e 3 (trecho curto). A escolha do cenário não troca MNOP/RCP. Seguir a inversão
do F2, sem menus suspensos nem seletores nativos visíveis. Usa o código da candidata com dados sintéticos,
não o livro do piloto. Não está na árvore publicada de data-card. Layout F2
inalterado até aprovação do proprietário (AGENTS §3).

## Contrato F2 → F6

O controlador de data-card/sca-runtime.js está ligado a
`document.getElementById('cruise-view').stepClimbAdvisor`. Sem leitura de rede
até uma chamada explícita. Os transportes privados existentes continuam sendo
a única autoridade. Nenhuma gravação, duplicação de histórico, novo journal,
credencial, migração, função Edge ou serviço meteorológico novo.

1. `prepare()` recupera a revisão confirmada, combustível em lb, sequência,
   rota e fixos até TOD. Exige livro vinculado, geração, matrícula, OFP congelado
   idêntico ao carregado, base F6 compatível com F2, sem operação pendente.
   Fixos repetidos são identificados por sequência. Não usa EFOB/PFOB como
   AFOB. Não aceita dados da alternativa. Confirmar que o último AFOB corresponde
   à posição **atual**; a revisão do servidor sozinha não prova isso.
2. `evaluate(input)` relê a âncora. Informar sequência e revisão retornadas,
   confirmação da posição, níveis de pressão permitidos, perfil contínuo limpo,
   ausência de gelo, limite de atraso e provisão comum validada após TOD em lb
   (não é o consumo de trecho do SimBrief). Base de massa, mínimo e limites vêm
   do OFP; falha se a base aditiva RCP faltar, sem bloquear o F2 convencional.
   Não aceitar reserva, âncora, fator, voo, modo ou aprovação injetados na chamada.
3. A meteorologia deve conter identificação do OFP, revisão, fonte, validade
   UTC em ms até TOD e exatamente uma linha por **sequência de chegada e nível**
   superior. Vento de origem em graus verdadeiros, intensidade em kt e desvio ISA
   em °C. Para as transições, componentes médias equivalentes na trajetória,
   em kt, positivas a favor. Não são inferidas dos extremos. A base usa apenas a
   meteorologia fornecida naquele nível. Não há fonte multinível verificada no
   uplink atual nem cópia do vento do plano para outro FL.
4. Cenário sintético executável e nomes exatos dos campos: [test/sca.test.mjs](../../test/sca.test.mjs).
   Entradas ausentes, fixo incorreto, mudanças de contexto e falhas de leitura não
   geram recomendação. Recalcular após atualizar AFOB, fator, dados ou perfil.
   Números experimentais nunca são uma instrução de voo.

## Comparação determinística

- data-card/sca.js enumera uma subida por fix e nível fornecido, sem inferir
  níveis legais. A subida deve caber na perna seguinte, o retorno na última;
  ambos podem estar na mesma perna se sobrar distância de cruzeiro positiva.
  Para cada transição, distância de solo = distância de carta + vento longitudinal
  equivalente × minutos/60. Não se soma cruzeiro à distância já percorrida na
  vertical. O último setor após TOD é comum, não uma previsão de pouso.
- A cada segmento, peso = ZFW + combustível remanescente; a projeção nominal
  usa diretamente o integrador F6 de MNOP ou RCP. Para o fator próprio
  k = 1 + percentual/100, integra-se a distância equivalente k × dx e divide-se
  o tempo por k. Isso integra dW/dx = −k FF(W)/GS(W) sem aplicar um multiplicador
  ao consumo final, sem corrigir TAS ou as fases verticais. A malha de integração
  pode mudar. Com k = 1 a referência é exatamente a do F6. Só anti-ice OFF.
- Subida e descida usam as [cartas existentes](f6-phase-charts.md), sem mudar
  AFM ou interpoladores. São diferenças de curvas acumuladas, **não** um perfil
  de step validado. A subida usa a massa no início da transição, OAT da atmosfera
  padrão mais o desvio local e o perfil da carta. Hipóteses: níveis de pressão
  confirmados, configuração limpa, perfil ininterrupto, vento representativo por
  trecho, distância de carta corrigida apenas ao longo da rota. Sem modelar
  tráfego, autorização, capacidade de sustentação fora das tabelas ou obstáculos.
- Para cada hipótese: consumo, tempo, chegada, parcela vertical, diferença para
  manter, caso nominal e ajustado. Confirmar viabilidade física, massa, reserva
  e mesmo vencedor nominal/ajustado. Rejeição parcial, vantagem inferior à
  incerteza, empate, atraso ou reserva insuficiente bloqueiam a indicação.
- O núcleo aceita envelope de ensaio versionado com erro de combustível e de
  tempo positivos. O controlador F2 **não aceita liberação externa**: a
  validação vertical independente e o erro da comparação completa ainda não
  foram demonstrados. Mesmo um cálculo completo retorna BLOCKED, sem recomendação.
  Não substituir esses limites por zeros ou por um aceite de interface. O ramo
  positivo do núcleo foi exercitado só com evidências artificiais.

## Calibração progressiva independente

O incremento é uma transição real registrada e confirmada, não a abertura do
EFB, o clique no aviso ou a economia contrafactual. A única fonte persistente
é o histórico F6 V2. Cada nova confirmação pode entrar na próxima revisão.
Não se afirma que cada uso melhore a precisão.

- `list(cursor)` e `observations(flightId)` leem o livro e a matrícula atuais.
  Reconstituir pelos contratos V2, eventos, AFOBs, revisões de extremidade e
  confirmação das condições reais. Apenas MAIN, STEP_CLIMB ou STEP_DESCENT,
  sem anti-ice, com evidência vertical, sinal resolvido e sensibilidade local
  completa. Não transformar a elegibilidade observacional do F6 em autorização
  de PERF. O voo ativo não entra na amostra.
- `propose(phase,reviews)` recebe IDs e revisões de intervalos, confirmação de
  identidade física distinta, data real de voo em ms e regime de cruzeiro
  efetivamente observado no contexto da transição. Não inferir esses campos
  do plano. A fase vertical em si não é uma amostra de cruzeiro. Uma amostra
  por fase e voo físico; não confundir nova geração do mesmo OFP com outro voo.
  Matrícula, regime observado, fase, perfil, versão, base e níveis não se misturam.
- Proposta de consumo vertical = referência × mediana dos quocientes entre
  consumo observado e referência no treino. AFOBs e perfis originais permanecem
  intactos. Sem correção do tempo, distância ou consumo de cruzeiro. Sem aplicar
  a um nível ou domínio de peso/ISA não observado no treino.
- Política de triagem proposta, não precisão comprovada: ao menos 12 voos
  independentes por grupo, primeiros 2/3 cronológicos (arredondados para baixo)
  para ajuste, restante para teste. Fator limitado a [0,95; 1,05] por rejeição,
  não saturação. MAE em lb no teste deve melhorar mais que a margem de medição;
  nem viés absoluto nem pior erro podem aumentar. Sem duplicatas ou revisão
  pendente. A margem de combustível soma o limite dos dois AFOBs e 1,05 vezes
  a maior perturbação local observada; acrescenta-se o máximo resíduo corrigido
  absoluto de teste. Tempo usa máximo resíduo absoluto mais limite de medição.
  São margens empíricas, não intervalos de confiança nem erro conjunto de missão.
- Conferir fontes, revisões, domínio, métricas e versão da proposta. Somente
  `apply(version,true)` depois da revisão manual. Nova leitura e ajuste idêntico
  obrigatórios na aplicação e na avaliação. Alteração de evidência bloqueia o uso.
  `rollback()` remove a proposta e ambas as correções, voltando à referência.
  Versões ativas na sessão, sem persistir aprovação no navegador ou servidor.
  Recarregar ou mudar o contexto invalida a seleção. Dados V2 sobrevivem; para
  retomar é necessário revalidar e aprovar. Não há treinamento oculto nem
  alteração de fatores MNOP/RCP.

## Aceitação e evidência faltante

Critérios da candidata: equivalência nominal com F6 nos dois regimes, conservação
de combustível e distância, nenhum dado superior inventado, nenhuma extrapolação,
nenhuma indicação sem dados completos, histórico isolado, reprovação de proposta
fraca, confirmação manual vinculada à versão, reversão e regressão F1–F6.
Resultados e exceções em [PROJECT-STATUS.md](../../PROJECT-STATUS.md).

Antes de aprovar operação no simulador: revisar a prévia; trazer OFP STAR
representativo, meteorologia real por nível e observações independentes de
subida, retorno e cruzeiro com medições de consumo, tempo, distância e incertezas.
Validar também a comparação completa em voos não reutilizados para ajuste ou
seleção do modelo. Um voo não mede a alternativa que não executou. A repetição
do mesmo conjunto de teste para ajustar limites não constitui validação externa.
Sem amostras reais nesta entrega, nenhuma redução de consumo ou de erro demonstrada.
