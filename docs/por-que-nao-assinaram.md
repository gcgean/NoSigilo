# Por que os cadastros novos não viram assinantes

Criado em 20/12/2026 a pedido do dono: deixar mapeado para sempre saber onde o
homem novo para antes de assinar. Mulheres têm acesso sem prazo e ficam fora.

## Onde ver

| Onde | O que mostra |
|---|---|
| Painel admin → Financeiro → **Conversão de Homens** → bloco **"Por que não assinaram"** | Período de hoje, 7 ou 30 dias: cada homem que não assinou em uma etapa só, com a ação que já existe para ela, as telas onde viram o cadeado e o resultado do lembrete do Pix |
| Resumo diário no Telegram (8h) → linha **🧭 Homens novos** | Os homens cadastrados no dia anterior: quantos assinaram e onde os outros pararam |

As duas leituras saem da mesma função, `ondeParou()` em
[backend/src/ondeParou.ts](../backend/src/ondeParou.ts). Se mudar uma etapa lá,
atualize este documento.

## As etapas

Cada pessoa conta **uma vez**, na etapa mais longe que alcançou. A soma das
etapas fecha com o total de quem não assinou.

| Etapa | Quem entra | O que já fazemos |
|---|---|---|
| 🚪 **Cadastro** | Criou a conta e não chegou a abrir nenhuma tela do app | Revisar cadastro e primeiros passos |
| 👀 **Navegou sem cadeado** | Usou o app, mas saiu antes de tentar algo pago | Trazer de volta com push e e-mail no dia seguinte (a fazer) |
| 🔒 **Cadeado** | Esbarrou num bloqueio e fechou sem abrir os planos | Tela de bloqueio nova e 1 perfil grátis (testes A/B desde 20/12) |
| 📋 **Planos** | Abriu a tela de planos e saiu | Recado da Lola 1 h depois (desde 12/12) |
| 💳 **Pagamento** | Escolheu plano ou forma de pagamento e desistiu antes de gerar a cobrança | Oferta de Pix para quem desistiu no cartão (desde 09/12) |
| ⏳ **Gerou e não pagou** | Gerou o Pix ou abriu o cartão, e o pagamento não caiu | Lembrete do Pix 20 a 60 min depois (desde 20/12) |
| 🎁 **Dias grátis** | Ainda tem acesso por dias ganhos (tokens, convite) | Nada: o aviso de fim do teste sai 3 dias antes |

**Assinou** = pagou alguma vez: tem licença no Hub ou registrou o evento
`pagou`.

## De onde vêm os dados

- **`funil_assinatura`**: o app grava sozinho por `registrarFunil()` em
  [src/utils/funil.ts](../src/utils/funil.ts).

  | Evento | Etapa |
  |---|---|
  | `tela` | navegou (só nas primeiras 72 h, sem assinatura) |
  | `bloqueio_viu`, `bloqueio_fechou`, `bloqueio_convidar` | cadeado |
  | `planos_abriu`, `planos_fechou`, `bloqueio_ver_planos` | planos |
  | `plano_escolheu`, `metodo_escolheu`, `cobranca_pediu`, `cobranca_erro`, `cartao_abriu`, `pix_copiou` | pagamento |
  | `cobranca_gerou` | gerou |
  | `pagou` | assinou |

  O servidor grava também:
  - `lola_planos`: recado da Lola;
  - `lembrete_pix`: lembrete do Pix;
  - `perfil_gratis`: perfil liberado no teste, com o perfil em `detalhe`.

  **Cuidado com `pix_copiou`:** até 29/12/2026 o Pix abria numa página de fora
  (LivePix) e a cópia não era registrada. Só compare esse evento a partir de
  30/12/2026, quando o código passou a aparecer dentro do app.

- **`checkout_generations`**: toda cobrança gerada no Hub, com `billing_type`
  `PIX` ou cartão.

