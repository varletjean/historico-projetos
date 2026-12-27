# Histórico de Projetos

Portfólio interativo montado automaticamente a partir de repositórios do GitHub.
Node.js (Express) no back-end, React + Vite no front-end e three.js na cidade.

| Aba | O que mostra |
| --- | --- |
| 🕒 **Timeline** | Cada projeto vira uma barra que vai do primeiro ao último commit, com a intensidade de commits desenhada dentro dela. Clique para abrir os detalhes. |
| 📋 **Kanban** | Cards nas colunas Início → Desenvolvimento → Testes → Validação → Deploy em produção. O card abre os commits já explicados, com os prints. |
| 🌃 **Cidade** | Cidade noturna em 2D: cada prédio é um projeto e cada andar é um commit (o térreo é o primeiro). A fachada traz o nome e as datas. Clique em um andar para ver o que mudou naquele commit. |
| 🕹️ **Arcade** | Jogo pixel-art *Sobe & Desce*: escolha um prédio, o personagem chama um táxi e entra. Lá dentro, ande (← →), use o elevador (↑ ↓, segure para acelerar) e encontre secretárias e estagiários: eles trombam em você, os papéis voam e o commit daquele andar se abre. A barra à direita mostra todos os andares e leva o elevador direto ao andar clicado. |
| 📊 **Uso** | Painel com o comportamento dos visitantes: sessões, tempo por aba, projetos mais procurados, dificuldades navegador, sistema, tela e país de quem acessa, e o passo a passo das últimas sessões. Com a chave de administrador, também IP, cidade e conversas com a IA. |

## Como rodar (desenvolvimento)

```bash
npm install
cp .env.example .env        # opcional: coloque seu GTOKEN
npm run dev                 # API em :3001 e front-end em http://localhost:5173
```

Sem repositórios configurados, o app abre em **modo demonstração**, com projetos fictícios.

## Escolhendo os projetos

Edite o `projects.json` na raiz (veja `projects.example.json`):

```json
{
  "user": "seu-usuario",
  "exclude": ["repo-que-nao-quero"],
  "projects": [
    "seu-usuario/projeto-a",
    "https://github.com/seu-usuario/projeto-b",
    {
      "repo": "seu-usuario/projeto-c",
      "title": "Nome de exibição",
      "description": "Substitui a descrição do GitHub",
      "stage": "producao",
      "homepage": "https://projeto-c.com",
      "screenshots": ["docs/print.png", "https://exemplo.com/print.png"]
    }
  ]
}
```

- `user` (opcional) inclui todos os repositórios públicos do usuário, menos os forks.
- `stage` força a coluna do Kanban: `inicio`, `desenvolvimento`, `testes`, `validacao` ou `producao`.
  Sem ele, a etapa é deduzida assim: há arquivos de teste? há pipeline de CI? há site, GitHub Pages, Dockerfile, workflow de deploy ou commit de release?
- **Prints** vêm de três lugares: as imagens do README, os arquivos em pastas como `screenshots/`, `prints/` e `docs/`, e o campo `screenshots` do `projects.json`.

Depois de editar, clique em **↻ Atualizar** no app. Os dados ficam em cache por 60 minutos (`CACHE_TTL_MINUTES`).

> **Token do GitHub:** sem token, a API do GitHub permite 60 requisições por hora, e cada projeto consome umas 4 ou mais. Crie um token em <https://github.com/settings/tokens> e coloque em `GTOKEN` no `.env`. Ele também é necessário para repositórios privados.

## Como os commits são explicados

O servidor gera as explicações em português sem depender de IA:

- o **tipo** vem do padrão *Conventional Commits* (`feat:`, `fix:`…) ou de palavras-chave em português e inglês;
- as **áreas** afetadas (interface, API, banco, testes, configuração…) saem dos caminhos dos arquivos;
- os **detalhes** saem do diff: arquivos criados, removidos e renomeados, dependências adicionadas, atualizadas e removidas (package.json e requirements.txt), e funções, componentes e classes criados ou alterados;
- a descrição que o autor escreveu no commit também aparece.

## Banco de dados (MySQL)

Os dados extraídos do GitHub ficam em três tabelas, criadas sozinhas na primeira execução:

- `projects`: dados do projeto, produto, tecnologias e integrações;
- `commits`: um registro por commit; os arquivos e o diff são gravados na primeira vez que o commit é aberto;
- `readmes`: o README de cada repositório.

A página lê do banco e só volta ao GitHub quando os dados passam de `CACHE_TTL_MINUTES` ou ao clicar em Atualizar. Se o GitHub falhar, valem os dados guardados. Sem `DB_HOST`, ou com o banco fora do ar, o app funciona com o cache em disco.

Projetos em que o código é de Fluig recebem o prefixo "Fluig - " no nome.

**Integrações:** o servidor lê o código de cada repositório e conta os sistemas distintos que ele acessa: datasets e serviços do Fluig, TOTVS RM, bancos de dados, bibliotecas de serviços e endereços externos. Endereços de rede interna aparecem só como "Serviço em rede interna". As regras ficam em `server/src/insights.js`.

## Agente de IA (a capivara da recepção)

No térreo de cada prédio, a capivara responde perguntas sobre o projeto a partir do README, da lista de commits e das integrações. Para ativar, defina `BASE_URL_AI_API` (API no formato da OpenAI, terminando em `/v1`) e `TOKEN_AI_API` no `.env`. Em produção, crie secrets com os mesmos nomes no GitHub. Sem eles, ela mostra apenas o dossiê.

