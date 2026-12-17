# Luftlage proxy. The base image is a build argument so a registry mirror can
# be used, e.g. --build-arg NODE_IMAGE=public.ecr.aws/docker/library/node:22-alpine
ARG NODE_IMAGE=node:22-alpine
FROM ${NODE_IMAGE}

ENV NODE_ENV=production \
    PORT=8080
WORKDIR /app

# Only Node's standard library is used: no npm install, no node_modules.
# The files stay owned by root, so the server process cannot change them.
COPY package.json routes.mjs server.mjs ./

USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/healthz" || exit 1
CMD ["node", "server.mjs"]
