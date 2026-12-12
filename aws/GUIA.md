# Boneco com voz: passo a passo na AWS

Tempo: cerca de 30 minutos. Você não precisa instalar nada nem criar chave de acesso.

**Como funciona:** o site envia a pergunta para uma função Lambda. Ela pede a resposta ao Bedrock (Amazon Nova), gera a voz no Polly (voz generativa, a mais realista) e devolve o texto e o áudio. O site mexe a boca do boneco seguindo o volume do áudio.

| Arquivo | Para que serve |
|---|---|
| `aws/template.yaml` | Cria tudo na AWS de uma vez |
| `aws/lambda/index.js` | Código da função |
| `aws/lambda/perfil.js` | O que o boneco sabe sobre você |
| `js/chat.js` e `css/chat.css` | Conversa no site |

## 1. Confira a conta e o crédito

1. Entre em https://console.aws.amazon.com.
2. Procure **Billing and Cost Management** e abra **Credits**. Anote o saldo e a validade.
3. Veja na página inicial do console se o plano é **Free** ou **Paid**:
   - **Free:** você não é cobrado. A conta fecha em 6 meses ou quando o crédito acabar, o que vier primeiro, a não ser que você mude para o plano pago.
   - **Paid:** o crédito é usado primeiro. Quando acabar, **a cobrança vai para o seu cartão**.

## 2. Revise o que o boneco sabe

Abra `aws/lambda/perfil.js` e corrija o que precisar. Coloque só o que você publicaria no site: um visitante pode fazer a IA repetir qualquer coisa que esteja ali.

## 3. Crie os recursos

1. No canto superior direito do console, escolha a região **US East (N. Virginia) us-east-1**.
2. Procure **CloudFormation** e clique em **Create stack** → **With new resources**.
3. Marque **Choose an existing template** → **Upload a template file** e envie `aws/template.yaml`.
4. Clique em **Next** e preencha:
   - **Stack name:** `boneco-portfolio`
   - **AlertEmail:** seu e-mail
   - **AllowedOrigins:** os endereços do site, separados por vírgula, sem barra no final e sem caminho. Se o site fica em `https://jhotadev.github.io/portfolio/`, use `https://jhotadev.github.io`.
   - Deixe o resto como está.
5. Avance, marque a caixa que autoriza criar recursos de **IAM** e clique em **Submit**.
6. Espere aparecer **CREATE_COMPLETE** (1 a 3 minutos).
7. Abra a aba **Outputs** e copie o valor de **ChatEndpoint**.

## 4. Cole o código

1. Procure **Lambda** e abra a função cujo nome começa com `boneco-portfolio-ChatFunction`.
2. Na aba **Code**, abra `index.js`, apague tudo e cole o conteúdo de `aws/lambda/index.js`.
3. Crie um arquivo novo chamado `perfil.js`, na mesma pasta, e cole o conteúdo de `aws/lambda/perfil.js`.
4. Clique em **Deploy**.

## 5. Teste na AWS

Na aba **Test**, cole este evento e clique em **Test**:

```json
{
  "headers": { "origin": "http://127.0.0.1:5500" },
  "requestContext": { "http": { "sourceIp": "1.1.1.1" } },
  "body": "{\"question\":\"O que o João faz no Itaú?\",\"lang\":\"pt\"}"
}
```

Deu certo se aparecer `"statusCode": 200` com um texto, um `audio` bem longo e, no final, `"voice": "Leo (generative)"`.

## 6. Ligue no site

1. Em `js/chat.js`, cole o endereço do passo 3:
   ```js
   const CHAT_URL = 'https://xxxxxxxx.lambda-url.us-east-1.on.aws/';
   ```
   O endereço não é uma senha e pode ir para o GitHub.
2. Abra o site com o Live Server, em `http://127.0.0.1:5500`, e aperte Ctrl + F5.
3. Clique em **Fale comigo**, no balão em cima do boneco, e faça uma pergunta.
4. Publique o site como você já faz.

## Custos e limites

- Cada resposta custa cerca de US$ 0,02, quase tudo da voz. É uma estimativa: confira os preços do Bedrock e do Polly.
- Os limites são 15 perguntas por visitante e 100 no total, por dia. No pior caso, isso dá cerca de US$ 2 por dia.
- Para mudar os limites: CloudFormation → sua stack → **Update** → **Use existing template** → `MaxPerVisitor` e `MaxPerDay`.
- O e-mail de alerta **só avisa, não bloqueia**, e os dados de custo podem atrasar algumas horas.

## Desligar

- **Parar na hora:** Lambda → sua função → botão **Throttle**. O site volta para as respostas prontas.
- **Apagar tudo:** CloudFormation → sua stack → **Delete**. Depois, deixe `CHAT_URL` vazio.

## Se algo der errado

O chat nunca quebra: ele usa uma resposta pronta e a voz do navegador. Para saber o motivo, aperte F12 no site e veja a aba **Network**.

| O que aparece | O que fazer |
|---|---|
| `503` | Falta colar o código e clicar em **Deploy** (passo 4) |
| `403` com `"origem"`, ou erro de CORS | O endereço do site não está em `AllowedOrigins`. Atualize a stack |
| `429` | O limite diário foi atingido |
| `502` com `"ia"` | Lambda → **Monitor** → **View CloudWatch logs** |
| `AccessDenied` ou modelo não encontrado nos logs | Atualize a stack com `ModelId` = `us.amazon.nova-lite-v1:0` |
| `Cannot find module './perfil.js'` | O arquivo do passo 4 está com outro nome ou em outra pasta |
| `"voice"` mostra `neural` em vez de `generative` | A voz realista falhou e entrou a reserva. Procure `polly generativa` nos logs |
| `AccessDeniedException` com "account is currently being verified" | Conta nova em verificação. Espere até 2 horas e teste de novo, sem mudar nada |
| Texto funciona, mas a voz é a do navegador | Procure `polly` nos logs |
| Botão do microfone não aparece | O navegador não tem esse recurso. Teste no Chrome ou no Edge |

## Privacidade

- As perguntas são processadas pela AWS. A função não guarda o texto delas.
- O IP do visitante vira um código embaralhado, usado só para o limite diário e apagado em cerca de 2 dias.
- No microfone, quem transforma a fala em texto é o navegador. No Chrome, o áudio é enviado ao Google.
