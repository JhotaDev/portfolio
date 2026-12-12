# Boneco com IA e voz do Google: passo a passo

**Como funciona:**

```
Site (GitHub Pages)  →  Lambda na AWS  →  Google (API do Gemini)
mostra o balão          guarda a chave       responde e gera a voz
e mexe a boca           e conta os limites
```

A chave do Google fica **só na AWS**. Ela nunca vai para o site nem para o GitHub.

| Arquivo | Para que serve |
|---|---|
| `aws/template.yaml` | Cria e atualiza tudo na AWS |
| `aws/lambda/index.js` | Código da Lambda |
| `aws/lambda/perfil.js` | O que o boneco sabe sobre você |
| `js/chat.js` e `css/chat.css` | Balão de fala no site |

Tempo: cerca de 20 minutos. Você não precisa instalar nada.

---

## Parte 1: criar a chave no Google

1. Entre em **https://aistudio.google.com** com sua conta Google.
2. Clique em **Get API key** (no menu da esquerda ou no canto da tela).
3. Clique em **Create API key** e deixe o Google criar um projeto novo, se ele perguntar.
4. Copie a chave. Ela começa com `AIza…`.
5. **Guarde a chave só para colar na Parte 3.** Não cole em nenhum arquivo do projeto, não mande para ninguém e não coloque em print.

> **Se a chave vazar** (por exemplo, se aparecer no GitHub): volte em **Get API key**, apague essa chave, crie outra e repita a Parte 3 com a nova.

## Parte 2: conferir os modelos e escolher a voz

Os nomes dos modelos e os limites gratuitos mudam com frequência, por isso vale conferir antes.

1. No AI Studio, abra a lista de modelos (o seletor de modelo, no topo do chat) e confira se existem estes dois:
   - **Texto:** `gemini-3.5-flash-lite`
   - **Voz:** `gemini-3.8-flash-lite-tts`

   Se algum não existir, anote o nome do modelo **Flash-Lite** mais novo de cada tipo. Você vai usar esse nome na Parte 3.
2. Ainda no AI Studio, abra a parte de **geração de fala** (Generate speech). Escreva uma frase em português e teste algumas vozes. O padrão é **Charon**; outras para testar são Orus, Puck, Kore e Achird. Anote a que você mais gostar.
3. Na página de **limites de uso** (Rate limits ou Usage), veja quantas perguntas por dia os dois modelos aceitam de graça. Se algum aparecer como **não disponível** no plano gratuito, pare aqui e me avise.

> **Atenção:** no plano gratuito do Gemini, o Google pode usar as conversas para melhorar os produtos dele. Por isso o `perfil.js` só tem informações que já estão públicas no seu site.

## Parte 3: atualizar a AWS

Você já tem a stack `boneco-portfolio`. Agora ela troca a Amazon pelo Google.

1. Entre no console da AWS e confirme, no canto superior direito, a região **US East (N. Virginia) us-east-1**.
2. Procure **CloudFormation** e clique na stack **boneco-portfolio**.
3. Clique em **Update** (ou **Update stack** → **Make a direct update**).
4. Escolha **Replace existing template** → **Upload a template file** e envie o arquivo `aws/template.yaml` do projeto. Clique em **Next**.
5. Preencha os campos:

   | Campo | O que colocar |
   |---|---|
   | **GeminiApiKey** | A chave da Parte 1 (fica escondida) |
   | **Voice** | A voz escolhida na Parte 2 (ou deixe `Charon`) |
   | **TextModel** e **VoiceModel** | Deixe como está, ou troque pelos nomes anotados na Parte 2 |
   | **AllowedOrigins** | Confira se tem `https://jhotadev.github.io,http://127.0.0.1:5500,http://localhost:5500` |
   | Os outros | Deixe como está |

6. Clique em **Next** até o fim, marque a caixa que autoriza recursos de **IAM** e clique em **Submit**.
7. Espere aparecer **UPDATE_COMPLETE** (1 a 2 minutos).

## Parte 4: colar o código novo

1. Procure **Lambda** e abra a função que começa com `boneco-portfolio-ChatFunction`.
2. Na aba **Code**, abra o `index.js`, apague tudo e cole o conteúdo de `aws/lambda/index.js`.
3. O `perfil.js` não mudou. Se ele não estiver lá, crie esse arquivo e cole o conteúdo de `aws/lambda/perfil.js`.
4. Clique em **Deploy**.

## Parte 5: testar na AWS

