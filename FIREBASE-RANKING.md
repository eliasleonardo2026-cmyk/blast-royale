# Firestore — painel de jogadores (`users` + `ranking`)

O app grava no Firestore pelo **cliente autenticado** (o servidor Node não tem
Admin SDK/service account). O servidor continua sendo a autoridade dos pontos:
ele envia `pontos`, `wins`/`matches`, `nome`, `email` e `uid` no evento
`ranked`; o cliente apenas espelha.

## `users/{uid}`

Campos na raiz do documento (além de `nick`, `avatar`, `competitive` etc.):

- `nome` — nickname
- `email` — e-mail da conta Google (somente contas Google)
- `uid` — mesmo uid do documento
- `pix` — chave Pix do jogador (para premiações); string, máx. 140 chars
- `pixUpdatedAt` — carimbo da última gravação da chave Pix (somente via endpoint
  `/api/profile/pix`, que usa Admin SDK no servidor)

Se a regra de `users` usa `hasOnly([...])`, inclua `nome`, `email`, `uid` e
**`pix`** (e `pixUpdatedAt` se manter o endpoint Admin). O cliente tem fallback:
se a regra recusar os campos novos, ele regrava sem eles para não perder
perfil/economia.

## `ranking/{nomeLimpo_uid6}`

Exemplo de ID: `Silva_3Ztrvb` (nome sem acentos/barras + 6 primeiros
caracteres do uid). Campos: `nome`, `email`, `uid`, `pontos`, `vitorias`,
`derrotas`, `atualizadoEm`.

Só contas Google escrevem aqui; bots nunca têm sessão Firebase.

Regra sugerida (adicione ao ruleset existente, sem substituir as regras de
`users`):

```rules
match /ranking/{docId} {
  // O painel do Firebase (admin) lê mesmo com read:false.
  allow read: if false;

  allow create: if request.auth != null
    && request.resource.data.uid == request.auth.uid
    && request.resource.data.keys().hasOnly(
         ['nome', 'email', 'uid', 'pontos', 'vitorias', 'derrotas', 'atualizadoEm'])
    && request.resource.data.nome is string
    && request.resource.data.nome.size() <= 40
    && request.resource.data.email is string
    && request.resource.data.email.size() <= 160
    && request.resource.data.pontos is int
    && request.resource.data.pontos >= 0
    && request.resource.data.vitorias is int
    && request.resource.data.vitorias >= 0
    && request.resource.data.derrotas is int
    && request.resource.data.derrotas >= 0
    && request.resource.data.atualizadoEm is timestamp;

  allow update: if request.auth != null
    && resource.data.uid == request.auth.uid
    && request.resource.data.uid == request.auth.uid
    && request.resource.data.keys().hasOnly(
         ['nome', 'email', 'uid', 'pontos', 'vitorias', 'derrotas', 'atualizadoEm'])
    && request.resource.data.pontos is int
    && request.resource.data.pontos >= 0
    && request.resource.data.vitorias is int
    && request.resource.data.vitorias >= 0
    && request.resource.data.derrotas is int
    && request.resource.data.derrotas >= 0
    && request.resource.data.atualizadoEm is timestamp;

  allow delete: if request.auth != null
    && resource.data.uid == request.auth.uid;
}
```

Se a regra da coleção não existir, a gravação do ranking falha, mas o espelho
oficial do servidor em `users/{uid}.competitive` continua salvo. O console
registra um aviso único e evita repetir a tentativa por 10 minutos.

## Privacidade

O listener da Liga lê até 30 documentos de `users`. Como `email` fica na raiz,
qualquer cliente autenticado que consiga ler `users` consegue vê-lo. Se isso
for um problema, mantenha `ranking` com `read:false` e, no futuro, mova a Liga
para uma coleção pública sem e-mail (o app não lê `ranking`).
