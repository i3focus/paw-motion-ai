# PETLIFE — Roadmap de Features

Status: ⬜ próxima implementação · 🔶 em andamento · ✅ implementada · 🧊 backlog futuro

| Feature | Descrição | Status |
|---|---|---|
| Upload 50MB + compressão client-side | nginx/Spring a 50MB, compressão canvas antes do upload, erro 413 amigável com retentativa | ✅ |
| Watermark PawMark nas fotos | Patinha da marca sobreposta na exibição (não destrutiva) | ✅ |
| Estilo de fotos no feed | Bordas arredondadas + filtro de marca nos cards | ✅ |
| Edição/exclusão de post | Apenas o dono do post; backend DELETE existe, falta PUT + UI | 🔶 |
| Reply em comentários | Threading com parent_comment_id (migration V32) + UI aninhada | 🔶 |
| Edição de pet | Endpoint PUT + UI no perfil do pet (atualmente impossível) | 🔶 |
| Cadastro de vacinação | Depurar e corrigir falha no registro de eventos de saúde | 🔶 |
| Foto de perfil (owner + pet) | Upload com crop circular e borda estilo marca | ⬜ |
| Responsividade iPhone 13 | Revisão de layout em viewport 390px (relato de quebra) | ⬜ |
| OpenAI key para features de IA | Documentar/configurar OPENAI_API_KEY no compose/prod | ⬜ |
| Fallback de IA ao atingir limite | Degradação graciosa quando quota do provider estoura | ⬜ |
| Multi-conta por perfil owner | Um owner gerencia uma ou mais contas; cada conta mantém múltiplos pets | ⬜ |
| AWS S3 para mídia | Storage de imagens/vídeos com fluxo completo de autorização de upload (presigned URLs). **Não é para agora** — backlog futuro | 🧊 backlog |
| Mapa real no mobile | react-native-maps com pins reais (webapp já migrado para Leaflet) | ⬜ |
| Watermark server-side | Marca aplicada no processamento da imagem (quando S3 chegar) | ⬜ |
| Push notification para replies | Aviso ao autor do comentário respondido | ⬜ |
