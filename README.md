# No Topo da Publicidade — plataforma de anúncios

Versão standalone (independente) da plataforma, pronta para subir no **Render**
(plano gratuito) e ligar no domínio **notopopublicidade.online**.

O que ela faz:

- Cadastro e login com nome, e-mail, telefone/WhatsApp, cidade e senha.
  Depois, a pessoa entra com e-mail **ou** telefone + senha.
- Anunciar carro, moto, eletrodoméstico, roupa, sapato, casa, apartamento,
  celular, móveis e outros — novo ou usado, **preço do produto obrigatório**,
  foto opcional.
- Busca e filtros por categoria, cidade, estado (novo/usado) e faixa de preço.
- Favoritos.
- Alerta anti-golpe bem visível na entrada e dentro de cada anúncio, antes do
  botão de contato, e a seção "Compra segura, passo a passo".
- Tabela de preços de destaque estilo OLX: Básico 1 dia R$ 4,90; Prata 7 dias
  R$ 9,90; Ouro 15 dias R$ 19,90; Diamante 30 dias R$ 29,90.
- Patrocinado só para quem pagou: selo "Patrocinado" e topo da vitrine.
- Painel do dono: cadastrar link de pagamento e/ou chave Pix, mudar os preços
  e liberar o patrocinado depois de conferir o pagamento.
- WhatsApp do dono (37) 99671-5128 aparece só como **suporte** para problema
  com anúncio patrocinado ou pagamento. Para comprar, a pessoa fala direto
  com o vendedor do anúncio.

## Limites honestos do plano gratuito do Render

- **O servidor "dorme"**: se ficar uns 15 minutos sem ninguém entrar, a
  primeira pessoa espera cerca de 50 segundos para a página abrir. Depois
  disso, abre normal enquanto tiver gente usando.
- **O disco é temporário (efêmero)**: os dados ficam num arquivo SQLite dentro
  do servidor. Quando o Render reinicia ou atualiza o serviço, **esse arquivo
  pode ser apagado** — cadastros e anúncios somem. Serve para testar com as
  primeiras pessoas, não como moradia definitiva.
  - Para guardar os dados de verdade, o próximo passo é um banco Postgres
    (o Render tem Postgres pago, ou serviços com plano gratuito) ou o disco
    persistente pago do Render. A troca exige uma adaptação pequena no código.
- **Pagamento não é automático**: a pessoa paga pelo link de pagamento ou Pix
  cadastrado no Painel do dono, toca em "Já paguei" e o dono confere e libera
  o patrocinado no painel. Cobrança automática com confirmação na hora exige
  contratar um serviço de pagamento (ex.: Mercado Pago) e integrar.
- **Sem código de confirmação** por e-mail/WhatsApp por enquanto: isso exige
  serviço de envio pago por mensagem.
- Capacidade de teste: aguenta as primeiras pessoas testando. Para muita
  gente ao mesmo tempo, precisa de servidor pago maior.

## Como testar no computador

Pré-requisito: Node.js 22.5 ou mais novo.

```bash
cd notopo-publicidade-online
npm install
OWNER_EMAIL=seu-email@exemplo.com npm start
```

Abra http://localhost:3000

- `OWNER_EMAIL` é o e-mail do dono: quem se cadastrar (ou entrar) com esse
  e-mail vira dono e enxerga o "Painel do dono".
- Cadastre-se com esse e-mail, crie um anúncio de teste, veja a tabela de
  preços e o fluxo de destaque.

## Passo a passo do deploy no Render (grátis)

1. Coloque esta pasta num repositório do GitHub (pode ser privado).
2. Entre em https://dashboard.render.com com a sua conta.
3. Clique em **New +** → **Web Service** e conecte o repositório.
4. Confira os campos:
   - **Name:** `no-topo-da-publicidade` (ou outro nome)
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type / Plan:** **Free**
5. Em **Environment Variables**, adicione:
   - `OWNER_EMAIL` = o seu e-mail (o mesmo que você vai usar para se cadastrar
     na plataforma; é ele que libera o Painel do dono).
6. Clique em **Create Web Service** e espere o deploy terminar.
7. O Render dá um endereço provisório tipo
   `https://no-topo-da-publicidade.onrender.com`. Abra e teste: cadastre-se
   com o `OWNER_EMAIL`, confira se aparece o "Painel do dono", cole seu link
   de pagamento/chave Pix e salve.

> O arquivo `render.yaml` nesta pasta já traz essa configuração pronta, caso
> prefira usar **New + → Blueprint**.

## Ligar o domínio notopopublicidade.online (DNS na Hostinger)

O domínio continua seu, na Hostinger. A gente só **aponta** ele para o Render:

1. No Render, abra o serviço → **Settings** → **Custom Domains** →
   **Add Custom Domain** e adicione:
   - `notopopublicidade.online`
   - `www.notopopublicidade.online`
2. O Render mostra os registros DNS que ele quer (normalmente um registro
   **A** ou **ALIAS/ANAME** para o domínio raiz e um **CNAME** para o `www`,
   apontando para o endereço `...onrender.com`). Use exatamente os valores
   que o Render mostrar na tela.
3. Na Hostinger: **hPanel → Domínios → notopopublicidade.online → DNS /
   Nameservers → Zona DNS**. Edite/adicione os registros que o Render pediu
   e apague registros antigos conflitantes do mesmo nome/tipo (ex.: um `A`
   antigo do `@` ou `CNAME` antigo do `www` de página estacionada).
4. Volte ao Render e clique em **Verify**. A propagação do DNS pode levar de
   minutos a algumas horas. O certificado HTTPS (cadeado) o Render emite
   sozinho depois que o DNS confirma.
5. Abra https://notopopublicidade.online e confira: nome "No Topo da
   Publicidade" no topo, alerta amarelo anti-golpe e botão Entrar/Criar
   conta. Aí o link abre limpo, sem marca de outra plataforma.

## Arquivos

- `server.js` — servidor (Express + SQLite embutido do Node, sem banco pago).
- `public/index.html` — a página da plataforma (visual e telas).
- `render.yaml` — configuração pronta do Render.
- `dados.db` — banco de dados local (criado ao rodar; não vai para o Git).
