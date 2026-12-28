# One image serves both the built client and the game server.
FROM node:24-slim AS build
RUN npm install --global pnpm@12.11.2
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY packages packages
RUN pnpm build
RUN pnpm --filter @idle/server deploy --prod --legacy /out

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app/server
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/packages/server/dist ./dist
COPY --from=build /repo/packages/server/drizzle ./drizzle
COPY --from=build /repo/packages/client/dist /app/client/dist
ENV CLIENT_DIR=/app/client/dist
USER node
EXPOSE 2567
# Run node directly: it must receive SIGTERM to close rooms cleanly.
CMD ["node", "--enable-source-maps", "dist/index.js"]
