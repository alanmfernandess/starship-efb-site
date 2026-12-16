# Roadmap de evolução científica, matemática e computacional — Starship EFB

**ROADMAP CIENTÍFICO FUTURO — NÃO AUTORIZADO PARA IMPLEMENTAÇÃO**

Registro documental: 16/12/2026 (BRT). Base da main consultada: `50fbae0f549c92614db192085ffbd29e56b199eb`. Runtime publicado de referência: `cf003cee29984b1771f28b7d6461b0f810172281`, conforme [registro de release F6](f6-final-release.md). Exclusivo à simulação Black Square Starship; não é ferramenta de planejamento de aeronave real.

## 1. Objetivo, fronteiras e governança

Investigar métodos que possam melhorar a capacidade preditiva, a qualidade das recomendações e a eficiência computacional, somente quando houver necessidade demonstrada e evidência suficiente. Não são requisitos de implementação atual, promessas de ganho, alteração de prioridade, nem autorização para desenvolver, coletar novos dados, migrar, publicar ou aplicar fatores. O proprietário deve autorizar cada pesquisa/implementação futura relevante e qualquer publicação, conforme [AGENTS.md](../../AGENTS.md). O estado efetivo e as pendências continuam em [PROJECT-STATUS.md](../../PROJECT-STATUS.md); a seção vigente de F6 publicado prevalece sobre checkpoints históricos.

- Preservar integralmente os modelos físicos, cartas, coeficientes, interpolações, correções, domínios e referências AFM/MMEL; consultar [AFM Performance Compliance](afm-compliance.md) e [cartas de fase](f6-phase-charts.md). Não extrapolar, preencher quarentena ou inferir disponibilidade. MNOP permanece intocado; preservar a implementação RCP, incluindo a lacuna aberta 10000–12000 ft, correções e fatores independentes, e RCP ON observacional para calibração. Não alterar os critérios F2 vigentes (menor trip fuel, tempo como desempate, sem recomendação nas condições de ambiguidade/invalidade previstas).
- Preservar EFOB original, AFOB manual e PFOB recalculado como entidades distintas; F6 usa os próprios modelos, não consumo do SimBrief. Entradas de OFP são planejamento, não telemetria. Não inventar fixes, fases, desvio, medições ou condições efetivamente voadas. Não substituir registros, previsões originais, amostras, fatores legados ou contratos publicados. Consultar [observações históricas](f6-historical-observations.md), [contrato de persistência](f6-waypoint-persistence.md) e registro de release para distinguir propostas históricas de estado efetivo.
- Arquitetura futura apenas conceitual: núcleo nominal existente e imutável → adaptadores puros de leitura/replay → camadas opcionais independentes de estimação/calibração e incerteza → otimização/recomendação explicável. Dependências unidirecionais, sem mutação do núcleo ou do histórico. Resultados derivados identificados por versão do modelo/método, origem, unidade, hipóteses, domínio, parâmetros, entradas e configuração; possibilidade de desativar a camada e recuperar o resultado original sem restaurar ou reescrever dados. Qualquer persistência futura depende de autorização e preservação de isolamento por livro, geração, matrícula e voo, revisão/idempotência e compatibilidade.
- Priorizar métodos determinísticos, interpretáveis, auditáveis e soluções simples de referência. Não usar otimização para relaxar restrições físicas, imputar dados ausentes ou mascarar indisponibilidade. Recomendações futuras devem explicitar alternativas, motivo, incerteza e viabilidade; seleção e aplicação permanecem sob decisão expressa do usuário.
- Nesta etapa: somente documentação. Nenhuma alteração de runtime, interface, banco, Edge Functions, modelo, fator, workflow ou publicação. Nenhuma reabertura de entrega concluída. Backup/restore real, OFP STAR recente em leitura, PWA física e precisão empírica continuam com o estado registrado na documentação vigente.

## 2. Convenções e critérios transversais

Usar $m=ZFW+FOB$ em lb (massa/peso numérico na convenção existente), $q$ em lb/h (fuel flow total), $t$ em h, $s$ em NM, $V_g$ em kt, $h$ em ft (altitude-pressão), $\Delta ISA$ em °C e $r$ como regime quando indicado; para equações diferenciais de dinâmica vertical usar unidades coerentes (por exemplo ft/h ou converter integralmente ao SI). A notação de resíduo $e$ evita confusão com regime. $\dot m=-q$ e $\dot s=V_g$; $q$ vem de referência do EFB no domínio válido. Distinguir massa/peso-força se usar dinâmica em SI. Tempo observado é passagem real confirmada, não timestamp de recebimento; tempo planejado não é medição.

