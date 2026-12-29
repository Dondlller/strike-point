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

## Créditos dos modelos 3D

Tentamos usar modelos FPS do [Sketchfab](https://sketchfab.com/tags/fps):
a busca pública da API encontra modelos CC0/CC BY baixáveis (ex.: "AR-15
style rifle" de SpatialNeglect, CC BY; "Shipping containers" de
SpatialNeglect, CC BY), mas o download pela API exige conta/token —
sem autenticação, `GET https://api.sketchfab.com/v3/models/{uid}/download`
responde **401 "Authentication credentials were not provided."**
Não contornamos autenticação; usamos equivalentes livres CC0:

| Arquivo | Modelo | Autor | Licença | Fonte |
|---|---|---|---|---|
| `public/models/swat.glb` | SWAT (animado) | Quaternius | CC0 1.0 | https://poly.pizza/m/Btfn3G5Xv4 |
| `public/models/rifle.glb` | Assault Rifle | Quaternius | CC0 1.0 | https://poly.pizza/m/Bgvuu4CUMV |
| `public/models/sniper.glb` | Sniper Rifle | Quaternius | CC0 1.0 | https://poly.pizza/m/TKaBjAEofL |
| `public/models/pistol.glb` | Pistol | Quaternius | CC0 1.0 | https://poly.pizza/m/J3i9KDQ3kt |
| `public/models/crate.glb` | Crate | Quaternius | CC0 1.0 | https://poly.pizza/m/3VGWnZPXmG |
| `public/models/barrier.glb` | Barrier Large | Quaternius | CC0 1.0 | https://poly.pizza/m/gLbBiYwt7l |
| `public/models/sandbags.glb` | Sack Trench | Quaternius | CC0 1.0 | https://poly.pizza/m/LW3jwpPfiN |
| `public/models/barrel.glb` | Barrel | Quaternius | CC0 1.0 | https://poly.pizza/m/ONdghDBByN |
| `public/models/soldier-ww2.glb` | World War II Soldier | Mint | CC0 1.0 | https://mint.gg/free-3d-models/world-war-ii-soldier |
| `public/models/soldier-specops.glb` | Special Forces Soldier | Mint | CC0 1.0 | https://mint.gg/free-3d-models/special-forces-soldier |

Seleção de soldado no menu (salva no aparelho e enviada ao servidor, então
os outros jogadores veem a escolha; bots variam): **Camuflado** (soldado
2ª Guerra do Mint), **SWAT** (Quaternius, animado), **Deserto** (mesmo
modelo 2ª Guerra com tingimento areia) e **Operações Especiais**
(soldado mascarado de preto do Mint + máscara de caveira genérica feita
no código). São modelos genéricos livres — nenhum personagem de outro
jogo. Os soldados do Mint são estáticos e ganham animação procedural
(balanço, inclinação ao correr e queda ao morrer); as texturas foram
reduzidas (512/256 px) para carregar leve no celular. A identificação
por time continua: nome, anel no chão, faixa no capacete e braçadeira
azuis (Alpha) ou laranja (Bravo).

O SWAT teve as animações não usadas removidas (restam Idle_Gun, Run, Walk,
Gun_Shoot e Death) para carregar leve no celular. `public/vendor-gltf.js`
é o GLTFLoader/SkeletonUtils do three.js r160 (licença MIT, three.js
authors) adaptado para script global. Se um GLB falhar ao carregar, o jogo
usa os modelos procedurais originais como fallback.

## Mapas

Dois cenários jogáveis, escolhidos no menu (quem cria a sala define o mapa
para todos; a escolha fica salva no aparelho e vai no convite `#mapa=`):

- **Praça de Treinamento** — corredor urbano ao pôr do sol da referência.
- **Favela** — vila lowpoly de casinhas coloridas empilhadas, telhados de
  zinco, caixas d'água azuis, postes com fios, varais, escadarias, muros
  pichados e viela central. Cenário procedural próprio, inspirado no modelo
  "Slum Area Village Lowpoly", de 00amza (Sketchfab, CC Attribution —
  https://sketchfab.com/3d-models/slum-area-village-lowpoly-b6877a2e54b844c5b96bc5eab80f2512);
  o download no Sketchfab exige conta/token (API responde 401 sem
  autenticação), então o modelo em si não foi utilizado. Os dois mapas têm
  o mesmo layout jogável (viela/avenida central, laterais e travessas),
  então spawns, rotas dos bots e colisões funcionam igual nos dois.


## Contas de jogador

O menu tem cadastro/login com usuário e senha. A senha nunca é guardada
em texto puro: o servidor usa **scrypt com salt aleatório** por conta, e
a sessão é um token aleatório (no arquivo fica só o SHA-256 do token,
com validade de 30 dias). Há limite de tentativas de login por IP+usuário.
Quem entra logado joga com o nick da conta; visitante continua podendo
jogar com qualquer nick, sem conta.

**Aviso importante:** as contas ficam num arquivo local (`accounts.json`)
no servidor. No plano grátis do Render o disco é **temporário**, então as
contas podem ser apagadas a cada novo deploy/reinício do serviço. Não é
um banco de dados permanente — para contas definitivas seria preciso um
banco externo.

## Qualidade gráfica e som

No PC o padrão é qualidade **Alta** (resolução cheia, sombras grandes,
texturas nítidas), reduzindo automaticamente só se o FPS cair. No celular
o padrão é Automático leve. Dá para trocar em Configurações
(Automático/Alta/Leve), junto com sensibilidade de mouse/toque e volumes.
Segurar **TAB** mostra o placar com abates, mortes e ping de todos.
