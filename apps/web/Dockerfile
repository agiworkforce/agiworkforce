# syntax=docker/dockerfile:1
#
# Build context is the repository root, not this directory:
#   docker build -f apps/web/Dockerfile .
# The root .dockerignore keeps .git, node_modules and every .env out of it.
# docs/runbooks/web-container-portability-drill.md owns the operating procedure.

ARG NODE_BUILD_IMAGE=node:24-bookworm@sha256:6449e19d8184d84062525b6a7524def03146c2cb04a7f08b076680d0e8e4240a
ARG NODE_RUNTIME_IMAGE=node:24-bookworm-slim@sha256:55fb5f5a527ea2c5c4a95f963e48ef90aa38c7b346054fdc8ee9957a2b55d205

FROM ${NODE_BUILD_IMAGE} AS builder

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ENV PNPM_HOME=/pnpm
ENV PATH=${PNPM_HOME}:${PATH}
RUN corepack enable

WORKDIR /repo
COPY . .
# The phone app's two model libraries fetch hundreds of megabytes from GitHub when they are installed.
ENV RNLLAMA_SKIP_POSTINSTALL=1 RNET_SKIP_DOWNLOAD=1
RUN pnpm install --frozen-lockfile

ARG AGI_RELEASE_SHA
ARG DATABASE_URL
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_AGI_BOT_PROTECTION=off
ARG NODE_HEAP_MB=8192
# Which deployment this build is for: production or preview. `next build` may open a database
# client, and the data layer refuses a non-loopback database to a build that declares nothing
# (NODE_ENV never declares one), so a build against a deployed database names its deployment here.
# Unset, the build is development and reaches only a loopback database. The runtime stage below
# does not inherit it: a running container sets its own AGI_DEPLOY_ENV.
ARG AGI_DEPLOY_ENV

ENV AGI_WEB_STANDALONE=1
ENV AGI_BOT_PROTECTION=${NEXT_PUBLIC_AGI_BOT_PROTECTION}
ENV NEXT_PUBLIC_AGI_BOT_PROTECTION=${NEXT_PUBLIC_AGI_BOT_PROTECTION}
ENV AGI_RELEASE_SHA=${AGI_RELEASE_SHA}
ENV AGI_DEPLOY_ENV=${AGI_DEPLOY_ENV}
ENV DATABASE_URL=${DATABASE_URL}
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL}
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY}
ENV NODE_OPTIONS=--max-old-space-size=${NODE_HEAP_MB}

# The other NEXT_PUBLIC_ settings a deployment bakes in arrive as one optional file, which stays out
# of every layer: docker build --secret id=public_env,src=<file>.
RUN --mount=type=secret,id=public_env \
    if [ -f /run/secrets/public_env ]; then set -a && . /run/secrets/public_env && set +a; fi && \
    AGI_BUILD_MARK="$(node apps/web/scripts/deployment-mark.mjs)" \
    pnpm --filter @agiworkforce/web build

FROM ${NODE_RUNTIME_IMAGE} AS runner

# The runtime tag is rebuilt less often than Debian publishes security fixes.
# Without the upgrade a patched library stays vulnerable in this image until
# the tag is rebuilt, and the container scan gate blocks every merge meanwhile.
RUN apt-get update && \
    DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --no-install-recommends && \
    rm -rf /var/lib/apt/lists/* && \
    rm -rf /usr/local/lib/node_modules/npm && \
    rm -f /usr/local/bin/npm /usr/local/bin/npx

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV WORKFLOW_TARGET_WORLD=local
ENV WORKFLOW_LOCAL_DATA_DIR=/app/workflow-data
ENV WORKFLOW_NODE_HTTP=1

WORKDIR /app

COPY --from=builder --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=builder --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=node:node /repo/apps/web/public ./apps/web/public

RUN mkdir -p ${WORKFLOW_LOCAL_DATA_DIR} && chown node:node ${WORKFLOW_LOCAL_DATA_DIR}

USER node

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=10s --start-period=45s --retries=8 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/web/server.js"]