Cada linha abaixo contém fundamento, aplicação, benefício hipotético, formulação, dependências, riscos, critérios e prioridade. As prioridades são relativas **somente dentro de pesquisa futura autorizada**: A = fundamento/primeira investigação; B = após fundamentos e evidência; C = condicional a benefício e dados adicionais. Nenhuma se sobrepõe à aceitação funcional atual. Não constituem calendário, backlog executável ou obrigação de implementar todas as técnicas.

Critérios numéricos propostos para futuros protocolos, não resultados medidos nem tolerâncias AFM: zero violações de domínio/restrições e zero alterações não autorizadas das saídas nominais/históricas em regressão; resultados finitos e balanço de combustível dentro da tolerância numérica predeclarada; comparação com baseline congelado nos mesmos casos. Definir antes do ensaio as tolerâncias $\epsilon$ por grandeza/unidade, margem prática de melhoria $\delta$, orçamento computacional $T_{max}$ no dispositivo-alvo, mínimo de voos físicos independentes $N_{min}$ por estrato e método de intervalo. Escolher valores com base em resolução das medições, incerteza, propósito e risco; sem evidência para fixá-los aqui. Números de confiança/checagem abaixo são propostas de desenho experimental, não ganhos esperados ou novos critérios operacionais. Não substituir os limites de calibração legados de AGENTS.md §7.

Separar três níveis: (i) verificação matemática/numérica com casos sintéticos e referência independente; (ii) validação estatística fora da amostra com voos simulados efetivamente registrados e condições qualificadas; (iii) aceitação operacional simulada pelo proprietário. Não inferir precisão física de testes sintéticos. Usar partições por voo físico e tempo; não duplicar intervalos sobrepostos ou legado, nem confundir IDs OFP com independência física. Sem dados suficientes, resultado observacional ou indisponível.

## 3. Linhas de pesquisa

### 3.1 Complexidade computacional e P versus NP — prioridade A

- **Fundamento:** P contém problemas de decisão resolvíveis deterministicamente em tempo polinomial no comprimento da entrada; NP contém decisões com certificados verificáveis em tempo polinomial. NP-completo requer pertinência a NP e redução polinomial de problema NP-difícil. P versus NP permanece em aberto; otimização contínua, heurística, custo exponencial de enumeração ou grande instância não demonstram NP-completude.
- **Aplicação:** caracterizar custo de integração de missão, alternativas de níveis e seleção de trajetórias discretizadas; reconhecer subproblemas tratáveis e evitar busca combinatória desnecessária.
- **Benefício potencial:** delimitar gargalos, comparar algoritmos e evitar custo sem retorno; nenhum ganho de latência assumido.
- **Formulação:** $T(n)$ e $S(n)$ para tempo/memória em função do tamanho codificado; exemplo de busca ingênua com $n$ estágios e até $k$ escolhas: $O(k^n)$ folhas; problema de decisão ilustrativo: existe trajetória factível com $J\le B$? Caracterizar representação finita, precisão, restrições e verificador antes de qualquer redução. Uma malha numérica pode ter custo pseudopolinomial no valor de um parâmetro, não no seu comprimento em bits.
- **Dependências:** tamanho e distribuição representativos de OFPs, perfil de execução, contagem de estados/transições e precisão; baseline determinístico.
- **Riscos/limitações:** confundir NP-difícil com NP-completo, prova inexistente, malha explosiva, estimativas assintóticas que não refletem navegador.
- **Validação:** registrar $n,k$, tempo mediano/p95, memória e contagem de avaliações para pelo menos três tamanhos de instância, repetir sob ambiente controlado; verificar saída equivalente nos casos de referência e p95 $\le T_{max}$, sem alegar classe de complexidade a partir de benchmark. Só declarar NP-completude mediante demonstração formal.

### 3.2 Programação dinâmica e princípio de optimalidade de Bellman — prioridade A

