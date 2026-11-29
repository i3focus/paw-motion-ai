# ADR-0027: Password reset com token opaco, tokenVersion e e-mails transacionais

- Status: accepted
- Data: 2026-11-27

## Contexto

A plataforma não tinha recuperação de senha: senha esquecida ou conta comprometida significava conta perdida. A infraestrutura de e-mail transacional (Resend) já está operacional (welcome email). Dois tipos de conta existem: owners e partners. JWT é stateless com TTL de 1h e não tinha mecanismo de revogação.

## Decisão

Fluxo token-based cobrindo owners e partners:

1. **Token opaco** de 256 bits (CSPRNG, URL-safe), armazenado apenas como **SHA-256 hash** — vazamento do banco não expõe tokens ativos. Lookup por hash indexado.
2. **Single-use, TTL de 30 minutos**, invalidação em cadeia: emitir novo token invalida os anteriores do mesmo subject.
3. **Anti-enumeration**: `POST /api/auth/forgot-password` retorna sempre 200 com corpo idêntico, existindo ou não a conta; mesmo caminho de tempo de resposta.
4. **E-mail de reset** via Resend com link para a página web `/reset-password?token=...`; **e-mail de confirmação pós-alteração** como controle de detecção ("não foi você?").
5. **tokenVersion**: coluna em owners/partners incluída como claim no JWT; a validação compara a versão do token com a versão atual do subject — reset de senha incrementa a versão e **revoga todas as sessões anteriores imediatamente** (não mais janela de 1h).
6. **Rate limiting**: 3/hora por email + 10/hora por IP no endpoint de forgot.
7. **Duas plataformas**: telas nativas web e mobile; o link do e-mail abre a página web (funciona para ambos), mobile ganha telas nativas de forgot/reset.
8. Idioma dos e-mails: inglês (default da plataforma) até o i18n sair do backlog.

## Consequências

- (+) Recuperação self-service segura, revogação real de sessões, zero segredo novo em env (reusa RESEND_*), modelo único para owner/partner.
- (−) Claims de JWT passam a exigir lookup de tokenVersion na validação (cacheável via Redis posteriormente — candidato natural).
- Backlog registrado: OTP para verificação/login sem senha.