- Em projetos Fluig, ela também mostra o fluxo BPMN: a imagem é a que o Fluig Studio exporta em `workflow/.resources` (`.png`), e as etapas vêm do `.ecm30.xml` ao lado. Mantenha essa pasta no repositório.
- O modelo padrão é o `claude-haiku-5.5`; troque com `MODEL_AI_API`.
- Limites: 6 perguntas por minuto e 40 por hora para cada visitante, e `AI_DAILY_LIMIT` por dia no total (padrão 400).
- O token fica só no servidor, mas o README e os títulos dos commits são enviados ao provedor da IA.

## Eventos de uso

A página registra o que os visitantes abrem, e a aba **Uso** resume os últimos 7, 30 ou 90 dias.

- **O que é gravado:** troca de abas, tempo ativo, projetos, commits, prints e links abertos, buscas e filtros, conversas com a capivara, erros e cliques repetidos em algo que não responde. A lista completa está em `EVENTS`, no `server/src/usage.js`.
- **De cada sessão:** navegador, sistema operacional, tipo de aparelho, resolução da tela, IP e localização aproximada (país, estado, cidade e coordenadas).
- **Conversas com a IA do Arcade:** pergunta, resposta ou erro, projeto, tempo de resposta, IP e sessão. Perguntas recusadas pelo limite de uso não entram.
- **O que não é gravado:** nome e o texto das buscas. Cada navegador recebe um código aleatório, guardado no `localStorage`.
- **Localização:** vem da base gratuita [DB-IP City Lite](https://db-ip.com) (CC BY 4.0), que o servidor baixa para a pasta do cache (cerca de 125 MB em disco e na memória) e renova todo mês. A consulta é local: o IP não é enviado a nenhum serviço. A cidade é uma estimativa e pode errar, principalmente em redes móveis e VPNs.
- **Onde fica:** tabelas `usage_events`, `usage_sessions` e `agent_logs` do MySQL. Sem `DB_HOST`, vai para `usage.jsonl`, `usage-sessions.jsonl` e `agent-logs.jsonl`, na pasta do cache. Os registros são apagados depois de 180 dias.
- **Quem vê:** o resumo é público. IP, cidade e conversas são dados pessoais e só saem do servidor com a chave `USAGE_KEY`, informada no topo da aba. Em produção, crie o secret `USAGE_KEY` no GitHub. Sem ela, esses dados são gravados, mas ninguém os vê no painel.

Para registrar algo novo, inclua o evento em `EVENTS` e chame `track('nome', { project, detail, value })` no componente.

## Docker

```bash
docker compose up --build          # http://localhost:8080
```

O Compose sobe o app e o MySQL. O `docker-compose.yml` monta o `projects.json` local dentro do container. Para trocar os projetos, basta editar o arquivo e clicar em Atualizar, sem rebuild. O token é lido da variável `GTOKEN` (do shell ou do `.env`).

Sem compose:

```bash
docker build -t historico-projetos .
docker run -p 8080:3001 -e GTOKEN=ghp_xxx -v "$PWD/projects.json:/config/projects.json:ro" historico-projetos
```

## Produção (VPS)

Cada push na `main` publica a imagem e atualiza a VPS com o `docker-compose.hostinger.yml`, que sobe o app, o MySQL e um **Caddy**. O Caddy atende <https://jeanvarlet.pro> nas portas 80 e 443 e cuida do certificado HTTPS.

- O domínio fica no bloco `configs: caddyfile` do compose. O DNS precisa apontar para a VPS, com as portas 80 e 443 liberadas no firewall.
- A senha do MySQL é criada no primeiro deploy e fica em `.db_password`, na pasta do projeto na VPS. Não apague esse arquivo nem o volume `mysql-data`. Para subir manualmente, o `.env` precisa ter `DB_PASSWORD`.
- Só um container pode usar as portas 80 e 443. Para publicar outro projeto na mesma VPS, ligue-o à rede Docker `proxy` e acrescente um bloco ao Caddyfile, sem subir outro Caddy.

## Kubernetes (local)

O manifesto não inclui o MySQL: nesse ambiente o app usa o cache em disco.

Funciona no Kubernetes do Docker Desktop, no kind e no minikube:

```bash
docker build -t historico-projetos:latest .
# kind:     kind load docker-image historico-projetos:latest
# minikube: minikube image load historico-projetos:latest

kubectl apply -f k8s/historico-projetos.yaml
# opcional, token do GitHub:
kubectl -n historico-projetos create secret generic github-token --from-literal=GTOKEN=ghp_xxx
kubectl -n historico-projetos rollout restart deployment/historico-projetos
```

Acesse <http://localhost:30080>. No minikube, use `minikube service -n historico-projetos historico-projetos`.
A lista de repositórios fica no ConfigMap `historico-projetos-config`, dentro do manifesto. Depois de alterá-la, aplique o arquivo de novo e reinicie o deployment.

## Estrutura

```
server/src/
  index.js      rotas da API e arquivos estáticos
  projects.js   leitura do GitHub, detecção de etapa e prints
  insights.js   produto, tecnologias e integrações a partir do código
  flows.js      fluxos BPMN dos projetos Fluig
  db.js         tabelas e acesso ao MySQL
  agent.js      agente de IA da recepção
  explain.js    explicação dos commits
  github.js     cliente da API do GitHub
  usage.js      eventos de uso, sessões, conversas e resumo do painel
  log.js        gravação desses registros (MySQL ou arquivo)
  geo.js        localização aproximada do IP
  userAgent.js  navegador, sistema e aparelho
  cache.js      cache em memória e em disco
  demo.js       dados do modo demonstração
client/src/
  tabs/         Timeline, Kanban, Cidade, Arcade e Uso
  usage.js      registro dos eventos de uso
  city/scene.js cena three.js (shader dos prédios, rua, carros, céu)
  components/   modais, detalhe de commit, diff, galeria
```