- **Fundamento:** subtrajetórias ótimas de um problema com estado suficiente, custos aditivos e restrições corretamente representadas satisfazem recorrência de Bellman.
- **Aplicação:** comparação de políticas de altitude/regime ou transições por trechos somente em cenários futuros autorizados; reaproveitar avaliações válidas e o mesmo OFP.
- **Benefício potencial:** reduzir avaliações repetidas, recuperar política e justificar escolhas.
- **Formulação:** $V_N(x)=g(x)$; $V_i(x)=\min_{u\in U_i(x)}\{c_i(x,u)+V_{i+1}(f_i(x,u))\}$. Estado candidato $x=(i,h,m,r,\ldots)$ inclui demais variáveis de memória necessárias (tempo, reservas, configuração, restrições de transição). Estados inviáveis têm custo infinito. Grafo acíclico explícito: $O(|V|+|E|)$ para custos já calculados, além de memória e custo dos avaliadores. Sem estado suficiente, a recorrência não garante ótimo global.
- **Dependências:** avaliadores de fase e cruzeiro existentes, transições de subida/descida válidas, malha de massa/altitude, custos e restrições verificáveis.
- **Riscos/limitações:** quantização de combustível, omissão de memória, curse of dimensionality, dupla contagem de fase, recomendação falsa devido a domínio ausente.
- **Validação:** em problemas pequenos, comparar com enumeração exaustiva de todas as soluções factíveis; diferença de custo $\le\epsilon_J$ e 0 trajetórias inviáveis aceitas. Refinar malha e medir erro versus referência de maior resolução e p95; aceitar discretização somente com erro $\le\epsilon_J$ e restrições satisfeitas após reavaliação contínua.

### 3.3 Otimização de trajetórias e Step Climb Advisor — prioridade B

- **Fundamento:** otimização discreta ou híbrida ao longo de missão, com massa variável, custos de transição e restrições de estado e controle. Comparação deve incluir custo de alcançar nível, não apenas vantagem instantânea de cruzeiro.
- **Aplicação:** eventual advisor separado, sem selecionar nível, alterar OFP ou reintroduzir SCA no escopo F6 atual; cenário de níveis admissíveis em waypoints existentes, partida e chegada comuns, mesmo regime/condições na comparação pertinente.
- **Benefício potencial:** identificar oportunidades factíveis de economia de combustível ou tempo; indicar distância remanescente necessária para compensar transição.
- **Formulação:** $J_B=\int_0^{t_f}q(m,h,r,\Delta ISA,\ldots)dt$, $t_f=\int ds/V_g$ nos trechos com $V_g>0$; contabilizar subidas/descidas e distâncias/tempos associados uma única vez. $\Delta B=B_{baseline}-B_{candidate}$; exigir $FOB_{arrival}\ge FOB_{min}$ explícito, massas e capacidade válidas, níveis/transições factíveis dentro da referência e das restrições do cenário. Sem mínimo, condição ou modelo necessário: não recomendar.
- **Dependências:** cartas e custos de fase validados (step climb não equivale ao chart de subida inicial), vento, temperatura, restrições de níveis/rota e distância do OFP, capacidade/reservas e perfil observado/planejado claramente distintos.
- **Riscos/limitações:** economia aparente por ignorar custo de transição, ATC/meteorologia desconhecidos, incerteza de aproximação, lacunas AFM/RCP. Não inferir autorização de nível ou perfil efetivo.
- **Validação:** 0 violações, conservação massa/tempo/distância dentro de $\epsilon$, baseline sem step climb reproduzido dentro de tolerância; comparar com enumeração em cenários reduzidos e missões pareadas. Reportar $\Delta B$ (lb), $\Delta t$ (min) e intervalos; recomendação de ganho só se limite inferior do benefício exceder margem prática predeclarada e restrições continuarem satisfeitas sob cenários admissíveis. Sem evidência: resultado experimental.

### 3.4 Identificação paramétrica e calibração histórica dos modelos preditivos — prioridade A

