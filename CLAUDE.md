# NoSigilo — notas para quem mexe no código

## Regras do dono: valem para toda mudança (24/12/2026)

**1. Nunca dificultar o pagamento do cliente.**

- Pix e cartão lado a lado, do mesmo tamanho, **sem nenhum marcado antes**: quem
  escolhe é a pessoa. Escolheu, já abre o pagamento. Um componente só:
  `src/components/EscolhaDoPagamento.tsx`.
- Com uma cobrança aberta, a outra forma continua a um toque ("Prefiro pagar com Pix").
- Só pedir dado que o banco exige.
- **Nenhuma janela abre por cima da tela de pagamento** (`src/utils/telaDePagamento.ts`).
  Janela automática nova no `Layout` entra dentro de `!pagando`.

**2. No celular, o mais próximo possível de um aplicativo.**

- Toda tela nova ou mudada é conferida em tamanho de celular (iPhone e Android)
  antes de publicar, clicando no caminho inteiro.
- Nada se mexe sozinho ao rolar, nada fica cortado, botão com pelo menos 44 px.

## Checagem de tipos: use os scripts, não o tsc direto

`npx tsc --noEmit -p tsconfig.json` **não checa nada**: a raiz tem `"files": []`
e só aponta para os projetos referenciados. Rodar assim passa "limpo" mesmo com
erro real no código (já aconteceu: uma chamada a um serviço não importado foi
para produção porque a checagem errada disse que estava tudo certo).

O certo, antes de commitar:

```bash
npm run typecheck:all
```

- `npm run typecheck` → frontend (`tsconfig.app.json`).
- `npm --prefix backend run typecheck` → backend.
- `vite build` **não** checa tipos: ele só transpila. Build verde não quer
  dizer código correto.

## Testes

```bash
npm --prefix backend test
```

Os testes usam SQLite; a produção é Postgres. Toda migration precisa existir nas
duas pastas: `backend/migrations` (SQLite, `ADD COLUMN` simples) e
`backend/pg-migrations` (Postgres, com `IF NOT EXISTS`).

Nunca apague `backend/data/*` no geral: há arquivos de teste versionados. Para
limpar só o lixo não versionado:

```bash
git ls-files --others --exclude-standard backend/data/ | xargs -r rm -f
```

## Conversão: por que o cadastro novo não assina

O mapa de onde cada homem novo para antes de assinar (etapas, eventos do funil,
testes A/B em andamento, lembrete do Pix) está em
[docs/por-que-nao-assinaram.md](docs/por-que-nao-assinaram.md). Mexeu em evento
do funil, cadeado ou etapa de pagamento? Atualize esse documento e
`backend/src/ondeParou.ts`.

## Deploy

1. `git push` para o GitHub.
2. No servidor: `cd /srv/sites/nosigilo/app && git pull -q --ff-only && nice -n 19 npm run build`
3. Backend: `cd ../deploy && nice -n 19 docker compose up -d --build backend`

Os builds usam `nice -n 19` porque o servidor é compartilhado com o site no ar.