- **`users`**: `gender`, `created_at`, `hub_license_end_at` e
  `hub_access_status` (para saber se pagou) e `trial_ends_at` (dias grátis).

O cadeado do perfil (`/users/:id`) grava `bloqueio_viu` com `detalhe`:
- `perfil_A`: tela nova;
- `perfil_B`: tela antiga.

## Testes A/B em andamento

Os testes usam caracteres diferentes do id do usuário, para um não misturar com
o outro. Todos valem só para homem novo sem assinatura.

| Teste | Desde | Grupo A (caractere do id par) | Onde medir |
|---|---|---|---|
| 5 vídeos grátis | 10/12/2026 | último caractere: vai aos Reels e assiste 5 vídeos | `videos_amostra_json` |
| Perfil grátis | 20/12/2026 00h | antepenúltimo caractere: o 1º perfil aberto sai inteiro | evento `perfil_gratis` |
| Tela nova do cadeado | 20/12/2026 00h | penúltimo caractere: fotos borradas, vídeos e "online" no lugar da lista de vantagens | `bloqueio_viu` com `perfil_A`/`perfil_B` |
| Pagar direto no cadeado | 27/12/2026 03h (só quem se cadastrou depois) | 4º caractere de trás para frente: o cadeado do perfil já mostra Pix e cartão com o preço do plano de 1 mês; a escolha abre a cobrança em `/subscriptions?plano=…&metodo=…&pagar=1`, sem passar pela lista de planos | `bloqueio_ver_planos` com `pagar_direto` |

Resultado parcial em 26/12 (6 dias, cerca de 560 homens por grupo): perfil grátis A 17,2% pagaram × B 17,8%; tela nova A 17,3% × B 17,7%. Nenhuma diferença até aqui.

Para ler um teste, compare quantos homens de cada grupo pagaram. Com cerca de
1.500 homens por grupo por semana, uma diferença menor que 3 pontos ainda pode
ser acaso: espere 2 semanas.

## Tela do Pix

Desde 01/01/2027 todas as telas de Pix (planos, janela de assinatura, renovação
pelo e-mail e compra de tokens) usam
[PixParaPagar.tsx](../src/components/PixParaPagar.tsx): botão de copiar
primeiro, passo a passo junto dele e, no celular, QR code a um toque.

Base para comparar (30 e 31/12/2026, pessoas por dia): 206 geraram o Pix, 177
copiaram o código (86%) e 157 tiveram o pagamento confirmado na tela (76%).

## Lembrete do Pix não pago

Rotina `lembrarPixNaoPago` em [backend/src/app.ts](../backend/src/app.ts). Roda a
cada 5 min, das 8h à meia-noite.

**Quem recebe:** quem gerou um Pix há 20 a 60 min e não gerou outro depois.

**Quem fica de fora:**
- quem já assinou ou tem acesso;
- mulheres;
- Portugal, que paga no cartão;
- quem recebeu outro lembrete nos últimos 7 dias.

**Antes de mandar,** a rotina pergunta ao Hub se o pagamento já caiu. O Hub não
avisa o NoSigilo sozinho.

**O que manda:** sino, push e e-mail, todos com o link `/subscriptions?metodo=pix`.

**Ligar e desligar sem deploy:**

```sql
UPDATE system_settings SET value = '1' WHERE key = 'lembrete_pix_ativo'; -- liga
UPDATE system_settings SET value = '0' WHERE key = 'lembrete_pix_ativo'; -- desliga
```

Se a linha não existir, a rotina fica desligada.

## Números de referência

Homens cadastrados de 10 a 16/12/2026: 2.502.

| Etapa | Homens | % |
|---|---|---|
| Esbarraram em algum cadeado | 1.279 | 51% |
| Abriram os planos | 813 | 32% |
| Geraram cobrança | 531 | 21% |
| Pagaram | 371 | 15% |

- 69% de quem paga faz isso na primeira hora depois do cadastro.
- 160 geraram o Pix e não pagaram.
