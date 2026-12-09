FROM node:24-slim

WORKDIR /app
COPY package.json server.mjs ./
COPY data ./data
COPY public ./public

ENV HOST=0.0.0.0
ENV PORT=3456
ENV TRUST_PROXY=1
ENV DB_PATH=/var/lib/speedtracker/speedtracker.db

RUN mkdir -p /var/lib/speedtracker
EXPOSE 3456

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3456) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.mjs"]
