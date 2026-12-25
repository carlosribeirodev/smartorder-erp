# Implantação opcional no Coolify

Para uso local, continue utilizando apenas `docker compose up -d --build`. Cada instalação local mantém seu próprio banco isolado.

No Coolify, configure uma aplicação Docker Compose a partir da raiz do repositório Git e selecione apenas `/docker-compose.coolify.yml`. Não combine com `docker-compose.yml`. Aponte os dois nomes DNS para o proxy do servidor.

| Variável no Coolify | Exemplo / Orientação |
|---|---|
| `FRONTEND_ORIGIN` | `https://erp.example.org` |
| `API_ORIGIN` | `https://api.example.org` |
| `POSTGRES_PASSWORD` | Gere uma vez com `openssl rand -hex 32` e guarde como segredo |
| `AUTH_SECRET` | Gere uma vez com `openssl rand -hex 32` e guarde como segredo |
| `AUTH_BOOTSTRAP_PASSWORD` | Defina uma senha inicial forte como segredo externo (nunca no Git) |

Disponibilize `API_ORIGIN` durante o build. Use origens sem barra final, porta interna ou caminho — o build acrescenta `/api`. Refaça o build ao trocar a origem da API. Preserve o volume `smartorder_pg_data` e os segredos entre implantações.

Associe o domínio HTTPS do frontend à porta interna `80` e o do backend à porta `3001`. Não atribua domínio ao banco PostgreSQL. Consulte a [configuração de domínios por serviço](https://coolify.io/docs/knowledge-base/docker/compose).

### Segurança e Operação

- O arquivo `docker-compose.coolify.yml` define `SMARTORDER_SHARED_ENV=true` e `SMARTORDER_LOCAL_LAB=false`, bloqueando comandos de reset destrutivo nesse ambiente.
- A aplicação exige login autenticado com perfis empresariais e valida RBAC/SoD no servidor.
- Ainda assim, restrinja os domínios por VPN ou lista de IPs no proxy quando aplicável e utilize exclusivamente dados fictícios.

Após o deploy, consulte `/api/health` no domínio da API para confirmar `status: "ok"`. Abra o frontend, autentique-se com um perfil corporativo e valide os módulos normalmente.
