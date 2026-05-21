# Isolated execution sandbox — nothing from the host runs here
FROM node:20-alpine

# Install common dev tools the agent can use
RUN apk add --no-cache \
    git \
    curl \
    bash \
    python3 \
    py3-pip \
    make \
    g++ \
    && npm install -g pnpm

WORKDIR /workspace

# No CMD — container stays alive via docker-compose `command: sleep infinity`
CMD ["sleep", "infinity"]
