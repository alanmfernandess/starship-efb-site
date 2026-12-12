# F6 PERF — mockup visual e fluxo proposto (aprovação interpretada)

Base 3fd2812168c1c0646dd422c9bf93af3e5164fa5f, PR #6 Draft. Complementa f6-regime-contract.md. Referência de apresentação: mockup interativo no chat Starship EFB, 12/12/2026. Somente simulação Black Square Starship. Dados demonstrativos sintéticos, nenhum acesso ou escrita no EFB/banco. Não é aprovação de runtime RCP, migração ou publicação.

## Identidade e navegação

Manter PERF FACTOR, matrícula ativa e FLIGHT POINTS / 1=START / 2=END / 3=REVIEW / 4=HISTORY. Reutilizar perf-header, perf-actions, perf-fields, perf-result, perf-flight, perf-sample, diálogos e teclado próprios. Station Bitmap e tokens existentes (--tube #080e09, --beam #adffb2, --text #83d58a, --rule #396b40); nenhuma cor adicional. Mockup no chat usa monoespaçada substituta; não altera fonte do runtime. Layout responsivo conforme app.css (campos em duas colunas, uma em mobile). Sem alterações nos menus F1–F6, relógio UTC, fluxos de pontos, unidades ou sequência de voo. Mockup demonstra navegação interna e números fixos; não pretende reproduzir todo o EFB, teclado, cálculos ou backend.

## 1=START / 2=END / 3=REVIEW

- Após TOC confirmado e antes de TOD, preservar campos START UTC, START FOB, FL, ISA, PROP RPM, TORQUE, FF L/R opcionais, ANTI-ICE. Inserir ACTUAL CRUISE MODE: MNOP / RCP, sem pré-seleção inferida do F2. Exibir F2 PLANNED MODE separado, somente leitura. RCP desabilitado com texto RCP NOT QUALIFIED.
- END mantém END UTC/FOB e CONDITIONS UNCHANGED · NO/YES; explicitar que confirmação inclui regime, configuração de potência/RPM e condições durante todo o intervalo. Se houver troca de regime ou instabilidade, não salvar amostra de calibração; iniciar outro intervalo estabilizado. Permitir cancelar/recomeçar o draft, sem reclassificar amostra salva ou confirmar TOD.
- REVIEW: exibir ACTUAL MODE e origem MANUAL CONFIRMATION; referência e snapshot de fator por regime. SAVE SAMPLE desabilitado sem modo válido e confirmação, enquanto RCP bloqueado ou quando fase/validação vigente falhar. Manter tolerância MNOP ±2%, limite ±5%; não aplicar critérios ao RCP antes da qualificação. Exemplo sintético fixo: N-DEMO, KAAA–KBBB, F2 MNOP, 10:30–11:00Z, FOB 2000→1610 lb, FL260/ISA -12, 1600 RPM, torque 80%; referência 385 lb, fator +1.2%, previsão 389.62 lb, desvio +1.30%, residual +0.10%. Valores ilustrativos, não resultados do motor. O mockup permite salvar apenas estado temporário em memória; não persiste nada.

## FLIGHT POINTS

Manter pontos únicos OFF/TOC/TOD/ON, confirmação/correção e vínculo matrícula+flight ID. No mockup há TOC confirmado e TOD ainda aberto. Em voo com vários intervalos, CRUISE · MEASURED é total medido; referência F2/plano separada (PLANNED REFERENCE · MNOP/RCP). Não chamar o total de MNOP se houve regimes mistos ou desconhecidos. Exibir regime por amostra; não multiplicar voo nem criar novo ponto para mudar regime.

## 4=HISTORY

- Filtro HISTORY MODE MNOP/RCP independente da seleção F2 e draft. MNOP mostra ACTIVE factor, QUALIFIED FLIGHTS, SUGGESTED ou NO FACTOR SUGGESTED; RCP mostra LOCKED, factor —, no samples, sem ações de fator. Inspeção de RCP não equivale a liberação. Amostras antigas com basis/profile exatos: LEGACY MNOP (não declarar confirmação retrospectiva); novas MNOP: CONFIRMED MNOP. Regimes desconhecidos/inconsistentes: visíveis em auditoria separada, excluídos da calibração. Não inventar histórico RCP.
- Preservar agrupamento por voo e FLIGHT POINTS, detalhes expansíveis com regime, basis, perfil, fator capturado e valores medidos; evitar duplicar pontos ao trocar filtro. Filtro apenas de visualização, nunca muda OFP/active factor/draft. Exemplo MNOP +1.2% e 8 voos qualificados (contagem ilustrativa, lista parcial); nenhuma sugestão neste exemplo. RCP indisponível.
- RESTORE MNOP 0.0% mantém revisões conforme comportamento atual. MASTER RESET deve mostrar matrícula E regime, com CANCEL como foco inicial e CONFIRM MASTER RESET; remove apenas revisões do fator daquele escopo, preserva pontos e amostras, outros regimes e matrículas. RCP sem ações enquanto bloqueado. Simulação de reset no mockup só altera valores demonstrativos em memória. F5 FULL F5/F6 DATA RESET preserva semântica abrangente de todos os regimes; não incluído no mockup.

## Gates

Alan respondeu «Prossiga.» após a proposta visual e a solicitação de aprovação; interpretado como autorização para implementação isolada da interface e fluxo. Não constitui aprovação de migração, RCP ou publicação. Após aprovação: implementação isolada de contrato/persistência e clientes compatíveis; verificar legado, idempotência, revisões e concorrência, sincronização, teclado/PWA, browser, resets sintéticos e regressão. Não alterar modelo MNOP, não habilitar RCP, não aplicar migração em produção e não publicar sem autorização. As lacunas de qualificação RCP continuam abertas.