- **Fundamento:** problema inverso; estimar parâmetros identificáveis a partir de observações, separando erro de medição, modelo e condições não observadas.
- **Aplicação:** camada de pesquisa independente do fator legado e do modelo nominal, por matrícula, fase, regime realmente voado, anti-ice e versão; começar pela referência nominal estabilizada OFF, sem misturar MNOP/RCP. Reutilizar replay histórico publicado e controles de evidência.
- **Benefício potencial:** identificar viés sistemático e reduzir erro de previsões futuras sem adulterar referência.
- **Formulação:** $B_i=AFOB_{start,i}-AFOB_{end,i}$; $e_i=B_i-\hat B_i(\theta)$, $\hat B_i=\int_0^{t_i}q_0(m(t),z_i)g_\theta(z_i)dt$, $\dot m=-q_0g_\theta$. $g_{\theta_0}=1$ é identidade; candidato positivo, limitado e versionado. Razão observado/referência descritiva não equivale a multiplicador de fluxo em ODE de massa variável. Jacobiano $G_{ij}=\partial\hat B_i/\partial\theta_j$; posto e singular values indicam identificabilidade local.
- **Dependências:** AFOB/tempo/ZFW/PA/ISA e configuração confirmados, revisões de endpoint, limites de erro, identidade física de voo, revisão de sobreposição legado, replay nominal compatível e amostra representativa. Não ajustar EFOB ou PFOB como verdade.
- **Riscos/limitações:** confundimento, viés de seleção, mudança de simulador, parâmetros colineares, erro em regressores, poucos voos. RCP ON permanece observacional, proxies experimentais segregados. Nenhum fator é aplicado automaticamente.
- **Validação:** exigir $N_{min}$ voos independentes por grupo, posto numérico compatível com parâmetros livres e condicionamento dentro de limite predeclarado; comparar MAE/RMSE/viés em lb e, quando denominador suportado, erro relativo, em holdout por voo/tempo. Intervalo de melhoria pareada deve superar $\delta$ e não degradar estratos críticos além da margem definida; caso contrário manter baseline. Verificar identidade $g=1$, positividade, 0 alteração de fatores e registros.

### 3.5 Mínimos quadrados ponderados e regularização — prioridade A

- **Fundamento:** WLS/GLS ponderam resíduo pela covariância de erro; regularização controla variância e instabilidade, com troca entre viés e variância.
- **Aplicação:** método inicial para calibração simples da linha 3.4; preferir poucos parâmetros explicáveis. Reutilizar replay e análise de sensibilidade.
- **Benefício potencial:** tratamento coerente de precisão heterogênea e correlações; estabilidade quando dados permitem.
- **Formulação:** $\hat\theta=\arg\min_{\theta\in\Theta}(y-f(\theta))^T\Sigma^{-1}(y-f(\theta))+\lambda\|L(\theta-\theta_0)\|_2^2$. WLS diagonal somente se erros efetivamente não correlacionados ($w_i=1/\sigma_i^2$); caso contrário GLS ou agregação por voo apropriada. Para linearização e covariância positiva definida, resolver sistema branqueado por QR/SVD, sem inverter explicitamente matriz mal condicionada. Escalonar parâmetros para penalidade dimensionalmente consistente. $\lambda\ge0$ selecionado apenas no treino/validação interna por voo.
- **Dependências:** variâncias/covariâncias justificadas, erros de AFOB compartilhados e influência do AFOB inicial na referência, escalas de parâmetros, grupos independentes. Limites absolutos de erro não são desvios-padrão; não inventar pesos.
- **Riscos/limitações:** falsa precisão, covariância singular, viés por regularização, vazamento de dados, extrapolação do ajuste. Usar não ponderado/observacional quando pesos não sustentados, não converter desconhecido em zero.
- **Validação:** recuperar soluções sintéticas conhecidas dentro de $\epsilon_\theta$, testar covariância compartilhada, posto e condicionamento; medir erro de holdout e estabilidade dos parâmetros em reamostragem por voo, comparar WLS/GLS e regularizado com baseline simples. Só manter complexidade se melhoria fora da amostra superar $\delta$ e parâmetros respeitarem limites; nenhum fator novo sem aprovação.

### 3.6 Otimização multiobjetivo e fronteira de Pareto MNOP/RCP — prioridade B

