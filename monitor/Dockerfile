FROM debian:bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends g++ make \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY aed/include ./aed/include
COPY monitor ./monitor
RUN make -C /src/monitor

FROM debian:bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates libstdc++6 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /src/monitor/bin/monitor_coletor /app/monitor_coletor
ENV MONITOR_PORT=4100 \
    HOST_PROC=/proc \
    DOCKER_SOCKET=/var/run/docker.sock
EXPOSE 4100
HEALTHCHECK --interval=10s --timeout=3s --retries=5 --start-period=5s \
  CMD curl -fsS http://127.0.0.1:4100/health || exit 1
CMD ["/app/monitor_coletor"]
