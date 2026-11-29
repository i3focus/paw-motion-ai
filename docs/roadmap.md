# PETLIFE — Roadmap de Features

Status: ⬜ próxima implementação · 🔶 em andamento · ✅ implementada · 🧊 backlog futuro

| Feature | Descrição | Status |
|---|---|---|
| Upload 50MB + compressão client-side | nginx/Spring a 50MB, compressão canvas antes do upload, erro 413 amigável com retentativa | ✅ |
| Watermark PawMark nas fotos | Patinha da marca sobreposta na exibição (não destrutiva) | ✅ |
| Estilo de fotos no feed | Bordas arredondadas + filtro de marca nos cards | ✅ |
| Edição/exclusão de post | Apenas o dono do post; PUT owner-only no backend + editar/excluir no feed web e mobile | ✅ |
| Reply em comentários | Threading com parent_comment_id (migration V32) + UI aninhada no feed web e mobile | ✅ |
| Edição de pet | Endpoint PATCH owner-only + foto/bio do pet + UI de edição no perfil web e mobile | ✅ |
| Fileira circular de pets na home | Círculos estilo Instagram com fotos dos pets visíveis (próprios/seguidos/vizinhança) entre o topo e o feed, web e mobile | ✅ |
| Scroll em modais com conteúdo longo | BottomSheet com altura máxima e conteúdo scrollável, botão fechar sempre visível (fix da modal de parceiro no mapa) | ✅ |
| Cadastro de vacinação | Registro de eventos de saúde (vacinas, vermífugo, vet, medicação) + peso, com UI de criar/editar/excluir no web e mobile | ✅ |
| Foto de perfil (owner + pet) | Upload com crop circular (canvas no web, crop nativo no mobile) para owner e pet | ✅ |
| Responsividade iPhone 13 | Revisão de layout em viewport 390px (relato de quebra) | ⬜ |
| OpenAI key para features de IA | Provider OpenAI (gpt-4o-mini) configurável via OPENAI_API_KEY no compose/prod, documentado no deploy | ✅ |
| Fallback de IA ao atingir limite | Qualquer falha do OpenAI (quota, rede, parse) degrada automaticamente para o assistente local determinístico | ✅ |
| Mapa real no mobile | react-native-maps com pins reais (webapp já migrado para Leaflet) | ⬜ |
| Push notification para replies | Aviso ao autor do comentário respondido | ⬜ |
| Multi-conta por perfil owner | Um owner gerencia uma ou mais contas; cada conta mantém múltiplos pets. **Não é para agora** — backlog futuro | 🧊 backlog |
| Watermark server-side | Marca aplicada no processamento da imagem (quando S3 chegar). **Não é para agora** — backlog futuro | 🧊 backlog |
| AWS S3 para mídia | Storage de imagens/vídeos com fluxo completo de autorização de upload (presigned URLs). **Não é para agora** — backlog futuro | 🧊 backlog |