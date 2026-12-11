FROM rust:1.100.1-bookworm AS compilacion
WORKDIR /piloto
COPY Cargo.toml Cargo.lock ./
COPY src ./src
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/usr/local/cargo/git \
    --mount=type=cache,target=/piloto/target \
    cargo build --locked --release --jobs 1 \
    && install -D target/release/strbx-qr-piloto /out/strbx-qr-piloto

FROM debian:bookworm-slim
COPY --from=compilacion /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=compilacion /out/strbx-qr-piloto /usr/local/bin/strbx-qr-piloto
USER 65532:65532
ENTRYPOINT ["/usr/local/bin/strbx-qr-piloto"]
CMD ["verificar"]
HEALTHCHECK --interval=30s --timeout=4s --start-period=20s --retries=3 CMD ["/usr/local/bin/strbx-qr-piloto", "healthcheck"]
