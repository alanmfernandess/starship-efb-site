# RCP — fontes e condições

Beechcraft Model 2000, Section IV, Flight Planning Data, Recommended Cruise Power, 1600 RPM. 16 tabelas e duas cartas entregues pelo proprietário em 11/12/2026. Captura, painel, SHA-256 e identificadores de figura legíveis registrados em cada tabela. Duplicata de 22.24.26 idêntica por hash, excluída. Originais permanecem no chat; não republicados neste repositório público. Edição/revisão, paginação e erratas não visíveis: pendentes. IDs de figura não são números de página.

- Altitude-pressão ft; IOAT/OAT °C; peso lb; torque % por motor; FF lb/h; IAS/TAS kt; SL=0 ft. Jet A e motores novos médios; outros combustíveis ou motores podem aumentar FF.
- Engine anti-ice: torque aproximadamente -20%, TAS -35 kt, FF -10%. Acúmulo normal de gelo: TAS adicional -40 kt. Interpretação e aplicação a validar, sem alteração de modelo existente.
- FF por motor armazenado separadamente na segunda leitura em rcp-second-reading.json; 628 valores lidos e comparados ao FF total, sem divergência. O raw original permanece inalterado.
- ISA -30,-20,-10,0,+10,+20,+30,+37 °C; pesos 11000,12000,13000,14500 lb; altitude variável. Células vazias preservadas. Não extrapolar. Cartas condicionais, não limites certificados.

Exclusivo para simulação Black Square Starship.

Referência complementar: [AFM Model 2000](https://www.bobscherer.com/Files/Starship/Flight%20Deck%20Publications/Starship%20Airplane%20Flight%20Manual.pdf), p. 2-3 e 2-5, Novembro 1993 (texto indexado; screenshot indisponível). Não comprova revisão do POM original. Ver proposta de modelagem.