1. Abra a aba **Test**.
2. No campo **Event JSON**, apague tudo e cole:

   ```json
   {
     "headers": { "origin": "http://127.0.0.1:5500" },
     "requestContext": { "http": { "sourceIp": "1.1.1.1" } },
     "body": "{\"question\":\"O que o João faz no Itaú?\",\"lang\":\"pt\"}"
   }
   ```

3. Clique em **Test**.

**Deu certo** se aparecer `"statusCode": 200` com um texto, um `audio` bem longo e, no final, `"voice": "Charon (gemini-3.8-flash-lite-tts)"` (ou a voz que você escolheu).

Se der erro, veja a tabela **Se algo der errado** no fim do guia.

## Parte 6: testar no site

1. Abra o site com o Live Server (`http://127.0.0.1:5500`) e aperte **Ctrl + F5**.
2. Clique em **Fale comigo**, no balão em cima do boneco, e faça uma pergunta.
3. Para ter certeza de que foi o Google que respondeu:
   1. Aperte **F12** e abra a aba **Network**.
   2. Faça outra pergunta e clique na linha que começa com `4hcwrsce…`.
   3. Em **Response**, deve aparecer `"voice"` com o nome da sua voz.

## Parte 7: publicar no GitHub

Igual ao que você já faz. No terminal, dentro da pasta do projeto:

```
git add aws js css index.html assets
git commit -m "feat(ia): boneco responde com a API do Gemini"
git push
```

Não use `git add .`: a pasta `links` é outro repositório seu e entraria quebrada.

Depois do push, espere 1 ou 2 minutos e teste em `https://jhotadev.github.io/portfolio/`.

---

## Custos e limites

- **Google:** no plano gratuito, a chave **não cobra nada**. Quando o limite gratuito do dia acaba, o Google recusa até o dia seguinte, e o boneco diz que já respondeu muitas perguntas hoje.
- **AWS:** a Lambda e o contador de perguntas são baratos e devem caber na parte gratuita.
- **Limites do site:** 15 perguntas por visitante e 100 no total, por dia. Para mudar: CloudFormation → stack → **Update** → **Use existing template** → campos `MaxPerVisitor` e `MaxPerDay`.
- **Nunca ative a cobrança (billing) no projeto do Google** sem antes rever esses limites. Sem cobrança ativa, o máximo que acontece é o boneco parar até o dia seguinte.

## Desligar

- **Parar na hora:** Lambda → sua função → botão **Throttle**. O site volta para as respostas prontas.
- **Cortar o Google:** apague a chave no AI Studio.
- **Apagar tudo na AWS:** CloudFormation → stack → **Delete**. Depois, deixe `CHAT_URL` vazio em `js/chat.js`.

## Se algo der errado

O site nunca quebra: sem resposta da IA, ele usa uma resposta pronta e a voz do navegador. Para saber o motivo, abra **Lambda → Monitor → View CloudWatch logs** e procure a linha com `erro` ou `voz`.

| O que aparece | O que fazer |
|---|---|
| `"error":"origem"` (403) | O endereço do site não está em `AllowedOrigins`. Atualize a stack (Parte 3) |
| `Gemini400` ou `Gemini404` citando o modelo | O nome do modelo mudou. Atualize a stack com o nome que aparece no AI Studio |
| `Gemini401` ou `Gemini403` | A chave está errada ou foi apagada. Crie outra e atualize a stack |
| `Gemini429` ou `"error":"limite"` | Acabou o limite gratuito do dia. Volta sozinho no dia seguinte |
| `voz` nos logs, mas o texto aparece | Só a voz falhou. Confira o nome do modelo de voz e da voz (Parte 2) |
| `resposta sem texto` nos logs | O formato da resposta do Google mudou. Me mande essa linha do log |
| `"statusCode": 503` | Falta colar o código e clicar em **Deploy** (Parte 4) |
| `Cannot find module './perfil.js'` | Crie o `perfil.js` na mesma pasta do `index.js` (Parte 4) |
| O botão do microfone não aparece | O navegador não tem esse recurso. Teste no Chrome ou no Edge |

Ao pedir ajuda, mande só a linha do erro. **Nunca mande a chave.**

## Privacidade

- As perguntas passam pela AWS e pelo Google. A Lambda não guarda o texto delas.
- O IP do visitante vira um código embaralhado, usado só para o limite diário e apagado em cerca de 2 dias.
- No microfone, quem transforma a fala em texto é o navegador. No Chrome, o áudio vai para o Google.
