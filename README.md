# Bot de WhatsApp

Bot com IA (Gemini) e painel de comandos, criado por Noah Agostinho. Baileys 7, Node 20.

## Instalar
1. `npm install`
2. Copia `config.example.js` para `config.js` e preenche.
3. Coloca a tua `sessao_auth/` e corre `npm start`.

## Estrutura
- `index.js` arranque
- `src/ligacao.js` ligação ao WhatsApp
- `src/mensagens.js` tratamento das mensagens e comandos
- `src/comandos.js` painel e comandos
- `src/conversa.js` histórico e respostas da IA
- `src/ia.js` Gemini
- `src/whatsapp.js` envio e grupos
- `src/base.js` dados guardados