- **Fundamento:** dominância de Pareto para objetivos conflitantes; solução não dominada não é necessariamente a preferida pelo usuário.
- **Aplicação:** eventual análise separada dos dois regimes no mesmo OFP, inicialmente apenas combustível/tempo e alternativas viáveis. Preservar recomendação F2 atual e decisão do usuário; não misturar fases/combustível SimBrief na referência F6.
- **Benefício potencial:** tornar explícito trade-off consumo versus duração e robustez a incertezas.
- **Formulação:** minimizar $\mathbf J(x)=(B_{trip}(x),t_{trip}(x))$ em $X_{feasible}$. $a\prec b$ se $J_j(a)\le J_j(b)$ para todo $j$ e pelo menos uma desigualdade estrita. Método $\epsilon$-constraint: minimizar $B_{trip}$ sujeito a $t_{trip}\le t_{lim}$; pesos somente com normalização de unidades e preferência explícita. Custos/fatores nominais e corrigidos permanecem identificados; aplicar guarda de troca de vencedor existente.
- **Dependências:** ambos os projetores aprovados, combustível inicial e OFP comuns, mesmas restrições e hipóteses, resolução de comparação e incerteza conhecida.
- **Riscos/limitações:** falsa dominância por arredondamento ou incerteza, pesos arbitrários, regimes com disponibilidade diferente, fronteiras não convexas que soma ponderada não cobre.
- **Validação:** em conjuntos pequenos, conferir 100% das relações de dominância contra enumeração; 0 inviáveis no Pareto; casos empate, um/ambos indisponíveis, inversão por fator e trade-off. Reportar $\Delta B$ e $\Delta t$ em unidades físicas e intervalos; sem vantagem robusta, manter ausência de recomendação conforme regra vigente.

### 3.7 Filtros de Kalman e estimação de estados — prioridade C

- **Fundamento:** estimação recursiva de estado latente com modelo de processo e observações; Kalman linear ótimo em MSE sob hipóteses lineares e ruídos de covariância conhecida, com distribuição gaussiana para interpretação probabilística completa. EKF apenas se não linearidade justificar.
- **Aplicação:** eventual estimação auxiliar de FOB/viés durante voo simulado, com medições manuais esparsas; nunca sobrescrever AFOB/EFOB/PFOB originais, inferir telemetria ou apresentar estado estimado como medição. Comparar primeiro com propagação determinística desde último AFOB.
- **Benefício potencial:** reconciliar previsão e medições ruidosas e quantificar incerteza de estado.
- **Formulação:** $x_k^-=F_kx_{k-1}^++B_ku_k$, $P_k^-=F_kP_{k-1}^+F_k^T+Q_k$; inovação $\nu_k=z_k-H_kx_k^-$, $S_k=H_kP_k^-H_k^T+R_k$; $K_k=P_k^-H_k^TS_k^{-1}$, $x_k^+=x_k^-+K_k\nu_k$; Joseph $P_k^+=(I-KH)P_k^-(I-KH)^T+KRK^T$. Em lacunas só predição, sem observação inventada; em EKF usar Jacobianos das funções. Estado e covariâncias com unidades coerentes.
- **Dependências:** timestamps de passagem confirmados, dinâmica nominal, observabilidade do estado, caracterização de $Q,R$, correlações e limites de erro; sem modelo de ruído não assumir gaussiano.
- **Riscos/limitações:** filtro divergente, ajuste de ruído arbitrário, falsa confiança em dados esparsos, erro sistemático não observável; não estimar estados sem evidência suficiente.
- **Validação:** covariância simétrica sem autovalores negativos além da tolerância numérica; verificar solução de casos lineares sintéticos, lacunas e recuperação, inovação normalizada $\nu^TS^{-1}\nu$ e cobertura/consistência com quantis qui-quadrado somente sob hipóteses justificadas. Comparar RMSE de estado em verdade sintética e previsão de AFOB futuro no holdout contra último AFOB + propagação; só adotar com benefício material e cobertura compatível.

### 3.8 Monte Carlo e propagação de incertezas — prioridade B

