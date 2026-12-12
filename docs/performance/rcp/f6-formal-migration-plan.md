# Etapa 07.8 — formalização isolada da migração F6

Base: 06c019347fc96095d692fc28ced690d649776465. RCP permanece bloqueado. Sem autorização para aplicar em produção.

## Procedimento

- Workflow F6 isolated regression: CLI 3.4.0 fixado, migration new em diretório temporário não vinculado. Sem token, senha, project ref ou URL de produção. Preservar conteúdo integral do candidato, inclusive transação e validações; não usar diff automático para reconstruir lógica de dados/RPC.
- Runner PostgreSQL 17: nove arquivos históricos, fingerprint baseline (13 categorias/178 entradas), fixtures legadas, migração formal. Exigir igualdade byte a byte com candidato e exatamente um arquivo formal posterior aos históricos.
- Primeiro job gera nome formal; incorporar nome e bytes em commit posterior após inspecionar resultado. Reexecutar CI com arquivo versionado. Não declarar 07.8 concluída antes da evidência.

## Estratégia de histórico e rollout — proposta, não execução

Equivalência de catálogo não implica equivalência de timestamps. Manter nove arquivos Git consolidados e dez entradas live intactos. Não executar db push, migration repair, db reset ou reaplicar SQL histórico em produção. Não usar db pull sobre produção para gerar segunda cadeia. Futura implantação: operação isolada, aprovada, backup e rollback testado, janela de manutenção, compatibilidade de clientes, rechecagem catálogo/histórico live, revisão e aplicação somente do novo SQL via mecanismo que registre versão efetiva. Registrar correspondência explícita entre arquivo Git e versão aplicada (serviço pode gerar timestamp próprio). Verificar pós-condições, histórico e acessos antes de publicar frontend. Qualquer alinhamento de timestamps para db push futuro será etapa separada, com plano e autorização específica.

## Limites

Stub PostgreSQL não equivale à stack Supabase (Auth/JWT/PostgREST/service_role). Revisar ACL da sequência pública legada e RPCs SECURITY DEFINER antes de aplicação live; não alterar ACLs ou credenciais agora. RPC usa contrato existente de credencial de dispositivo, não auth.uid() como identidade; manter revogação e lock por livro. Validação visual humana, Safari/iOS físico, integração live e qualificação RCP pendentes. Arquivo formal mantém aviso original de pesquisa: sua existência em migrations não autoriza aplicação. Nenhum deploy automático desta branch.
