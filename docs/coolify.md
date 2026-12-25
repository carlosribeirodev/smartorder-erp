# Demonstração opcional no Coolify

Para os laboratórios locais, continue usando apenas `docker compose up -d --build`. Cada instalação terá seu próprio banco.

No Coolify, configure uma aplicação Docker Compose a partir da raiz do Git e selecione apenas `/docker-compose.coolify.yml`. Não combine com o arquivo local. Aponte os dois nomes DNS para o proxy do servidor.

| Variável no Coolify | Exemplo |
|---|---|
| FRONTEND_ORIGIN | https://erp.example.org |
| API_ORIGIN | https://api.example.org |
| POSTGRES_PASSWORD | Gere uma vez com `openssl rand -hex 32` e guarde como segredo |

Disponibilize API_ORIGIN durante o build. Use origens sem barra final, porta interna ou caminho. O build acrescenta /api. Refaça o build ao trocar a origem da API. Preserve o volume e a senha entre implantações.

Associe o domínio HTTPS do frontend à porta interna 80 e o do backend à 3001. Não atribua domínio ao banco. Consulte a [configuração de domínios por serviço](https://coolify.io/docs/knowledge-base/docker/compose).

Antes de abrir o acesso, restrinja os dois domínios à equipe por VPN ou lista de IPs no proxy. O laboratório não autentica usuários, o frontend também encaminha /api/ e todos os visitantes da instância compartilham alterações. Use apenas dados fictícios.

Após o deploy, consulte /api/health no domínio da API e confira status ok. Abra Pedidos no frontend e confirme no navegador que as chamadas usam o domínio da API e retornam os pedidos do laboratório.