- **Fundamento:** propagação de distribuição conjunta de entradas por modelo não linear; simulação é complementar a limites determinísticos e sensibilidade, não substitui dados.
- **Aplicação:** estimar distribuição de consumo, tempo e FOB de chegada para cenários admissíveis, de forma separada do plano nominal; risco simulado de violar reserva explícita, sem liberação operacional.
- **Benefício potencial:** revelar fragilidade de recomendações e interação entre erros de entrada.
- **Formulação:** $Y^{(j)}=f(X^{(j)})$, $\hat p=N^{-1}\sum_j\mathbf1[Y^{(j)}<FOB_{min}]$; média, quantis e intervalo binomial para risco sob amostragem IID. Aproximação $\mathrm{Var}(\hat p)=p(1-p)/N$; usar intervalo Wilson/exato, inclusive zero eventos. Para dependência/reamostragem, ajustar método e tamanho efetivo. Propagação linear $\Sigma_Y\approx J\Sigma_XJ^T$ como referência simples.
- **Dependências:** distribuições/correlações ou limites justificados, incerteza de modelo distinta da instrumental, domínio e perfis suportados. Semente e método versionados para reprodução, comum entre regimes quando adequado.
- **Riscos/limitações:** probabilidades inventadas, caudas mal amostradas, censura de fora-do-domínio, pseudo-precisão, independência falsa de endpoints. Reportar taxa de amostras inválidas separadamente; se houver suporte de entrada sem saída válida, não divulgar risco incondicional como completo. Com apenas limites, usar cenários determinísticos e não atribuir distribuição.
- **Validação:** comparar caso linear gaussiano sintético a solução analítica dentro do erro amostral; aumentar $N$ até semiamplitude do intervalo de confiança de 95% de risco $\le\epsilon_p$ e estabilidade dos quantis dentro de $\epsilon_Y$ ou declarar orçamento insuficiente; medir cobertura fora da amostra com intervalos por voo e reportar invalidade. Semente fixa reproduz resultados; repetir com sementes independentes para checar estabilidade.

### 3.9 Teoria do controle ótimo — prioridade C

- **Fundamento:** minimizar funcional sujeito à dinâmica, condições de contorno e restrições; princípio de Pontryagin fornece condições necessárias (não garantia geral de ótimo global), programação dinâmica/HJB quando aplicável.
- **Aplicação:** pesquisa de perfis de altitude/velocidade/potência apenas se houver modelos de dinâmica/controle adequados e ganho demonstrável sobre perfis discretos. Não comandar aeronave, piloto automático ou alterar perfil AFM.
- **Benefício potencial:** identificar limites teóricos e explicar compromissos entre consumo/tempo.
- **Formulação:** $\min_u \Phi(x(t_f))+\int_0^{t_f}L(x,u,t)dt$, $\dot x=f(x,u,t)$, $x(0)=x_0$, $x(t_f)\in X_f$, $g(x,u)\le0$. Hamiltoniano $\mathcal H=L+\lambda^Tf$; em arcos regulares sem restrições de estado ativas, $\dot\lambda=-\partial_x\mathcal H$ e $u^*\in\arg\min_{u\in U}\mathcal H$, com condições de transversalidade apropriadas. Estados candidatos incluem massa, distância, altitude e velocidade; dinâmica e unidades devem ser fisicamente suportadas. Colocação direta é alternativa numérica apenas após demonstrar necessidade.
- **Dependências:** modelo de potência/arrasto/desempenho fora do cruzeiro validado, restrições de controle e trajetória, transições e fontes de fase adequadas. Tabelas de regime fixo não autorizam controle contínuo arbitrário.
- **Riscos/limitações:** solução numericamente ótima mas fisicamente inválida, mínimos locais, extrapolação, falsa precisão e complexidade excessiva.
- **Validação:** em problema analítico/sintético, erro de custo e estado dentro de tolerância; medir resíduos dinâmicos/KKT e convergência com refinamento de malha, 0 violações após replay de alta resolução; confrontar método discreto simples e benefício robusto em simulação antes de qualquer adoção. Sem dinâmica validada, não iniciar.

### 3.10 Sensibilidade, validação estatística e fora da amostra — prioridade A

