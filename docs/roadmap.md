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
| Responsividade iPhone 13 | Auditoria 390px: modais com altura máxima + scroll, quebra de texto longo (break-words) em captions/comentários/bios, sem widths fixos além do shell 430px | ✅ |
| OpenAI key para features de IA | Provider OpenAI (gpt-4o-mini) configurável via OPENAI_API_KEY no compose/prod, documentado no deploy | ✅ |
| Fallback de IA ao atingir limite | Qualquer falha do OpenAI (quota, rede, parse) degrada automaticamente para o assistente local determinístico | ✅ |
| Mapa real no mobile | react-native-maps com pins reais de places/lost pets por coordenada, pan recarrega a área visível, localização do usuário | ✅ |
| Push notification para replies | Autor do comentário pai recebe 'New reply' sem duplicar o autor do post (in-app + push Expo) | ✅ |
| Cache Redis nos GETs | Read-through cache por id de recurso (ownerId:petId composto quando owner-scoped), eviction em POST/PUT/PATCH/DELETE, degradação graciosa sem Redis (ADR-0026) | ✅ |
| Premium CTA desabilitado | Botão Go Premium inativo na landing com aviso de plano futuro (pagamentos ainda não abertos) | ✅ |
| Multi-conta por perfil owner | Um owner gerencia uma ou mais contas; cada conta mantém múltiplos pets. **Não é para agora** — backlog futuro | 🧊 backlog |
| Tema dark/light | Paleta dark neutra nos tokens compartilhados; toggle no perfil (web) e na aba de perfil (mobile); persistência local + default do SO | ✅ implementada |
| i18n pt-BR/EN | Internacionalização com inglês default e português BR; package compartilhado web+mobile, backend (notificações/e-mails) em fase 2. **Não é para agora** — backlog futuro | 🧊 backlog |
| Reset de senha | Token opaco (SHA-256 at rest, single-use, 30min), anti-enumeration, revogação de sessões via tokenVersion, e-mails transacionais de reset/confirmação, telas web e mobile (ADR-0027) | ✅ implementada |
| OTP para verificação/login | Código de uso único por e-mail/SMS para verificação de conta e login sem senha. **Não é para agora** — backlog futuro | 🧊 backlog |
| Watermark server-side | Marca aplicada no processamento da imagem (quando S3 chegar). **Não é para agora** — backlog futuro | 🧊 backlog |
| AWS S3 para mídia | Storage de imagens/vídeos com fluxo completo de autorização de upload (presigned URLs). **Não é para agora** — backlog futuro | 🧊 backlog |