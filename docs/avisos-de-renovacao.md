# Avisos de renovação dentro do app

Criado em 22/12/2026, com textos aprovados pelo dono. De 2.243 pagamentos de
outubro e novembro, 14% renovaram em até 38 dias, e 80% desses pagaram depois
de vencer, quando ninguém avisava. O e-mail quase não gera clique (19 em 3.362).

| Tipo | Quando (dia de Brasília) | Canal |
|---|---|---|
| `a3` | de 3 dias a 1 dia antes | sino e chat da Lola |
| `a0` | no dia | sino e cartão no topo do app |
| `p1` | no dia seguinte | sino, chat e e-mail |
| `p5` | de 5 a 7 dias depois | sino, chat e e-mail, com +50 tokens por 7 dias |

- **Regras e textos:** [backend/src/avisosRenovacao.ts](../backend/src/avisosRenovacao.ts).
- **Envio:** `avisarRenovacoes` em `backend/src/app.ts`, a cada 10 min, das 8h às
  23h, até 60 por rodada. Antes de mandar, pergunta ao Hub se a pessoa já pagou.
- **Fica de fora:** mulher, Portugal, cartão que renova sozinho, quem ainda tem
  dias grátis e o grupo de comparação.
- **Os e-mails antigos** (3 dias antes e no dia, 10h) continuam. O push dos 3 dias
  sai pelo chat, para não chegar em dobro.
- **Registro:** `lembretes_renovacao`, uma linha por tipo e vencimento.

## Ligar e desligar sem deploy

```sql
UPDATE system_settings SET value = '1' WHERE key = 'avisos_renovacao_ativo'; -- liga
UPDATE system_settings SET value = '0' WHERE key = 'avisos_renovacao_ativo'; -- desliga
```

Se a linha não existir, fica desligado.

## Como medir

1 em cada 5 pessoas não recebe os avisos novos: `grupoSemAviso()`, pelos
caracteres 6 a 4 do fim do id. Compare, entre quem venceu desde 23/12/2026, quantos
de cada grupo renovaram. Conte pela licença, não por `renovou_em`: o grupo de
comparação só tem linha dos e-mails antigos. Espere uns 14 dias.