- **Fundamento:** sensibilidade local/global e inferência com dependência por voo; avaliação fora da amostra distingue ajuste de generalização.
- **Aplicação:** protocolo comum às demais linhas, incluindo comparação MNOP/RCP e erro de previsão por fase; reutilizar sensibilidade/replay/estatística histórica sem mudar fatores. Relatar separadamente incerteza numérica, instrumental, amostral e de modelo.
- **Benefício potencial:** identificar entradas dominantes, detectar viés e impedir adoção de refinamentos sem evidência.
- **Formulação:** $J_{ij}=\partial y_i/\partial x_j\approx[f_i(x+\Delta_j e_j)-f_i(x-\Delta_j e_j)]/(2\Delta_j)$ quando ambos pontos válidos; $\Sigma_y\approx J\Sigma_xJ^T$. Para soma de burns, coeficiente de endpoint $c_j$ dá limite absoluto $U_B=\sum_j|c_j|u_j$; endpoints internos cancelam no observado, não necessariamente no residual dependente da massa inicial. $MAE=n^{-1}\sum|e_i|$, $RMSE=\sqrt{n^{-1}\sum e_i^2}$, viés $=n^{-1}\sum e_i$. Para comparação, por voo $d_i=loss_{base,i}-loss_{cand,i}$; intervalo de 95% por reamostragem de clusters independentes ou método justificado. Reportar também cobertura/erro por estrato e ponderação escolhida.
- **Dependências:** bounds e covariâncias sustentados, critérios de seleção, versão e proveniência, verificação de identidade física e sobreposição, voos simulados representativos. Treino/validação interna/teste temporal separado por voo; pré-processamento e hiperparâmetros ajustados sem acesso ao teste.
- **Riscos/limitações:** vazamento temporal, pseudorreplicação, seleção de resultados, múltiplas comparações, amostra pequena, não linearidade e mudanças de versão. Perturbação um-a-um não é limite conjunto nem intervalo de confiança. Não excluir outliers automaticamente; registrar motivos e análise de sensibilidade.
- **Validação:** 0 interseções de voos físicos entre partições e 0 intervalos duplicados; diferença finita consistente com derivada conhecida quando disponível, convergência por redução do passo e tratamento explícito de fronteira. Reportar $N$ independente, métricas em unidades físicas e intervalos de confiança por estrato; exigir limite inferior da melhoria pareada $>\delta$ e não inferioridade nos estratos críticos com margens predeclaradas. Se intervalos inconclusivos ou $N<N_{min}$, manter observacional/baseline; não reajustar ao holdout.

## 4. Sequência indicativa e gates de pesquisa futura

| Ordem condicional | Linha | Gate antes de avançar |
| --- | --- | --- |
| A | 3.10, 3.1 | Protocolo de evidência/holdout e necessidade computacional mensurável. |
| A | 3.4, 3.5 | Replay qualificado, identidade/sobreposição revisadas, dados suficientes e modelo simples identificável; WLS só se pesos sustentados. |
| A | 3.2 | Problema discreto definido, referências e transições válidas; enumeração de controle. |
| B | 3.6, 3.3 | Regimes e cenários comparáveis; custos de fase validados para qualquer SCA; restrições e preferência explícitas. |
| B | 3.8 | Caracterização de incerteza defensável; comparar primeiro sensibilidade e cenários determinísticos. |
| C | 3.7, 3.9 | Observabilidade/ruído ou dinâmica de controle suficientes e benefício material sobre solução simples. |

A ordem não compromete implementação existente nem obriga execução sequencial de todas as linhas. Uma pesquisa autorizada pode parar após demonstrar que método simples basta ou dados não sustentam avanço. Não repetir validação já pertinente e comprovada; validar somente interfaces/hipóteses novas e regressão afetada. Antes de futura implementação: autorização, escopo e baseline, critérios de aceitação, dependências, dados e plano de reversão; após validação: relatório de evidências, limitações e decisão do proprietário. Rejeitar ou arquivar métodos sem benefício demonstrável. Aplicar lema de AGENTS.md: simplificar, implementar, validar, entregar, encerrar.

## 5. Referências de fundamentação para pesquisa (não fontes de performance)

Bibliografia conceitual, não alegação de leitura/auditoria de edições nesta etapa: R. Bellman, *Dynamic Programming* (1957); M. R. Garey e D. S. Johnson, *Computers and Intractability* (1979); A. E. Bryson e Y.-C. Ho, *Applied Optimal Control* (1969); R. E. Kalman, *A New Approach to Linear Filtering and Prediction Problems* (1960); J. Nocedal e S. J. Wright, *Numerical Optimization*, 2ª ed. (2006); K. Miettinen, *Nonlinear Multiobjective Optimization* (1999); A. Saltelli et al., *Global Sensitivity Analysis: The Primer* (2008); B. Efron e R. J. Tibshirani, *An Introduction to the Bootstrap* (1993). Nenhuma substitui AFM ou evidência do simulador.

**Estado:** somente registro de linhas futuras. Nenhum método novo implementado ou validado experimentalmente; nenhum ganho quantitativo alegado.
