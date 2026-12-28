# STRIKE POINT — FPS online no navegador

FPS 3D estilo Counter-Strike 1.8 + Point Blank, rodando direto no navegador
(celular e PC), sem baixar nada. Salas online por código, bots completando os
times, loja de armas, sons sintetizados e HUD completa.

## Rodar localmente

```bash
npm install
npm start          # http://localhost:3000
npm test           # teste com 2 clientes WebSocket na mesma sala
```

## Publicar no Render (grátis, sem cartão)

1. Suba esta pasta para um repositório no GitHub (público ou privado —
   o Render conecta nos dois; público é o caminho mais simples).
2. No [Render](https://render.com): **New → Blueprint**, conecte o
   repositório e confirme. O `render.yaml` já define o serviço web gratuito.
   - Alternativa manual: **New → Web Service**, runtime **Node**,
     build `npm install`, start `npm start`, plano **Free**.
3. Aguarde o deploy e abra a URL gerada (ex.: `strike-point.onrender.com`).
4. Compartilhe o link; quem abrir entra na sala GERAL em um toque ou usa
   o convite com `#sala=CÓDIGO` para cair direto na sua sala.

> Plano gratuito do Render: o serviço dorme após 15 min sem uso e leva
> cerca de 1 minuto para acordar no primeiro acesso. Durante a partida,
> o tráfego do jogo mantém o serviço acordado.

## Estrutura

- `server.js` — servidor único: arquivos estáticos + WebSocket de salas
  (bots simulados no servidor), escutando em `process.env.PORT`.
- `public/index.html` / `public/style.css` / `public/game.js` — cliente
  Three.js (via CDN), sem build step.
- `render.yaml` — Blueprint do Render (web service gratuito).
- `test/ws-test.js` — teste automatizado de sala com dois clientes.

## Controles

- **PC:** WASD andar · mouse mirar · clique atirar · botão direito mirar
  (ADS) · R recarregar · B loja · G granada · Shift correr · Espaço pular ·
  1/2/Q trocar de arma · M som.
- **Celular:** joystick esquerdo · arrastar para mirar · 🔥 atirar ·
  ⬆ pular · ⟳ recarregar · ◎ mira · ⇄ trocar de arma · 💣 granada.
